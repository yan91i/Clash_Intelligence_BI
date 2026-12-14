# Publishing Clash Intelligence on GitHub Pages

GitHub Pages only serves static files, so the reports are converted on your PC and only the
converted, compressed data is pushed. Raw CSV / XLSX / XML files never leave your PC
(`clash_data/` is listed in `.gitignore`).

```
clash_data\<Project>\*.xml   --build_site.py-->   docs\   --git push-->   https://<user>.github.io/<repo>/
```

## One-time setup
1. Install Python 3 and Git for Windows. Run `install.bat` (only needed for XLSX reports).
2. On github.com create a new repository, e.g. `clash-intelligence` (do not add a README).
3. In this folder open Command Prompt and run:
   ```
   git init
   git add .
   git commit -m "Clash Intelligence"
   git branch -M main
   git remote add origin https://github.com/<user>/clash-intelligence.git
   git push -u origin main
   ```
4. On GitHub: **Settings > Pages > Build and deployment > Source: Deploy from a branch**,
   Branch **main**, folder **/docs**, Save.
5. After 1-2 minutes the site is at `https://<user>.github.io/clash-intelligence/`.

## Every time reports change
1. Copy reports into `clash_data\<Project>\` (file name must contain YYYYMMDD).
2. Double-click **publish.bat** (builds `docs\`, commits and pushes). Pages updates within a few minutes.
3. Optional: **preview.bat** shows the built site locally at http://localhost:8000 before pushing.

Only `docs\` and `level_config.json` are committed by publish.bat. If you change the dashboard code
(assets\, html), commit it yourself with `git add . && git commit && git push`.

## Options (data you do not want to publish)
| Command | Effect |
|---|---|
| `publish.bat --omit-details` | Clash Name, Clash ID, Item 1/2 and Grid text are not published. Details/CSV show "—"; keyword search only matches Clash Test, Group and file name. |
| `publish.bat --omit-xyz` | X/Y/Z coordinates are not published. Spatial Analysis and Level (Z) are unavailable. |

## Differences from the LAN server version
| Feature | GitHub Pages |
|---|---|
| Charts, filters, Grouped Counting, Change Tracking, Details, search, CSV, PDF, 3D | Same results |
| New reports | Appear after `publish.bat`, not by copying into the folder |
| Level settings (Definitions page) | "Save Levels" stores them in your browser and downloads `level_config.json`. To share with everyone, put that file in this folder and run publish.bat. "Use Published Levels" removes your browser copy. |
| First load of a report | No XML parsing on the site; parsing happens once during build (cached in .report_cache) |

## Limits (GitHub, checked Dec 2026)
- Published site <= 1 GB; build_site.py prints the size and warns near the limit.
- Single files <= 100 MB (published data files are a few MB each).
- Soft bandwidth limit 100 GB / month.

## Access
A GitHub Pages site is **public** on GitHub Free, Pro and Team, even if the repository is private.
Restricting it to signed-in users requires a GitHub Enterprise Cloud organisation ("private Pages").
Get approval from your project data owner / IT security before publishing real project data.

## LAN use (without GitHub)
`start_server.bat` now rebuilds `docs\` and serves it on port 8080 for colleagues, exactly like the published site.
New reports appear after re-running start_server.bat (Refresh Data alone does not re-read clash_data).
`serve_bi.py` is kept as the parsing library used by build_site.py.
