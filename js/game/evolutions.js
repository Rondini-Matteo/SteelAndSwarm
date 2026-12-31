/**
 * Resolves automatic secondary weapon evolutions from the primary weapon,
 * secondary weapon type, and run-scoped secondary level.
 */
export class SecondaryEvolutionSystem {
  /**
   * @param {object} config secondaryWeapons.json data
   * @param {object} primaryWeapon primary Weapon instance
   * @param {object} secondaryWeapons SecondaryWeaponManager instance
   * @param {object} projectiles primary ProjectilePool instance
   */
  constructor(config, primaryWeapon, secondaryWeapons, projectiles) {
    this.config = config || {};
    this.primaryWeapon = primaryWeapon;
    this.secondaryWeapons = secondaryWeapons;
    this.projectiles = projectiles;
    this.activeEvolution = null;
  }

  /** @returns {object|null} active evolution recipe */
  getActiveEvolution() {
    return this.activeEvolution;
  }

  /**
   * Recompute the active recipe and apply it to combat systems.
   * @returns {object|null} newly activated recipe, or null when unchanged
   */
  refresh() {
    const recipe = this.findRecipe();
    const previous = this.activeEvolution;
    const changed = Boolean(recipe && (!previous || previous.id !== recipe.id));
    this.activeEvolution = recipe;
    if (this.secondaryWeapons && typeof this.secondaryWeapons.setEvolution === 'function') {
      this.secondaryWeapons.setEvolution(recipe);
    }
    if (this.projectiles && typeof this.projectiles.setProjectileAura === 'function') {
      this.projectiles.setProjectileAura(recipe && recipe.projectileAura ? recipe.projectileAura : null);
    }
    return changed ? recipe : null;
  }

  /** @returns {object|null} matching configured evolution recipe */
  findRecipe() {
    const primaryId = this.primaryWeapon && this.primaryWeapon.definition
      ? this.primaryWeapon.definition.id
      : '';
    const secondaryId = this.secondaryWeapons
      ? this.secondaryWeapons.getActiveWeaponType()
      : '';
    if (!primaryId || !secondaryId) return null;
    const level = this.secondaryWeapons.getLevel();
    const recipes = Array.isArray(this.config.evolutions) ? this.config.evolutions : [];
    return recipes.find((recipe) => (
      recipe.primary === primaryId
      && recipe.secondary === secondaryId
      && level >= (recipe.secondaryLevel || this.secondaryWeapons.getMaxLevel())
    )) || null;
  }
}
