const DEFAULT_CONFIG = {
  chainDuration: 0.18,
  criticalDuration: 0.28,
  maxEffects: 96,
  segments: 5,
  jitter: 8,
  color: '#7fc8f8',
  criticalColor: '#ffd166',
  coreColor: '#e8f7ff',
  criticalCoreColor: '#ffffff',
  criticalRadius: 18,
  criticalFont: 'bold 14px system-ui, sans-serif',
  criticalLabel: 'CRIT',
  healingDuration: 0.7,
  healingColor: '#ff5c7a',
  healingSize: 10,
  healingOffset: 24,
  healingRise: 20,
  dodgeDuration: 0.6,
  dodgeColor: '#7fe8ff',
  dodgeFont: 'bold 14px system-ui, sans-serif',
  dodgeLabel: 'DODGE',
  dodgeOffset: 30,
  dodgeRise: 24,
};

/**
 * Fixed-size pool for chain-lightning arcs, critical markers, and healing hearts.
 * Effect points are preallocated and reused so spawning and rendering do not
 * allocate new effect objects.
 */
export class EffectPool {
  /** @param {object} [config] visual timing and style configuration */
  constructor(config = {}, random = Math.random) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.random = random;
    this.cursor = 0;
    const segments = Math.max(1, Math.floor(this.config.segments));
    const count = Math.max(1, Math.floor(this.config.maxEffects));
    this.items = new Array(count);
    for (let index = 0; index < count; index++) {
      this.items[index] = {
        active: false,
        type: 'chain',
        critical: false,
        x: 0,
        y: 0,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        life: 0,
        duration: 1,
        pointsX: new Array(segments + 1),
        pointsY: new Array(segments + 1),
      };
    }
  }

  /** @returns {object} a reusable inactive effect, or the oldest slot when full */
  acquire() {
    for (let offset = 0; offset < this.items.length; offset++) {
      const index = (this.cursor + offset) % this.items.length;
      if (!this.items[index].active) {
        this.cursor = (index + 1) % this.items.length;
        return this.items[index];
      }
    }
    const effect = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    return effect;
  }

  /**
   * Spawn a jagged arc between two enemies. Critical arcs use the critical
   * palette and also spawn a CRIT marker at the target.
   * @param {{x: number, y: number}} source arc origin
   * @param {{x: number, y: number}} target arc destination
   * @param {boolean} [critical] whether this chain hit was critical
   */
  spawnChain(source, target, critical = false) {
    const effect = this.acquire();
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const length = Math.hypot(dx, dy) || 1;
    const normalX = -dy / length;
    const normalY = dx / length;
    const segments = effect.pointsX.length - 1;
    effect.active = true;
    effect.type = 'chain';
    effect.critical = critical;
    effect.x1 = source.x;
    effect.y1 = source.y;
    effect.x2 = target.x;
    effect.y2 = target.y;
    effect.duration = critical ? this.config.criticalDuration : this.config.chainDuration;
    effect.life = effect.duration;
    for (let index = 0; index <= segments; index++) {
      const progress = index / segments;
      const offset = index === 0 || index === segments
        ? 0
        : (this.random() * 2 - 1) * this.config.jitter;
      effect.pointsX[index] = source.x + dx * progress + normalX * offset;
      effect.pointsY[index] = source.y + dy * progress + normalY * offset;
    }
    if (critical) this.spawnCritical(target);
  }

  /** @param {{x: number, y: number}} enemy critical-hit location */
  spawnCritical(enemy) {
    const effect = this.acquire();
    effect.active = true;
    effect.type = 'critical';
    effect.critical = true;
    effect.x = enemy.x;
    effect.y = enemy.y;
    effect.duration = this.config.criticalDuration;
    effect.life = effect.duration;
  }

  /** @param {{x: number, y: number}} player healing location */
  spawnHealing(player) {
    const effect = this.acquire();
    effect.active = true;
    effect.type = 'healing';
    effect.critical = false;
    effect.x = player.x;
    effect.y = player.y - this.config.healingOffset;
    effect.duration = this.config.healingDuration;
    effect.life = effect.duration;
  }

  /** @param {{x: number, y: number}} player location */
  spawnDodge(player) {
    const effect = this.acquire();
    effect.active = true;
    effect.type = 'dodge';
    effect.critical = false;
    effect.x = player.x;
    effect.y = player.y - this.config.dodgeOffset;
    effect.duration = this.config.dodgeDuration;
    effect.life = effect.duration;
  }

  /** @param {number} deltaTime elapsed seconds */
  update(deltaTime) {
    for (let index = 0; index < this.items.length; index++) {
      const effect = this.items[index];
      if (!effect.active) continue;
      effect.life -= deltaTime;
      if (effect.life <= 0) effect.active = false;
    }
  }

  /** Draw active effects above the arena entities and below the HUD. */
  draw(context) {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (let index = 0; index < this.items.length; index++) {
      const effect = this.items[index];
      if (!effect.active) continue;
      const alpha = Math.max(0, effect.life / effect.duration);
      context.globalAlpha = alpha;
      if (effect.type === 'chain') this.drawChain(context, effect);
      else if (effect.type === 'critical') this.drawCritical(context, effect);
      else if (effect.type === 'dodge') this.drawDodge(context, effect);
      else this.drawHealing(context, effect);
    }
    context.restore();
  }

  /** @param {CanvasRenderingContext2D} context @param {object} effect */
  drawChain(context, effect) {
    context.strokeStyle = effect.critical ? this.config.criticalColor : this.config.color;
    context.lineWidth = effect.critical ? 5 : 3;
    context.beginPath();
    context.moveTo(effect.pointsX[0], effect.pointsY[0]);
    for (let point = 1; point < effect.pointsX.length; point++) {
      context.lineTo(effect.pointsX[point], effect.pointsY[point]);
    }
    context.stroke();
    context.strokeStyle = effect.critical ? this.config.criticalCoreColor : this.config.coreColor;
    context.lineWidth = effect.critical ? 2 : 1;
    context.stroke();
  }

  /** @param {CanvasRenderingContext2D} context @param {object} effect */
  drawCritical(context, effect) {
    const progress = 1 - effect.life / effect.duration;
    const radius = this.config.criticalRadius * (0.6 + progress * 0.8);
    context.strokeStyle = this.config.criticalColor;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = this.config.criticalColor;
    context.font = this.config.criticalFont;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(this.config.criticalLabel, effect.x, effect.y - radius - 8);
  }

  /** @param {CanvasRenderingContext2D} context @param {object} effect */
  drawDodge(context, effect) {
    const progress = 1 - effect.life / effect.duration;
    const x = effect.x;
    const y = effect.y - progress * this.config.dodgeRise;
    context.fillStyle = this.config.dodgeColor;
    context.font = this.config.dodgeFont;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(this.config.dodgeLabel, x, y);
  }

  /** @param {CanvasRenderingContext2D} context @param {object} effect */
  drawHealing(context, effect) {
    const progress = 1 - effect.life / effect.duration;
    const size = this.config.healingSize * (1 + progress * 0.15);
    const x = effect.x;
    const y = effect.y - progress * this.config.healingRise;
    context.fillStyle = this.config.healingColor;
    context.beginPath();
    context.moveTo(x, y + size * 0.75);
    context.bezierCurveTo(
      x - size * 1.25, y - size * 0.1,
      x - size * 0.65, y - size,
      x, y - size * 0.35,
    );
    context.bezierCurveTo(
      x + size * 0.65, y - size,
      x + size * 1.25, y - size * 0.1,
      x, y + size * 0.75,
    );
    context.fill();
  }
}
