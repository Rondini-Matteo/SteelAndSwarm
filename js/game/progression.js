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
      this.xpToNext = Math.floor(this.xpToNext * this.config.xp.growth);
      this.level++;
      this.pendingLevels++;
      gained++;
    }
    return gained;
  }

  /** @returns {boolean} whether a pending level was consumed */
  consumeLevelUp() {
    if (this.pendingLevels <= 0) return false;
    this.pendingLevels--;
    return true;
  }
}
