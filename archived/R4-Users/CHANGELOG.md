# Changelog – Clash Intelligence (Navisworks Clash BI)

All notable changes to the project, newest first. Version numbers follow the package names delivered
(e.g. `Clash_Intelligence_v4.7.zip`). Early iterations without a version number are grouped as v1–v2.

---

## v4.7.3 – 2026-12-16 · All big-discipline prefixes + group fallback
### Changed
- Prefix rule extended from BS- / UU- to all big disciplines: AR-, ST-, UU-, BS-, CV-, AS- (SAS-), DE.
  Checked against App L: the only sub-discipline name shared by two groups is `DR` (UU / BS), handled as in v4.7.2.
- Group fallback: if no sub-discipline cell is ticked, the pair goes to the big-discipline cell App L ticks
  (App L ticks BS-HVAC/FS/EL/PL/DR × **AR** and BS-DR × **UU** at group level), e.g. BS-HVAC × AR-EW -> BS-HVAC × AR.
  The hint line reports how many clashes were placed this way.
### Not matched (unchanged)
- Names not in App L, e.g. AS-MISC, AS-APS, bare BS / CV / ST / UU against AS-MISC, "Steel frame 3D CAD".

## v4.7.2 – 2026-12-16 · BS- / UU- prefixes ignored when matching
### Changed
- Clash Matrix with Priority: `BS-` and `UU-` are treated as big-discipline prefixes and ignored when a Clash Test
  side is placed in the App L matrix. `HVAC`, `BS-HVAC` and `BS HVAC` all match BS-HVAC; `SE` matches UU-SE.
- `DR` exists in both UU and BS: it is resolved by the other side of the pair (the ticked App L cell wins;
  if both are ticked, the cell with both sides in the same big discipline is used, otherwise the first one).
  The hint line reports how many clashes were ambiguous.
- Exact names still match first; other prefixes (AR-, ST-, CV-, AS-, DE) are not ignored.
- Click-to-filter selects every clash placed in the clicked cell. The original Clash Matrix is unchanged.

## v4.7.1 – 2026-12-16 · Priority table verified
- Checked against *Attachment E - Clash Matrix Rev.1.xlsx*; AS-AFA&AFS × CV-TS removed (not ticked).

## v4.7 – 2026-12-16 · Clash Matrix with Priority (separate chart)
### Added
- **Clash Matrix with Priority** below the original Clash Matrix (Discipline Matrix page).
  - Fixed 42 × 42 layout and colours of *App L – Clash Matrix v5.1a*: Red = 1st, Orange = 2nd, Yellow = 3rd.
  - **Only App L ticked cells show data**; clashes in blank App L cells or pairs not in App L are not shown.
    A hint line reports how many clashes are shown / not shown.
  - Pairs are placed row × column, or column × row when App L defines them only the other way round.
  - Faint cell = ticked in App L but no clashes. Zoom and click-to-filter (both orientations) as in the original.
### Changed
- The original **Clash Matrix is restored unchanged** (blue heat map, all clashes).

## v4.6 – 2026-12-16 · Priority colours
### Added
- Priority table `CLASH_PRIORITY` in `assets/app.js`, transcribed cell by cell from the App L screenshot;
  `PRIORITY_MATRIX.csv` lists it for checking.
- Priority legend and priority in the tooltip.
### Verified (2026-12-16)
- Checked against *Attachment E - Clash Matrix Rev.1.xlsx*: 304 ticked cells, all colours match.
- Corrected: AS-AFA&AFS × CV-TS removed (not ticked in the Excel; read as orange from the screenshot).
- Watermark cells confirmed Yellow. BS-DR × AR is #ED7D31 in the Excel (darker orange); treated as Orange (2nd).
### Note
- In v4.6 the priority colours replaced the original matrix colours; superseded by v4.7.

## v4.5 – 2026-12-16 · Levels per project
### Added
- Dataset **`project_levels.json`** – level elevations per project, e.g. `{"C21W21": [{"name":"B1","z":-5}, ...]}`.
- `project_levels.py` / `project_levels.bat`: `list`, `show`, `set`, `clear`, `import`.
- Definitions page shows the current project; *Save Levels* keeps a per-project browser draft and downloads
  `levels_<project>.json` for import; *Use Published Levels* discards the draft.
### Changed
- Levels apply to one project only and are published inside that project's (encrypted) manifest entry.
### Removed
- Global `level_config.json` is no longer used (copy its levels into a project with `set`).

## v4.4 – 2026-12-16 · Clash Test prefix
### Changed
- Clash Test names: a leading code of 2 letters + 2 digits, twice (e.g. `AR02AR02 `) is removed.
  `AR02AR02 AR-EW VS AR-EW` → `AR-EW VS AR-EW` (Clash 1 `AR-EW`, Clash 2 `AR-EW`). Other names unchanged;
  keyword search still matches the original name. Verified on 369 tests of `20261130 V63.xml`.
### Added
- Full project package combining v4.3 sign-in, `check_pages` and the prefix rule.

## v4.3.1 – 2026-12-16 · GitHub Pages self-check
### Added
- `check_pages.py` / `check_pages.bat`: checks packages, accounts, docs build, git remote/commit/push,
  repository visibility, Pages switch and live site files, and prints a fix for each problem.
