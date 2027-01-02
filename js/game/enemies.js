import { damagePlayer } from './player.js';

/** Fallback skin palette used when a skin has no entry in enemies.json "skins". */
const EMPTY_SKIN = Object.freeze({});

/** Fixed-size pool for enemy projectiles fired by ranged enemies. */
class EnemyProjectilePool {
  /**
   * @param {{minX: number, maxX: number, minY: number, maxY: number}} bounds
   * @param {number} [maxProjectiles]
   */
  constructor(bounds, maxProjectiles = 60) {
    this.bounds = bounds;
    this.cursor = 0;
    this.items = new Array(maxProjectiles);
    for (let index = 0; index < this.items.length; index++) {
      this.items[index] = {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 0,
        damage: 0,
        lifetime: 0,
        color: '',
        outlineColor: '',
        highlightColor: '',
        ownerId: null,
      };
    }
  }

  /**
   * Fire a projectile toward a target using an inactive pooled slot.
   * @param {number} x
   * @param {number} y
   * @param {number} targetX
   * @param {number} targetY
   * @param {object} config projectile config from the enemy type
   * @param {number|string} [ownerId] id of the enemy that fired it, so its
   *   projectiles can be cleared when the owner dies
   * @returns {boolean} whether a projectile was fired
   */
  fire(x, y, targetX, targetY, config, ownerId = null) {
    const dx = targetX - x;
    const dy = targetY - y;
    const distance = Math.hypot(dx, dy);
    if (distance === 0) return false;

    for (let offset = 0; offset < this.items.length; offset++) {
      const index = (this.cursor + offset) % this.items.length;
      const projectile = this.items[index];
      if (projectile.active) continue;

      projectile.active = true;
      projectile.x = x;
      projectile.y = y;
      projectile.vx = (dx / distance) * config.speed;
      projectile.vy = (dy / distance) * config.speed;
      projectile.radius = config.radius;
      projectile.damage = config.damage;
      projectile.lifetime = config.lifetime;
      projectile.color = config.color;
      projectile.outlineColor = config.outlineColor || '';
      projectile.highlightColor = config.highlightColor || '';
      projectile.ownerId = ownerId;
      this.cursor = (index + 1) % this.items.length;
      return true;
    }
    return false;
  }

  /**
   * Deactivate projectiles fired by the given enemy. Each projectile vanishes
   * independently with the given chance; survivors keep flying even though
   * their owner is dead.
   * @param {number|string} ownerId
   * @param {number} [chance] probability (0-1) that each projectile vanishes
   * @param {() => number} [random]
   */
  clearOwner(ownerId, chance = 1, random = Math.random) {
    for (let index = 0; index < this.items.length; index++) {
      const projectile = this.items[index];
      if (!projectile.active || projectile.ownerId !== ownerId) continue;
      projectile.ownerId = null;
      if (random() < chance) projectile.active = false;
    }
  }

  /**
   * Deactivate enemy projectiles within a radius, each independently with
   * the given probability (area attacks that disperse incoming shots).
   * @param {number} x center x
   * @param {number} y center y
   * @param {number} radius clear radius in pixels
   * @param {number} [chance] probability (0-1) that each projectile vanishes
   * @param {() => number} [random]
   */
  clearInRadius(x, y, radius, chance = 1, random = Math.random) {
    const radiusSq = radius * radius;
    for (let index = 0; index < this.items.length; index++) {
      const projectile = this.items[index];
      if (!projectile.active) continue;
      const dx = projectile.x - x;
      const dy = projectile.y - y;
      if (dx * dx + dy * dy > radiusSq) continue;
      if (random() < chance) {
        projectile.active = false;
        projectile.ownerId = null;
      }
    }
  }

