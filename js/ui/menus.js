import { renderStatsSections } from './stats.js';
import { renderRunRecap } from './recap.js';
import { fillIcon } from './icons.js';
import { formatStatWithUnit, getStatLabel } from '../game/stats.js';

const SECONDARY_WEAPON_STAT_KEYS = [
  'damage',
  'cooldown',
  'tickRate',
  'radius',
  'range',
  'speedFactor',
  'projectileCount',
  'pierce',
  'lifestealPerShot',
  'phaseInterval',
  'maxCharges',
];

/** @param {object} definition @returns {{key: string, value: number}[]} displayable stats */
function getSecondaryWeaponStats(definition) {
  const stats = [];
  for (const key of SECONDARY_WEAPON_STAT_KEYS) {
    if (typeof definition[key] === 'number') stats.push({ key, value: definition[key] });
  }
  return stats;
}

/** @param {HTMLElement} container @param {{key: string, value: number}[]} stats */
function renderSecondaryWeaponStats(container, stats) {
  container.textContent = '';
  for (const { key, value } of stats) {
    const row = document.createElement('span');
    row.className = 'stats-row';
    row.dataset.stat = key;
    const label = document.createElement('span');
    label.className = 'stats-row-label';
    label.textContent = getStatLabel(key);
    const statValue = document.createElement('span');
    statValue.className = 'stats-row-value';
    statValue.textContent = formatStatWithUnit(value, key);
    row.append(label, statValue);
    container.append(row);
  }
}

