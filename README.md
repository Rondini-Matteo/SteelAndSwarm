# Steel & Swarm

Offline medieval bullet-heaven built with HTML5, vanilla ES modules, and Canvas 2D.

## Scoring, coins, and run upgrades

The scoring values live in `js/data/game.json` under `scoring`. Waves are
1-based and `elapsed` is the unpaused run time in seconds.

```text
baseScore = kills * killPoints
          + floor(elapsed) * survivalPointsPerSecond
          + (wave - 1) * waveScoreBonus
score = floor(baseScore * scoreMultiplier)

coins earned at death = floor(score / coinDivisor)
                      + (wave - 1) * waveBonusPerWave
```

With the current data, the base formula is `kills * 10 + floor(elapsed) * 2 +
(wave - 1) * 25`, and the wave coin bonus is `(wave - 1) * 5`. The run is
finalized once when the player dies; the result is shown in the native game-over
dialog and the coins are saved immediately.

The level-up choices in `js/data/progression.json` also include:

- **War Chest**: multiplies the current run's score by 1.25 per level. The
  multiplier affects both the HUD score and the death coin conversion.
- **Armor Piercing**: adds one additional enemy hit per attack per level.
  Attacks track enemies already hit, so they cannot damage the same enemy
  repeatedly; each new hit consumes one pierce point.
- **Field Dressing**: enables passive healing. At level 1 it restores 1 HP every
  10 seconds; each additional level shortens the interval. Timing and healing
  amount are configured by `progression.json` under `healing`.

Late-game XP tuning is data-driven: `progression.json` configures `lateGrowth`
and `lateGrowthLevel`, while `waves.json` configures `xpMultiplierPerWave` and
`xpMultiplierStartWave`. The wave multiplier applies to normal enemy kills;
boss rewards remain unchanged.

## Options and combat upgrades

The main menu's **Options** dialog can export the persistent save as
`steel-swarm-save.json` and import a previously exported JSON save. Invalid or
unsupported files are rejected without replacing the current save.

The level-up pool also includes:

- **Chain Lightning**: primary hits arc to one additional nearby enemy per
  level, up to five jumps. Each jump deals 50% of the original hit's damage;
  range, damage multiplier, and jump cap are configured in `progression.json`.
- **Swift Evasion**: adds 10% dodge chance per level, starting at 0% and
  capped at 50%. Dodged contact damage does not reduce HP or trigger the
  invulnerability cooldown.
- **Critical Strike**: starts with a 1% critical chance and adds 10% per
  level, capped at 50%. Critical hits deal 2x damage to enemies, including
  primary, secondary, and chain-lightning damage.

Dodge and critical chance are visible in the run statistics dialog.

## Fusion and Forge

- **Crossbow + Quick Draw** evolves into the triple-shot Sunfire Crossbow.
- **Longbow + Armor Piercing** evolves into the Impaler Longbow, with 60 base
  damage and 6 base pierce, firing a cross pattern of four arrows.
- **Longsword + Cleave** evolves into the Executioner's Edge, a wide arc slash
  that restores HP per enemy hit.
- **War Mace + Quake** evolves into Judgment, a massive ground slam with a
  larger radius, longer stun, and a good chance to disperse enemy projectiles.

Other owned weapon upgrades are reapplied after the evolution, and the consumed
component cannot be recovered.

The Forge shows all recipes in one scrollable view. Each recipe includes
reserved icon placeholders for the base weapon, required upgrade, and evolved
result, plus its status and Fuse button. During level-up, a **⚒** marker and
legend identify upgrades that can complete a fusion with the current weapon.

## Weapons and evolutions

All weapons and recipes are data-driven in `js/data/weapons.json` and
`js/data/secondaryWeapons.json`.

### Primary weapons

| Weapon | Obtained via | Description |
| --- | --- | --- |
| Crossbow | Starting weapon | Fast single-bolt shots at the nearest enemy. |
| Longbow | Shop unlock | Slower, harder-hitting arrows with one base pierce. |
| Longsword | Shop unlock | Melee arc slash toward the nearest enemy. Short range, high damage. |
| War Mace | Shop unlock | Ground slam AoE around the knight with a brief stun; may disperse enemy projectiles. |
| Sunfire Crossbow | Crossbow + Quick Draw fusion | Triple-shot evolved crossbow with rapid fire. |
| Impaler Longbow | Longbow + Armor Piercing fusion | Double damage and massive piercing; fires a cross pattern of four arrows. |
| Executioner's Edge | Longsword + Cleave fusion | Wide arc slash that restores HP per enemy hit. |
| Judgment | War Mace + Quake fusion | Massive ground slam with a larger radius, longer stun, and a good chance to disperse enemy projectiles. |

### Secondary weapons

Acquired after a boss defeat (one per run), with run-scoped levels 1-5.

| Secondary | Description |
| --- | --- |
| Aura Field | Damages and ignites all enemies inside a circular field around the knight; higher levels increase damage, area, and tick speed. |
| Twin Shot | Fires parallel projectiles; each projectile's first hit restores HP. Higher levels increase damage, firing speed, and projectile count. |
| Divine Smite | Periodically calls holy bolts from the sky onto the toughest nearby enemies; bolts can critically hit. |
| Spirit Wolf | A spectral wolf chases and bites nearby enemies and periodically charges an extra dodge. |

