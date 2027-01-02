# AGENTS.md

Instructions for the coding agent (Vibe Code) for developing **Steel & Swarm**: a Bullet Heaven (survivors-like) game in pure HTML/JavaScript, fully offline, medieval themed, with a knight as the protagonist.

## Project Overview

- **Genre**: Bullet Heaven (like Vampire Survivors), top-down view, waves of increasingly numerous enemies.
- **Technology**: HTML5 + vanilla JavaScript (ES modules) + Canvas 2D. No framework required. No external dependencies.
- **Fully offline**: zero network requests, zero CDNs, zero external fonts. Everything (code, assets, saves) must work by opening `offline.html` locally, without a server. `index.html` is the ES-module version for HTTP serving and redirects to the standalone build on `file://`.
- **Assets**: sprites and audio generated procedurally (canvas drawing / Web Audio API) or minimal local files. No assets downloaded from the internet.
- **Tooling**: Python and Node.js are optional development/build tools only; neither is required to play or included as a runtime dependency.

## Mandatory web guidance

- Always load and apply the `modern-web-guidance` skill (`/modern-web-guidance`) before HTML, CSS, or client-side JavaScript work. Prefer native platform APIs, Baseline support with fallbacks, accessibility, performance, and security; avoid unnecessary dependencies.

## Project Structure

```
/
├── index.html             # ES-module entry page; redirects to offline.html on file://
├── offline.html           # standalone file:// build (regenerate after changes!)
├── README.md
├── css/
│   └── style.css
├── js/
│   ├── main.js            # data loading and application entry point
│   ├── core/
│   │   ├── engine.js      # loop, deltaTime
│   │   ├── input.js       # keyboard + mouse + touch
│   │   ├── save.js        # localStorage (coins, unlocks, meta-progression)
│   │   ├── spatialHash.js # broad-phase collision grid
│   │   └── audio.js       # procedural Web Audio sound effects (game.json "audio")
│   ├── game/
│   │   ├── arena.js
│   │   ├── combat.js      # shared dodge, critical, damage and chain rules
│   │   ├── enemies.js     # enemy pool, spawning, AI, bosses
│   │   ├── effects.js     # pooled lightning and critical-hit visuals
│   │   ├── pickups.js     # XP pickups
│   │   ├── player.js      # knight: movement, stats, healing
│   │   ├── progression.js # XP and level progression
│   │   ├── projectiles.js # primary projectile pool and collisions
│   │   ├── score.js
│   │   ├── stats.js       # run-stat formatting and upgrade previews
│   │   ├── secondaryWeapons.js # Aura Field and Twin Shot
│   │   ├── session.js     # complete run loop and reward flow
│   │   ├── shop.js        # meta-progression shop
│   │   ├── upgrades.js    # in-run upgrades and secondary sync
│   │   ├── waves.js       # waves and boss progression
│   │   └── weapons.js     # primary weapons and fusions
│   ├── ui/
│   │   ├── forge.js       # in-run weapon fusion UI
│   │   ├── hud.js         # HP, XP, wave, weapons and score HUD
│   │   ├── menus.js       # level-up, secondary choice and game-over dialogs
│   │   ├── options.js     # JSON save import/export
│   │   ├── stats.js       # run statistics dialog
│   │   └── shopUI.js      # shop UI between runs
│   └── data/
│       ├── enemies.json
│       ├── game.json
│       ├── progression.json
│       ├── secondaryWeapons.json
│       ├── shop.json
│       ├── waves.json
│       └── weapons.json
├── tools/
│   ├── build_offline.py   # regenerates offline.html (optional build tooling)
│   └── offline-init.js    # standalone bootstrap inlined into offline.html
└── AGENTS.md
```

## Gameplay Mechanics (functional requirements)

### Core loop
1. The knight moves (WASD/arrows), attacks are automatic or on cooldown.
2. Enemies arrive in waves; killing them yields XP and coins.
3. Level up → choose between 3 random upgrades (in-run).
4. The run ends on death; the score is converted into coins (formula: `coins = floor(score / 100) + wave bonus`).
5. Coins are spent in the shop for the next run.

