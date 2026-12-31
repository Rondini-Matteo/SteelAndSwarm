import { formatHpValue } from '../game/stats.js';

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
  context.save();
  context.fillStyle = hud.backgroundColor;
  context.fillRect(0, 0, config.logicalWidth, hud.height);
  context.textBaseline = 'middle';

  const barHeight = hud.barHeight;
  const barY = (hud.height - barHeight) / 2;
  const labelFont = 'bold 14px system-ui, sans-serif';
  const smallFont = '11px system-ui, sans-serif';

  // HP Bar with label inside
  const hpBarX = padding;
  const hpBarWidth = 150;
  context.fillStyle = hud.barBackgroundColor;
  context.fillRect(hpBarX, barY, hpBarWidth, barHeight);
  context.fillStyle = hud.barColor;
  context.fillRect(hpBarX, barY, hpBarWidth * (player.hp / player.maxHp), barHeight);
  
  // HP label inside bar
  const hpLabel = `HP ${formatHpValue(player.hp)}/${formatHpValue(player.maxHp)}`;
  context.font = labelFont;
  context.textAlign = 'center';
  context.fillStyle = '#000';
  context.fillText(hpLabel, hpBarX + hpBarWidth / 2, barY + barHeight / 2 + 1);
  context.fillStyle = hud.textColor;
  context.fillText(hpLabel, hpBarX + hpBarWidth / 2, barY + barHeight / 2);

  // XP/Level Bar with label inside
  const xpBarX = hpBarX + hpBarWidth + hud.sectionGap;
  const xpBarWidth = 150;
  context.fillStyle = hud.barBackgroundColor;
  context.fillRect(xpBarX, barY, xpBarWidth, barHeight);
  const xpPercent = progression.xp / progression.xpToNext;
  context.fillStyle = '#7fc8f8';
  context.fillRect(xpBarX, barY, xpBarWidth * xpPercent, barHeight);
  
  // XP label inside bar
  context.font = labelFont;
  context.fillStyle = '#000';
  context.fillText(`Lv ${progression.level} | ${progression.xp}/${progression.xpToNext}`, xpBarX + xpBarWidth / 2, barY + barHeight / 2 + 1);
  context.fillStyle = hud.textColor;
  context.fillText(`Lv ${progression.level} | ${progression.xp}/${progression.xpToNext}`, xpBarX + xpBarWidth / 2, barY + barHeight / 2);

  // Wave Progress Bar with label inside
  const waveBarX = xpBarX + xpBarWidth + hud.sectionGap;
  const waveBarWidth = 150;
  context.fillStyle = hud.barBackgroundColor;
  context.fillRect(waveBarX, barY, waveBarWidth, barHeight);
  const wavePercent = waves.getProgressPercent() / 100;
  context.fillStyle = waves.isBossActive() ? '#ff4444' : '#44ff44';
  context.fillRect(waveBarX, barY, waveBarWidth * wavePercent, barHeight);
  
  // Wave label inside bar
  context.font = labelFont;
  context.fillStyle = '#000';
  if (waves.isBossActive()) {
    context.fillText(`Wave ${waves.wave} - BOSS!`, waveBarX + waveBarWidth / 2, barY + barHeight / 2 + 1);
  } else {
    context.fillText(`Wave ${waves.wave} | ${waves.waveProgress}/${waves.waveProgressTarget}`, waveBarX + waveBarWidth / 2, barY + barHeight / 2 + 1);
  }
  context.fillStyle = hud.textColor;
  if (waves.isBossActive()) {
    context.fillText(`Wave ${waves.wave} - BOSS!`, waveBarX + waveBarWidth / 2, barY + barHeight / 2);
  } else {
    context.fillText(`Wave ${waves.wave} | ${waves.waveProgress}/${waves.waveProgressTarget}`, waveBarX + waveBarWidth / 2, barY + barHeight / 2);
  }

  // Right side info (weapon, optional secondary weapon, score, coins)
  context.textAlign = 'right';
  context.font = smallFont;
  context.fillStyle = hud.textColor;
  const hasSecondaryWeapon = secondaryWeapons && secondaryWeapons.hasActiveWeapon();
  const rightX = config.logicalWidth - padding;
  context.fillText(
    `${weapon.definition.name} | Score ${score} | Coins ${coins}`,
    rightX,
    hasSecondaryWeapon ? hud.height / 2 - 7 : hud.height / 2,
  );
  if (hasSecondaryWeapon) {
    const level = typeof secondaryWeapons.getLevel === 'function'
      ? secondaryWeapons.getLevel()
      : 1;
    const maxLevel = typeof secondaryWeapons.getMaxLevel === 'function'
      ? secondaryWeapons.getMaxLevel()
      : 5;
    const evolved = secondaryWeapons.definition && secondaryWeapons.definition.evolved;
    context.fillText(
      `Secondary: ${secondaryWeapons.getActiveWeaponName()}${evolved ? ' · Evolved' : ''} · Lv ${level}/${maxLevel}`,
      rightX,
      hud.height / 2 + 9,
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
  context.save();
  context.fillStyle = 'rgb(0 0 0 / 65%)';
  context.fillRect(0, 0, width, height);
  context.fillStyle = config.hud.textColor;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = '32px Georgia, serif';
  context.fillText('Defeated', width / 2, height / 2 - 40);
  context.font = '18px system-ui, sans-serif';
  const message = result
    ? `Score ${result.score} | Coins earned ${result.coinsEarned}`
    : 'Open the shop or try again.';
  context.fillText(message, width / 2, height / 2 + 4);
  context.fillText('Choose Try Again or Open Shop.', width / 2, height / 2 + 36);
  context.restore();
}