### Evolutions (evolved primary + secondary at level 5)

| Primary | Secondary | Evolution | Description |
| --- | --- | --- | --- |
| Impaler Longbow | Twin Shot | Impaler Crossfire | Twin Shot fires four diagonal shots rotated 45° from the Impaler Longbow's cardinal cross, covering the gaps between its shots. |
| Sunfire Crossbow | Twin Shot | Sunfire Barrage | Twin Shot fires four sequential forward volleys of three projectiles each. |
| Impaler Longbow | Aura Field | Impaler Aura Trail | The centered Aura Field remains active, and each Impaler Longbow projectile also carries a small damaging aura. |
| Sunfire Crossbow | Aura Field | Sunfire Aura Trail | The centered Aura Field remains active, and each Sunfire Crossbow projectile also carries a small fiery damaging aura that ignites enemies. |
| Sunfire Crossbow | Divine Smite | Sunfire Smite | Holy bolts explode on impact, igniting all enemies in the blast radius; the directly struck enemy also catches fire. |
| Impaler Longbow | Divine Smite | Judgment of the Order | Holy bolts pierce in a line from the knight through the target, striking every enemy in their path. |
| Sunfire Crossbow | Spirit Wolf | Cinder Pack | The spectral wolf's bites ignite enemies, burning them over time. |
| Impaler Longbow | Spirit Wolf | White Stag Hunt | A second spectral wolf joins the hunt, choosing its own prey while the first keeps its target. |
| Executioner's Edge | Spirit Wolf | Bloodbound Hunt | The wolf grows into a dire beast: its bites cause bleeding and restore the knight's HP. |
| Judgment | Divine Smite | Divine Judgment | Each Judgment slam calls a holy bolt down on every stunned enemy it hits. |
| Executioner's Edge | Aura Field | Butcher's Field | The Aura Field grows stronger (+30% radius and damage), and Executioner's Edge slashes cause enemies hit to bleed. |
| Executioner's Edge | Twin Shot | Bloodletting Volley | Twin Shot projectiles cause enemies hit to bleed, and each hit restores more HP. |
| Executioner's Edge | Divine Smite | Holy Execution | Each Executioner's Edge slash calls a holy bolt down on every enemy it hits. |
| Judgment | Aura Field | Seismic Field | Aura Field damage ticks briefly stun every enemy caught in the field. |
| Judgment | Twin Shot | Concussive Volley | Twin Shot projectiles briefly stun enemies on impact. |
| Judgment | Spirit Wolf | Earthshaker Pack | The spirit wolf's bites briefly stun enemies. |

## Persistent save

`js/core/save.js` uses the localStorage key `steel_swarm_save_v1` and schema
`version: 1`. The saved shape is:

```text
version, coins, permanent { hp, speed, magnetism, luck },
unlockedWeapons, startingUpgrades
```

Storage access is wrapped in `try/catch`; unavailable storage leaves an
in-memory save for the current page. `migrateSave` normalizes early/unversioned
saves. A future schema change must bump both the key version and schema version
and add a migration. **Reset data** in the main actions or shop asks for
confirmation before removing the save. These in-run upgrades do not change the
save schema.

## Shop

`js/data/shop.json` defines weapon unlocks, permanent stats, starting upgrades,
prices, price growth, and level caps. Permanent HP, speed, and magnetism apply
when a new run is created. Luck multiplies XP pickups by 10% per level. Purchased
starting upgrades use the same `UpgradeSystem` as in-run choices. The shop can
be opened from the main actions or from the death dialog; opening it pauses the
current run, and meta purchases affect subsequent runs. Weapon unlocks only add
choices to the mandatory pre-run weapon modal; the selected weapon is not saved.

## Secondary weapons and procedural audio

After a boss defeat the player can acquire one secondary weapon per run (Aura
Field, Twin Shot, Divine Smite, or Spirit Wolf). The acquired weapon has run-scoped levels 1-5: every
`bossDefeatsPerLevel` boss defeats (default 2, configured under `leveling` in
`js/data/secondaryWeapons.json`) grants exactly one level up to the cap, and
each weapon's `levelScaling` defines the per-level stat changes. Weapon-targeted
upgrades apply on top of level scaling, and the current level is shown in the
HUD and the run statistics dialog. Levels never persist between runs.

Sound effects are generated procedurally with the Web Audio API
(`js/core/audio.js`); no audio assets or network requests are involved. All
sound parameters live in `js/data/game.json` under `audio`, rapid repeats are
throttled per sound, and the Options dialog has a Sound on/off toggle stored
under the separate localStorage key `steel_swarm_audio_v1` (the save schema is
untouched).

## Offline fallback

`index.html` redirects `file://` to the generated standalone `offline.html`.
After changing HTML, CSS, JSON, or JS modules, regenerate that artifact with
`python tools/build_offline.py` so the inline CSS, data, modules, shop data, and
bootstrap stay in sync.
