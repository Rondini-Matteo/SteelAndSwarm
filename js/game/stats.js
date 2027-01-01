/** Round a numeric value to at most two decimal places without negative zero. */
export function roundToTwoDecimals(value) {
  if (!Number.isFinite(value)) return 0;
  const rounded = Number(value.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Format a stat for display with at most two decimal places. */
export function formatStatValue(value) {
  if (!Number.isFinite(value)) return '—';
  return String(roundToTwoDecimals(value));
}

/** Format HP with exactly two decimal places for a stable HUD readout. */
export function formatHpValue(value) {
  if (!Number.isFinite(value)) return '—';
  return roundToTwoDecimals(value).toFixed(2);
}

const STAT_LABELS = {
  damage: 'Damage',
  cooldown: 'Attack cooldown',
  tickRate: 'Damage tick interval',
  speed: 'Move speed',
  maxHp: 'Max HP',
  magnetRadius: 'Magnet radius',
  scoreMultiplier: 'Score multiplier',
  pierce: 'Piercing',
  arc: 'Arc width',
  healLevel: 'Healing level',
  projectileCount: 'Projectiles',
  range: 'Range',
  radius: 'Aura radius',
  lifestealPerShot: 'HP per hit',
  lifestealPerHit: 'HP per hit',
  stun: 'Stun duration',
  phaseInterval: 'Phase interval',
  maxCharges: 'Max extra dodges',
  speedFactor: 'Speed factor',
  targets: 'Targets hit',
  dodge: 'Dodge chance',
  criticalChance: 'Critical hit chance',
  chainLightningLevel: 'Chain Lightning level',
};

const STAT_UNITS = {
  cooldown: ' s',
  tickRate: ' s',
  speed: ' units/s',
  maxHp: ' HP',
  magnetRadius: ' px',
  scoreMultiplier: '×',
  pierce: ' enemies',
  healLevel: ' levels',
  projectileCount: ' projectiles',
  range: ' px',
  radius: ' px',
  lifestealPerShot: ' HP/hit',
  lifestealPerHit: ' HP/hit',
  stun: ' s',
  phaseInterval: ' s',
  speedFactor: '×',
  dodge: '%',
  criticalChance: '%',
  chainLightningLevel: ' levels',
};

/** @param {string} stat @returns {string} human-readable stat label */
export function getStatLabel(stat) {
  return STAT_LABELS[stat] || stat;
}

/** @param {string} stat @returns {string} display unit, including leading space */
export function getStatUnit(stat) {
  return STAT_UNITS[stat] || '';
}

/** @param {number} value @param {string} stat @returns {string} formatted value and unit */
export function formatStatWithUnit(value, stat) {
  return `${formatStatValue(value)}${getStatUnit(stat)}`;
}

/**
 * Format the passive-healing summary shared by stats and upgrade previews.
 * @param {{interval: number, hpPerTick: number}} healing healing configuration
 * @param {number} level current healing level
 * @returns {string} display-ready healing summary
 */
export function getHealingDisplay(healing, level) {
  if (!healing || !(level > 0)) return 'Not owned';
  return `${formatStatValue(healing.hpPerTick)} HP every ${formatStatValue(healing.interval / level)} s`;
}

/**
 * Apply an upgrade operation and its configured clamps.
 * @param {object} definition upgrade definition
 * @param {number} current current stat value
 * @returns {number} resulting stat value
 */
export function calculateUpgradeValue(definition, current) {
  let next = definition.operation === 'multiply'
    ? current * definition.value
    : current + definition.value;
  if (definition.min !== undefined) next = Math.max(definition.min, next);
  if (definition.max !== undefined) next = Math.min(definition.max, next);
  return next;
}

/**
 * Build display-ready sections for the current run. Row keys let the level-up
 * UI link an upgrade preview to the exact stat row it would change.
 * @param {object} options
 * @param {object} options.player player state
 * @param {object} options.weapon primary weapon manager
 * @param {object} [options.secondaryWeapons] secondary weapon manager
 * @param {object} options.pickups pickup pool
 * @param {object} options.runStats mutable run statistics
 * @param {object} options.progressionData progression.json data
 * @param {object} [options.progression] progression state
 * @param {object} [options.waves] wave manager
 * @param {number} [options.score] current score
 * @param {object} [options.upgradeLevels] owned upgrade levels keyed by ID
 * @returns {object[]} sections with title and keyed label/value rows
 */
export function getRunStatSections({
  player,
  weapon,
  secondaryWeapons = null,
  pickups,
  runStats,
  progressionData,
  progression = null,
  waves = null,
  score = 0,
  upgradeLevels = {},
}) {
  const sections = [];
  const statRow = (label, value, stat, key) => ({
    label,
    value: formatStatWithUnit(value, stat),
    key,
  });
  const hpRow = (label, value, key) => ({
    label,
    value: `${formatHpValue(value)} HP`,
    key,
  });

  if (player) {
    const rows = [
      hpRow('HP', player.hp, 'player:hp'),
      hpRow('Max HP', player.maxHp, 'player:maxHp'),
      statRow('Move speed', player.speed, 'speed', 'player:speed'),
      statRow('Damage cooldown', player.damageCooldown, 'cooldown', 'player:damageCooldown'),
      statRow('Dodge', player.dodge || 0, 'dodge', 'player:dodge'),
      statRow(
        'Critical chance',
        player.criticalChance === undefined ? 1 : player.criticalChance,
        'criticalChance',
        'player:criticalChance',
      ),
    ];
    if (progression) {
      rows.push(
        { label: 'Level', value: String(progression.level), key: 'progression:level' },
        {
          label: 'XP',
          value: `${formatStatValue(progression.xp)} / ${formatStatValue(progression.xpToNext)}`,
          key: 'progression:xp',
        },
      );
    }
    sections.push({ id: 'knight', title: 'Knight', rows });
  }

  if (weapon && weapon.definition) {
    const definition = weapon.definition;
    const rows = [
      statRow('Damage', definition.damage, 'damage', 'weapon:damage'),
      statRow('Attack cooldown', definition.cooldown, 'cooldown', 'weapon:cooldown'),
    ];
    if (definition.melee === 'arc') {
      rows.push(
        statRow('Arc width', definition.arc || 0, 'arc', 'weapon:arc'),
        statRow('Range', definition.range, 'range', 'weapon:range'),
      );
      if (definition.lifestealPerHit) {
        rows.push(statRow('HP per hit', definition.lifestealPerHit, 'lifestealPerHit', 'weapon:lifestealPerHit'));
      }
    } else if (definition.melee === 'aoe') {
      rows.push(
        statRow('Slam radius', definition.radius || 0, 'radius', 'weapon:radius'),
      );
      if (definition.stun) {
        rows.push(statRow('Stun duration', definition.stun, 'stun', 'weapon:stun'));
      }
    } else {
      rows.push(
        statRow('Piercing', definition.pierce || 0, 'pierce', 'weapon:pierce'),
        statRow('Projectiles', definition.projectileCount || 1, 'projectileCount', 'weapon:projectileCount'),
        statRow('Range', definition.range, 'range', 'weapon:range'),
      );
    }
    sections.push({
      id: 'primaryWeapon',
      title: `Primary weapon — ${definition.name}`,
      rows,
    });
  }

  if (secondaryWeapons && secondaryWeapons.hasActiveWeapon() && secondaryWeapons.definition) {
    const definition = secondaryWeapons.definition;
    const isAura = secondaryWeapons.activeType === 'aura_field';
    const level = typeof secondaryWeapons.getLevel === 'function' ? secondaryWeapons.getLevel() : 1;
    const maxLevel = typeof secondaryWeapons.getMaxLevel === 'function' ? secondaryWeapons.getMaxLevel() : 5;
    const rows = [
      { label: 'Level', value: `${level}/${maxLevel}`, key: 'secondary:level' },
      statRow('Damage', definition.damage, 'damage', 'secondary:damage'),
    ];
    if (isAura) {
      rows.push(
        statRow('Damage tick interval', definition.tickRate, 'tickRate', 'secondary:tickRate'),
        statRow('Aura radius', definition.radius, 'radius', 'secondary:radius'),
      );
      if (definition.projectileAura) {
        const aura = definition.projectileAura;
        rows.push(
          statRow('Projectile aura damage', aura.damage, 'damage', 'secondary:projectileAura:damage'),
          statRow('Projectile aura radius', aura.radius, 'radius', 'secondary:projectileAura:radius'),
          statRow('Projectile aura tick interval', aura.tickRate, 'tickRate', 'secondary:projectileAura:tickRate'),
        );
      }
    } else {
      // Definition-driven rows: each secondary shows only the stats it has,
      // so projectile-only fields never appear for melee/caster secondaries.
      if (typeof definition.cooldown === 'number') {
        rows.push(statRow('Attack cooldown', definition.cooldown, 'cooldown', 'secondary:cooldown'));
      }
      if (typeof definition.range === 'number') {
        rows.push(statRow('Range', definition.range, 'range', 'secondary:range'));
      }
      if (typeof definition.speedFactor === 'number') {
        rows.push(statRow('Speed factor', definition.speedFactor, 'speedFactor', 'secondary:speedFactor'));
      }
      if (typeof definition.pierce === 'number') {
        rows.push(statRow('Piercing', definition.pierce, 'pierce', 'secondary:pierce'));
      }
      if (typeof definition.projectileCount === 'number') {
        rows.push(statRow('Projectiles', definition.projectileCount, 'projectileCount', 'secondary:projectileCount'));
      }
      if (typeof definition.lifestealPerShot === 'number') {
        rows.push(statRow('HP per hit', definition.lifestealPerShot, 'lifestealPerShot', 'secondary:lifestealPerShot'));
      }
      if (typeof definition.phaseInterval === 'number') {
        rows.push(statRow('Phase interval', definition.phaseInterval, 'phaseInterval', 'secondary:phaseInterval'));
      }
      if (typeof definition.maxCharges === 'number') {
        rows.push(statRow('Max extra dodges', definition.maxCharges, 'maxCharges', 'secondary:maxCharges'));
      }
      if (typeof definition.targets === 'number') {
        rows.push(statRow('Targets hit', definition.targets, 'targets', 'secondary:targets'));
      }
    }
    sections.push({ id: 'secondaryWeapon', title: `Secondary weapon — ${definition.name}`, rows });
  }

  const healing = progressionData && progressionData.healing;
  const healLevel = runStats ? (runStats.healLevel || 0) : 0;
  const runRows = [
    statRow(
      'Score multiplier',
      runStats ? runStats.scoreMultiplier : 1,
      'scoreMultiplier',
      'run:scoreMultiplier',
    ),
    statRow('Magnet radius', pickups ? pickups.magnetRadius : 0, 'magnetRadius', 'pickups:magnetRadius'),
    statRow('Healing level', healLevel, 'healLevel', 'run:healLevel'),
    statRow(
      'Chain Lightning level',
      runStats ? runStats.chainLightningLevel || 0 : 0,
      'chainLightningLevel',
      'run:chainLightningLevel',
    ),
    {
      label: 'Passive healing',
      value: getHealingDisplay(healing, healLevel),
      key: 'run:passiveHealing',
    },
    { label: 'Score', value: formatStatValue(score), key: 'run:score' },
  ];
  if (waves) runRows.push({ label: 'Wave', value: String(waves.wave), key: 'run:wave' });
  sections.push({ id: 'run', title: 'Run', rows: runRows });

  const ownedRows = [];
  const upgrades = progressionData && Array.isArray(progressionData.upgrades)
    ? progressionData.upgrades
    : [];
  for (const definition of upgrades) {
    const level = upgradeLevels[definition.id] || 0;
    if (level <= 0) continue;
    ownedRows.push({
      label: definition.name,
      value: `Level ${level}/${definition.maxLevel}`,
      key: `upgrade:${definition.id}`,
    });
  }
  if (ownedRows.length > 0) sections.push({ id: 'ownedUpgrades', title: 'Owned upgrades', rows: ownedRows });

  const sectionOrder = ['knight', 'run', 'primaryWeapon', 'secondaryWeapon', 'ownedUpgrades'];
  return sectionOrder
    .map((id) => sections.find((section) => section.id === id))
    .filter(Boolean);
}
