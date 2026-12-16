"""
Clash Intelligence - static site builder for GitHub Pages

Reads every report in clash_data/<Project>/ (same parsing rules as serve_bi.py),
and writes a fully static website into ./docs that GitHub Pages can serve:

    docs/index.html, docs/assets/, docs/vendor/   dashboard (unchanged UI)
    docs/data/manifest.json                       projects, reports, level settings
    docs/data/<project>/<report>.json.gz          compact columns used by every chart
    docs/data/<project>/<report>.d<N>.json.gz     detail text (Clash Name/ID/Items/Grid), 5,000 rows per chunk

Raw CSV / XLSX / XML files are NEVER copied into docs/.

Usage:
    python build_site.py                    # full build
    python build_site.py --omit-details     # do not publish Clash Name / Clash ID / Item 1 / Item 2 / Grid text
    python build_site.py --omit-xyz         # do not publish X / Y / Z clash coordinates (Spatial page disabled)
"""
import argparse, gzip, hashlib, json, shutil, sys, datetime
from pathlib import Path

import access  # noqa
import serve_bi as core   # parsing, Reviewed/Approved removal and .report_cache are shared with the LAN server

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "docs"
DATA_OUT = OUT / "data"
CHUNK = 5000
PAGES_SITE_LIMIT = 1024 ** 3          # GitHub Pages: published site <= 1 GB
GITHUB_FILE_LIMIT = 100 * 1024 ** 2   # GitHub rejects files > 100 MB


def h(text, n=12):
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:n]


def write_gz(path, obj, key=None):
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    data = gzip.compress(raw, 6, mtime=0)
    path.write_bytes(access.encrypt_file_bytes(data, key) if key else data)   # mtime=0 -> identical output for identical data (clean git diffs)
    return path.stat().st_size


