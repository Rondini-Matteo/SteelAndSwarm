import { fillIcon } from './icons.js';

function openDialog(dialog) {
  if (!dialog || dialog.open) return;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

function closeDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.close === 'function') dialog.close();
  else dialog.removeAttribute('open');
}

/** Native-dialog UI for meta-progression purchases and save reset. */
export class ShopDialog {
  /**
   * @param {object} options
   * @param {object} options.shop shared Shop instance
   * @param {() => void} [options.onChange] called after a persistent change
   */
  constructor({ shop, onChange = null }) {
    this.shop = shop;
    this.onChange = onChange;
    this.dialog = document.querySelector('#shop-dialog');
    this.openButton = document.querySelector('#shop-open');
    this.coins = document.querySelector('#shop-coins');
    this.itemsContainer = document.querySelector('#shop-items');
    this.status = document.querySelector('#shop-status');
    this.closeButton = document.querySelector('#shop-close');
    this.resetButton = document.querySelector('#shop-reset');
    this.resetDialog = document.querySelector('#reset-dialog');
    this.resetConfirmButton = document.querySelector('#reset-confirm');
    this.resetCancelButton = document.querySelector('#reset-cancel');

    this.handleOpen = () => this.show();
    this.handleClose = () => this.close();
    this.handleReset = () => openDialog(this.resetDialog);
    this.handleResetCancel = () => closeDialog(this.resetDialog);
    this.handleResetConfirm = () => this.confirmReset();

    if (this.openButton) this.openButton.addEventListener('click', this.handleOpen);
    this.closeButton.addEventListener('click', this.handleClose);
    this.resetButton.addEventListener('click', this.handleReset);
    this.resetConfirmButton.addEventListener('click', this.handleResetConfirm);
    this.resetCancelButton.addEventListener('click', this.handleResetCancel);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** @param {object} item @returns {string} action label for the item button */
  actionLabel(item) {
    const level = this.shop.getLevel(item);
    const maxLevel = item.maxLevel === undefined ? 1 : item.maxLevel;
    if (item.type === 'weapon_unlock' && level > 0) return 'Owned';
    if (level >= maxLevel) return 'Maxed';
    return `Buy — ${this.shop.getPrice(item)} coins`;
  }

  /** Rebuild the shop controls from the current shared save. */
  render() {
    this.coins.textContent = `Coins: ${this.shop.save.coins}`;
    this.itemsContainer.textContent = '';

    for (const item of this.shop.getItems()) {
      const row = document.createElement('div');
      row.className = 'shop-item';
      const icon = document.createElement('span');
      icon.className = 'shop-item-icon icon-placeholder';
      icon.dataset.shopIcon = item.id;
      icon.setAttribute('aria-hidden', 'true');
      fillIcon(icon);
      const content = document.createElement('span');
      content.className = 'shop-item-content';
      const title = document.createElement('strong');
      title.className = 'shop-item-name';
      title.textContent = item.name;
      const description = document.createElement('span');
      description.className = 'shop-item-description';
      const level = this.shop.getLevel(item);
      const maxLevel = item.maxLevel === undefined ? 1 : item.maxLevel;
      const levelText = item.type === 'weapon_unlock'
        ? (level > 0 ? 'Unlocked' : 'Locked')
        : `Level ${level}/${maxLevel}`;
      description.textContent = `${item.description} (${levelText})`;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = this.actionLabel(item);
      button.disabled = !this.shop.canPurchase(item)
        || (item.type === 'weapon_unlock' && level > 0)
        || level >= maxLevel;
      button.addEventListener('click', () => this.buy(item));
      content.append(title, description);
      row.append(icon, content, button);
      this.itemsContainer.append(row);
    }
  }

  /** @param {object} item shop item to purchase */
  buy(item) {
    const result = this.shop.purchase(item.id);
    this.status.textContent = result.ok ? `Purchased ${item.name}.` : result.reason;
    this.render();
    this.notifyChange();
  }

  /** Reset the save only after the native confirmation dialog. */
  confirmReset() {
    this.shop.reset();
    closeDialog(this.resetDialog);
    this.status.textContent = 'Save data reset. Coins, unlocks, and upgrades were cleared.';
    this.render();
    this.notifyChange();
  }

  /** Notify the owner that the persistent save changed. */
  notifyChange() {
    if (this.onChange) this.onChange();
  }

  /** Open and refresh the shop. */
  show() {
    this.render();
    openDialog(this.dialog);
    this.closeButton.focus();
  }

  /** Close the shop; a game-over dialog underneath remains available. */
  close() {
    closeDialog(this.dialog);
  }

  /** Remove listeners owned by this dialog. */
  destroy() {
    if (this.openButton) this.openButton.removeEventListener('click', this.handleOpen);
    this.closeButton.removeEventListener('click', this.handleClose);
    this.resetButton.removeEventListener('click', this.handleReset);
    this.resetConfirmButton.removeEventListener('click', this.handleResetConfirm);
    this.resetCancelButton.removeEventListener('click', this.handleResetCancel);
    this.close();
    closeDialog(this.resetDialog);
  }
}