  /**
   * @param {number} deltaTime
   * @param {object} player
   * @param {() => number} random
   */
  update(deltaTime, player, random) {
    for (let index = 0; index < this.items.length; index++) {
      const projectile = this.items[index];
      if (!projectile.active) continue;
      projectile.x += projectile.vx * deltaTime;
      projectile.y += projectile.vy * deltaTime;
      projectile.lifetime -= deltaTime;
      if (
        projectile.lifetime <= 0
        || projectile.x < this.bounds.minX
        || projectile.x > this.bounds.maxX
        || projectile.y < this.bounds.minY
        || projectile.y > this.bounds.maxY
      ) {
        projectile.active = false;
        continue;
      }
      const dx = player.x - projectile.x;
      const dy = player.y - projectile.y;
      const radius = player.radius + projectile.radius;
      if (dx * dx + dy * dy <= radius * radius) {
        damagePlayer(player, projectile.damage, random);
        projectile.active = false;
      }
    }
  }

  /**
   * Draw enemy projectiles as cel-shaded globs: body, hard highlight, and
   * dark outline, matching the slime skin art style.
   * @param {CanvasRenderingContext2D} context
   */
  draw(context) {
    for (let index = 0; index < this.items.length; index++) {
      const projectile = this.items[index];
      if (!projectile.active) continue;
      const r = projectile.radius;

      // Body
      context.fillStyle = projectile.color;
      context.beginPath();
      context.arc(projectile.x, projectile.y, r, 0, Math.PI * 2);
      context.fill();

      // Hard highlight
      if (projectile.highlightColor) {
        context.fillStyle = projectile.highlightColor;
        context.beginPath();
        context.arc(projectile.x - r * 0.3, projectile.y - r * 0.3, r * 0.35, 0, Math.PI * 2);
        context.fill();
      }

      // Dark cel outline
      if (projectile.outlineColor) {
        context.strokeStyle = projectile.outlineColor;
        context.lineWidth = 1.5;
        context.beginPath();
        context.arc(projectile.x, projectile.y, r, 0, Math.PI * 2);
        context.stroke();
      }
    }
  }
}

/** Fixed-size enemy pool with multi-type AI, boss support, spawning, and contact damage. */
export class EnemyPool {
  /**
   * @param {object} config
   * @param {{minX: number, maxX: number, minY: number, maxY: number}} bounds
   * @param {() => number} [random]
   */
  constructor(config, bounds, random = Math.random) {
    this.config = config;
    this.bounds = bounds;
    this.random = random;
    this.types = config.types;
    this.maxRadius = Math.max(...Object.values(config.types).map((type) => type.radius));
    this.cursor = 0;
    this.activeCount = 0;
    this.activeLimit = config.spawning.maxActive;
    this.kills = 0;
    this.nextId = 0;
    this.onKill = null;
    this.items = new Array(config.spawning.maxActive);
    this.boss = null;
    this.projectiles = new EnemyProjectilePool(bounds);
    for (let index = 0; index < this.items.length; index++) {
      this.items[index] = {
        id: 0,
        active: false,
        isBoss: false,
        typeId: '',
        x: 0,
        y: 0,
        radius: 0,
        speed: 0,
        hp: 0,
        maxHp: 0,
        contactDamage: 0,
        xpValue: 0,
        color: '',
        accentColor: '',
        outlineColor: '',
        shadowColor: '',
        skin: '',
        ai: 'chase',
        preferredDistance: 0,
        attackRange: 0,
        projectileConfig: null,
        shootTimer: 0,
        // Status effects (reset on spawn so pooled enemies don't carry state)
        burnStacks: 0,
        burnTimer: 0,
        burnTickTimer: 0,
        projBurnStacks: 0,
        projBurnTimer: 0,
        projBurnTickTimer: 0,
        projBurnDamage: 0,
        stunTimer: 0,
        // Damage-over-time status (ignite/bleed), shared by all evolution
        // sources; ticked centrally by combat.updateDamageOverTime.
        dotKind: '',
        dotStacks: 0,
        dotTimer: 0,
        dotTickTimer: 0,
        dotTickRate: 0,
        dotTickDamage: 0,
        dotSource: '',
        dotColor: '',
        // Visual-only movement animation state (reset on spawn).
        animation: null,
        animPhase: 0,
        animFrequency: 0,
      };
    }
    for (let index = 0; index < config.spawning.initialCount; index++) {
      this.spawn(1, 1, 1);
    }
  }

