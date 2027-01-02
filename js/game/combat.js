/** Shared chance, damage, and chain-lightning rules for enemy combat. */

/** @param {unknown} value @param {number} maximum @returns {number} clamped percentage */
function clampChance(value, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(maximum, number));
}

/**
 * Roll for a dodge. The player configuration supplies the 50% upper bound.
 * @param {object|null} player current knight
 * @param {() => number} [random] random source in the [0, 1) range
 * @returns {boolean} whether the incoming damage should be avoided
 */
export function rollDodge(player, random = Math.random) {
  if (!player) return false;
  const maximum = player.maxDodgeChance === undefined ? 50 : player.maxDodgeChance;
  const chance = clampChance(player.dodge, maximum);
  return chance > 0 && random() * 100 < chance;
}

/**
 * Roll for a critical hit. Critical chance is expressed as a percentage.
 * @param {object|null} player current knight
 * @param {() => number} [random] random source in the [0, 1) range
 * @returns {boolean} whether the next enemy damage is critical
 */
export function rollCritical(player, random = Math.random) {
  if (!player) return false;
  const maximum = player.maxCriticalChance === undefined ? 50 : player.maxCriticalChance;
  const chance = clampChance(player.criticalChance, maximum);
  return chance > 0 && random() * 100 < chance;
}

/**
 * Calculate outgoing damage, applying the configured critical multiplier.
 * @param {number} baseDamage unmodified damage
 * @param {object|null} player current knight, or null for unmodified damage
 * @param {() => number} [random] random source
 * @param {boolean|null} [critical] pre-rolled critical result
 * @returns {number} damage to apply to an enemy
 */
export function calculateDamage(baseDamage, player, random = Math.random, critical = null) {
  const damage = Number(baseDamage) || 0;
  const isCritical = critical === null
    ? Boolean(player && rollCritical(player, random))
    : critical;
  if (!player || !isCritical) return damage;
  const multiplier = Number.isFinite(player.criticalMultiplier)
    ? player.criticalMultiplier
    : 2;
  return damage * multiplier;
}

/**
 * Apply damage to one enemy and kill it when its HP reaches zero.
 * @param {object} enemy target enemy
 * @param {number} baseDamage unmodified damage
 * @param {object|null} player current knight
 * @param {object} enemies enemy pool used to finalize kills
 * @param {() => number} [random] random source
 * @param {(enemy: object, damage: number, critical: boolean, source: string|null) => void} [onHit] hit notification
 * @param {string|null} [source] damage source label for run recap tracking
 * @returns {number} damage actually applied
 */
export function damageEnemy(enemy, baseDamage, player, enemies, random = Math.random, onHit = null, source = null) {
  if (!enemy || !enemy.active) return 0;
  const critical = player ? rollCritical(player, random) : false;
  const damage = calculateDamage(baseDamage, player, random, critical);
  enemy.hp -= damage;
  enemy.lastHitCritical = critical;
  if (onHit) onHit(enemy, damage, critical, source);
  if (enemy.hp <= 0 && enemies && typeof enemies.kill === 'function') enemies.kill(enemy);
  return damage;
}

/**
 * Make a primary hit arc through nearby enemies. Each upgrade level adds one
 * jump, up to the configured cap, and each jump deals a configured fraction
 * of the original hit. Chain targets are visited at most once per direct hit.
 * @param {object} sourceEnemy enemy struck by the primary projectile
 * @param {number} baseDamage original primary-hit damage
 * @param {object} enemies enemy pool
 * @param {object|null} player current knight
 * @param {object|null} runStats mutable run statistics
 * @param {object|null} config chainLightning data from progression.json
 * @param {() => number} [random] random source
 * @param {object|null} [events] chain visual/event callbacks
 * @returns {number} number of chain jumps performed
 */
