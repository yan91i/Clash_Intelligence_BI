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

## v4.3 – Sign-in and per-user projects on GitHub Pages

Sign-in and per-user projects now work on GitHub Pages, and you still publish and update with **publish.bat** as before.
Full instructions are in `SIGN_IN_README.md`.

### How it works without a server
GitHub Pages can't run server code, so access is controlled by **encryption**:
- **Projects are locked:** each project's data is encrypted before it's pushed.
- **Passwords are keys:** each account's password can only unlock the projects assigned to it.
- **Nothing readable is public:** the published `manifest.json` contains no project names or usernames, only encrypted data.

Anyone can download the files, but without a valid account they can't read them. This is appropriate for low-sensitivity data.

### Workflow
| Task | What to do |
|---|---|
| **First time** | Run `install.bat` (it now also installs `cryptography`), then add accounts with `manage_users.bat` |
| **New reports** | Copy into `clash_data\<Project>\`, then run `publish.bat` (same as before) |
| **Add a user or change projects** | `manage_users.bat`, then `publish.bat` |

There is no registration: accounts exist only in `users.json` on the admin PC.
For example, `python manage_users.py add alice C21W21` asks for a password and gives alice access to C21W21.
Use `*` for all projects. The tool also supports `grant`, `revoke`, `passwd`, `disable` and `remove`.

### Test results
Tested with 2 projects and 2 accounts, served from a sub-path the same way GitHub Pages does:
- **Wrong credentials:** a wrong password and an unknown username both show "Incorrect username or password."
- **Separate access:** alice only sees C21W21, and the username isn't case-sensitive. Her encrypted envelope contains only the C21W21 key. yang sees both projects.
- **Dashboard:** after sign-in, charts, Details, search and every page work normally, with no errors.
- **Session:** refreshing the page keeps you signed in. **Sign out** returns to the sign-in screen. A Sign out button is also in the project selection dialog, because the dialog covers the header.
- **Nothing exposed:** no project names, clash names or Test names appear anywhere in the published files.
- **Clean updates:** re-running `publish.bat` with unchanged reports leaves the data files identical, so git doesn't commit unnecessary changes.

### Things to know
- **Back up two files on the admin PC:** `users.json` and `project_keys.json`. Neither is uploaded. If `project_keys.json` is lost, the next publish just creates new keys and nothing breaks.
- **Changes need a publish:** revoking a project or disabling a user only takes effect after the next `publish.bat`. Data someone has already downloaded can't be taken back.
- **Use the GitHub Pages link:** sign-in needs https or `localhost`. If a colleague opens `start_server.bat`'s `http://PC-IP:8080` address, they see a message asking them to use the GitHub Pages link instead.
- **Use 8+ character passwords:** the encrypted manifest is public, so a weak password could be guessed offline. Each guess is slowed down, but longer passwords are much safer.
- **Old behaviour:** `publish.bat --public` publishes without sign-in, so everyone sees every project, as in v4.1.
