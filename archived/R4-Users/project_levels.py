"""
Per-project level dataset: project_levels.json  (published with the site by publish.bat)

    {
      "C21W21": [{"name": "B1", "z": -5.0}, {"name": "GF", "z": 0.0}, {"name": "1F", "z": 6.0}],
      "C20W03": [{"name": "Level 1", "z": 7.85}]
    }

Each project's levels are used only for that project (Level (Z) filter, charts).
Z = minimum elevation of the level (lower-inclusive); same units/datum as the clash points.

  python project_levels.py list
  python project_levels.py show   <project>
  python project_levels.py set    <project> "B1=-5" "GF=0" "1F=6"     (replaces that project's levels)
  python project_levels.py clear  <project>
  python project_levels.py import <file.json>    (file downloaded from Definitions > Save Levels)
Then run publish.bat.
"""
import json, math, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FILE = ROOT / "project_levels.json"
LEGACY = ROOT / "level_config.json"


def validate(levels):
    out, names, zs = [], set(), set()
    for l in levels:
        name, z = str(l.get("name", "")).strip(), l.get("z")
        if not name or len(name) > 80: raise ValueError(f"bad level name: {name!r}")
        if isinstance(z, bool) or not isinstance(z, (int, float)) or not math.isfinite(z): raise ValueError(f"bad Z for {name}")
        if name.lower() in names or z in zs: raise ValueError(f"duplicate level name or Z: {name} / {z}")
        names.add(name.lower()); zs.add(z); out.append({"name": name, "z": z})
    return sorted(out, key=lambda x: x["z"])


def load():
    if FILE.exists():
        data = json.loads(FILE.read_text(encoding="utf-8"))
        return {k: validate(v) for k, v in data.items()}
    return {}


def save(data):
    tmp = FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(dict(sorted(data.items())), indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(FILE)


def main(a):
    if not a or a[0] in ("help", "-h", "--help"): print(__doc__); return
    data, op = load(), a[0]
    if op == "list":
        if not data: print("  (no project levels)")
        for p, ls in data.items(): print(f"  {p:15s} " + ", ".join(f"{l['name']}={l['z']:g}" for l in ls))
        if LEGACY.exists(): print("  Note: old global level_config.json is ignored; copy its levels into a project with 'set'.")
        return
    if op == "import":
        new = json.loads(Path(a[1]).read_text(encoding="utf-8"))
        for p, ls in new.items(): data[p] = validate(ls); print(f"  imported {p}: {len(data[p])} levels")
        save(data); print("  Run publish.bat."); return
    if len(a) < 2: sys.exit("  Missing project name.")
    p = a[1]
    if op == "show": print(json.dumps(data.get(p, []), indent=2)); return
    if op == "clear": data.pop(p, None)
    elif op == "set":
        lv = []
        for t in a[2:]:
            n, _, z = t.rpartition("=")
            lv.append({"name": n, "z": float(z)})
        data[p] = validate(lv)
    else: sys.exit("  Unknown command. Run: python project_levels.py help")
    save(data); print(f"  {p}: " + (", ".join(f"{l['name']}={l['z']:g}" for l in data.get(p, [])) or "(none)") + "\n  Run publish.bat.")


if __name__ == "__main__":
    try: main(sys.argv[1:])
    except (ValueError, IndexError) as e: sys.exit("  Error: " + str(e))
