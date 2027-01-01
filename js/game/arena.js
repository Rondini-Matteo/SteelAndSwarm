/**
 * @param {object} config
 * @param {number} radius
 * @returns {{minX: number, maxX: number, minY: number, maxY: number}}
 */
export function createBounds(config, radius) {
  // The HUD bar is painted over the top of the canvas every frame, so the
  // playfield starts below it: the top inset includes the HUD height.
  const hudHeight = (config.hud && config.hud.height) || 0;
  const inset = config.arenaPadding + radius;
  return {
    minX: inset,
    maxX: config.logicalWidth - inset,
    minY: hudHeight + inset,
    maxY: config.logicalHeight - inset,
  };
}

/**
 * Compute the playfield (ground) rectangle in logical pixels. The HUD bar is
 * painted over the top of the canvas, so the whole arena layout is shifted
 * down by the HUD height: the full border stays visible and entities are
 * never hidden behind it.
 * @param {object} config
 * @returns {{left: number, top: number, right: number, bottom: number}}
 */
function getGroundRect(config) {
  const topOffset = (config.hud && config.hud.height) || 0;
  const padding = config.arenaPadding;
  return {
    left: padding,
    top: topOffset + padding,
    right: config.logicalWidth - padding,
    bottom: config.logicalHeight - padding,
  };
}

/**
 * Create a deterministic pseudo-random generator (mulberry32) so the
 * procedural arena layout is stable across runs and builds.
 * @param {number} seed
 * @returns {() => number} function returning values in [0, 1)
 */
function createSeededRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draw the stone wall ring around the arena. Bricks are laid over the whole
 * canvas; the ground pass afterwards covers the inner playfield.
 * @param {CanvasRenderingContext2D} context
 * @param {object} config
 */
function renderWall(context, config) {
  const { logicalWidth: width, logicalHeight: height } = config;
  const arena = config.arena;
  const wall = arena.wall;

  context.fillStyle = arena.backgroundColor;
  context.fillRect(0, 0, width, height);

  const brickWidth = wall.brickWidth;
  const brickHeight = wall.brickHeight;
  let row = 0;
  for (let y = 0; y < height; y += brickHeight, row++) {
    const offset = (row % 2) * (brickWidth / 2);
    let col = 0;
    for (let x = -offset; x < width; x += brickWidth, col++) {
      context.fillStyle = (row + col) % 2 === 0 ? wall.brickColor : wall.brickAltColor;
      context.fillRect(x, y, brickWidth, brickHeight);
      context.fillStyle = wall.brickShadowColor;
      context.fillRect(x, y + brickHeight - 2, brickWidth, 2);
      context.strokeStyle = wall.mortarColor;
      context.lineWidth = 1;
      context.strokeRect(x + 0.5, y + 0.5, brickWidth - 1, brickHeight - 1);
    }
  }
}

/**
 * Draw the playfield ground: base fill, subtle checker tiles, grout lines,
 * dirt patches and speckles. All randomness comes from the seeded generator.
 * @param {CanvasRenderingContext2D} context
 * @param {object} config
 * @param {() => number} random
 */
