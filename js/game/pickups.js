/** Fixed-size XP pickup pool with magnetism and collection. */
export class PickupPool {
  /** @param {object} config */
  constructor(config) {
    this.config = config;
    this.magnetRadius = config.magnetRadius;
    this.magnetSpeed = config.magnetSpeed;
    this.cursor = 0;
    this.items = new Array(config.maxPickups);
    for (let index = 0; index < this.items.length; index++) {
      this.items[index] = { active: false, x: 0, y: 0, radius: 0, value: 0 };
    }
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} value
   * @returns {boolean} whether the pickup was spawned
   */
  spawn(x, y, value) {
    for (let offset = 0; offset < this.items.length; offset++) {
      const index = (this.cursor + offset) % this.items.length;
      const pickup = this.items[index];
      if (pickup.active) continue;
      pickup.active = true;
      pickup.x = x;
      pickup.y = y;
      pickup.radius = this.config.radius;
      pickup.value = value;
      this.cursor = (index + 1) % this.items.length;
      return true;
    }
    return false;
  }

  /**
   * @param {number} deltaTime
   * @param {object} player
   * @returns {number} XP collected during this update
   */
  update(deltaTime, player) {
    let collected = 0;
    for (let index = 0; index < this.items.length; index++) {
      const pickup = this.items[index];
      if (!pickup.active) continue;
      let dx = player.x - pickup.x;
      let dy = player.y - pickup.y;
      let distanceSq = dx * dx + dy * dy;
      if (distanceSq > 0 && distanceSq <= this.magnetRadius * this.magnetRadius) {
        const distance = Math.sqrt(distanceSq);
        const step = Math.min(this.magnetSpeed * deltaTime, distance);
        pickup.x += (dx / distance) * step;
        pickup.y += (dy / distance) * step;
      }

      dx = player.x - pickup.x;
      dy = player.y - pickup.y;
      distanceSq = dx * dx + dy * dy;
      const collectRadius = player.radius + pickup.radius;
      if (distanceSq <= collectRadius * collectRadius) {
        collected += pickup.value;
        pickup.active = false;
      }
    }
    return collected;
  }

  /**
   * Draw XP pickups as faceted cel-shaded gems (diamonds): lit upper facet,
   * shadowed lower facet, and a dark outline. Paths are batched per facet so
   * the cost stays at three draw calls regardless of pickup count.
   * @param {CanvasRenderingContext2D} context
   */
  draw(context) {
    const config = this.config;
    const items = this.items;

    // Lit upper facets, with a minimal glow (batched in a single fill call)
    if (config.glowBlur > 0) {
      context.shadowColor = config.glowColor || config.color;
      context.shadowBlur = config.glowBlur;
    }
    context.fillStyle = config.color;
    context.beginPath();
    for (let index = 0; index < items.length; index++) {
      const pickup = items[index];
      if (!pickup.active) continue;
      const radius = pickup.radius;
      context.moveTo(pickup.x, pickup.y - radius);
      context.lineTo(pickup.x + radius, pickup.y);
      context.lineTo(pickup.x - radius, pickup.y);
      context.closePath();
    }
    context.fill();
    context.shadowBlur = 0;

    // Shadowed lower facets
    context.fillStyle = config.shadowColor || config.color;
    context.beginPath();
    for (let index = 0; index < items.length; index++) {
      const pickup = items[index];
      if (!pickup.active) continue;
      const radius = pickup.radius;
      context.moveTo(pickup.x - radius, pickup.y);
      context.lineTo(pickup.x + radius, pickup.y);
      context.lineTo(pickup.x, pickup.y + radius);
      context.closePath();
    }
    context.fill();

    // Dark outlines
    context.strokeStyle = config.outlineColor || '#20242a';
    context.lineWidth = 1.5;
    context.beginPath();
    for (let index = 0; index < items.length; index++) {
      const pickup = items[index];
      if (!pickup.active) continue;
      const radius = pickup.radius;
      context.moveTo(pickup.x, pickup.y - radius);
      context.lineTo(pickup.x + radius, pickup.y);
      context.lineTo(pickup.x, pickup.y + radius);
      context.lineTo(pickup.x - radius, pickup.y);
      context.closePath();
    }
    context.stroke();
  }
}
