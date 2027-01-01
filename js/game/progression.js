/** XP curve and pending level-up count for the current run. */
export class Progression {
  /** @param {object} config */
  constructor(config) {
    this.config = config;
    this.level = 1;
    this.xp = 0;
    this.xpToNext = config.xp.baseToNext;
    this.pendingLevels = 0;
  }

  /**
   * @param {number} amount
   * @returns {number} number of levels gained
   */
  addXp(amount) {
    this.xp += amount;
    let gained = 0;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level++;
      this.xpToNext = Math.floor(this.xpToNext * this.getGrowthForLevel(this.level));
      this.pendingLevels++;
      gained++;
    }
    return gained;
  }

  /**
   * @param {number} level level that has just been reached
   * @returns {number} growth to apply to the next XP requirement
   */
  getGrowthForLevel(level) {
    const xp = this.config.xp;
    const useLateGrowth = typeof xp.lateGrowthLevel === 'number'
      && typeof xp.lateGrowth === 'number'
      && level >= xp.lateGrowthLevel;
    return useLateGrowth ? xp.lateGrowth : xp.growth;
  }

  /** @returns {boolean} whether a pending level was consumed */
  consumeLevelUp() {
    if (this.pendingLevels <= 0) return false;
    this.pendingLevels--;
    return true;
  }
}
