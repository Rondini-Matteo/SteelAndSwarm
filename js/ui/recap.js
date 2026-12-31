import { formatStatValue } from '../game/stats.js';

/** Create a small procedural enemy icon matching the in-game drawing style. */
function createEnemyIcon(enemyType, isBoss = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 28;
  canvas.height = 28;
  canvas.className = 'recap-enemy-icon';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  const color = isBoss ? '#5c2e2e' : (enemyType && enemyType.color) || '#b65c5c';
  const accent = isBoss ? '#e3c565' : (enemyType && enemyType.accentColor) || '#f0b0a0';
  context.fillStyle = color;
  context.beginPath();
  context.arc(14, 14, 10, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = accent;
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = accent;
  context.beginPath();
  context.arc(10, 11, 2, 0, Math.PI * 2);
  context.arc(18, 11, 2, 0, Math.PI * 2);
  context.fill();
  return canvas;
}

function createSection(title) {
  const section = document.createElement('section');
  section.className = 'recap-section';
  const heading = document.createElement('h3');
  heading.textContent = title;
  section.append(heading);
  return section;
}

function createRow(labelText, valueText) {
  const row = document.createElement('div');
  row.className = 'recap-row';
  const label = document.createElement('span');
  label.textContent = labelText;
  const value = document.createElement('span');
  value.className = 'recap-value';
  value.textContent = valueText;
  row.append(label, value);
  return row;
}

/**
 * Render the end-of-run recap into the game-over dialog: damage per weapon
 * source with percentage of the total, owned upgrades with levels, and
 * defeated enemies with procedural icons and per-type counts.
 * @param {HTMLElement} container recap container in the game-over dialog
 * @param {object} result run result from the session finalizeRun
 * @param {object} enemyData enemies.json data for enemy names and colors
 * @param {object} progressionData progression.json data for upgrade names
 */
export function renderRunRecap(container, result, enemyData, progressionData) {
  container.textContent = '';

  const damageEntries = Object.entries(result.damageBySource || {})
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
  if (damageEntries.length > 0) {
    const totalDamage = damageEntries.reduce((sum, entry) => sum + entry.value, 0);
    const section = createSection('Damage dealt');
    for (const entry of damageEntries) {
      const pct = totalDamage > 0 ? Math.round((entry.value / totalDamage) * 100) : 0;
      section.append(createRow(entry.name, `${formatStatValue(entry.value)} (${pct}%)`));
    }
    container.append(section);
  }

  const upgradeLevels = result.upgrades || {};
  const upgradeEntries = (progressionData.upgrades || [])
    .map((definition) => ({ definition, level: upgradeLevels[definition.id] || 0 }))
    .filter((entry) => entry.level > 0);
  if (upgradeEntries.length > 0) {
    const section = createSection('Upgrades taken');
    for (const entry of upgradeEntries) {
      section.append(createRow(entry.definition.name, `Lv ${entry.level}/${entry.definition.maxLevel}`));
    }
    container.append(section);
  }

  const killEntries = Object.entries(result.killsByType || {})
    .map(([typeId, count]) => ({ typeId, count }))
    .sort((a, b) => b.count - a.count);
  if (killEntries.length > 0) {
    const types = (enemyData && enemyData.types) || {};
    const section = createSection(`Enemies defeated (total ${result.kills || 0})`);
    for (const entry of killEntries) {
      const isBoss = entry.typeId === 'boss';
      const type = types[entry.typeId];
      const name = isBoss ? 'Boss' : (type && type.name) || entry.typeId;
      const row = document.createElement('div');
      row.className = 'recap-row recap-enemy-row';
      const label = document.createElement('span');
      label.className = 'recap-enemy-label';
      label.append(createEnemyIcon(type, isBoss), document.createTextNode(name));
      const value = document.createElement('span');
      value.className = 'recap-value';
      value.textContent = String(entry.count);
      row.append(label, value);
      section.append(row);
    }
    container.append(section);
  }
}
