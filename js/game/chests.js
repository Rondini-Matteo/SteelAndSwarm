/** Fixed-size chest pool. Chests spawn on the ground and grant heal or XP on collection. */
export class ChestPool {
  /**
   * @param {object} config chest config from enemies.json "chests"
   * @param {() => number} [random]
   */
  constructor(config, random = Math.random) {
    this.config = config;
    this.random = random;
    this.cursor = 0;
    this.items = new Array(config.maxActive);
    for (let index = 0; index < this.items.length; index++) {
      this.items[index] = {
        active: false,
        x: 0,
        y: 0,
        radius: config.radius,
        content: null,
      };
    }
  }

  /**
   * Spawn a chest at a random position within bounds, with a random content roll.
   * @param {{minX: number, maxX: number, minY: number, maxY: number}} bounds
   * @returns {boolean} whether a chest was spawned
   */
  spawn(bounds) {
    for (let offset = 0; offset < this.items.length; offset++) {
      const index = (this.cursor + offset) % this.items.length;
      const chest = this.items[index];
      if (chest.active) continue;

      // Roll content by weight
      const contents = this.config.contents;
      let totalWeight = 0;
      for (const content of contents) totalWeight += content.weight;
      let roll = this.random() * totalWeight;
      let selected = contents[contents.length - 1];
      for (const content of contents) {
        roll -= content.weight;
        if (roll <= 0) {
          selected = content;
          break;
        }
      }

      chest.active = true;
      chest.x = bounds.minX + this.random() * (bounds.maxX - bounds.minX);
      chest.y = bounds.minY + this.random() * (bounds.maxY - bounds.minY);
      chest.content = selected;
      this.cursor = (index + 1) % this.items.length;
      return true;
    }
    return false;
  }

  /**
   * @param {number} deltaTime
   * @param {object} player
   * @param {object} callbacks
   * @param {(player: object, amount: number) => void} callbacks.onHeal
   * @param {(content: object) => void} callbacks.onXp content is passed so the
   *   caller can resolve dynamic values (e.g. a percentage of XP to next level)
   */
  update(deltaTime, player, callbacks) {
    for (let index = 0; index < this.items.length; index++) {
      const chest = this.items[index];
      if (!chest.active) continue;
      const dx = player.x - chest.x;
      const dy = player.y - chest.y;
      const collectRadius = player.radius + chest.radius;
      if (dx * dx + dy * dy <= collectRadius * collectRadius) {
        chest.active = false;
        if (chest.content.type === 'heal') {
          const amount = Math.min(chest.content.value, player.maxHp - player.hp);
          if (amount > 0 && callbacks.onHeal) callbacks.onHeal(player, amount);
        } else if (chest.content.type === 'xp') {
          if (callbacks.onXp) callbacks.onXp(chest.content);
        }
      }
    }
  }

  /** @param {CanvasRenderingContext2D} context */
  draw(context) {
    for (let index = 0; index < this.items.length; index++) {
      const chest = this.items[index];
      if (!chest.active) continue;
      const radius = chest.radius;
      context.save();
      context.translate(chest.x, chest.y);

      // Shadow
      context.fillStyle = 'rgb(0 0 0 / 30%)';
      context.beginPath();
      context.ellipse(0, radius * 0.75, radius * 0.85, radius * 0.4, 0, 0, Math.PI * 2);
      context.fill();

      // Chest body with hard-edged cel shadow and dark outline
      context.fillStyle = this.config.color;
      context.fillRect(-radius * 0.8, -radius * 0.6, radius * 1.6, radius * 1.2);
      context.fillStyle = this.config.shadowColor || this.config.color;
      context.fillRect(-radius * 0.8, radius * 0.25, radius * 1.6, radius * 0.35);
      context.strokeStyle = this.config.outlineColor || '#20242a';
      context.lineWidth = 2;
      context.strokeRect(-radius * 0.8, -radius * 0.6, radius * 1.6, radius * 1.2);

      // Chest lid line
      context.strokeStyle = this.config.accentColor;
      context.beginPath();
      context.moveTo(-radius * 0.8, -radius * 0.2);
      context.lineTo(radius * 0.8, -radius * 0.2);
      context.stroke();

      // Lock
      context.fillStyle = this.config.accentColor;
      context.beginPath();
      context.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
      context.fill();

      context.restore();
    }
  }
}
