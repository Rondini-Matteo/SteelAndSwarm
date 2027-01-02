import { calculateUpgradeValue, roundToTwoDecimals } from './stats.js';
import { applyDamageOverTime, damageEnemy } from './combat.js';
import { drawProjectileShapes } from './projectiles.js';

const AURA_FIELD = 'aura_field';
const TWIN_SHOT = 'twin_shot';
const DIVINE_SMITE = 'divine_smite';
const SPIRIT_WOLF = 'spirit_wolf';
const CROSS_DIRECTIONS = [
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: 0, y: 1 },
];
// Compensates for floating-point accumulation at damage tick boundaries.
const TIME_EPSILON = 1e-9;

/**
 * @param {number} px point x
 * @param {number} py point y
 * @param {number} x1 segment start x
 * @param {number} y1 segment start y
 * @param {number} x2 segment end x
 * @param {number} y2 segment end y
 * @returns {number} distance from the point to the segment
 */
function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq > 0 ? ((px - x1) * dx + (py - y1) * dy) / lengthSq : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Run-scoped secondary weapons. Only one weapon can be acquired per run.
 * Aura Field uses timed area damage; Twin Shot uses a fixed projectile pool;
 * Divine Smite strikes the toughest nearby enemy from the sky; Spirit Wolf
 * roams with the knight and bites nearby enemies.
 * The acquired weapon levels up from 1 to 5 as bosses are defeated during
 * the run; the boss-defeat interval and per-level stat scaling are configured
 * in secondaryWeapons.json (leveling and levelScaling).
 */
export class SecondaryWeaponManager {
  /**
   * @param {object} config secondaryWeapons.json data
   * @param {{minX: number, maxX: number, minY: number, maxY: number}} [bounds] projectile bounds
   */
  constructor(config = {}, bounds = null) {
    this.config = config || {};
    this.bounds = bounds || { minX: 0, maxX: Infinity, minY: 0, maxY: Infinity };
    const leveling = this.config.leveling || {};
    this.maxLevel = Math.max(1, leveling.maxLevel || 5);
    this.startLevel = Math.min(this.maxLevel, Math.max(1, leveling.startLevel || 1));
    this.bossDefeatsPerLevel = Math.max(1, Math.floor(leveling.bossDefeatsPerLevel || 2));
    this.level = this.startLevel;
    this.bossDefeats = 0;
    this.activeType = null;
    this.definition = null;
    this.auraTimer = 0;
    this.cooldown = 0;
    this.cursor = 0;
    this.upgradeLevels = {};
    this.upgradeDefinitions = [];
    this.onFire = null;
    this.evolution = null;
    this.burstActive = false;
    this.burstRemaining = 0;
    this.burstTimer = 0;
    this.burstFacingX = 0;
    this.burstFacingY = 1;
    // Visual-only clock for procedural animations (aura wave, burn flicker).
    this.elapsed = 0;
    // Spirit Wolf pack state: one entry per wolf, each with its own position,
    // sticky target, bite cooldown, and optional palette overrides (reset on
    // acquisition; the evolved White Stag Hunt fields a second wolf).
    this.wolves = [];
    // Ghost charge timer: stores extra dodges on the player while hunting.
    this.phaseTimer = 0;

    const twinShot = this.getDefinition(TWIN_SHOT) || {};
    const maxProjectiles = Math.max(1, twinShot.maxProjectiles || 1);
    this.projectiles = new Array(maxProjectiles);
    for (let index = 0; index < this.projectiles.length; index++) {
      this.projectiles[index] = {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 0,
        damage: 0,
        lifetime: 0,
        pierce: 0,
        hitEnemies: new Set(),
        lifestealAwarded: false,
      };
    }
  }

  /**
   * @param {string} weaponType
   * @returns {object|null} configured weapon definition
   */
  getDefinition(weaponType) {
    const definitions = this.config.weapons || this.config;
    return definitions[weaponType] || null;
  }

  /** @returns {object[]} choices for the post-boss dialog */
  getChoices() {
    const choices = [];
    // Data-driven: every weapon defined in secondaryWeapons.json is offered.
    const definitions = this.config.weapons || this.config;
    for (const type of Object.keys(definitions)) {
      const definition = definitions[type];
      if (!definition) continue;
      choices.push({
        id: type,
        name: definition.name || type,
        description: definition.description || '',
        definition: { ...definition },
      });
    }
    return choices;
  }

  /** @param {object|null} evolution active evolution recipe */
  setEvolution(evolution) {
    const previousId = this.evolution ? this.evolution.id : null;
    const nextId = evolution ? evolution.id : null;
    this.evolution = evolution || null;
    if (previousId !== nextId) this.cancelBurst();
    this.rebuildDefinition();
  }

  /** Stop a pending burst when the active evolution changes. */
  cancelBurst() {
    this.burstActive = false;
    this.burstRemaining = 0;
    this.burstTimer = 0;
  }

  /**
   * Rebuild the active weapon from its base definition, its run-scoped level
   * scaling, and owned weapon upgrades. Keeping the base definition prevents
   * repeated applications from stacking twice.
   * @param {object} levels owned upgrade levels keyed by upgrade id
   * @param {object[]} definitions upgrade definitions from progression.json
   */
  reapplyUpgrades(levels = {}, definitions = []) {
    this.upgradeLevels = levels || {};
    this.upgradeDefinitions = definitions || [];
    this.rebuildDefinition();
  }

