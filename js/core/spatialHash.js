/** Preallocated spatial grid used to broad-phase projectile collisions. */
export class SpatialHash {
  /**
   * @param {number} width
   * @param {number} height
   * @param {number} cellSize
   */
  constructor(width, height, cellSize) {
    this.cellSize = cellSize;
    this.columns = Math.max(1, Math.ceil(width / cellSize));
    this.rows = Math.max(1, Math.ceil(height / cellSize));
    this.buckets = new Array(this.columns * this.rows);
    for (let index = 0; index < this.buckets.length; index++) {
      this.buckets[index] = [];
    }
  }

  /** Remove entities while retaining all bucket allocations. */
  clear() {
    for (let index = 0; index < this.buckets.length; index++) {
      this.buckets[index].length = 0;
    }
  }

  /** @param {{x: number, y: number}} entity */
  insert(entity) {
    const column = Math.max(0, Math.min(this.columns - 1, Math.floor(entity.x / this.cellSize)));
    const row = Math.max(0, Math.min(this.rows - 1, Math.floor(entity.y / this.cellSize)));
    this.buckets[row * this.columns + column].push(entity);
  }
}