  /**
   * Pick an enemy type based on the current wave and configured weights.
   * @param {number} wave
   * @returns {string} type id
   */
  pickType(wave) {
    const weights = this.config.spawning.typeWeights;
    const available = [];
    let totalWeight = 0;
    for (const [typeId, cfg] of Object.entries(weights)) {
      if (wave >= (cfg.minWave || 1)) {
        available.push({ typeId, weight: cfg.weight });
        totalWeight += cfg.weight;
      }
    }
    if (available.length === 0) return 'rusher';
    let roll = this.random() * totalWeight;
    for (const { typeId, weight } of available) {
      roll -= weight;
      if (roll <= 0) return typeId;
    }
    return available[available.length - 1].typeId;
  }

  /**
   * @param {number} [hpMultiplier]
   * @param {number} [speedMultiplier]
   * @param {number} [wave]
   * @returns {boolean} whether an enemy was spawned
   */
  spawn(hpMultiplier = 1, speedMultiplier = 1, wave = 1) {
    if (this.activeCount >= this.activeLimit) return false;
    let enemy = null;
    for (let offset = 0; offset < this.items.length; offset++) {
      const index = (this.cursor + offset) % this.items.length;
      if (this.items[index].active) continue;
      enemy = this.items[index];
      this.cursor = (index + 1) % this.items.length;
      break;
    }
    if (!enemy) return false;

    const typeId = this.pickType(wave);
    const type = this.types[typeId];

    const side = Math.min(3, Math.floor(this.random() * 4));
    const bounds = this.bounds;
    if (side === 0) {
      enemy.x = bounds.minX + this.random() * (bounds.maxX - bounds.minX);
      enemy.y = bounds.minY;
    } else if (side === 1) {
      enemy.x = bounds.maxX;
      enemy.y = bounds.minY + this.random() * (bounds.maxY - bounds.minY);
    } else if (side === 2) {
      enemy.x = bounds.minX + this.random() * (bounds.maxX - bounds.minX);
      enemy.y = bounds.maxY;
    } else {
      enemy.x = bounds.minX;
      enemy.y = bounds.minY + this.random() * (bounds.maxY - bounds.minY);
    }

    enemy.id = this.nextId++;
    enemy.active = true;
    enemy.isBoss = false;
    enemy.typeId = typeId;
    enemy.ai = type.ai || 'chase';
    enemy.radius = type.radius;
    enemy.speed = type.speed * speedMultiplier;
    enemy.hp = type.maxHp * hpMultiplier;
    enemy.maxHp = enemy.hp;
    enemy.contactDamage = type.contactDamage;
    enemy.xpValue = type.xpValue;
    enemy.color = type.color;
    enemy.accentColor = type.accentColor;
    enemy.outlineColor = type.outlineColor || '';
    enemy.shadowColor = type.shadowColor || '';
    enemy.skin = type.skin || 'default';
    enemy.preferredDistance = type.preferredDistance || 0;
    enemy.attackRange = type.attackRange || 0;
    enemy.projectileConfig = type.projectile || null;
    enemy.shootTimer = type.projectile ? this.random() * type.projectile.cooldown : 0;
    // Reset status effects so pooled enemies don't carry over burn state.
    enemy.burnStacks = 0;
    enemy.burnTimer = 0;
    enemy.burnTickTimer = 0;
    enemy.projBurnStacks = 0;
    enemy.projBurnTimer = 0;
    enemy.projBurnTickTimer = 0;
    enemy.projBurnDamage = 0;
    enemy.stunTimer = 0;
    // Reset damage-over-time status so pooled enemies don't carry it over.
    enemy.dotKind = '';
    enemy.dotStacks = 0;
    enemy.dotTimer = 0;
    enemy.dotTickTimer = 0;
    enemy.dotTickRate = 0;
    enemy.dotTickDamage = 0;
    enemy.dotSource = '';
    enemy.dotColor = '';
    // Movement animation setup: per-type config from enemies.json, with a
    // randomized starting phase so a crowd does not hop in lockstep.
    enemy.animation = type.animation || null;
    enemy.animPhase = this.random() * Math.PI * 2;
    enemy.animFrequency = type.animation
      ? (type.animation.hopFrequency || 0)
      : 0;
    this.activeCount++;
    return true;
  }

