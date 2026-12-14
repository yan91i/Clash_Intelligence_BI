# Faster Report Loading

- Parsed reports are cached in `.report_cache` as compressed JSON; cache persists across server restarts.
- Cache key includes absolute file path, file size, and modification time in nanoseconds. Updated files are re-parsed.
- First load still parses XML/XLSX; subsequent loads skip parsing and read the cache.
- Reduced XML group-parent lookup work; chart, filter, project and report selection behavior is unchanged.
- Cache files are not exposed over HTTP. Delete `.report_cache` to force a full rebuild.
- Large files still take time to transmit and render in the browser. No benchmark or guaranteed speedup is claimed.
