/**
 * Procedural animated menu background scene.
 *
 * A night scene drawn entirely with Canvas 2D: a knight resting by a
 * flickering campfire, a church silhouette on the ground with a periodically
 * glowing crucifix, unlocked weapons lying on the ground, a spectral wolf,
 * and background trees. Characters (knight, wolf) use the cel-shaded style
 * from AGENTS.md — flat base tones, hard-edged two-tone shadows, and dark
 * outlines — while the environment uses painterly gradients for atmospheric
 * depth. All tunable colors and timings live in game.json under "menuScene";
 * the knight palette comes from game.json "player".
 *
 * The scene runs its own lightweight deltaTime-based loop and pauses when
 * hidden. No image assets or external dependencies are required.
 */

/**
 * Create the animated menu background scene.
 * @param {HTMLCanvasElement} canvas target canvas element
 * @param {object} options
 * @param {object} options.config menuScene section from game.json
 * @param {object} options.playerConfig player section from game.json (knight palette)
 * @param {object} options.weaponData weapons.json data for weapon looks
 * @param {() => string[]} options.getUnlockedWeapons returns currently unlocked weapon ids
 * @returns {{show: () => void, hide: () => void, destroy: () => void, isVisible: () => boolean}}
 */
export function createMenuScene(canvas, { config, playerConfig, weaponData, getUnlockedWeapons }) {
  const context = canvas.getContext('2d');
  const W = config.logicalWidth;
  const H = config.logicalHeight;
  canvas.width = W;
  canvas.height = H;

  // Offscreen canvas for the wolf — ensures uniform transparency when the
  // spectral effect fades. Drawing overlapping shapes directly on the main
  // canvas with globalAlpha causes alpha to compound at overlaps, creating
  // visible edges. Rendering to an offscreen canvas at full opacity and then
  // compositing once with globalAlpha avoids this artifact.
  const wolfCanvas = document.createElement('canvas');
  wolfCanvas.width = W;
  wolfCanvas.height = H;
  const wolfContext = wolfCanvas.getContext('2d');

  const state = {
    running: false,
    visible: false,
    lastTime: 0,
    time: 0,
    frameId: null,
    embers: [],
    stars: [],
    emberAccumulator: 0,
    shootingStar: null,
    nextShootingStarTime: 0,
  };

  // Pre-generate static star field (deterministic positions).
  for (let i = 0; i < config.starCount; i++) {
    const angle = i * 2.399963; // golden angle for even distribution
    const radius = Math.sqrt((i + 0.5) / config.starCount);
    state.stars.push({
      x: 0.05 + radius * Math.cos(angle) * 0.9,
      y: 0.05 + radius * Math.sin(angle) * 0.55,
      radius: 0.4 + (i % 5) * 0.22,
      phase: i * 0.7,
    });
  }

  // Pre-generate tree positions (deterministic), avoiding foreground objects.
  const trees = [];
  const avoidZones = config.treeAvoidZones || [];
  const isAvoided = (x) => avoidZones.some((z) => x >= z.start && x <= z.end);
  let treeIndex = 0;
  let attempts = 0;
  while (trees.length < config.treeCount && attempts < config.treeCount * 10) {
    const t = (treeIndex + 0.5) / config.treeCount;
    const x = config.treeStartX + t * (config.treeEndX - config.treeStartX);
    const jitter = Math.sin(treeIndex * 12.9898) * 0.02;
    const finalX = x + jitter;
    treeIndex++;
    attempts++;
    if (isAvoided(finalX)) continue;
    trees.push({
      x: finalX,
      scale: 0.6 + (treeIndex % 4) * 0.18,
      swayPhase: treeIndex * 1.3,
    });
  }

  /** @param {number} dt */
  function spawnEmbers(dt) {
    const interval = config.emberLifetime / config.emberCount;
    state.emberAccumulator += dt;
    while (state.emberAccumulator >= interval) {
      state.emberAccumulator -= interval;
      if (state.embers.length < config.emberCount * 2) {
        state.embers.push({
          x: config.fireX * W + (Math.random() - 0.5) * config.fireBaseWidth * 0.6,
          y: config.fireY * H - config.fireBaseHeight * 0.3,
          vx: (Math.random() - 0.5) * config.emberDriftSpeed,
          vy: -config.emberRiseSpeed * (0.6 + Math.random() * 0.8),
          life: config.emberLifetime * (0.6 + Math.random() * 0.4),
          maxLife: config.emberLifetime,
          size: config.emberSize * (0.5 + Math.random() * 0.8),
        });
      }
    }
  }

  /** @param {number} dt */
  function updateEmbers(dt) {
    for (let i = state.embers.length - 1; i >= 0; i--) {
      const e = state.embers[i];
      e.life -= dt;
      if (e.life <= 0) {
        state.embers.splice(i, 1);
        continue;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vy += 8 * dt; // slight gravity
      e.vx += Math.sin(state.time * 3 + i) * 4 * dt; // gentle sway
    }
  }

  /** Spawn a shooting star at a random time interval. */
  function updateShootingStar(dt) {
    // Schedule the next shooting star.
    if (state.nextShootingStarTime === 0) {
      const range = config.shootingStarMaxInterval - config.shootingStarMinInterval;
      state.nextShootingStarTime = state.time + config.shootingStarMinInterval + Math.random() * range;
    }

    if (state.time >= state.nextShootingStarTime && !state.shootingStar) {
      // Spawn from the top-right area, moving down-left.
      const startX = W * (0.6 + Math.random() * 0.35);
      const startY = H * (0.05 + Math.random() * 0.2);
      const angle = Math.PI * 0.75 + (Math.random() - 0.5) * 0.3; // down-left
      state.shootingStar = {
        x: startX,
        y: startY,
        vx: Math.cos(angle) * config.shootingStarSpeed,
        vy: Math.sin(angle) * config.shootingStarSpeed,
        life: config.shootingStarLifetime,
        maxLife: config.shootingStarLifetime,
      };
      // Schedule the next one.
      const range = config.shootingStarMaxInterval - config.shootingStarMinInterval;
      state.nextShootingStarTime = state.time + config.shootingStarMinInterval + Math.random() * range;
    }

    // Update the active shooting star.
    if (state.shootingStar) {
      const ss = state.shootingStar;
      ss.life -= dt;
      ss.x += ss.vx * dt;
      ss.y += ss.vy * dt;
      if (ss.life <= 0 || ss.x < -100 || ss.y > H + 100) {
        state.shootingStar = null;
      }
    }
  }

  /** Draw the active shooting star with a fading tail. */
  function drawShootingStar() {
    if (!state.shootingStar) return;
    const ss = state.shootingStar;
    const alpha = ss.life / ss.maxLife;
    const tailLength = config.shootingStarLength * alpha;
    const tailX = ss.x - ss.vx * 0.1 * alpha;
    const tailY = ss.y - ss.vy * 0.1 * alpha;

    // Tail gradient.
    const gradient = context.createLinearGradient(ss.x, ss.y, tailX, tailY);
    gradient.addColorStop(0, config.shootingStarColor);
    gradient.addColorStop(1, 'transparent');
    context.globalAlpha = alpha;
    context.strokeStyle = gradient;
    context.lineWidth = 2.5;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(ss.x, ss.y);
    context.lineTo(tailX, tailY);
    context.stroke();

    // Head glow.
    context.fillStyle = config.shootingStarColor;
    context.beginPath();
    context.arc(ss.x, ss.y, 2.5, 0, Math.PI * 2);
    context.fill();

    context.globalAlpha = 1;
  }

  // ---- Drawing helpers ----

  /** Night sky gradient with stars and moon. */
  function drawSky() {
    const gradient = context.createLinearGradient(0, 0, 0, H * config.groundY);
    gradient.addColorStop(0, config.skyTopColor);
    gradient.addColorStop(0.5, config.skyMidColor);
    gradient.addColorStop(1, config.skyBottomColor);
    context.fillStyle = gradient;
    context.fillRect(0, 0, W, H);

    // Stars with subtle twinkle.
    for (const star of state.stars) {
      const twinkle = 0.5 + 0.5 * Math.sin(state.time * 2 + star.phase);
      context.globalAlpha = 0.3 + twinkle * 0.5;
      context.fillStyle = config.starColor;
      context.beginPath();
      context.arc(star.x * W, star.y * H, star.radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;

    // Moon with soft glow.
    const moonX = config.moonX * W;
    const moonY = config.moonY * H;
    const moonGlow = context.createRadialGradient(
      moonX, moonY, config.moonRadius * 0.5,
      moonX, moonY, config.moonRadius * 3,
    );
    moonGlow.addColorStop(0, config.moonGlowColor);
    moonGlow.addColorStop(1, 'transparent');
    context.globalAlpha = 0.25;
    context.fillStyle = moonGlow;
    context.beginPath();
    context.arc(moonX, moonY, config.moonRadius * 3, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;

    context.fillStyle = config.moonColor;
    context.beginPath();
    context.arc(moonX, moonY, config.moonRadius, 0, Math.PI * 2);
    context.fill();

    // Moon crater shading for painterly depth.
    context.fillStyle = config.moonGlowColor;
    context.globalAlpha = 0.3;
    context.beginPath();
    context.arc(moonX - config.moonRadius * 0.3, moonY - config.moonRadius * 0.2, config.moonRadius * 0.25, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(moonX + config.moonRadius * 0.35, moonY + config.moonRadius * 0.3, config.moonRadius * 0.18, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  /** Background mountains — layered dark silhouettes for atmospheric depth. */
  function drawMountains() {
    const baseY = config.mountainBaseY * H;
    const maxHeight = config.mountainMaxHeight * H;
    const count = config.mountainCount;

    for (let layer = 0; layer < 2; layer++) {
      const layerColor = layer === 0 ? config.mountainColor : config.mountainDetailColor;
      const layerOpacity = layer === 0 ? 1 : 0.6;
      const heightScale = layer === 0 ? 1 : 0.7;
      const offsetX = layer * 0.15;

      context.globalAlpha = layerOpacity;
      context.fillStyle = layerColor;
      context.beginPath();
      context.moveTo(0, baseY);

      for (let i = 0; i <= count; i++) {
        const t = (i + offsetX) / (count + offsetX);
        const x = t * W;
        // Deterministic mountain heights using sine.
        const h = maxHeight * heightScale * (0.4 + 0.6 * Math.abs(Math.sin(i * 12.9898 + layer * 3.7)));
        const peakX = x + W / (count * 2);
        context.lineTo(x, baseY);
        context.lineTo(peakX, baseY - h);
      }
      context.lineTo(W, baseY);
      context.lineTo(W, H);
      context.lineTo(0, H);
      context.closePath();
      context.fill();
    }
    context.globalAlpha = 1;
  }

  /** Background trees — dark silhouettes with subtle sway. */
  function drawTrees() {
    const baseY = config.treeBaseY * H;
    for (const tree of trees) {
      const tx = tree.x * W;
      const s = tree.scale * (H / 540);
      const sway = Math.sin(state.time * 0.8 + tree.swayPhase) * 2;

      context.save();
      context.translate(tx + sway, baseY);
      context.scale(s, s);

      // Trunk.
      context.fillStyle = config.treeColor;
      context.fillRect(-4, -60, 8, 60);

      // Canopy — layered dark shapes.
      context.fillStyle = config.treeColor;
      context.beginPath();
      context.arc(0, -70, 30, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(-20, -55, 22, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(20, -55, 22, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(0, -90, 20, 0, Math.PI * 2);
      context.fill();

      // Subtle detail highlights.
      context.fillStyle = config.treeDetailColor;
      context.globalAlpha = 0.4;
      context.beginPath();
      context.arc(-8, -75, 12, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(10, -60, 10, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;

      context.restore();
    }
  }

  /** Church silhouette on the ground with a pulsing crucifix on top. */
  function drawChurch() {
    const cx = config.churchX * W;
    const baseY = config.churchBaseY * H;
    const s = config.churchScale * (H / 540);

    context.save();
    context.translate(cx, baseY);
    context.scale(s, s);
    context.globalAlpha = config.churchOpacity;

    // Main nave body.
    context.fillStyle = config.churchColor;
    context.beginPath();
    context.moveTo(-90, 0);
    context.lineTo(-90, -120);
    context.lineTo(-60, -150);
    context.lineTo(60, -150);
    context.lineTo(90, -120);
    context.lineTo(90, 0);
    context.closePath();
    context.fill();

    // Side aisles.
    context.fillStyle = config.churchDetailColor;
    context.fillRect(-110, -60, 20, 60);
    context.fillRect(90, -60, 20, 60);

    // Bell tower.
    context.fillStyle = config.churchDetailColor;
    context.fillRect(-30, -240, 60, 90);
    context.beginPath();
    context.moveTo(-36, -240);
    context.lineTo(0, -280);
    context.lineTo(36, -240);
    context.closePath();
    context.fill();

    // Tower windows (warm glow, gently pulsing).
    const windowPulse = 0.3 + 0.15 * Math.sin(state.time * 1.2);
    context.fillStyle = config.churchWindowColor;
    context.fillRect(-12, -225, 24, 36);
    context.fillStyle = config.churchWindowGlowColor;
    context.globalAlpha = config.churchOpacity * windowPulse;
    context.fillRect(-9, -222, 18, 30);
    context.globalAlpha = config.churchOpacity;

    // Nave windows.
    for (let i = -1; i <= 1; i++) {
      context.fillStyle = config.churchWindowColor;
      context.fillRect(i * 45 - 8, -90, 16, 45);
    }

    // Crucifix on top of the tower — always visible with golden glow.
    drawCrucifix(0, -280);

    context.restore();
    context.globalAlpha = 1;
  }

  /** Crucifix with periodic golden glow pulse. */
  function drawCrucifix(x, y) {
    const interval = config.crucifixGlowInterval;
    const duration = config.crucifixGlowDuration;
    const cycle = state.time % interval;
    let glow = 0;
    if (cycle < duration) {
      const t = cycle / duration;
      glow = t < 0.3 ? t / 0.3 : t < 0.7 ? 1 : (1 - t) / 0.3;
    }

    context.save();
    context.translate(x, y);

    // Golden glow halo — always slightly visible, pulses periodically.
    const baseGlow = 0.15 + glow * 0.5;
    const glowRadius = config.crucifixGlowMaxRadius * (0.5 + glow * 0.5);
    const radial = context.createRadialGradient(0, -15, 2, 0, -15, glowRadius);
    radial.addColorStop(0, config.crucifixGlowColor);
    radial.addColorStop(1, 'transparent');
    context.globalAlpha = baseGlow;
    context.fillStyle = radial;
    context.beginPath();
    context.arc(0, -15, glowRadius, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;

    // Crucifix body — dark silhouette.
    context.fillStyle = config.crucifixColor;
    context.fillRect(-4, -45, 8, 60); // vertical beam
    context.fillRect(-18, -33, 36, 7); // horizontal beam

    // Golden highlight when glowing.
    if (glow > 0.1) {
      context.globalAlpha = glow * 0.7;
      context.fillStyle = config.crucifixGlowColor;
      context.fillRect(-4, -45, 8, 60);
      context.fillRect(-18, -33, 36, 7);
      context.globalAlpha = 1;
    }

    context.restore();
  }

  /** Ground with grass texture. */
  function drawGround() {
    const groundY = config.groundY * H;
    const groundHeight = H - groundY;
    const gradient = context.createLinearGradient(0, groundY, 0, H);
    gradient.addColorStop(0, config.groundHighlightColor);
    gradient.addColorStop(1, config.groundColor);
    context.fillStyle = gradient;
    context.fillRect(0, groundY, W, groundHeight);

    // Grass tufts — distributed across the full ground height.
    context.strokeStyle = config.grassColor;
    context.lineWidth = 2;
    context.lineCap = 'round';
    for (let i = 0; i < 60; i++) {
      const gx = (i / 60) * W + Math.sin(i * 7.3) * 30;
      const gy = groundY + 8 + ((i * 13) % 100) / 100 * (groundHeight - 16);
      const gh = 6 + (i % 3) * 4;
      context.beginPath();
      context.moveTo(gx, gy);
      context.lineTo(gx + 2, gy - gh);
      context.stroke();
      context.beginPath();
      context.moveTo(gx + 4, gy);
      context.lineTo(gx + 5, gy - gh * 0.7);
      context.stroke();
    }

    // Grass highlights.
    context.strokeStyle = config.grassHighlightColor;
    context.lineWidth = 1.5;
    for (let i = 0; i < 30; i++) {
      const gx = (i / 30) * W + Math.cos(i * 5.1) * 25;
      const gy = groundY + 15 + ((i * 17) % 100) / 100 * (groundHeight - 30);
      context.beginPath();
      context.moveTo(gx, gy);
      context.lineTo(gx + 1, gy - 8);
      context.stroke();
    }
  }

  /** Rocks scattered on the ground — 3 shape variants, cel-shaded. */
  function drawRocks() {
    const groundY = config.groundY * H;
    const groundHeight = H - groundY;

    for (let i = 0; i < config.rockCount; i++) {
      const rx = ((i * 37) % 100) / 100 * W;
      const ry = groundY + 20 + ((i * 53) % 100) / 100 * (groundHeight - 40);
      const size = config.rockMinSize + ((i * 17) % 100) / 100 * (config.rockMaxSize - config.rockMinSize);
      const shapeType = i % 3; // 3 shape variants

      context.save();
      context.translate(rx, ry);
      context.rotate((i * 0.7) % (Math.PI * 2));

      // Shadow on ground.
      context.fillStyle = 'rgba(0, 0, 0, 0.3)';
      context.beginPath();
      context.ellipse(2, size * 0.3, size * 0.8, size * 0.3, 0, 0, Math.PI * 2);
      context.fill();

      // Rock body — shape varies by type.
      context.fillStyle = config.rockColor;
      context.strokeStyle = config.rockOutlineColor;
      context.lineWidth = 1.5;
      context.beginPath();

      if (shapeType === 0) {
        // Angular 5-sided polygon.
        const sides = 5;
        for (let s = 0; s < sides; s++) {
          const angle = (s / sides) * Math.PI * 2;
          const r = size * (0.7 + ((s * 13 + i * 7) % 100) / 200);
          const px = Math.cos(angle) * r;
          const py = Math.sin(angle) * r * 0.7;
          if (s === 0) context.moveTo(px, py);
          else context.lineTo(px, py);
        }
      } else if (shapeType === 1) {
        // Rounded 6-sided polygon.
        const sides = 6;
        for (let s = 0; s < sides; s++) {
          const angle = (s / sides) * Math.PI * 2;
          const r = size * 0.85;
          const px = Math.cos(angle) * r;
          const py = Math.sin(angle) * r * 0.6;
          if (s === 0) context.moveTo(px, py);
          else context.lineTo(px, py);
        }
      } else {
        // Flat elongated 7-sided polygon.
        const sides = 7;
        for (let s = 0; s < sides; s++) {
          const angle = (s / sides) * Math.PI * 2;
          const r = size * (0.6 + ((s * 7 + i * 3) % 100) / 250);
          const px = Math.cos(angle) * r * 1.3;
          const py = Math.sin(angle) * r * 0.5;
          if (s === 0) context.moveTo(px, py);
          else context.lineTo(px, py);
        }
      }
      context.closePath();
      context.fill();
      context.stroke();

      // Hard-edged shadow (bottom-left).
      context.fillStyle = config.rockShadowColor;
      context.beginPath();
      context.arc(0, 0, size * 0.6, Math.PI * 0.5, Math.PI * 1.3);
      context.arc(0, 0, size * 0.3, Math.PI * 1.3, Math.PI * 0.5, true);
      context.closePath();
      context.fill();

      // Highlight (top-right).
      context.fillStyle = config.rockHighlightColor;
      context.beginPath();
      context.arc(size * 0.2, -size * 0.2, size * 0.15, 0, Math.PI * 2);
      context.fill();

      context.restore();
    }
  }

  /** Large bushes on the edges — 3 shape variants with drawn leaves. */
  function drawBushes() {
    const groundY = config.groundY * H;
    const groundHeight = H - groundY;
    const halfCount = Math.ceil(config.bushCount / 2);

    for (let i = 0; i < config.bushCount; i++) {
      const isLeft = i % 2 === 0;
      const edgeIndex = Math.floor(i / 2);
      const bx = isLeft
        ? W * 0.05 + (edgeIndex / halfCount) * W * 0.05
        : W * 0.94 + (edgeIndex / halfCount) * W * 0.04;
      const by = groundY + 30 + (edgeIndex / halfCount) * (groundHeight - 60);
      const size = config.bushMinSize + ((i * 11) % 100) / 100 * (config.bushMaxSize - config.bushMinSize);
      const shapeType = i % 3; // 3 shape variants

      context.save();
      context.translate(bx, by);

      // Ground shadow.
      context.fillStyle = 'rgba(0, 0, 0, 0.3)';
      context.beginPath();
      context.ellipse(0, size * 0.2, size * 1.2, size * 0.4, 0, 0, Math.PI * 2);
      context.fill();

      // Bush cluster — shape varies by type.
      let blobs;
      if (shapeType === 0) {
        // Three overlapping ellipses (classic).
        blobs = [
          { x: -size * 0.4, y: 0, rx: size * 0.6, ry: size * 0.5 },
          { x: size * 0.4, y: 0, rx: size * 0.6, ry: size * 0.5 },
          { x: 0, y: -size * 0.3, rx: size * 0.7, ry: size * 0.6 },
        ];
      } else if (shapeType === 1) {
        // Two large side-by-side ellipses.
        blobs = [
          { x: -size * 0.3, y: 0, rx: size * 0.7, ry: size * 0.6 },
          { x: size * 0.3, y: 0, rx: size * 0.7, ry: size * 0.6 },
        ];
      } else {
        // Wide, flat cluster — natural sprawling bush.
        blobs = [
          { x: -size * 0.5, y: size * 0.1, rx: size * 0.5, ry: size * 0.35 },
          { x: size * 0.5, y: size * 0.1, rx: size * 0.5, ry: size * 0.35 },
          { x: 0, y: -size * 0.1, rx: size * 0.6, ry: size * 0.4 },
        ];
      }

      for (const blob of blobs) {
        context.fillStyle = config.bushColor;
        context.strokeStyle = config.bushOutlineColor;
        context.lineWidth = 1.5;
        context.beginPath();
        context.ellipse(blob.x, blob.y, blob.rx, blob.ry, 0, 0, Math.PI * 2);
        context.fill();
        context.stroke();
      }

      // Shadow on bottom of cluster.
      context.fillStyle = config.bushShadowColor;
      context.beginPath();
      context.ellipse(0, size * 0.1, size * 0.9, size * 0.3, 0, 0, Math.PI);
      context.closePath();
      context.fill();

      // Highlight on top.
      context.fillStyle = config.bushHighlightColor;
      context.beginPath();
      context.ellipse(-size * 0.2, -size * 0.4, size * 0.3, size * 0.15, 0, 0, Math.PI * 2);
      context.fill();

      // ── Drawn leaves on top of the bush ──
      const leafCount = 5 + (i % 3);
      for (let l = 0; l < leafCount; l++) {
        const leafAngle = (l / leafCount) * Math.PI * 2 + i * 0.5;
        const leafDist = size * 0.5;
        const lx = Math.cos(leafAngle) * leafDist * 0.6;
        const ly = -size * 0.4 + Math.sin(leafAngle) * leafDist * 0.3;
        const leafSize = size * 0.12;

        context.save();
        context.translate(lx, ly);
        context.rotate(leafAngle + Math.PI / 2);

        // Leaf shape — pointed ellipse.
        context.fillStyle = config.bushLeafColor;
        context.strokeStyle = config.bushOutlineColor;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(0, -leafSize);
        context.quadraticCurveTo(leafSize * 0.6, 0, 0, leafSize);
        context.quadraticCurveTo(-leafSize * 0.6, 0, 0, -leafSize);
        context.closePath();
        context.fill();
        context.stroke();

        // Leaf shadow (one side).
        context.fillStyle = config.bushLeafShadowColor;
        context.beginPath();
        context.moveTo(0, -leafSize);
        context.quadraticCurveTo(leafSize * 0.3, 0, 0, leafSize);
        context.quadraticCurveTo(0, 0, 0, -leafSize);
        context.closePath();
        context.fill();

        context.restore();
      }

      context.restore();
    }
  }

  /** Campfire with dancing flames, embers, and warm flickering light. */
  function drawCampfire() {
    const fx = config.fireX * W;
    const fy = config.fireY * H;

    // Multi-frequency flicker for organic, unpredictable motion.
    const t = state.time;
    const flicker =
      Math.sin(t * config.fireFlickerSpeed) * 0.5 +
      Math.sin(t * config.fireFlickerSpeed * 1.7 + 1.3) * 0.3 +
      Math.sin(t * config.fireFlickerSpeed * 2.3 + 2.1) * 0.2;
    const flickerNorm = flicker; // ~[-1, 1]

    // Warm light cast on the surrounding scene — pulses with the fire.
    const lightRadius = config.fireLightRadius * (1 + flickerNorm * config.fireLightFlicker * 2);
    const lightGradient = context.createRadialGradient(fx, fy - 15, 10, fx, fy - 15, lightRadius);
    lightGradient.addColorStop(0, config.fireGlowInnerColor);
    lightGradient.addColorStop(0.4, config.fireGlowColor);
    lightGradient.addColorStop(1, 'transparent');
    context.globalAlpha = 0.3 + flickerNorm * 0.15;
    context.fillStyle = lightGradient;
    context.beginPath();
    context.arc(fx, fy - 15, lightRadius, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;

    // Fire logs — sized to match the flames.
    const logLength = config.fireLogLength;
    const logWidth = config.fireLogWidth;
    context.strokeStyle = '#2a1a0a';
    context.lineWidth = logWidth;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(fx - logLength / 2, fy + 5);
    context.lineTo(fx + logLength / 2, fy - 3);
    context.stroke();
    context.beginPath();
    context.moveTo(fx - logLength / 2 + 2, fy - 3);
    context.lineTo(fx + logLength / 2 - 2, fy + 5);
    context.stroke();

    // Dancing flame layers — each with independent, pronounced motion.
    const flameLayers = [
      { color: config.fireOuterColor, w: config.fireBaseWidth, h: config.fireBaseHeight, speed: 1.0, alpha: 0.65, amp: 0.35 },
      { color: config.fireMidColor, w: config.fireBaseWidth * 0.75, h: config.fireBaseHeight * 0.85, speed: 1.4, alpha: 0.75, amp: 0.4 },
      { color: config.fireInnerColor, w: config.fireBaseWidth * 0.5, h: config.fireBaseHeight * 0.65, speed: 1.8, alpha: 0.85, amp: 0.45 },
      { color: config.fireCoreColor, w: config.fireBaseWidth * 0.28, h: config.fireBaseHeight * 0.45, speed: 2.3, alpha: 1.0, amp: 0.5 },
    ];

    for (let i = 0; i < flameLayers.length; i++) {
      const layer = flameLayers[i];
      const phase = i * 1.7;
      const osc1 = Math.sin(t * config.fireFlickerSpeed * layer.speed + phase);
      const osc2 = Math.sin(t * config.fireFlickerSpeed * layer.speed * 1.3 + phase * 2.1);
      const osc3 = Math.sin(t * config.fireFlickerSpeed * layer.speed * 0.7 + phase * 0.5);

      const fw = layer.w * (1 + osc1 * layer.amp);
      const fh = layer.h * (1 + osc2 * layer.amp * 1.2);
      const sway = osc3 * 8;
      const lean = osc1 * 4;

      context.globalAlpha = layer.alpha;
      context.fillStyle = layer.color;
      context.beginPath();
      context.moveTo(fx - fw / 2 + sway * 0.2, fy);
      context.quadraticCurveTo(
        fx - fw / 2 + sway + lean,
        fy - fh * 0.4,
        fx + sway + lean * 1.5,
        fy - fh,
      );
      context.quadraticCurveTo(
        fx + fw / 2 + sway + lean,
        fy - fh * 0.4,
        fx + fw / 2 + sway * 0.2,
        fy,
      );
      context.closePath();
      context.fill();
    }
    context.globalAlpha = 1;

    // Embers rising.
    for (const e of state.embers) {
      const alpha = e.life / e.maxLife;
      context.globalAlpha = alpha * 0.9;
      context.fillStyle = config.emberColor;
      context.beginPath();
      context.arc(e.x, e.y, e.size, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = config.emberCoreColor;
      context.beginPath();
      context.arc(e.x, e.y, e.size * 0.5, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  /** Cel-shaded resting knight — flat tones, hard-edged shadows, dark outlines.
   *  Light source is the campfire at fireX (to the knight's right), so shadows
   *  fall on the left side and highlights face right toward the fire. */
  function drawKnight() {
    const kx = config.knightX * W;
    const ky = config.knightY * H;
    const s = config.knightScale * (H / 540);
    const p = playerConfig;
    const outline = p.bodyOutlineColor;

    context.save();
    context.translate(kx, ky);
    context.scale(s, s);

    // Ground shadow.
    context.fillStyle = 'rgba(0, 0, 0, 0.4)';
    context.beginPath();
    context.ellipse(0, 10, 26, 9, 0, 0, Math.PI * 2);
    context.fill();

    // ── Shield (off-hand, left side) — cel-shaded ──
    // Base.
    context.fillStyle = p.shieldColor;
    context.strokeStyle = outline;
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(-20, 0, 12, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    // Hard-edged shadow (bottom-left crescent — away from fire on the right).
    context.fillStyle = p.shieldShadowColor;
    context.beginPath();
    context.arc(-20, 0, 12, Math.PI * 0.5, Math.PI * 1.3);
    context.arc(-20, 0, 7, Math.PI * 1.3, Math.PI * 0.5, true);
    context.closePath();
    context.fill();
    // Gold rim.
    context.strokeStyle = p.shieldAccentColor;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(-20, 0, 12, 0, Math.PI * 2);
    context.stroke();
    // Boss (center).
    context.fillStyle = p.shieldBossColor;
    context.strokeStyle = outline;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(-20, 0, 5, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    // ── Body (torso) — cel-shaded ──
    // Base.
    context.fillStyle = p.bodyColor;
    context.strokeStyle = outline;
    context.lineWidth = 2.5;
    context.beginPath();
    context.ellipse(0, -12, 16, 20, -0.1, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    // Hard-edged shadow (left side — away from fire on the right).
    context.fillStyle = p.bodyShadowColor;
    context.beginPath();
    context.ellipse(-6, -12, 10, 20, -0.1, Math.PI * 0.5, Math.PI * 1.5);
    context.closePath();
    context.fill();
    // Highlight (top-right — facing the fire).
    context.fillStyle = p.bodyHighlightColor;
    context.beginPath();
    context.ellipse(6, -18, 6, 8, 0.3, 0, Math.PI * 2);
    context.fill();

    // ── Arms — cel-shaded simple limbs ──
    // Right arm (resting on knee) — shadow on left side (away from fire).
    context.strokeStyle = outline;
    context.lineWidth = 9;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(10, -18);
    context.quadraticCurveTo(18, -8, 14, 4);
    context.stroke();
    context.strokeStyle = p.bodyColor;
    context.lineWidth = 6;
    context.beginPath();
    context.moveTo(10, -18);
    context.quadraticCurveTo(18, -8, 14, 4);
    context.stroke();
    // Arm shadow (left/inner side).
    context.strokeStyle = p.bodyShadowColor;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(8, -16);
    context.quadraticCurveTo(15, -7, 11, 3);
    context.stroke();

    // Left arm (holding shield).
    context.strokeStyle = outline;
    context.lineWidth = 9;
    context.beginPath();
    context.moveTo(-10, -18);
    context.quadraticCurveTo(-18, -8, -20, 0);
    context.stroke();
    context.strokeStyle = p.bodyColor;
    context.lineWidth = 6;
    context.beginPath();
    context.moveTo(-10, -18);
    context.quadraticCurveTo(-18, -8, -20, 0);
    context.stroke();

    // ── Helmet — cel-shaded ──
    // Base.
    context.fillStyle = p.helmetColor;
    context.strokeStyle = outline;
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(2, -34, 11, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    // Hard-edged shadow (bottom-left — away from fire on the right).
    context.fillStyle = p.helmetShadowColor;
    context.beginPath();
    context.arc(2, -34, 11, Math.PI * 0.4, Math.PI * 1.2);
    context.arc(2, -34, 6, Math.PI * 1.2, Math.PI * 0.4, true);
    context.closePath();
    context.fill();
    // Highlight (top-right — facing the fire).
    context.fillStyle = p.helmetHighlightColor;
    context.beginPath();
    context.arc(6, -38, 4, 0, Math.PI * 2);
    context.fill();
    // Gold rim.
    context.strokeStyle = p.accentColor;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(2, -34, 11, 0, Math.PI * 2);
    context.stroke();
    // Visor slit.
    context.fillStyle = p.visorColor;
    context.fillRect(7, -36, 5, 4);
    // Gold plume.
    context.fillStyle = p.accentColor;
    context.strokeStyle = outline;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(2, -45);
    context.quadraticCurveTo(-3, -52, -8, -47);
    context.quadraticCurveTo(-3, -45, 2, -45);
    context.closePath();
    context.fill();
    context.stroke();

    context.restore();
  }

  /** Draw a weapon lying on the ground using its look data. */
  function drawWeaponOnGround(x, y, rotation, look) {
    context.save();
    context.translate(x, y);
    context.rotate(rotation);
    context.scale(config.weaponScale * (H / 540), config.weaponScale * (H / 540));

    // Ground shadow.
    context.fillStyle = 'rgba(0, 0, 0, 0.3)';
    context.beginPath();
    context.ellipse(0, 4, 20, 4, 0, 0, Math.PI * 2);
    context.fill();

    const wood = look.color || '#d8c9a3';
    const metal = look.accentColor || '#6b6b6b';
    const string = look.stringColor || '#e8e4d8';

    if (look.shape === 'crossbow') {
      context.fillStyle = wood;
      context.fillRect(-18, -3, 36, 6);
      context.strokeStyle = metal;
      context.lineWidth = 2.5;
      context.beginPath();
      context.moveTo(12, -10);
      context.quadraticCurveTo(20, 0, 12, 10);
      context.stroke();
      context.strokeStyle = string;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(12, -10);
      context.lineTo(4, 0);
      context.lineTo(12, 10);
      context.stroke();
      context.strokeStyle = metal;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(4, 0);
      context.lineTo(24, 0);
      context.stroke();
    } else if (look.shape === 'longbow') {
      context.strokeStyle = wood;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-8, -16);
      context.quadraticCurveTo(16, 0, -8, 16);
      context.stroke();
      context.strokeStyle = string;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(-8, -16);
      context.lineTo(-14, 0);
      context.lineTo(-8, 16);
      context.stroke();
      context.strokeStyle = metal;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(-14, 0);
      context.lineTo(14, 0);
      context.stroke();
      context.fillStyle = metal;
      context.beginPath();
      context.moveTo(18, 0);
      context.lineTo(12, -3);
      context.lineTo(12, 3);
      context.closePath();
      context.fill();
    } else {
      context.strokeStyle = look.color || '#f5f5f5';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-16, 0);
      context.lineTo(16, 0);
      context.stroke();
      context.strokeStyle = look.accentColor || '#c9a227';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-10, -5);
      context.lineTo(-10, 5);
      context.stroke();
    }

    context.restore();
  }

  /** Weapons lying on the ground near the knight (only unlocked ones). */
  function drawWeaponsOnGround() {
    const unlocked = getUnlockedWeapons ? getUnlockedWeapons() : ['crossbow'];
    const weapons = weaponData && weaponData.weapons ? weaponData.weapons : {};
    const groundY = config.weaponGroundY * H;
    const startX = config.weaponStartX * W;
    const spacing = config.weaponSpacing * W;

    let index = 0;
    for (const id of unlocked) {
      const def = weapons[id];
      if (!def || !def.look) continue;
      if (id.includes('sunfire') || id.includes('impaler')) continue;
      const x = startX + index * spacing;
      const rotation = (index % 2 === 0 ? -0.3 : 0.25) + Math.sin(index * 3.7) * 0.1;
      drawWeaponOnGround(x, groundY + (index % 2) * 6, rotation, def.look);
      index++;
      if (index >= 4) break;
    }
  }

  /** Cel-shaded spectral wolf howling toward the moon. Uses an offscreen canvas
   *  for uniform transparency — overlapping shapes drawn with globalAlpha on the
   *  main canvas cause alpha to compound at overlaps, creating visible edges. */
  function drawWolf() {
    const wx = config.wolfX * W;
    const wy = config.wolfY * H;
    const s = config.wolfScale * (H / 540);
    const outline = config.wolfOutlineColor;

    const oscillation = 0.5 + 0.5 * Math.sin(state.time * config.wolfOscillationSpeed);
    const opacity = config.wolfOpacityMin
      + (config.wolfOpacityMax - config.wolfOpacityMin) * oscillation;

    // Draw the glow on the main canvas (soft gradient, no edge artifacts).
    context.save();
    context.translate(wx, wy);
    context.scale(s, s);
    context.globalAlpha = opacity * 0.6;
    const glow = context.createRadialGradient(0, -20, 5, 0, -20, 60);
    glow.addColorStop(0, config.wolfGlowColor);
    glow.addColorStop(1, 'transparent');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(0, -20, 60, 0, Math.PI * 2);
    context.fill();
    context.restore();
    context.globalAlpha = 1;

    // Draw the wolf body on the offscreen canvas at full opacity.
    wolfContext.clearRect(0, 0, W, H);
    wolfContext.save();
    wolfContext.translate(wx, wy);
    wolfContext.scale(s, s);

    // ── Legs first — body will cover their tops for a seamless connection ──
    const legPositions = [[-18, -6], [-8, -6], [10, -6], [18, -6]];
    for (const [lx, ly] of legPositions) {
      wolfContext.fillStyle = config.wolfColor;
      wolfContext.strokeStyle = outline;
      wolfContext.lineWidth = 2;
      wolfContext.fillRect(lx, ly, 6, 24);
      wolfContext.strokeRect(lx, ly, 6, 24);
      // Leg shadow.
      wolfContext.fillStyle = config.wolfShadowColor;
      wolfContext.fillRect(lx + 4, ly, 2, 24);
      // Paw.
      wolfContext.fillStyle = config.wolfColor;
      wolfContext.strokeStyle = outline;
      wolfContext.lineWidth = 1.5;
      wolfContext.beginPath();
      wolfContext.ellipse(lx + 3, ly + 24, 4, 2, 0, 0, Math.PI * 2);
      wolfContext.fill();
      wolfContext.stroke();
    }

    // ── Body — drawn on top of legs to cover their tops ──
    wolfContext.fillStyle = config.wolfColor;
    wolfContext.strokeStyle = outline;
    wolfContext.lineWidth = 2.5;
    wolfContext.beginPath();
    wolfContext.ellipse(0, -12, 24, 11, -0.15, 0, Math.PI * 2);
    wolfContext.fill();
    wolfContext.stroke();
    // Hard-edged shadow (right side — fire is on the left).
    wolfContext.fillStyle = config.wolfShadowColor;
    wolfContext.beginPath();
    wolfContext.ellipse(8, -12, 16, 11, -0.15, -Math.PI * 0.5, Math.PI * 0.5);
    wolfContext.closePath();
    wolfContext.fill();
    // Highlight (top-left — facing the fire).
    wolfContext.fillStyle = config.wolfHighlightColor;
    wolfContext.beginPath();
    wolfContext.ellipse(-6, -18, 12, 3, -0.15, 0, Math.PI * 2);
    wolfContext.fill();

    // ── Tail — drawn after body, before neck/head ──
    wolfContext.fillStyle = config.wolfColor;
    wolfContext.strokeStyle = outline;
    wolfContext.lineWidth = 2;
    wolfContext.beginPath();
    wolfContext.moveTo(-22, -14);
    wolfContext.quadraticCurveTo(-36, -8, -34, 8);
    wolfContext.quadraticCurveTo(-30, 12, -26, 6);
    wolfContext.quadraticCurveTo(-24, -2, -22, -6);
    wolfContext.closePath();
    wolfContext.fill();
    wolfContext.stroke();
    // Tail shadow.
    wolfContext.fillStyle = config.wolfShadowColor;
    wolfContext.beginPath();
    wolfContext.moveTo(-24, -10);
    wolfContext.quadraticCurveTo(-32, -4, -30, 6);
    wolfContext.quadraticCurveTo(-28, 8, -26, 4);
    wolfContext.closePath();
    wolfContext.fill();

    // ── Neck — extended upward toward the moon ──
    wolfContext.fillStyle = config.wolfColor;
    wolfContext.strokeStyle = outline;
    wolfContext.lineWidth = 2.5;
    wolfContext.beginPath();
    wolfContext.moveTo(16, -18);
    wolfContext.lineTo(24, -36);
    wolfContext.lineTo(32, -32);
    wolfContext.lineTo(24, -14);
    wolfContext.closePath();
    wolfContext.fill();
    wolfContext.stroke();
    // Neck shadow.
    wolfContext.fillStyle = config.wolfShadowColor;
    wolfContext.beginPath();
    wolfContext.moveTo(20, -16);
    wolfContext.lineTo(26, -34);
    wolfContext.lineTo(30, -32);
    wolfContext.lineTo(24, -14);
    wolfContext.closePath();
    wolfContext.fill();

    // ── Head — tilted up, howling pose ──
    wolfContext.save();
    wolfContext.translate(28, -38);
    wolfContext.rotate(-0.5); // tilt up ~30 degrees

    // Head base.
    wolfContext.fillStyle = config.wolfColor;
    wolfContext.strokeStyle = outline;
    wolfContext.lineWidth = 2.5;
    wolfContext.beginPath();
    wolfContext.ellipse(0, 0, 10, 8, 0, 0, Math.PI * 2);
    wolfContext.fill();
    wolfContext.stroke();
    // Head shadow.
    wolfContext.fillStyle = config.wolfShadowColor;
    wolfContext.beginPath();
    wolfContext.ellipse(0, 0, 10, 8, 0, -Math.PI * 0.3, Math.PI * 0.5);
    wolfContext.ellipse(0, 0, 6, 5, 0, Math.PI * 0.5, -Math.PI * 0.3, true);
    wolfContext.closePath();
    wolfContext.fill();

    // Snout — pointing up (howling).
    wolfContext.fillStyle = config.wolfColor;
    wolfContext.strokeStyle = outline;
    wolfContext.lineWidth = 2;
    wolfContext.beginPath();
    wolfContext.moveTo(6, -4);
    wolfContext.lineTo(18, -10);
    wolfContext.lineTo(18, -4);
    wolfContext.lineTo(6, 2);
    wolfContext.closePath();
    wolfContext.fill();
    wolfContext.stroke();
    // Open mouth (howling).
    wolfContext.fillStyle = outline;
    wolfContext.beginPath();
    wolfContext.moveTo(14, -8);
    wolfContext.lineTo(18, -10);
    wolfContext.lineTo(18, -4);
    wolfContext.closePath();
    wolfContext.fill();
    // Nose tip.
    wolfContext.fillStyle = outline;
    wolfContext.beginPath();
    wolfContext.arc(18, -7, 2, 0, Math.PI * 2);
    wolfContext.fill();

    // Ears — flattened back (howling pose).
    wolfContext.fillStyle = config.wolfColor;
    wolfContext.strokeStyle = outline;
    wolfContext.lineWidth = 2;
    wolfContext.beginPath();
    wolfContext.moveTo(-6, -6);
    wolfContext.lineTo(-10, -14);
    wolfContext.lineTo(-2, -8);
    wolfContext.closePath();
    wolfContext.fill();
    wolfContext.stroke();
    wolfContext.beginPath();
    wolfContext.moveTo(0, -8);
    wolfContext.lineTo(-2, -16);
    wolfContext.lineTo(4, -8);
    wolfContext.closePath();
    wolfContext.fill();
    wolfContext.stroke();

    // Glowing eye.
    wolfContext.fillStyle = config.wolfGlowColor;
    wolfContext.beginPath();
    wolfContext.arc(4, -2, 2, 0, Math.PI * 2);
    wolfContext.fill();

    wolfContext.restore();
    wolfContext.restore();

    // Composite the offscreen wolf onto the main canvas with uniform opacity.
    context.save();
    context.globalAlpha = opacity;
    context.drawImage(wolfCanvas, 0, 0);
    context.restore();
    context.globalAlpha = 1;
  }

  /** Dark vignette around the edges for atmospheric depth. */
  function drawVignette() {
    const gradient = context.createRadialGradient(
      W / 2, H / 2, H * 0.3,
      W / 2, H / 2, H * 0.9,
    );
    gradient.addColorStop(0, 'transparent');
    gradient.addColorStop(1, config.vignetteColor);
    context.globalAlpha = config.vignetteStrength;
    context.fillStyle = gradient;
    context.fillRect(0, 0, W, H);
    context.globalAlpha = 1;
  }

  /** Render a single frame. */
  function render() {
    context.clearRect(0, 0, W, H);
    drawSky();
    drawShootingStar();
    drawMountains();
    drawTrees();
    drawChurch();
    drawGround();
    drawRocks();
    drawBushes();
    drawCampfire();
    drawWeaponsOnGround();
    drawKnight();
    drawWolf();
    drawVignette();
  }

  /** @param {number} now high-resolution timestamp */
  function tick(now) {
    if (!state.running) return;
    const dt = Math.min((now - state.lastTime) / 1000, 0.05);
    state.lastTime = now;
    state.time += dt;

    spawnEmbers(dt);
    updateEmbers(dt);
    updateShootingStar(dt);
    render();

    state.frameId = requestAnimationFrame(tick);
  }

  return {
    /** Start showing and animating the scene. */
    show() {
      if (state.visible) return;
      state.visible = true;
      canvas.style.display = 'block';
      if (!state.running) {
        state.running = true;
        state.lastTime = performance.now();
        state.frameId = requestAnimationFrame(tick);
      }
    },
    /** Hide the scene and pause the animation loop. */
    hide() {
      state.visible = false;
      canvas.style.display = 'none';
      state.running = false;
      if (state.frameId !== null) {
        cancelAnimationFrame(state.frameId);
        state.frameId = null;
      }
    },
    /** @returns {boolean} whether the scene is currently visible */
    isVisible() {
      return state.visible;
    },
    /** Stop the loop and release resources. */
    destroy() {
      this.hide();
      state.embers = [];
      state.stars = [];
    },
  };
}