### Docs
- README section on v4.3 sign-in (how it works, workflow, tests, notes).

## v4.3 – 2026-12-16 · Sign-in on GitHub Pages (encryption-based)
### Added
- Sign-in screen and per-user project access on a static site – no server needed.
  - Each project's data is AES-256 encrypted (`project_keys.json`, kept local).
  - Each user's password (PBKDF2) unlocks an envelope with only their projects' keys.
  - Public `manifest.json` contains no project or user names.
- `access.py`, `manage_users.py` / `manage_users.bat`: `add`, `passwd`, `grant`, `revoke`, `disable`, `enable`, `remove`, `list`.
- Sign out in header and project dialog; session lasts until the tab is closed.
- `publish.bat --public` builds without sign-in (v4.1 behaviour).
### Changed
- `install.bat` also installs `cryptography`. `.gitignore` excludes `users.json`, `project_keys.json`.

## v4.2 – 2026-12-16 · Sign-in with Python server (superseded)
### Added
- `app_server.py` with sign-in, users.json project mapping, 403 for other projects' data.
### Note
- Replaced by v4.3 because the site stays on GitHub Pages.

## v4.1 – 2026-12-14 · Matrix & layout
### Changed
- Discipline Matrix: Risk Quadrant Bubble Chart removed; Sunburst (with Level 1–3 / Metric / Top controls) moved there.
- Hierarchy Analysis page removed.
- Clash Matrix zoomable (sliders, Box Zoom, Ctrl + wheel, drag to pan; starts at 30 × 30); group labels follow the zoom.
- Overview › Clash Severity shows Open (New + Active) only and ignores sidebar filters (follows Snapshot).

## v4.0 – 2026-12-14 · GitHub Pages deployment
### Added
- `build_site.py`: converts `clash_data` into a static `docs/` site (compact gzip data, detail chunks of 5,000 rows).
- `publish.bat` (build + commit + push), `preview.bat`, `.gitignore` (raw reports never uploaded).
- Options `--omit-details`, `--omit-xyz`. Levels saved per browser with download of the config file.
- `start_server.bat` now builds and serves `docs/` for LAN use.
### Measured
- 7 reports (≈540 MB XML) → 24 MB site; load of 7 reports ≈5 s at 50 Mbps.

## v3.2 – 2026-12-14 · Data rules & upload removal
### Removed
- Upload Report button and `/api/upload` endpoint; reports are added only on the server in `clash_data\<Project>\`.
- Results with resultstatus **Reviewed** and **Approved** are discarded when a report is read
  (not cached, counted, filtered or shown).

## v3.1 – 2026-12-14 · Omitted statuses
### Changed
- Open = New + Active; Closed = Resolved; Reviewed / Approved = Omitted.
- Resolution Rate = Closed / (Open + Closed) × 100%. Definitions page updated.

## v3.0 – 2026-12-14 · Performance architecture
### Changed
- Server sends dictionary-encoded columns with gzip streaming (≈3 MB instead of ≈45 MB per report).
- Detail text (Clash Name, ID, Item 1/2, Grid) fetched on demand; keyword search server-side; CSV export in chunks.
- 3D point views sampled to 30,000 points (hotspots use all points).
### Measured (448,188 results)
- Transfer 232.7 MB → 15.0 MB; 100 Mbps load 31.1 s → 7.9 s; browser memory 888 MB → 229 MB.

## v2.x – 2026-12-09 → 12-14 · Feature iterations
### Data & loading
- Multi-project: first dialog lists `clash_data` project folders, second lists reports; title shows `Clash Intelligence - <Project>`.
- Report selector with loading progress bar; disk cache `.report_cache`; file size limit 60 → 100 → 200 MB.
- CSV / XLSX / XML import; detection date from file name (YYYYMMDD); flattened XLSX uses `resultstatus` / `resultstatus27`.
- Default Status filter: New, Active, Resolved.
### Analysis
- Clash Test names split on ` vs ` into Clash 1 / Clash 2 disciplines; Clash Matrix ordered AR, ST, UU, BS, CV, AS, DE with prefix group bands.
- Grouped / Individual counting mode; Level (Z) mapping in Definitions; Overview Level source (Grid Location / Custom Level Z).
- Spatial Analysis rebuilt as three Plotly 3D charts (point cloud, hotspots, elevation).
- Test Comparison with independent date / test multi-select; Change Tracking (GUID); Advanced Insights; Chart Builder.
### UI
- English-only interface; multi-select filter layout fix; Details page jump-to-page;
  treemap / bubble chart label fixes; Hierarchy Sankey and Collapsible Tree removed; date range replaced by date multi-select.
- PDF export of all pages; CSV export; share view link.

## v1.0 – 2026-12-08 · Initial LAN BI tool
### Added
- Local HTML BI tool for Navisworks clash reports, served on the LAN by `serve_bi.py`;
  based on the original Power BI (PBIX) clash report pages (Summary, Clash Matrix, Clash Trend, Definitions).
- Shared `clash_data` folder (FTP drop-in), ECharts dashboards, filters, date summary.

---

### Files kept only on the admin PC (back up)
`users.json`, `project_keys.json`, `project_levels.json`, `clash_data/`, `.report_cache/`
