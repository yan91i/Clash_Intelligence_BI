# Sign-in and per-user projects on GitHub Pages

GitHub Pages only serves static files, so access is enforced with **encryption**, not a server:
- Each project's data is encrypted (AES-256) before it is pushed.
- Each account's password unlocks only the keys of the projects mapped to it.
- The public `manifest.json` contains no project or user names - only encrypted envelopes.

## Setup (once)
1. Run **install.bat** (installs `openpyxl` and `cryptography`).
2. Run **manage_users.bat** and add accounts (`*` = all projects).
3. Run **publish.bat**.

## Every update
- New reports: copy into `clash_data\<Project>\`, run **publish.bat**.
- Account / project changes: **manage_users.bat**, then **publish.bat**.

Commands: `python manage_users.py list | add | passwd | grant | revoke | disable | enable | remove | projects`

## Files that stay on your PC (in .gitignore - back them up)
| File | Contains |
|---|---|
| users.json | accounts, project mapping, password-derived keys (not the passwords) |
| project_keys.json | one AES key per project. If lost, the next publish creates new keys |

## Notes
- Sign-in lasts until the browser tab is closed. "Sign out" clears it.
- Revoking a project or disabling a user takes effect on the next publish.
- Sign-in needs https (GitHub Pages) or http://localhost.
- Use passwords of 8+ characters (the encrypted manifest is public).
- `publish.bat --public` publishes WITHOUT sign-in (all projects visible).