### Weapon system
- Each weapon has: level (1-5), stats (damage, rate, area, projectiles), and fusion slots.
- **In-run fusion**: fusing 2 weapons (or weapon + secondary upgrade) unlocks an evolved power or a permanent secondary upgrade for the run. Fusion is irreversible and consumes the components.
- Fusion recipes are defined in `data/weapons.json` (clear data/logic separation).
- **Secondary weapons**: after a boss defeat the player can acquire one secondary weapon per run. `secondaryWeapons.js` implements Aura Field and Twin Shot; their balance and visuals are configured in `data/secondaryWeapons.json`.
- **Secondary levels**: the acquired weapon has run-scoped levels 1-5. Every `leveling.bossDefeatsPerLevel` boss defeats (default 2) grants one level up to `leveling.maxLevel`; per-level stat changes come from each weapon's `levelScaling`. Levels reset each run and never touch the save schema.
- Weapon-targeted upgrades (`damage`, `haste`, `piercing`) also apply to secondary weapons. Upgrades owned before acquisition are reapplied when the weapon is acquired, and fusion/consumption must not duplicate or leave stale secondary bonuses. Aura Field haste modifies `tickRate`; Twin Shot supports projectile piercing. Aura Field already hits every enemy in its radius, so piercing is not applicable to it.
- Chain Lightning, critical hits, and healing use pooled canvas effects. Critical chain arcs use the critical palette and a `CRIT` marker; healing shows a rising red heart; successful dodges show a rising `DODGE` marker and grant brief invincibility. Timing, colors, and pool size are configured in `data/game.json` under `effects`.

### Weapon roster (locked design decisions)

- Primaries (4): `crossbow` (starting), `longbow`, `longsword` (melee arc
  slash), `war_mace` (AoE slam with brief stun).
- Unique fusions, no shared fusion upgrades: crossbow + `haste` →
  `sunfire_crossbow`; longbow + `piercing` → `impaler_longbow`; longsword +
  `cleave` (new upgrade, arc width) → `executioner's_edge`; war_mace +
  `quake` (new upgrade, slam radius) → `judgment`.
- Secondaries (4): `aura_field`, `twin_shot`, `divine_smite` (periodic holy
  bolt at the toughest nearby enemy), `spirit_wolf` (spectral wolf that
  chases and bites nearby enemies).
- Evolutions (evolved primary + secondary at level 5): 16 total, defined
  data-driven in `data/secondaryWeapons.json` under `evolutions`:
  - impaler_longbow + twin_shot → Impaler Crossfire
  - sunfire_crossbow + twin_shot → Sunfire Barrage
  - impaler_longbow + aura_field → Impaler Aura Trail
  - sunfire_crossbow + aura_field → Sunfire Aura Trail
  - sunfire_crossbow + divine_smite → Sunfire Smite
  - impaler_longbow + divine_smite → Judgment of the Order
  - sunfire_crossbow + spirit_wolf → Cinder Pack
  - impaler_longbow + spirit_wolf → White Stag Hunt
  - executioner's_edge + spirit_wolf → Bloodbound Hunt
  - judgment + divine_smite → Divine Judgment
  - executioner's_edge + aura_field → Butcher's Field
  - executioner's_edge + twin_shot → Bloodletting Volley
  - executioner's_edge + divine_smite → Holy Execution
  - judgment + aura_field → Seismic Field
  - judgment + twin_shot → Concussive Volley
  - judgment + spirit_wolf → Earthshaker Pack

### Meta-progression shop (persistent)
- Persistence in `localStorage` with a prefixed key (`steel_swarm_save_v1`) and versioned schema.
- The shop sells: new unlockable starting weapons, permanent stats (HP, speed, magnetism, luck), starting upgrades.
- Starting upgrades may be marked `shopOnly` in `progression.json`; they are applied from shop purchases but excluded from random level-up choices. Critical Foundation is a five-level shop upgrade that raises base critical chance from 1% to 10%.
- There must be a "Reset data" button in the menu with confirmation.