export function applyChainLightning(
  sourceEnemy,
  baseDamage,
  enemies,
  player,
  runStats,
  config,
  random = Math.random,
  events = null,
) {
  const level = runStats ? Math.max(0, Math.floor(runStats.chainLightningLevel || 0)) : 0;
  if (!sourceEnemy || !enemies || level <= 0 || !config) return 0;
  const range = Number(config.range);
  const multiplier = Number(config.damageMultiplier);
  if (!(range > 0) || !Number.isFinite(multiplier)) return 0;
  const maxJumps = Math.min(level, Number(config.maxJumps) || level);
  const activeEnemies = enemies.getActiveEnemies();
  const visited = new Set([sourceEnemy]);
  let current = sourceEnemy;
  let jumps = 0;

  for (let jump = 0; jump < maxJumps; jump++) {
    let next = null;
    let nearestDistanceSq = range * range;
    for (let index = 0; index < activeEnemies.length; index++) {
      const candidate = activeEnemies[index];
      if (!candidate.active || visited.has(candidate)) continue;
      const dx = candidate.x - current.x;
      const dy = candidate.y - current.y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq > nearestDistanceSq) continue;
      nearestDistanceSq = distanceSq;
      next = candidate;
    }
    if (!next) break;
    visited.add(next);
    damageEnemy(next, baseDamage * multiplier, player, enemies, random, null, 'Chain Lightning');
    if (events && typeof events.onChain === 'function') {
      events.onChain(current, next, next.lastHitCritical === true);
    }
    current = next;
    jumps++;
  }
  return jumps;
}

/**
 * Apply or refresh a damage-over-time status effect (ignite or bleed) on an
 * enemy. The status state lives on the enemy object itself (like stunTimer)
 * and is ticked centrally by updateDamageOverTime, so every evolution damage
 * source shares one infrastructure instead of parallel per-weapon systems.
 * Reapplying the same kind refreshes the duration and adds a stack (up to
 * maxStacks); switching kind restarts the status from one stack.
 * @param {object} enemy target enemy
 * @param {'ignite'|'bleed'} kind status kind, also used in the damage label
 * @param {object} config status config: damageRatio, duration, tickRate, maxStacks, color
 * @param {number} baseDamage damage value the status scales from
 * @param {string} [source] damage source label for run recap tracking
 */
export function applyDamageOverTime(enemy, kind, config, baseDamage, source = '') {
  if (!enemy || !enemy.active || !config) return;
  const duration = Number(config.duration) || 3;
  const tickRate = Number(config.tickRate) || 0.5;
  const maxStacks = Math.max(1, Math.floor(Number(config.maxStacks) || 3));
  if (enemy.dotKind !== kind || !enemy.dotStacks) {
    enemy.dotKind = kind;
    enemy.dotStacks = 1;
    enemy.dotTimer = duration;
    enemy.dotTickTimer = tickRate;
  } else {
    enemy.dotStacks = Math.min(maxStacks, enemy.dotStacks + 1);
    enemy.dotTimer = duration;
  }
  enemy.dotTickRate = tickRate;
  enemy.dotTickDamage = (Number(baseDamage) || 0) * (Number(config.damageRatio) || 0.25);
  enemy.dotSource = source || '';
  enemy.dotColor = config.color || enemy.dotColor || '#ff6b35';
}

/**
 * Tick all active damage-over-time statuses (ignite, bleed) on enemies and
 * clear them when they expire. Called once per frame from the session loop,
 * like the projectile aura burn; damage goes through the shared damageEnemy
 * rules, so status ticks can critically hit like any other source.
 * @param {object} enemies EnemyPool
 * @param {number} deltaTime elapsed seconds
 * @param {object} [combat] shared player, random source, and hit events
 */
export function updateDamageOverTime(enemies, deltaTime, combat = {}) {
  if (deltaTime <= 0) return;
  const context = combat || {};
  const player = context.player || null;
  const random = typeof context.random === 'function' ? context.random : Math.random;
  const onHit = typeof context.onHit === 'function' ? context.onHit : null;
  const activeEnemies = enemies.getActiveEnemies();
  for (let index = 0; index < activeEnemies.length; index++) {
    const enemy = activeEnemies[index];
    if (!enemy.active || !enemy.dotStacks) continue;
    enemy.dotTimer -= deltaTime;
    enemy.dotTickTimer -= deltaTime;
    if (enemy.dotTimer <= 0) {
      enemy.dotKind = '';
      enemy.dotStacks = 0;
      enemy.dotTimer = 0;
      enemy.dotTickTimer = 0;
      enemy.dotTickDamage = 0;
      continue;
    }
    if (enemy.dotTickTimer <= 0) {
      enemy.dotTickTimer += enemy.dotTickRate || 0.5;
      const damage = (enemy.dotTickDamage || 0) * enemy.dotStacks;
      if (damage > 0) {
        const label = enemy.dotSource ? `${enemy.dotSource} ${enemy.dotKind}` : enemy.dotKind;
        damageEnemy(enemy, damage, player, enemies, random, onHit, label);
      }
    }
  }
}
