import { formatHpValue } from '../game/stats.js';

/**
 * Draw a cel-shaded HUD bar with background, fill, border, and highlight.
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {number} percent 0-1 fill ratio
 * @param {object} hud HUD config from game.json
 * @param {string} fillColor main fill color
 * @param {string} highlightColor top highlight color
 */
function drawBar(context, x, y, width, height, percent, hud, fillColor, highlightColor) {
  const clamped = Math.max(0, Math.min(1, percent));
  // Background.
  context.fillStyle = hud.barBackgroundColor;
  context.fillRect(x, y, width, height);
  // Fill.
  if (clamped > 0) {
    context.fillStyle = fillColor;
    context.fillRect(x, y, width * clamped, height);
    // Hard-edged top highlight (cel-shading: flat two-tone, no gradients).
    context.fillStyle = highlightColor;
    context.fillRect(x, y, width * clamped, Math.max(2, height * 0.3));
  }
  // Border.
  context.strokeStyle = hud.barBorderColor;
  context.lineWidth = 1;
  context.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
}

/**
 * Draw centered text with a hard shadow for readability over any background.
 * @param {CanvasRenderingContext2D} context
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @param {string} shadowColor
 */
function drawShadowText(context, text, x, y, color, shadowColor) {
  context.fillStyle = shadowColor;
  context.fillText(text, x + 1, y + 1);
  context.fillStyle = color;
  context.fillText(text, x, y);
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {object} player
 * @param {object} enemies
 * @param {object} weapon
 * @param {object} progression
 * @param {object} waves
 * @param {object} config
 * @param {number} [score] current run score
 * @param {number} [coins] persistent coin balance
 * @param {object} [secondaryWeapons] active secondary weapon manager
 */
export function drawHud(context, player, enemies, weapon, progression, waves, config, score = 0, coins = 0, secondaryWeapons = null) {
  const hud = config.hud;
  const padding = hud.padding;
  const W = config.logicalWidth;

  context.save();

  // HUD background strip with a bottom border.
  context.fillStyle = hud.backgroundColor;
  context.fillRect(0, 0, W, hud.height);
  context.fillStyle = hud.backgroundBorderColor;
  context.fillRect(0, hud.height - 2, W, 2);

  context.textBaseline = 'middle';

  const barHeight = hud.barHeight;
  const barY = (hud.height - barHeight) / 2;
  const barWidth = hud.barWidth;
  const labelFont = hud.labelFont;
  const smallFont = hud.smallFont;

  // ---- HP Bar ----
  const hpBarX = padding;
  const hpPercent = player.maxHp > 0 ? player.hp / player.maxHp : 0;
  drawBar(context, hpBarX, barY, barWidth, barHeight, hpPercent, hud, hud.hpBarColor, hud.hpBarHighlightColor);

  const hpLabel = `HP ${formatHpValue(player.hp)}/${formatHpValue(player.maxHp)}`;
  context.font = labelFont;
  context.textAlign = 'center';
  drawShadowText(context, hpLabel, hpBarX + barWidth / 2, barY + barHeight / 2, hud.textColor, hud.textShadowColor);

  // ---- XP / Level Bar ----
  const xpBarX = hpBarX + barWidth + hud.sectionGap;
  const xpPercent = progression.xpToNext > 0 ? progression.xp / progression.xpToNext : 0;
  drawBar(context, xpBarX, barY, barWidth, barHeight, xpPercent, hud, hud.xpBarColor, hud.xpBarHighlightColor);

  const xpLabel = `Lv ${progression.level} | ${progression.xp}/${progression.xpToNext}`;
  context.font = labelFont;
  drawShadowText(context, xpLabel, xpBarX + barWidth / 2, barY + barHeight / 2, hud.textColor, hud.textShadowColor);

  // ---- Wave Progress Bar ----
  const waveBarX = xpBarX + barWidth + hud.sectionGap;
  const wavePercent = waves.getProgressPercent() / 100;
  const isBoss = waves.isBossActive();
  const waveFill = isBoss ? hud.bossWaveBarColor : hud.waveBarColor;
  const waveHighlight = isBoss ? hud.bossWaveBarHighlightColor : hud.waveBarHighlightColor;
  drawBar(context, waveBarX, barY, barWidth, barHeight, wavePercent, hud, waveFill, waveHighlight);

  context.font = labelFont;
  const waveLabel = isBoss
    ? `Wave ${waves.wave} — BOSS!`
    : `Wave ${waves.wave} | ${waves.waveProgress}/${waves.waveProgressTarget}`;
  drawShadowText(context, waveLabel, waveBarX + barWidth / 2, barY + barHeight / 2, hud.textColor, hud.textShadowColor);

  // ---- Right side info (weapon, secondary, score, coins) ----
  context.textAlign = 'right';
  context.font = smallFont;
  const hasSecondaryWeapon = secondaryWeapons && secondaryWeapons.hasActiveWeapon();
  const rightX = W - padding;
  const primaryLine = `${weapon.definition.name}  |  Score ${score}  |  Coins ${coins}`;
  drawShadowText(
    context,
    primaryLine,
    rightX,
    hasSecondaryWeapon ? hud.height / 2 - 8 : hud.height / 2,
    hud.textColor,
    hud.textShadowColor,
  );

  if (hasSecondaryWeapon) {
    const level = typeof secondaryWeapons.getLevel === 'function'
      ? secondaryWeapons.getLevel()
      : 1;
    const maxLevel = typeof secondaryWeapons.getMaxLevel === 'function'
      ? secondaryWeapons.getMaxLevel()
      : 5;
    const evolved = secondaryWeapons.definition && secondaryWeapons.definition.evolved;
    const secondaryLine = `Secondary: ${secondaryWeapons.getActiveWeaponName()}${evolved ? ' · Evolved' : ''} · Lv ${level}/${maxLevel}`;
    drawShadowText(
      context,
      secondaryLine,
      rightX,
      hud.height / 2 + 10,
      hud.textColor,
      hud.textShadowColor,
    );
  }

  context.restore();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {object} config
 * @param {object|null} [result] finalized run result
 */
export function drawGameOver(context, config, result = null) {
  const width = config.logicalWidth;
  const height = config.logicalHeight;
  const hud = config.hud;
  context.save();
  context.fillStyle = 'rgb(0 0 0 / 70%)';
  context.fillRect(0, 0, width, height);
  context.textAlign = 'center';
  context.textBaseline = 'middle';

  context.font = 'bold 36px Georgia, serif';
  drawShadowText(context, 'Defeated', width / 2, height / 2 - 48, '#c94a4a', '#000000');

  context.font = '18px system-ui, sans-serif';
  const message = result
    ? `Score ${result.score}  |  Coins earned ${result.coinsEarned}`
    : 'Open the shop or try again.';
  drawShadowText(context, message, width / 2, height / 2 + 4, hud.textColor, hud.textShadowColor);
  drawShadowText(context, 'Choose Try Again or Open Shop.', width / 2, height / 2 + 38, hud.textColor, hud.textShadowColor);
  context.restore();
}
