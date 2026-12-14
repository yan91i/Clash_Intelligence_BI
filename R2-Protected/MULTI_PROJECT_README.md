# Multi-project Clash Intelligence BI

1. Create first-level project folders inside clash_data, for example clash_data/Project_A/20250115.xml.
2. Open the dashboard: first select a project, then select reports in that project.
3. Use Change Project to switch; project data is isolated. Reports can only be added on the server: copy them into clash_data/<Project>. There is no upload button.
4. Existing files directly under clash_data are accessible as (Root Reports).
5. Clash Test names are split on case-insensitive whitespace + vs + whitespace; final (O)/(Y) marker is excluded from the second discipline but the full Test name is retained.
6. Clash Matrix displays the parsed discipline labels and a prefix group band for each axis. Unrecognized test names fall back to explicit discipline columns or Unknown.
7. Maximum report size remains 200 MiB.