def build(omit_details=False, omit_xyz=False, public=False):
    projects = []
    users = {n: u for n, u in access.load_users().get("users", {}).items() if not u.get("disabled")}
    encrypt = not public
    if encrypt and not users:
        sys.exit("No accounts in users.json. Add one with manage_users.bat first "
                 "(or build an unprotected site with --public).")
    keys = access.load_keys() if encrypt else {}
    names = sorted(core.project_dirs())
    if core.project_files("(Root Reports)"):
        names.insert(0, "(Root Reports)")
    if not names:
        sys.exit("No project folders found in clash_data/. Create clash_data/<Project>/ and add reports.")

    DATA_OUT.mkdir(parents=True, exist_ok=True)
    written = set()
    for pname in names:
        pdir = "p" + h(pname, 10)
        pkey = access.project_key(pname, keys) if encrypt else None
        (DATA_OUT / pdir).mkdir(exist_ok=True)
        files = []
        for f in core.project_files(pname):
            print(f"  [{pname}] {f.name} ...", end=" ", flush=True)
            try:
                entry = core.load_report(f)          # uses .report_cache: unchanged files are not re-parsed
            except Exception as e:                   # one bad file must not stop the whole build
                print("SKIPPED:", e)
                continue
            meta, compact, details = entry["meta"], entry["compact"], entry["details"]
            n = meta["count"]
            # content-addressed key: a changed report gets a new file name, so browsers never use a stale copy
            key = h(f"{pname}|{f.name}|{entry['payload'][:64]}|{len(entry['payload'])}|{omit_details}|{omit_xyz}", 16)
            if omit_xyz:
                compact = dict(compact, num=dict(compact["num"], x=[None] * n, y=[None] * n, z=[None] * n))
            size = write_gz(DATA_OUT / pdir / f"{key}.json.gz", {**meta, "compact": compact}, pkey)
            written.add(f"{pdir}/{key}.json.gz")
            chunks = 0
            if not omit_details:
                for k, start in enumerate(range(0, n, CHUNK)):
                    part = {fld: details[fld][start:start + CHUNK] for fld in core.DETAIL_FIELDS}
                    size += write_gz(DATA_OUT / pdir / f"{key}.d{k}.json.gz", part, pkey)
                    written.add(f"{pdir}/{key}.d{k}.json.gz")
                    chunks += 1
            files.append({"name": f.name, "date": meta["date"], "bytes": f.stat().st_size, "count": n,
                          "key": key, "chunks": chunks, "published_bytes": size})
            print(f"{n:,} results, {size / 1e6:.1f} MB published")
        if files:   # empty project folders are not shown on the site
            projects.append({"name": pname, "dir": pdir, "files": files})

    # Per-project level dataset (project_levels.json): {"C21W21": [{"name": "L1", "z": 0}, ...], ...}
    # Each project's levels are stored inside its own manifest entry, so with sign-in they are
    # only visible to users of that project (the entry is inside the user's encrypted envelope).
    import project_levels
    plevels = project_levels.load()
    for p in projects:
        p["levels"] = plevels.get(p["name"], [])
        if p["levels"]:
            print(f"  levels {p['name']}: {', '.join(l['name'] for l in p['levels'])}")
    levels = []   # global levels are no longer used
    manifest = {"built": datetime.datetime.now().isoformat(timespec="seconds"),
                "options": {"details": not omit_details, "xyz": not omit_xyz, "chunk": CHUNK},
                "levels": levels, "projects": projects}
    if encrypt:
        # Project list + keys are only readable after sign-in: each user gets an envelope
        # containing just the projects mapped to them, encrypted with their password key.
        access.save_keys(keys)
        envelopes = {}
        for name, u in sorted(users.items()):
            if "kek" not in u:
                print(f"WARNING: account '{name}' has no password key - run: manage_users.py passwd {name}")
                continue
            allow = set(u.get("projects", []))
            mine = [p for p in projects if "*" in allow or p["name"] in allow]
            envelopes[access.user_id(name)] = access.wrap_for_user(u, {
                "user": name, "projects": mine, "keys": {p["dir"]: keys[p["name"]] for p in mine}})
            print(f"  account {name}: {', '.join(p['name'] for p in mine) or '(no projects)'}")
        manifest["projects"] = []
        manifest["auth"] = {"users": envelopes}
    (DATA_OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    written.add("manifest.json")

    # remove data files from earlier builds that are no longer referenced
    for old in DATA_OUT.rglob("*"):
        if old.is_file() and old.relative_to(DATA_OUT).as_posix() not in written:
            old.unlink()
    for d in DATA_OUT.iterdir():
        if d.is_dir() and not any(d.iterdir()):
            d.rmdir()

    # copy the dashboard itself
    shutil.copyfile(ROOT / "navisworks_clash_bi.html", OUT / "index.html")
    for sub in ("assets", "vendor"):
        if (OUT / sub).exists():
            shutil.rmtree(OUT / sub)
        shutil.copytree(ROOT / sub, OUT / sub)
    (OUT / ".nojekyll").write_text("")   # serve files as-is, skip Jekyll processing

    total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    biggest = max((p for p in OUT.rglob("*") if p.is_file()), key=lambda p: p.stat().st_size)
    print(f"\nSite written to {OUT}  ({total / 1e6:.1f} MB, largest file {biggest.name} {biggest.stat().st_size / 1e6:.1f} MB)")
    if total > PAGES_SITE_LIMIT * 0.9:
        print("WARNING: site is close to / above the 1 GB GitHub Pages limit. Remove old reports or split projects.")
    if biggest.stat().st_size > GITHUB_FILE_LIMIT:
        print("ERROR: a file exceeds GitHub's 100 MB per-file limit; push will be rejected.")
        sys.exit(2)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--omit-details", action="store_true", help="do not publish Clash Name/ID/Item/Grid text")
    ap.add_argument("--public", action="store_true", help="publish WITHOUT sign-in (everyone sees every project)")
    ap.add_argument("--omit-xyz", action="store_true", help="do not publish X/Y/Z clash coordinates")
    a = ap.parse_args()
    build(a.omit_details, a.omit_xyz, a.public)