/** Accessible native-dialog controllers for level-up and run results. */
export class LevelUpDialog {
  constructor() {
    this.dialog = document.querySelector('#level-up-dialog');
    this.title = document.querySelector('#level-up-title');
    this.fusionLegend = document.querySelector('#level-up-fusion-legend');
    this.statsContainer = document.querySelector('#level-up-stats');
    this.statsSections = [];
    this.getUpgradeEffects = null;
    this.getLevelText = null;
    this.hoveredIndex = null;
    this.focusedIndex = null;
    this.activeEffects = [];
    this.buttons = Array.from(document.querySelectorAll('#level-up-choices button'));
    this.choices = [];
    this.onChoose = null;
    this.rerollButton = document.querySelector('#level-up-reroll');
    this.onReroll = null;
    this.rerollsRemaining = 0;
    this.buttonListeners = [];
    this.previewListeners = [];
    this.handleCancel = (event) => event.preventDefault();

    this.buttons.forEach((button, index) => {
      const listener = () => {
        const choice = this.choices[index];
        if (!choice) return;
        const callback = this.onChoose;
        this.close();
        if (callback) callback(choice);
      };
      this.buttonListeners.push({ button, listener });
      button.addEventListener('click', listener);
      this.addPreviewListeners(button, index);
    });
    this.handleReroll = () => {
      if (this.onReroll && this.rerollButton && !this.rerollButton.disabled) {
        this.onReroll();
      }
    };
    if (this.rerollButton) this.rerollButton.addEventListener('click', this.handleReroll);
    this.dialog.addEventListener('cancel', this.handleCancel);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** Link pointer and keyboard focus to the corresponding stat preview. */
  addPreviewListeners(button, index) {
    const listeners = [
      ['pointerenter', () => {
        this.hoveredIndex = index;
        this.renderStats();
      }],
      ['pointerleave', () => {
        if (this.hoveredIndex === index) this.hoveredIndex = null;
        this.renderStats();
      }],
      ['focus', () => {
        this.focusedIndex = index;
        this.renderStats();
      }],
      ['blur', () => {
        if (this.focusedIndex === index) this.focusedIndex = null;
        this.renderStats();
      }],
    ];
    for (const [type, listener] of listeners) {
      button.addEventListener(type, listener);
      this.previewListeners.push({ button, type, listener });
    }
  }

  /** Render stats with the currently hovered or focused upgrade's effects. */
  renderStats() {
    if (!this.statsContainer) return;
    const index = this.hoveredIndex !== null ? this.hoveredIndex : this.focusedIndex;
    const choice = index === null ? null : this.choices[index];
    const effects = choice && this.getUpgradeEffects ? this.getUpgradeEffects(choice) : [];
    const effectList = Array.isArray(effects) ? effects : effects ? [effects] : [];
    this.activeEffects = effectList.filter((effect) => typeof effect !== 'string');
    renderStatsSections(this.statsContainer, this.statsSections, this.activeEffects);
  }

  /**
   * @param {number} level
   * @param {object[]} choices
   * @param {(choice: object) => void} onChoose
   * @param {Set<string>} [fusionComponents] upgrade IDs compatible with the current weapon
   * @param {object} [stats] current stats view model
   * @param {object[]} [stats.sections] display-ready stat sections
   * @param {(choice: object) => object[]} [stats.getEffects] structured upgrade preview provider
   * @param {(choice: object) => string} [stats.getLevelText] current/next level label provider
   * @param {object} [reroll] reroll state and callback
   * @param {number} [reroll.remaining] remaining rerolls in this run
   * @param {boolean} [reroll.canReroll] whether a different choice is available
   * @param {() => void} [reroll.onReroll] generate and display new choices
   * @param {string} [ownedWeaponId] id of the current primary weapon, used to
   * filter out upgrades restricted by `appliesTo` to a different weapon
   */
  show(level, choices, onChoose, fusionComponents = new Set(), stats = null, reroll = null, ownedWeaponId = null) {
    if (ownedWeaponId) {
      choices = choices.filter((choice) => !choice.appliesTo || choice.appliesTo === ownedWeaponId);
    }
    this.choices = choices;
    this.onChoose = onChoose;
    this.onReroll = reroll && typeof reroll.onReroll === 'function' ? reroll.onReroll : null;
    this.rerollsRemaining = reroll && typeof reroll.remaining === 'number' ? reroll.remaining : 0;
    this.statsSections = stats && Array.isArray(stats.sections) ? stats.sections : [];
    this.getUpgradeEffects = stats && typeof stats.getEffects === 'function'
      ? stats.getEffects
      : null;
    this.getLevelText = stats && typeof stats.getLevelText === 'function'
      ? stats.getLevelText
      : null;
    this.hoveredIndex = null;
    this.focusedIndex = null;
    this.activeEffects = [];
    if (this.rerollButton) {
      const hasReroll = Boolean(this.onReroll);
      this.rerollButton.hidden = !hasReroll;
      this.rerollButton.textContent = `RE-ROLL (${this.rerollsRemaining})`;
      this.rerollButton.disabled = !hasReroll
        || !(reroll && reroll.canReroll)
        || this.rerollsRemaining <= 0;
      this.rerollButton.setAttribute(
        'aria-label',
        `Re-roll upgrade choices. ${this.rerollsRemaining} rerolls remaining.`,
      );
    }
    if (this.statsContainer) {
      this.statsContainer.hidden = this.statsSections.length === 0;
      this.renderStats();
    }
    this.title.textContent = `Level ${level} — choose an upgrade`;
    const components = fusionComponents || new Set();
    let hasFusionComponent = false;
    for (let index = 0; index < this.buttons.length; index++) {
      const button = this.buttons[index];
      const choice = choices[index];
      const isFusionComponent = Boolean(choice && components.has(choice.id));
      if (isFusionComponent) hasFusionComponent = true;
      const label = choice ? `${choice.name}: ${choice.description}` : '';
      const effects = (choice && this.getUpgradeEffects ? this.getUpgradeEffects(choice) : []) || [];
      const effectText = effects
        .map((effect) => typeof effect === 'string' ? effect : effect.text)
        .filter(Boolean)
        .join(' • ');
      const levelText = choice && this.getLevelText ? this.getLevelText(choice) : '';
      button.hidden = !choice;
      button.className = isFusionComponent ? 'fusion-choice' : '';
      button.textContent = '';
      if (choice) {
        const icon = document.createElement('span');
        icon.className = 'upgrade-icon icon-placeholder';
        icon.dataset.upgradeIcon = choice.id;
        icon.setAttribute('aria-hidden', 'true');
        fillIcon(icon);
        const content = document.createElement('span');
        content.className = 'upgrade-choice-content';
        const name = document.createElement('strong');
        name.textContent = `${isFusionComponent ? '⚒ ' : ''}${choice.name}${levelText ? ` · ${levelText}` : ''}`;
        const description = document.createElement('span');
        description.className = 'upgrade-description';
        description.textContent = choice.description;
        content.append(name, description);
        if (effectText) {
          const effect = document.createElement('span');
          effect.className = 'upgrade-effect';
          effect.textContent = effectText;
          content.append(effect);
        }
        button.append(icon, content);
      }
      const titleParts = [label];
      if (levelText) titleParts.push(levelText);
      if (isFusionComponent) titleParts.push('Fusion component — combine it at the Forge.');
      if (effectText) titleParts.push(effectText);
      button.title = choice ? titleParts.join('\n') : '';
      button.setAttribute(
        'aria-label',
        choice
          ? `${isFusionComponent ? 'Fusion component. ' : ''}${label}${levelText ? ` ${levelText}` : ''}${effectText ? ` ${effectText}` : ''}`
          : '',
      );
    }
    if (this.fusionLegend) this.fusionLegend.hidden = !hasFusionComponent;

    if (!this.dialog.open) {
      if (typeof this.dialog.showModal === 'function') this.dialog.showModal();
      else this.dialog.setAttribute('open', '');
    }

    for (let index = 0; index < this.buttons.length; index++) {
      if (!this.buttons[index].hidden) {
        this.buttons[index].focus();
        break;
      }
    }
  }

  /** Close the dialog and restore normal page focus. */
  close() {
    this.hoveredIndex = null;
    this.focusedIndex = null;
    this.activeEffects = [];
    this.onReroll = null;
    if (typeof this.dialog.close === 'function') this.dialog.close();
    else this.dialog.removeAttribute('open');
  }

  /** Remove listeners when a session is replaced by a restart. */
  destroy() {
    for (const { button, listener } of this.buttonListeners) {
      button.removeEventListener('click', listener);
    }
    this.buttonListeners = [];
    for (const { button, type, listener } of this.previewListeners) {
      button.removeEventListener(type, listener);
    }
    this.previewListeners = [];
    if (this.rerollButton) this.rerollButton.removeEventListener('click', this.handleReroll);
    this.dialog.removeEventListener('cancel', this.handleCancel);
    this.close();
  }
}

/** Native dialog for choosing one secondary weapon after a boss defeat. */
export class SecondaryWeaponDialog {
  constructor() {
    this.dialog = document.querySelector('#secondary-weapon-dialog');
    this.buttons = Array.from(document.querySelectorAll('#secondary-weapon-choices [data-secondary-choice]'));
    this.skipButton = document.querySelector('#secondary-weapon-skip');
    this.choices = [];
    this.onChoose = null;
    this.buttonListeners = [];
    this.handleCancel = (event) => event.preventDefault();

    this.buttons.forEach((button, index) => {
      const listener = () => {
        const choice = this.choices[index];
        if (!choice) return;
        const callback = this.onChoose;
        this.onChoose = null;
        this.close();
        if (callback) callback(choice);
      };
      this.buttonListeners.push({ button, listener });
      button.addEventListener('click', listener);
    });
    this.handleSkip = () => {
      const callback = this.onChoose;
      this.onChoose = null;
      this.close();
      if (callback) callback(null);
    };
    this.skipButton.addEventListener('click', this.handleSkip);
    this.dialog.addEventListener('cancel', this.handleCancel);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /**
   * @param {object[]} choices configured secondary weapon choices
   * @param {(choice: object|null) => void} onChoose null means Skip
   */
  show(choices, onChoose) {
    this.choices = choices;
    this.onChoose = onChoose;
    for (let index = 0; index < this.buttons.length; index++) {
      const button = this.buttons[index];
      const choice = choices[index];
      const definition = choice && choice.definition ? choice.definition : {};
      const stats = choice ? getSecondaryWeaponStats(definition) : [];
      const name = button.querySelector('.secondary-weapon-name');
      const description = button.querySelector('.secondary-weapon-description');
      const statsContainer = button.querySelector('.secondary-weapon-stats');
      const icon = button.querySelector('.secondary-weapon-icon');
      button.hidden = !choice;
      name.textContent = choice ? choice.name : '';
      description.textContent = choice ? choice.description : '';
      renderSecondaryWeaponStats(statsContainer, stats);
      if (icon) {
        icon.dataset.weaponIcon = choice ? choice.id : '';
        if (choice) fillIcon(icon);
      }
      button.title = choice ? choice.description : '';
      const statText = stats
        .map(({ key, value }) => `${getStatLabel(key)}: ${formatStatWithUnit(value, key)}`)
        .join(' • ');
      button.setAttribute(
        'aria-label',
        choice
          ? `${choice.name}: ${choice.description}${statText ? ` ${statText}` : ''}`
          : '',
      );
    }

    if (this.dialog.open) return;
    if (typeof this.dialog.showModal === 'function') this.dialog.showModal();
    else this.dialog.setAttribute('open', '');

    const firstChoice = this.buttons.find((button) => !button.hidden);
    (firstChoice || this.skipButton).focus();
  }

  /** Close the dialog and restore normal page focus. */
  close() {
    if (typeof this.dialog.close === 'function') this.dialog.close();
    else this.dialog.removeAttribute('open');
  }

  /** Remove listeners owned by this dialog. */
  destroy() {
    for (const { button, listener } of this.buttonListeners) {
      button.removeEventListener('click', listener);
    }
    this.buttonListeners = [];
    this.skipButton.removeEventListener('click', this.handleSkip);
    this.dialog.removeEventListener('cancel', this.handleCancel);
    this.close();
  }
}

/** Native modal announcing an automatic secondary weapon evolution. */
export class SecondaryEvolutionDialog {
  constructor() {
    this.dialog = document.querySelector('#secondary-evolution-dialog');
    this.name = document.querySelector('#secondary-evolution-name');
    this.description = document.querySelector('#secondary-evolution-description');
    this.okButton = document.querySelector('#secondary-evolution-ok');
    this.handleOk = () => this.close();
    this.handleCancel = (event) => event.preventDefault();
    this.okButton.addEventListener('click', this.handleOk);
    this.dialog.addEventListener('cancel', this.handleCancel);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** @param {object} evolution activated evolution recipe */
  show(evolution) {
    this.name.textContent = evolution.name || 'Secondary weapon evolved';
    this.description.textContent = evolution.description || '';
    if (!this.dialog.open) {
      if (typeof this.dialog.showModal === 'function') this.dialog.showModal();
      else this.dialog.setAttribute('open', '');
    }
    this.okButton.focus();
  }

  close() {
    if (typeof this.dialog.close === 'function') this.dialog.close();
    else this.dialog.removeAttribute('open');
  }

  destroy() {
    this.okButton.removeEventListener('click', this.handleOk);
    this.dialog.removeEventListener('cancel', this.handleCancel);
    this.close();
  }
}

/** Native dialog showing the score/coins earned and actions after death. */
export class GameOverDialog {
  /**
   * @param {object} options
   * @param {() => void} [options.onRestart]
   * @param {(result: object) => void} [options.onOpenShop]
   * @param {() => number} [options.getTotalCoins]
   * @param {object} [options.enemyData] enemies.json data for recap icons
   * @param {object} [options.progressionData] progression.json data for recap upgrades
   */
  constructor({ onRestart = null, onOpenShop = null, getTotalCoins = null, enemyData = null, progressionData = null } = {}) {
    this.dialog = document.querySelector('#game-over-dialog');
    this.titleElement = document.querySelector('#game-over-title');
    this.resultText = document.querySelector('#game-over-result');
    this.recapContent = document.querySelector('#game-over-recap');
    this.restartButton = document.querySelector('#game-over-restart');
    this.shopButton = document.querySelector('#game-over-shop');
    this.onRestart = onRestart;
    this.onOpenShop = onOpenShop;
    this.getTotalCoins = getTotalCoins;
    this.enemyData = enemyData;
    this.progressionData = progressionData;
    this.result = null;

    this.handleRestart = () => {
      this.close();
      if (this.onRestart) this.onRestart();
    };
    this.handleShop = () => {
      if (this.onOpenShop && this.result) this.onOpenShop(this.result);
    };
    this.handleCancel = (event) => event.preventDefault();
    this.restartButton.addEventListener('click', this.handleRestart);
    this.shopButton.addEventListener('click', this.handleShop);
    this.dialog.addEventListener('cancel', this.handleCancel);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** Refresh the result text, including the latest persistent coin balance. */
  refresh() {
    if (!this.result) return;
    const totalCoins = this.getTotalCoins ? this.getTotalCoins() : this.result.totalCoins;
    this.resultText.textContent = `Score ${this.result.score} | Wave ${this.result.wave} | `
      + `Coins earned ${this.result.coinsEarned} | Total coins ${totalCoins}`;
  }

  /** @param {object} result run result from the session */
  show(result) {
    this.result = result;
    this.refresh();
    if (this.titleElement) {
      this.titleElement.textContent = result && result.quit ? 'Run ended' : 'Defeated';
    }
    if (this.recapContent) {
      renderRunRecap(this.recapContent, result, this.enemyData, this.progressionData);
    }
    if (!this.dialog.open) {
      if (typeof this.dialog.showModal === 'function') this.dialog.showModal();
      else this.dialog.setAttribute('open', '');
    }
    this.restartButton.focus();
  }

  /** Close the result dialog. */
  close() {
    if (typeof this.dialog.close === 'function') this.dialog.close();
    else this.dialog.removeAttribute('open');
  }

  /** Remove listeners owned by this dialog. */
  destroy() {
    this.restartButton.removeEventListener('click', this.handleRestart);
    this.shopButton.removeEventListener('click', this.handleShop);
    this.dialog.removeEventListener('cancel', this.handleCancel);
    this.close();
  }
}

/** Initial menu for starting a run or opening the persistent shop first. */
export class MainMenuDialog {
  /**
   * @param {object} options
   * @param {() => void} [options.onStart] called after START closes the menu
   * @param {() => void} [options.onShop] called without closing the menu
   * @param {() => void} [options.onOptions] called without closing the menu
   */
  constructor({ onStart = null, onShop = null, onOptions = null } = {}) {
    this.dialog = document.querySelector('#main-menu-dialog');
    this.startButton = document.querySelector('#main-menu-start');
    this.shopButton = document.querySelector('#main-menu-shop');
    this.optionsButton = document.querySelector('#main-menu-options');
    this.onStart = onStart;
    this.onShop = onShop;
    this.onOptions = onOptions;
    this.handleStart = () => {
      this.close();
      if (this.onStart) this.onStart();
    };
    this.handleShop = () => {
      if (this.onShop) this.onShop();
    };
    this.handleOptions = () => {
      if (this.onOptions) this.onOptions();
    };
    this.handleCancel = (event) => event.preventDefault();
    this.startButton.addEventListener('click', this.handleStart);
    this.shopButton.addEventListener('click', this.handleShop);
    this.optionsButton.addEventListener('click', this.handleOptions);
    this.dialog.addEventListener('cancel', this.handleCancel);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** Show the initial menu and focus START. */
  show() {
    if (!this.dialog.open) {
      if (typeof this.dialog.showModal === 'function') this.dialog.showModal();
      else this.dialog.setAttribute('open', '');
    }
    this.startButton.focus();
  }

  /** Close the initial menu. */
  close() {
    if (typeof this.dialog.close === 'function') this.dialog.close();
    else this.dialog.removeAttribute('open');
  }

  /** Remove listeners owned by this dialog. */
  destroy() {
    this.startButton.removeEventListener('click', this.handleStart);
    this.shopButton.removeEventListener('click', this.handleShop);
    this.optionsButton.removeEventListener('click', this.handleOptions);
    this.dialog.removeEventListener('cancel', this.handleCancel);
    this.close();
  }
}

/** Native dialog for pausing the run with resume, stats, and end-run actions. */
export class PauseDialog {
  /**
   * @param {object} options
   * @param {() => void} [options.onResume]
   * @param {() => void} [options.onStats]
   * @param {() => void} [options.onEndRun]
   */
  constructor({ onResume = null, onStats = null, onEndRun = null } = {}) {
    this.dialog = document.querySelector('#pause-dialog');
    this.resumeButton = document.querySelector('#pause-resume');
    this.statsButton = document.querySelector('#pause-stats');
    this.endButton = document.querySelector('#pause-end');
    this.onResume = onResume;
    this.onStats = onStats;
    this.onEndRun = onEndRun;

    this.handleResume = () => {
      this.close();
      if (this.onResume) this.onResume();
    };
    this.handleStats = () => {
      this.close();
      if (this.onStats) this.onStats();
    };
    this.handleEndRun = () => {
      this.close();
      if (this.onEndRun) this.onEndRun();
    };
    this.handleCancel = (event) => {
      event.preventDefault();
      this.handleResume();
    };
    this.resumeButton.addEventListener('click', this.handleResume);
    this.statsButton.addEventListener('click', this.handleStats);
    this.endButton.addEventListener('click', this.handleEndRun);
    this.dialog.addEventListener('cancel', this.handleCancel);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** Open the pause dialog. */
  show() {
    if (!this.dialog.open) {
      if (typeof this.dialog.showModal === 'function') this.dialog.showModal();
      else this.dialog.setAttribute('open', '');
    }
    this.resumeButton.focus();
  }

  /** Close the pause dialog. */
  close() {
    if (typeof this.dialog.close === 'function') this.dialog.close();
    else this.dialog.removeAttribute('open');
  }

  /** Remove listeners owned by this dialog. */
  destroy() {
    this.resumeButton.removeEventListener('click', this.handleResume);
    this.statsButton.removeEventListener('click', this.handleStats);
    this.endButton.removeEventListener('click', this.handleEndRun);
    this.dialog.removeEventListener('cancel', this.handleCancel);
    this.close();
  }
}