function renderGround(context, config, random) {
  const arena = config.arena;
  const ground = arena.ground;
  const rect = getGroundRect(config);
  const x0 = rect.left;
  const y0 = rect.top;
  const w = rect.right - rect.left;
  const h = rect.bottom - rect.top;
  const tile = arena.gridSize;

  context.fillStyle = ground.baseColor;
  context.fillRect(x0, y0, w, h);

  context.fillStyle = ground.tileAltColor;
  for (let ty = 0; ty * tile < h; ty++) {
    for (let tx = 0; tx * tile < w; tx++) {
      if ((tx + ty) % 2 === 0) continue;
      context.fillRect(x0 + tx * tile, y0 + ty * tile, tile, tile);
    }
  }

  context.strokeStyle = arena.gridColor;
  context.lineWidth = 1;
  context.beginPath();
  for (let x = x0 + tile; x < x0 + w; x += tile) {
    context.moveTo(x + 0.5, y0);
    context.lineTo(x + 0.5, y0 + h);
  }
  for (let y = y0 + tile; y < y0 + h; y += tile) {
    context.moveTo(x0, y + 0.5);
    context.lineTo(x0 + w, y + 0.5);
  }
  context.stroke();

  context.fillStyle = ground.patchColor;
  for (let i = 0; i < ground.patchCount; i++) {
    const px = x0 + random() * w;
    const py = y0 + random() * h;
    const radius = ground.patchMinRadius + random() * (ground.patchMaxRadius - ground.patchMinRadius);
    context.beginPath();
    context.ellipse(px, py, radius, radius * 0.7, random() * Math.PI, 0, Math.PI * 2);
    context.fill();
  }

  context.fillStyle = ground.speckleColor;
  for (let i = 0; i < ground.speckleCount; i++) {
    const sx = x0 + random() * w;
    const sy = y0 + random() * h;
    const size = ground.speckleMinSize + random() * (ground.speckleMaxSize - ground.speckleMinSize);
    context.fillRect(sx, sy, size, size);
  }
}

/**
 * @param {() => number} random
 * @param {object} config
 * @returns {{x: number, y: number}} random point inside the playfield margin
 */
