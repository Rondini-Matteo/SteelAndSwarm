#!/usr/bin/env python3
"""Regenerate offline.html, the standalone file:// build of Steel & Swarm.

Inlines index.html markup, css/style.css, every js/data/*.json file as a
constant, and all JS modules (imports/exports stripped) into a single
<script> block, followed by the standalone initialization from
tools/offline-init.js. Run after EVERY change to js/, index.html, or
css/style.css:

    python tools/build_offline.py

Python is optional build tooling only; it is not a runtime dependency.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Modules in dependency order, matching the previous hand-maintained build.
MODULES = [
    "js/core/engine.js",
    "js/core/input.js",
    "js/core/save.js",
    "js/core/spatialHash.js",
    "js/core/audio.js",
    "js/game/arena.js",
    "js/game/combat.js",
    "js/game/effects.js",
    "js/game/enemies.js",
    "js/game/chests.js",
    "js/game/pickups.js",
    "js/game/stats.js",
    "js/game/player.js",
    "js/game/progression.js",
    "js/game/projectiles.js",
    "js/game/score.js",
    "js/game/secondaryWeapons.js",
    "js/game/evolutions.js",
    "js/game/session.js",
    "js/game/shop.js",
    "js/game/upgrades.js",
    "js/game/waves.js",
    "js/game/weapons.js",
    "js/ui/icons.js",
    "js/ui/forge.js",
    "js/ui/hud.js",
    "js/ui/stats.js",
    "js/ui/recap.js",
    "js/ui/menuScene.js",
    "js/ui/menus.js",
    "js/ui/startingWeapon.js",
    "js/ui/options.js",
    "js/ui/shopUI.js",
]

JSON_CONSTANTS = [
    ("gameConfig", "js/data/game.json"),
    ("weaponConfig", "js/data/weapons.json"),
    ("enemyConfig", "js/data/enemies.json"),
    ("progressionConfig", "js/data/progression.json"),
    ("waveConfig", "js/data/waves.json"),
    ("shopConfig", "js/data/shop.json"),
    ("secondaryWeaponConfig", "js/data/secondaryWeapons.json"),
]

IMPORT_RE = re.compile(r"^import\b[^;]*;", re.MULTILINE)
EXPORT_RE = re.compile(
    r"^export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)",
    re.MULTILINE,
)
REDIRECT_RE = re.compile(
    r"\s*<script>\s*// ES modules are often blocked.*?</script>",
    re.DOTALL,
)


def inline_module(relative_path: str) -> str:
    text = (ROOT / relative_path).read_text(encoding="utf-8")
    text = IMPORT_RE.sub("", text)
    text = EXPORT_RE.sub("", text)
    return text.rstrip() + "\n"


def build_script() -> str:
    parts = ["(() => {"]
    for const_name, relative_path in JSON_CONSTANTS:
        data = json.loads((ROOT / relative_path).read_text(encoding="utf-8"))
        parts.append(f"const {const_name} = {json.dumps(data, indent=2)};")
        parts.append("")
    for relative_path in MODULES:
        parts.append(f"// ---- {relative_path} ----")
        parts.append(inline_module(relative_path).rstrip())
        parts.append("")
    parts.append((ROOT / "tools/offline-init.js").read_text(encoding="utf-8").rstrip())
    parts.append("})();")
    return "\n".join(parts)


def build_html() -> str:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    html = REDIRECT_RE.sub("", html)
    css = (ROOT / "css/style.css").read_text(encoding="utf-8").rstrip()
    html = html.replace(
        '<link rel="stylesheet" href="./css/style.css" />',
        f"<style>\n{css}\n    </style>",
    )
    html = html.replace(
        "<title>Steel &amp; Swarm</title>",
        "<title>Steel &amp; Swarm — Offline</title>",
    )
    html = html.replace(
        '    <script type="module" src="./js/main.js"></script>\n',
        "",
    )
    script = build_script()
    block = f"  <script>\n{script}\n  </script>\n"
    return html.replace("  </body>", block + "  </body>")


def verify(html: str) -> list:
    errors = []
    script_match = re.search(r"<script>\n(.*)\n  </script>", html, re.DOTALL)
    if not script_match:
        errors.append("missing inline <script> block")
        return errors
    script = script_match.group(1)
    for line in script.splitlines():
        if re.match(r"^\s*(import\b|export\b)", line):
            errors.append(f"leftover module statement: {line.strip()[:60]}")
    if html.count("<script>") != 1 or html.count("</script>") != 1:
        errors.append("expected exactly one <script> and one </script>")
    for required in (
        "const gameConfig =",
        "const secondaryWeaponConfig =",
        "// ---- Main Initialization ----",
        "createSession({",
    ):
        if required not in script:
            errors.append(f"missing expected content: {required}")
    return errors


def main() -> int:
    html = build_html()
    errors = verify(html)
    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        return 1
    output = ROOT / "offline.html"
    output.write_text(html, encoding="utf-8", newline="\n")
    print(f"Wrote {output} ({len(html.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