### Enemies and waves
- 3 enemy types with distinct behaviors: `rusher` (fast chaser), `tank` (slow, high HP, high contact damage), `ranged` (keeps distance, shoots pooled projectiles).
- Mixed wave spawning: types are distributed by weight with wave-based unlock thresholds, configured in `enemies.json` under `spawning.typeWeights`.
- Chests spawn on the ground every 2-3 waves, containing heal or XP pickups (configured in `enemies.json` under `chests`). XP chests grant 10% of the XP needed for the next level, with a flat minimum. A ranged enemy's projectiles have a configurable chance to vanish when it dies (`clearOnDeathChance`, 50% for ranged).
- A boss appears every wave.
- Difficulty scales with survival time.

## Technical Constraints

- **No frameworks**: vanilla JS with ES modules. Use `type="module"` in `index.html`.
- **No network**: never import anything from a CDN. If a library is needed, either implement it by hand or ask.
- **Performance**: 60fps target with 500+ entities on screen. Use object pooling for projectiles and enemies, avoid allocations in the game loop, use spatial hashing for collisions.
- **Resolution**: responsive canvas, fixed logical resolution (e.g. 960x540) with CSS scaling.
- **Saves**: localStorage only, wrapped in try/catch for private browsing mode. No data sent online.
- **Compatibility**: recent Chrome/Edge/Firefox. `file://` must work (note: ES modules work on file:// only if the browser allows it; alternatively provide a single-file build fallback).

## Code Conventions

- Language: identifiers in English, comments in English.
- One module = one responsibility. No global variables; communicate through explicit imports.
- No implicit magic: key numeric constants (speed, damage, spawn rate) go in the JSON files in `data/`, not hard-coded in logic.
- Pure functions where possible for balance/stats, so they are testable.
- JSDoc comment on the exported functions of each module.

### Visual style: cel-shading (M8)

- All characters, enemies, and game elements are drawn procedurally with a
  cel-shaded look: flat base tones, hard-edged two-tone shadows (crisp edges,
  no gradients or soft alpha blends), and dark outlines.
- Tunable colors live in `js/data/*.json` (`outlineColor`, `shadowColor`,
  `highlightColor`, and the player palette in `game.json`); keep visual
  values in the data files, not hard-coded in draw logic.
- Data-driven visual fields: `look` and `projectileShape` in `weapons.json`,
  `skin` plus per-type `outlineColor`/`shadowColor` in `enemies.json`.
- Projectile visuals are shared: `drawProjectileShapes` in
  `js/game/projectiles.js` is used by both primary weapons and secondary
  weapons (Twin Shot) — do not duplicate projectile drawing code.

## offline.html Build Process (MANDATORY)

**`offline.html` is a standalone single-file build** that works on `file://` protocol. It MUST be regenerated **after EVERY change** to any JS module or JSON data file.

### What is offline.html?
- A single HTML file with all CSS, JavaScript modules, and JSON data inlined
- No ES modules, no imports/exports - everything is in one `<script>` block
- Works by double-clicking the file (file:// protocol)

### How to regenerate offline.html:

Run the automated build (Python is optional build tooling only):

```
python tools/build_offline.py
```

The script inlines `index.html`, `css/style.css`, all `js/data/*.json` files,
and every module in `js/core/`, `js/game/`, and `js/ui/` (imports/exports
stripped, in dependency order) followed by the standalone bootstrap from
`tools/offline-init.js`, then verifies the result contains no `import`/`export`
statements and balanced script tags. The manual steps below describe what the
script does if it ever needs to be reproduced by hand:

1. Preserve the standalone HTML/CSS template and the `// ---- Main Initialization ----` block. Do not replace the offline initialization with `js/main.js`: that entry point uses `fetch` and `import.meta.url`.
2. Inline the current `index.html` markup and `css/style.css`, removing the module script and the `file://` redirect.
3. Inline every JSON file as constants: `gameConfig`, `weaponConfig`, `enemyConfig`, `progressionConfig`, `waveConfig`, `shopConfig`, and `secondaryWeaponConfig`.
4. Inline all modules from `js/core/`, `js/game/`, and `js/ui/` inside the existing IIFE, removing import/export statements. Include `secondaryWeapons.js` and keep initialization after all declarations.
5. Preserve the offline initialization and pass `secondaryWeaponData: secondaryWeaponConfig` to `createSession`.
6. Write the result to `offline.html`. Python or Node may be used as optional build tooling, but neither is a runtime requirement.

### When to regenerate:
- After modifying ANY file in `js/` (core, game, ui)
- After modifying ANY file in `js/data/`
- After modifying `index.html` or `css/style.css`
- Before committing changes

### Verification:
- Check that `offline.html` contains no `import` or `export` statements
- Check that it has proper `<script>` and `</script>` tags
- Check that inline modules and JSON data match their source files
- Start `offline.html` directly in a browser (file:// protocol) and verify the run starts without console errors

## Agent Workflow

1. Before adding a new feature, read this file and the relevant files in `js/data/`.
2. Develop vertically: every completed feature must be playable (movement → attack → enemies → XP → level up → fusion → death → coins → shop).
3. Save schema: additive changes (new fields with default values that old
   saves can omit) do NOT require a version bump — keep
   `steel_swarm_save_v1` and make the loader fill defaults for missing
   fields. Only breaking changes (renamed/removed/altered existing fields)
   require bumping the version (e.g. `steel_swarm_save_v2`) and writing a
   migration.
4. After each change, verify manually: serve `index.html` over HTTP, start a 2-minute run, die, and check that coins accumulate and the shop works. Also open `offline.html` directly for the standalone build.
5. **MANDATORY: Regenerate `offline.html` after every change to JS modules, JSON data, `index.html`, or `css/style.css`.**
6. For weapon changes, test boss defeat → secondary weapon choice → active weapon behavior and upgrade effects.
7. Do not introduce external dependencies without asking.
8. Prioritize gameplay bugs (collisions, saves, balance) over refactoring or graphics.

## Development Milestones

Completed: M1-M8 (core game, polish, enemy variety, and graphics polish).

1. **M1-M5 - Core game**: done.
2. **M6 - Polish**: done. Bosses, procedural sound effects and music, visual
   effects, menus, and effects/music volume controls are implemented.
3. **M7 - Enemy variety**: done. Rusher, tank, and ranged enemies include
   mixed wave spawning, pooled enemy projectiles, and chests.
4. **M8 - Graphics polish**: done. Character and slime sprites, weapon looks,
   movement animations, the animated menu scene, arena graphics, and the
   menu/UI/HUD restyle are implemented. No external assets.
5. **M9 - Worlds**: 4 unlockable worlds, each 15 waves with a strong final
   boss at wave 15; the next world unlocks on defeating that world's boss.
   The first clear should be a challenging but fair difficulty curve. After
   the first clear, unlock a "Never End" (endless) version of that world with
   infinitely scaling waves for high-score chasing. Add new save fields
   additively with defaults (highest world cleared, per-world best wave in
   normal and endless modes), keeping the save version at
   `steel_swarm_save_v1` (beta: no migration needed). Also requires a world
   selection UI, and `js/data/worlds.json`. When the shop is revised for the world
   system: (a) primary and secondary weapons become unlockable shop items
   gated behind world progression (planned unlockable: Longsword, War Mace,
   Divine Smite, Spirit Wolf); (b) shop upgrades are tiered by the highest
   world cleared — e.g. after clearing World 1, shop upgrades are capped at
   level 2 and some items stay locked until later worlds (exact caps and
   unlocks to be defined during balancing).
6. **M10 - Refactor & optimization**: cleanup, module boundaries, and
   performance work with identical behavior; no save schema changes.