function randomDecorPoint(random, config) {
  const rect = getGroundRect(config);
  const margin = config.arena.decor.margin;
  return {
    x: rect.left + margin + random() * (rect.right - rect.left - margin * 2),
    y: rect.top + margin + random() * (rect.bottom - rect.top - margin * 2),
  };
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @param {object} grass grass decoration config
 */
function drawGrassTuft(context, x, y, size, grass) {
  for (let i = 0; i < 3; i++) {
    const bend = (i - 1) * size * 0.5;
    const tipX = x + bend * 1.4;
    const tipY = y - size * (1 - Math.abs(i - 1) * 0.25);
    context.fillStyle = i === 1 ? grass.highlightColor : grass.baseColor;
    context.beginPath();
    context.moveTo(x + bend * 0.4 - 1, y);
    context.lineTo(tipX, tipY);
    context.lineTo(x + bend * 0.4 + 1, y);
    context.closePath();
    context.fill();
  }
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 * @param {object} rock rock decoration config
 * @param {() => number} random
 */
function drawRock(context, x, y, radius, rock, random) {
  const pointCount = 7;
  const points = [];
  for (let i = 0; i < pointCount; i++) {
    const angle = (i / pointCount) * Math.PI * 2;
    const r = radius * (0.75 + random() * 0.35);
    points.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r * 0.8 });
  }
  const tracePath = (scale, offsetX, offsetY) => {
    context.beginPath();
    for (let i = 0; i < points.length; i++) {
      const px = x + points[i].x * scale + offsetX;
      const py = y + points[i].y * scale + offsetY;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
  };

  // Cel-shaded two-tone: shadow rim bottom-right, base, highlight top-left.
  tracePath(0.85, radius * 0.18, radius * 0.22);
  context.fillStyle = rock.shadowColor;
  context.fill();
  tracePath(1, 0, 0);
  context.fillStyle = rock.baseColor;
  context.fill();
  tracePath(0.45, -radius * 0.22, -radius * 0.25);
  context.fillStyle = rock.highlightColor;
  context.fill();
  tracePath(1, 0, 0);
  context.strokeStyle = rock.outlineColor;
  context.lineWidth = 1.5;
  context.stroke();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} length
 * @param {object} crack crack decoration config
 * @param {() => number} random
 */
function drawCrack(context, x, y, length, crack, random) {
  let cx = x;
  let cy = y;
  let angle = random() * Math.PI * 2;
  const segments = 5;
  context.strokeStyle = crack.color;
  context.lineWidth = crack.width;
  context.beginPath();
  context.moveTo(cx, cy);
  for (let i = 0; i < segments; i++) {
    angle += (random() - 0.5) * 1.2;
    const step = (length / segments) * (0.6 + random() * 0.8);
    cx += Math.cos(angle) * step;
    cy += Math.sin(angle) * step;
    context.lineTo(cx, cy);
  }
  context.stroke();
}

/**
 * Draw all ground decorations (grass tufts, rocks, pebbles, cracks).
 * Purely visual: decorations never collide with entities.
 * @param {CanvasRenderingContext2D} context
 * @param {object} config
 * @param {() => number} random
 */
function renderDecorations(context, config, random) {
  const decor = config.arena.decor;

  context.fillStyle = decor.cracks.color;
  for (let i = 0; i < decor.cracks.count; i++) {
    const point = randomDecorPoint(random, config);
    const length = decor.cracks.minLength + random() * (decor.cracks.maxLength - decor.cracks.minLength);
    drawCrack(context, point.x, point.y, length, decor.cracks, random);
  }

  for (let i = 0; i < decor.pebbles.count; i++) {
    const point = randomDecorPoint(random, config);
    const size = decor.pebbles.minSize + random() * (decor.pebbles.maxSize - decor.pebbles.minSize);
    context.beginPath();
    context.ellipse(point.x, point.y, size, size * 0.75, 0, 0, Math.PI * 2);
    context.fillStyle = decor.pebbles.baseColor;
    context.fill();
    context.strokeStyle = decor.pebbles.outlineColor;
    context.lineWidth = 1;
    context.stroke();
  }

  for (let i = 0; i < decor.rocks.count; i++) {
    const point = randomDecorPoint(random, config);
    const size = decor.rocks.minSize + random() * (decor.rocks.maxSize - decor.rocks.minSize);
    drawRock(context, point.x, point.y, size, decor.rocks, random);
  }

  for (let i = 0; i < decor.grass.count; i++) {
    const point = randomDecorPoint(random, config);
    const size = decor.grass.minSize + random() * (decor.grass.maxSize - decor.grass.minSize);
    drawGrassTuft(context, point.x, point.y, size, decor.grass);
  }
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} baseY
 * @param {number} width
 * @param {number} height
 * @param {string} color
 * @param {number} [swayX] horizontal offset of the flame tip
 */
function drawFlame(context, x, baseY, width, height, color, swayX = 0) {
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(x + swayX, baseY - height);
  context.quadraticCurveTo(x + width, baseY - height * 0.35, x, baseY);
  context.quadraticCurveTo(x - width, baseY - height * 0.35, x + swayX, baseY - height);
  context.closePath();
  context.fill();
}

/**
 * Draw the static part of a torch (base and handle). Flames are not drawn
 * here: they are animated per frame by the arena renderer.
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y ground position of the torch base
 * @param {object} torch torch config
 */
function drawTorchBase(context, x, y, torch) {
  context.beginPath();
  context.ellipse(x, y, torch.baseWidth / 2, torch.baseHeight / 2, 0, 0, Math.PI * 2);
  context.fillStyle = torch.baseColor;
  context.fill();
  context.strokeStyle = torch.outlineColor;
  context.lineWidth = 1;
  context.stroke();
  context.beginPath();
  context.ellipse(x, y + torch.baseHeight * 0.15, torch.baseWidth / 2 - 1, torch.baseHeight / 2 - 1, 0, 0, Math.PI);
  context.fillStyle = torch.baseShadowColor;
  context.fill();

  const handleWidth = torch.handleWidth;
  const handleHeight = torch.handleHeight;
  context.fillStyle = torch.handleColor;
  context.fillRect(x - handleWidth / 2, y - handleHeight, handleWidth, handleHeight);
  context.strokeStyle = torch.outlineColor;
  context.strokeRect(x - handleWidth / 2 + 0.5, y - handleHeight + 0.5, handleWidth - 1, handleHeight - 1);
}

/**
 * Compute torch base positions along the four edges of the playfield, with a
 * per-torch animation phase. The top row uses topEdgeOffset (if set) so its
 * flames clear the top gold border. Shared by the static prerender (bases)
 * and the per-frame flame animation.
 * @param {object} config
 * @param {() => number} random seeded random generator
 * @returns {{x: number, y: number, phase: number}[]} torch base positions
 */
function computeTorchPositions(config, random) {
  const torch = config.arena.torch;
  const rect = getGroundRect(config);
  const edge = torch.edgeOffset;
  const topEdge = torch.topEdgeOffset !== undefined ? torch.topEdgeOffset : edge;
  const topRowY = rect.top + topEdge;
  const bottomRowY = rect.bottom - edge;
  const leftX = rect.left + edge;
  const rightX = rect.right - edge;
  const positions = [];
  const add = (x, y) => positions.push({ x, y, phase: random() * Math.PI * 2 });

  for (let x = leftX + torch.spacing / 2; x < rightX; x += torch.spacing) {
    add(x, topRowY);
    add(x, bottomRowY);
  }
  for (let y = topRowY + torch.spacing / 2; y < bottomRowY; y += torch.spacing) {
    add(leftX, y);
    add(rightX, y);
  }
  return positions;
}

/**
 * Draw the static bases of all torches into the prerendered arena canvas.
 * @param {CanvasRenderingContext2D} context
 * @param {object} config
 * @param {{x: number, y: number, phase: number}[]} positions
 */
function renderTorchBases(context, config, positions) {
  const torch = config.arena.torch;
  for (let i = 0; i < positions.length; i++) {
    drawTorchBase(context, positions[i].x, positions[i].y, torch);
  }
}

/**
 * @param {string} hex color in #rrggbb format
 * @param {number} alpha
 * @returns {string} rgba() color string
 */
function withAlpha(hex, alpha) {
  const value = parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Pre-render the radial glow sprite for the torch flames. Blitting this
 * sprite per frame with a low globalAlpha gives a subtle glow without
 * allocating gradients in the game loop.
 * @param {object} torch torch config
 * @returns {HTMLCanvasElement} glow sprite
 */
function createGlowSprite(torch) {
  const size = torch.glowRadius * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, withAlpha(torch.glowColor, 1));
  gradient.addColorStop(0.5, withAlpha(torch.glowColor, 0.35));
  gradient.addColorStop(1, withAlpha(torch.glowColor, 0));
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x corner position
 * @param {number} y corner position
 * @param {object} config
 */
function drawCornerPlate(context, x, y, config) {
  const border = config.arena.border;
  const size = border.cornerSize;
  const gold = config.arena.borderColor;

  context.beginPath();
  context.moveTo(x, y - size);
  context.lineTo(x + size, y);
  context.lineTo(x, y + size);
  context.lineTo(x - size, y);
  context.closePath();
  context.fillStyle = gold;
  context.fill();
  context.strokeStyle = border.outlineColor;
  context.lineWidth = 1.5;
  context.stroke();

  context.beginPath();
  context.moveTo(x, y - size * 0.45);
  context.lineTo(x + size * 0.45, y);
  context.lineTo(x, y + size * 0.45);
  context.lineTo(x - size * 0.45, y);
  context.closePath();
  context.fillStyle = border.cornerShadowColor;
  context.fill();

  context.beginPath();
  context.arc(x, y, size * 0.18, 0, Math.PI * 2);
  context.fillStyle = border.outlineColor;
  context.fill();
}

/**
 * Draw the arena border: dark outline on the wall/ground boundary, a gold
 * accent line inside the playfield, metal corner plates and an outer frame.
 * The border follows the ground rectangle, which starts below the HUD bar,
 * so the full frame is visible on all four sides.
 * @param {CanvasRenderingContext2D} context
 * @param {object} config
 */
function renderBorder(context, config) {
  const border = config.arena.border;
  const width = config.logicalWidth;
  const height = config.logicalHeight;
  const rect = getGroundRect(config);
  const x = rect.left;
  const y = rect.top;
  const w = rect.right - rect.left;
  const h = rect.bottom - rect.top;

  context.strokeStyle = border.outlineColor;
  context.lineWidth = border.outlineWidth;
  context.strokeRect(
    x - border.outlineWidth / 2,
    y - border.outlineWidth / 2,
    w + border.outlineWidth,
    h + border.outlineWidth,
  );

  const inset = border.outlineWidth + border.accentWidth;
  const accentTop = y + inset;
  const accentBottom = y + h - inset;
  context.strokeStyle = config.arena.borderColor;
  context.lineWidth = border.accentWidth;
  context.strokeRect(x + inset, accentTop, w - inset * 2, accentBottom - accentTop);

  drawCornerPlate(context, x, y, config);
  drawCornerPlate(context, x + w, y, config);
  drawCornerPlate(context, x, y + h, config);
  drawCornerPlate(context, x + w, y + h, config);

  context.strokeStyle = border.outlineColor;
  context.lineWidth = 2;
  context.strokeRect(1, 1, width - 2, height - 2);
}

/**
 * Pre-render the complete static arena (stone wall, textured ground,
 * decorations, torch bases and border) into an offscreen canvas. The
 * returned renderer blits it with a single drawImage call per frame and then
 * draws the animated torch flames and their subtle glow on top, so the game
 * loop stays allocation-free. All visuals are driven by config.arena in
 * game.json.
 * @param {object} config game config (logicalWidth, logicalHeight, arenaPadding, hud, arena)
 * @returns {{draw: (context: CanvasRenderingContext2D, timeSeconds?: number) => void}} arena renderer
 */
export function createArenaRenderer(config) {
  // Pre-render the static arena at the same supersampling factor as the main
  // canvas so the blit stays crisp; drawing code keeps logical coordinates.
  const renderScale = config.renderScale || 1;
  const canvas = document.createElement('canvas');
  canvas.width = config.logicalWidth * renderScale;
  canvas.height = config.logicalHeight * renderScale;
  const context = canvas.getContext('2d');
  context.setTransform(renderScale, 0, 0, renderScale, 0, 0);
  const random = createSeededRandom(config.arena.seed);

  renderWall(context, config);
  renderGround(context, config, random);
  renderDecorations(context, config, random);
  const torchPositions = computeTorchPositions(config, random);
  renderTorchBases(context, config, torchPositions);
  renderBorder(context, config);

  const torch = config.arena.torch;
  const glowSprite = createGlowSprite(torch);

  return {
    /**
     * Blit the static arena and draw the animated torch flames and glow.
     * @param {CanvasRenderingContext2D} target
     * @param {number} [timeSeconds] animation time; defaults to performance.now()
     */
    draw(target, timeSeconds) {
      target.drawImage(canvas, 0, 0, config.logicalWidth, config.logicalHeight);
      const time = timeSeconds !== undefined ? timeSeconds : performance.now() / 1000;
      const amplitude = torch.flickerAmplitude;
      const speed = torch.flickerSpeed;
      for (let i = 0; i < torchPositions.length; i++) {
        const position = torchPositions[i];
        const phase = position.phase;
        const flicker = 1
          + amplitude * Math.sin(time * speed + phase)
          + amplitude * 0.4 * Math.sin(time * speed * 2.7 + phase * 2.1);
        const flameHeight = torch.flameHeight * flicker;
        const flameWidth = torch.flameWidth * (1 + amplitude * 0.5 * Math.sin(time * speed * 1.3 + phase));
        const sway = torch.swayAmplitude * Math.sin(time * speed * 0.7 + phase * 1.3);
        const flameBaseY = position.y - torch.handleHeight;

        // Minimal glow: pre-rendered sprite blitted with low flickering alpha.
        target.globalAlpha = torch.glowAlpha * (0.85 + 0.15 * flicker);
        target.drawImage(
          glowSprite,
          position.x - torch.glowRadius,
          flameBaseY - flameHeight * 0.5 - torch.glowRadius,
          torch.glowRadius * 2,
          torch.glowRadius * 2,
        );
        target.globalAlpha = 1;

        drawFlame(target, position.x, flameBaseY, flameWidth, flameHeight, torch.flameOuterColor, sway);
        drawFlame(target, position.x, flameBaseY, flameWidth * 0.62, flameHeight * 0.66, torch.flameMidColor, sway * 0.7);
        drawFlame(target, position.x, flameBaseY, flameWidth * 0.3, flameHeight * 0.36, torch.flameCoreColor, sway * 0.4);
      }
    },
  };
}
