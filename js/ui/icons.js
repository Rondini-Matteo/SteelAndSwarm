/**
 * Procedural UI icons for weapons, secondary weapons, upgrades and shop items.
 *
 * Icons are drawn with Canvas 2D into small hi-DPI canvases and injected into
 * the placeholder spans created by the dialog modules (level-up, forge, shop,
 * starting weapon and secondary weapon dialogs). Weapon icons reuse the
 * data-driven `look` shapes from weapons.json, so fused weapons keep their
 * base shape with their own colors. All palette colors live in game.json
 * under "icons". No external assets are required.
 *
 * Usage: call configureIcons() once at startup with the loaded data, then call
 * fillIcon() on each placeholder element after setting its data attribute
 * (data-weapon-icon, data-result-icon, data-upgrade-icon or data-shop-icon).
 */

const DESIGN_SIZE = 48;
const CANVAS_DPR = 2;

const DEFAULT_COLORS = {
  gold: '#d4af37',
  goldDark: '#8b6914',
  steel: '#8f9aa5',
  steelDark: '#4a525c',
  red: '#c94a4a',
  redDark: '#8b2a2a',
  blue: '#7fc8f8',
  blueDark: '#2a5a8b',
  green: '#4a9a4a',
  greenDark: '#2a6b2a',
  parchment: '#e8dcc0',
  brown: '#a87c4f',
  brownDark: '#5a3d1f',
  outline: '#14100c',
};

// Shop items that grant permanent stats reuse the matching upgrade symbol.
const SHOP_PERMANENT_ICONS = {
  permanent_hp: 'armor',
  permanent_speed: 'speed',
  permanent_magnetism: 'magnet',
  permanent_luck: 'luck',
};

// Icon data registry, configured once at startup (main.js / offline-init.js).
let iconData = { weapons: null, progression: null, secondaryWeapons: null, shop: null, colors: null };

/**
 * Provide the loaded data used to resolve icon ids.
 * @param {object} data
 * @param {object} [data.weapons] weapons.json data
 * @param {object} [data.progression] progression.json data
 * @param {object} [data.secondaryWeapons] secondaryWeapons.json data
 * @param {object} [data.shop] shop.json data
 * @param {object} [data.colors] palette from game.json "icons"
 */
export function configureIcons(data) {
  iconData = { ...iconData, ...data };
}

/** @returns {object} active color palette */
function palette() {
  return { ...DEFAULT_COLORS, ...(iconData.colors || {}) };
}

/** @param {string} id @returns {object|null} primary or secondary weapon definition */
function getWeaponDefinition(id) {
  const primaries = iconData.weapons && iconData.weapons.weapons;
  if (primaries && primaries[id]) return primaries[id];
  const secondaries = iconData.secondaryWeapons && iconData.secondaryWeapons.weapons;
  if (secondaries && secondaries[id]) return secondaries[id];
  return null;
}

/** @param {string} id @returns {object|undefined} shop item definition */
function getShopItem(id) {
  const items = iconData.shop && iconData.shop.items;
  if (!items) return undefined;
  return items.find((item) => item.id === id);
}

// ---- Shared shape helpers (48x48 design space) ----

/** Trace a lightning-bolt polygon. */
function boltPath(context, x, y, scale) {
  const points = [
    [26, 4], [14, 26], [22, 26], [20, 44], [34, 20], [25, 20],
  ];
  context.beginPath();
  points.forEach(([px, py], index) => {
    const dx = (px - 24) * scale + x;
    const dy = (py - 24) * scale + y;
    if (index === 0) context.moveTo(dx, dy);
    else context.lineTo(dx, dy);
  });
  context.closePath();
}

