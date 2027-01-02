import { Engine } from '../core/engine.js';
import { Input } from '../core/input.js';
import { SaveStore } from '../core/save.js';
import { SpatialHash } from '../core/spatialHash.js';
import { createBounds, createArenaRenderer } from './arena.js';
import { EnemyPool } from './enemies.js';
import { ChestPool } from './chests.js';
import { updateDamageOverTime } from './combat.js';
import { EffectPool } from './effects.js';
import { PickupPool } from './pickups.js';
import { Progression } from './progression.js';
import { ProjectilePool, resolveProjectileCollisions, updateProjectileAuras, updateProjectileAuraBurn } from './projectiles.js';
import { createPlayer, updatePlayer, updatePassiveHealing, drawPlayer } from './player.js';
import { getRunStatSections } from './stats.js';
import { calculateCoins, calculateScore } from './score.js';
import { SecondaryWeaponManager } from './secondaryWeapons.js';
import { SecondaryEvolutionSystem } from './evolutions.js';
import { Shop } from './shop.js';
import { UpgradeSystem } from './upgrades.js';
import { FusionSystem, Weapon } from './weapons.js';
import { WaveManager } from './waves.js';
import { drawGameOver, drawHud } from '../ui/hud.js';
import { ForgeDialog } from '../ui/forge.js';
import { LevelUpDialog, SecondaryWeaponDialog, SecondaryEvolutionDialog, PauseDialog } from '../ui/menus.js';
import { RunStatsDialog } from '../ui/stats.js';

/**
 * Create the complete playable run and its update/render loop.
 * @param {object} options
 * @param {object} [options.shop] shared meta-progression shop
 * @param {object} [options.saveStore] shared persistent save store
 * @param {object} [options.shopData] shop.json data for standalone/test use
 * @param {string} [options.startingWeapon] weapon selected for this run
 * @param {object} [options.secondaryWeaponData] secondaryWeapons.json data
 * @param {object} [options.audio] procedural AudioManager for sound effects
 * @param {object} [options.gameOverDialog] shared game-over dialog
 * @param {object} [options.shopDialog] shared shop dialog, used to pause the run
 * @param {object} [options.optionsDialog] shared options dialog, used to pause the run
 * @param {object} [options.weaponSelectDialog] pre-run weapon dialog, used to pause an existing run
 * @param {(result: object) => void} [options.onRunEnd] death notification
 * @returns {object} session state, engine, and cleanup/finalization helpers
 */
