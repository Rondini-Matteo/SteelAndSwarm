/** Keyboard and pointer input normalized into a movement vector. */
export class Input {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {number} pointerDeadzone
   */
  constructor(canvas, pointerDeadzone) {
    this.canvas = canvas;
    this.pointerDeadzone = pointerDeadzone;
    this.keys = new Set();
    this.pointer = { active: false, id: null, x: 0, y: 0 };
    this.movement = { x: 0, y: 0 };

    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerUp = this.handlePointerUp.bind(this);
    this.handleBlur = this.handleBlur.bind(this);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerUp);
  }

  /** @param {KeyboardEvent} event */
  handleKeyDown(event) {
    if (event.code.startsWith('Arrow')) event.preventDefault();
    this.keys.add(event.code);
  }

  /** @param {KeyboardEvent} event */
  handleKeyUp(event) {
    this.keys.delete(event.code);
  }

  /** @param {PointerEvent} event */
  handlePointerDown(event) {
    this.pointer.active = true;
    this.pointer.id = event.pointerId;
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    this.canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  /** @param {PointerEvent} event */
  handlePointerMove(event) {
    if (!this.pointer.active || event.pointerId !== this.pointer.id) return;
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
  }

  /** @param {PointerEvent} event */
  handlePointerUp(event) {
    if (event.pointerId !== this.pointer.id) return;
    this.pointer.active = false;
    this.pointer.id = null;
  }

  /** Clear held input when the window loses focus. */
  handleBlur() {
    this.keys.clear();
    this.pointer.active = false;
    this.pointer.id = null;
  }

  /**
   * Return a reusable normalized vector in the range [-1, 1] on each axis.
   * @returns {{x: number, y: number}}
   */
  getMovement() {
    let x = 0;
    let y = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;

    if (this.pointer.active) {
      const rect = this.canvas.getBoundingClientRect();
      const dx = (this.pointer.x - (rect.left + rect.width / 2)) / (rect.width / 2);
      const dy = (this.pointer.y - (rect.top + rect.height / 2)) / (rect.height / 2);
      const distance = Math.hypot(dx, dy);
      if (distance > this.pointerDeadzone) {
        x += dx / distance;
        y += dy / distance;
      }
    }

    const magnitude = Math.hypot(x, y);
    if (magnitude > 1) {
      x /= magnitude;
      y /= magnitude;
    }

    this.movement.x = x;
    this.movement.y = y;
    return this.movement;
  }

  /** Remove all listeners owned by this input instance. */
  destroy() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
  }
}
