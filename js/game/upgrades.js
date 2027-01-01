import {
  calculateUpgradeValue,
  formatStatWithUnit,
  formatHpValue,
  getHealingDisplay,
  getStatLabel,
  roundToTwoDecimals,
} from './stats.js';

/** @param {string} stat @returns {boolean} whether a stat needs decimal rounding */
function shouldRoundStat(stat) {
  return stat === 'maxHp' || stat === 'dodge' || stat === 'criticalChance';
}

/** Random in-run upgrade choices and data-driven stat changes. */
export class UpgradeSystem {
  /**
   * @param {object} config
   * @param {object} weapon
   * @param {object} player
   * @param {object} pickups
   * @param {() => number} [random]
   * @param {object} [runStats] mutable stats shared with the current run
   * @param {object} [secondaryWeapons] secondary weapon manager to synchronize
   */
  constructor(config, weapon, player, pickups, random = Math.random, runStats = null, secondaryWeapons = null) {
    this.config = config;
    this.weapon = weapon;
    this.player = player;
    this.pickups = pickups;
    this.random = random;
    this.runStats = runStats || {
      scoreMultiplier: 1,
      healLevel: 0,
      healTimer: 0,
      chainLightningLevel: 0,
    };
    this.secondaryWeapons = secondaryWeapons;
    this.levels = {};
    this.syncSecondaryUpgrades();
  }

  /** @returns {string} id of the current primary weapon definition */
  getWeaponId() {
    return this.weapon && this.weapon.definition ? this.weapon.definition.id : '';
  }

  /**
   * @param {object} definition upgrade definition
   * @returns {boolean} whether the upgrade may apply to the current primary
   * weapon. Upgrades with an `appliesTo` restriction only match that weapon
   * id; upgrades without it apply to any primary weapon as before.
   */
  isAllowedForWeapon(definition) {
    return !definition.appliesTo || definition.appliesTo === this.getWeaponId();
  }

  /** @returns {object[]} upgrades that can still be offered in this run */
  getAvailableUpgrades() {
    const available = [];
    for (let index = 0; index < this.config.upgrades.length; index++) {
      const definition = this.config.upgrades[index];
      if (definition.shopOnly) continue;
      if (!this.isAllowedForWeapon(definition)) continue;
      const level = this.levels[definition.id] || 0;
      if (level < definition.maxLevel) available.push(definition);
    }
    return available;
  }

  /**
   * @param {Set<string>|string[]} [excludedIds] IDs to avoid when alternatives exist
   * @returns {object[]} unique random upgrade choices
   */
  getChoices(excludedIds = null) {
    const available = this.getAvailableUpgrades();
    const excluded = new Set(excludedIds || []);
    const preferred = available.filter((definition) => !excluded.has(definition.id));
    const fallback = available.filter((definition) => excluded.has(definition.id));
    const choices = [];

    const takeRandom = (pool) => {
      const index = Math.min(pool.length - 1, Math.floor(this.random() * pool.length));
      choices.push(pool[index]);
      pool.splice(index, 1);
    };

    while (choices.length < this.config.choiceCount && preferred.length > 0) {
      takeRandom(preferred);
    }
    while (choices.length < this.config.choiceCount && fallback.length > 0) {
      takeRandom(fallback);
    }
    return choices;
  }

  /** @param {object[]} currentChoices @returns {boolean} whether a different choice is available */
  hasAlternativeChoices(currentChoices) {
    const currentIds = new Set(currentChoices.map((choice) => choice.id));
    return this.getAvailableUpgrades().some((definition) => !currentIds.has(definition.id));
  }

  /** @param {object} definition */
  getTarget(definition) {
    if (definition.target === 'weapon') return this.weapon.definition;
    if (definition.target === 'player') return this.player;
    if (definition.target === 'run') return this.runStats;
    return this.pickups;
  }

