import { roundToTwoDecimals } from './stats.js';
import { rollDodge } from './combat.js';

/**
 * @param {object} config
 * @param {number} config.speed
 * @param {number} config.radius
 * @param {number} config.maxHp
 * @param {number} config.damageCooldown
 * @param {number} width
 * @param {number} height
 */
export function createPlayer(config, width, height) {
  return {
    x: width / 2,
    y: height / 2,
    speed: config.speed,
    radius: config.radius,
    hp: roundToTwoDecimals(config.maxHp),
    maxHp: roundToTwoDecimals(config.maxHp),
    damageCooldown: config.damageCooldown,
    dodge: config.dodge || 0,
    dodgeInvulnerability: config.dodgeInvulnerability || 0,
    maxDodgeChance: config.maxDodgeChance === undefined ? 50 : config.maxDodgeChance,
    criticalChance: config.criticalChance === undefined ? 1 : config.criticalChance,
    maxCriticalChance: config.maxCriticalChance === undefined ? 50 : config.maxCriticalChance,
    criticalMultiplier: config.criticalMultiplier === undefined ? 2 : config.criticalMultiplier,
    invulnerability: 0,
    dead: false,
    facingX: 1,
    facingY: 0,
  };
}

/**
 * Move the player, update invulnerability, and keep it inside the arena bounds.
 * @param {object} player
 * @param {{x: number, y: number}} movement
 * @param {number} deltaTime
 * @param {{minX: number, maxX: number, minY: number, maxY: number}} bounds
 */
export function updatePlayer(player, movement, deltaTime, bounds) {
  player.invulnerability = Math.max(0, player.invulnerability - deltaTime);
  const distance = player.speed * deltaTime;
  player.x += movement.x * distance;
  player.y += movement.y * distance;

  player.x = Math.max(bounds.minX, Math.min(bounds.maxX, player.x));
  player.y = Math.max(bounds.minY, Math.min(bounds.maxY, player.y));

  if (movement.x !== 0 || movement.y !== 0) {
    player.facingX = movement.x;
    player.facingY = movement.y;
  }
}

/**
 * Apply contact damage unless the player is invulnerable, dodges, or is dead.
 * A successful dodge grants brief invincibility (dodgeInvulnerability) so that
 * crowds of contact damage cannot re-roll every frame and burst the player down,
 * and notifies onDodge for visual/audio feedback.
 * @param {object} player
 * @param {number} amount
 * @param {() => number} [random] random source
 * @returns {boolean} whether damage was applied
 */
export function damagePlayer(player, amount, random = Math.random) {
  if (player.dead || player.invulnerability > 0) return false;
  if (rollDodge(player, random)) {
    if (player.dodgeInvulnerability > 0) player.invulnerability = player.dodgeInvulnerability;
    if (player.onDodge) player.onDodge();
    return false;
  }
  player.hp = roundToTwoDecimals(Math.max(0, player.hp - amount));
  player.invulnerability = player.damageCooldown;
  if (player.hp <= 0) {
    player.hp = 0;
    player.dead = true;
  }
  return true;
}

/**
 * Apply passive healing using the current run's heal level and JSON timing data.
 * Each level shortens the interval; ticks are consumed even at full HP so healing
 * does not accumulate into an instant burst after taking damage.
 * @param {object} player
 * @param {{healLevel: number, healTimer: number}} runStats
 * @param {number} deltaTime
 * @param {{interval: number, hpPerTick: number}} healingConfig
 * @returns {number} HP restored during this update
 */
export function updatePassiveHealing(player, runStats, deltaTime, healingConfig) {
  if (player.dead || deltaTime <= 0 || !healingConfig || !(runStats.healLevel > 0)) return 0;
  const interval = healingConfig.interval / runStats.healLevel;
  if (!(interval > 0)) return 0;
  runStats.healTimer = (runStats.healTimer || 0) + deltaTime;
  if (runStats.healTimer < interval) return 0;

  const ticks = Math.floor(runStats.healTimer / interval);
  runStats.healTimer -= ticks * interval;
  const missingHp = Math.max(0, player.maxHp - player.hp);
  const healed = Math.min(ticks * healingConfig.hpPerTick, missingHp);
  player.hp = Math.min(player.maxHp, roundToTwoDecimals(player.hp + healed));
  return healed;
}

/**
 * Draw a procedural top-down knight; no image assets are required.
 * @param {CanvasRenderingContext2D} context
 * @param {object} player
 * @param {object} colors
 */
export function drawPlayer(context, player, colors) {
  const radius = player.radius;
  context.save();
  context.translate(player.x, player.y);

  context.fillStyle = 'rgb(0 0 0 / 35%)';
  context.beginPath();
  context.ellipse(0, radius * 0.8, radius * 0.9, radius * 0.45, 0, 0, Math.PI * 2);
  context.fill();

  context.rotate(Math.atan2(player.facingY, player.facingX));
  context.fillStyle = colors.bodyColor;
  context.strokeStyle = colors.accentColor;
  context.lineWidth = 3;
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  context.fillStyle = colors.accentColor;
  context.beginPath();
  context.arc(radius * 0.25, 0, radius * 0.55, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = colors.swordColor;
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(radius * 0.6, radius * 0.55);
  context.lineTo(radius * 1.7, radius * 0.55);
  context.stroke();

  context.restore();
}