  /**
   * Spawn a boss enemy (stored separately from the normal pool).
   * @param {object} bossData
   */
  spawnBoss(bossData) {
    this.boss = {
      id: 'boss_' + this.nextId++,
      active: true,
      isBoss: true,
      typeId: 'boss',
      x: bossData.x,
      y: bossData.y,
      radius: bossData.radius,
      speed: bossData.speed,
      hp: bossData.hp,
      maxHp: bossData.maxHp,
      contactDamage: bossData.contactDamage,
      xpValue: bossData.xpValue,
      color: bossData.color,
      accentColor: bossData.accentColor,
      outlineColor: bossData.outlineColor,
      shadowColor: bossData.shadowColor,
      skin: bossData.skin || 'default',
      wave: bossData.wave,
      ai: 'chase',
      preferredDistance: 0,
      projectileConfig: null,
      shootTimer: 0,
      // Boss hops with a slow, heavy rhythm configured in waves.json.
      animation: bossData.animation || null,
      animPhase: this.random() * Math.PI * 2,
      animFrequency: bossData.animation ? (bossData.animation.hopFrequency || 0) : 0,
      stunTimer: 0,
    };
    this.maxRadius = Math.max(this.maxRadius, bossData.radius);
  }

  /**
   * @param {number} deltaTime
   * @param {object} player
   * @param {{minX: number, maxX: number, minY: number, maxY: number}} bounds
   */
  update(deltaTime, player, bounds) {
    for (let index = 0; index < this.items.length; index++) {
      const enemy = this.items[index];
      if (!enemy.active) continue;
      if (enemy.stunTimer > 0) enemy.stunTimer = Math.max(0, enemy.stunTimer - deltaTime);
      this.updateEnemyMovement(enemy, deltaTime, player, bounds);
      if (enemy.ai === 'ranged' && enemy.projectileConfig && enemy.stunTimer <= 0) {
        this.updateRangedEnemy(enemy, deltaTime, player);
      }
    }

    if (this.boss && this.boss.active) {
      if (this.boss.stunTimer > 0) this.boss.stunTimer = Math.max(0, this.boss.stunTimer - deltaTime);
      this.updateEnemyMovement(this.boss, deltaTime, player, bounds);
    }

    this.projectiles.update(deltaTime, player, this.random);
  }

  /**
   * @param {object} enemy
   * @param {number} deltaTime
   * @param {object} player
   * @param {{minX: number, maxX: number, minY: number, maxY: number}} bounds
   */
  updateEnemyMovement(enemy, deltaTime, player, bounds) {
    // Advance the visual animation phase (slimes keep hopping even when
    // briefly stationary; purely visual, no effect on physics).
    if (enemy.animFrequency > 0) {
      enemy.animPhase += deltaTime * enemy.animFrequency;
      if (enemy.animPhase >= Math.PI * 2) enemy.animPhase -= Math.PI * 2;
    }

    // Stunned enemies shuffle toward the player at a reduced speed (they
    // are never fully frozen) but cannot attack or shoot; contact damage
    // still applies.
    if (enemy.stunTimer > 0) {
      const shuffleFactor = this.config.stunMoveFactor ?? 0.25;
      const shuffleDx = player.x - enemy.x;
      const shuffleDy = player.y - enemy.y;
      const shuffleDistance = Math.hypot(shuffleDx, shuffleDy);
      if (shuffleDistance > 0.001) {
        const step = Math.min(enemy.speed * shuffleFactor * deltaTime, shuffleDistance);
        enemy.x += (shuffleDx / shuffleDistance) * step;
        enemy.y += (shuffleDy / shuffleDistance) * step;
        enemy.x = Math.max(bounds.minX, Math.min(bounds.maxX, enemy.x));
        enemy.y = Math.max(bounds.minY, Math.min(bounds.maxY, enemy.y));
      }
      const contactDx = player.x - enemy.x;
      const contactDy = player.y - enemy.y;
      const contactRadius = enemy.radius + player.radius;
      if (contactDx * contactDx + contactDy * contactDy <= contactRadius * contactRadius) {
        damagePlayer(player, enemy.contactDamage, this.random);
      }
      return;
    }

    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const distance = Math.hypot(dx, dy);

    if (enemy.ai === 'ranged' && enemy.preferredDistance > 0 && distance > 0) {
      // Ranged AI: keep preferred distance — back off if too close, approach if too far.
      if (distance < enemy.preferredDistance * 0.8) {
        const step = Math.min(enemy.speed * deltaTime, distance);
        enemy.x -= (dx / distance) * step;
        enemy.y -= (dy / distance) * step;
      } else if (distance > enemy.preferredDistance * 1.2) {
        const step = Math.min(enemy.speed * deltaTime, distance);
        enemy.x += (dx / distance) * step;
        enemy.y += (dy / distance) * step;
      }
    } else if (distance > 0) {
      // Chase AI (rusher, tank, boss): move straight toward the player.
      const step = Math.min(enemy.speed * deltaTime, distance);
      enemy.x += (dx / distance) * step;
      enemy.y += (dy / distance) * step;
    }

    enemy.x = Math.max(bounds.minX, Math.min(bounds.maxX, enemy.x));
    enemy.y = Math.max(bounds.minY, Math.min(bounds.maxY, enemy.y));

    const contactDx = player.x - enemy.x;
    const contactDy = player.y - enemy.y;
    const contactRadius = enemy.radius + player.radius;
    if (contactDx * contactDx + contactDy * contactDy <= contactRadius * contactRadius) {
      damagePlayer(player, enemy.contactDamage, this.random);
    }
  }