  /** Rebuild the active definition: base stats, then level scaling, then upgrades. */
  rebuildDefinition() {
    if (!this.activeType) {
      this.definition = null;
      return;
    }
    const baseDefinition = this.getDefinition(this.activeType);
    if (!baseDefinition) {
      this.definition = null;
      return;
    }
    this.definition = { ...baseDefinition };
    delete this.definition.levelScaling;
    delete this.definition.targetsByLevel;

    const levelsGained = this.level - this.startLevel;
    const scaling = baseDefinition.levelScaling || {};
    for (const stat of Object.keys(scaling)) {
      const rule = scaling[stat];
      const everyLevels = Math.max(1, Math.floor(rule.everyLevels || 1));
      const scalingLevels = Math.floor(levelsGained / everyLevels);
      let value = this.definition[stat] ?? 0;
      for (let levelIndex = 0; levelIndex < scalingLevels; levelIndex++) {
        value = calculateUpgradeValue(rule, value);
      }
      this.definition[stat] = value;
    }

    // Explicit per-level curves (e.g. Divine Smite targets by level).
    const targetsByLevel = baseDefinition.targetsByLevel;
    if (Array.isArray(targetsByLevel) && targetsByLevel.length > 0) {
      const curveIndex = Math.min(targetsByLevel.length - 1, Math.max(0, levelsGained));
      this.definition.targets = targetsByLevel[curveIndex];
    }

    for (let index = 0; index < this.upgradeDefinitions.length; index++) {
      const upgrade = this.upgradeDefinitions[index];
      if (upgrade.target !== 'weapon') continue;
      // Upgrades restricted to a specific primary weapon (`appliesTo`) never
      // apply to secondary weapons.
      if (upgrade.appliesTo) continue;
      const level = this.upgradeLevels[upgrade.id] || 0;
      for (let levelIndex = 0; levelIndex < level; levelIndex++) {
        this.applyUpgradeToDefinition(upgrade);
      }
    }

    if (this.evolution) {
      const overrides = { ...(this.evolution.secondaryOverrides || {}) };
      // Multiplicative stat buffs (e.g. Butcher's Field aura) apply after
      // level scaling and upgrades, on top of the flat overrides.
      const multipliers = overrides.statMultipliers || null;
      delete overrides.statMultipliers;
      // Nested visual blocks merge per-field so evolutions can restyle the
      // wolf (e.g. the dire Bloodbound Hunt) without repeating every value.
      if (overrides.visual) {
        overrides.visual = { ...(this.definition.visual || {}), ...overrides.visual };
      }
      Object.assign(this.definition, overrides);
      if (multipliers) {
        for (const stat of Object.keys(multipliers)) {
          if (typeof this.definition[stat] === 'number') {
            this.definition[stat] *= multipliers[stat];
          }
        }
      }
      if (this.evolution.projectileAura) {
        this.definition.projectileAura = this.evolution.projectileAura;
      }
      this.definition.name = this.evolution.name || this.definition.name;
      this.definition.description = this.evolution.description || this.definition.description;
      this.definition.evolved = true;
    }
  }

  /** @param {object} upgrade weapon upgrade to apply to the active definition */
  applyUpgradeToDefinition(upgrade) {
    if (!this.definition) return;
    const stat = this.activeType === AURA_FIELD && upgrade.stat === 'cooldown'
      ? 'tickRate'
      : upgrade.stat;
    // Aura Field already hits every enemy in its radius, so piercing is N/A.
    if (!(stat in this.definition)) return;
    const current = this.definition[stat] ?? 0;
    let next = upgrade.operation === 'multiply'
      ? current * upgrade.value
      : current + upgrade.value;
    if (upgrade.min !== undefined) next = Math.max(upgrade.min, next);
    if (upgrade.max !== undefined) next = Math.min(upgrade.max, next);
    this.definition[stat] = next;
  }

  /**
   * Acquire a secondary weapon if this run does not already have one.
   * @param {string} weaponType weapon id from secondaryWeapons.json
   * @returns {boolean} whether the weapon was acquired
   */
  acquire(weaponType) {
    if (this.hasActiveWeapon()) return false;
    const definition = this.getDefinition(weaponType);
    if (!definition) return false;

    this.activeType = weaponType;
    this.evolution = null;
    this.cancelBurst();
    this.level = this.startLevel;
    this.bossDefeats = 0;
    this.reapplyUpgrades(this.upgradeLevels, this.upgradeDefinitions);
    this.auraTimer = 0;
    this.cooldown = 0;
    this.wolves = [];
    this.phaseTimer = 0;
    for (let index = 0; index < this.projectiles.length; index++) {
      this.projectiles[index].active = false;
    }
    return true;
  }

  /**
   * Register a boss defeat for the current run. Once a secondary weapon is
   * acquired, every bossDefeatsPerLevel defeats grant exactly one level, up to
   * the level cap. Defeats before acquisition do not count, and no level is
   * ever granted twice or out of order.
   * @returns {boolean} whether the weapon gained a level
   */
  registerBossDefeat() {
    if (!this.hasActiveWeapon() || this.level >= this.maxLevel) return false;
    this.bossDefeats++;
    if (this.bossDefeats < this.bossDefeatsPerLevel) return false;
    this.bossDefeats -= this.bossDefeatsPerLevel;
    this.level = Math.min(this.maxLevel, this.level + 1);
    this.rebuildDefinition();
    return true;
  }

  /** @returns {number} current run-scoped level of the active weapon */
  getLevel() {
    return this.level;
  }

  /** @returns {number} maximum run-scoped level */
  getMaxLevel() {
    return this.maxLevel;
  }

  /** @returns {boolean} whether a secondary weapon is active */
  hasActiveWeapon() {
    return this.activeType !== null;
  }

  /** @returns {string} active weapon type, or an empty string */
  getActiveWeaponType() {
    return this.activeType || '';
  }

  /** @returns {string} active weapon display name, or an empty string */
  getActiveWeaponName() {
    return this.definition ? (this.definition.name || this.activeType) : '';
  }

  /**
   * Update the active secondary weapon and its projectiles.
   * @param {number} deltaTime elapsed seconds
   * @param {object} player
   * @param {object} enemies EnemyPool
   * @param {() => number} [random] random source
   * @param {object} [events] hit/heal event callbacks
   * @param {object} [effects] shared EffectPool for weapon VFX
   */
  update(deltaTime, player, enemies, random = Math.random, events = null, effects = null) {
    if (!this.definition || !enemies || player.dead || deltaTime <= 0) return;
    this.elapsed += deltaTime;
    // Projectile auras are additional effects; the centered field always remains active.
    if (this.activeType === AURA_FIELD) {
      this.updateAura(deltaTime, player, enemies, random, events);
      this.updateBurn(deltaTime, player, enemies, random, events);
    }
    if (this.activeType === TWIN_SHOT) this.updateTwinShot(deltaTime, player, enemies, random, events);
    if (this.activeType === DIVINE_SMITE) this.updateDivineSmite(deltaTime, player, enemies, random, events, effects);
    if (this.activeType === SPIRIT_WOLF) this.updateSpiritWolf(deltaTime, player, enemies, random, events, effects);
  }

