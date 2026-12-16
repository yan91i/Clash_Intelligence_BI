# Sign-in and per-user projects on GitHub Pages (v4.3)

GitHub Pages only serves static files, so access is enforced with **encryption**, not a server:
- Each project's data is encrypted (AES-256) before it is pushed.
- Each account's password unlocks only the keys of the projects mapped to it.
- The public `manifest.json` contains no project or user names - only encrypted envelopes.
Anyone can download the files, but without a valid account they are unreadable.

## Setup (once)
1. Run **install.bat** (now also installs `cryptography`).
2. Run **manage_users.bat** and add accounts:
   - `1 Add user` -> `yang` -> projects `*` (all)
   - `1 Add user` -> `alice` -> projects `C21W21 C20W03`
3. Run **publish.bat** as before.

## Every update (unchanged workflow)
- New reports: copy into `clash_data\<Project>\`, run **publish.bat**.
- Account / project changes: **manage_users.bat**, then **publish.bat**.
  Changes reach users within a few minutes of the push.

Commands: `python manage_users.py list | add | passwd | grant | revoke | disable | enable | remove | projects`

## Files that stay on your PC (in .gitignore - back them up)
| File | Contains |
|---|---|
| users.json | accounts, project mapping, password-derived keys (not the passwords) |
| project_keys.json | one AES key per project. If lost, the next publish creates new keys - nothing breaks |

## Notes
- Sign-in lasts until the browser tab is closed (sessionStorage). "Sign out" clears it.
- Revoking a project or disabling a user takes effect on the next publish. A user who already
  downloaded data keeps that copy (as with any download).
- Sign-in needs https (GitHub Pages) or http://localhost. Opening start_server.bat's site via
  http://PC-IP:8080 shows a message instead - colleagues should use the GitHub Pages link.
- Sign-in is not "high security": weak passwords can be guessed offline from the public
  manifest (each guess is slowed by 200,000 PBKDF2 rounds). Use passwords of 8+ characters.
- `publish.bat --public` publishes WITHOUT sign-in (all projects visible), as in v4.1.