  /**
   * Ranged enemy shooting logic: fire at the player on cooldown when in range.
   * @param {object} enemy
   * @param {number} deltaTime
   * @param {object} player
   */
  updateRangedEnemy(enemy, deltaTime, player) {
    enemy.shootTimer -= deltaTime;
    if (enemy.shootTimer > 0) return;
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    // Only shoot when the player is within the configured attack range.
    if (distance > 0 && distance <= enemy.attackRange) {
      this.projectiles.fire(enemy.x, enemy.y, player.x, player.y, enemy.projectileConfig, enemy.id);
      enemy.shootTimer = enemy.projectileConfig.cooldown;
    } else {
      enemy.shootTimer = 0.5; // retry shortly
    }
  }

  /** @param {object} enemy @returns {boolean} whether the enemy was killed */
  kill(enemy) {
    if (!enemy.active) return false;
    enemy.active = false;
    // A ranged enemy's projectiles may vanish with it (configured per type),
    // rewarding aggressive plays without making ranged enemies harmless.
    const vanishChance = enemy.projectileConfig && enemy.projectileConfig.clearOnDeathChance !== undefined
      ? enemy.projectileConfig.clearOnDeathChance
      : 1;
    this.projectiles.clearOwner(enemy.id, vanishChance, this.random);
    if (enemy.isBoss) {
      this.boss = null;
    } else {
      this.activeCount--;
    }
    this.kills++;
    if (this.onKill) this.onKill(enemy);
    return true;
  }

  /** @param {CanvasRenderingContext2D} context */
  draw(context) {
    for (let index = 0; index < this.items.length; index++) {
      const enemy = this.items[index];
      if (!enemy.active) continue;
      this.drawEnemy(context, enemy);
    }

    if (this.boss && this.boss.active) {
      this.drawEnemy(context, this.boss);
    }

    this.projectiles.draw(context);
  }

