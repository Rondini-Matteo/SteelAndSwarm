import { applyChainLightning, applyDamageOverTime, damageEnemy } from './combat.js';

/** Automatic weapon logic and irreversible fusion recipes. */
export class Weapon {
  /**
   * @param {object} config
   * @param {string} [startingWeapon] unlocked weapon selected for this run
   */
  constructor(config, startingWeapon = config.startingWeapon) {
    const definition = config.weapons[startingWeapon] || config.weapons[config.startingWeapon];
    this.definition = { ...definition };
    this.cooldown = 0;
    this.onFire = null;
  }

  /** @param {object} definition */
  evolve(definition) {
    Object.assign(this.definition, definition);
    this.cooldown = 0;
  }

  /**
   * Apply evolution-provided stat overrides to the primary definition
   * (e.g. Judgment's Divine Judgment slam bolts). Evolution recipes are
   * monotonic within a run (irreversible fusion, permanent secondary
   * level), so overrides are applied once when the recipe activates.
   * @param {object} overrides stat overrides from the evolution recipe
   */
  applyOverrides(overrides) {
    Object.assign(this.definition, overrides);
    this.cooldown = 0;
  }

  /**
   * Fire at the nearest active enemy when the cooldown is ready.
   * Projectile weapons fire pooled projectiles; melee weapons (arc slash or
   * AoE slam) resolve damage directly against enemies in range.
   * @param {number} deltaTime
   * @param {object} player
   * @param {object} enemies
   * @param {object} projectiles
   * @param {object} [context] melee context: effects pool and combat context
   */
  update(deltaTime, player, enemies, projectiles, context = {}) {
    this.cooldown = Math.max(0, this.cooldown - deltaTime);
    if (this.cooldown > 0 || player.dead) return;

    if (this.definition.melee) {
      this.updateMelee(player, enemies, context);
      return;
    }

    let target = null;
    let nearestDistanceSq = this.definition.range * this.definition.range;
    const activeEnemies = enemies.getActiveEnemies();
    for (let index = 0; index < activeEnemies.length; index++) {
      const enemy = activeEnemies[index];
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq <= nearestDistanceSq) {
        nearestDistanceSq = distanceSq;
        target = enemy;
      }
    }
    if (!target) return;

