/**
 * @param {object} config
 * @param {number} radius
 * @returns {{minX: number, maxX: number, minY: number, maxY: number}}
 */
export function createBounds(config, radius) {
  const inset = config.arenaPadding + radius;
  return {
    minX: inset,
    maxX: config.logicalWidth - inset,
    minY: inset,
    maxY: config.logicalHeight - inset,
  };
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {object} config
 */
export function drawArena(context, config) {
  const { logicalWidth: width, logicalHeight: height, arenaPadding: padding } = config;
  const arena = config.arena;

  context.fillStyle = arena.backgroundColor;
  context.fillRect(0, 0, width, height);

  context.strokeStyle = arena.gridColor;
  context.lineWidth = 1;
  context.beginPath();
  for (let x = arena.gridSize; x < width; x += arena.gridSize) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  for (let y = arena.gridSize; y < height; y += arena.gridSize) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();

  context.strokeStyle = arena.borderColor;
  context.lineWidth = 4;
  context.strokeRect(padding, padding, width - padding * 2, height - padding * 2);
}
