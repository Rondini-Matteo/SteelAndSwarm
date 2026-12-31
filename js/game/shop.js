/** Data-driven meta-progression purchases and run bonuses. */
export class Shop {
  /**
   * @param {object} config shop.json data
   * @param {object} saveStore shared SaveStore instance
   * @param {object} weaponData weapon definitions used for unlocked weapon choices
   */
  constructor(config, saveStore, weaponData) {
    this.config = config;
    this.saveStore = saveStore;
    this.weaponData = weaponData;
    this.items = Array.isArray(config.items) ? config.items : [];
  }

  /** @returns {object} the current shared save */
  get save() {
    return this.saveStore.data;
  }

  /** @returns {object[]} configured shop items */
  getItems() {
    return this.items;
  }

  /** @param {string} id @returns {object|undefined} */
  getItem(id) {
    return this.items.find((item) => item.id === id);
  }

  /** @param {string} weaponId @returns {boolean} */
  isWeaponUnlocked(weaponId) {
    return this.save.unlockedWeapons.includes(weaponId);
  }

  /**
   * @param {object} item
   * @returns {number} owned level, or 1 for an unlocked weapon
   */
  getLevel(item) {
    if (!item) return 0;
    if (item.type === 'weapon_unlock') return this.isWeaponUnlocked(item.weaponId) ? 1 : 0;
    if (item.type === 'permanent') return this.save.permanent[item.metaKey] || 0;
    if (item.type === 'starting_upgrade') return this.save.startingUpgrades[item.upgradeId] || 0;
    return 0;
  }

  /**
   * @param {object} item
   * @returns {number|null} next price, or null when the item is maxed
   */
  getPrice(item) {
    const level = this.getLevel(item);
    const maxLevel = item.maxLevel === undefined ? 1 : item.maxLevel;
    if (level >= maxLevel) return null;
    const growth = item.priceGrowth === undefined ? 1 : item.priceGrowth;
    return Math.floor(item.price * Math.pow(growth, level));
  }

  /** @param {object} item @returns {boolean} */
  canPurchase(item) {
    const price = this.getPrice(item);
    return price !== null && this.save.coins >= price;
  }

  /**
   * Buy an item and persist the shared save immediately.
   * @param {string} itemId
   * @returns {{ok: boolean, reason?: string, price?: number, persisted?: boolean}}
   */
  purchase(itemId) {
    const item = this.getItem(itemId);
    if (!item) return { ok: false, reason: 'Unknown shop item.' };
    if (item.type === 'weapon_unlock' && this.isWeaponUnlocked(item.weaponId)) {
      return { ok: false, reason: 'Weapon already unlocked.' };
    }
    const price = this.getPrice(item);
    if (price === null) return { ok: false, reason: 'Item is already maxed.' };
    if (this.save.coins < price) return { ok: false, reason: 'Not enough coins.' };
    if (!['weapon_unlock', 'permanent', 'starting_upgrade'].includes(item.type)) {
      return { ok: false, reason: 'Unsupported shop item.' };
    }

    this.save.coins -= price;
    if (item.type === 'weapon_unlock') {
      this.save.unlockedWeapons.push(item.weaponId);
    } else if (item.type === 'permanent') {
      this.save.permanent[item.metaKey] = this.getLevel(item) + 1;
    } else if (item.type === 'starting_upgrade') {
      this.save.startingUpgrades[item.upgradeId] = this.getLevel(item) + 1;
    }

    const persisted = this.saveStore.persist();
    return { ok: true, price, persisted };
  }

  /**
   * @returns {object[]} unlocked base weapons available for a run, excluding fusion results
   */
  getUnlockedWeaponChoices() {
    const weapons = this.weaponData && this.weaponData.weapons ? this.weaponData.weapons : {};
    const fusions = this.weaponData && Array.isArray(this.weaponData.fusions)
      ? this.weaponData.fusions
      : [];
    const fusionResults = new Set(fusions.map((recipe) => recipe.result));
    return Object.entries(weapons)
      .filter(([id]) => this.isWeaponUnlocked(id) && !fusionResults.has(id))
      .map(([id, definition]) => ({ id, definition }));
  }

  /** Apply permanent player/pickup stats to a new run. */
  applyRunBonuses(player, pickups) {
    for (const item of this.items) {
      if (item.type !== 'permanent' || item.target === 'xp') continue;
      const level = this.getLevel(item);
      if (level <= 0) continue;
      const target = item.target === 'pickups' ? pickups : player;
      const current = target[item.stat];
      if (item.operation === 'multiply') {
        target[item.stat] = current * Math.pow(item.value, level);
      } else {
        target[item.stat] = current + item.value * level;
      }
      if (item.stat === 'maxHp') player.hp = player.maxHp;
    }
  }

  /** Apply purchased starting upgrades through the normal in-run upgrade system. */
  applyStartingUpgrades(upgradeSystem) {
    for (const definition of upgradeSystem.config.upgrades) {
      const owned = this.save.startingUpgrades[definition.id] || 0;
      const level = Math.min(owned, definition.maxLevel);
      for (let index = 0; index < level; index++) upgradeSystem.apply(definition);
    }
  }

  /** @returns {number} XP multiplier from permanent luck upgrades */
  getXpMultiplier() {
    let multiplier = 1;
    for (const item of this.items) {
      if (item.type !== 'permanent' || item.target !== 'xp') continue;
      const level = this.getLevel(item);
      if (item.operation === 'multiply') multiplier *= Math.pow(item.value, level);
      else multiplier += item.value * level;
    }
    return multiplier;
  }

  /** Reset all persistent meta-progression. */
  reset() {
    return this.saveStore.reset();
  }
}
