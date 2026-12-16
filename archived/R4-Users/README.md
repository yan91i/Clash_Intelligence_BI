> **v4:** see GITHUB_PAGES_README.md for publishing and LAN use.

# Clash Intelligence BI - English Edition

## Setup
1. Extract the archive into a folder on the host computer.
2. Run `start_server.bat` on Windows, or `python -m pip install openpyxl` followed by `python serve_bi.py`.
3. Open http://localhost:8080/ on the host, or http://HOST_LAN_IP:8080/ from another computer on the LAN.
4. Place date-named Navisworks clash reports (CSV, XLSX, XML) in `clash_data/<Project>` on the server PC (there is no upload in the dashboard).
5. For FTP/SFTP uploads, configure the existing file server to write into `clash_data`.

## Included Features
- Ten English-language analytics pages: Overview, Trends, Test Comparison, Change Tracking, Discipline Matrix, Hierarchy Analysis, Spatial Analysis, Chart Builder, Details, Definitions.
- Interactive Apache ECharts visuals, drill-downs, cross-filters, independent Test/Date comparison filters, and 18 Chart Builder types.
- Filename-based report dates (YYYYMMDD), CSV/XLSX/XML import, optional 60-second auto-refresh, and shared LAN access.
- Export filtered data as CSV, or use **Export PDF (All Pages)** and choose **Save as PDF** in the browser print dialog.

## Notes
- The ECharts library is bundled for offline use.
- Reports are snapshots. Multiple full reports for the same date may double-count clashes.
- GUID matching can overstate new/removed clashes if GUIDs are regenerated.
- The HTTP server does not provide authentication. Restrict access to trusted LAN users.
- Included `sample_data` contains synthetic demonstration reports; copy them into `clash_data` only if you want to test the dashboard.

## v4.1 changes
- Discipline Matrix: Risk Quadrant Bubble Chart removed; Sunburst (with its Level / Metric / Top controls) moved here from Hierarchy Analysis.
- Hierarchy Analysis page removed (Treemap dropped; Chart Builder still offers Treemap and Sunburst).
- Clash Matrix is zoomable: drag the sliders (bottom / right), use Box Zoom in the toolbox, or Ctrl + mouse wheel; drag to pan. Starts with the first 30 × 30 disciplines.
- Overview > Clash Severity shows Open (New + Active) clashes only and ignores the sidebar filters (follows the Snapshot selector).

## v4.4
- **Sign-in on GitHub Pages** with per-user project access (encryption-based, no server). See `SIGN_IN_README.md`.
  Accounts: `manage_users.bat`. Then `publish.bat` as before. Back up `users.json` and `project_keys.json`.
- **Clash Test names**: a leading code of 2 letters + 2 digits, twice (e.g. `AR02AR02 `) is removed,
  so `AR02AR02 AR-EW VS AR-EW` is shown as `AR-EW VS AR-EW` and split into Clash 1 `AR-EW` / Clash 2 `AR-EW`.
  Other names (e.g. `Steel frame 3D CAD vs New Work`) are unchanged. Keyword search still matches the original name.
- **Troubleshooting**: if the GitHub Pages site does not open, run `check_pages.bat` - it prints a fix for each problem found.

## v4.5 – Levels per project
Level settings (Definitions > Level Elevations) now apply to **one project only**. They are stored in the dataset
**`project_levels.json`** on the admin PC and published by `publish.bat`:

```json
{ "C21W21": [{"name": "B1", "z": -5}, {"name": "GF", "z": 0}, {"name": "1F", "z": 6}],
  "C20W03": [{"name": "Level 1", "z": 7.85}] }
```

| Task | How |
|---|---|
| See all project levels | `python project_levels.py list` |
| Set a project's levels | `python project_levels.py set C21W21 "B1=-5" "GF=0" "1F=6"` (replaces that project's list) |
| Clear a project | `python project_levels.py clear C21W21` |
| From the web page | Definitions > edit > **Save Levels** -> downloads `levels_<project>.json` -> `python project_levels.py import levels_<project>.json` |

Then run `publish.bat`. With sign-in, a project's levels are inside the encrypted data, so only users of that project see them.
"Save Levels" in the browser keeps a draft for that project only; "Use Published Levels" discards the draft.
The old global `level_config.json` is no longer used - copy its levels into the right project with `set`.

## v4.7 – Clash Matrix with Priority
- Discipline Matrix page: the **original Clash Matrix is kept unchanged** (blue heat map).
- Below it, a new **Clash Matrix with Priority** uses the fixed App L - Clash Matrix v5.1a layout and colours:
  Red = 1st, Orange = 2nd, Yellow = 3rd; the number in a cell is the clash count.
- Only App L ticked cells show data. Clashes whose pair is blank in App L (or not in App L) are not shown;
  the line above the chart says how many clashes are shown / not shown.
- A clash pair is placed in its App L cell row x column, or column x row when App L defines it only the other way round.
- Faint coloured cell = ticked in App L but no clashes. The priority table is in `assets/app.js` (`CLASH_PRIORITY`)
  and listed in `PRIORITY_MATRIX.csv`.
