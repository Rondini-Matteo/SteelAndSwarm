/** Render stat sections and optionally highlight linked upgrade previews. */
export function renderStatsSections(container, sections, activeEffects = []) {
  const effectsByKey = new Map();
  for (const effect of activeEffects || []) {
    if (effect && effect.key && effect.nextDisplay) effectsByKey.set(effect.key, effect);
  }

  const hasSecondaryWeapon = sections.some((section) => section.id === 'secondaryWeapon');
  container.classList.toggle('no-secondary-weapon', !hasSecondaryWeapon);
  container.textContent = '';
  for (const section of sections) {
    const sectionElement = document.createElement('section');
    sectionElement.className = 'stats-section';
    if (section.id) sectionElement.dataset.section = section.id;
    const title = document.createElement('h3');
    title.textContent = section.title;
    const list = document.createElement('dl');
    list.className = 'stats-list';
    for (const row of section.rows) {
      const rowElement = document.createElement('div');
      rowElement.className = 'stats-row';
      if (row.key) rowElement.dataset.statKey = row.key;
      const label = document.createElement('dt');
      label.textContent = row.label;
      const value = document.createElement('dd');
      value.textContent = row.value;
      const effect = row.key ? effectsByKey.get(row.key) : null;
      if (effect) {
        rowElement.classList.add('stats-row-updated');
        const preview = document.createElement('span');
        preview.className = 'stat-preview';
        preview.textContent = ` → ${effect.nextDisplay}`;
        preview.title = 'New value';
        value.append(preview);
        value.setAttribute('aria-label', `${row.label}: ${row.value}; new value ${effect.nextDisplay}`);
      }
      rowElement.append(label, value);
      list.append(rowElement);
    }
    sectionElement.append(title, list);
    container.append(sectionElement);
  }
}

/** Native dialog for inspecting current run statistics with ESC. */
export class RunStatsDialog {
  constructor() {
    this.dialog = document.querySelector('#run-stats-dialog');
    this.content = document.querySelector('#run-stats-content');
    this.closeButton = document.querySelector('#run-stats-close');
    this.handleClose = () => this.close();
    this.closeButton.addEventListener('click', this.handleClose);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** @param {object[]} sections display-ready stat sections */
  show(sections) {
    renderStatsSections(this.content, sections);
    if (!this.dialog.open) {
      if (typeof this.dialog.showModal === 'function') this.dialog.showModal();
      else this.dialog.setAttribute('open', '');
    }
    this.closeButton.focus();
  }

  /** Close the statistics dialog. */
  close() {
    if (typeof this.dialog.close === 'function') this.dialog.close();
    else this.dialog.removeAttribute('open');
  }

  /** Remove listeners owned by this dialog. */
  destroy() {
    this.closeButton.removeEventListener('click', this.handleClose);
    this.close();
  }
}
