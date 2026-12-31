export const SAVE_KEY = 'steel_swarm_save_v1';
export const SAVE_VERSION = 1;

const PERMANENT_KEYS = ['hp', 'speed', 'magnetism', 'luck'];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nonNegativeInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

/**
 * Create a new versioned save. The key and schema version must change together
 * when the schema is changed in a future milestone.
 * @returns {object} a fresh save object
 */
export function createDefaultSave() {
  return {
    version: SAVE_VERSION,
    coins: 0,
    permanent: { hp: 0, speed: 0, magnetism: 0, luck: 0 },
    unlockedWeapons: ['crossbow'],
    startingUpgrades: {},
  };
}

/**
 * Validate a save and migrate unversioned/early saves to schema version 1.
 * Unknown future versions fall back to a fresh save.
 * @param {unknown} candidate parsed localStorage value
 * @returns {object} a normalized version 1 save
 */
export function migrateSave(candidate) {
  const base = createDefaultSave();
  if (!isRecord(candidate)) return base;
  if (candidate.version !== undefined && Number(candidate.version) > SAVE_VERSION) return base;

  const permanent = isRecord(candidate.permanent) ? candidate.permanent : candidate;
  const startingUpgrades = isRecord(candidate.startingUpgrades) ? candidate.startingUpgrades : {};
  const unlockedWeapons = Array.isArray(candidate.unlockedWeapons)
    ? candidate.unlockedWeapons.filter((id) => typeof id === 'string')
    : [];
  if (!unlockedWeapons.includes('crossbow')) unlockedWeapons.unshift('crossbow');

  const normalizedUpgrades = {};
  for (const [id, level] of Object.entries(startingUpgrades)) {
    const normalizedLevel = nonNegativeInteger(level);
    if (normalizedLevel > 0) normalizedUpgrades[id] = normalizedLevel;
  }

  return {
    version: SAVE_VERSION,
    coins: nonNegativeInteger(candidate.coins),
    permanent: Object.fromEntries(
      PERMANENT_KEYS.map((key) => [key, nonNegativeInteger(permanent[key])]),
    ),
    unlockedWeapons: [...new Set(unlockedWeapons)],
    startingUpgrades: normalizedUpgrades,
  };
}

/**
 * Serialize a save for download as a JSON file.
 * @param {object} save current persistent save
 * @returns {string} formatted JSON
 */
export function serializeSave(save) {
  return JSON.stringify(migrateSave(save), null, 2);
}

/**
 * Parse and validate an imported save without silently replacing invalid data.
 * @param {string} text JSON file contents
 * @returns {object} normalized save
 * @throws {Error} when the file is not a supported Steel & Swarm save
 */
export function parseSaveImport(text) {
  let candidate;
  try {
    candidate = JSON.parse(text);
  } catch {
    throw new Error('The selected file does not contain valid JSON.');
  }
  if (!isRecord(candidate)) throw new Error('The save file must contain a JSON object.');
  if (candidate.version !== undefined) {
    const version = Number(candidate.version);
    if (!Number.isFinite(version) || version > SAVE_VERSION) {
      throw new Error('The save file uses an unsupported version.');
    }
  }
  const saveKeys = [
    'coins', 'permanent', 'unlockedWeapons', 'startingUpgrades',
    ...PERMANENT_KEYS,
  ];
  const hasSaveData = saveKeys.some((key) => Object.prototype.hasOwnProperty.call(candidate, key));
  if (!hasSaveData) throw new Error('The file does not contain Steel & Swarm save data.');
  return migrateSave(candidate);
}

/** @returns {Storage|null} safe localStorage access, or null when unavailable */
export function getDefaultStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * @param {Storage|null} storage
 * @returns {object} loaded save, or a fresh save when storage is unavailable
 */
export function loadSave(storage) {
  if (!storage) return createDefaultSave();
  try {
    const raw = storage.getItem(SAVE_KEY);
    return raw ? migrateSave(JSON.parse(raw)) : createDefaultSave();
  } catch {
    return createDefaultSave();
  }
}

/**
 * @param {object} save
 * @param {Storage|null} storage
 * @returns {boolean} whether the save was written successfully
 */
export function persistSave(save, storage) {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(migrateSave(save)));
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {Storage|null} storage
 * @returns {object} a fresh save after removing the stored value
 */
export function resetSave(storage) {
  if (storage) {
    try {
      storage.removeItem(SAVE_KEY);
    } catch {
      // The in-memory reset still works when storage is unavailable.
    }
  }
  return createDefaultSave();
}

/** Owns the current save object and all localStorage writes for the session. */
export class SaveStore {
  /** @param {Storage|null} [storage] */
  constructor(storage = getDefaultStorage()) {
    this.storage = storage;
    this.data = loadSave(storage);
  }

  /** @returns {boolean} whether the current save was persisted */
  persist() {
    return persistSave(this.data, this.storage);
  }

  /**
   * @param {number} amount coins earned by a run
   * @returns {number} the new persistent coin balance
   */
  addCoins(amount) {
    this.data.coins += nonNegativeInteger(amount);
    this.persist();
    return this.data.coins;
  }

  /**
   * Replace the current save after an import and persist the normalized value.
   * @param {object} data imported save
   * @returns {boolean} whether the imported save was persisted
   */
  replace(data) {
    this.data = migrateSave(data);
    return this.persist();
  }

  /** @returns {object} the reset in-memory save */
  reset() {
    this.data = resetSave(this.storage);
    return this.data;
  }
}
