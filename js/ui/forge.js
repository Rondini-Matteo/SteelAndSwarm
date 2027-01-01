import { fillIcon } from './icons.js';

/** Native-dialog UI for inspecting and completing every fusion recipe. */
export class ForgeDialog {
  /** @param {object} fusionSystem */
  constructor(fusionSystem) {
    this.fusion = fusionSystem;
    this.dialog = document.querySelector('#forge-dialog');
    this.openButton = document.querySelector('#forge-open');
    this.indicator = document.querySelector('#forge-indicator');
    this.recipesContainer = document.querySelector('#forge-recipes');
    this.closeButton = document.querySelector('#forge-close');
    this.recipes = fusionSystem.getRecipes();
    this.onFused = null;
    this.onAvailabilityChange = null;
    this.fusionAvailable = null;

    this.handleOpen = () => this.show();
    this.handleClose = () => this.close();
    this.openButton.addEventListener('click', this.handleOpen);
    this.closeButton.addEventListener('click', this.handleClose);
    this.refreshAvailability(false);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /**
   * Refresh the Forge availability badge and optionally notify on a new unlock.
   * @param {boolean} [notify] whether to emit an unavailable-to-available transition
   * @returns {boolean} whether any recipe can currently be fused
   */
  refreshAvailability(notify = true) {
    const available = this.recipes.some((recipe) => this.fusion.canFuse(recipe));
    if (this.indicator) this.indicator.hidden = !available;
    if (this.openButton) {
      this.openButton.setAttribute(
        'aria-label',
        available ? 'Open Forge (F) — fusion available' : 'Open Forge (F)',
      );
    }
    const unlocked = notify && this.fusionAvailable === false && available;
    this.fusionAvailable = available;
    if (unlocked && this.onAvailabilityChange) this.onAvailabilityChange();
    return available;
  }

  /** @returns {HTMLElement} reserved icon element for a future asset */
  createIcon(className, dataKey, id, title) {
    const icon = document.createElement('span');
    icon.className = `forge-icon icon-placeholder ${className}`;
    icon.dataset[dataKey] = id;
    icon.title = title;
    icon.setAttribute('aria-hidden', 'true');
    fillIcon(icon);
    return icon;
  }

  /** Render all recipes in one scrollable view with current completion state. */
  refresh() {
    this.recipesContainer.textContent = '';
    this.refreshAvailability(false);
    if (this.recipes.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'forge-empty';
      empty.textContent = 'No fusion recipes configured.';
      this.recipesContainer.append(empty);
      return;
    }

    for (const recipe of this.recipes) {
      const fused = this.fusion.fusedRecipes.has(recipe.id);
      const canFuse = this.fusion.canFuse(recipe);
      const card = document.createElement('article');
      card.className = 'forge-recipe-card';
      card.dataset.recipeId = recipe.id;

      const icons = document.createElement('div');
      icons.className = 'forge-recipe-icons';
      icons.append(
        this.createIcon('forge-weapon-icon', 'weaponIcon', recipe.weapon, `Weapon: ${recipe.weaponName}`),
        this.createIcon('forge-upgrade-icon', 'upgradeIcon', recipe.upgrade, `Required upgrade: ${recipe.upgradeName}`),
        this.createIcon('forge-result-icon', 'resultIcon', recipe.result, `Result: ${recipe.resultName}`),
      );

      const content = document.createElement('div');
      content.className = 'forge-recipe-content';
      const name = document.createElement('h3');
      name.className = 'forge-recipe-name';
      name.textContent = recipe.name;
      const components = document.createElement('p');
      components.className = 'forge-components';
      components.textContent = `${recipe.weaponName} + ${recipe.upgradeName}`;
      const result = document.createElement('p');
      result.className = 'forge-result';
      result.textContent = `Result: ${recipe.resultName}`;
      const description = document.createElement('p');
      description.className = 'forge-description';
      description.textContent = recipe.description;
      const status = document.createElement('p');
      status.className = `forge-status${fused ? ' complete' : canFuse ? ' ready' : ''}`;
      if (fused) status.textContent = 'Fusion complete and irreversible.';
      else if (canFuse) status.textContent = 'Ready to fuse. This cannot be undone.';
      else status.textContent = `Requires ${recipe.weaponName} + ${recipe.upgradeName}.`;

      const fuseButton = document.createElement('button');
      fuseButton.type = 'button';
      fuseButton.className = 'forge-fuse';
      fuseButton.textContent = fused ? 'Fused' : 'Fuse';
      fuseButton.disabled = fused || !canFuse;
      fuseButton.setAttribute('aria-label', `${fused ? 'Completed' : 'Fuse'}: ${recipe.name}`);
      fuseButton.addEventListener('click', () => this.fuse(recipe.id));

      content.append(name, components, result, description, status, fuseButton);
      card.append(icons, content);
      this.recipesContainer.append(card);
    }
  }

  /** Open the Forge dialog. */
  show() {
    this.refresh();
    if (!this.dialog.open) {
      if (typeof this.dialog.showModal === 'function') this.dialog.showModal();
      else this.dialog.setAttribute('open', '');
    }
    const firstReady = this.recipesContainer.querySelector('.forge-fuse:not(:disabled)');
    (firstReady || this.closeButton).focus();
  }

  /** Complete a recipe when its components are available. */
  fuse(recipeId) {
    if (!this.fusion.fuse(recipeId)) {
      this.refresh();
      return;
    }
    this.refresh();
    if (this.onFused) this.onFused();
  }

  /** Close the Forge dialog. */
  close() {
    if (typeof this.dialog.close === 'function') this.dialog.close();
    else this.dialog.removeAttribute('open');
  }

  /** Remove listeners owned by this dialog. */
  destroy() {
    this.openButton.removeEventListener('click', this.handleOpen);
    this.closeButton.removeEventListener('click', this.handleClose);
    this.recipesContainer.textContent = '';
    this.close();
  }
}
