"""
Manage Clash Intelligence accounts and project access (users.json, kept on this PC only).

  python manage_users.py list
  python manage_users.py add     <user> [project ...]     (asks for a password; * = all projects)
  python manage_users.py passwd  <user>
  python manage_users.py grant   <user> <project> [project ...]
  python manage_users.py revoke  <user> <project> [project ...]
  python manage_users.py disable <user>      /  enable <user>
  python manage_users.py remove  <user>
  python manage_users.py projects                       (project folder names in clash_data)

Project names are the folder names under clash_data (e.g. C21W21).
Changes reach the website after the next publish.bat (or start_server.bat).
Running without arguments opens a simple menu.
"""
import getpass, sys
from pathlib import Path
from access import load_users, save_users, set_password

DATA = Path(__file__).resolve().parent / "clash_data"


def known_projects():
    return sorted(p.name for p in DATA.iterdir() if p.is_dir() and not p.name.startswith(".")) if DATA.exists() else []


def ask_password():
    while True:
        p1 = getpass.getpass("  New password: ")
        if len(p1) < 4:
            print("  Password must be at least 4 characters."); continue
        if p1 == getpass.getpass("  Repeat password: "):
            return p1
        print("  Passwords do not match.")


def warn_unknown(projects):
    known = set(known_projects())
    for p in projects:
        if p != "*" and p not in known:
            print(f"  Note: there is no folder clash_data\\{p} (check the spelling).")


def cmd(args):
    db = load_users(); users = db.setdefault("users", {})
    if not args or args[0] in ("-h", "--help", "help"):
        print(__doc__); return
    op, rest = args[0], args[1:]
    if op == "list":
        if not users: print("  (no accounts)")
        for name, u in sorted(users.items()):
            flags = (" [disabled]" if u.get("disabled") else "") + (" [needs passwd]" if "kek" not in u else "")
            print(f"  {name:20s}{flags}  projects: {', '.join(u.get('projects', [])) or '(none)'}")
        return
    if op == "projects":
        print("  " + (", ".join(known_projects()) or "(no project folders)")); return
    if not rest:
        sys.exit("  Missing user name.")
    name, projects = rest[0].strip(), rest[1:]
    if op == "add":
        if any(n.lower() == name.lower() for n in users): sys.exit(f"  User '{name}' already exists (use passwd / grant).")
        users[name] = {"projects": sorted(set(projects))}
        set_password(users[name], ask_password())
        warn_unknown(projects)
    elif name not in users:
        sys.exit(f"  No such user '{name}'.")
    elif op == "passwd":
        set_password(users[name], ask_password())
    elif op == "grant":
        users[name]["projects"] = sorted(set(users[name].get("projects", [])) | set(projects)); warn_unknown(projects)
    elif op == "revoke":
        users[name]["projects"] = sorted(set(users[name].get("projects", [])) - set(projects))
    elif op in ("disable", "enable"):
        users[name]["disabled"] = op == "disable"
    elif op == "remove":
        del users[name]
    else:
        sys.exit(f"  Unknown command '{op}'. Run: python manage_users.py help")
    save_users(db)
    print(f"  Done: {op} {name}")
    if name in users:
        print(f"  {name} can see: {', '.join(users[name]['projects']) or '(no projects)'}")
    print("  Run publish.bat to update the website.")


def menu():
    while True:
        print("\n=== Clash Intelligence accounts ===")
        cmd(["list"])
        print("  Project folders:", ", ".join(known_projects()) or "(none)")
        print("\n 1 Add user   2 Change password   3 Grant projects   4 Revoke projects")
        print(" 5 Disable    6 Enable            7 Remove user      0 Exit")
        c = input("Choose: ").strip()
        if c in ("0", ""): return
        ops = {"1": "add", "2": "passwd", "3": "grant", "4": "revoke", "5": "disable", "6": "enable", "7": "remove"}
        if c not in ops: continue
        name = input("  User name: ").strip()
        projects = input("  Projects (space separated, * = all): ").split() if ops[c] in ("add", "grant", "revoke") else []
        try:
            cmd([ops[c], name, *projects])
        except SystemExit as e:
            print(e)


if __name__ == "__main__":
    menu() if len(sys.argv) == 1 else cmd(sys.argv[1:])
