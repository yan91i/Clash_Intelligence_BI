# Status rules (v3.2)
- Only results with resultstatus New, Active or Resolved are used.
- Reviewed and Approved results are discarded by the server when a report is read; they are never cached, transferred, counted, filtered or displayed.
- Open = New + Active. Closed = Resolved. Resolution Rate = Closed / (Open + Closed).
- Change Tracking: a clash whose status becomes Reviewed or Approved shows as Removed on that date.

# Adding reports
Reports can only be added on the server PC: copy CSV / XLSX / XML files into clash_data\<Project>\ (file name must contain YYYYMMDD).
The browser upload button and the /api/upload endpoint have been removed.
After adding files, click Refresh Data (or enable Auto-refresh 60s).
