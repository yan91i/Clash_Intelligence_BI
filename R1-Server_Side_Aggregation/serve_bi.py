"""
Clash Intelligence - Navisworks Clash Detection BI server (LAN edition)

Run:   python serve_bi.py            (default port 8080)
       python serve_bi.py 9000       (custom port)
Open:  http://localhost:8080/
Data:  put CSV / XLSX / XML clash reports into ./clash_data
       File names must contain the detection date: YYYYMMDD (e.g. 20250102.xml)

Dependencies: Python 3.8+, openpyxl (python -m pip install openpyxl)
"""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, unquote, parse_qs
from xml.etree import ElementTree as ET
import csv, io, json, re, os, sys, socket, datetime, threading, math, hashlib, gzip, time, zlib

try:
    from openpyxl import load_workbook
except ImportError:  # XLSX support is optional; CSV/XML still work
    load_workbook = None

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "clash_data"
DATA.mkdir(exist_ok=True)
MAX_BYTES = 200 * 1024 * 1024
LEVEL_CONFIG = ROOT / "level_config.json"
CACHE_DIR = ROOT / ".report_cache"
CACHE_DIR.mkdir(exist_ok=True)
CACHE_VERSION = "v3.1-compact"  # v3: dictionary-encoded columns + server-side detail store
EXTS = (".csv", ".xlsx", ".xml")
_cache = {}
_lock = threading.Lock()

HEADER_HINTS = ("clash", "status", "name", "guid", "test", "item", "distance", "grid")


def date_of(name):
    m = re.search(r"(20\d{2})[-_. ]?(\d{2})[-_. ]?(\d{2})", Path(name).stem)
    if not m:
        return "Undated"
    try:
        return datetime.date(*map(int, m.groups())).isoformat()
    except ValueError:
        return "Undated"