  /**
   * Describe the concrete stat changes a choice will make, including an active
   * secondary weapon and any immediate healing. Each effect carries the key of
   * the stat row to highlight and display-ready current/next values.
   * @param {object} definition upgrade definition
   * @returns {object[]} structured upgrade preview effects
   */
  getUpgradePreview(definition) {
    const effects = [];
    if (!this.isAllowedForWeapon(definition)) return effects;
    const addEffect = (target, stat, targetName, key) => {
      if (!target || !(stat in target)) return;
      const current = target[stat] ?? 0;
      const next = calculateUpgradeValue(definition, current);
      const currentDisplay = stat === 'maxHp'
        ? `${formatHpValue(current)} HP`
        : formatStatWithUnit(current, stat);
      const nextDisplay = stat === 'maxHp'
        ? `${formatHpValue(next)} HP`
        : formatStatWithUnit(next, stat);
      const label = `${targetName} ${getStatLabel(stat)}`;
      effects.push({
        key,
        label,
        current,
        next,
        currentDisplay,
        nextDisplay,
        text: `${label}: ${currentDisplay} → ${nextDisplay}`,
      });
    };

    const target = this.getTarget(definition);
    const targetName = definition.target === 'weapon'
      ? this.weapon.definition.name
      : definition.target === 'player'
        ? 'Knight'
        : definition.target === 'run' ? 'Run' : 'Pickups';
    const targetKey = definition.target === 'weapon'
      ? 'weapon'
      : definition.target === 'player'
        ? 'player'
        : definition.target === 'run' ? 'run' : 'pickups';
    addEffect(target, definition.stat, targetName, `${targetKey}:${definition.stat}`);

    if (
      definition.target === 'weapon'
      && !definition.appliesTo
      && this.secondaryWeapons
      && this.secondaryWeapons.hasActiveWeapon()
      && this.secondaryWeapons.definition
    ) {
      const secondaryStat = this.secondaryWeapons.activeType === 'aura_field'
        && definition.stat === 'cooldown'
        ? 'tickRate'
        : definition.stat;
      addEffect(
        this.secondaryWeapons.definition,
        secondaryStat,
        this.secondaryWeapons.getActiveWeaponName(),
        `secondary:${secondaryStat}`,
      );
    }

    if (definition.heal) {
      const nextHp = Math.min(
        this.player.maxHp,
        roundToTwoDecimals(this.player.hp + definition.heal),
      );
      const currentDisplay = `${formatHpValue(this.player.hp)} HP`;
      const nextDisplay = `${formatHpValue(nextHp)} HP`;
      effects.push({
        key: 'player:hp',
        label: 'Knight HP',
        current: this.player.hp,
        next: nextHp,
        currentDisplay,
        nextDisplay,
        text: `Knight HP: ${currentDisplay} → ${nextDisplay}`,
      });
    }

    if (definition.id === 'field_dressing' && this.config.healing) {
      const currentLevel = this.runStats.healLevel || 0;
      const nextLevel = currentLevel + definition.value;
      const currentDisplay = getHealingDisplay(this.config.healing, currentLevel);
      const nextDisplay = getHealingDisplay(this.config.healing, nextLevel);
      effects.push({
        key: 'run:passiveHealing',
        label: 'Passive healing',
        current: currentLevel,
        next: nextLevel,
        currentDisplay,
        nextDisplay,
        text: `Passive healing: ${currentDisplay} → ${nextDisplay}`,
      });
    }

    return effects;
  }

  /** Rebuild secondary weapon stats from the current owned upgrade levels. */
  syncSecondaryUpgrades() {
    if (this.secondaryWeapons && typeof this.secondaryWeapons.reapplyUpgrades === 'function') {
      this.secondaryWeapons.reapplyUpgrades(this.levels, this.config.upgrades);
    }
  }

  /**
   * Apply a stat operation without changing the owned upgrade level.
   * @param {object} definition
   * @param {boolean} [applyHeal]
   */
  applyStat(definition, applyHeal = true) {
    if (!this.isAllowedForWeapon(definition)) return;
    const target = this.getTarget(definition);
    const current = target[definition.stat] ?? 0;
    const next = calculateUpgradeValue(definition, current);
    target[definition.stat] = shouldRoundStat(definition.stat) ? roundToTwoDecimals(next) : next;
    if (applyHeal && definition.heal) {
      this.player.hp = Math.min(
        this.player.maxHp,
        roundToTwoDecimals(this.player.hp + definition.heal),
      );
    }
  }

  /**
   * @param {object} definition
   * @returns {boolean} whether the upgrade was applied
   */
  apply(definition) {
    if (!this.isAllowedForWeapon(definition)) return false;
    this.applyStat(definition);
    this.levels[definition.id] = (this.levels[definition.id] || 0) + 1;
    if (definition.target === 'weapon') this.syncSecondaryUpgrades();
    return true;
  }

  /** Reapply owned weapon upgrades after an evolved base weapon replaces its stats. */
  reapplyWeaponUpgrades() {
    for (let index = 0; index < this.config.upgrades.length; index++) {
      const definition = this.config.upgrades[index];
      if (definition.target !== 'weapon') continue;
      if (!this.isAllowedForWeapon(definition)) continue;
      const level = this.levels[definition.id] || 0;
      for (let levelIndex = 0; levelIndex < level; levelIndex++) {
        this.applyStat(definition, false);
      }
    }
    this.syncSecondaryUpgrades();
  }

  /**
   * Consume one upgrade level and reverse its stat effect.
   * @param {string} id
   * @returns {boolean} whether a component was consumed
   */
  consumeUpgrade(id) {
    const definition = this.config.upgrades.find((item) => item.id === id);
    if (!definition || !this.levels[id]) return false;
    if (!this.isAllowedForWeapon(definition)) return false;
    const target = this.getTarget(definition);
    const current = target[definition.stat] ?? 0;
    let previous = definition.operation === 'multiply'
      ? current / definition.value
      : current - definition.value;
    if (definition.min !== undefined) previous = Math.max(definition.min, previous);
    if (definition.max !== undefined) previous = Math.min(definition.max, previous);
    target[definition.stat] = shouldRoundStat(definition.stat) ? roundToTwoDecimals(previous) : previous;
    if (definition.stat === 'maxHp') this.player.hp = Math.min(this.player.hp, target.maxHp);
    this.levels[id]--;
    if (definition.target === 'weapon') this.syncSecondaryUpgrades();
    return true;
  }
}
