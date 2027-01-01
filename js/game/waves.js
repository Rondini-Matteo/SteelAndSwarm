/** Wave progression with kill-based progress bar and boss encounters. */
export class WaveManager {
  /**
   * @param {object} config
   * @param {object} enemies
   */
  constructor(config, enemies) {
    this.config = config;
    this.enemies = enemies;
    this.elapsed = 0;
    this.wave = 1;
    this.interval = config.baseInterval;
    this.spawnCount = config.spawnCountBase;
    this.hpMultiplier = 1;
    this.speedMultiplier = 1;
    this.activeLimit = config.baseMaxActive;
    this.applyEarlyWaveSpawnBoost();
    this.enemies.activeLimit = this.activeLimit;
    this.spawnTimer = this.interval;

    // Wave progress system
    this.waveProgress = 0;
    this.waveProgressStep = config.waveProgressPerWave || 10;
    this.waveProgressOffset = config.waveProgressOffset || 0;
    this.waveProgressTarget = (config.waveProgressTarget || 20) + this.waveProgressOffset;
    this.bossActive = false;
    this.bossSpawned = false;
    this.normalSpawnMultiplier = 1;

    // Callbacks
    this.onBossSpawn = null;
    this.onBossDefeated = null;
    this.onWaveComplete = null;
  }

  /** @param {object} enemy */
  handleEnemyKilled(enemy) {
    if (enemy.isBoss) {
      this.handleBossDefeated(enemy);
    } else if (!this.bossActive) {
      this.waveProgress++;
      if (this.waveProgress >= this.waveProgressTarget) {
        this.spawnBoss();
      }
    }
  }

  /** Spawn a boss for the current wave */
  spawnBoss() {
    if (this.bossActive || this.bossSpawned) return;

    this.bossActive = true;
    this.bossSpawned = true;
    this.normalSpawnMultiplier = this.config.bossSpawnMultiplier || 0.3;

    // Calculate boss stats based on wave
    const waveIndex = this.wave - 1;
    const bossConfig = this.config.boss || {};
    const baseHp = bossConfig.baseHp || 500;
    const baseDamage = bossConfig.baseDamage || 20;
    const baseSpeed = bossConfig.baseSpeed || 40;
    const hpMultiplier = bossConfig.hpMultiplierPerWave || 1.3;
    const damageMultiplier = bossConfig.damageMultiplierPerWave || 1.2;

    const bounds = this.enemies.bounds;
    const bossData = {
      x: bounds.minX + (bounds.maxX - bounds.minX) / 2,
      y: bounds.minY + 50,
      radius: bossConfig.radius || 30,
      speed: baseSpeed * Math.pow(1.05, waveIndex),
      hp: baseHp * Math.pow(hpMultiplier, waveIndex),
      maxHp: baseHp * Math.pow(hpMultiplier, waveIndex),
      contactDamage: baseDamage * Math.pow(damageMultiplier, waveIndex),
      xpValue: bossConfig.xpValue || 100,
      color: bossConfig.color || '#8b0000',
      accentColor: bossConfig.accentColor || '#ffd700',
      outlineColor: bossConfig.outlineColor || '#20242a',
      shadowColor: bossConfig.shadowColor || '#000000',
      skin: bossConfig.skin || 'default',
      animation: bossConfig.animation || null,
      wave: this.wave,
    };

    this.enemies.spawnBoss(bossData);

    if (this.onBossSpawn) this.onBossSpawn(bossData);
  }

  /** @param {object} boss */
  handleBossDefeated(boss) {
    this.bossActive = false;
    this.normalSpawnMultiplier = 1;
    this.waveProgress = 0;
    // Increase the target by the configured step for each subsequent wave,
    // while preserving the flat offset (110, 120, 130, ... with defaults).
    this.waveProgressTarget = (this.config.waveProgressTarget || 10)
      + (this.wave * this.waveProgressStep)
      + this.waveProgressOffset;

    if (this.onBossDefeated) this.onBossDefeated(boss);
    if (this.onWaveComplete) this.onWaveComplete(this.wave);

    // Advance to next wave
    this.wave++;
    const waveIndex = this.wave - 1;
    this.interval = Math.max(
      this.config.minInterval,
      this.config.baseInterval * Math.pow(this.config.intervalMultiplierPerWave, waveIndex),
    );
    this.spawnCount = Math.min(
      this.config.maxSpawnCount,
      this.config.spawnCountBase + this.config.spawnCountPerWave * waveIndex,
    );
    this.hpMultiplier = Math.pow(this.config.hpMultiplierPerWave, waveIndex);
    this.speedMultiplier = Math.pow(this.config.speedMultiplierPerWave, waveIndex);
    this.activeLimit = Math.min(
      this.config.maxActiveCap,
      this.config.baseMaxActive + this.config.maxActivePerWave * waveIndex,
    );
    this.applyEarlyWaveSpawnBoost();
    this.enemies.activeLimit = this.activeLimit;
    this.bossSpawned = false;
  }

  /** Apply the configured spawn boost to early waves only. */
  applyEarlyWaveSpawnBoost() {
    const boost = this.config.earlyWaveSpawnBoost;
    const earlyWaves = boost ? Math.max(0, Math.floor(boost.waves || 0)) : 0;
    if (this.wave > earlyWaves) return;

    this.spawnCount = Math.min(
      this.config.maxSpawnCount,
      this.spawnCount + (boost.spawnCountBonus || 0),
    );
    this.interval = Math.max(
      this.config.minInterval,
      this.interval * (boost.intervalMultiplier || 1),
    );
    this.activeLimit = Math.min(
      this.config.maxActiveCap,
      this.activeLimit + (boost.activeLimitBonus || 0),
    );
  }

  /** @param {number} deltaTime */
  update(deltaTime) {
    this.elapsed += deltaTime;

    // During boss fight, reduce normal enemy spawning but never to 0
    const effectiveSpawnCount = this.bossActive
      ? Math.max(1, Math.floor(this.spawnCount * this.normalSpawnMultiplier))
      : this.spawnCount;

    this.spawnTimer -= deltaTime;
    if (this.spawnTimer <= 0) {
      for (let index = 0; index < effectiveSpawnCount; index++) {
        this.enemies.spawn(this.hpMultiplier, this.speedMultiplier, this.wave);
      }
      this.spawnTimer += this.interval;
    }
  }

  /** @returns {number} XP multiplier for normal enemies in the current wave */
  getNormalEnemyXpMultiplier() {
    const startWave = this.config.xpMultiplierStartWave ?? 1;
    const multiplier = this.config.xpMultiplierPerWave ?? 1;
    return Math.pow(multiplier, Math.max(0, this.wave - startWave));
  }

  /** @returns {number} wave progress percentage (0-100) */
  getProgressPercent() {
    if (this.bossActive) return 100;
    return Math.min(100, (this.waveProgress / this.waveProgressTarget) * 100);
  }

  /** @returns {boolean} whether a boss is currently active */
  isBossActive() {
    return this.bossActive;
  }

  /** @returns {object|null} current boss or null */
  getCurrentBoss() {
    return this.enemies.boss;
  }
}
