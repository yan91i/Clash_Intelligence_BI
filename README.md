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

## v4.3
Sign-in with per-user project access on GitHub Pages: see SIGN_IN_README.md.
