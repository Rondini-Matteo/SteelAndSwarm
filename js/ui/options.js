import { parseSaveImport, serializeSave } from '../core/save.js';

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

/** Read a selected file with a FileReader fallback for older browsers. */
function readFileText(file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('The selected file could not be read.'));
    reader.readAsText(file);
  });
}

/** Native dialog for exporting/importing the save and adjusting audio volumes. */
export class OptionsDialog {
  /**
   * @param {object} options @param {SaveStore} options.saveStore shared save store
   * @param {object} [options.audio] AudioManager for volume sliders
   * @param {() => void} [options.onChange]
   */
  constructor({ saveStore, audio = null, onChange = null } = {}) {
    if (!saveStore) throw new Error('OptionsDialog requires a SaveStore.');
    this.saveStore = saveStore;
    this.audio = audio;
    this.onChange = onChange;
    this.dialog = document.querySelector('#options-dialog');
    this.status = document.querySelector('#options-status');
    this.exportButton = document.querySelector('#options-export');
    this.importButton = document.querySelector('#options-import');
    this.closeButton = document.querySelector('#options-close');
    this.fileInput = document.querySelector('#options-import-file');
    this.sfxSlider = document.querySelector('#options-sfx-volume');
    this.sfxValue = document.querySelector('#options-sfx-volume-value');
    this.musicSlider = document.querySelector('#options-music-volume');
    this.musicValue = document.querySelector('#options-music-volume-value');

    this.handleExport = () => this.exportSave();
    this.handleImport = () => this.fileInput.click();
    this.handleFileChange = () => this.importFile();
    this.handleClose = () => this.close();
    this.handleSfxInput = () => {
      if (!this.audio || !this.sfxSlider) return;
      const val = Number(this.sfxSlider.value);
      this.audio.setSfxVolume(val / 100);
      if (this.sfxValue) this.sfxValue.textContent = `${val}%`;
    };
    this.handleMusicInput = () => {
      if (!this.audio || !this.musicSlider) return;
      const val = Number(this.musicSlider.value);
      this.audio.setMusicVolume(val / 100);
      if (this.musicValue) this.musicValue.textContent = `${val}%`;
    };

    this.exportButton.addEventListener('click', this.handleExport);
    this.importButton.addEventListener('click', this.handleImport);
    this.closeButton.addEventListener('click', this.handleClose);
    this.fileInput.addEventListener('change', this.handleFileChange);
    if (this.sfxSlider && this.audio) {
      this.refreshSliders();
      this.sfxSlider.addEventListener('input', this.handleSfxInput);
    }
    if (this.musicSlider && this.audio) {
      this.musicSlider.addEventListener('input', this.handleMusicInput);
    }
  }

  /** Sync slider positions and labels from the audio manager. */
  refreshSliders() {
    if (!this.audio) return;
    if (this.sfxSlider) {
      const val = Math.round(this.audio.getSfxVolume() * 100);
      this.sfxSlider.value = String(val);
      if (this.sfxValue) this.sfxValue.textContent = `${val}%`;
    }
    if (this.musicSlider) {
      const val = Math.round(this.audio.getMusicVolume() * 100);
      this.musicSlider.value = String(val);
      if (this.musicValue) this.musicValue.textContent = `${val}%`;
    }
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** Open options and focus the close action. */
  show() {
    this.status.textContent = '';
    this.refreshSliders();
    openDialog(this.dialog);
    this.closeButton.focus();
  }

  /** Download the current save as a local JSON file. */
  exportSave() {
    try {
      const blob = new Blob([serializeSave(this.saveStore.data)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'steel-swarm-save.json';
      link.style.display = 'none';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.status.textContent = 'Save exported as steel-swarm-save.json.';
    } catch (error) {
      this.status.textContent = `Export failed: ${error.message}`;
    }
  }

  /** Import a JSON save, leaving the current save untouched on invalid input. */
  async importFile() {
    const file = this.fileInput.files && this.fileInput.files[0];
    if (!file) return;
    try {
      const text = await readFileText(file);
      const imported = parseSaveImport(text);
      const persisted = this.saveStore.replace(imported);
      this.status.textContent = persisted
        ? 'Save imported successfully.'
        : 'Save imported for this session; local storage is unavailable.';
      if (this.onChange) this.onChange();
    } catch (error) {
      this.status.textContent = `Import failed: ${error.message}`;
    } finally {
      this.fileInput.value = '';
    }
  }

  /** Close the options dialog. */
  close() {
    closeDialog(this.dialog);
  }

  /** Remove listeners owned by this dialog. */
  destroy() {
    this.exportButton.removeEventListener('click', this.handleExport);
    this.importButton.removeEventListener('click', this.handleImport);
    this.closeButton.removeEventListener('click', this.handleClose);
    this.fileInput.removeEventListener('change', this.handleFileChange);
    if (this.sfxSlider) this.sfxSlider.removeEventListener('input', this.handleSfxInput);
    if (this.musicSlider) this.musicSlider.removeEventListener('input', this.handleMusicInput);
    this.close();
  }
}
