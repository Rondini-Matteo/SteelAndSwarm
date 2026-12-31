import { applyChainLightning, damageEnemy } from './combat.js';

const AURA_TIME_EPSILON = 1e-9;

/** Fixed-size projectile pool with automatic target firing support. */
export class ProjectilePool {
  /**
   * @param {object} definition
   * @param {{minX: number, maxX: number, minY: number, maxY: number}} bounds
   */
  constructor(definition, bounds) {
    this.definition = definition;
    this.bounds = bounds;
    this.auraDefinition = null;
    this.cursor = 0;
    this.items = new Array(definition.maxProjectiles);
    for (let index = 0; index < this.items.length; index++) {
      this.items[index] = {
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
        aura: null,
        auraTimer: 0,
      };
    }
  }

  /** @param {object|null} definition aura carried by primary projectiles */
  setProjectileAura(definition) {
    const nextDefinition = definition || null;
    if (this.auraDefinition === nextDefinition) return;
    this.auraDefinition = nextDefinition;
    for (let index = 0; index < this.items.length; index++) {
      const projectile = this.items[index];
      projectile.aura = this.auraDefinition;
      projectile.auraTimer = 0;
    }
  }

  /**
   * Fire toward a target using an inactive pooled projectile.
   * @returns {boolean} whether a projectile was fired
   */
  fire(x, y, targetX, targetY) {
    const dx = targetX - x;
    const dy = targetY - y;
    const distance = Math.hypot(dx, dy);
    if (distance === 0) return false;

    for (let offset = 0; offset < this.items.length; offset++) {
      const index = (this.cursor + offset) % this.items.length;
      const projectile = this.items[index];
      if (projectile.active) continue;

      projectile.active = true;
      projectile.x = x;
      projectile.y = y;
      projectile.vx = (dx / distance) * this.definition.projectileSpeed;
      projectile.vy = (dy / distance) * this.definition.projectileSpeed;
      projectile.radius = this.definition.projectileRadius;
      projectile.damage = this.definition.damage;
      projectile.lifetime = this.definition.projectileLifetime;
      projectile.pierce = this.definition.pierce || 0;
      projectile.hitEnemies.clear();
      projectile.aura = this.auraDefinition;
      projectile.auraTimer = 0;
      projectile.sourceName = this.definition.name || 'Primary weapon';
      this.cursor = (index + 1) % this.items.length;
      return true;
    }
    return false;
  }