/** Trace a four-point star polygon. */
function starPath(context, cx, cy, outer, inner) {
  context.beginPath();
  for (let i = 0; i < 8; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 4;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
}

/** Trace a heater-shield outline. */
function shieldPath(context, cx, cy, scale) {
  context.beginPath();
  context.moveTo(cx, cy - 18 * scale);
  context.lineTo(cx + 14 * scale, cy - 12 * scale);
  context.lineTo(cx + 14 * scale, cy + 2 * scale);
  context.quadraticCurveTo(cx + 14 * scale, cy + 14 * scale, cx, cy + 18 * scale);
  context.quadraticCurveTo(cx - 14 * scale, cy + 14 * scale, cx - 14 * scale, cy + 2 * scale);
  context.lineTo(cx - 14 * scale, cy - 12 * scale);
  context.closePath();
}

// ---- Weapon icons ----

/** Draw a weapon from its data-driven look (crossbow, longbow, sword, mace). */
function drawWeaponLook(context, look) {
  const wood = look.color || '#d8c9a3';
  const metal = look.accentColor || '#6b6b6b';
  const string = look.stringColor || '#e8e4d8';
  if (look.glow > 0 && look.glowColor) {
    context.shadowColor = look.glowColor;
    context.shadowBlur = 5;
  }

  if (look.shape === 'crossbow') {
    context.fillStyle = wood;
    context.fillRect(6, 21, 30, 6);
    context.strokeStyle = metal;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(32, 10);
    context.quadraticCurveTo(44, 24, 32, 38);
    context.stroke();
    context.strokeStyle = string;
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(32, 10);
    context.lineTo(24, 24);
    context.lineTo(32, 38);
    context.stroke();
    context.strokeStyle = metal;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(18, 24);
    context.lineTo(40, 24);
    context.stroke();
    context.fillStyle = metal;
    context.beginPath();
    context.moveTo(45, 24);
    context.lineTo(37, 20.5);
    context.lineTo(37, 27.5);
    context.closePath();
    context.fill();
  } else if (look.shape === 'longbow') {
    context.strokeStyle = wood;
    context.lineWidth = 3.5;
    context.beginPath();
    context.moveTo(16, 5);
    context.quadraticCurveTo(40, 24, 16, 43);
    context.stroke();
    context.strokeStyle = string;
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(16, 5);
    context.lineTo(7, 24);
    context.lineTo(16, 43);
    context.stroke();
    context.strokeStyle = metal;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(7, 24);
    context.lineTo(38, 24);
    context.stroke();
    context.fillStyle = metal;
    context.beginPath();
    context.moveTo(44, 24);
    context.lineTo(35, 20);
    context.lineTo(35, 28);
    context.closePath();
    context.fill();
    context.strokeStyle = string;
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(11, 19);
    context.lineTo(16, 24);
    context.lineTo(11, 29);
    context.stroke();
  } else if (look.shape === 'mace') {
    context.save();
    context.translate(24, 26);
    context.rotate(-Math.PI / 4);
    context.fillStyle = look.color || '#5a3d1f';
    context.strokeStyle = '#14100c';
    context.lineWidth = 1.5;
    context.fillRect(-3, -6, 6, 26);
    context.strokeRect(-3, -6, 6, 26);
    context.translate(0, -16);
    context.fillStyle = metal;
    context.beginPath();
    context.arc(0, 0, 9, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.strokeStyle = metal;
    context.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      context.beginPath();
      context.moveTo(Math.cos(angle) * 8, Math.sin(angle) * 8);
      context.lineTo(Math.cos(angle) * 14, Math.sin(angle) * 14);
      context.stroke();
    }
    context.restore();
  } else {
    // Default: sword, drawn diagonally.
    context.save();
    context.translate(24, 24);
    context.rotate(-Math.PI / 4);
    context.fillStyle = wood;
    context.strokeStyle = '#14100c';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(-3, 8);
    context.lineTo(-3, -18);
    context.lineTo(0, -25);
    context.lineTo(3, -18);
    context.lineTo(3, 8);
    context.closePath();
    context.fill();
    context.stroke();
    context.strokeStyle = metal;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, -16);
    context.lineTo(0, 6);
    context.stroke();
    context.fillStyle = metal;
    context.fillRect(-9, 8, 18, 4);
    context.fillStyle = '#5a3d1f';
    context.fillRect(-2.5, 12, 5, 8);
    context.fillStyle = metal;
    context.beginPath();
    context.arc(0, 22, 3, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }
  context.shadowBlur = 0;
}

/** Draw a secondary weapon symbol (aura rings, twin bolts, holy bolt, wolf). */
function drawSecondaryWeapon(context, id, definition) {
  const color = definition.color || '#7fc8f8';
  if (id === 'aura_field') {
    context.strokeStyle = color;
    for (let i = 0; i < 3; i++) {
      context.globalAlpha = 0.9 - i * 0.25;
      context.lineWidth = 2.5 - i * 0.5;
      context.beginPath();
      context.arc(24, 24, 6 + i * 6, 0, Math.PI * 2);
      context.stroke();
    }
    context.globalAlpha = 0.25;
    context.fillStyle = color;
    context.beginPath();
    context.arc(24, 24, 6, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    return;
  }
  if (id === 'divine_smite') {
    // Holy bolt descending onto a star-marked impact point.
    context.fillStyle = color;
    boltPath(context, 24, 17, 0.7);
    context.fill();
    starPath(context, 24, 40, 6, 2.5);
    context.fill();
    return;
  }
  if (id === 'spirit_wolf') {
    // Spectral wolf head: pointed ears, snout, bright eyes.
    const c = palette();
    context.fillStyle = color;
    context.strokeStyle = c.outline;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(24, 26, 11, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.beginPath();
    context.moveTo(15, 19);
    context.lineTo(17, 7);
    context.lineTo(23, 16);
    context.closePath();
    context.moveTo(33, 19);
    context.lineTo(31, 7);
    context.lineTo(25, 16);
    context.closePath();
    context.fill();
    context.stroke();
    context.beginPath();
    context.moveTo(18, 32);
    context.lineTo(30, 32);
    context.lineTo(24, 42);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(20, 24, 1.8, 0, Math.PI * 2);
    context.arc(28, 24, 1.8, 0, Math.PI * 2);
    context.fill();
    return;
  }
  // Default: parallel bolts (Twin Shot).
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = 3;
  for (const y of [17, 31]) {
    context.beginPath();
    context.moveTo(8, y);
    context.lineTo(34, y);
    context.stroke();
    context.beginPath();
    context.moveTo(42, y);
    context.lineTo(33, y - 5);
    context.lineTo(33, y + 5);
    context.closePath();
    context.fill();
  }
}

/**
 * Draw a weapon icon by id into a 48x48 design-space context.
 * @returns {boolean} whether the id resolved to a drawable weapon
 */
function drawWeaponIcon(context, id) {
  const definition = getWeaponDefinition(id);
  if (!definition) return false;
  if (definition.look) {
    drawWeaponLook(context, definition.look);
    return true;
  }
  if (definition.color || id === 'aura_field' || id === 'twin_shot') {
    drawSecondaryWeapon(context, id, definition);
    return true;
  }
  return false;
}

// ---- Upgrade icons ----

/** Draw a symbolic upgrade icon by upgrade id into a 48x48 design-space context. */
function drawUpgradeIcon(context, id) {
  const c = palette();
  context.lineCap = 'round';
  context.lineJoin = 'round';

  switch (id) {
    case 'damage': {
      // Whetstone and blade: generic weapon damage, not projectile-specific.
      context.fillStyle = c.brown;
      context.strokeStyle = c.outline;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(7, 31);
      context.lineTo(32, 38);
      context.lineTo(41, 29);
      context.lineTo(16, 22);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = c.brownDark;
      context.beginPath();
      context.moveTo(16, 22);
      context.lineTo(41, 29);
      context.lineTo(38, 33);
      context.lineTo(14, 26);
      context.closePath();
      context.fill();

      context.fillStyle = c.steel;
      context.strokeStyle = c.outline;
      context.beginPath();
      context.moveTo(11, 23);
      context.lineTo(32, 5);
      context.lineTo(38, 9);
      context.lineTo(18, 27);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = c.steelDark;
      context.beginPath();
      context.moveTo(18, 27);
      context.lineTo(38, 9);
      context.lineTo(35, 14);
      context.lineTo(20, 29);
      context.closePath();
      context.fill();

      starPath(context, 36, 9, 7, 2.5);
      context.fillStyle = c.gold;
      context.fill();
      context.strokeStyle = c.goldDark;
      context.lineWidth = 1;
      context.stroke();
      break;
    }
    case 'haste': {
      context.fillStyle = c.gold;
      context.strokeStyle = c.goldDark;
      context.lineWidth = 1.5;
      boltPath(context, 24, 24, 0.95);
      context.fill();
      context.stroke();
      break;
    }
    case 'speed': {
      // Double chevron: movement speed.
      context.strokeStyle = c.green;
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(10, 12);
      context.lineTo(22, 24);
      context.lineTo(10, 36);
      context.moveTo(24, 12);
      context.lineTo(36, 24);
      context.lineTo(24, 36);
      context.stroke();
      break;
    }
    case 'armor': {
      shieldPath(context, 24, 24, 1);
      context.fillStyle = c.steel;
      context.fill();
      context.strokeStyle = c.gold;
      context.lineWidth = 2.5;
      context.stroke();
      shieldPath(context, 24, 24, 0.55);
      context.fillStyle = c.steelDark;
      context.fill();
      break;
    }
    case 'magnet': {
      // Horseshoe magnet.
      context.strokeStyle = c.red;
      context.lineWidth = 7;
      context.beginPath();
      context.arc(24, 21, 11, 0, Math.PI, true);
      context.stroke();
      context.fillStyle = c.red;
      context.fillRect(9.5, 21, 7, 15);
      context.fillRect(31.5, 21, 7, 15);
      context.fillStyle = c.steel;
      context.fillRect(9.5, 32, 7, 6);
      context.fillRect(31.5, 32, 7, 6);
      break;
    }
    case 'war_chest': {
      // Treasure chest: score multiplier.
      context.fillStyle = c.brown;
      context.strokeStyle = c.outline;
      context.lineWidth = 1.5;
      context.fillRect(9, 22, 30, 17);
      context.strokeRect(9, 22, 30, 17);
      context.fillStyle = c.brownDark;
      context.beginPath();
      context.moveTo(9, 22);
      context.lineTo(9, 19);
      context.quadraticCurveTo(24, 5, 39, 19);
      context.lineTo(39, 22);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = c.gold;
      context.fillRect(21, 24, 6, 9);
      context.fillRect(14, 22, 3, 17);
      context.fillRect(31, 22, 3, 17);
      break;
    }
    case 'piercing': {
      // Cracked shield with a straight slash: armor piercing without bolts.
      shieldPath(context, 24, 24, 1);
      context.fillStyle = c.steelDark;
      context.fill();
      context.strokeStyle = c.outline;
      context.lineWidth = 2;
      context.stroke();
      shieldPath(context, 24, 24, 0.72);
      context.fillStyle = c.steel;
      context.fill();
      context.strokeStyle = c.steelDark;
      context.lineWidth = 1;
      context.stroke();

      context.strokeStyle = c.outline;
      context.lineWidth = 6;
      context.beginPath();
      context.moveTo(10, 38);
      context.lineTo(38, 10);
      context.stroke();
      context.strokeStyle = c.gold;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(10, 38);
      context.lineTo(38, 10);
      context.stroke();
      context.strokeStyle = c.parchment;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(13, 35);
      context.lineTo(35, 13);
      context.stroke();
      break;
    }
    case 'cleave': {
      // Wide sword arc: layered slash strokes sweeping across the icon.
      context.strokeStyle = c.outline;
      context.lineWidth = 7;
      context.beginPath();
      context.arc(14, 40, 34, -Math.PI / 2.4, -Math.PI / 8);
      context.stroke();
      context.strokeStyle = c.steel;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(14, 40, 34, -Math.PI / 2.4, -Math.PI / 8);
      context.stroke();
      context.strokeStyle = c.parchment;
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(14, 40, 34, -Math.PI / 2.2, -Math.PI / 9);
      context.stroke();
      break;
    }
    case 'quake': {
      // Ground slam: expanding shockwave rings from the impact point.
      const rings = [
        { radius: 8, color: c.gold, width: 3 },
        { radius: 16, color: c.brown, width: 3 },
        { radius: 24, color: c.steelDark, width: 2.5 },
      ];
      for (const ring of rings) {
        context.strokeStyle = c.outline;
        context.lineWidth = ring.width + 2;
        context.beginPath();
        context.arc(24, 26, ring.radius, 0, Math.PI * 2);
        context.stroke();
        context.strokeStyle = ring.color;
        context.lineWidth = ring.width;
        context.beginPath();
        context.arc(24, 26, ring.radius, 0, Math.PI * 2);
        context.stroke();
      }
      break;
    }
    case 'field_dressing': {
      // Healing cross on a bandage.
      context.fillStyle = c.parchment;
      context.strokeStyle = c.outline;
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(24, 24, 16, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = c.red;
      context.fillRect(20, 13, 8, 22);
      context.fillRect(13, 20, 22, 8);
      break;
    }
    case 'chain_lightning': {
      context.fillStyle = c.blue;
      boltPath(context, 19, 18, 0.6);
      context.fill();
      context.fillStyle = c.gold;
      boltPath(context, 30, 32, 0.5);
      context.fill();
      break;
    }
    case 'dodge': {
      // Curved evasion arrow.
      context.strokeStyle = c.green;
      context.lineWidth = 3.5;
      context.beginPath();
      context.moveTo(10, 34);
      context.quadraticCurveTo(22, 8, 38, 18);
      context.stroke();
      context.fillStyle = c.green;
      context.beginPath();
      context.moveTo(43, 12);
      context.lineTo(43, 25);
      context.lineTo(31, 21);
      context.closePath();
      context.fill();
      break;
    }
    case 'critical_chance': {
      starPath(context, 24, 24, 18, 6);
      context.fillStyle = c.gold;
      context.fill();
      context.strokeStyle = c.goldDark;
      context.lineWidth = 1.5;
      context.stroke();
      break;
    }
    case 'critical_base': {
      shieldPath(context, 24, 24, 1);
      context.fillStyle = c.steelDark;
      context.fill();
      context.strokeStyle = c.steel;
      context.lineWidth = 2;
      context.stroke();
      starPath(context, 24, 23, 10, 3.5);
      context.fillStyle = c.gold;
      context.fill();
      break;
    }
    case 'luck': {
      // Fortune coin.
      context.fillStyle = c.gold;
      context.strokeStyle = c.goldDark;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(24, 24, 15, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      starPath(context, 24, 24, 8, 3);
      context.fillStyle = c.parchment;
      context.fill();
      break;
    }
    default: {
      // Fallback rune for unknown upgrades.
      starPath(context, 24, 24, 14, 5);
      context.fillStyle = c.steel;
      context.fill();
      context.strokeStyle = c.outline;
      context.lineWidth = 1.5;
      context.stroke();
    }
  }
  return true;
}

/** Draw the icon for a shop item by mapping it to a weapon or upgrade symbol. */
function drawShopIcon(context, itemId) {
  const item = getShopItem(itemId);
  if (!item) return false;
  if (item.type === 'weapon_unlock' && item.weaponId) {
    return drawWeaponIcon(context, item.weaponId);
  }
  if (item.type === 'starting_upgrade' && item.upgradeId) {
    return drawUpgradeIcon(context, item.upgradeId);
  }
  const upgradeId = SHOP_PERMANENT_ICONS[item.id];
  if (upgradeId) return drawUpgradeIcon(context, upgradeId);
  return drawUpgradeIcon(context, item.id);
}

// ---- Placeholder filling ----

/**
 * Fill a placeholder icon element created by a dialog module. The element's
 * data attribute selects the icon: data-weapon-icon / data-result-icon for
 * weapons, data-upgrade-icon for upgrades, data-shop-icon for shop items.
 * Does nothing when the id cannot be resolved, leaving the placeholder as is.
 * @param {HTMLElement} element placeholder span with a data-icon attribute
 */
export function fillIcon(element) {
  if (!element) return;

  const weaponId = element.dataset.weaponIcon || element.dataset.resultIcon;
  const upgradeId = element.dataset.upgradeIcon;
  const shopId = element.dataset.shopIcon;
  const iconKey = weaponId
    ? `weapon:${weaponId}`
    : upgradeId
      ? `upgrade:${upgradeId}`
      : shopId
        ? `shop:${shopId}`
        : '';
  if (!iconKey) return;
  // Skip already-rendered icons; redraw when the dialog reuses the element
  // with a different id (e.g. secondary weapon choices).
  if (element.dataset.iconKey === iconKey && element.querySelector('canvas')) return;

  const large = element.classList.contains('starting-weapon-icon')
    || element.classList.contains('secondary-weapon-icon');
  const size = large ? 64 : 48;

  const canvas = document.createElement('canvas');
  canvas.width = size * CANVAS_DPR;
  canvas.height = size * CANVAS_DPR;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  const context = canvas.getContext('2d');
  context.scale((CANVAS_DPR * size) / DESIGN_SIZE, (CANVAS_DPR * size) / DESIGN_SIZE);

  let drawn = false;
  if (weaponId) drawn = drawWeaponIcon(context, weaponId);
  else if (upgradeId) drawn = drawUpgradeIcon(context, upgradeId);
  else if (shopId) drawn = drawShopIcon(context, shopId);
  if (!drawn) return;

  element.textContent = '';
  element.append(canvas);
  element.dataset.iconKey = iconKey;
  element.classList.remove('icon-placeholder');
  element.classList.add('icon-rendered');
}
