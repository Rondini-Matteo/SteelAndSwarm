/** A requestAnimationFrame loop with a clamped delta time. */
export class Engine {
  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas
   * @param {(deltaTime: number) => void} options.update
   * @param {(context: CanvasRenderingContext2D) => void} options.render
   */
  constructor({ canvas, update, render }) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.update = update;
    this.render = render;
    this.lastTime = 0;
    this.frameId = null;
    this.running = false;
    this.tick = this.tick.bind(this);
  }

  /** Start the loop. Calling start twice has no effect. */
  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  /** Stop the loop and cancel the pending frame. */
  stop() {
    this.running = false;
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  /** @param {number} now */
  tick(now) {
    if (!this.running) return;
    const deltaTime = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.update(deltaTime);
    this.render(this.context);
    this.frameId = requestAnimationFrame(this.tick);
  }
}