  /**
   * @param {CanvasRenderingContext2D} context
   * @param {object} enemy
   */
  drawEnemy(context, enemy) {
    const radius = enemy.radius;
    context.save();
    context.translate(enemy.x, enemy.y);

    // Shadow (stays grounded on the arena floor)
    context.fillStyle = 'rgb(0 0 0 / 30%)';
    context.beginPath();
    context.ellipse(0, radius * 0.75, radius * 0.85, radius * 0.4, 0, 0, Math.PI * 2);
    context.fill();

    // Visual hop: lift the body (and the boss HP bar) off the ground while
    // the shadow stays grounded. Purely visual, hitboxes are unchanged.
    const anim = enemy.animation;
    const hopHeight = anim ? (anim.hopHeight || 0) : 0;
    const hopOffset = hopHeight > 0
      ? Math.abs(Math.sin(enemy.animPhase || 0)) * hopHeight
      : 0;

    context.save();
    context.translate(0, -hopOffset);

    // Skin dispatch: each world theme (slime now, zombie/skeleton/shadow in M9)
    // plugs in as a new branch without touching gameplay code.
    if (enemy.skin === 'slime') {
      this.drawSlime(context, enemy);
    } else {
      this.drawDefaultEnemy(context, enemy);
    }

    // The boss HP bar is skin-independent and follows the boss hop.
    if (enemy.isBoss) {
      this.drawBossHpBar(context, enemy);
    }
    context.restore();

    // Damage-over-time marker (ignite flame dot / bleed droplet) at the
    // enemy's top-right, clear of the boss HP bar and the hop animation.
    if (enemy.dotStacks > 0) {
      const markerX = radius * 0.8;
      const markerY = -radius * 0.8;
      context.fillStyle = enemy.dotColor || '#ff6b35';
      context.strokeStyle = enemy.outlineColor || '#20242a';
      context.lineWidth = 1.5;
      context.beginPath();
      if (enemy.dotKind === 'bleed') {
        context.moveTo(markerX, markerY - 5);
        context.quadraticCurveTo(markerX + 4, markerY + 1, markerX, markerY + 4);
        context.quadraticCurveTo(markerX - 4, markerY + 1, markerX, markerY - 5);
      } else {
        context.arc(markerX, markerY, 3.5, 0, Math.PI * 2);
      }
      context.fill();
      context.stroke();
    }
    context.restore();
  }

  /**
   * Draw a slime-skinned enemy (world 1 theme) as a cube: a square body with
   * a lit top face and a shaded bottom edge for 3D depth. Silhouettes vary by
   * type — small fast cube (rusher), big cube (tank), cube with a small bow
   * (ranged) — and bosses are giant cubes wearing a golden crown.
   * @param {CanvasRenderingContext2D} context
   * @param {object} enemy
   */
  drawSlime(context, enemy) {
    const skin = (this.config.skins && this.config.skins.slime) || EMPTY_SKIN;
    const radius = enemy.radius;
    const isBoss = enemy.isBoss;
    const wide = enemy.typeId === 'tank';
    const spitter = enemy.typeId === 'ranged';
    const side = isBoss ? radius * 1.9 : radius * (wide ? 2.1 : 1.7);
    const anim = enemy.animation || EMPTY_SKIN;
    const phase = enemy.animPhase || 0;

    context.save();

    // Squash and stretch at the bottom of each hop, pivoting around the
    // cube's bottom edge so the slime compresses toward the floor. The hop
    // lift itself is applied by drawEnemy so the boss HP bar follows along.
    const hopHeight = anim.hopHeight || 0;
    const hopOffset = hopHeight > 0 ? Math.abs(Math.sin(phase)) * hopHeight : 0;
    const groundFactor = hopHeight > 0 ? 1 - Math.min(1, hopOffset / hopHeight) : 0;
    const squash = (anim.squashAmount || 0) * groundFactor;
    if (squash > 0) {
      context.translate(0, side / 2);
      context.scale(1 + squash * 0.5, 1 - squash);
      context.translate(0, -side / 2);
    }

    this.drawSlimeCube(context, side, enemy, skin);

    if (isBoss) {
      this.drawSlimeEyes(context, side * 0.22, -side * 0.05, Math.max(3, radius * 0.16), skin);
      this.drawSlimeCrown(context, side, radius, enemy);
      context.restore();
      return;
    }

    // Hard-edged cel shadow texture squares on the big blob cube.
    if (wide) {
      context.fillStyle = enemy.shadowColor || enemy.accentColor;
      const chunk = side * 0.14;
      context.fillRect(-side * 0.3, -side * 0.02, chunk, chunk);
      context.fillRect(side * 0.12, side * 0.14, chunk * 0.8, chunk * 0.8);
    }

    this.drawSlimeEyes(context, side * 0.2, -side * 0.08, Math.max(2, radius * 0.2), skin);

    if (spitter) {
      // Small square mouth and a bow to mark the ranged slime as a ranger.
      context.fillStyle = skin.mouthColor || '#2a3a1a';
      const mouth = side * 0.16;
      context.fillRect(-mouth / 2, side * 0.18, mouth, mouth * 0.7);

      const bowX = side / 2 + radius * 0.3;
      context.strokeStyle = skin.bowColor || '#a87c4f';
      context.lineWidth = Math.max(2, radius * 0.12);
      context.beginPath();
      context.moveTo(bowX, -side * 0.35);
      context.quadraticCurveTo(bowX + radius * 0.35, 0, bowX, side * 0.35);
      context.stroke();
      context.strokeStyle = skin.bowStringColor || '#e8e4d8';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(bowX, -side * 0.35);
      context.lineTo(bowX - radius * 0.15, 0);
      context.lineTo(bowX, side * 0.35);
      context.stroke();
    }

    context.restore();
  }

