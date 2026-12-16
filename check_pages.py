"""
Clash Intelligence - GitHub Pages self-check.
Run in the project folder:  python check_pages.py   (or double-click check_pages.bat)
Checks the local build, the git setup and the live GitHub Pages site, and prints
what to fix for each problem found.
"""
import json, os, re, subprocess, urllib.request, urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
problems = []
def ok(m): print("  [OK]   " + m)
def info(m): print("  [INFO] " + m)
def bad(m, fix): print("  [FAIL] " + m + "\n         -> " + fix); problems.append(m)

def git(*args):
    try:
        env = dict(os.environ, GIT_TERMINAL_PROMPT="0")   # never hang waiting for a password
        r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, timeout=30, env=env)
        return r.returncode, (r.stdout + r.stderr).strip()
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return 127, "git not available"

def http(url):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "clash-intelligence-check", "Cache-Control": "no-cache"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b""
    except Exception as e:
        return None, str(e).encode()

print("\n1) Python packages")
for mod in ("cryptography", "openpyxl"):
    try: __import__(mod); ok(mod + " installed")
    except ImportError: bad(mod + " is not installed", "run install.bat")

print("\n2) Accounts")
uf = ROOT / "users.json"
if not uf.exists():
    bad("users.json not found - build_site.py stops, so publish.bat pushes nothing", "run manage_users.bat, add an account, then publish.bat")
else:
    users = json.loads(uf.read_text(encoding="utf-8")).get("users", {})
    active = [n for n, u in users.items() if not u.get("disabled")]
    if not active: bad("no active accounts in users.json", "add an account with manage_users.bat")
    else:
        ok(f"{len(active)} active account(s): {', '.join(active)}")
        for n in active:
            if not users[n].get("projects"): info(f"account '{n}' has no projects assigned (it will see an empty list)")

print("\n3) Local build (docs folder)")
need = ["index.html", ".nojekyll", "assets/app.js", "assets/app.css", "vendor/echarts.min.js", "vendor/plotly.min.js", "data/manifest.json"]
miss = [f for f in need if not (DOCS / f).exists()]
if miss: bad("missing in docs: " + ", ".join(miss), "run publish.bat (or python build_site.py) and read its error message")
else:
    ok("docs folder complete")
    m = json.loads((DOCS / "data/manifest.json").read_text(encoding="utf-8"))
    info("built " + m.get("built", "?") + (" with sign-in" if m.get("auth") else " WITHOUT sign-in (--public)"))
    big = [p for p in DOCS.rglob("*") if p.is_file() and p.stat().st_size > 100 * 1024 ** 2]
    if big: bad("file over 100 MB (GitHub rejects the push): " + ", ".join(p.name for p in big), "remove or split the report")
    total = sum(p.stat().st_size for p in DOCS.rglob("*") if p.is_file())
    if total < 1024 ** 3: ok(f"site size {total / 1e6:.1f} MB (limit 1 GB)")
    else: bad(f"site size {total / 1e6:.1f} MB is over 1 GB", "remove old reports")

print("\n4) Git")
owner = repo = None
code, out = git("rev-parse", "--is-inside-work-tree")
if code != 0:
    bad("this folder is not a git repository (" + out[:80] + ")", "follow the one-time setup in GITHUB_PAGES_README.md (git init ...)")
else:
    _, branch = git("branch", "--show-current"); info("branch: " + branch)
    if branch != "main": bad(f"current branch is '{branch}'", "Settings > Pages > Branch must be " + branch + " /docs")
    _, remote = git("remote", "get-url", "origin")
    mt = re.search(r"github\.com[:/]([^/]+)/([^/]+?)(?:\.git)?$", remote)
    if mt: owner, repo = mt.group(1), mt.group(2); ok("remote: " + remote)
    else: bad("remote: " + (remote or "(none)"), "git remote add origin https://github.com/<user>/<repo>.git")
    _, tracked = git("ls-files", "docs/data/manifest.json", "docs/index.html")
    if "docs/data/manifest.json" not in tracked or "docs/index.html" not in tracked:
        bad("docs is not committed", "git add . && git commit -m \"publish\" && git push -u origin main  (then use publish.bat)")
    else: ok("docs is committed")
    if mt:
        git("fetch", "-q", "origin")
        _, ahead = git("rev-list", "--count", f"origin/{branch}..{branch}")
        if ahead.isdigit() and int(ahead) > 0: bad(f"{ahead} local commit(s) not pushed", "run: git push   (check the error message)")
        elif ahead.isdigit(): ok("all commits pushed")
        else: info("could not compare with GitHub (first push not done yet?): git push -u origin main")
    _, st = git("status", "--porcelain", "docs")
    if st: info("docs has uncommitted changes - run publish.bat to push them")

print("\n5) GitHub repository and live site")
if owner:
    code, body = http(f"https://api.github.com/repos/{owner}/{repo}")
    if code == 404:
        bad("repository is PRIVATE (or the name is wrong)", "GitHub Free only serves Pages from PUBLIC repositories: Settings > General > Change visibility > Public (data stays encrypted)")
    elif code == 200:
        d = json.loads(body); ok("repository is public")
        if not d.get("has_pages"): bad("GitHub Pages is not switched on", "Settings > Pages > Deploy from a branch > main / docs > Save")
    else: info(f"GitHub API not reachable ({code}) - check manually in the browser")
    site = f"https://{owner.lower()}.github.io/" + ("" if repo.lower() == f"{owner.lower()}.github.io" else repo + "/")
    info("expected site: " + site)
    for path in ["", "assets/app.js", "vendor/echarts.min.js", "data/manifest.json"]:
        code, body = http(site + path)
        if code == 200:
            ok(f"{path or 'index.html'} -> 200")
            if path == "data/manifest.json" and (DOCS / "data/manifest.json").exists():
                live = json.loads(body).get("built"); local = json.loads((DOCS / "data/manifest.json").read_text(encoding="utf-8")).get("built")
                (ok if live == local else info)(f"live build {live} / local build {local}" + ("" if live == local else " (still deploying? wait 1-3 min, then Ctrl+F5)"))
        else: bad(f"{path or 'index.html'} -> {code}", "Pages not deployed yet: check the repository's Actions tab ('pages build and deployment')")
else: info("skipped (no GitHub remote)")

print("\n" + ("All checks passed. If the page still looks wrong, press Ctrl+F5 and send a screenshot of the F12 Console."
              if not problems else f"{len(problems)} problem(s) found - fix the [FAIL] items above, then run publish.bat again."))