def clean(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    if isinstance(v, (datetime.date, datetime.datetime)):
        return v.isoformat()
    return str(v).strip()


def rows_from_table(table, sheet_name=None):
    """Detect the header row (Navisworks exports may have title rows) and build dict rows."""
    table = [[clean(c) for c in r] for r in table]
    header_idx = 0
    for i, r in enumerate(table[:20]):
        filled = [c for c in r if c]
        low = " ".join(filled).lower()
        if len(filled) >= 3 and sum(h in low for h in HEADER_HINTS) >= 2:
            header_idx = i
            break
    if not table:
        return []
    head = table[header_idx]
    keys, seen = [], {}
    for i, h in enumerate(head):
        k = h or f"Column{i+1}"
        if k in seen:
            seen[k] += 1
            k = f"{k}_{seen[k]}"
        else:
            seen[k] = 0
        keys.append(k)
    out = []
    for r in table[header_idx + 1:]:
        if not any(r):
            continue
        row = dict(zip(keys, r + [""] * (len(keys) - len(r))))
        if sheet_name:
            row["Sheet"] = sheet_name
        out.append(row)
    return out


def parse_csv(blob):
    for enc in ("utf-8-sig", "utf-16", "gb18030", "cp1252"):
        try:
            text = blob.decode(enc)
            break
        except UnicodeError:
            continue
    else:
        raise ValueError("Unsupported CSV encoding")
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    return rows_from_table(list(csv.reader(io.StringIO(text), dialect)))


def parse_xlsx(blob):
    if load_workbook is None:
        raise ValueError("openpyxl not installed: python -m pip install openpyxl")
    wb = load_workbook(io.BytesIO(blob), read_only=True, data_only=True)
    rows = []
    try:
        sheets = wb.worksheets
        for ws in sheets:
            table = [list(r) for r in ws.iter_rows(values_only=True)]
            part = rows_from_table(table, ws.title if len(sheets) > 1 else None)
            # A sheet without a test column but named after a clash test -> use the sheet name
            for r in part:
                if len(sheets) > 1 and not any(k.lower().replace(" ", "") in ("clashtest", "testname", "test") for k in r):
                    r["Clash Test"] = ws.title
            rows.extend(part)
    finally:
        wb.close()
    return rows


def parse_xml(blob):
    root = ET.fromstring(blob)
    rows = []
    for test in root.iter("clashtest"):
        title = test.get("name", "")
        group_of = {}
        for group_node in test.iter("clashgroup"):
            for result_node in group_node.iter("clashresult"):
                group_of[result_node] = group_node
        for res in test.iter("clashresult"):
            group = group_of.get(res)
            pos = res.find("clashpoint/pos3f")
            grid = (res.findtext("gridlocation") or "").strip()
            level = grid.split(":", 1)[1].strip() if ":" in grid else ""
            created = res.find("createddate/date")
            items, ids, layers = [], [], []
            for obj in res.findall("clashobjects/clashobject")[:2]:
                path = [n.text or "" for n in obj.findall("pathlink/node")]
                tags = {(t.findtext("name") or ""): (t.findtext("value") or "") for t in obj.findall("smarttags/smarttag")}
                attr = {(a.findtext("name") or ""): (a.findtext("value") or "") for a in obj.findall("objectattribute")}
                items.append(tags.get("Item Name") or (path[-1] if path else ""))
                layers.append(tags.get("Item Layer") or (path[2] if len(path) > 2 else (path[-1] if path else "")))
                ids.append(attr.get("Element ID") or next(iter(attr.values()), ""))
            rows.append({
                "Clash ID": res.get("guid", ""),
                "Clash Name": res.get("name", ""),
                "Status": res.get("status", "") or (res.findtext("resultstatus") or "Unknown"),
                "Clash Test": title,
                "Group Name": group.get("name", "") if group is not None else "",
                "Group GUID": group.get("guid", "") if group is not None else "",
                "Ungroup GUID": res.get("guid", "") if group is None else "",
                "Distance": res.get("distance", ""),
                "Grid Location": grid,
                "Level": level,
                "Description": res.findtext("description") or "",
                "X": pos.get("x", "") if pos is not None else "",
                "Y": pos.get("y", "") if pos is not None else "",
                "Z": pos.get("z", "") if pos is not None else "",
                "Created Date": "-".join(created.get(k, "") for k in ("year", "month", "day")) if created is not None else "",
                "Item 1": items[0] if items else "", "Item 2": items[1] if len(items) > 1 else "",
                "Item 1 ID": ids[0] if ids else "", "Item 2 ID": ids[1] if len(ids) > 1 else "",
                "Item 1 Layer": layers[0] if layers else "", "Item 2 Layer": layers[1] if len(layers) > 1 else "",
            })
    return rows


def parse(blob, name):
    ext = Path(name).suffix.lower()
    if ext == ".csv":
        rows = parse_csv(blob)
    elif ext == ".xlsx":
        rows = parse_xlsx(blob)
    elif ext == ".xml":
        rows = parse_xml(blob)
    else:
        raise ValueError("Unsupported file type")
    return rows


# ---------------------------------------------------------------------------
# Compact dataset (v3)
#   The browser only needs a small set of fields for filtering, aggregation,
#   grouped counting and GUID change tracking. Those are dictionary-encoded into
#   integer columns. Heavy text (Clash Name, Clash ID, Item 1/2, Grid ...) stays
#   on the server and is fetched on demand (Details page, CSV export, 3D click).
# ---------------------------------------------------------------------------
ALIAS = {  # identical to the alias table formerly used by the browser
    "id": ["clashid", "clashguid", "guid", "resultguid", "clashreportid", "id"],
    "name": ["clashname", "name", "clash"],
    "status": ["status", "clashstatus", "clashresultstatus", "resultstatus", "\u72b6\u6001"],
    "test": ["clashtest", "testname", "clashtestname", "test", "\u6d4b\u8bd5"],
    "d1": ["clash1discipline", "discipline1", "item1discipline", "clash1"],
    "d2": ["clash2discipline", "discipline2", "item2discipline", "clash2"],
    "zone": ["zone", "zone2", "zone4", "zonemax2", "area", "level", "floor", "storey", "gridlevel"],
    "groupGuid": ["groupguid", "clashgroupguid"], "ungroupGuid": ["ungroupguid", "ungroupedguid"],
    "group": ["groupname", "clashgroup", "group", "parentgroup", "\u5206\u7ec4"],
    "grid": ["gridlocation", "grid", "gridintersection", "\u8f74\u7f51"],
    "item1": ["item1", "item1name", "itemname1", "ungroupobject1", "object1"],
    "item2": ["item2", "item2name", "itemname2", "ungroupobject2", "object2"],
    "x": ["x", "clashx", "pointx", "clashpointx", "posx"], "y": ["y", "clashy", "pointy", "clashpointy", "posy"],
    "z": ["z", "clashz", "pointz", "clashpointz", "posz"],
    "dist": ["distance", "clashdistance", "penetration", "\u6df1\u5ea6"], "assigned": ["assignedto", "assigned"],
    "created": ["createddate", "datefound", "created"],
}
CODE_FIELDS = ["test", "status", "d1", "d2", "zone", "grid", "group", "groupGuid", "ungroupGuid", "key"]
NUM_FIELDS = ["x", "y", "z", "dist"]
DETAIL_FIELDS = ["id", "name", "item1", "item2", "grid", "assigned"]
_NUM_RE = re.compile(r"^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")


def _nk(s):
    return re.sub(r"[^a-z0-9\u4e00-\u9fff]", "", str(s).lower())


def map_fields(rows):
    heads, seen = [], set()
    for r in rows[:50]:
        for k in r:
            if k not in seen:
                seen.add(k); heads.append(k)
    by_key = {}
    for h in heads:
        by_key[_nk(h)] = h
    m = {}
    for field, names in ALIAS.items():
        for a in names:
            if a in by_key:
                m[field] = by_key[a]; break
    return m


def _num(v):
    mt = _NUM_RE.match(str(v).replace(",", "")) if v not in (None, "") else None
    if not mt:
        return None
    f = float(mt.group(0))
    return f if math.isfinite(f) else None


def build_compact(rows):
    m = map_fields(rows)
    get = lambda r, f: (str(r.get(m[f])) if r.get(m[f]) is not None else "").strip() if f in m else ""
    dicts = {f: {} for f in CODE_FIELDS}
    codes = {f: [] for f in CODE_FIELDS}
    nums = {f: [] for f in NUM_FIELDS}
    details = {f: [] for f in DETAIL_FIELDS}
    for r in rows:
        test = get(r, "test") or "Unknown"
        rid = get(r, "id")
        name = get(r, "name") or rid or "(no name)"
        vals = {"test": test, "status": get(r, "status"), "d1": get(r, "d1"), "d2": get(r, "d2"),
                "zone": get(r, "zone"), "grid": get(r, "grid"), "group": get(r, "group"),
                "groupGuid": get(r, "groupGuid"), "ungroupGuid": get(r, "ungroupGuid"),
                "key": rid or (test + "|" + name)}
        same_as_key = vals["ungroupGuid"] != "" and vals["ungroupGuid"] == vals["key"]
        for f in CODE_FIELDS:
            if f == "ungroupGuid" and same_as_key:
                codes[f].append(-1)  # -1 = identical to the row's key (avoids sending every GUID twice)
                continue
            d = dicts[f]; v = vals[f]
            i = d.get(v)
            if i is None:
                i = d[v] = len(d)
            codes[f].append(i)
        for f in NUM_FIELDS:
            nums[f].append(_num(get(r, f)))
        details["id"].append(rid); details["name"].append(name)
        for f in ("item1", "item2", "grid", "assigned"):
            details[f].append(get(r, f))
    compact = {"dict": {f: list(dicts[f]) for f in CODE_FIELDS}, "code": codes, "num": nums}
    return m, compact, details


def _report_meta(path, st, count, mapping):
    return {"file": path.name, "date": date_of(path.name), "format": path.suffix[1:].upper(),
            "modified": datetime.datetime.fromtimestamp(st.st_mtime).isoformat(timespec="seconds"),
            "count": count, "project": path.parent.name if path.parent != DATA else "(Root Reports)",
            "mapping": mapping}


def load_report(path):
    """Return {'meta','compact','details','payload'} for a report; memory + disk cached."""
    st = path.stat()
    key = (str(path.resolve()), st.st_mtime_ns, st.st_size)
    with _lock:
        if key in _cache:
            return _cache[key]
    if st.st_size > MAX_BYTES:
        raise ValueError("File over 200 MB")
    token = hashlib.sha256(repr((CACHE_VERSION, str(path.resolve()), st.st_size, st.st_mtime_ns)).encode()).hexdigest()
    cache_file = CACHE_DIR / (token + ".json.gz")
    entry = None
    if cache_file.exists():
        try:
            with gzip.open(cache_file, "rt", encoding="utf-8") as stream:
                entry = json.load(stream)
        except (OSError, ValueError):
            cache_file.unlink(missing_ok=True)
            entry = None
    if entry is None:
        rows = parse(path.read_bytes(), path.name)
        mapping, compact, details = build_compact(rows)
        del rows
        entry = {"meta": _report_meta(path, st, len(details["id"]), mapping), "compact": compact, "details": details}
        try:  # atomic cache write; never fail a load because of caching
            temp = cache_file.with_suffix(".tmp")
            with gzip.open(temp, "wt", encoding="utf-8", compresslevel=3) as stream:
                json.dump(entry, stream, ensure_ascii=False, separators=(",", ":"))
            temp.replace(cache_file)
        except OSError:
            pass
    # Pre-serialise the browser payload once (meta + compact columns, no detail text).
    entry["payload"] = json.dumps({**entry["meta"], "compact": entry["compact"]},
                                  ensure_ascii=False, separators=(",", ":"))
    with _lock:
        for k in [k for k in _cache if k[0] == str(path.resolve())]:
            del _cache[k]
        _cache[key] = entry
    return entry


def search_rows(entry, q):
    """Row indices whose name/id/item/grid/group/test/file text contains q (case-insensitive)."""
    blob = entry.get("_search")
    if blob is None:
        d, c, meta = entry["details"], entry["compact"], entry["meta"]
        tests, groups = c["dict"]["test"], c["dict"]["group"]
        fname = meta["file"].lower()
        blob = [("\u0001".join((d["name"][i], d["id"][i], d["item1"][i], d["item2"][i], d["grid"][i],
                                 groups[c["code"]["group"][i]], tests[c["code"]["test"][i]])).lower() + "\u0001" + fname)
                for i in range(len(d["id"]))]
        entry["_search"] = blob
    q = q.lower()
    return [i for i, t in enumerate(blob) if q in t]


def project_dirs():
    return {p.name:p for p in DATA.iterdir() if p.is_dir() and not p.is_symlink() and not p.name.startswith('.')}

def project_path(name):
    if name == "(Root Reports)":
        return DATA
    dirs = project_dirs()
    if name not in dirs:
        raise ValueError("Invalid project")
    return dirs[name]

def project_files(name):
    folder = project_path(name)
    return sorted(f for f in folder.iterdir() if f.is_file() and not f.is_symlink() and f.suffix.lower() in EXTS and not f.name.startswith("~$"))

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stdout.write("%s - %s\n" % (self.address_string(), fmt % args))

    def send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False, default=str).encode("utf-8")
        gz = len(body) > 2048 and "gzip" in self.headers.get("Accept-Encoding", "")
        if gz:
            body = gzip.compress(body, 5)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if gz:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        if path in ("/", "/index.html"):
            self.path = "/navisworks_clash_bi.html"
            return super().do_GET()
        if path == "/api/levels":
            try:
                levels = json.loads(LEVEL_CONFIG.read_text(encoding="utf-8")) if LEVEL_CONFIG.exists() else []
                return self.send_json({"levels": levels})
            except Exception as e:
                return self.send_json({"error": str(e)}, 500)
        if path == "/api/projects":
            projects = [{"name":name,"files":len(project_files(name))} for name in sorted(project_dirs())]
            if project_files("(Root Reports)"):
                projects.insert(0,{"name":"(Root Reports)","files":len(project_files("(Root Reports)"))})
            return self.send_json({"projects":projects})
        if path == "/api/report-files":
            try:
                project = parse_qs(urlparse(self.path).query).get("project",[""])[0]
                files = [{"name":f.name,"bytes":f.stat().st_size,"date":date_of(f.name)} for f in project_files(project)]
                return self.send_json({"files":files,"project":project})
            except ValueError as e:
                return self.send_json({"error":str(e)},400)
        if path == "/api/reports/stream":
            query = parse_qs(urlparse(self.path).query)
            try:
                files = project_files(query.get("project",[""])[0])
            except ValueError as e:
                return self.send_json({"error":str(e)},400)
            requested = set(query.get("file", []))
            files = [f for f in files if f.name in requested]
            gz = "gzip" in self.headers.get("Accept-Encoding", "")
            comp = zlib.compressobj(4, zlib.DEFLATED, 31) if gz else None  # 31 = gzip container
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
            self.send_header("Cache-Control", "no-cache, no-transform")
            self.send_header("X-Accel-Buffering", "no")
            if gz:
                self.send_header("Content-Encoding", "gzip")
            self.end_headers()
            def write(data):
                if comp:  # sync-flush after every event so progress still updates live
                    data = comp.compress(data) + comp.flush(zlib.Z_SYNC_FLUSH)
                self.wfile.write(data)
                self.wfile.flush()
            def emit(event, raw_report=None):
                if raw_report is not None:  # splice pre-serialised report JSON (no re-encoding)
                    head = json.dumps(event, ensure_ascii=False)[:-1]
                    write((head + ',"report":' + raw_report + "}\n").encode("utf-8"))
                else:
                    write((json.dumps(event, ensure_ascii=False, default=str) + "\n").encode("utf-8"))
            try:
                emit({"type":"start", "total":len(files)})
                for i, f in enumerate(files):
                    emit({"type":"progress", "stage":"parsing", "index":i, "total":len(files), "file":f.name})
                    try:
                        entry = load_report(f)
                        emit({"type":"report", "index":i+1, "total":len(files)}, entry["payload"])
                    except Exception as e:
                        emit({"type":"error", "index":i+1, "total":len(files), "file":f.name, "error":str(e)})
                emit({"type":"complete", "total":len(files)})
                if comp:
                    self.wfile.write(comp.flush())
            except (BrokenPipeError, ConnectionResetError):
                pass
            return
        if path == "/api/reports":
            reports, errors = [], []
            for f in sorted(DATA.iterdir()):
                if not f.is_file() or f.suffix.lower() not in EXTS or f.name.startswith("~$"):
                    continue
                try:
                    reports.append(load_report(f)["meta"])
                except Exception as e:  # report per-file errors instead of failing everything
                    errors.append({"file": f.name, "error": str(e)})
            return self.send_json({"reports": reports, "errors": errors,
                                   "server_time": datetime.datetime.now().isoformat(timespec="seconds")})
        if path.startswith("/clash_data") or path.startswith("/.report_cache") or path.endswith(".py") or path in ("/level_config.json", "/level_config.tmp"):
            return self.send_error(403, "Forbidden")
        return super().do_GET()

    def read_json_body(self, limit=20 * 1024 * 1024):
        size = int(self.headers.get("Content-Length", "0"))
        if size < 2 or size > limit:
            raise ValueError("Invalid request size")
        return json.loads(self.rfile.read(size).decode("utf-8"))

    def project_report(self, project, file_name, memo):
        if file_name not in memo:
            folder = project_path(project)
            f = folder / Path(file_name).name
            if f.parent != folder or not f.is_file() or f.suffix.lower() not in EXTS:
                raise ValueError("Unknown report: " + file_name)
            memo[file_name] = load_report(f)
        return memo[file_name]

    def do_POST(self):
        route = urlparse(self.path).path
        if route == "/api/details":
            # body: {"project": "...", "refs": [["20250115.xml", 12], ...]}  (max 50,000 refs)
            try:
                body = self.read_json_body()
                refs = body.get("refs") or []
                if len(refs) > 50000:
                    raise ValueError("Too many rows requested (max 50,000 per call)")
                memo, out = {}, []
                for file_name, row in refs:
                    d = self.project_report(body.get("project", ""), file_name, memo)["details"]
                    row = int(row)
                    out.append({f: d[f][row] for f in DETAIL_FIELDS} if 0 <= row < len(d["id"]) else None)
                return self.send_json({"rows": out})
            except Exception as e:
                return self.send_json({"error": str(e)}, 400)
        if route == "/api/search":
            # body: {"project": "...", "files": ["a.xml", ...], "q": "text"}
            try:
                body = self.read_json_body(1024 * 1024)
                q = str(body.get("q", "")).strip()
                if not q:
                    return self.send_json({"hits": {}})
                memo = {}
                hits = {f: search_rows(self.project_report(body.get("project", ""), f, memo), q) for f in body.get("files", [])}
                return self.send_json({"hits": hits})
            except Exception as e:
                return self.send_json({"error": str(e)}, 400)
        if urlparse(self.path).path == "/api/levels":
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if size < 2 or size > 20000:
                    raise ValueError("Level configuration must be below 20 KB")
                data = json.loads(self.rfile.read(size).decode("utf-8"))
                if not isinstance(data, list) or len(data) > 100:
                    raise ValueError("Provide up to 100 levels")
                result, names, zvals = [], set(), set()
                for row in data:
                    if not isinstance(row, dict): raise ValueError("Invalid level row")
                    name = row.get("name")
                    z = row.get("z")
                    if not isinstance(name, str) or not name.strip() or len(name) > 80:
                        raise ValueError("Level name must be 1-80 characters")
                    if isinstance(z, bool) or not isinstance(z, (int, float)) or not math.isfinite(z):
                        raise ValueError("Z must be a finite number")
                    if name.strip().casefold() in names or z in zvals:
                        raise ValueError("Duplicate level name or Z elevation")
                    names.add(name.strip().casefold()); zvals.add(z)
                    result.append({"name": name.strip(), "z": z})
                result.sort(key=lambda x: x["z"])
                temp = LEVEL_CONFIG.with_suffix(".tmp")
                temp.write_text(json.dumps(result, indent=2), encoding="utf-8")
                temp.replace(LEVEL_CONFIG)
                return self.send_json({"levels": result})
            except Exception as e:
                return self.send_json({"error": str(e)}, 400)
        if urlparse(self.path).path != "/api/upload":
            return self.send_error(404)
        try:
            name = Path(unquote(self.headers.get("X-Filename", ""))).name
            if not name or name.startswith(".") or Path(name).suffix.lower() not in EXTS:
                raise ValueError("Only .csv / .xlsx / .xml files are accepted")
            size = int(self.headers.get("Content-Length", "0"))
            if size < 1 or size > MAX_BYTES:
                raise ValueError("File must be between 1 byte and 200 MB")
            blob = self.rfile.read(size)
            rows = parse(blob, name)
            if not rows:
                raise ValueError("No clash records found in file")
            project = self.headers.get("X-Project", "")
            folder = project_path(project)
            tmp = folder / (name + ".uploading")
            tmp.write_bytes(blob)
            tmp.replace(folder / name)
            return self.send_json({"file": name, "date": date_of(name), "count": len(rows),
                                   "warning": "" if date_of(name) != "Undated" else "File name has no YYYYMMDD date"})
        except Exception as e:
            return self.send_json({"error": str(e)}, 400)


def lan_ips():
    ips = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    return sorted(i for i in ips if not i.startswith("127."))


if __name__ == "__main__":
    os.chdir(ROOT)
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("BI_PORT", "8080"))
    print("=" * 60)
    print(" Clash Intelligence BI server")
    print(f" Data folder : {DATA}")
    print(f" Local       : http://localhost:{port}/")
    for ip in lan_ips():
        print(f" LAN         : http://{ip}:{port}/")
    if load_workbook is None:
        print(" WARNING     : openpyxl not installed - XLSX import disabled")
    print(" Stop        : Ctrl+C")
    print("=" * 60)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