  /**
   * @param {object} player
   * @param {object} enemies EnemyPool
   * @param {number} range search radius around the player
   * @param {number} count maximum number of targets to return
   * @returns {object[]} up to `count` active enemies within range, toughest
   *   first (highest max HP, nearest breaks ties)
   */
  findToughestEnemies(player, enemies, range, count) {
    const activeEnemies = enemies.getActiveEnemies();
    const inRange = [];
    for (let index = 0; index < activeEnemies.length; index++) {
      const enemy = activeEnemies[index];
      if (!enemy.active) continue;
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const hitRange = range + enemy.radius;
      if (dx * dx + dy * dy > hitRange * hitRange) continue;
      inRange.push({ enemy, distanceSq: dx * dx + dy * dy });
    }
    inRange.sort((a, b) => (
      b.enemy.maxHp - a.enemy.maxHp || a.distanceSq - b.distanceSq
    ));
    return inRange.slice(0, Math.max(0, count)).map((entry) => entry.enemy);
  }

  /**
   * @param {object} player
   * @param {object} enemies EnemyPool
   * @param {number} range search radius around the player
   * @returns {object|null} nearest active enemy within range
   */
  findNearestEnemy(player, enemies, range) {
    const activeEnemies = enemies.getActiveEnemies();
    let nearest = null;
    let nearestDistanceSq = Infinity;
    for (let index = 0; index < activeEnemies.length; index++) {
      const enemy = activeEnemies[index];
      if (!enemy.active) continue;
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const distanceSq = dx * dx + dy * dy;
      const hitRange = range + enemy.radius;
      if (distanceSq > hitRange * hitRange) continue;
      if (distanceSq < nearestDistanceSq) {
        nearest = enemy;
        nearestDistanceSq = distanceSq;
      }
    }
    return nearest;
  }

  /**
   * Divine Smite: every cooldown seconds, call holy bolts from the sky onto
   * the toughest nearby enemies (one bolt per target, up to the level's
   * target count). damageEnemy rolls critical hits through the shared
   * combat rules, so bolts can crit like any other source.
   * @param {number} deltaTime elapsed seconds
   * @param {object} player
   * @param {object} enemies EnemyPool
   */
  updateDivineSmite(deltaTime, player, enemies, random = Math.random, events = null, effects = null) {
    this.cooldown = Math.max(0, this.cooldown - deltaTime);
    if (this.cooldown > 0) return;
    const count = Math.max(1, Math.floor(this.definition.targets || 1));
    const targets = this.findToughestEnemies(player, enemies, this.definition.range, count);
    // Keep the cooldown ready so the bolts land as soon as targets are in range.
    if (targets.length === 0) return;
    this.cooldown = this.definition.cooldown;
    const sourceName = this.definition.name || 'Divine Smite';
    const onHit = events && events.onHit;
    const piercing = this.definition.piercingBolt;
    if (piercing) {
      // Judgment of the Order: one bolt pierces a line through the target.
      this.smitePiercingLine(player, enemies, targets[0], piercing, sourceName, random, onHit, effects);
    } else {
      const explosion = this.definition.impactExplosion;
      for (let index = 0; index < targets.length; index++) {
        const target = targets[index];
        damageEnemy(target, this.definition.damage, player, enemies, random, onHit, sourceName);
        if (effects && typeof effects.spawnSmite === 'function') {
          effects.spawnSmite(target.x, target.y, this.definition.color);
        }
        // Sunfire Smite: the impact explodes around the strike point.
        if (explosion) {
          this.smiteExplosion(target, explosion, player, enemies, random, onHit, sourceName, effects);
        }
      }
    }
    if (this.onFire) this.onFire();
  }

  /**
   * Evolved holy bolt (Judgment of the Order): the bolt pierces in a line
   * from the knight through the primary target, extended to the smite range,
   * and strikes every enemy within the bolt's width of that line.
   * @param {object} player
   * @param {object} enemies EnemyPool
   * @param {object} target primary target the line aims through
   * @param {object} piercing piercingBolt config from the evolution recipe
   * @param {string} sourceName damage source label
   */
  smitePiercingLine(player, enemies, target, piercing, sourceName, random, onHit, effects) {
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const length = Math.hypot(dx, dy) || 1;
    const range = this.definition.range;
    const endX = player.x + (dx / length) * range;
    const endY = player.y + (dy / length) * range;
    const width = Number(piercing.width) || 20;
    const activeEnemies = enemies.getActiveEnemies();
    for (let index = 0; index < activeEnemies.length; index++) {
      const enemy = activeEnemies[index];
      if (!enemy.active) continue;
      if (distanceToSegment(enemy.x, enemy.y, player.x, player.y, endX, endY) > width + enemy.radius) continue;
      damageEnemy(enemy, this.definition.damage, player, enemies, random, onHit, sourceName);
      if (effects && typeof effects.spawnSmite === 'function') {
        effects.spawnSmite(enemy.x, enemy.y, this.definition.color);
      }
    }
  }

  /**
   * Evolved holy bolt (Sunfire Smite): the impact explodes, damaging every
   * other enemy in the blast radius and igniting all of them, including the
   * directly struck target (which already took the direct hit).
   * @param {object} target directly struck enemy (explosion center)
   * @param {object} explosion impactExplosion config from the evolution recipe
   * @param {object} player
   * @param {object} enemies EnemyPool
   * @param {string} sourceName damage source label
   */
  smiteExplosion(target, explosion, player, enemies, random, onHit, sourceName, effects) {
    const radius = Number(explosion.radius) || 60;
    const splashDamage = this.definition.damage * (Number(explosion.damageRatio) || 0.5);
    const activeEnemies = enemies.getActiveEnemies();
    for (let index = 0; index < activeEnemies.length; index++) {
      const enemy = activeEnemies[index];
      if (!enemy.active) continue;
      const dx = enemy.x - target.x;
      const dy = enemy.y - target.y;
      const hitRadius = radius + enemy.radius;
      if (dx * dx + dy * dy > hitRadius * hitRadius) continue;
      if (enemy !== target) {
        damageEnemy(enemy, splashDamage, player, enemies, random, onHit, `${sourceName} explosion`);
      }
      if (explosion.ignite) {
        applyDamageOverTime(enemy, 'ignite', explosion.ignite, this.definition.damage, sourceName);
      }
    }
    if (effects && typeof effects.spawnSlamRing === 'function') {
      const ringColor = explosion.ignite && explosion.ignite.color;
      effects.spawnSlamRing(target.x, target.y, radius, ringColor || this.definition.color);
    }
  }

