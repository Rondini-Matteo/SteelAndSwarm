import { roundToTwoDecimals } from './stats.js';
import { rollDodge } from './combat.js';

/** Fallback weapon look used when a weapon definition has no "look" data. */
const EMPTY_LOOK = Object.freeze({ shape: 'sword' });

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
    // Visual-only shot animation timer, set by the session when the weapon fires.
    shotFlash: 0,
    // Walking animation state (visual only, driven by deltaTime in updatePlayer).
    animation: config.animation || {},
    animationPhase: 0,
    moveBlend: 0,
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
  player.shotFlash = Math.max(0, player.shotFlash - deltaTime);

  // Walking animation: advance the phase continuously and blend the amplitude
  // in/out smoothly so the bob does not snap when starting or stopping.
  const anim = player.animation;
  const frequency = anim.bobFrequency || 9;
  player.animationPhase += deltaTime * frequency;
  if (player.animationPhase >= Math.PI * 2) player.animationPhase -= Math.PI * 2;
  const isMoving = movement.x !== 0 || movement.y !== 0;
  const targetBlend = isMoving ? 1 : 0;
  const blendSpeed = anim.blendSpeed || 10;
  player.moveBlend += (targetBlend - player.moveBlend) * Math.min(1, deltaTime * blendSpeed);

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
 * If the normal dodge roll fails, a stored Spirit Wolf charge (spiritDodges)
 * is consumed instead: the hit is negated exactly like a successful dodge.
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
  if ((player.spiritDodges || 0) > 0) {
    player.spiritDodges -= 1;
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
 * Draw a procedural top-down knight with layered armor, an off-hand shield,
 * and the currently equipped weapon in the right hand.
 * The weapon shape and colors come from the weapon definition's "look" data
 * (js/data/weapons.json); unknown shapes fall back to a generic blade so future
 * weapons (longsword, war_mace) and evolutions only need new data or a new
 * shape branch. While player.shotFlash is active the weapon recoils and a
 * muzzle flash plays at its tip. No image assets are required.
 * @param {CanvasRenderingContext2D} context
 * @param {object} player
 * @param {object} colors player colors and timing from game.json "player"
 * @param {object} [weaponLook] current weapon look: shape, colors, glow
 */
export function drawPlayer(context, player, colors, weaponLook) {
  const radius = player.radius;
  const anim = colors.animation || {};
  const blend = player.moveBlend || 0;
  const phase = player.animationPhase || 0;
  context.save();
  context.translate(player.x, player.y);

  // Shadow (stays grounded on the arena floor)
  context.fillStyle = 'rgb(0 0 0 / 35%)';
  context.beginPath();
  context.ellipse(0, radius * 0.8, radius * 0.9, radius * 0.45, 0, 0, Math.PI * 2);
  context.fill();

  // Ghost mode while a Spirit Wolf dodge charge is stored: a translucent
  // blue-white aura ring and a see-through knight so the player can see
  // the extra dodge is ready.
  if ((player.spiritDodges || 0) > 0) {
    context.globalAlpha = colors.ghostAuraAlpha ?? 0.25;
    context.fillStyle = colors.ghostAuraColor || '#bfe6ff';
    context.beginPath();
    context.arc(0, 0, radius * 1.35, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = colors.ghostAlpha ?? 0.55;
  }

  // Body bob: vertical screen-space offset while walking; the shadow stays
  // grounded so the knight appears to step up and down.
  const bob = Math.sin(phase) * (anim.bobAmplitude || 0) * blend;
  context.translate(0, bob);

  context.rotate(Math.atan2(player.facingY, player.facingX));

  // Round steel shield on the off-hand (left side, local -y), enlarged for
  // readability, with a gold rim and a central metal boss (umbole).
  // The shield sways forward/back with the walk cycle.
  const shieldSwing = Math.sin(phase) * (anim.shieldSwayAmplitude || 0) * radius * blend;
  const shieldX = radius * 0.05 + shieldSwing;
  const shieldY = -radius * 0.85;
  const shieldRadius = radius * 0.62;
  context.fillStyle = colors.shieldColor;
  context.strokeStyle = colors.shieldAccentColor;
  context.lineWidth = 3;
  context.beginPath();
  context.arc(shieldX, shieldY, shieldRadius, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = colors.shieldBossColor || colors.helmetColor || colors.shieldColor;
  context.beginPath();
  context.arc(shieldX, shieldY, shieldRadius * 0.38, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = colors.shieldAccentColor;
  context.lineWidth = 1.5;
  context.stroke();

  // Armored body with a dark steel outline.
  context.fillStyle = colors.bodyColor;
  context.strokeStyle = colors.bodyOutlineColor || colors.accentColor;
  context.lineWidth = 3;
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  // Steel helmet with a gold rim and a visor slit.
  context.fillStyle = colors.helmetColor || colors.accentColor;
  context.strokeStyle = colors.accentColor;
  context.lineWidth = 2;
  context.beginPath();
  context.arc(radius * 0.25, 0, radius * 0.55, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = colors.visorColor;
  context.fillRect(radius * 0.55, -radius * 0.16, radius * 0.22, radius * 0.32);

  // Equipped weapon in the right hand (local +y), with recoil and muzzle flash.
  drawWeaponInHand(context, player, colors, weaponLook);

  context.restore();
}

/**
 * Draw the equipped weapon in the knight's right hand, including glow,
 * shot recoil, and the muzzle flash while the shot animation plays.
 * @param {CanvasRenderingContext2D} context
 * @param {object} player
 * @param {object} colors
 * @param {object} [weaponLook]
 */
function drawWeaponInHand(context, player, colors, weaponLook) {
  const radius = player.radius;
  const look = weaponLook || EMPTY_LOOK;
  const duration = colors.shotFlashDuration || 0;
  const flash = duration > 0 ? Math.min(1, player.shotFlash / duration) : 0;
  const recoil = flash * radius * 0.18;

  // Weapon follows the walk cycle, swinging opposite to the shield arm.
  const anim = colors.animation || {};
  const blend = player.moveBlend || 0;
  const phase = player.animationPhase || 0;
  const swing = Math.sin(phase + Math.PI) * (anim.weaponSwayAmplitude || 0) * radius * blend;

  context.save();
  context.translate(radius * 0.3 - recoil + swing, radius * 0.7);

  const glow = look.glow || 0;
  if (glow > 0) {
    context.shadowColor = look.glowColor || look.color;
    context.shadowBlur = radius * glow;
  }

  let tip;
  switch (look.shape) {
    case 'crossbow':
      tip = drawCrossbow(context, look, colors, radius);
      break;
    case 'longbow':
      tip = drawLongbow(context, look, colors, radius);
      break;
    case 'mace':
      tip = drawMace(context, look, colors, radius);
      break;
    default:
      // Generic blade fallback; future melee shapes plug in here.
      tip = drawBlade(context, look, colors, radius);
      break;
  }

  context.shadowBlur = 0;

  if (flash > 0) {
    // Muzzle flash at the weapon tip while the shot animation plays.
    context.globalAlpha = flash;
    context.fillStyle = look.glowColor || colors.muzzleFlashColor;
    context.beginPath();
    context.arc(tip, 0, radius * 0.3 * flash, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  context.restore();
}

/**
 * Draw a top-down crossbow pointing along +x, origin at the hand.
 * @param {CanvasRenderingContext2D} context
 * @param {object} look
 * @param {object} colors
 * @param {number} radius
 * @returns {number} x distance of the weapon tip from the hand
 */
function drawCrossbow(context, look, colors, radius) {
  const r = radius;
  const wood = look.color || colors.swordColor;
  const metal = look.accentColor || colors.accentColor;
  const string = look.stringColor || colors.swordColor;

  // Stock
  context.fillStyle = wood;
  context.fillRect(-r * 0.15, -r * 0.09, r * 1.2, r * 0.18);

  // Bow limbs
  context.strokeStyle = metal;
  context.lineWidth = Math.max(2, r * 0.08);
  context.beginPath();
  context.moveTo(r * 0.8, -r * 0.5);
  context.quadraticCurveTo(r * 1.1, 0, r * 0.8, r * 0.5);
  context.stroke();

  // String, pulled back as if loaded
  context.strokeStyle = string;
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(r * 0.8, -r * 0.5);
  context.lineTo(r * 0.35, 0);
  context.lineTo(r * 0.8, r * 0.5);
  context.stroke();

  // Bolt
  context.strokeStyle = metal;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(r * 0.35, 0);
  context.lineTo(r * 1.25, 0);
  context.stroke();

  return r * 1.25;
}

/**
 * Draw a top-down longbow pointing along +x, origin at the hand.
 * @param {CanvasRenderingContext2D} context
 * @param {object} look
 * @param {object} colors
 * @param {number} radius
 * @returns {number} x distance of the arrow tip from the hand
 */
function drawLongbow(context, look, colors, radius) {
  const r = radius;
  const wood = look.color || colors.swordColor;
  const string = look.stringColor || colors.swordColor;
  const arrow = look.accentColor || colors.accentColor;

  // Limb
  context.strokeStyle = wood;
  context.lineWidth = Math.max(2, r * 0.1);
  context.beginPath();
  context.moveTo(r * 0.5, -r * 0.65);
  context.quadraticCurveTo(r * 1.1, 0, r * 0.5, r * 0.65);
  context.stroke();

  // String, pulled back as if drawn
  context.strokeStyle = string;
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(r * 0.5, -r * 0.65);
  context.lineTo(r * 0.15, 0);
  context.lineTo(r * 0.5, r * 0.65);
  context.stroke();

  // Arrow with head
  context.strokeStyle = arrow;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(r * 0.15, 0);
  context.lineTo(r * 1.2, 0);
  context.stroke();
  context.fillStyle = arrow;
  context.beginPath();
  context.moveTo(r * 1.35, 0);
  context.lineTo(r * 1.15, -r * 0.1);
  context.lineTo(r * 1.15, r * 0.1);
  context.closePath();
  context.fill();

  return r * 1.35;
}

/**
 * Draw a top-down pointed blade pointing along +x, origin at the hand.
 * Tapered cel-shaded blade with a sharp tip, hard-edged highlight,
 * crossguard, and grip. Used as the fallback look and as the base for
 * future melee weapon shapes.
 * @param {CanvasRenderingContext2D} context
 * @param {object} look
 * @param {object} colors
 * @param {number} radius
 * @returns {number} x distance of the blade tip from the hand
 */
function drawBlade(context, look, colors, radius) {
  const r = radius;
  const blade = look.color || colors.swordColor;
  const accent = look.accentColor || colors.accentColor;
  const outline = '#14100c';
  const length = r * 1.35;
  const halfWidth = Math.max(2.5, r * 0.14);

  // Grip behind the hand.
  context.strokeStyle = accent;
  context.lineWidth = Math.max(3, r * 0.14);
  context.beginPath();
  context.moveTo(-r * 0.25, 0);
  context.lineTo(r * 0.12, 0);
  context.stroke();

  // Blade: tapered polygon ending in a sharp point.
  context.fillStyle = blade;
  context.strokeStyle = outline;
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(r * 0.1, -halfWidth);
  context.lineTo(length * 0.72, -halfWidth * 0.85);
  context.lineTo(length, 0);
  context.lineTo(length * 0.72, halfWidth * 0.85);
  context.lineTo(r * 0.1, halfWidth);
  context.closePath();
  context.fill();
  context.stroke();

  // Hard-edged highlight along the upper half (cel-shaded two-tone).
  context.strokeStyle = look.highlightColor || '#ffffff';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(r * 0.2, -halfWidth * 0.45);
  context.lineTo(length * 0.7, -halfWidth * 0.4);
  context.stroke();

  // Crossguard.
  context.strokeStyle = accent;
  context.lineWidth = Math.max(3, r * 0.16);
  context.beginPath();
  context.moveTo(r * 0.12, -r * 0.24);
  context.lineTo(r * 0.12, r * 0.24);
  context.stroke();

  return length;
}

/**
 * Draw a top-down war mace pointing along +x, origin at the hand.
 * A wooden shaft with a spiked metal head at the tip.
 * @param {CanvasRenderingContext2D} context
 * @param {object} look
 * @param {object} colors
 * @param {number} radius
 * @returns {number} x distance of the mace head from the hand
 */
function drawMace(context, look, colors, radius) {
  const r = radius;
  const wood = look.color || '#5a3d1f';
  const metal = look.accentColor || colors.accentColor;

  // Shaft
  context.strokeStyle = wood;
  context.lineWidth = Math.max(3, r * 0.12);
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(r * 0.9, 0);
  context.stroke();

  // Mace head (spiked ball)
  const headX = r * 1.0;
  const headRadius = r * 0.28;
  context.fillStyle = metal;
  context.strokeStyle = '#14100c';
  context.lineWidth = 1.5;
  context.beginPath();
  context.arc(headX, 0, headRadius, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  // Spikes
  context.strokeStyle = metal;
  context.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    context.beginPath();
    context.moveTo(headX + Math.cos(angle) * headRadius * 0.8, Math.sin(angle) * headRadius * 0.8);
    context.lineTo(headX + Math.cos(angle) * headRadius * 1.5, Math.sin(angle) * headRadius * 1.5);
    context.stroke();
  }

  return headX + headRadius * 1.5;
}