export function createSession({
  config,
  weaponData,
  startingWeapon = null,
  enemyData,
  progressionData,
  waveData,
  canvas,
  secondaryWeaponData = null,
  audio = null,
  shop = null,
  saveStore = null,
  shopData = null,
  gameOverDialog = null,
  shopDialog = null,
  optionsDialog = null,
  weaponSelectDialog = null,
  onRunEnd = null,
}) {
  // Render at a higher backing-store resolution for crisp text and sprites,
  // while all game logic keeps using the fixed logical coordinates.
  const renderScale = config.renderScale || 1;
  canvas.width = config.logicalWidth * renderScale;
  canvas.height = config.logicalHeight * renderScale;

  const saves = saveStore || new SaveStore();
  const metaShop = shop || (shopData ? new Shop(shopData, saves, weaponData) : null);
  const input = new Input(canvas, config.input.pointerDeadzone);
  const arenaRenderer = createArenaRenderer(config);
  const player = createPlayer(config.player, config.logicalWidth, config.logicalHeight);
  const playerBounds = createBounds(config, config.player.radius);
  const maxEnemyRadius = Math.max(...Object.values(enemyData.types).map((t) => t.radius));
  const enemyBounds = createBounds(config, maxEnemyRadius);
  const enemies = new EnemyPool(enemyData, enemyBounds);
  const chests = new ChestPool(enemyData.chests || { maxActive: 0, contents: [] }, Math.random);
  const weapon = new Weapon(weaponData, startingWeapon || weaponData.startingWeapon);
  const projectiles = new ProjectilePool(
    weapon.definition,
    createBounds(config, weapon.definition.projectileRadius),
  );
  const secondaryWeapons = new SecondaryWeaponManager(
    secondaryWeaponData || {},
    createBounds(config, 0),
  );
  const evolutionSystem = new SecondaryEvolutionSystem(
    secondaryWeaponData || {}, weapon, secondaryWeapons, projectiles,
  );
  const pickups = new PickupPool(progressionData.xp);
  const progression = new Progression(progressionData);
  const runStats = {
    scoreMultiplier: 1,
    healLevel: 0,
    healTimer: 0,
    chainLightningLevel: 0,
    damageBySource: {},
    killsByType: {},
  };
  const effects = new EffectPool(config.effects || {}, Math.random);
  // Visual/audio feedback whenever the knight successfully dodges a hit.
  player.onDodge = () => {
    effects.spawnDodge(player);
    if (audio) audio.play('dodge');
  };
  const combatContext = {
    player,
    runStats,
    chainConfig: progressionData.chainLightning || null,
    random: Math.random,
    onHit: (enemy, damage, critical, source) => {
      if (source) {
        runStats.damageBySource[source] = (runStats.damageBySource[source] || 0) + damage;
      }
      if (critical) effects.spawnCritical(enemy);
      if (audio) audio.play('hit');
    },
    onChain: (source, target, critical) => {
      effects.spawnChain(source, target, critical);
    },
    onHeal: (player) => {
      effects.spawnHealing(player);
      if (audio) audio.play('heal');
    },
  };
  const upgradeSystem = new UpgradeSystem(
    progressionData, weapon, player, pickups, Math.random, runStats, secondaryWeapons,
  );
  if (metaShop) {
    metaShop.applyRunBonuses(player, pickups);
    metaShop.applyStartingUpgrades(upgradeSystem);
  }
  const fusion = new FusionSystem(weaponData, progressionData, weapon, upgradeSystem);
  const waves = new WaveManager(waveData, enemies);
  const spatialHash = new SpatialHash(
    config.logicalWidth,
    config.logicalHeight,
    config.combat.spatialCellSize,
  );
  const levelUpDialog = new LevelUpDialog();
  const secondaryWeaponDialog = new SecondaryWeaponDialog();
  const secondaryEvolutionDialog = new SecondaryEvolutionDialog();
  const forgeDialog = new ForgeDialog(fusion);
  const runStatsDialog = new RunStatsDialog();
  let runResult = null;
  let quitRequested = false;
  let pendingEvolution = null;
  let bossRewardPending = false;
  let secondaryWeaponPending = false;
  let previousHp = player.hp;
  let rerollsRemaining = progressionData.rerollsPerRun ?? 0;

  const showPendingEvolution = () => {
    if (!pendingEvolution || secondaryEvolutionDialog.isOpen || player.dead) return;
    if (forgeDialog.isOpen || levelUpDialog.isOpen || secondaryWeaponDialog.isOpen || runStatsDialog.isOpen) return;
    if (shopDialog && shopDialog.isOpen) return;
    if (optionsDialog && optionsDialog.isOpen) return;
    const evolution = pendingEvolution;
    pendingEvolution = null;
    if (audio) audio.play('fusion');
    secondaryEvolutionDialog.show(evolution);
  };

  const syncEvolutions = () => {
    const evolved = evolutionSystem.refresh();
    if (evolved) pendingEvolution = evolved;
    showPendingEvolution();
  };

  forgeDialog.onAvailabilityChange = () => {
    if (audio) audio.play('fusionReady');
  };
  forgeDialog.onFused = () => {
    forgeDialog.refreshAvailability(false);
    if (audio) audio.play('fusion');
    syncEvolutions();
  };

  // Resume the AudioContext on the first user gesture (autoplay policy).
  // Music starts once the context is running.
  const unlockAudio = () => {
    if (!audio) return;
    audio.unlock();
    if (!audio.isMusicPlaying()) audio.startMusic();
  };
  // The knight plays a shot animation whenever the primary weapon fires,
  // independent of whether audio is available.
  weapon.onFire = () => {
    player.shotFlash = config.player.shotFlashDuration || 0;
    if (audio) audio.play('shoot');
  };
  if (audio) {
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    secondaryWeapons.onFire = () => audio.play('secondaryShoot');
    // Try to start music immediately (works on restart when context is unlocked).
    audio.startMusic();
  }

  // Single onKill handler that does everything
  enemies.onKill = (enemy) => {
    // Normal enemies scale with the wave; boss rewards remain unchanged.
    const xpMultiplier = enemy.isBoss ? 1 : waves.getNormalEnemyXpMultiplier();
    pickups.spawn(enemy.x, enemy.y, Math.round(enemy.xpValue * xpMultiplier));
    // Track kills per enemy type for the run recap
    const typeId = enemy.typeId || 'unknown';
    runStats.killsByType[typeId] = (runStats.killsByType[typeId] || 0) + 1;
    // Notify wave manager about the kill (for progress bar and boss logic)
    waves.handleEnemyKilled(enemy);
    if (audio) audio.play('kill');
  };

  // Boss event handlers
  waves.onBossSpawn = (boss) => {
    console.log(`Boss spawned for wave ${boss.wave}!`);
    if (audio) {
      audio.play('bossSpawn');
      audio.switchMusic('boss');
    }
  };

  waves.onBossDefeated = (boss) => {
    console.log(`Boss defeated! Wave ${boss.wave} complete.`);
    // Boss gives extra XP and a free upgrade
    const bonusXp = boss.xpValue * 2;
    pickups.spawn(boss.x, boss.y, bonusXp);
    if (audio) {
      audio.play('bossDefeated');
      audio.switchMusic('normal');
    }
    const secondaryLeveled = secondaryWeapons.registerBossDefeat();
    syncEvolutions();
    if (secondaryLeveled && audio) {
      audio.play('secondaryLevelUp');
    }
    bossRewardPending = true;
    if (!secondaryWeapons.hasActiveWeapon() && secondaryWeapons.getChoices().length > 0) {
      secondaryWeaponPending = true;
    }
  };

  let wavesSinceChest = 0;
  let nextChestInterval = 0;
  const chestConfig = enemyData.chests;
  if (chestConfig && chestConfig.spawnIntervalWaves) {
    const [minWaves, maxWaves] = chestConfig.spawnIntervalWaves;
    nextChestInterval = minWaves + Math.floor(Math.random() * (maxWaves - minWaves + 1));
  }

  waves.onWaveComplete = (wave) => {
    console.log(`Wave ${wave} complete! Moving to wave ${wave + 1}.`);
    // Spawn a chest every 3-4 waves (randomized interval from config).
    if (chestConfig && chestConfig.spawnIntervalWaves) {
      wavesSinceChest++;
      if (wavesSinceChest >= nextChestInterval && chests.spawn(enemyBounds)) {
        // Reset only on a successful spawn: if the pool is full of uncollected
        // chests, keep the counter so we retry on the next wave.
        wavesSinceChest = 0;
        const [minWaves, maxWaves] = chestConfig.spawnIntervalWaves;
        nextChestInterval = minWaves + Math.floor(Math.random() * (maxWaves - minWaves + 1));
      }
    }
  };

  /** @returns {number} score at the current point in the run */
  const getScore = () => calculateScore({
    kills: enemies.kills,
    elapsed: waves.elapsed,
    wave: waves.wave,
    scoreMultiplier: runStats.scoreMultiplier,
  }, config);

  /** @returns {object[]} current display-ready run statistics */
  const getStatsSections = () => getRunStatSections({
    player,
    weapon,
    secondaryWeapons,
    pickups,
    runStats,
    progressionData,
    progression,
    waves,
    score: getScore(),
    upgradeLevels: upgradeSystem.levels,
  });

  /** Convert a dead run to coins exactly once and notify the UI. */
  const finalizeRun = () => {
    if (!player.dead || runResult) return runResult;
    const score = getScore();
    const coinsEarned = calculateCoins(score, waves.wave, config);
    saves.addCoins(coinsEarned);
    runResult = {
      score,
      coinsEarned,
      totalCoins: saves.data.coins,
      wave: waves.wave,
      kills: enemies.kills,
      elapsed: waves.elapsed,
      quit: quitRequested,
      damageBySource: { ...runStats.damageBySource },
      killsByType: { ...runStats.killsByType },
      upgrades: { ...upgradeSystem.levels },
      primaryWeaponName: weapon.definition.name,
      secondaryWeaponName: secondaryWeapons.hasActiveWeapon() ? secondaryWeapons.getActiveWeaponName() : null,
    };
    if (onRunEnd) onRunEnd(runResult);
    if (audio) {
      audio.play('gameOver');
      audio.stopMusic();
    }
    return runResult;
  };

  /** End the current run voluntarily (pause menu → End run), awarding coins as on death. */
  const endRun = () => {
    if (player.dead || runResult) return;
    quitRequested = true;
    player.dead = true;
    finalizeRun();
  };

  const pauseDialog = new PauseDialog({
    onStats: () => runStatsDialog.show(getStatsSections()),
    onEndRun: () => endRun(),
  });

  const showLevelUp = () => {
    if (progression.pendingLevels <= 0 || levelUpDialog.isOpen) return;
    const choices = upgradeSystem.getChoices();
    if (choices.length === 0) {
      progression.consumeLevelUp();
      processBossRewards();
      return;
    }
    if (audio) audio.play('levelUp');

    const presentChoices = (currentChoices) => {
      const currentIds = new Set(currentChoices.map((choice) => choice.id));
      levelUpDialog.show(
        progression.level,
        currentChoices,
        (choice) => {
          upgradeSystem.apply(choice);
          forgeDialog.refreshAvailability();
          progression.consumeLevelUp();
          processBossRewards();
        },
        fusion.getFusionComponentIds(),
        {
          sections: getStatsSections(),
          getEffects: (choice) => upgradeSystem.getUpgradePreview(choice),
          getLevelText: (choice) => {
            const currentLevel = upgradeSystem.levels[choice.id] || 0;
            return `Lv ${currentLevel}/${choice.maxLevel} → ${currentLevel + 1}/${choice.maxLevel}`;
          },
        },
        {
          remaining: rerollsRemaining,
          canReroll: rerollsRemaining > 0 && upgradeSystem.hasAlternativeChoices(currentChoices),
          onReroll: () => {
            if (rerollsRemaining <= 0 || !upgradeSystem.hasAlternativeChoices(currentChoices)) return;
            const nextChoices = upgradeSystem.getChoices(currentIds);
            if (nextChoices.length === 0) return;
            rerollsRemaining--;
            presentChoices(nextChoices);
          },
        },
        weapon.definition.id,
      );
    };

    presentChoices(choices);
  };

  /**
   * Present pending run rewards one dialog at a time. The secondary choice is
   * shown first after a boss; the existing free boss upgrade follows it.
   */
  const processBossRewards = () => {
    if (levelUpDialog.isOpen || secondaryWeaponDialog.isOpen || secondaryEvolutionDialog.isOpen) return;

    if (secondaryWeaponPending) {
      secondaryWeaponPending = false;
      if (!secondaryWeapons.hasActiveWeapon()) {
        const choices = secondaryWeapons.getChoices();
        if (choices.length > 0) {
          secondaryWeaponDialog.show(choices, (choice) => {
            if (choice && secondaryWeapons.acquire(choice.id)) {
              syncEvolutions();
              if (audio) audio.play('acquire');
            }
            processBossRewards();
          });
          return;
        }
      }
    }

    if (progression.pendingLevels > 0) {
      showLevelUp();
      return;
    }

    if (bossRewardPending) {
      bossRewardPending = false;
      progression.pendingLevels++;
      showLevelUp();
    }
  };

  const isPaused = () => levelUpDialog.isOpen
    || secondaryWeaponDialog.isOpen
    || secondaryEvolutionDialog.isOpen
    || forgeDialog.isOpen
    || runStatsDialog.isOpen
    || pauseDialog.isOpen
    || Boolean(shopDialog && shopDialog.isOpen)
    || Boolean(optionsDialog && optionsDialog.isOpen)
    || Boolean(weaponSelectDialog && weaponSelectDialog.isOpen);

  const hasOpenDialog = () => Boolean(document.querySelector('dialog[open]'));
  const canOpenForgeFromKeyboard = () => {
    if (player.dead || forgeDialog.isOpen) return false;
    const openDialog = document.querySelector('dialog[open]');
    // Keep the Forge accessible while choosing a fusion component.
    return !openDialog || openDialog === levelUpDialog.dialog;
  };

  const handleUiKeyDown = (event) => {
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;

    if (event.code === 'Escape') {
      if (runStatsDialog.isOpen) {
        event.preventDefault();
        runStatsDialog.close();
        return;
      }
      if (pauseDialog.isOpen) {
        event.preventDefault();
        pauseDialog.close();
        return;
      }
      // Other native dialogs handle their own ESC behavior; level-up stays open.
      if (hasOpenDialog() || player.dead) return;
      event.preventDefault();
      pauseDialog.show();
      return;
    }

    if (event.code === 'KeyF' && canOpenForgeFromKeyboard()) {
      event.preventDefault();
      forgeDialog.show();
    }
  };
  window.addEventListener('keydown', handleUiKeyDown);

  const engine = new Engine({
    canvas,
    update(deltaTime) {
      forgeDialog.refreshAvailability();
      showPendingEvolution();
      if (player.dead) {
        finalizeRun();
        return;
      }
      if (isPaused()) return;
      updatePlayer(player, input.getMovement(), deltaTime, playerBounds);
      waves.update(deltaTime);
      enemies.update(deltaTime, player, enemyBounds);
      if (player.hp < previousHp && audio) audio.play('hurt');
      previousHp = player.hp;
      if (player.dead) {
        finalizeRun();
        return;
      }
      const healed = updatePassiveHealing(player, runStats, deltaTime, progressionData.healing);
      if (healed > 0) combatContext.onHeal(player, healed);

      weapon.update(deltaTime, player, enemies, projectiles, { effects, combatContext });
      projectiles.update(deltaTime);
      spatialHash.clear();
      const activeEnemies = enemies.getActiveEnemies();
      for (let index = 0; index < activeEnemies.length; index++) {
        spatialHash.insert(activeEnemies[index]);
      }
      resolveProjectileCollisions(projectiles, enemies, spatialHash, combatContext);
      updateProjectileAuras(projectiles, enemies, spatialHash, deltaTime, combatContext);
      updateProjectileAuraBurn(projectiles, enemies, deltaTime, combatContext);
      updateDamageOverTime(enemies, deltaTime, combatContext);
      secondaryWeapons.update(deltaTime, player, enemies, Math.random, combatContext, effects);
      effects.update(deltaTime);

      const collectedXp = pickups.update(deltaTime, player);
      if (collectedXp > 0) {
        if (audio) audio.play('pickup');
        const xpMultiplier = metaShop ? metaShop.getXpMultiplier() : 1;
        progression.addXp(collectedXp * xpMultiplier);
      }

      chests.update(deltaTime, player, {
        onHeal: (p, amount) => {
          p.hp = Math.min(p.maxHp, p.hp + amount);
          if (audio) audio.play('heal');
          combatContext.onHeal(p, amount);
        },
        onXp: (content) => {
          // Dynamic XP: a percentage of the XP needed for the next level,
          // with a flat minimum so early chests stay relevant. Falls back to
          // a flat value for contents configured with "value" instead.
          const amount = content.percentOfXpToNext !== undefined
            ? Math.max(content.minValue || 0, Math.round(progression.xpToNext * content.percentOfXpToNext))
            : content.value || 0;
          if (audio) audio.play('pickup');
          const xpMultiplier = metaShop ? metaShop.getXpMultiplier() : 1;
          progression.addXp(amount * xpMultiplier);
        },
      });
      processBossRewards();
    },
    render(context) {
      context.setTransform(renderScale, 0, 0, renderScale, 0, 0);
      arenaRenderer.draw(context);
      enemies.draw(context);
      projectiles.draw(context, weapon.definition);
      secondaryWeapons.draw(context, player, enemies);
      pickups.draw(context);
      chests.draw(context);
      drawPlayer(context, player, config.player, weapon.definition.look);
      effects.draw(context);
      drawHud(context, player, enemies, weapon, progression, waves, config,
        runResult ? runResult.score : getScore(), saves.data.coins, secondaryWeapons);
      if (player.dead) drawGameOver(context, config, runResult);
    },
  });

  return {
    engine,
    input,
    player,
    enemies,
    chests,
    projectiles,
    secondaryWeapons,
    evolutionSystem,
    effects,
    pickups,
    progression,
    runStats,
    weapon,
    waves,
    upgradeSystem,
    fusion,
    levelUpDialog,
    secondaryWeaponDialog,
    secondaryEvolutionDialog,
    forgeDialog,
    runStatsDialog,
    pauseDialog,
    endRun,
    gameOverDialog,
    shopDialog,
    optionsDialog,
    saveStore: saves,
    shop: metaShop,
    audio,
    showLevelUp,
    finalizeRun,
    getRunResult: () => runResult,
    /** Stop this run and remove listeners before creating a replacement. */
    destroy() {
      engine.stop();
      input.destroy();
      window.removeEventListener('keydown', handleUiKeyDown);
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      if (audio) audio.stopMusic();
      levelUpDialog.destroy();
      secondaryWeaponDialog.destroy();
      secondaryEvolutionDialog.destroy();
      forgeDialog.destroy();
      runStatsDialog.destroy();
      pauseDialog.destroy();
    },
  };
}
