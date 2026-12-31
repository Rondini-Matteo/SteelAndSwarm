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
   * Fire at the nearest active enemy when the cooldown is ready.
   * @param {number} deltaTime
   * @param {object} player
   * @param {object} enemies
   * @param {object} projectiles
   */
  update(deltaTime, player, enemies, projectiles) {
    this.cooldown = Math.max(0, this.cooldown - deltaTime);
    if (this.cooldown > 0 || player.dead) return;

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