  /** @param {number} deltaTime */
  update(deltaTime) {
    for (let index = 0; index < this.items.length; index++) {
      const projectile = this.items[index];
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
        projectile.aura = null;
      }
    }
  }

  /** @param {CanvasRenderingContext2D} context @param {string} color */
  draw(context, color) {
    context.save();
    for (let index = 0; index < this.items.length; index++) {
      const projectile = this.items[index];
      if (!projectile.active || !projectile.aura) continue;
      context.globalAlpha = 0.18;
      context.fillStyle = projectile.aura.color || color;
      context.beginPath();
      context.arc(projectile.x, projectile.y, projectile.aura.radius, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();

    context.fillStyle = color;
    context.beginPath();
    for (let index = 0; index < this.items.length; index++) {
      const projectile = this.items[index];
      if (!projectile.active) continue;
      context.moveTo(projectile.x + projectile.radius, projectile.y);
      context.arc(projectile.x, projectile.y, projectile.radius, 0, Math.PI * 2);
    }
    context.fill();
  }
}

/**
 * Resolve projectile/enemy circle collisions using the spatial hash.
 * A piercing projectile can hit each enemy once and consumes one pierce point
 * for every additional enemy beyond the first.
 * @param {ProjectilePool} projectiles
 * @param {object} enemies
 * @param {object} hash
 * @param {object} [combat] shared player, run stats, chain config, and random source
 */
export function resolveProjectileCollisions(projectiles, enemies, hash, combat = {}) {
  const context = combat || {};
  const player = context.player || null;
  const runStats = context.runStats || null;
  const chainConfig = context.chainConfig || null;
  const random = typeof context.random === 'function' ? context.random : Math.random;
  const onHit = typeof context.onHit === 'function' ? context.onHit : null;
  const projectilesItems = projectiles.items;
  for (let index = 0; index < projectilesItems.length; index++) {
    const projectile = projectilesItems[index];
    if (!projectile.active) continue;
    const hitEnemies = projectile.hitEnemies || (projectile.hitEnemies = new Set());

    const searchRadius = projectile.radius + enemies.maxRadius;
    const minColumn = Math.max(0, Math.floor((projectile.x - searchRadius) / hash.cellSize));
    const maxColumn = Math.min(hash.columns - 1, Math.floor((projectile.x + searchRadius) / hash.cellSize));
    const minRow = Math.max(0, Math.floor((projectile.y - searchRadius) / hash.cellSize));
    const maxRow = Math.min(hash.rows - 1, Math.floor((projectile.y + searchRadius) / hash.cellSize));

    for (let row = minRow; row <= maxRow && projectile.active; row++) {
      for (let column = minColumn; column <= maxColumn && projectile.active; column++) {
        const bucket = hash.buckets[row * hash.columns + column];
        for (let bucketIndex = 0; bucketIndex < bucket.length && projectile.active; bucketIndex++) {
          const enemy = bucket[bucketIndex];
          const hitKey = enemy.id === undefined ? enemy : enemy.id;
          if (!enemy.active || hitEnemies.has(hitKey)) continue;
          const dx = enemy.x - projectile.x;
          const dy = enemy.y - projectile.y;
          const radius = enemy.radius + projectile.radius;
          if (dx * dx + dy * dy > radius * radius) continue;

          damageEnemy(enemy, projectile.damage, player, enemies, random, onHit, projectile.sourceName || 'Primary weapon');
          hitEnemies.add(hitKey);
          if (projectile.pierce > 0) projectile.pierce -= 1;
          else projectile.active = false;
          if (chainConfig && runStats) {
            applyChainLightning(
              enemy,
              projectile.damage,
              enemies,
              player,
              runStats,
              chainConfig,
              random,
              context,
            );
          }
        }
      }
    }
  }
}

/**
 * Apply ticking area damage around primary projectiles with an evolved aura.
 * @param {ProjectilePool} projectiles primary projectile pool
 * @param {object} enemies EnemyPool
 * @param {object} hash spatial hash containing active enemies
 * @param {number} deltaTime elapsed seconds
 * @param {object} [combat] shared player, random source, and hit events
 */
export function updateProjectileAuras(projectiles, enemies, hash, deltaTime, combat = {}) {
  if (deltaTime <= 0) return;
  const context = combat || {};
  const player = context.player || null;
  const random = typeof context.random === 'function' ? context.random : Math.random;
  const onHit = typeof context.onHit === 'function' ? context.onHit : null;
  const items = projectiles.items;

  for (let index = 0; index < items.length; index++) {
    const projectile = items[index];
    if (!projectile.active || !projectile.aura) continue;
    const aura = projectile.aura;
    const tickRate = Number(aura.tickRate);
    const radius = Number(aura.radius);
    const baseDamage = Number(aura.damage);
    if (!(tickRate > 0) || !(radius > 0) || !Number.isFinite(baseDamage)) continue;

    projectile.auraTimer = (projectile.auraTimer || 0) + deltaTime;
    const ticks = Math.floor(projectile.auraTimer / tickRate + AURA_TIME_EPSILON);
    if (ticks < 1) continue;
    projectile.auraTimer = Math.max(0, projectile.auraTimer - ticks * tickRate);
    const damage = baseDamage * ticks;
    const searchRadius = radius + enemies.maxRadius;
    const minColumn = Math.max(0, Math.floor((projectile.x - searchRadius) / hash.cellSize));
    const maxColumn = Math.min(hash.columns - 1, Math.floor((projectile.x + searchRadius) / hash.cellSize));
    const minRow = Math.max(0, Math.floor((projectile.y - searchRadius) / hash.cellSize));
    const maxRow = Math.min(hash.rows - 1, Math.floor((projectile.y + searchRadius) / hash.cellSize));

    for (let row = minRow; row <= maxRow; row++) {
      for (let column = minColumn; column <= maxColumn; column++) {
        const bucket = hash.buckets[row * hash.columns + column];
        for (let bucketIndex = 0; bucketIndex < bucket.length; bucketIndex++) {
          const enemy = bucket[bucketIndex];
          if (!enemy.active) continue;
          const dx = enemy.x - projectile.x;
          const dy = enemy.y - projectile.y;
          const hitRadius = radius + enemy.radius;
          if (dx * dx + dy * dy > hitRadius * hitRadius) continue;
          const auraSource = aura.name || 'Projectile aura';
          damageEnemy(enemy, damage, player, enemies, random, onHit, auraSource);
          const burn = aura.burn;
          if (burn) {
            if (!enemy.projBurnStacks || enemy.projBurnStacks <= 0) {
              enemy.projBurnStacks = 1;
              enemy.projBurnTimer = burn.duration;
              enemy.projBurnTickTimer = burn.tickRate;
              enemy.projBurnTickRate = burn.tickRate;
              enemy.projBurnDamage = baseDamage * (burn.damageRatio || 0.5);
              enemy.projBurnSource = auraSource;
            } else {
              enemy.projBurnStacks = Math.min(burn.maxStacks || 2, enemy.projBurnStacks + 1);
              enemy.projBurnTimer = burn.duration;
            }
          }
        }
      }
    }
  }
}

/**
 * Tick burning damage over time for enemies ignited by projectile auras
 * (e.g. Sunfire Aura Trail evolution). Uses separate projBurn* state so it
 * does not interfere with the centered Aura Field burn.
 * @param {ProjectilePool} projectiles primary projectile pool
 * @param {object} enemies EnemyPool
 * @param {number} deltaTime elapsed seconds
 * @param {object} [combat] shared player, random source, and hit events
 */
export function updateProjectileAuraBurn(projectiles, enemies, deltaTime, combat = {}) {
  if (deltaTime <= 0) return;
  const context = combat || {};
  const player = context.player || null;
  const random = typeof context.random === 'function' ? context.random : Math.random;
  const onHit = typeof context.onHit === 'function' ? context.onHit : null;
  const activeEnemies = enemies.getActiveEnemies();
  for (let index = 0; index < activeEnemies.length; index++) {
    const enemy = activeEnemies[index];
    if (!enemy.active || !enemy.projBurnStacks) continue;
    enemy.projBurnTimer -= deltaTime;
    enemy.projBurnTickTimer -= deltaTime;
    if (enemy.projBurnTimer <= 0) {
      enemy.projBurnStacks = 0;
      enemy.projBurnTimer = 0;
      enemy.projBurnTickTimer = 0;
      enemy.projBurnDamage = 0;
      continue;
    }
    if (enemy.projBurnTickTimer <= 0) {
      enemy.projBurnTickTimer += enemy.projBurnTickRate || 0.5;
      const burnDamage = (enemy.projBurnDamage || 0) * enemy.projBurnStacks;
      if (burnDamage > 0) {
        damageEnemy(enemy, burnDamage, player, enemies, random, onHit, `${enemy.projBurnSource || 'Projectile aura'} burn`);
      }
    }
  }
}
