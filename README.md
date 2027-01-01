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
- **Longbow + Armor Piercing** evolves into the Impaler Longbow, with 48 base
  damage and 5 base pierce. Other owned weapon upgrades are reapplied after the
  evolution, and the consumed component cannot be recovered.

The Forge shows all recipes in one scrollable view. Each recipe includes
reserved icon placeholders for the base weapon, required upgrade, and evolved
result, plus its status and Fuse button. During level-up, a **⚒** marker and
legend identify upgrades that can complete a fusion with the current weapon.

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
Field or Twin Shot). The acquired weapon has run-scoped levels 1-5: every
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
