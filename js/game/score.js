/**
 * Run scoring and death conversion are data-driven through config.scoring.
 * scoreMultiplier belongs to the current run and is changed by in-run upgrades.
 *
 * baseScore = kills * killPoints
 *           + floor(elapsedSeconds) * survivalPointsPerSecond
 *           + (wave - 1) * waveScoreBonus
 * score = floor(baseScore * scoreMultiplier)
 * coins = floor(score / coinDivisor) + (wave - 1) * waveBonusPerWave
 *
 * Waves are 1-based, so wave 1 has no wave score or coin bonus.
 */

function numberOrZero(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

/**
 * @param {{kills: number, elapsed: number, wave: number, scoreMultiplier?: number}} run
 * @param {object} config game config containing scoring values
 * @returns {number} integer score for the current run
 */
export function calculateScore({ kills, elapsed, wave, scoreMultiplier = 1 }, config) {
  const scoring = config.scoring || {};
  const waveIndex = Math.max(0, Math.floor(numberOrZero(wave)) - 1);
  const baseScore = Math.max(0, numberOrZero(kills)) * numberOrZero(scoring.killPoints)
    + Math.max(0, Math.floor(numberOrZero(elapsed))) * numberOrZero(scoring.survivalPointsPerSecond)
    + waveIndex * numberOrZero(scoring.waveScoreBonus);
  const multiplier = Math.max(0, numberOrZero(scoreMultiplier));
  return Math.floor(baseScore * multiplier);
}

/**
 * @param {number} wave 1-based wave reached at death
 * @param {object} config game config containing scoring values
 * @returns {number} wave bonus added after the score conversion
 */
export function calculateWaveBonus(wave, config) {
  const scoring = config.scoring || {};
  const waveIndex = Math.max(0, Math.floor(numberOrZero(wave)) - 1);
  return Math.floor(waveIndex * numberOrZero(scoring.waveBonusPerWave));
}

/**
 * @param {number} score run score
 * @param {number} wave 1-based wave reached at death
 * @param {object} config game config containing scoring values
 * @returns {number} coins awarded once at death
 */
export function calculateCoins(score, wave, config) {
  const scoring = config.scoring || {};
  const divisor = numberOrZero(scoring.coinDivisor);
  const converted = divisor > 0 ? Math.floor(Math.max(0, numberOrZero(score)) / divisor) : 0;
  return converted + calculateWaveBonus(wave, config);
}
