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
    // Id of the recipe whose primaryOverrides were last applied to the
    // primary weapon, so each recipe's overrides apply exactly once.
    this.appliedPrimaryRecipeId = null;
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
    // Primary-side evolution effects (e.g. Divine Judgment slam bolts) apply
    // once when the recipe activates. Evolutions are monotonic within a run
    // (irreversible fusion, permanent secondary level), so no revert is needed.
    const recipeId = recipe ? recipe.id : null;
    if (recipeId !== this.appliedPrimaryRecipeId) {
      this.appliedPrimaryRecipeId = recipeId;
      if (
        recipe && recipe.primaryOverrides
        && this.primaryWeapon && typeof this.primaryWeapon.applyOverrides === 'function'
      ) {
        this.primaryWeapon.applyOverrides(recipe.primaryOverrides);
      }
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
