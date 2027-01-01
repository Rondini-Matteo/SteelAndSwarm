import { formatStatWithUnit, getStatLabel } from '../game/stats.js';
import { fillIcon } from './icons.js';

const STARTING_WEAPON_STATS = ['damage', 'cooldown', 'pierce', 'projectileCount', 'range', 'arc', 'radius', 'stun', 'lifestealPerHit'];

/** @param {object} choice @returns {object} weapon definition */
function getDefinition(choice) {
  return choice && choice.definition ? choice.definition : (choice || {});
}

/** @param {object} choice @returns {string} weapon identifier */
function getId(choice) {
  return choice && choice.id ? choice.id : getDefinition(choice).id || '';
}

/** @param {HTMLElement} container @param {object} definition */
function renderStats(container, definition) {
  container.textContent = '';
  for (const key of STARTING_WEAPON_STATS) {
    if (typeof definition[key] !== 'number') continue;
    const row = document.createElement('span');
    row.className = 'stats-row';
    row.dataset.stat = key;
    const label = document.createElement('span');
    label.className = 'stats-row-label';
    label.textContent = getStatLabel(key);
    const value = document.createElement('span');
    value.className = 'stats-row-value';
    value.textContent = formatStatWithUnit(definition[key], key);
    row.append(label, value);
    container.append(row);
  }
}

/** Native modal for explicitly choosing the weapon used by the next run. */
export class StartingWeaponDialog {
  constructor() {
    this.dialog = document.querySelector('#starting-weapon-dialog');
    this.choicesContainer = document.querySelector('#starting-weapon-choices');
    this.startButton = document.querySelector('#starting-weapon-start');
    this.cancelButton = document.querySelector('#starting-weapon-cancel');
    this.status = document.querySelector('#starting-weapon-status');
    this.choices = [];
    this.selectedId = null;
    this.onStart = null;
    this.onCancel = null;

    this.handleStart = () => {
      if (!this.selectedId) return;
      const choice = this.choices.find((item) => getId(item) === this.selectedId);
      if (!choice) return;
      this.close();
      if (this.onStart) this.onStart(choice);
    };
    this.handleCancel = () => {
      this.close();
      if (this.onCancel) this.onCancel();
    };
    this.handleDialogCancel = (event) => {
      event.preventDefault();
      this.handleCancel();
    };

    this.startButton.addEventListener('click', this.handleStart);
    this.cancelButton.addEventListener('click', this.handleCancel);
    this.dialog.addEventListener('cancel', this.handleDialogCancel);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** @param {string} weaponId select a weapon and enable the start action */
  select(weaponId) {
    const choice = this.choices.find((item) => getId(item) === weaponId);
    if (!choice) return;
    this.selectedId = weaponId;
    const buttons = this.choicesContainer.querySelectorAll('[data-weapon-choice]');
    for (const button of buttons) {
      const selected = button.dataset.weaponChoice === weaponId;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    const definition = getDefinition(choice);
    this.startButton.disabled = false;
    this.status.textContent = `${definition.name || weaponId} selected for this run.`;
  }

  /** Render choices without preselecting one; an explicit choice is required. */
  render() {
    this.choicesContainer.textContent = '';
    this.selectedId = null;
    this.startButton.disabled = true;
    this.status.textContent = 'Choose a weapon to start this run.';

    for (const choice of this.choices) {
      const id = getId(choice);
      const definition = getDefinition(choice);
      if (!id) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'starting-weapon-choice';
      button.dataset.weaponChoice = id;
      button.setAttribute('aria-pressed', 'false');

      const icon = document.createElement('span');
      icon.className = 'starting-weapon-icon icon-placeholder';
      icon.dataset.weaponIcon = id;
      icon.setAttribute('aria-hidden', 'true');
      fillIcon(icon);

      const content = document.createElement('span');
      content.className = 'starting-weapon-choice-content';
      const name = document.createElement('strong');
      name.className = 'starting-weapon-name';
      name.textContent = definition.name || id;
      const description = document.createElement('span');
      description.className = 'starting-weapon-description';
      description.textContent = definition.description || '';
      const stats = document.createElement('span');
      stats.className = 'starting-weapon-stats stats-list';
      renderStats(stats, definition);
      content.append(name, description, stats);
      button.append(icon, content);

      const statText = STARTING_WEAPON_STATS
        .filter((key) => typeof definition[key] === 'number')
        .map((key) => `${getStatLabel(key)}: ${formatStatWithUnit(definition[key], key)}`)
        .join(' • ');
      button.title = `${definition.name || id}${statText ? `\n${statText}` : ''}`;
      button.setAttribute('aria-label', `${definition.name || id}${statText ? ` ${statText}` : ''}`);
      button.addEventListener('click', () => this.select(id));
      this.choicesContainer.append(button);
    }
  }

  /**
   * @param {object[]} choices unlocked weapon choices
   * @param {(choice: object) => void} [onStart] called with the selected choice
   * @param {() => void} [onCancel] called when the player goes back
   */
  show(choices, onStart = null, onCancel = null) {
    this.choices = Array.isArray(choices) ? choices : [];
    this.onStart = onStart;
    this.onCancel = onCancel;
    this.render();
    if (!this.dialog.open) {
      if (typeof this.dialog.showModal === 'function') this.dialog.showModal();
      else this.dialog.setAttribute('open', '');
    }
    const firstChoice = this.choicesContainer.querySelector('button');
    (firstChoice || this.cancelButton).focus();
  }

  /** Close the modal without starting a run. */
  close() {
    if (typeof this.dialog.close === 'function') this.dialog.close();
    else this.dialog.removeAttribute('open');
  }

  /** Remove listeners owned by this dialog. */
  destroy() {
    this.startButton.removeEventListener('click', this.handleStart);
    this.cancelButton.removeEventListener('click', this.handleCancel);
    this.dialog.removeEventListener('cancel', this.handleDialogCancel);
    this.choicesContainer.textContent = '';
    this.close();
  }
}