  /**
   * Spirit Wolf: a spectral wolf follows the knight at the knight's own
   * speed (player.speed × speedFactor, so speed upgrades apply), chases
   * its locked target (kept until that enemy dies), and bites whenever
   * the bite cooldown is ready. While hunting, it periodically charges
   * an extra dodge on the player, consumed only when the normal dodge
   * roll fails.
   * @param {number} deltaTime elapsed seconds
   * @param {object} player
   * @param {object} enemies EnemyPool
   */
  updateSpiritWolf(deltaTime, player, enemies, random = Math.random, events = null, effects = null) {
    const definition = this.definition;
    // The evolved White Stag Hunt fields a second wolf; each wolf keeps its
    // own position, sticky target, and bite cooldown.
    const desiredWolves = definition.secondWolf ? 2 : 1;
    while (this.wolves.length < desiredWolves) {
      this.wolves.push(this.createWolfState(this.wolves.length, player));
    }
    if (this.wolves.length > desiredWolves) this.wolves.length = desiredWolves;

    let hunting = false;
    for (let index = 0; index < this.wolves.length; index++) {
      const wolf = this.wolves[index];
      if (!wolf.target || !wolf.target.active) {
        wolf.target = this.findNearestEnemy(player, enemies, definition.range);
      }
      if (wolf.target) hunting = true;
      this.updateWolf(deltaTime, player, enemies, wolf, index, random, events, effects);
    }

    // Ghost charge: once the interval elapses while hunting, store an
    // extra dodge on the player (capped at maxCharges). At full charges
    // the timer rests so a spent charge takes a full interval to recharge.
    const phaseInterval = definition.phaseInterval || 0;
    if (phaseInterval > 0) {
      const maxCharges = definition.maxCharges || 1;
      const charges = player.spiritDodges || 0;
      if (charges >= maxCharges) {
        this.phaseTimer = 0;
      } else {
        this.phaseTimer += deltaTime;
        if (this.phaseTimer >= phaseInterval && hunting) {
          this.phaseTimer = 0;
          player.spiritDodges = charges + 1;
          if (effects && typeof effects.spawnPhase === 'function') {
            effects.spawnPhase(player.x, player.y, definition.color);
          }
        }
      }
    }
  }

  /**
   * @param {number} index wolf index in the pack (0 is the original wolf)
   * @param {object} player
   * @returns {object} fresh wolf state
   */
  createWolfState(index, player) {
    const second = index > 0 && this.definition.secondWolf ? this.definition.secondWolf : null;
    return {
      active: false,
      x: player.x,
      y: player.y,
      facingX: 1,
      facingY: 0,
      // Horizontal flip sign for upright rendering (never rotates).
      flip: 1,
      // Sticky target: the wolf keeps chasing this enemy until it dies.
      target: null,
      cooldown: 0,
      // Extra wolves may override palette and damage via the evolution data.
      palette: second ? {
        color: second.color,
        shadowColor: second.shadowColor,
        outlineColor: second.outlineColor,
        eyeColor: second.eyeColor,
      } : null,
      damageRatio: second ? (Number(second.damageRatio) || 1) : 1,
      // Extra wolves trot to a fixed offset around the knight while idle.
      followAngle: index > 0 ? index * Math.PI : null,
    };
  }

  /**
   * Update one wolf: follow or chase its sticky target, bite when in reach,
   * and apply evolution bite effects (ignite, bleed, lifesteal).
   * @param {number} deltaTime elapsed seconds
   * @param {object} player
   * @param {object} enemies EnemyPool
   * @param {object} wolf wolf state from createWolfState
   * @param {number} index wolf index in the pack
   */
  updateWolf(deltaTime, player, enemies, wolf, index, random, events, effects) {
    const definition = this.definition;
    const visual = definition.visual || {};
    if (!wolf.active) {
      wolf.active = true;
      wolf.x = player.x;
      wolf.y = player.y;
      if (index === 0) player.spiritDodges = 0;
    }
    wolf.cooldown = Math.max(0, wolf.cooldown - deltaTime);

    let target = wolf.target;
    if (!target || !target.active) {
      target = this.findNearestEnemy(player, enemies, definition.range);
      wolf.target = target;
    }

    let goalX;
    let goalY;
    if (target) {
      goalX = target.x;
      goalY = target.y;
    } else if (wolf.followAngle !== null) {
      // Extra wolf: trot to its fixed offset around the knight while idle.
      const followDistance = visual.followDistance || 42;
      goalX = player.x + Math.cos(wolf.followAngle) * followDistance;
      goalY = player.y + Math.sin(wolf.followAngle) * followDistance;
    } else {
      // No prey: trot after the knight until within following distance.
      const followDistance = visual.followDistance || 42;
      const playerDistance = Math.hypot(player.x - wolf.x, player.y - wolf.y);
      if (playerDistance <= followDistance) {
        goalX = wolf.x;
        goalY = wolf.y;
      } else {
        goalX = player.x;
        goalY = player.y;
      }
    }

    const dx = goalX - wolf.x;
    const dy = goalY - wolf.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 0.001) {
      const speed = (player.speed || 0) * (definition.speedFactor || 1);
      const step = Math.min(distance, speed * deltaTime);
      wolf.x += (dx / distance) * step;
      wolf.y += (dy / distance) * step;
      wolf.facingX = dx / distance;
      wolf.facingY = dy / distance;
      // Update the horizontal flip only on significant sideways movement,
      // so vertical chases don't flicker the sprite.
      if (Math.abs(wolf.facingX) > 0.2) wolf.flip = wolf.facingX < 0 ? -1 : 1;
    }