    const count = this.definition.projectileCount || 1;
    const spread = this.definition.spread || 0;
    const baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    const angles = [];
    if (this.definition.pattern === 'cross') {
      // Cross patterns distribute projectiles evenly around the target angle,
      // so one arm always points at the nearest enemy instead of fixed cardinal directions.
      const step = (Math.PI * 2) / count;
      for (let index = 0; index < count; index++) {
        angles.push(baseAngle + index * step);
      }
    } else {
      for (let index = 0; index < count; index++) {
        const offset = (index - (count - 1) / 2) * spread;
        angles.push(baseAngle + offset);
      }
    }
    let fired = false;
    for (let index = 0; index < angles.length; index++) {
      const angle = angles[index];
      const targetX = player.x + Math.cos(angle) * this.definition.range;
      const targetY = player.y + Math.sin(angle) * this.definition.range;
      if (projectiles.fire(player.x, player.y, targetX, targetY)) fired = true;
    }
    if (fired) {
      this.cooldown = this.definition.cooldown;
      if (this.onFire) this.onFire();
    }
  }

  /**
   * Resolve a melee attack: arc slash toward the nearest enemy, or AoE slam
   * around the player. Damages enemies in range, applies stun and lifesteal,
   * and spawns pooled VFX through the context.
   * @param {object} player
   * @param {object} enemies
   * @param {object} context effects pool and combat context
   */
  updateMelee(player, enemies, context) {
    const { effects = null, combatContext = null } = context;
    const activeEnemies = enemies.getActiveEnemies();
    const random = combatContext && typeof combatContext.random === 'function'
      ? combatContext.random
      : Math.random;
    const onHit = combatContext && typeof combatContext.onHit === 'function'
      ? combatContext.onHit
      : null;
    const chainConfig = combatContext ? combatContext.chainConfig : null;
    const runStats = combatContext ? combatContext.runStats : null;
    const sourceName = this.definition.name || 'Melee weapon';
    // Butcher's Field: arc slashes cause bleeding; Holy Execution: arc
    // slashes call a holy bolt on every enemy hit.
    const slashBleed = this.definition.slashBleed || null;
    const slashSmite = this.definition.slashSmite || null;
    let hitCount = 0;

    if (this.definition.melee === 'arc') {
      // Find the nearest enemy within range to aim the slash.
      let target = null;
      let nearestDistanceSq = this.definition.range * this.definition.range;
      for (let index = 0; index < activeEnemies.length; index++) {
        const enemy = activeEnemies[index];
        const dx = enemy.x - player.x;
        const dy = enemy.y - player.y;
        const distanceSq = dx * dx + dy * dy;
        if (distanceSq <= nearestDistanceSq) {
          nearestDistanceSq = distanceSq;
          target = enemy;
        }
      }
      if (!target) return;

      const baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
      const arc = this.definition.arc || Math.PI / 3;
      const halfArc = arc / 2;
      const range = this.definition.range;

      for (let index = 0; index < activeEnemies.length; index++) {
        const enemy = activeEnemies[index];
        const dx = enemy.x - player.x;
        const dy = enemy.y - player.y;
        const hitRadius = range + enemy.radius;
        if (dx * dx + dy * dy > hitRadius * hitRadius) continue;

        const angleToEnemy = Math.atan2(dy, dx);
        let angleDiff = Math.abs(angleToEnemy - baseAngle);
        if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;
        if (angleDiff > halfArc) continue;

        damageEnemy(enemy, this.definition.damage, player, enemies, random, onHit, sourceName);
        if (chainConfig && runStats) {
          applyChainLightning(
            enemy,
            this.definition.damage,
            enemies,
            player,
            runStats,
            chainConfig,
            random,
            combatContext,
          );
        }
        if (slashBleed) {
          applyDamageOverTime(
            enemy,
            'bleed',
            slashBleed,
            this.definition.damage,
            slashBleed.source || sourceName,
          );
        }
        if (slashSmite) {
          damageEnemy(
            enemy,
            slashSmite.damage || this.definition.damage,
            player,
            enemies,
            random,
            onHit,
            slashSmite.source || sourceName,
          );
          if (effects && typeof effects.spawnSmite === 'function') {
            effects.spawnSmite(enemy.x, enemy.y, slashSmite.color);
          }
        }
        hitCount++;

        if (this.definition.lifestealPerHit > 0 && player.hp < player.maxHp) {
          player.hp = Math.min(player.maxHp, player.hp + this.definition.lifestealPerHit);
        }
      }

      if (hitCount > 0 && effects) {
        effects.spawnSlashArc(player.x, player.y, baseAngle, arc, range, this.definition.color);
      }
    } else if (this.definition.melee === 'aoe') {
      const radius = this.definition.radius;
      const stunDuration = this.definition.stun || 0;
      // Divine Judgment: each slam calls a holy bolt on every stunned enemy.
      const slamSmite = this.definition.slamSmite || null;

      // Area slams can disperse incoming enemy projectiles.
      const clearChance = this.definition.projectileClearChance || 0;
      if (clearChance > 0 && enemies.projectiles && typeof enemies.projectiles.clearInRadius === 'function') {
        enemies.projectiles.clearInRadius(player.x, player.y, radius, clearChance, random);
      }

      for (let index = 0; index < activeEnemies.length; index++) {
        const enemy = activeEnemies[index];
        const dx = enemy.x - player.x;
        const dy = enemy.y - player.y;
        const hitRadius = radius + enemy.radius;
        if (dx * dx + dy * dy > hitRadius * hitRadius) continue;

        damageEnemy(enemy, this.definition.damage, player, enemies, random, onHit, sourceName);
        if (chainConfig && runStats) {
          applyChainLightning(
            enemy,
            this.definition.damage,
            enemies,
            player,
            runStats,
            chainConfig,
            random,
            combatContext,
          );
        }
        if (stunDuration > 0) {
          enemy.stunTimer = Math.max(enemy.stunTimer || 0, stunDuration);
        }
        if (slamSmite) {
          damageEnemy(
            enemy,
            slamSmite.damage || this.definition.damage,
            player,
            enemies,
            random,
            onHit,
            slamSmite.source || sourceName,
          );
          if (effects && typeof effects.spawnSmite === 'function') {
            effects.spawnSmite(enemy.x, enemy.y, slamSmite.color);
          }
        }
        hitCount++;
      }

      if (hitCount > 0 && effects) {
        effects.spawnSlamRing(player.x, player.y, radius, this.definition.color);
      }
    }

    if (hitCount > 0) {
      this.cooldown = this.definition.cooldown;
      if (this.onFire) this.onFire();
    }
  }
}

/** Recipes and irreversible weapon evolution for the current run. */
export class FusionSystem {
  /**
   * @param {object} weaponData
   * @param {object} progressionData
   * @param {Weapon} weapon
   * @param {object} upgradeSystem
   */
  constructor(weaponData, progressionData, weapon, upgradeSystem) {
    this.weaponData = weaponData;
    this.weapon = weapon;
    this.upgradeSystem = upgradeSystem;
    this.fusedRecipes = new Set();
    this.recipes = weaponData.fusions.map((recipe) => {
      const upgrade = progressionData.upgrades.find((item) => item.id === recipe.upgrade);
      return {
        ...recipe,
        weaponName: weaponData.weapons[recipe.weapon].name,
        resultName: weaponData.weapons[recipe.result].name,
        upgradeName: upgrade ? upgrade.name : recipe.upgrade,
      };
    });
  }

  /** @returns {object[]} configured fusion recipes */
  getRecipes() {
    return this.recipes;
  }

  /**
   * @returns {Set<string>} upgrade IDs that can complete a recipe with the current weapon
   */
  getFusionComponentIds() {
    const componentIds = new Set();
    for (const recipe of this.recipes) {
      if (!this.fusedRecipes.has(recipe.id) && this.weapon.definition.id === recipe.weapon) {
        componentIds.add(recipe.upgrade);
      }
    }
    return componentIds;
  }

  /** @param {object} recipe */
  canFuse(recipe) {
    return !this.fusedRecipes.has(recipe.id)
      && this.weapon.definition.id === recipe.weapon
      && (this.upgradeSystem.levels[recipe.upgrade] || 0) > 0;
  }

  /**
   * @param {string} recipeId
   * @returns {boolean} whether the fusion was completed
   */
  fuse(recipeId) {
    const recipe = this.recipes.find((item) => item.id === recipeId);
    if (!recipe || !this.canFuse(recipe)) return false;
    if (!this.upgradeSystem.consumeUpgrade(recipe.upgrade)) return false;
    this.weapon.evolve(this.weaponData.weapons[recipe.result]);
    this.upgradeSystem.reapplyWeaponUpgrades();
    this.fusedRecipes.add(recipeId);
    return true;
  }
}
