# M9 + Weapon Roster Expansion — Session Plan

Source: original M9 prompt (weapon roster + worlds). Governing rules: `AGENTS.md`
is binding, including the "Weapon roster (locked design decisions)" section.

## Global rules for every sub-session

- Read `AGENTS.md` first and follow all its rules: vanilla JS ES modules,
  stats in `js/data/*.json`, no external dependencies, vertical playable slices,
  manual verification.
- **Regenerate `offline.html` via `python tools/build_offline.py` after EVERY
  change** to JS modules, JSON data, `index.html`, or `css/style.css`.
- Balance numbers stay in JSON and can be tuned later.
- Save schema: additive changes only, keep `steel_swarm_save_v1`, loader fills
  defaults for missing fields.
- Each sub-session must end with: `offline.html` regenerated, `index.html`
  (HTTP) and `offline.html` (file://) verified to run without console errors.

## Sub-sessions

| ID | Title | Depends on | Main files |
|----|-------|-----------|------------|
| S1 | Weapon-targeted upgrades: cleave, quake + `appliesTo` | — | `js/data/progression.json`, `js/game/upgrades.js`, `js/ui/menus.js` |
| S2 | New primaries: longsword, war_mace + fusions | S1 | `js/game/weapons.js`, `js/data/weapons.json` |
| S3 | New secondaries: divine_smite, spirit_wolf | — | `js/game/secondaryWeapons.js`, `js/data/secondaryWeapons.json` |
| S4 | 6 new evolution combos | S2, S3 | `js/game/evolutions.js`, `js/game/weapons.js`, `js/game/secondaryWeapons.js`, `js/ui/forge.js`, data files |
| S5 | Worlds system (M9 core) | — | `js/data/worlds.json` (new), `js/core/save.js`, `js/game/waves.js`, `js/game/session.js`, `js/ui/menus.js`, `js/main.js` |
| S6 | Shop revision for worlds | S2, S3, S5 | `js/data/shop.json`, `js/game/shop.js`, `js/ui/shopUI.js` |

### Recommended order

`S1 → S2 → S3 → S4 → S5 → S6`, then a final verification pass.

S1–S3 touch disjoint files and *could* run in parallel in separate worktrees,
but sequential execution is safer: shared touchpoints (`menus.js`,
`offline.html`, git merges) make parallelization more trouble than it's worth
at this stage. S5 is independent of S1–S4 code-wise but also touches
`menus.js`, so keep it sequential too. Revisit parallelism only if sessions
become a bottleneck.

---

## S1 — Weapon-targeted upgrades: cleave, quake + `appliesTo`

Self-contained prompt:

> Read AGENTS.md first and follow all its rules. This is a Steel & Swarm
> subtask: add two new weapon-targeted upgrades.
>
> In `js/data/progression.json` add:
> - "cleave": name "Cleave", target "weapon", stat arc/area, multiply 1.2,
>   maxLevel 5. Only appears when the player owns the longsword.
> - "quake": name "Quake", target "weapon", stat area/radius, multiply 1.2,
>   maxLevel 5. Only appears when the player owns the war_mace.
>
> Implement an optional `appliesTo` (weapon id) restriction field so these
> upgrades only show up for the owning weapon and never apply to secondaries.
> Enforce it both when filtering level-up choices (`js/ui/menus.js`) and when
> applying stats (`js/game/upgrades.js`). Existing weapon-targeted upgrades
> (`damage`, `haste`, `piercing`) must keep working and still apply to
> secondaries as before.
>
> Regenerate `offline.html` after every change and verify both builds run
> without console errors.

## S2 — New primaries: longsword, war_mace + fusions

Self-contained prompt:

> Read AGENTS.md first and follow all its rules. This is a Steel & Swarm
> subtask: add two new primary weapons. Prerequisite S1 (cleave/quake
> upgrades with `appliesTo`) is already done.
>
> Roster rule: 4 primaries total. Existing crossbow and longbow with their
> fusions are unchanged.
>
> - NEW `longsword`: melee arc slash toward nearest enemy; short range, high
>   damage. Needs a new melee attack pattern in `js/game/weapons.js`.
>   Unique fusion: longsword + "cleave" → `executioner's_edge`
>   (arc ×1.8, small HP restore per enemy hit).
> - NEW `war_mace`: ground slam AoE around the knight with brief stun.
>   Unique fusion: war_mace + "quake" → `judgment` (radius +40%, stun +50%).
>
> All stats in `js/data/weapons.json` (look, projectileShape/melee shape,
> damage, rate, area, fusion recipes). Fusion recipes are data-driven;
> consumption of components follows the existing fusion flow in
> `js/ui/forge.js` — do not duplicate or break it. Reuse
> `drawProjectileShapes` in `js/game/projectiles.js` for shared visuals where
> applicable; melee arc VFX may live in `js/game/effects.js`.
>
> Regenerate `offline.html` after every change and verify both builds run
> without console errors. Manually test: acquire each weapon, use it,
> trigger its fusion.

## S3 — New secondaries: divine_smite, spirit_wolf

Self-contained prompt:
>
> Read AGENTS.md first and follow all its rules. This is a Steel & Swarm
> subtask: add two new secondary weapons. Roster rule: 4 secondaries total.
> Existing aura_field and twin_shot with their evolutions are unchanged.
>
> - NEW `divine_smite`: periodic holy bolt from the sky at the toughest
>   nearby enemy; can crit. Run-scoped levels 1-5 via boss defeats; levels
>   increase damage and strike speed.
> - NEW `spirit_wolf`: spectral wolf that chases and bites nearby enemies;
>   levels increase bite damage and attack speed.
>
> Implement in `js/game/secondaryWeapons.js`, stats in
> `js/data/secondaryWeapons.json`, following the existing Aura Field /
> Twin Shot pattern (acquisition after boss defeat, run-scoped levels via
> `leveling.bossDefeatsPerLevel`, `levelScaling` per level). Weapon-targeted
> upgrades must apply to them per existing rules; piercing is not applicable
> to AoE auras. Reuse pooled effects from `js/game/effects.js` for the holy
> bolt and wolf VFX; keep cel-shaded procedural drawing, no external assets.
>
> Regenerate `offline.html` after every change and verify both builds run
> without console errors. Manually test: boss defeat → secondary choice →
> acquire each new weapon → level it via boss defeats.

## S4 — 6 new evolution combos

Self-contained prompt:
>
> Read AGENTS.md first and follow all its rules. This is a Steel & Swarm
> subtask: add new evolutions (evolved primary + secondary at level 5).
> Prerequisites S2 and S3 are done; the existing 4 evolutions are unchanged.
>
> Add these unique combos:
> - sunfire_crossbow + divine_smite → "Hellfire Smite": bolt explodes on
>   impact, igniting enemies nearby.
> - impaler_longbow + divine_smite → "Judgment of the Order": bolt pierces
>   in a line, hitting all enemies.
> - sunfire_crossbow + spirit_wolf → "Cinder Pack": wolf bites ignite.
> - impaler_longbow + spirit_wolf → "White Stag Hunt": second spectral wolf.
> - executioner's_edge + spirit_wolf → "Bloodbound Hunt": dire wolf, bites
>   apply bleed and restore HP.
> - judgment + divine_smite → "Divine Judgment": slam calls a holy bolt on
>   each stunned enemy.
>
> Follow the existing evolution implementation (`js/game/evolutions.js`,
> `js/ui/forge.js`) and keep recipes data-driven in the JSON files. Status
> effects (ignite, bleed) should reuse the existing combat/effects infrastructure
> (`js/game/combat.js`, `js/game/effects.js`) rather than new parallel systems.
>
> Regenerate `offline.html` after every change and verify both builds run
> without console errors. Manually test each combo if feasible.

## S5 — Worlds system (M9 core)

Self-contained prompt:
>
> Read AGENTS.md first and follow all its rules. This is a Steel & Swarm
> subtask: implement M9 worlds.
>
> - 4 unlockable worlds, 15 waves each with a strong final boss at wave 15;
>   the next world unlocks on defeating that world's boss. First clear =
>   challenging but fair difficulty curve.
> - After first clear, unlock a "Never End" endless version of that world
>   with infinitely scaling waves (high-score chasing).
> - Save stays at `steel_swarm_save_v1` (beta): add new fields additively
>   with defaults (highest world cleared, per-world best wave in normal and
>   endless modes) — no version bump, no migration; the loader in
>   `js/core/save.js` fills defaults for old saves.
> - World selection UI in the main menu to choose among unlocked worlds.
> - New `js/data/worlds.json`: worlds differ by palette (arena/enemies),
>   enemy difficulty multipliers, and optionally music. Fully data-driven.
> - Integrate with existing waves/boss flow (`js/game/waves.js`,
>   `js/game/session.js`) without breaking the current single-world mode.
>
> Regenerate `offline.html` after every change and verify both builds run
> without console errors. Manually test: world selection, unlock flow,
> endless mode unlock after first clear, save persistence across reloads.

## S6 — Shop revision for worlds

Self-contained prompt:
>
> Read AGENTS.md first and follow all its rules. This is a Steel & Swarm
> subtask: revise the meta-progression shop for the world system.
> Prerequisites S2, S3, S5 are done.
>
> (a) Primary and secondary weapons become unlockable shop items gated behind
>     world progression (planned unlockable: longsword, war_mace, divine_smite,
>     spirit_wolf). Crossbow/longbow/aura_field/twin_shot stay as they are.
> (b) Shop upgrades are tiered by highest world cleared — e.g. after clearing
>     World 1, upgrades are capped at level 2 and some items stay locked until
>     later worlds. Exact caps and unlocks: use sensible defaults in
>     `js/data/shop.json` so they can be tuned during balancing later.
>
> Implement in `js/data/shop.json`, `js/game/shop.js`, `js/ui/shopUI.js`.
> Keep the existing save schema additive (`steel_swarm_save_v1`). Keep the
> "Reset data" button working.
>
> Regenerate `offline.html` after every change and verify both builds run
> without console errors. Manually test: purchase gating per world progress,
> tier caps, coin spending, reset data.

## Final verification (after all sub-sessions)

- Regenerate `offline.html` one last time.
- Serve `index.html` over HTTP: start a 2-minute run, die, check coins
  accumulate and the shop works.
- Open `offline.html` directly (file://): verify it runs without console errors.
- Test the full M9 loop: world select → clear world boss → next world unlock
  → Never End unlock → shop gating.