    if (!target || wolf.cooldown > 0) return;
    const biteDistance = visual.bodyWidth / 2 + target.radius + (visual.biteRadiusPadding || 8) * 0.5;
    const targetDx = target.x - wolf.x;
    const targetDy = target.y - wolf.y;
    if (targetDx * targetDx + targetDy * targetDy > biteDistance * biteDistance) return;

    wolf.cooldown = definition.cooldown;
    const sourceName = definition.name || 'Spirit Wolf';
    const onHit = events && events.onHit;
    damageEnemy(target, definition.damage * wolf.damageRatio, player, enemies, random, onHit, sourceName);
    // Earthshaker Pack: wolf bites briefly stun.
    const biteStun = definition.biteStun || 0;
    if (biteStun > 0) {
      target.stunTimer = Math.max(target.stunTimer || 0, biteStun);
    }
    if (definition.biteIgnite) {
      applyDamageOverTime(target, 'ignite', definition.biteIgnite, definition.damage, sourceName);
    }
    if (definition.biteBleed) {
      applyDamageOverTime(target, 'bleed', definition.biteBleed, definition.damage, sourceName);
    }
    if (definition.biteLifesteal > 0 && player.hp < player.maxHp) {
      const previousHp = player.hp;
      player.hp = Math.min(player.maxHp, roundToTwoDecimals(player.hp + definition.biteLifesteal));
      const healed = player.hp - previousHp;
      if (healed > 0 && events && typeof events.onHeal === 'function') {
        events.onHeal(player, healed);
      }
    }
    if (effects && typeof effects.spawnSlashArc === 'function') {
      // Pooled cel-shaded bite arc at the impact point, facing the target.
      const angle = Math.atan2(targetDy, targetDx);
      effects.spawnSlashArc(
        target.x,
        target.y,
        angle,
        visual.biteArcWidth || 1.4,
        target.radius + (visual.biteRadiusPadding || 8),
        (wolf.palette && wolf.palette.color) || definition.color,
      );
    }
    if (this.onFire) this.onFire();
  }

  /**
   * Apply area damage at the configured tick interval. tickRate is seconds
   * between damage ticks, so a value of 0.5 means two ticks per second.
   * @param {number} deltaTime elapsed seconds
   * @param {object} player
   * @param {object} enemies EnemyPool
   */
  updateAura(deltaTime, player, enemies, random = Math.random, events = null) {
    this.auraTimer += deltaTime;
    const tickRate = this.definition.tickRate;
    if (!(tickRate > 0)) return;

    const ticks = Math.floor(this.auraTimer / tickRate + TIME_EPSILON);
    if (ticks < 1) return;
    this.auraTimer = Math.max(0, this.auraTimer - ticks * tickRate);
    const activeEnemies = enemies.getActiveEnemies();
    const damage = this.definition.damage * ticks;
    const radius = this.definition.radius;

    for (let index = 0; index < activeEnemies.length; index++) {
      const enemy = activeEnemies[index];
      if (!enemy.active) continue;
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const hitRadius = radius + enemy.radius;
      if (dx * dx + dy * dy > hitRadius * hitRadius) continue;
      damageEnemy(enemy, damage, player, enemies, random, events && events.onHit, 'Aura Field');
      // Seismic Field: aura ticks briefly stun enemies in the field.
      const auraStun = this.definition.auraStun || 0;
      if (auraStun > 0) {
        enemy.stunTimer = Math.max(enemy.stunTimer || 0, auraStun);
      }
      const burn = this.definition.burn;
      if (burn) {
        if (!enemy.burnStacks || enemy.burnStacks <= 0) {
          enemy.burnStacks = 1;
          enemy.burnTimer = burn.duration;
          enemy.burnTickTimer = burn.tickRate;
        } else {
          enemy.burnStacks = Math.min(burn.maxStacks || 3, enemy.burnStacks + 1);
          enemy.burnTimer = burn.duration;
        }
      }
    }
  }

  /**
   * Apply burning damage over time to enemies ignited by Aura Field.
   * Burn stacks refresh while enemies stay in the aura and expire after
   * burn.duration seconds without being hit again.
   * @param {number} deltaTime elapsed seconds
   * @param {object} player
   * @param {object} enemies EnemyPool
   */
  updateBurn(deltaTime, player, enemies, random = Math.random, events = null) {
    const burn = this.definition && this.definition.burn;
    if (!burn) return;
    const activeEnemies = enemies.getActiveEnemies();
    const ratio = burn.damageRatio || 0.25;
    for (let index = 0; index < activeEnemies.length; index++) {
      const enemy = activeEnemies[index];
      if (!enemy.active || !enemy.burnStacks) continue;
      enemy.burnTimer -= deltaTime;
      enemy.burnTickTimer -= deltaTime;
      if (enemy.burnTimer <= 0) {
        enemy.burnStacks = 0;
        enemy.burnTimer = 0;
        enemy.burnTickTimer = 0;
        continue;
      }
      if (enemy.burnTickTimer <= 0) {
        enemy.burnTickTimer += burn.tickRate;
        const burnDamage = this.definition.damage * ratio * enemy.burnStacks;
        damageEnemy(enemy, burnDamage, player, enemies, random, events && events.onHit, 'Aura Field burn');
      }
    }
  }

  /**
   * Fire projectiles and resolve their collisions. Each projectile grants
   * lifesteal only on its first enemy hit.
   * @param {number} deltaTime elapsed seconds
   * @param {object} player
   * @param {object} enemies EnemyPool
   */
  updateTwinShot(deltaTime, player, enemies, random = Math.random, events = null) {
    this.cooldown = Math.max(0, this.cooldown - deltaTime);
    this.updateProjectiles(deltaTime, player, enemies, random, events);
    this.updateBurst(deltaTime, player);
    if (this.burstActive || this.cooldown > 0) return;

    const facingLength = Math.hypot(player.facingX, player.facingY);
    if (facingLength === 0 && this.definition.pattern !== 'cross') return;
    const facingX = facingLength === 0 ? 0 : player.facingX / facingLength;
    const facingY = facingLength === 0 ? 1 : player.facingY / facingLength;
    if (!this.fireVolley(player, facingX, facingY)) return;

    const volleys = Math.max(1, Math.floor(this.definition.burstVolleys || 1));
    const interval = Math.max(0, this.definition.burstInterval || 0);
    if (volleys > 1) {
      this.burstActive = true;
      this.burstRemaining = volleys - 1;
      this.burstTimer = interval;
      this.burstFacingX = facingX;
      this.burstFacingY = facingY;
      this.cooldown = this.definition.cooldown + interval * (volleys - 1);
    } else {
      this.cooldown = this.definition.cooldown;
    }
    if (this.onFire) this.onFire();
  }

  /** Fire any remaining volleys in an evolved forward burst. */
  updateBurst(deltaTime, player) {
    if (!this.burstActive) return;
    this.burstTimer -= deltaTime;
    const interval = Math.max(0, this.definition.burstInterval || 0);
    let fired = false;
    while (this.burstActive && this.burstRemaining > 0 && this.burstTimer <= 0) {
      if (this.fireVolley(player, this.burstFacingX, this.burstFacingY)) fired = true;
      this.burstRemaining--;
      this.burstTimer += interval;
    }
    if (this.burstRemaining <= 0) this.burstActive = false;
    if (fired && this.onFire) this.onFire();
  }

  /** @returns {boolean} whether at least one projectile was fired */
  fireVolley(player, facingX, facingY) {
    if (this.definition.pattern === 'cross') return this.fireCross(player);
    if (this.definition.pattern === 'forward') return this.fireForward(player, facingX, facingY);
    return this.fireParallel(player, facingX, facingY);
  }

  /**
   * Fire a cross pattern, optionally rotated by angleOffset degrees.
   * @returns {boolean} whether at least one cardinal projectile was fired
   */
  fireCross(player) {
    const count = Math.min(
      CROSS_DIRECTIONS.length,
      Math.max(1, Math.floor(this.definition.projectileCount || CROSS_DIRECTIONS.length)),
    );
    const angleOffset = (Number(this.definition.angleOffset) || 0) * Math.PI / 180;
    const cosine = Math.cos(angleOffset);
    const sine = Math.sin(angleOffset);
    let fired = false;
    for (let index = 0; index < count; index++) {
      const direction = CROSS_DIRECTIONS[index];
      const directionX = direction.x * cosine - direction.y * sine;
      const directionY = direction.x * sine + direction.y * cosine;
      const startX = player.x + directionX * player.radius;
      const startY = player.y + directionY * player.radius;
      if (this.fire(startX, startY, directionX, directionY)) fired = true;
    }
    return fired;
  }

  /** @returns {boolean} whether at least one forward spread projectile was fired */
  fireForward(player, facingX, facingY) {
    const count = Math.max(1, Math.floor(this.definition.projectileCount || 3));
    const spread = this.definition.spread || 0;
    const baseAngle = Math.atan2(facingY, facingX);
    let fired = false;
    for (let index = 0; index < count; index++) {
      const angle = baseAngle + (index - (count - 1) / 2) * spread;
      const directionX = Math.cos(angle);
      const directionY = Math.sin(angle);
      const startX = player.x + directionX * player.radius;
      const startY = player.y + directionY * player.radius;
      if (this.fire(startX, startY, directionX, directionY)) fired = true;
    }
    return fired;
  }

  /** @returns {boolean} whether at least one parallel projectile was fired */
  fireParallel(player, facingX, facingY) {
    const perpendicularX = -facingY;
    const perpendicularY = facingX;
    const count = Math.max(1, Math.floor(this.definition.projectileCount || 2));
    const spacing = this.definition.projectileSpacing || player.radius;
    let fired = false;
    for (let index = 0; index < count; index++) {
      const offset = (index - (count - 1) / 2) * spacing;
      const startX = player.x + perpendicularX * offset + facingX * player.radius;
      const startY = player.y + perpendicularY * offset + facingY * player.radius;
      if (this.fire(startX, startY, facingX, facingY)) fired = true;
    }
    return fired;
  }

  /** Restore HP once for the first enemy hit by a Twin Shot projectile. */
  healFromHit(player, projectile, events) {
    if (projectile.lifestealAwarded) return;
    const lifesteal = this.definition.lifestealPerShot || 0;
    if (!(lifesteal > 0)) return;
    projectile.lifestealAwarded = true;
    const previousHp = player.hp;
    player.hp = Math.min(
      player.maxHp,
      roundToTwoDecimals(player.hp + lifesteal),
    );
    const healed = player.hp - previousHp;
    if (healed > 0 && events && typeof events.onHeal === 'function') {
      events.onHeal(player, healed);
    }
  }

  /**
   * @param {number} x projectile start x
   * @param {number} y projectile start y
   * @param {number} directionX normalized direction x
   * @param {number} directionY normalized direction y
   * @returns {boolean} whether an inactive pooled projectile was used
   */
  fire(x, y, directionX, directionY) {
    for (let offset = 0; offset < this.projectiles.length; offset++) {
      const index = (this.cursor + offset) % this.projectiles.length;
      const projectile = this.projectiles[index];
      if (projectile.active) continue;

      projectile.active = true;
      projectile.x = x;
      projectile.y = y;
      projectile.vx = directionX * this.definition.projectileSpeed;
      projectile.vy = directionY * this.definition.projectileSpeed;
      projectile.radius = this.definition.projectileRadius;
      projectile.damage = this.definition.damage;
      projectile.lifetime = this.definition.projectileLifetime;
      projectile.pierce = this.definition.pierce || 0;
      projectile.hitEnemies.clear();
      projectile.lifestealAwarded = false;
      this.cursor = (index + 1) % this.projectiles.length;
      return true;
    }
    return false;
  }

  /**
   * Move pooled projectiles and damage enemies they touch, respecting piercing.
   * @param {number} deltaTime elapsed seconds
   * @param {object} player
   * @param {object} enemies EnemyPool
   */
  updateProjectiles(deltaTime, player, enemies, random = Math.random, events = null) {
    const activeEnemies = enemies.getActiveEnemies();
    for (let index = 0; index < this.projectiles.length; index++) {
      const projectile = this.projectiles[index];
      if (!projectile.active) continue;
      projectile.x += projectile.vx * deltaTime;
      projectile.y += projectile.vy * deltaTime;
      projectile.lifetime -= deltaTime;
      if (
        projectile.lifetime <= 0
        || projectile.x < this.bounds.minX
        || projectile.x > this.bounds.maxX
        || projectile.y < this.bounds.minY
        || projectile.y > this.bounds.maxY
      ) {
        projectile.active = false;
        projectile.hitEnemies.clear();
        continue;
      }

      const hitEnemies = projectile.hitEnemies || (projectile.hitEnemies = new Set());
      for (let enemyIndex = 0; enemyIndex < activeEnemies.length; enemyIndex++) {
        const enemy = activeEnemies[enemyIndex];
        if (!enemy.active) continue;
        const hitKey = enemy.id === undefined ? enemy : enemy.id;
        if (hitEnemies.has(hitKey)) continue;
        const dx = enemy.x - projectile.x;
        const dy = enemy.y - projectile.y;
        const hitRadius = enemy.radius + projectile.radius;
        if (dx * dx + dy * dy > hitRadius * hitRadius) continue;

        damageEnemy(enemy, projectile.damage, player, enemies, random, events && events.onHit, 'Twin Shot');
        this.healFromHit(player, projectile, events);
        // Bloodletting Volley: projectiles cause bleeding on hit.
        const projectileBleed = this.definition.projectileBleed;
        if (projectileBleed) {
          applyDamageOverTime(
            enemy,
            'bleed',
            projectileBleed,
            projectile.damage,
            projectileBleed.source || this.definition.name || 'Twin Shot',
          );
        }
        // Concussive Volley: projectiles briefly stun on impact.
        const projectileStun = this.definition.projectileStun || 0;
        if (projectileStun > 0) {
          enemy.stunTimer = Math.max(enemy.stunTimer || 0, projectileStun);
        }
        hitEnemies.add(hitKey);
        if (projectile.pierce > 0) projectile.pierce -= 1;
        else projectile.active = false;
        if (!projectile.active) break;
      }
      if (!projectile.active) projectile.hitEnemies.clear();
    }
  }

  /**
   * Draw the aura, burning enemies, and/or active pooled projectiles.
   * @param {CanvasRenderingContext2D} context
   * @param {object} player
   * @param {object} [enemies] enemy pool, used to render burn effects
   */
  draw(context, player, enemies = null) {
    if (!this.definition) return;
    context.save();

    if (this.activeType === AURA_FIELD) {
      const visual = this.definition.visual || {};
      const radius = this.definition.radius;
      const tickRate = this.definition.tickRate;

      // Static base field: subtle cel-shaded disc with a hard edge.
      context.globalAlpha = visual.fillAlpha ?? 0.1;
      context.fillStyle = this.definition.color;
      context.beginPath();
      context.arc(player.x, player.y, radius, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = visual.strokeAlpha ?? 0.45;
      context.strokeStyle = this.definition.color;
      context.lineWidth = visual.strokeWidth ?? 2;
      context.stroke();

      // Expanding wave synced to the damage ticks: auraTimer runs 0 → tickRate
      // between ticks, so the ring washes outward from the knight to the field
      // edge and fades out exactly as the next tick lands. A trailing echo
      // ring gives the cel-shaded two-tone look.
      if (tickRate > 0) {
        const progress = Math.min(1, this.auraTimer / tickRate);
        context.strokeStyle = this.definition.color;
        context.globalAlpha = (1 - progress) * (visual.waveAlpha ?? 0.85);
        context.lineWidth = visual.waveWidth ?? 3;
        context.beginPath();
        context.arc(player.x, player.y, progress * radius, 0, Math.PI * 2);
        context.stroke();

        const echoProgress = progress - (visual.waveEchoLag ?? 0.15);
        if (echoProgress > 0) {
          context.globalAlpha = (1 - echoProgress) * (visual.waveEchoAlpha ?? 0.35);
          context.lineWidth = visual.waveEchoWidth ?? 1.5;
          context.beginPath();
          context.arc(player.x, player.y, echoProgress * radius, 0, Math.PI * 2);
          context.stroke();
        }
      }

      // Burning enemies: a flickering two-tone core (burn color + bright
      // inner core) that grows with burn stacks. Two sine waves at different
      // phases give a living flame feel; a bright pulse fires on each burn
      // damage tick, derived from the existing tick timers (no extra state).
      const burn = this.definition.burn;
      if (burn && enemies) {
        const burnVisual = burn.visual || {};
        const burnColor = burn.color || '#ff6b35';
        const innerColor = burnVisual.innerColor || '#ffd700';
        const maxStacks = burn.maxStacks || 3;
        const flickerSpeed = burnVisual.flickerSpeed || 10;
        const flashDuration = burnVisual.tickFlashDuration || 0.15;
        const flashBoost = burnVisual.tickFlashBoost || 0.35;
        const activeEnemies = enemies.getActiveEnemies();
        for (let index = 0; index < activeEnemies.length; index++) {
          const enemy = activeEnemies[index];
          const stacks = Math.max(enemy.burnStacks || 0, enemy.projBurnStacks || 0);
          if (!enemy.active || stacks <= 0) continue;
          const intensity = Math.min(1, stacks / maxStacks);

          let flash = 0;
          if (enemy.burnStacks > 0 && burn.tickRate > 0) {
            const sinceTick = burn.tickRate - enemy.burnTickTimer;
            flash = Math.max(flash, Math.max(0, 1 - sinceTick / flashDuration));
          }
          if (enemy.projBurnStacks > 0 && enemy.projBurnTickRate > 0) {
            const sinceTick = enemy.projBurnTickRate - enemy.projBurnTickTimer;
            flash = Math.max(flash, Math.max(0, 1 - sinceTick / flashDuration));
          }
          flash *= flashBoost;

          const flicker = Math.sin(this.elapsed * flickerSpeed);
          const flickerInner = Math.sin(this.elapsed * flickerSpeed * 1.3 + 1.7);

          // Outer core, flickering in size and alpha.
          const coreBase = enemy.radius * (burnVisual.coreRadiusFactor ?? 0.45);
          const coreRadius = Math.max(1, coreBase * (1 + intensity * 0.3)
            * (1 + flicker * (burnVisual.coreRadiusFlicker ?? 0.18)) * (1 + flash));
          context.globalAlpha = Math.min(1, (burnVisual.coreAlphaBase ?? 0.55)
            + intensity * 0.2 + flicker * (burnVisual.coreAlphaFlicker ?? 0.25) + flash);
          context.fillStyle = burnColor;
          context.beginPath();
          context.arc(enemy.x, enemy.y, coreRadius, 0, Math.PI * 2);
          context.fill();

          // Inner bright core, flickering with a different phase.
          const innerRadius = Math.max(1, enemy.radius * (burnVisual.innerRadiusFactor ?? 0.22)
            * (1 + flickerInner * 0.2) * (1 + flash * 0.5));
          context.globalAlpha = Math.min(1, (burnVisual.innerAlphaBase ?? 0.7)
            + flickerInner * 0.2 + flash * 0.5);
          context.fillStyle = innerColor;
          context.beginPath();
          context.arc(enemy.x, enemy.y, innerRadius, 0, Math.PI * 2);
          context.fill();
        }
      }
    } else if (this.activeType === TWIN_SHOT) {
      // Twin Shot darts share the primary projectile renderer.
      drawProjectileShapes(context, this.projectiles, this.definition.color, this.definition.projectileShape || 'dot');
    } else if (this.activeType === SPIRIT_WOLF) {
      for (let index = 0; index < this.wolves.length; index++) {
        const wolf = this.wolves[index];
        if (wolf.active) this.drawSpiritWolf(context, wolf);
      }
    }

    context.restore();
  }

  /**
   * Draw one spectral wolf upright in local space facing +x, mirrored
   * horizontally based on movement direction (never rotated, so it stays
   * upright like the other sprites). Flat cel-shaded base tone, one
   * hard-edged shadow tone, dark outline, and sine-gait legs.
   * All sizes and colors come from the weapon definition's visual block,
   * with per-wolf palette overrides for evolved pack members.
   * @param {CanvasRenderingContext2D} context
   * @param {object} wolf wolf state from createWolfState
   */
  drawSpiritWolf(context, wolf) {
    const definition = this.definition;
    const visual = definition.visual || {};
    const bodyLength = visual.bodyLength || 34;
    const bodyWidth = visual.bodyWidth || 18;
    const headRadius = visual.headRadius || 9;
    const legLength = visual.legLength || 10;
    const gaitFrequency = visual.gaitFrequency || 10;
    const legSwing = (visual.legSwing || 0.5) * legLength;
    const gaitPhase = this.elapsed * gaitFrequency;

    const palette = wolf.palette || {};
    const base = palette.color || definition.color || '#bfe6ff';
    const shadow = palette.shadowColor || definition.shadowColor || '#7fa8cc';
    const outline = palette.outlineColor || definition.outlineColor || '#14100c';
    const eye = palette.eyeColor || definition.eyeColor || '#e8f7ff';

    context.save();
    context.translate(wolf.x, wolf.y);
    context.scale(wolf.flip, 1);
    context.globalAlpha = visual.alpha ?? 0.85;
    context.lineJoin = 'round';
    context.lineCap = 'round';

    /** Stroke the current path twice: dark outline pass, then flat color pass. */
    const outlinedStroke = (width) => {
      context.strokeStyle = outline;
      context.lineWidth = width + 2;
      context.stroke();
      context.strokeStyle = base;
      context.lineWidth = width;
      context.stroke();
    };

    // Tail, wagging with the gait.
    context.beginPath();
    context.moveTo(-bodyLength * 0.45, -2);
    context.lineTo(-bodyLength * 0.78, -7 + Math.sin(gaitPhase) * 3);
    outlinedStroke(3);

    // Legs: front and back pairs swing in opposite phase.
    const legPairs = [
      { x: bodyLength * 0.25, phase: 0 },
      { x: -bodyLength * 0.25, phase: Math.PI },
    ];
    for (const leg of legPairs) {
      const offset = Math.sin(gaitPhase + leg.phase) * legSwing;
      context.beginPath();
      context.moveTo(leg.x, bodyWidth * 0.2);
      context.lineTo(leg.x + offset, bodyWidth * 0.2 + legLength);
      outlinedStroke(3);
    }

    // Body: flat base ellipse with a hard-edged belly shadow tone.
    context.fillStyle = base;
    context.strokeStyle = outline;
    context.lineWidth = 2;
    context.beginPath();
    context.ellipse(0, 0, bodyLength / 2, bodyWidth / 2, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = shadow;
    context.beginPath();
    context.ellipse(0, bodyWidth * 0.2, bodyLength * 0.4, bodyWidth * 0.26, 0, 0, Math.PI * 2);
    context.fill();

    // Head at the front with snout, ears, and a bright eye.
    const headX = bodyLength * 0.5;
    const headY = -bodyWidth * 0.15;
    context.fillStyle = base;
    context.strokeStyle = outline;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(headX, headY, headRadius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    // Snout
    context.beginPath();
    context.moveTo(headX + headRadius * 0.4, headY - headRadius * 0.35);
    context.lineTo(headX + headRadius * 1.5, headY + headRadius * 0.1);
    context.lineTo(headX + headRadius * 0.4, headY + headRadius * 0.45);
    context.closePath();
    context.fill();
    context.stroke();
    // Ears
    context.beginPath();
    context.moveTo(headX - headRadius * 0.5, headY - headRadius * 0.7);
    context.lineTo(headX - headRadius * 0.2, headY - headRadius * 1.6);
    context.lineTo(headX + headRadius * 0.25, headY - headRadius * 0.85);
    context.closePath();
    context.fill();
    context.stroke();
    // Eye
    context.fillStyle = eye;
    context.beginPath();
    context.arc(headX + headRadius * 0.35, headY - headRadius * 0.2, 1.8, 0, Math.PI * 2);
    context.fill();

    context.restore();
  }
}
