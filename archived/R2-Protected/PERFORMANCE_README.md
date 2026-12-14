# Clash Intelligence BI - Performance Architecture (v3)

## What changed
| Layer | Before | Now |
|---|---|---|
| Server -> browser | Every report sent as full JSON rows (~45 MB per report, uncompressed) | Dictionary-encoded columns + gzip streaming (~3 MB per report) |
| Field mapping / encoding | In the browser | On the server, once per report (cached in `.report_cache`) |
| Detail text (Clash Name, Clash ID, Item 1/2, Grid) | Held in the browser for every row | Kept on the server, fetched only for visible rows (`/api/details`) |
| Keyword search | Browser scanned text of every row | Server-side (`/api/search`), same fields, same results |
| CSV export | Built from browser memory | Detail text streamed in 20,000-row chunks |
| 3D Spatial | Every point drawn in WebGL | Point views capped at 30,000 evenly sampled points; hotspots use all points |

Filtering, cross-filtering, Grouped Counting, GUID Change Tracking, Level (Z) and every chart still run on the full dataset in the browser, so interactions stay instant.

## Measured (C21W21, 7 XML reports, 448,188 clash results, cache warm)
| | Old | New |
|---|---:|---:|
| Data transferred | 232.7 MB | 15.0 MB |
| Load time, localhost | 17.6 s | 9.7 s |
| Load time, 100 Mbps LAN (emulated) | 31.1 s | 7.9 s |
| Browser memory (JS heap) | 888 MB | 229 MB |

Verified: all 448,188 records identical field-by-field to the previous version; KPIs, search hit counts and Details rows identical.

## Notes
- First load of a new/changed report still parses the XML (about 15-30 s per large file); later loads use `.report_cache`. Delete that folder to force a rebuild. The old v2 cache files are ignored and can be deleted.
- Details page: columns Clash Name, Grid, Item 1, Item 2 and Clash ID are not sortable (text stays on the server). Use Keyword search instead.
- Run only one server per project folder.