  /**
   * Draw a cube slime body centered on the origin with cel shading: flat base
   * tone, lit inset top face with a hard edge, a hard-edged shadow band along
   * the bottom, and a dark outline on top.
   * @param {CanvasRenderingContext2D} context
   * @param {number} side side length of the cube
   * @param {object} enemy
   * @param {object} skin
   */
  drawSlimeCube(context, side, enemy, skin) {
    const half = side / 2;
    const inset = side * 0.16;

    // Flat base tone
    context.fillStyle = enemy.color;
    context.fillRect(-half, -half, side, side);

    // Lit top face with a hard edge
    context.fillStyle = skin.highlightColor || 'rgba(255, 255, 255, 0.35)';
    context.fillRect(-half + inset, -half + inset, side - inset * 2, side - inset * 2);

    // Hard-edged cel shadow along the bottom
    context.fillStyle = enemy.shadowColor || skin.pupilColor || '#20242a';
    context.fillRect(-half + inset, half - inset * 1.7, side - inset * 2, inset);

    // Dark cel outline on top of everything
    context.strokeStyle = enemy.outlineColor || skin.pupilColor || '#20242a';
    context.lineWidth = 2;
    context.strokeRect(-half, -half, side, side);
  }

  /**
   * Draw a pair of slime eyes with pupils centered at the given offset.
   * @param {CanvasRenderingContext2D} context
   * @param {number} offsetX horizontal distance of each eye from the center
   * @param {number} centerY vertical center of the eyes
   * @param {number} eyeRadius
   * @param {object} skin
   */
  drawSlimeEyes(context, offsetX, centerY, eyeRadius, skin) {
    context.fillStyle = skin.eyeColor || '#ffffff';
    context.beginPath();
    context.arc(-offsetX, centerY, eyeRadius, 0, Math.PI * 2);
    context.arc(offsetX, centerY, eyeRadius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = skin.pupilColor || '#20242a';
    context.beginPath();
    context.arc(-offsetX, centerY + eyeRadius * 0.25, eyeRadius * 0.5, 0, Math.PI * 2);
    context.arc(offsetX, centerY + eyeRadius * 0.25, eyeRadius * 0.5, 0, Math.PI * 2);
    context.fill();
  }

  /**
   * Draw a golden crown above a boss cube: band, three spikes, and jewels
   * in the boss body color.
   * @param {CanvasRenderingContext2D} context
   * @param {number} side side length of the boss cube
   * @param {number} radius boss radius
   * @param {object} enemy
   */
  drawSlimeCrown(context, side, radius, enemy) {
    const crownWidth = side * 0.7;
    const crownY = -side / 2 - radius * 0.22;
    context.fillStyle = enemy.accentColor;
    // Band
    context.fillRect(-crownWidth / 2, crownY, crownWidth, radius * 0.22);
    // Three spikes
    for (let i = -1; i <= 1; i++) {
      const spikeX = i * crownWidth * 0.3;
      context.beginPath();
      context.moveTo(spikeX - crownWidth * 0.09, crownY);
      context.lineTo(spikeX + crownWidth * 0.09, crownY);
      context.lineTo(spikeX, crownY - radius * 0.35);
      context.closePath();
      context.fill();
    }
    // Jewels in the boss body color
    context.fillStyle = enemy.color;
    for (let i = -1; i <= 1; i++) {
      context.beginPath();
      context.arc(i * crownWidth * 0.3, crownY + radius * 0.11, radius * 0.06, 0, Math.PI * 2);
      context.fill();
    }
  }

  /**
   * Boss HP bar, drawn above the boss for every skin.
   * @param {CanvasRenderingContext2D} context
   * @param {object} enemy
   */
  drawBossHpBar(context, enemy) {
    const radius = enemy.radius;
    const hpPercent = enemy.hp / enemy.maxHp;
    const barWidth = radius * 2.5;
    const barHeight = 6;
    const barX = -barWidth / 2;
    const barY = -radius - 15;
    context.fillStyle = 'rgb(0 0 0 / 50%)';
    context.fillRect(barX, barY, barWidth, barHeight);
    context.fillStyle = hpPercent > 0.5 ? '#00ff00' : hpPercent > 0.25 ? '#ffff00' : '#ff0000';
    context.fillRect(barX, barY, barWidth * hpPercent, barHeight);
  }

  /**
   * Default enemy drawing (shape varies by AI type) used when an enemy has
   * no dedicated skin renderer yet.
   * @param {CanvasRenderingContext2D} context
   * @param {object} enemy
   */
  drawDefaultEnemy(context, enemy) {
    const radius = enemy.radius;
    if (enemy.isBoss) {
      // Boss drawing - larger, darker with golden accents
      context.fillStyle = enemy.color;
      context.strokeStyle = enemy.accentColor;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(0, 0, radius, 0, Math.PI * 2);
      context.fill();
      context.stroke();

      // Boss crown/spikes
      context.fillStyle = enemy.accentColor;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const spikeX = Math.cos(angle) * radius * 1.2;
        const spikeY = Math.sin(angle) * radius * 1.2;
        context.beginPath();
        context.moveTo(Math.cos(angle) * radius * 0.8, Math.sin(angle) * radius * 0.8);
        context.lineTo(spikeX, spikeY);
        context.lineTo(Math.cos(angle + 0.2) * radius * 0.8, Math.sin(angle + 0.2) * radius * 0.8);
        context.closePath();
        context.fill();
      }

      // Boss eyes
      context.fillStyle = '#ff0000';
      context.beginPath();
      context.arc(-radius * 0.3, -radius * 0.2, 4, 0, Math.PI * 2);
      context.arc(radius * 0.3, -radius * 0.2, 4, 0, Math.PI * 2);
      context.fill();
    } else {
      // Normal enemy drawing — shape varies by AI type for visual distinction.
      context.fillStyle = enemy.color;
      context.strokeStyle = enemy.accentColor;
      context.lineWidth = 2;
      context.beginPath();
      if (enemy.ai === 'ranged') {
        // Ranged: diamond shape
        context.moveTo(0, -radius);
        context.lineTo(radius, 0);
        context.lineTo(0, radius);
        context.lineTo(-radius, 0);
        context.closePath();
      } else if (enemy.typeId === 'tank') {
        // Tank: square/armored shape
        context.rect(-radius * 0.85, -radius * 0.85, radius * 1.7, radius * 1.7);
      } else {
        // Rusher: circle
        context.arc(0, 0, radius, 0, Math.PI * 2);
      }
      context.fill();
      context.stroke();
      context.fillStyle = enemy.accentColor;
      context.beginPath();
      context.arc(-radius * 0.3, -radius * 0.2, 2, 0, Math.PI * 2);
      context.arc(radius * 0.3, -radius * 0.2, 2, 0, Math.PI * 2);
      context.fill();
    }
  }

  /**
   * Get all active enemies including boss for collision detection.
   * @returns {object[]}
   */
  getActiveEnemies() {
    const active = [];
    for (let index = 0; index < this.items.length; index++) {
      if (this.items[index].active) active.push(this.items[index]);
    }
    if (this.boss && this.boss.active) active.push(this.boss);
    return active;
  }
}
