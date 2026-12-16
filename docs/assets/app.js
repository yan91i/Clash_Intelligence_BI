/* Clash Intelligence – Navisworks Clash BI (ECharts edition) */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '');
const uniq = a => [...new Set(a)];
const sum = a => a.reduce((s, v) => s + v, 0);
const fmt = n => (n == null || !isFinite(n)) ? '—' : Number(n).toLocaleString('en-US', {maximumFractionDigits: 1});
const pct = (a, b) => b ? a / b * 100 : 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PALETTE = ['#3b82f6','#14b8a6','#f59e0b','#8b5cf6','#ef4444','#22c55e','#0ea5e9','#ec4899','#64748b','#84cc16','#f97316','#6366f1','#06b6d4','#a855f7','#eab308','#10b981'];
const STATUS_ORDER = ['New','Active','Resolved','Unknown'];
const STATUS_COLOR = {New:'#ef4444',Active:'#f59e0b',Resolved:'#22c55e',Unknown:'#94a3b8'};
const statusColor = s => STATUS_COLOR[s] || PALETTE[(s.length * 7) % PALETTE.length];
const DIMS = {date:'Detection Date', file:'Report File', test:'Clash Test', status:'Status', d1:'Clash 1 Discipline', d2:'Clash 2 Discipline',
  pair:'Discipline Pair', gridLevel:'Grid Location Level', zone:'Zone / Level', levelZ:'Level (Z)', group:'Clash Group', severity:'Clash Depth'};
const FILTER_DIMS = ['date','file','test','status','d1','d2','zone','gridLevel','levelZ','group'];
/* ---------- field recognition ---------- */
const nk = s => String(s).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
const ALIAS = {
  id: ['clashid','clashguid','guid','resultguid','clashreportid','id','Clashid'],
  name: ['clashname','name','clash','ClashName','Name'],
  status: ['status','clashstatus','clashresultstatus','resultstatus','\u72b6\u6001'],
  test: ['clashtest','testname','clashtestname','test','\u6d4b\u8bd5'],
  d1: ['clash1discipline','discipline1','item1discipline','clash1','Discipline1'],
  d2: ['clash2discipline','discipline2','item2discipline','clash2','Discipline2'],
  zone: ['zone','zone2','zone4','zonemax2','area','level','floor','storey','gridlevel','Zone','Level'],
  groupGuid: ['groupguid','clashgroupguid'], ungroupGuid: ['ungroupguid','ungroupedguid'],
  group: ['groupname','clashgroup','group','parentgroup','\u5206\u7ec4'],
  grid: ['gridlocation','grid','gridintersection','\u8f74\u7f51'],
  item1: ['item1','item1name','itemname1','ungroupobject1','object1'],
  item2: ['item2','item2name','itemname2','ungroupobject2','object2'],
  x: ['x','clashx','pointx','clashpointx','posx'], y: ['y','clashy','pointy','clashpointy','posy'], z: ['z','clashz','pointz','clashpointz','posz'],
  dist: ['distance','clashdistance','penetration','\u6df1\u5ea6'], assigned: ['assignedto','assigned'], created: ['createddate','datefound','created']
};
function mapFields(rows) {
  const heads = uniq(rows.slice(0, 50).flatMap(r => Object.keys(r)));
  const byKey = new Map(heads.map(h => [nk(h), h]));
  const m = {};
  for (const [f, list] of Object.entries(ALIAS)) for (const a of list) if (byKey.has(a)) { m[f] = byKey.get(a); break; }
  return m;
}
const STATUS_MAP = {new:'New',active:'Active',reviewed:'Reviewed',approved:'Approved',resolved:'Resolved',
  '\u65b0\u5efa':'New','\u6d3b\u52a8':'Active','\u5df2\u5ba1\u9605':'Reviewed','\u5df2\u6838\u51c6':'Approved','\u5df2\u89e3\u51b3':'Resolved'};
function normStatus(s) { s = esc(s).trim(); if (!s) return 'Unknown'; return STATUS_MAP[s.toLowerCase()] || s.charAt(0).toUpperCase() + s.slice(1); }
const isOpen = s => s === 'New' || s === 'Active';
const isClosed = s => s === 'Resolved';
// Reviewed and Approved results are discarded by the server and never reach the dashboard.
// Navisworks test names may start with a code such as "AR02AR02 " (discipline code + number, twice).
// That prefix is dropped everywhere the Test name is shown, filtered or split into disciplines.
function stripTestPrefix(t) {
  return String(t || '').trim().replace(/^[A-Za-z]{2}\d{2}[A-Za-z]{2}\d{2}\s+/, '') || String(t || '').trim();
}
function splitTest(t) {
  // Exact " vs " delimiter (case-insensitive), retaining the full original test name.
  const m = /^(.+?)\s+vs\s+(.+?)(?:\s+\([A-Za-z]\))?$/i.exec(String(t || '').trim());
  if (!m) return ['Unknown','Unknown'];
  return [m[1].trim(),m[2].trim()];
}
function disciplineFromSide(side) {
  const cleaned=String(side||'').trim().replace(/\s+\([A-Za-z]\)$/,'');
  return cleaned || 'Unknown';
}
function prefixOf(side) {
  const m=/^([A-Za-z]+)\d*/.exec(side);
  return m ? m[1].toUpperCase() : 'Other';
}
function severity(d) {
  if (d == null || !isFinite(d)) return 'Unknown';
  const mm = Math.abs(d) * (Math.abs(d) < 5 ? 1000 : 1);   // metres -> mm (values < 5 assumed metres)
  return mm < 10 ? '< 10 mm' : mm < 50 ? '10–50 mm' : mm < 100 ? '50–100 mm' : mm < 200 ? '100–200 mm' : '≥ 200 mm';
}
const SEV_ORDER = ['< 10 mm','10–50 mm','50–100 mm','100–200 mm','≥ 200 mm','Unknown'];
const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : null; };
let configuredLevels = [];
function levelFromZ(z) {
  if (z === null || !Number.isFinite(z) || !configuredLevels.length) return 'Unassigned';
  let result = 'Unassigned';
  for (const level of configuredLevels) {
    if (z >= level.z) result = level.name;
    else break;
  }
  return result;
}
function assignLevels() {
  for (const r of S.records) r.levelZ = levelFromZ(r.z);
  if (S.F.levelZ) for (const v of [...S.F.levelZ])
    if (!S.records.some(r => r.levelZ === v)) S.F.levelZ.delete(v);
}
// Levels are defined per project: published levels come from project_levels.json (via the manifest);
// a browser may keep its own draft per project (localStorage key clashbi.levels.<project>).
const LEVEL_KEY_PREFIX = 'clashbi.levels.';
const levelKey = () => LEVEL_KEY_PREFIX + (selectedProject || '');
const publishedLevels = () => { const p = projectInfo(selectedProject); return (p && Array.isArray(p.levels)) ? p.levels : []; };
async function fetchLevels() {
  if (!manifest) await loadManifest();
  let levels = publishedLevels(), local = null;
  try { local = JSON.parse(localStorage.getItem(levelKey()) || 'null'); } catch { local = null; }
  if (Array.isArray(local)) levels = local;
  configuredLevels = levels.slice().sort((a,b)=>a.z-b.z);
  const lm = $('levelMessage');
  if (lm) lm.textContent = Array.isArray(local) ? `Using a draft saved in this browser for ${selectedProject} (not the published levels).` : (levels.length ? `Published levels for ${selectedProject}.` : `No levels defined for ${selectedProject} yet.`);
  const t = $('levelProjectName'); if (t) t.textContent = selectedProject || '—';
  assignLevels(); drawLevelEditor();
}
function drawLevelEditor() {
  const host = $('levelRows'); if (!host) return;
  host.replaceChildren();
  for (const level of configuredLevels) addLevelRow(level.name, level.z);
  const zAvailable = S.records.filter(r=>r.z!==null && Number.isFinite(r.z)).length;
  $('levelCoverage').textContent = `${configuredLevels.length} levels defined. ${zAvailable} / ${S.records.length} clash results have valid Z coordinates. Level boundaries are lower-inclusive and upper-exclusive.`;
}
function addLevelRow(name='', z='') {
  const host = $('levelRows'), tr=document.createElement('tr');
  const n=document.createElement('input'); n.type='text'; n.value=name; n.placeholder='e.g. Level 1'; n.maxLength=80; n.setAttribute('aria-label','Level name');
  const v=document.createElement('input'); v.type='number'; v.step='any'; v.value=z; v.placeholder='e.g. 12.5'; v.setAttribute('aria-label','Minimum Z');
  const del=document.createElement('button'); del.type='button'; del.className='remove-level'; del.textContent='Remove'; del.addEventListener('click',()=>tr.remove());
  for (const node of [n,v,del]) {const td=document.createElement('td');td.append(node);tr.append(td)}host.append(tr);
}
async function saveLevels() {
  const rows=[...$('levelRows').querySelectorAll('tr')].map(tr=>{
    const [n,z]=tr.querySelectorAll('input');
    return {name:n.value.trim(), z:z.value.trim()===''?NaN:Number(z.value)};
  });
  const names=new Set(), elev=new Set();
  for (const r of rows) {
    if (!r.name || !Number.isFinite(r.z)) throw new Error('Every level needs a name and numeric Z');
    if (names.has(r.name.toLowerCase()) || elev.has(r.z)) throw new Error('Duplicate name or Z elevation');
    names.add(r.name.toLowerCase());elev.add(r.z);
  }
  rows.sort((a,b)=>a.z-b.z);
  if (!selectedProject) throw new Error('Select a project first');
  localStorage.setItem(levelKey(), JSON.stringify(rows));
  configuredLevels=rows;assignLevels();drawLevelEditor();syncFilters();update();
  // Download this project's entry for the shared dataset project_levels.json
  const entry={[selectedProject]:rows};
  const url=URL.createObjectURL(new Blob([JSON.stringify(entry,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='levels_'+selectedProject.replace(/[^A-Za-z0-9_-]/g,'_')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  $('levelMessage').textContent=`Draft saved in this browser for ${selectedProject}. To publish for everyone: python project_levels.py import <downloaded file>, then publish.bat.`;
}
/* ---------- static data layer (GitHub Pages: no server, files under data/) ---------- */
const DATA_ROOT = 'data/';
let manifest = null;
async function fetchData(url, fresh = false) {
  const res = await fetch(DATA_ROOT + url, {cache: fresh ? 'no-cache' : 'default'});
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
  let bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes[0] === 0x43 && bytes[1] === 0x49 && bytes[2] === 0x45 && bytes[3] === 0x31) {   // "CIE1" = encrypted project file
    const key = session && session.keys[url.split('/')[0]];
    if (!key) throw new Error('You do not have access to this project');
    bytes = new Uint8Array(await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes.slice(4, 16)}, key, bytes.slice(16)));
  }
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {           // gzip file (served as-is by GitHub Pages)
    if (typeof DecompressionStream === 'undefined') throw new Error('Please use a current version of Edge or Chrome');
    bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function loadManifest() {
  const m = await fetchData('manifest.json', true);
  if (m.auth) { if (!session) throw new Error('Please sign in'); m.projects = session.projects; }
  manifest = m; return manifest;
}
/* ---------- sign-in (static site: access is enforced by encryption, see access.py) ---------- */
const SESSION_KEY = 'clashbi.session';
let session = null; // {user, projects, keys: {projectDir: CryptoKey}}
const hexToBytes = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
const bytesToHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function importKeys(hexKeys) {
  const out = {};
  for (const [dir, h] of Object.entries(hexKeys)) out[dir] = await crypto.subtle.importKey('raw', hexToBytes(h), 'AES-GCM', false, ['decrypt']);
  return out;
}
async function openEnvelope(payload, save) {
  session = {user: payload.user, projects: payload.projects, keys: await importKeys(payload.keys)};
  if (save) sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));   // until the browser tab is closed
}
async function restoreSession() {
  try { const raw = sessionStorage.getItem(SESSION_KEY); if (!raw) return false; await openEnvelope(JSON.parse(raw), false); return true; }
  catch { sessionStorage.removeItem(SESSION_KEY); return false; }
}
async function signIn(name, password) {
  const m = await fetchData('manifest.json', true);
  const id = bytesToHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name.trim().toLowerCase())));
  const env = m.auth && m.auth.users[id];
  const fail = () => { throw new Error('Incorrect username or password.'); };
  if (!env) { await sleep(600); fail(); }
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const kek = await crypto.subtle.deriveKey({name: 'PBKDF2', salt: hexToBytes(env.salt), iterations: env.iter, hash: 'SHA-256'},
    base, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
  let plain;
  try { plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: hexToBytes(env.iv)}, kek, hexToBytes(env.blob)); } catch { fail(); }
  await openEnvelope(JSON.parse(new TextDecoder().decode(plain)), true);
}
function showSignedInUser() {
  if (!session) return;
  $('whoami').textContent = '👤 ' + session.user; $('whoami').hidden = false; $('signOut').hidden = false; $('signOut2').hidden = false;
}
async function startApp() {
  let m;
  try { m = await fetchData('manifest.json', true); }
  catch (e) { $('projectChooser').hidden = false; $('projectChooserStatus').textContent = 'Unable to load the site data: ' + e.message; return; }
  if (!m.auth) return showProjectChooser();                       // site built with --public
  if (!window.isSecureContext || !(window.crypto && crypto.subtle)) {
    $('signInBox').hidden = false; $('signInErr').textContent = 'Sign-in needs a secure address: open the https:// GitHub Pages link (or http://localhost).';
    $('signInForm').querySelector('button').disabled = true; return;
  }
  if (await restoreSession()) { showSignedInUser(); return showProjectChooser(); }
  $('signInBox').hidden = false; $('siUser').focus();
}
const projectInfo = name => (manifest && manifest.projects.find(p => p.name === name)) || null;
/* Compact columns from the server (v3): dictionary-encoded strings + numeric arrays.
   Heavy text (Clash Name / ID / Item 1 / Item 2 / Grid) is loaded on demand from data/<project>/<report>.d<N>.json.gz. */
const ROW_CODE = 4194304; // r.code = reportIndex * ROW_CODE + rowIndex (unique per loaded row)
function normalize(reports) {
  const out = [];
  reports.forEach((rep, fi) => {
    const c = rep.compact; if (!c) return;
    const D = c.dict, C = c.code, N = c.num, n = C.key.length;
    const testName = D.test.map(stripTestPrefix);
    const split = testName.map(t => splitTest(t));
    const statusN = D.status.map(normStatus);
    const afterColon = D.grid.map(gl => gl.includes(':') ? gl.split(':').pop().trim() : '');
    const gridLevelOf = D.grid.map((gl, k) => gl ? (afterColon[k] || gl) : 'Unknown');
    for (let i = 0; i < n; i++) {
      const ti = C.test[i], test = testName[ti], [a, b] = split[ti];
      const d1 = a !== 'Unknown' ? disciplineFromSide(a) : (D.d1[C.d1[i]] || 'Unknown');
      const d2 = b !== 'Unknown' ? disciplineFromSide(b) : (D.d2[C.d2[i]] || 'Unknown');
      const key = D.key[C.key[i]], ug = C.ungroupGuid[i] === -1 ? key : D.ungroupGuid[C.ungroupGuid[i]];
      const dist = N.dist[i], gi = C.grid[i];
      const zone = D.zone[C.zone[i]] || afterColon[gi];
      out.push({fi, ri: i, code: fi * ROW_CODE + i, groupGuid: D.groupGuid[C.groupGuid[i]], ungroupGuid: ug,
        date: rep.date, file: rep.file, key, status: statusN[C.status[i]], test, d1, d2,
        prefix1: prefixOf(d1), prefix2: prefixOf(d2), pair: d1 + ' × ' + d2, zone: zone || 'Unknown',
        group: D.group[C.group[i]] || '(Ungrouped)', gridLevel: gridLevelOf[gi],
        x: N.x[i], y: N.y[i], z: N.z[i], dist, severity: severity(dist)});
    }
  });
  for (const r of out) { r.open = isOpen(r.status); r.closed = isClosed(r.status); r.levelZ = levelFromZ(r.z); }
  return out;
}
/* ---------- on-demand detail text (server keeps it; only visible rows are fetched) ---------- */
const CHUNK_ROWS = 5000;
const DETAIL_KEYS = new Set(['id', 'name', 'item1', 'item2', 'grid', 'assigned']);
const detailCache = new Map(); // r.code -> {id, name, item1, item2, grid, assigned}
const chunkCache = new Map(); // "fi:k" -> Promise<{id:[], name:[], ...}>
function getChunk(fi, k) {
  const id = fi + ':' + k;
  if (!chunkCache.has(id)) {
    const rep = S.reports[fi];
    const pr = fetchData(`${rep._dir}/${rep._key}.d${k}.json.gz`);
    pr.catch(() => chunkCache.delete(id));
    chunkCache.set(id, pr);
  }
  return chunkCache.get(id);
}
async function requestDetails(rows) {
  const need = new Set();
  for (const r of rows) if (S.reports[r.fi]._chunks) need.add(r.fi + ':' + Math.floor(r.ri / CHUNK_ROWS));
  await Promise.all([...need].map(id => { const [fi, k] = id.split(':').map(Number); return getChunk(fi, k); }));
  const out = [];
  for (const r of rows) {
    const rep = S.reports[r.fi];
    if (!rep._chunks) { out.push({id: '—', name: '—', item1: '—', item2: '—', grid: '—', assigned: '—'}); continue; }
    const c = await getChunk(r.fi, Math.floor(r.ri / CHUNK_ROWS)), j = r.ri % CHUNK_ROWS, d = {};
    for (const f of DETAIL_KEYS) d[f] = c[f] ? c[f][j] : '';
    out.push(d);
  }
  return out;
}
async function fetchDetails(rows) {
  const need = rows.filter(r => !detailCache.has(r.code));
  for (let i = 0; i < need.length; i += 5000) {
    const chunk = need.slice(i, i + 5000), got = await requestDetails(chunk);
    got.forEach((d, k) => detailCache.set(chunk[k].code, d || {}));
  }
}
const cell = (r, k) => DETAIL_KEYS.has(k) ? (detailCache.has(r.code) ? (detailCache.get(r.code)[k] ?? '') : '…') : (r[k] ?? '');
let searchToken = 0;
const searchCache = new Map(); // fi -> Promise<string[]> (lower-case name|id|item1|item2|grid|group|test|file)
function searchIndex(fi) {
  if (!searchCache.has(fi)) searchCache.set(fi, (async () => {
    const rep = S.reports[fi], c = rep.compact, n = c.code.key.length, out = new Array(n), file = rep.file.toLowerCase();
    if (rep._chunks > 1) toast('Preparing keyword search for ' + rep.file + ' …');
    for (let k = 0; k * CHUNK_ROWS < n; k++) {
      const d = rep._chunks ? await getChunk(fi, k) : null;
      for (let j = 0; j < CHUNK_ROWS && k * CHUNK_ROWS + j < n; j++) {
        const i = k * CHUNK_ROWS + j, t = c.dict.test[c.code.test[i]], g = c.dict.group[c.code.group[i]];
        out[i] = (d ? [d.name[j], d.id[j], d.item1[j], d.item2[j], d.grid[j], g, t] : [g, t]).join('\u0001').toLowerCase() + '\u0001' + file;
      }
    }
    return out;
  })());
  return searchCache.get(fi);
}
async function runSearch(q) {
  const tok = ++searchToken;
  if (!q) { S.qHits = null; S.F.q = ''; syncFilters(); update(); return; }
  try {
    const hits = new Set();
    for (let fi = 0; fi < S.reports.length; fi++) {
      const idx = await searchIndex(fi);
      if (tok !== searchToken) return; // a newer keyword was typed meanwhile
      for (let i = 0; i < idx.length; i++) if (idx[i].includes(q)) hits.add(fi * ROW_CODE + i);
    }
    S.qHits = hits; S.F.q = q; syncFilters(); update();
  } catch (e) { toast('Search failed: ' + e.message); }
}
/* ---------- state ---------- */
const S = {reports: [], records: [], cur: [], page: 'overview', snapshot: 'latest', printing: false, sig: '',
  F: {date:new Set(), file:new Set(), test:new Set(), status:new Set(['New','Active','Resolved']), d1:new Set(), d2:new Set(), zone:new Set(), gridLevel:new Set(), levelZ:new Set(), group:new Set(),
      from:'', to:'', state:'all', q:''},
  cmp: {dates:new Set(), tests:new Set(), mode:'line'}, dt: {page:0, sortKey:'date', sortDir:-1}, dirty: new Set()};
function pass(r, except = []) {
  const F = S.F;
  for (const d of FILTER_DIMS) if (!except.includes(d) && F[d].size && !F[d].has(r[d])) return false;
  if (!except.includes('date')) {
    if (F.from && (r.date === 'Undated' || r.date < F.from)) return false;
    if (F.to && (r.date === 'Undated' || r.date > F.to)) return false;
  }
  if (F.state === 'open' && !r.open) return false;
  if (F.state === 'closed' && !r.closed) return false;
  if (F.q) {
    if (!S.qHits || !S.qHits.has(r.code)) return false; // hits computed server-side (name, id, items, grid, group, test, file)
  }
  return true;
}
const filteredRaw = (except = []) => S.records.filter(r => pass(r, except));
function collapseGroups(rows) {
  if ($('groupCountMode').value !== 'groups') return rows;
  const seen = new Set(), result = [];
  for (const r of rows) {
    const g = r.groupGuid || (r.group && r.group !== '(Ungrouped)' ? 'name:' + r.group : '');
    // Group names are only unique within their source file and clash test.
    // Keep status separate to avoid conflating Open and Resolved members.
    const key = g ? [r.date,r.file,r.test,r.status,g].join('\u0001') : null;
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    result.push(r);
  }
  return result;
}
const filtered = (except = []) => collapseGroups(filteredRaw(except));
const datesOf = R => uniq(R.map(r => r.date)).sort();
function snapRecords(R) {
  if (S.snapshot === 'all') return R;
  const ds = datesOf(R);
  const d = S.snapshot === 'latest' ? ds[ds.length - 1] : S.snapshot;
  return R.filter(r => r.date === d);
}
const snapLabel = R => S.snapshot === 'all' ? 'All Selected Dates (cumulative records)' : (S.snapshot === 'latest' ? (datesOf(R).slice(-1)[0] || '—') + ' (latest)' : S.snapshot);
function countBy(R, key, valFn) {
  const m = new Map();
  for (const r of R) { const k = typeof key === 'function' ? key(r) : r[key]; m.set(k, (m.get(k) || 0) + (valFn ? valFn(r) : 1)); }
  return m;
}
const sortedEntries = (m, desc = true) => [...m].sort((a, b) => desc ? b[1] - a[1] : a[1] - b[1]);
const orderStatus = list => [...list].sort((a, b) => (STATUS_ORDER.indexOf(a) + 99 * (STATUS_ORDER.indexOf(a) < 0)) - (STATUS_ORDER.indexOf(b) + 99 * (STATUS_ORDER.indexOf(b) < 0)) || a.localeCompare(b));
/* ---------- multi-select component ---------- */
const openPanels = new Set();
document.addEventListener('click', e => { for (const ms of openPanels) if (!ms.root.contains(e.target)) ms.close(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') for (const ms of [...openPanels]) ms.close(); });
class MultiSelect {
  constructor(host, label, set, onChange) {
    this.set = set; this.onChange = onChange; this.label = label; this.opts = [];
    this.root = document.createElement('div'); this.root.className = 'ms';
    this.btn = document.createElement('button'); this.btn.type = 'button'; this.btn.className = 'ms-btn';
    this.btn.setAttribute('aria-haspopup', 'listbox');
    this.btn.innerHTML = '<span><span class="ms-l"></span><span class="ms-v"></span></span><span class="ms-caret">▾</span>';
    this.btn.querySelector('.ms-l').textContent = label;
    this.panel = document.createElement('div'); this.panel.className = 'ms-panel'; this.panel.hidden = true;
    this.search = document.createElement('input'); this.search.type = 'search'; this.search.placeholder = 'Search…'; this.search.setAttribute('aria-label', label + ' Search');
    const acts = document.createElement('div'); acts.className = 'ms-acts';
    for (const [t, fn] of [['Select All', () => this.bulk('all')], ['Clear', () => this.bulk('none')], ['Invert Selection', () => this.bulk('invert')]]) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost small'; b.textContent = t; b.addEventListener('click', fn); acts.append(b);
    }
    this.list = document.createElement('div'); this.list.className = 'ms-list'; this.list.setAttribute('role', 'listbox'); this.list.setAttribute('aria-multiselectable', 'true');
    this.panel.append(this.search, acts, this.list); this.root.append(this.btn, this.panel); host.append(this.root);
    this.btn.addEventListener('click', () => this.panel.hidden ? this.open() : this.close());
    this.search.addEventListener('input', () => this.draw());
    this.list.addEventListener('change', e => {
      const v = e.target.value; e.target.checked ? this.set.add(v) : this.set.delete(v); this.refreshBtn(); this.onChange();
    });
  }
  open() { this.panel.hidden = false; openPanels.add(this); this.draw(); this.search.focus(); }
  close() { this.panel.hidden = true; openPanels.delete(this); }
  visibleOpts() { const q = this.search.value.trim().toLowerCase(); return this.opts.filter(o => !q || o.v.toLowerCase().includes(q)); }
  bulk(mode) {
    const vis = this.visibleOpts().map(o => o.v);
    if (mode === 'none') vis.forEach(v => this.set.delete(v));
    else if (mode === 'all') vis.forEach(v => this.set.add(v));
    else vis.forEach(v => this.set.has(v) ? this.set.delete(v) : this.set.add(v));
    this.draw(); this.refreshBtn(); this.onChange();
  }
  setOptions(opts) { this.opts = opts; for (const v of [...this.set]) if (!opts.some(o => o.v === v)) this.set.delete(v); if (!this.panel.hidden) this.draw(); this.refreshBtn(); }
  draw() {
    const frag = document.createDocumentFragment();
    for (const o of this.visibleOpts().slice(0, 600)) {
      const lab = document.createElement('label'); lab.className = 'ms-item' + (o.c === 0 ? ' zero' : '');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = o.v; cb.checked = this.set.has(o.v);
      const sp = document.createElement('span'); sp.textContent = o.v;
      const sm = document.createElement('small'); sm.textContent = o.c == null ? '' : fmt(o.c);
      lab.append(cb, sp, sm); frag.append(lab);
    }
    this.list.replaceChildren(frag);
  }
  refreshBtn() {
    const n = this.set.size, v = this.btn.querySelector('.ms-v');
    v.textContent = !n ? 'All' : n === 1 ? [...this.set][0] : `Selected ${n} items`;
    this.btn.classList.toggle('active', n > 0);
  }
}
/* ---------- ECharts helpers ---------- */
const charts = {};
const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
  for (const e of entries) { const c = echarts.getInstanceByDom(e.target); if (c && e.contentRect.width > 0) c.resize(); }
}) : null;
function chart(id) {
  const el = $(id); let c = echarts.getInstanceByDom(el);
  if (!c) { c = echarts.init(el, null, {renderer: 'canvas'}); charts[id] = c; if (ro) ro.observe(el); }
  return c;
}
function toolbox(extra = {}) {
  return {right: 4, top: 0, itemSize: 13, itemGap: 9, iconStyle: {borderColor: '#94a3b8'}, emphasis: {iconStyle: {borderColor: '#2563eb'}},
    feature: Object.assign({}, extra, {
      dataView: {readOnly: true, title: 'Data View', lang: ['Data View', 'Closed', 'Refresh']},
      saveAsImage: {title: 'Save Image', pixelRatio: 2, backgroundColor: '#fff'},
      restore: {title: 'Restore'}})};
}
function draw(id, opt, events = {}) {
  const c = chart(id);
  const o = Object.assign({color: PALETTE, animationDuration: 500,
    textStyle: {fontFamily: '"Segoe UI","Microsoft YaHei",sans-serif'}}, opt);
  o.animation = !S.printing;
  o.tooltip = Object.assign({confine: true, backgroundColor: 'rgba(15,23,42,.92)', borderWidth: 0, textStyle: {color: '#fff', fontSize: 12}}, opt.tooltip || {});
  if (opt.toolbox === false || S.printing) delete o.toolbox; else o.toolbox = opt.toolbox || toolbox();
  c.setOption(o, true);
  c.off('click');
  if (events.click) c.on('click', events.click);
  if (events.brush) { c.off('brushselected'); c.on('brushselected', events.brush); }
  return c;
}
function empty(id, text = 'No data') {
  draw(id, {toolbox: false, graphic: {type: 'text', left: 'center', top: 'middle', style: {text, fill: '#94a3b8', fontSize: 14}}});
}
const ctrl = p => !!(p && p.event && p.event.event && (p.event.event.ctrlKey || p.event.event.metaKey));
function crossFilter(dim, value, add) {
  const s = S.F[dim];
  if (add) s.has(value) ? s.delete(value) : s.add(value);
  else if (s.size === 1 && s.has(value)) s.clear();
  else { s.clear(); s.add(value); }
  syncFilters(); update();
  toast(s.size ? `Filtered ${DIMS[dim]}: ${[...s].join(', ')}` : `Removed ${DIMS[dim]} filter`);
}
const axisLabel = (w = 90) => ({width: w, overflow: 'truncate', color: '#475569', fontSize: 11});
const grid = (o = {}) => Object.assign({left: 12, right: 18, top: 36, bottom: 12, containLabel: true}, o);
const legend = (o = {}) => Object.assign({type: 'scroll', top: 2, left: 6, right: 90, itemWidth: 12, itemHeight: 9, textStyle: {fontSize: 11}}, o);
/* ---------- tables ---------- */
function table(id, heads, rows, opts = {}) {
  const host = $(id), t = document.createElement('table');
  const thead = document.createElement('thead'), tr = document.createElement('tr');
  heads.forEach((h, i) => {
    const th = document.createElement('th'); th.textContent = h;
    if (opts.num && opts.num.includes(i)) th.className = 'n';
    if (opts.onSort) { th.classList.add('sort'); th.addEventListener('click', () => opts.onSort(i)); if (opts.sortCol === i) th.textContent += opts.sortDir > 0 ? ' ▲' : ' ▼'; }
    tr.append(th);
  });
  thead.append(tr); t.append(thead);
  const tb = document.createElement('tbody');
  for (const row of rows) {
    const r = document.createElement('tr');
    row.forEach((v, i) => {
      const td = document.createElement('td');
      if (v && typeof v === 'object' && v.badge) { const b = document.createElement('span'); b.className = 'badge'; b.style.background = statusColor(v.badge); b.textContent = v.badge; td.append(b); }
      else if (v && typeof v === 'object' && 'delta' in v) { td.textContent = (v.delta > 0 ? '+' : '') + fmt(v.delta) + (v.suffix || ''); td.className = 'n ' + (v.delta > 0 ? 'pos' : v.delta < 0 ? 'neg' : ''); }
      else { td.textContent = typeof v === 'number' ? fmt(v) : esc(v); if (opts.num && opts.num.includes(i)) td.className = 'n'; }
      r.append(td);
    });
    tb.append(r);
  }
  if (!rows.length) { const r = document.createElement('tr'), td = document.createElement('td'); td.colSpan = heads.length; td.textContent = 'No data'; td.className = 'hint'; r.append(td); tb.append(r); }
  t.append(tb); host.replaceChildren(t);
}
function downloadCsv(name, heads, rows) {
  const q = v => { const s = esc(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = [heads, ...rows].map(r => r.map(q).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF' + text], {type: 'text/csv;charset=utf-8'}));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
let toastTimer;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2200); }
/* ================= KPIs ================= */
function keySet(R, d) { return new Set(R.filter(r => r.date === d).map(r => r.key)); }
function kpi(label, value, delta, color, deltaGoodWhenDown = true, suffix = '') {
  let d = '';
  if (delta != null && isFinite(delta)) {
    const cls = delta === 0 ? '' : ((delta > 0) === deltaGoodWhenDown ? 'up' : 'down');
    d = `<div class="d ${cls}">${delta > 0 ? '▲ +' : delta < 0 ? '▼ ' : '■ '}${fmt(delta)}${suffix} vs previous</div>`;
  }
  return {label, value, d, color};
}
function renderKpis(host, list) {
  const frag = document.createDocumentFragment();
  for (const k of list) {
    const el = document.createElement('div'); el.className = 'kpi'; el.style.setProperty('--c', k.color);
    const l = document.createElement('div'); l.className = 'l'; l.textContent = k.label;
    const v = document.createElement('div'); v.className = 'v'; v.textContent = k.value;
    el.append(l, v);
    if (k.d) { const w = document.createElement('div'); w.innerHTML = k.d; el.append(w.firstChild); }
    else if (k.sub) { const s = document.createElement('div'); s.className = 'd'; s.textContent = k.sub; el.append(s); }
    frag.append(el);
  }
  host.replaceChildren(frag);
}
function updateKpis() {
  const R = S.cur, ds = datesOf(R), L = ds[ds.length - 1], P = ds[ds.length - 2];
  const LR = R.filter(r => r.date === L), PR = P ? R.filter(r => r.date === P) : [];
  const lo = LR.filter(r => r.open).length, po = PR.filter(r => r.open).length;
  const lc = LR.filter(r => r.closed).length, pc = PR.filter(r => r.closed).length;
  const rate = pct(lc, lo + lc), prate = pct(pc, po + pc);
  const kL = keySet(R, L), kP = P ? keySet(R, P) : new Set();
  const nNew = P ? [...kL].filter(k => !kP.has(k)).length : null, nGone = P ? [...kP].filter(k => !kL.has(k)).length : null;
  renderKpis($('kpis'), [
    Object.assign(kpi('Latest Clash Count' + (L ? ' · ' + L : ''), fmt(LR.length), P ? LR.length - PR.length : null, '#2563eb')),
    kpi('Open Clashes (Latest)', fmt(lo), P ? lo - po : null, '#f59e0b'),
    kpi('Resolution Rate (Latest)', fmt(rate) + '%', P ? +(rate - prate).toFixed(1) : null, '#22c55e', false, ' pt'),
    {label: 'New Since Previous', value: nNew == null ? '—' : fmt(nNew), color: '#ef4444', sub: P ? 'vs ' + P : 'Requires at least 2 dates'},
    {label: 'Removed Since Previous', value: nGone == null ? '—' : fmt(nGone), color: '#14b8a6', sub: P ? 'vs ' + P : 'Requires at least 2 dates'},
    {label: 'Detection Date / File', value: ds.length + ' / ' + uniq(R.map(r => r.file)).length, color: '#8b5cf6', sub: ds.length ? ds[0] + ' → ' + L : ''},
    {label: 'Clash Tests', value: fmt(uniq(R.map(r => r.test)).length), color: '#0ea5e9', sub: 'Discipline Pair ' + uniq(R.map(r => r.pair)).length},
    {label: 'Filtered Records (All Dates)', value: fmt(R.length), color: '#64748b', sub: 'Unique Clashes ' + fmt(uniq(R.map(r => r.key)).length)}
  ]);
}
/* ================= 1. Overview ================= */
// Clash Severity: Open (New + Active) results only, NOT affected by the sidebar filters or counting mode.
// Uses every loaded report and follows only the Snapshot selector (latest date by default).
function drawSeverityOpen() {
  const OR = snapRecords(S.records).filter(r => r.open);
  if (!OR.length) return empty('ovSeverity', 'No Open clashes');
  const sv = countBy(OR, 'severity'), svCats = SEV_ORDER.filter(k => sv.has(k));
  const svCol = ['#22c55e','#84cc16','#f59e0b','#f97316','#ef4444','#94a3b8'];
  draw('ovSeverity', {tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}, formatter: p => `${p[0].name}<br>Open clashes <b>${fmt(p[0].value)}</b>`},
    grid: grid({top: 30}),
    xAxis: {type: 'category', data: svCats, axisLabel: {fontSize: 10, interval: 0}}, yAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}},
    series: [{type: 'bar', barWidth: '55%', label: {show: true, position: 'top', fontSize: 10},
      itemStyle: {borderRadius: [5, 5, 0, 0]}, emphasis: {focus: 'self'},
      data: svCats.map(k => ({value: sv.get(k), itemStyle: {color: svCol[SEV_ORDER.indexOf(k)]}}))}]});
}
function pageOverview() {
  const R = S.cur, SR = snapRecords(R);
  drawSeverityOpen();
  if (!SR.length) { ['ovStatus','ovGauge','ovTests','ovTrend','ovPair','ovZone'].forEach(id => empty(id)); return; }
  const st = countBy(SR, 'status'), sts = orderStatus([...st.keys()]);
  draw('ovStatus', {
    title: {text: fmt(SR.length), subtext: 'ClashRecords', left: 'center', top: '38%', textStyle: {fontSize: 22, fontWeight: 700}, subtextStyle: {fontSize: 11}},
    tooltip: {trigger: 'item', formatter: p => `${p.name}<br><b>${fmt(p.value)}</b> (${p.percent}%)`},
    legend: legend({bottom: 0, top: 'auto', right: 6}),
    series: [{type: 'pie', radius: ['48%', '72%'], center: ['50%', '45%'], avoidLabelOverlap: true, itemStyle: {borderColor: '#fff', borderWidth: 2, borderRadius: 5},
      label: {formatter: '{b}\n{d}%', fontSize: 11}, emphasis: {scaleSize: 10, label: {fontWeight: 'bold'}},
      data: sts.map(s => ({name: s, value: st.get(s), itemStyle: {color: statusColor(s)}, selected: S.F.status.has(s)})), selectedMode: 'multiple'}]
  }, {click: p => crossFilter('status', p.name, ctrl(p))});
  const closed = SR.filter(r => r.closed).length, rate = pct(closed, closed + SR.filter(r => r.open).length);
  draw('ovGauge', {series: [{type: 'gauge', startAngle: 210, endAngle: -30, min: 0, max: 100, radius: '88%', center: ['50%', '58%'],
    progress: {show: true, width: 16, roundCap: true, itemStyle: {color: {type: 'linear', x: 0, y: 0, x2: 1, y2: 0, colorStops: [{offset: 0, color: '#f59e0b'}, {offset: 1, color: '#22c55e'}]}}},
    axisLine: {lineStyle: {width: 16, color: [[1, '#e2e8f0']]}, roundCap: true}, pointer: {show: false}, axisTick: {show: false}, splitLine: {show: false},
    axisLabel: {distance: -42, color: '#94a3b8', fontSize: 10}, anchor: {show: false},
    title: {offsetCenter: [0, '32%'], fontSize: 12, color: '#64748b'},
    detail: {valueAnimation: true, offsetCenter: [0, '0%'], fontSize: 30, fontWeight: 700, formatter: v => v.toFixed(1) + '%', color: '#0f172a'},
    data: [{value: +rate.toFixed(1), name: `Closed ${fmt(closed)} / ${fmt(SR.length)}`}]}]});
  const tt = sortedEntries(countBy(SR, 'test')), tests = tt.map(e => e[0]);
  const byTS = countBy(SR, r => r.test + '\u0001' + r.status);
  draw('ovTests', {tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}}, legend: legend(), grid: grid({right: 30}),
    dataZoom: tests.length > 16 ? [{type: 'slider', yAxisIndex: 0, right: 2, width: 12, startValue: 0, endValue: 15, showDetail: false}, {type: 'inside', yAxisIndex: 0}] : [],
    xAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}}, yAxis: {type: 'category', inverse: true, data: tests, axisLabel: axisLabel(150)},
    series: sts.map(s => ({name: s, type: 'bar', stack: 't', barMaxWidth: 22, itemStyle: {color: statusColor(s)},
      emphasis: {focus: 'series'}, blur: {itemStyle: {opacity: .2}}, data: tests.map(t => byTS.get(t + '\u0001' + s) || 0)}))
  }, {click: p => crossFilter('test', p.name, ctrl(p))});
  const ds = datesOf(R), tot = countBy(R, 'date'), op = countBy(R.filter(r => r.open), 'date');
  const snapD = S.snapshot === 'latest' ? ds[ds.length - 1] : S.snapshot;
  draw('ovTrend', {tooltip: {trigger: 'axis'}, legend: legend(), grid: grid({top: 34}),
    xAxis: {type: 'category', data: ds, boundaryGap: false, axisLabel: {fontSize: 10}}, yAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}},
    series: [{name: 'Total', type: 'line', smooth: true, symbolSize: 8, data: ds.map(d => tot.get(d) || 0), itemStyle: {color: '#2563eb'},
      areaStyle: {color: {type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{offset: 0, color: 'rgba(37,99,235,.35)'}, {offset: 1, color: 'rgba(37,99,235,0)'}]}},
      emphasis: {scale: 1.8}, markPoint: ds.includes(snapD) ? {symbol: 'pin', symbolSize: 40, data: [{coord: [snapD, tot.get(snapD) || 0], value: 'Snapshot'}], label: {fontSize: 9}} : undefined},
      {name: 'Open', type: 'line', smooth: true, symbolSize: 7, data: ds.map(d => op.get(d) || 0), itemStyle: {color: '#f59e0b'}, emphasis: {scale: 1.8}}]
  }, {click: p => { S.snapshot = p.name; syncSnapshot(); update(); toast('Snapshot changed to ' + p.name); }});
  const tree = [];
  const p1 = countBy(SR, 'd1');
  for (const [a] of sortedEntries(p1)) {
    const kids = sortedEntries(countBy(SR.filter(r => r.d1 === a), 'd2')).map(([b, v]) => ({name: b, value: v, path: a + ' × ' + b}));
    tree.push({name: a, value: sum(kids.map(k => k.value)), children: kids});
  }
  draw('ovPair', {tooltip: {formatter: p => `${(p.treePathInfo || []).slice(1).map(x => x.name).join(' × ')}<br><b>${fmt(p.value)}</b>`},
    series: [{type: 'treemap', name: 'AllDiscipline', roam: false, nodeClick: 'zoomToNode', top: 38, bottom: 28, left: 4, right: 4, data: tree,
      breadcrumb: {bottom: 2, itemStyle: {color: '#334155'}}, label: {formatter: '{b}\n{c}', fontSize: 11},
      upperLabel: {show: true, height: 28, color: '#fff', fontWeight: 600, fontSize: 12, lineHeight: 18, verticalAlign: 'middle', padding: [5, 5, 3, 5], overflow: 'truncate'},
      levels: [{itemStyle: {borderColor: '#fff', borderWidth: 3, gapWidth: 3}, upperLabel: {show: false}},
        {colorSaturation: [0.35, 0.6], itemStyle: {borderColorSaturation: 0.65, gapWidth: 2, borderWidth: 2}}]}]});
  const levelSource = $('overviewLevelSource').value;
  const levelValue = r => levelSource === 'z' ? r.levelZ : r.gridLevel;
  const zz = sortedEntries(countBy(SR, levelValue)).slice(0, 20);
  draw('ovZone', {tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}}, grid: grid({top: 30, right: 36}),
    xAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}}, yAxis: {type: 'category', inverse: true, data: zz.map(e => e[0]), axisLabel: axisLabel(100)},
    series: [{type: 'bar', barMaxWidth: 18, label: {show: true, position: 'right', fontSize: 10}, emphasis: {focus: 'self'}, blur: {itemStyle: {opacity: .25}},
      itemStyle: {borderRadius: [0, 6, 6, 0], color: {type: 'linear', x: 0, y: 0, x2: 1, y2: 0, colorStops: [{offset: 0, color: '#93c5fd'}, {offset: 1, color: '#2563eb'}]}},
      data: zz.map(e => ({value: e[1], itemStyle: S.F[levelSource === 'z' ? 'levelZ' : 'zone'].has(e[0]) ? {color: '#f97316'} : undefined}))}]
  }, {click: p => crossFilter(levelSource === 'z' ? 'levelZ' : 'gridLevel', p.name, ctrl(p))});
}
/* ================= 2. Trend ================= */
function pageTrend() {
  const R = S.cur, ds = datesOf(R);
  if (!ds.length) { ['trTotal','trStatus','trDelta','trTests','trRiver'].forEach(id => empty(id)); table('trTable', ['Date'], []); return; }
  const tot = countBy(R, 'date'), op = countBy(R.filter(r => r.open), 'date'), cl = countBy(R.filter(r => r.closed), 'date');
  const zoom = ds.length > 10 ? [{type: 'slider', bottom: 4, height: 16}, {type: 'inside'}] : [{type: 'inside'}];
  draw('trTotal', {tooltip: {trigger: 'axis', axisPointer: {type: 'cross'}}, legend: legend(), grid: grid({right: 56, bottom: ds.length > 10 ? 30 : 12}),
    toolbox: toolbox({magicType: {type: ['line', 'bar'], title: {line: 'Line', bar: 'Bar'}}, dataZoom: {title: {zoom: 'ZoneZoom', back: 'Reset Zoom'}}}),
    dataZoom: zoom, xAxis: {type: 'category', data: ds}, yAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}},
    series: [
      {name: 'Total Clashes', type: 'bar', barMaxWidth: 46, data: ds.map(d => tot.get(d) || 0), itemStyle: {color: '#93c5fd', borderRadius: [6, 6, 0, 0]},
        emphasis: {itemStyle: {color: '#2563eb'}}, label: {show: ds.length <= 16, position: 'top', fontSize: 10},
        markLine: {symbol: 'none', data: [{type: 'average', name: 'Average'}], label: {formatter: 'Average {c}', fontSize: 10}, lineStyle: {color: '#64748b'}}},
      {name: 'Open', type: 'line', smooth: true, symbolSize: 9, data: ds.map(d => op.get(d) || 0), itemStyle: {color: '#f59e0b'}, lineStyle: {width: 3},
        emphasis: {focus: 'series', scale: 1.8}, markPoint: {data: [{type: 'max', name: 'Maximum'}, {type: 'min', name: 'Minimum'}], symbolSize: 42, label: {fontSize: 10}}},
      {name: 'Closed', type: 'line', smooth: true, symbolSize: 9, data: ds.map(d => cl.get(d) || 0), itemStyle: {color: '#22c55e'}, lineStyle: {width: 3}, emphasis: {focus: 'series', scale: 1.8}}]});
  const sts = orderStatus(uniq(R.map(r => r.status))), bySD = countBy(R, r => r.status + '\u0001' + r.date);
  draw('trStatus', {tooltip: {trigger: 'axis'}, legend: legend(), grid: grid(),
    toolbox: toolbox({magicType: {type: ['line', 'bar', 'stack'], title: {line: 'Line', bar: 'Bar', stack: 'Stacked/Grouped'}}}),
    xAxis: {type: 'category', data: ds, boundaryGap: false}, yAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}},
    series: sts.map(s => ({name: s, type: 'line', stack: 'all', smooth: true, symbol: 'circle', symbolSize: 6, areaStyle: {opacity: .75}, lineStyle: {width: 1},
      itemStyle: {color: statusColor(s)}, emphasis: {focus: 'series'}, data: ds.map(d => bySD.get(s + '\u0001' + d) || 0)}))});
  const delta = ds.slice(1).map((d, i) => (tot.get(d) || 0) - (tot.get(ds[i]) || 0));
  if (ds.length < 2) empty('trDelta', 'Requires at least two detection dates');
  else draw('trDelta', {tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}, formatter: p => `${p[0].name}<br>vs previous <b>${p[0].value > 0 ? '+' : ''}${p[0].value}</b>`},
    grid: grid({top: 30}), xAxis: {type: 'category', data: ds.slice(1)}, yAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}},
    series: [{type: 'bar', barMaxWidth: 40, label: {show: true, position: 'outside', fontSize: 10, formatter: p => (p.value > 0 ? '+' : '') + p.value},
      data: delta.map(v => ({value: v, itemStyle: {color: v > 0 ? '#ef4444' : '#22c55e', borderRadius: v > 0 ? [5, 5, 0, 0] : [0, 0, 5, 5]}}))}]});
  const topTests = sortedEntries(countBy(R, 'test')).slice(0, 14).map(e => e[0]), byTD = countBy(R, r => r.test + '\u0001' + r.date);
  draw('trTests', {tooltip: {trigger: 'axis', order: 'valueDesc'}, legend: legend({type: 'scroll'}), grid: grid({top: 40}),
    xAxis: {type: 'category', data: ds, boundaryGap: false}, yAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}},
    series: topTests.map(t => ({name: t, type: 'line', smooth: true, symbolSize: 7, data: ds.map(d => byTD.get(t + '\u0001' + d) || 0),
      emphasis: {focus: 'series', blurScope: 'coordinateSystem', scale: 2, lineStyle: {width: 4}}, blur: {lineStyle: {opacity: .12}, itemStyle: {opacity: .12}}}))});
  const rds = ds.filter(d => d !== 'Undated');
  if (rds.length < 2) empty('trRiver', 'ThemeRiver requires at least 2 valid dates');
  else draw('trRiver', {tooltip: {trigger: 'axis', axisPointer: {type: 'line', lineStyle: {color: 'rgba(0,0,0,.25)', width: 1}}},
    legend: legend({type: 'scroll'}), singleAxis: {top: 46, bottom: 34, left: 30, right: 30, type: 'time', axisLabel: {fontSize: 10}, splitLine: {show: true, lineStyle: {type: 'dashed', opacity: .3}}},
    series: [{type: 'themeRiver', emphasis: {itemStyle: {shadowBlur: 12, shadowColor: 'rgba(0,0,0,.35)'}}, label: {show: false},
      data: topTests.flatMap(t => rds.map(d => [d, byTD.get(t + '\u0001' + d) || 0, t]))}]});
  const rows = ds.map((d, i) => {
    const DR = R.filter(r => r.date === d), o = DR.filter(r => r.open).length, prev = i ? (tot.get(ds[i - 1]) || 0) : null;
    const kNow = keySet(R, d), kPrev = i ? keySet(R, ds[i - 1]) : null;
    return [d, uniq(DR.map(r => r.file)).join(', '), DR.length, kNow.size, o, DR.filter(r => r.closed).length, fmt(pct(DR.filter(r => r.closed).length, o + DR.filter(r => r.closed).length)) + '%',
      prev == null ? '—' : {delta: DR.length - prev}, prev ? {delta: +pct(DR.length - prev, prev).toFixed(1), suffix: '%'} : '—',
      kPrev ? [...kNow].filter(k => !kPrev.has(k)).length : '—', kPrev ? [...kPrev].filter(k => !kNow.has(k)).length : '—'];
  });
  table('trTable', ['Detection Date', 'File', 'Record Count', 'Unique Clashes', 'Open', 'Closed', 'Resolution Rate', 'Δ vs previous', 'Δ %', 'New', 'Removed'], rows, {num: [2, 3, 4, 5, 6, 9, 10]});
}
/* ================= 3. Test comparison ================= */
let cmpDatesMS, cmpTestsMS;
function pageCompare() {
  const B = filtered(['date', 'test']);
  const allDates = datesOf(B), allTests = uniq(B.map(r => r.test)).sort();
  const dc = countBy(B, 'date'), tc = countBy(B, 'test');
  cmpDatesMS.setOptions(allDates.map(v => ({v, c: dc.get(v) || 0})));
  cmpTestsMS.setOptions(allTests.map(v => ({v, c: tc.get(v) || 0})));
  const dates = S.cmp.dates.size ? allDates.filter(d => S.cmp.dates.has(d)) : allDates;
  let tests = S.cmp.tests.size ? allTests.filter(t => S.cmp.tests.has(t)) : allTests;
  const metric = $('cmpMetric').value, mode = S.cmp.mode, axis = $('cmpAxis').value, labels = $('cmpLabels').checked;
  const R = B.filter(r => dates.includes(r.date) && tests.includes(r.test));
  const cnt = countBy(R, r => r.test + '\u0001' + r.date), opn = countBy(R.filter(r => r.open), r => r.test + '\u0001' + r.date), dayTot = countBy(R, 'date');
  const val = (t, d) => metric === 'open' ? (opn.get(t + '\u0001' + d) || 0) : metric === 'share' ? +pct(cnt.get(t + '\u0001' + d) || 0, dayTot.get(d) || 0).toFixed(1) : (cnt.get(t + '\u0001' + d) || 0);
  const first = dates[0], last = dates[dates.length - 1];
  const sortBy = $('cmpSort').value;
  if (sortBy === 'latest') tests.sort((a, b) => val(b, last) - val(a, last));
  else if (sortBy === 'delta') tests.sort((a, b) => (val(b, last) - val(b, first)) - (val(a, last) - val(a, first)));
  const unit = metric === 'share' ? '%' : '';
  table('cmpTable', ['Clash Test', ...dates, 'Δ ' + (first || '') + ' → ' + (last || ''), 'Δ %'],
    tests.map(t => [t, ...dates.map(d => val(t, d)), {delta: +(val(t, last) - val(t, first)).toFixed(1), suffix: unit},
      val(t, first) ? {delta: +pct(val(t, last) - val(t, first), val(t, first)).toFixed(1), suffix: '%'} : '—']), {num: dates.map((_, i) => i + 1)});
  if (!dates.length || !tests.length) return empty('cmpChart', 'Select at least one date and one Clash Test');
  const cats = axis === 'test' ? tests : dates, series = axis === 'test' ? dates : tests;
  const v2 = (c, s) => axis === 'test' ? val(c, s) : val(s, c);
  const lab = {show: labels, fontSize: 10, position: mode === 'stack' ? 'inside' : 'top', formatter: p => p.value ? p.value + unit : ''};
  const emph = {focus: 'series', blurScope: 'coordinateSystem'};
  const blur = {lineStyle: {opacity: .12}, itemStyle: {opacity: .15}, label: {show: false}};
  const xCat = {type: 'category', data: cats, axisLabel: {interval: 0, rotate: cats.length > 6 ? 30 : 0, width: 130, overflow: 'truncate', fontSize: 11}, axisTick: {alignWithLabel: true}};
  const yVal = {type: 'value', axisLabel: {formatter: v => v + unit}, splitLine: {lineStyle: {type: 'dashed'}}};
  const zoom = cats.length > 14 ? [{type: 'slider', bottom: 2, height: 14, startValue: 0, endValue: 13}, {type: 'inside'}] : [];
  const base = {legend: legend({type: 'scroll', right: 120}), grid: grid({top: 44, bottom: zoom.length ? 30 : 12}),
    toolbox: toolbox({magicType: {type: ['line', 'bar', 'stack'], title: {line: 'Line', bar: 'Bar', stack: 'Stacked'}}})};
  if (mode === 'line' || mode === 'bar' || mode === 'stack') {
    draw('cmpChart', Object.assign(base, {tooltip: {trigger: 'axis', axisPointer: {type: mode === 'line' ? 'line' : 'shadow'}, order: 'valueDesc'},
      dataZoom: zoom, xAxis: xCat, yAxis: yVal,
      series: series.map(s => mode === 'line'
        ? {name: s, type: 'line', smooth: .25, symbol: 'circle', symbolSize: 8, lineStyle: {width: 2.5}, label: lab, data: cats.map(c => v2(c, s)),
           emphasis: Object.assign({scale: 2.2, lineStyle: {width: 5}, label: {show: true, fontWeight: 'bold'}}, emph), blur}
        : {name: s, type: 'bar', stack: mode === 'stack' ? 'all' : undefined, barMaxWidth: 34, label: lab, data: cats.map(c => v2(c, s)),
           itemStyle: {borderRadius: mode === 'stack' ? 0 : [4, 4, 0, 0]}, emphasis: Object.assign({label: {show: true}}, emph), blur})}),
      {click: p => crossFilter(axis === 'test' ? 'test' : 'date', p.name, ctrl(p))});
  } else if (mode === 'radar') {
    if (cats.length < 3) return empty('cmpChart', 'Radar chart requires at least 3 categories');
    const mx = Math.max(1, ...series.flatMap(s => cats.map(c => v2(c, s))));
    draw('cmpChart', {legend: legend({type: 'scroll'}), tooltip: {trigger: 'item'},
      radar: {center: ['50%', '56%'], radius: '68%', indicator: cats.map(c => ({name: c.length > 18 ? c.slice(0, 17) + '…' : c, max: Math.ceil(mx * 1.1)})),
        splitArea: {areaStyle: {color: ['#f8fafc', '#f1f5f9']}}, axisName: {color: '#475569', fontSize: 11}},
      series: [{type: 'radar', symbolSize: 6, emphasis: {focus: 'series', lineStyle: {width: 4}, areaStyle: {opacity: .35}}, blur: {lineStyle: {opacity: .1}, areaStyle: {opacity: .02}},
        areaStyle: {opacity: .08}, data: series.map(s => ({name: s, value: cats.map(c => v2(c, s))}))}]});
  } else if (mode === 'heat') {
    const data = [], mx = [];
    series.forEach((s, j) => cats.forEach((c, i) => { const v = v2(c, s); data.push([i, j, v]); mx.push(v); }));
    draw('cmpChart', {tooltip: {position: 'top', formatter: p => `${series[p.value[1]]} · ${cats[p.value[0]]}<br><b>${p.value[2]}${unit}</b>`},
      grid: grid({top: 20, bottom: 56}), xAxis: Object.assign({}, xCat, {splitArea: {show: true}}), yAxis: {type: 'category', data: series, axisLabel: axisLabel(140), splitArea: {show: true}},
      visualMap: {min: 0, max: Math.max(1, ...mx), calculable: true, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 160, inRange: {color: ['#f8fafc', '#bfdbfe', '#3b82f6', '#1e3a8a']}},
      series: [{type: 'heatmap', data, label: {show: cats.length * series.length <= 300, fontSize: 10}, emphasis: {itemStyle: {shadowBlur: 10, shadowColor: 'rgba(0,0,0,.4)', borderColor: '#0f172a', borderWidth: 1}}}]});
  } else if (mode === 'slope') {
    if (dates.length < 2) return empty('cmpChart', 'First vs LastRequires at least 2 dates');
    draw('cmpChart', {legend: legend({type: 'scroll'}), tooltip: {trigger: 'item', formatter: p => `${p.seriesName}<br>${p.name}: <b>${p.value}${unit}</b>`},
      grid: grid({left: 60, right: 60, top: 44}), xAxis: {type: 'category', data: [first, last], boundaryGap: false, axisLabel: {fontWeight: 'bold'}},
      yAxis: Object.assign({}, yVal),
      series: tests.map(t => {
        const a = val(t, first), b = val(t, last);
        return {name: t, type: 'line', symbolSize: 10, data: [a, b], lineStyle: {width: 2.5, color: b > a ? '#ef4444' : b < a ? '#22c55e' : '#94a3b8'},
          itemStyle: {color: b > a ? '#ef4444' : b < a ? '#22c55e' : '#94a3b8'}, label: {show: labels || tests.length <= 12, position: 'right', fontSize: 10,
            formatter: p => p.dataIndex === 1 ? `${t.slice(0, 16)} ${b - a > 0 ? '+' : ''}${(b - a).toFixed(metric === 'share' ? 1 : 0)}` : ''},
          emphasis: {focus: 'series', scale: 2, lineStyle: {width: 5}}, blur};
      })});
  }
}
/* ================= 4. Change tracking ================= */
function pageChange() {
  const B = filtered(['date']), ds = datesOf(B);
  for (const [id, def] of [['chgBase', ds[ds.length - 2] || ds[0]], ['chgTarget', ds[ds.length - 1]]]) {
    const sel = $(id), prev = sel.value; sel.replaceChildren(...ds.map(d => new Option(d, d)));
    sel.value = ds.includes(prev) ? prev : (def || '');
  }
  const bd = $('chgBase').value, td = $('chgTarget').value;
  const ids = ['chgSankey', 'chgWaterfall', 'chgMatrix', 'chgTests'];
  if (ds.length < 2 || !bd || !td || bd === td) {
    renderKpis($('chgKpis'), [{label: 'Note', value: '—', sub: 'Select two differentDetection Date (Requires at least 2 dates ofReport)', color: '#94a3b8'}]);
    ids.forEach(id => empty(id, 'Select two differentDetection Date')); table('chgTable', ['Clash Test'], []); return;
  }
  const mB = new Map(B.filter(r => r.date === bd).map(r => [r.key, r])), mT = new Map(B.filter(r => r.date === td).map(r => [r.key, r]));
  const NEW = [...mT.values()].filter(r => !mB.has(r.key)), GONE = [...mB.values()].filter(r => !mT.has(r.key));
  const PER = [...mT.values()].filter(r => mB.has(r.key)), CHG = PER.filter(r => mB.get(r.key).status !== r.status);
  const nowRes = PER.filter(r => r.closed && !mB.get(r.key).closed).length;
  renderKpis($('chgKpis'), [
    {label: 'Baseline ' + bd, value: fmt(mB.size), color: '#64748b'}, {label: 'Comparison ' + td, value: fmt(mT.size), color: '#2563eb', d: `<div class="d ${mT.size > mB.size ? 'up' : 'down'}">${mT.size - mB.size > 0 ? '+' : ''}${fmt(mT.size - mB.size)} Net Change</div>`},
    {label: 'New Clashes', value: fmt(NEW.length), color: '#ef4444', sub: 'Present in comparison, absent from baseline'},
    {label: 'Removed / Removed', value: fmt(GONE.length), color: '#22c55e', sub: 'present in baseline, Comparison DateNot Present'},
    {label: 'Persistent', value: fmt(PER.length), color: '#f59e0b', sub: `status changes ${fmt(CHG.length)}`},
    {label: 'Changed to Closed', value: fmt(nowRes), color: '#14b8a6', sub: 'Still present, status changed to Resolved'}]);
  const NA = '(Not Present)', GONE_N = '(Removed)';
  const links = new Map(), add = (a, b) => links.set(a + '\u0001' + b, (links.get(a + '\u0001' + b) || 0) + 1);
  PER.forEach(r => add('Baseline·' + mB.get(r.key).status, 'Comparison·' + r.status));
  NEW.forEach(r => add('Baseline·' + NA, 'Comparison·' + r.status));
  GONE.forEach(r => add('Baseline·' + r.status, 'Comparison·' + GONE_N));
  const nodes = uniq([...links.keys()].flatMap(k => k.split('\u0001')));
  // base nodes: sum of outgoing flows; target nodes: sum of incoming flows
  const nodeTotal = n => sum([...links].filter(([k]) => n.startsWith('Baseline') ? k.startsWith(n + '\u0001') : k.endsWith('\u0001' + n)).map(e => e[1]));
  const ncol = n => { const s = n.split('·')[1]; return s === NA ? '#cbd5e1' : s === GONE_N ? '#16a34a' : statusColor(s); };
  draw('chgSankey', {tooltip: {trigger: 'item', formatter: p => p.dataType === 'edge' ? `${p.data.source} → ${p.data.target}<br><b>${fmt(p.value)}</b>` : `${p.name}<br><b>${fmt(p.data.value)}</b>`},
    series: [{type: 'sankey', left: 10, right: 120, top: 20, bottom: 10, nodeGap: 12, nodeWidth: 18, layoutIterations: 64, emphasis: {focus: 'adjacency'},
      lineStyle: {color: 'gradient', curveness: .5, opacity: .35}, label: {fontSize: 12, formatter: p => `${p.name}  ${fmt(p.data.value)}`},
      data: nodes.map(n => ({name: n, value: nodeTotal(n), itemStyle: {color: ncol(n), borderColor: ncol(n)}})),
      links: [...links].map(([k, v]) => { const [s, t] = k.split('\u0001'); return {source: s, target: t, value: v}; })}]});
  const b0 = mB.size, helper = [0, b0, b0 + NEW.length - GONE.length, 0], vals = [b0, NEW.length, GONE.length, mT.size];
  draw('chgWaterfall', {tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}, formatter: p => `${p[1].name}<br><b>${fmt(p[1].value)}</b>`},
    grid: grid({top: 30}), xAxis: {type: 'category', data: ['Baseline ' + bd, '＋ New', '－ Removed', 'Comparison ' + td], axisLabel: {interval: 0, fontSize: 11}},
    yAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}},
    series: [{type: 'bar', stack: 'w', itemStyle: {color: 'transparent'}, emphasis: {disabled: true}, data: helper, silent: true},
      {type: 'bar', stack: 'w', barMaxWidth: 70, label: {show: true, position: 'top', fontWeight: 'bold'},
        data: vals.map((v, i) => ({value: v, itemStyle: {color: ['#64748b', '#ef4444', '#22c55e', '#2563eb'][i], borderRadius: [5, 5, 0, 0]}}))}]});
  const ys = [...orderStatus(uniq([...mB.values()].map(r => r.status))), NA], xs = [...orderStatus(uniq([...mT.values()].map(r => r.status))), GONE_N];
  const cell = new Map();
  for (const [k, v] of links) { const [a, b] = k.split('\u0001'); cell.set(a.split('·')[1] + '\u0001' + b.split('·')[1], v); }
  const hd = []; ys.forEach((y, j) => xs.forEach((x, i) => { const v = cell.get(y + '\u0001' + x) || 0; if (!(y === NA && x === GONE_N)) hd.push([i, j, v]); }));
  draw('chgMatrix', {tooltip: {formatter: p => `Baseline ${ys[p.value[1]]} → Comparison ${xs[p.value[0]]}<br><b>${fmt(p.value[2])}</b>`},
    grid: grid({top: 20, bottom: 50}), xAxis: {type: 'category', data: xs, name: 'Comparison', nameLocation: 'middle', nameGap: 26, splitArea: {show: true}, axisLabel: {fontSize: 10, interval: 0}},
    yAxis: {type: 'category', data: ys, inverse: true, splitArea: {show: true}, axisLabel: {formatter: v => 'Baseline ' + v, fontSize: 10}},
    visualMap: {min: 0, max: Math.max(1, ...hd.map(d => d[2])), show: false, inRange: {color: ['#f8fafc', '#fde68a', '#f97316', '#b91c1c']}},
    series: [{type: 'heatmap', data: hd, label: {show: true, fontSize: 11}, emphasis: {itemStyle: {shadowBlur: 10, shadowColor: 'rgba(0,0,0,.4)'}}}]});
  const tests = uniq([...mB.values(), ...mT.values()].map(r => r.test));
  const nT = countBy(NEW, 'test'), gT = countBy(GONE, 'test'), bT = countBy([...mB.values()], 'test'), tT = countBy([...mT.values()], 'test');
  const pT = countBy(PER, 'test'), cT = countBy(CHG, 'test');
  const order = tests.sort((a, b) => ((nT.get(b) || 0) - (gT.get(b) || 0)) - ((nT.get(a) || 0) - (gT.get(a) || 0)));
  draw('chgTests', {tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}, formatter: p => `${p[0].name}<br>New <b>${fmt(Math.abs(p[0].value))}</b><br>Removed <b>${fmt(Math.abs(p[1].value))}</b>`},
    legend: legend(), grid: grid({top: 34}), xAxis: {type: 'value', axisLabel: {formatter: v => Math.abs(v)}, splitLine: {lineStyle: {type: 'dashed'}}},
    yAxis: {type: 'category', data: order, inverse: true, axisLabel: axisLabel(150), axisTick: {show: false}},
    dataZoom: order.length > 18 ? [{type: 'slider', yAxisIndex: 0, right: 2, width: 12, startValue: 0, endValue: 17, showDetail: false}] : [],
    series: [{name: 'New', type: 'bar', stack: 'c', barMaxWidth: 18, itemStyle: {color: '#ef4444', borderRadius: [0, 5, 5, 0]}, label: {show: true, position: 'right', fontSize: 10, formatter: p => p.value || ''}, emphasis: {focus: 'series'}, data: order.map(t => nT.get(t) || 0)},
      {name: 'Removed', type: 'bar', stack: 'c', barMaxWidth: 18, itemStyle: {color: '#22c55e', borderRadius: [5, 0, 0, 5]}, label: {show: true, position: 'left', fontSize: 10, formatter: p => p.value ? -p.value : ''}, emphasis: {focus: 'series'}, data: order.map(t => -(gT.get(t) || 0))}]
  }, {click: p => crossFilter('test', p.name, ctrl(p))});
  table('chgTable', ['Clash Test', 'Baseline ' + bd, 'Comparison ' + td, 'New', 'Removed', 'Persistent', 'Status Changes', 'Net Change', 'Net Change %'],
    order.map(t => { const b = bT.get(t) || 0, a = tT.get(t) || 0; return [t, b, a, nT.get(t) || 0, gT.get(t) || 0, pT.get(t) || 0, cT.get(t) || 0, {delta: a - b}, b ? {delta: +pct(a - b, b).toFixed(1), suffix: '%'} : '—']; }),
    {num: [1, 2, 3, 4, 5, 6]});
}
/* ================= 5. Discipline matrix ================= */
const MATRIX_WINDOW = 30; // initial number of rows / columns shown in the Clash Matrix (zoom or drag the sliders to see more)
/* ---------- Clash priority (App L - Clash Matrix v5.1a) ----------
   1 = Red (1st priority), 2 = Orange (2nd), 3 = Yellow (3rd). Verified against Attachment E - Clash Matrix Rev.1.xlsx (304 ticked cells); do not edit.
   Keys are "<group>-<sub-discipline>" exactly as parsed from Clash Test names (e.g. "AR-EW", "ST-RF ST"). */
const CLASH_PRIORITY = {
  'AR-EW': {"AR-EW": 2},
  'AR-IW': {"AR-IW": 3},
  'AR-FL': {"AR-EW": 3, "AR-IW": 3, "AR-FL": 3},
  'AR-CL': {"AR-EW": 3, "AR-IW": 2, "AR-CL": 3},
  'ST-RF ST': {"AR-EW": 1, "AR-IW": 3, "ST-RF ST": 3},
  'ST-BD ST': {"AR-EW": 2, "AR-IW": 2, "AR-FL": 3, "AR-CL": 3, "ST-RF ST": 3, "ST-BD ST": 3},
  'ST-SS': {"AR-EW": 3, "AR-IW": 3, "AR-FL": 3, "AR-CL": 2, "ST-RF ST": 3, "ST-BD ST": 3, "ST-SS": 1},
  'UU-SE': {"ST-SS": 1, "UU-SE": 3},
  'UU-LT': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3},
  'UU-TG': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3},
  'UU-FW': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3, "UU-FW": 3},
  'UU-SW': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3, "UU-FW": 3, "UU-SW": 3},
  'UU-DR': {"ST-SS": 1, "UU-SE": 1, "UU-LT": 1, "UU-TG": 1, "UU-FW": 1, "UU-SW": 1, "UU-DR": 1},
  'UU-CLP': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3, "UU-FW": 3, "UU-SW": 3, "UU-DR": 1, "UU-CLP": 3},
  'UU-AA': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3, "UU-FW": 3, "UU-SW": 3, "UU-DR": 1, "UU-CLP": 3, "UU-AA": 3},
  'UU-PM': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3, "UU-FW": 3, "UU-SW": 3, "UU-DR": 1, "UU-CLP": 3, "UU-AA": 3, "UU-PM": 3},
  'UU-CW': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3, "UU-FW": 3, "UU-SW": 3, "UU-DR": 1, "UU-CLP": 3, "UU-AA": 3, "UU-PM": 3, "UU-CW": 3},
  'UU-TEL': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3, "UU-FW": 3, "UU-SW": 3, "UU-DR": 1, "UU-CLP": 3, "UU-AA": 3, "UU-PM": 3, "UU-CW": 3, "UU-TEL": 3},
  'UU-IR': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3, "UU-FW": 3, "UU-SW": 3, "UU-DR": 1, "UU-CLP": 3, "UU-AA": 3, "UU-PM": 3, "UU-CW": 3, "UU-TEL": 3, "UU-IR": 3},
  'UU-AFL': {"ST-SS": 1, "UU-SE": 3, "UU-LT": 3, "UU-TG": 3, "UU-FW": 3, "UU-SW": 3, "UU-DR": 1, "UU-CLP": 3, "UU-AA": 3, "UU-PM": 3, "UU-CW": 3, "UU-TEL": 3, "UU-IR": 3, "UU-AFL": 3},
  'BS-HVAC': {"AR": 1, "ST-RF ST": 1, "ST-BD ST": 1, "BS-HVAC": 1},
  'BS-FS': {"AR": 3, "ST-RF ST": 2, "ST-BD ST": 2, "BS-HVAC": 1, "BS-FS": 3},
  'BS-EL': {"AR": 3, "ST-RF ST": 2, "ST-BD ST": 2, "BS-HVAC": 1, "BS-FS": 3, "BS-EL": 3},
  'BS-PL': {"AR": 3, "ST-RF ST": 2, "ST-BD ST": 2, "BS-HVAC": 1, "BS-FS": 3, "BS-EL": 3, "BS-PL": 3},
  'BS-DR': {"AR": 2, "ST-RF ST": 1, "ST-BD ST": 1, "ST-SS": 1, "UU": 1, "BS-HVAC": 1, "BS-FS": 1, "BS-EL": 1, "BS-PL": 1, "BS-DR": 1},
  'CV-TP': {"AR-EW": 3, "AR-FL": 3, "CV-TP": 3},
  'CV-SF': {"AR-EW": 3, "AR-FL": 3, "UU-SW": 2, "UU-DR": 2, "UU-CLP": 2, "UU-AA": 2, "UU-PM": 2, "UU-CW": 2, "UU-TEL": 2, "UU-IR": 2, "UU-AFL": 2, "CV-TP": 3, "CV-SF": 3},
  'CV-BG': {"AR-EW": 3, "UU-SW": 2, "UU-DR": 2, "UU-CLP": 2, "UU-AA": 2, "UU-PM": 2, "UU-CW": 2, "UU-TEL": 2, "UU-IR": 2, "UU-AFL": 2, "CV-TP": 3, "CV-SF": 3, "CV-BG": 3},
  'CV-RD': {"AR-EW": 3, "AR-FL": 3, "CV-TP": 3, "CV-SF": 3, "CV-BG": 3, "CV-RD": 3},
  'CV-TS': {"AR-EW": 3, "CV-TP": 3, "CV-SF": 3, "CV-BG": 3, "CV-RD": 3, "CV-TS": 3},
  'CV-TN': {"AR-EW": 3, "ST-SS": 1, "UU-SW": 2, "UU-DR": 2, "UU-CLP": 2, "UU-AA": 2, "UU-PM": 2, "UU-CW": 2, "UU-TEL": 2, "UU-IR": 2, "UU-AFL": 2, "CV-TP": 3, "CV-SF": 3, "CV-BG": 3, "CV-RD": 3, "CV-TS": 3, "CV-TN": 3},
  'AS-IAS': {"AR-IW": 3, "AR-FL": 3, "AR-CL": 2, "ST-RF ST": 3, "ST-BD ST": 3, "ST-SS": 3, "BS-HVAC": 2, "BS-FS": 2, "BS-EL": 2, "BS-PL": 2, "BS-DR": 2, "AS-IAS": 3},
  'AS-AFA&AFS': {"ST-SS": 3, "UU-SW": 2, "UU-DR": 2, "UU-CLP": 2, "UU-AA": 2, "UU-PM": 2, "UU-CW": 2, "UU-TEL": 2, "UU-IR": 2, "UU-AFL": 2, "CV-TP": 2, "CV-SF": 2, "CV-BG": 2, "CV-RD": 2, "CV-TN": 2, "AS-AFA&AFS": 1},
  'AS-BHS': {"AR-IW": 2, "AR-FL": 3, "AR-CL": 3, "ST-RF ST": 3, "ST-BD ST": 3, "ST-SS": 1, "UU-SW": 3, "UU-DR": 3, "UU-CLP": 3, "UU-AA": 3, "UU-PM": 3, "UU-CW": 3, "UU-TEL": 3, "UU-IR": 3, "UU-AFL": 3, "BS-HVAC": 2, "BS-FS": 2, "BS-EL": 2, "BS-PL": 2, "BS-DR": 2, "AS-IAS": 2, "AS-BHS": 2},
  'AS-APM': {"AR-IW": 3, "ST-RF ST": 3, "ST-BD ST": 3, "ST-SS": 1, "UU-SW": 3, "UU-DR": 3, "UU-CLP": 3, "UU-AA": 3, "UU-PM": 3, "UU-CW": 3, "UU-TEL": 3, "UU-IR": 3, "UU-AFL": 3, "BS-HVAC": 2, "BS-FS": 2, "BS-EL": 2, "BS-PL": 2, "BS-DR": 2, "AS-IAS": 2, "AS-BHS": 2, "AS-APM": 2},
  'DE': {"AR-EW": 2, "AR-IW": 2, "AR-FL": 3, "AR-CL": 2, "ST-BD ST": 1, "BS-HVAC": 1, "BS-FS": 1, "BS-EL": 1, "BS-PL": 1, "BS-DR": 1, "AS-IAS": 1, "AS-AFA&AFS": 1, "AS-BHS": 1, "AS-APM": 1, "DE": 3},
};
const PRIORITY_ORDER = ["AR", "AR-EW", "AR-IW", "AR-FL", "AR-CL", "ST", "ST-RF ST", "ST-BD ST", "ST-SS", "UU", "UU-SE", "UU-LT", "UU-TG", "UU-FW", "UU-SW", "UU-DR", "UU-CLP", "UU-AA", "UU-PM", "UU-CW", "UU-TEL", "UU-IR", "UU-AFL", "BS", "BS-HVAC", "BS-FS", "BS-EL", "BS-PL", "BS-DR", "CV", "CV-TP", "CV-SF", "CV-BG", "CV-RD", "CV-TS", "CV-TN", "AS", "AS-IAS", "AS-AFA&AFS", "AS-BHS", "AS-APM", "DE"];
const PRIORITY_STYLE = {1: {name: '1st (Red)', color: '#ff0000', text: '#ffffff'}, 2: {name: '2nd (Orange)', color: '#ffc000', text: '#1f2937'},
  3: {name: '3rd (Yellow)', color: '#ffff00', text: '#1f2937'}, 0: {name: 'Not in matrix', color: '#e5e7eb', text: '#334155'}};
const normDisc = s => String(s || '').toUpperCase().replace(/\s+/g, ' ').replace(/\s*-\s*/g, '-').trim();
const PRIORITY_INDEX = (() => { const m = new Map(); for (const [r, cs] of Object.entries(CLASH_PRIORITY)) for (const [c, v] of Object.entries(cs)) m.set(normDisc(r) + '|' + normDisc(c), v); return m; })();
// The reference matrix is triangular: look up both orientations.
// Big-discipline prefixes (AR, ST, UU, BS, CV, AS / SAS, DE) are ignored when placing a Clash Test side into
// the App L matrix: "HVAC", "BS-HVAC", "BS HVAC" all match BS-HVAC. Only "DR" exists in two groups (UU / BS);
// it is resolved by the other side of the pair (ticked cell wins, then same big discipline, then the first).
// If no sub-discipline cell is ticked, the pair falls back to the big-discipline cell App L ticks instead
// (e.g. BS-HVAC × AR-EW -> BS-HVAC × AR, BS-DR × UU-SE -> BS-DR × UU).
const BIG = ['AR', 'ST', 'UU', 'BS', 'CV', 'AS', 'SAS', 'DE'];
const stripBig = s => normDisc(s).replace(new RegExp('^(' + BIG.join('|') + ')[- ]+(?=\\S)'), '');
const groupOf = n => { const m = normDisc(n).match(/^([A-Z]+)(?:-|$)/); const g = m ? m[1] : ''; return g === 'SAS' ? 'AS' : g; };
const SUB_CANDIDATES = (() => { const m = new Map();
  for (const k of PRIORITY_ORDER) { const n = normDisc(k); if (BIG.includes(n)) continue; const b = stripBig(k);
    if (!m.has(b)) m.set(b, []); if (!m.get(b).includes(n)) m.get(b).push(n); }
  return m; })();
const candidatesOf = s => { const n = normDisc(s);
  if (n === 'SAS') return ['AS']; if (PRIORITY_RANK.has(n)) return [n]; return SUB_CANDIDATES.get(stripBig(s)) || []; };
const withGroup = list => uniq([...list, ...list.map(groupOf).filter(g => PRIORITY_RANK.has(g))]);
const placeCache = new Map();
function placePair(d1, d2) {   // -> {key, ambiguous, group} | null ; key = "<row>|<col>" of a ticked App L cell
  const ck = d1 + '\u0001' + d2; if (placeCache.has(ck)) return placeCache.get(ck);
  const find = (A, B) => { const hits = [];
    for (const a of A) for (const b of B) for (const key of [a + '|' + b, b + '|' + a]) if (PRIORITY_INDEX.has(key) && !hits.includes(key)) hits.push(key);
    return hits; };
  const A = candidatesOf(d1), B = candidatesOf(d2);
  let hits = find(A, B), group = false;
  if (!hits.length) { hits = find(withGroup(A), withGroup(B)); group = hits.length > 0; }
  let res = null;
  if (hits.length) {
    const same = hits.filter(k => { const [x, y] = k.split('|'); return groupOf(x) === groupOf(y); });
    const pick = same.length === 1 ? same : hits;
    res = {key: pick[0], ambiguous: pick.length > 1, group};
  }
  placeCache.set(ck, res); return res;
}
const priorityOf = (a, b) => PRIORITY_INDEX.get(normDisc(a) + '|' + normDisc(b)) || PRIORITY_INDEX.get(normDisc(b) + '|' + normDisc(a)) || 0;
const PRIORITY_RANK = new Map(PRIORITY_ORDER.map((k, i) => [normDisc(k), i]));
/* ---------- Clash Matrix with Priority (App L layout) ----------
   Fixed rows/columns in App L order. Only cells ticked in App L (= having a priority) show data;
   blank App L cells never show data, even if such clashes exist. A clash pair is placed in the App L
   cell row×column, or column×row when App L defines the pair only in the other orientation. */
function drawPriorityMatrix(SR) {
  const rows = PRIORITY_ORDER, cols = PRIORITY_ORDER, ri = new Map(rows.map((r, i) => [normDisc(r), i]));
  const cnt = new Map(); let skipped = 0, ambiguous = 0, grouped = 0;
  for (const r of SR) {
    const pl = placePair(r.d1, r.d2);
    if (!pl) { skipped++; continue; }
    if (pl.ambiguous) ambiguous++; if (pl.group) grouped++;
    cnt.set(pl.key, (cnt.get(pl.key) || 0) + 1);
  }
  const data = [];
  for (const [key, pr] of PRIORITY_INDEX) {
    const [a, b] = key.split('|'), v = cnt.get(key) || 0, st = PRIORITY_STYLE[pr];
    data.push({value: [ri.get(b), ri.get(a), v, pr], itemStyle: {color: st.color, opacity: v ? 1 : 0.3},
      label: {show: v > 0, color: st.text, fontWeight: pr === 1 ? 'bold' : 'normal'}});
  }
  const shown = SR.length - skipped;
  $('mxPrioHint').textContent = `${fmt(shown)} of ${fmt(SR.length)} clashes fall in App L ticked cells; ${fmt(skipped)} are in blank cells or pairs not in App L and are not shown. Big-discipline prefixes (AR-, ST-, UU-, BS-, CV-, AS-) are ignored when matching.` + (grouped ? ` ${fmt(grouped)} clashes were placed in a big-discipline cell (e.g. BS-HVAC × AR).` : '') + (ambiguous ? ` ${fmt(ambiguous)} clashes matched more than one cell (e.g. DR) and were put in the first.` : '');
  const ch = draw('mxPrio', {tooltip: {formatter: p => `${rows[p.value[1]]} × ${cols[p.value[0]]}<br><b>${fmt(p.value[2])}</b> clashes<br>Priority: ${PRIORITY_STYLE[p.value[3]].name}`},
    toolbox: toolbox({dataZoom: {title: {zoom: 'Box Zoom', back: 'Undo Zoom'}}}),
    grid: grid({top: 118, bottom: 44, left: 138, right: 40}),
    xAxis: {type: 'category', data: cols, position: 'top', splitArea: {show: false}, axisLabel: {interval: 0, rotate: 60, fontSize: 11}},
    yAxis: {type: 'category', data: rows, inverse: true, splitArea: {show: false}, axisLabel: {interval: 0, fontSize: 11, width: 92, overflow: 'truncate'}},
    dataZoom: [
      {type: 'slider', xAxisIndex: 0, bottom: 14, height: 14, showDetail: false, filterMode: 'filter', startValue: 0, endValue: Math.min(cols.length, MATRIX_WINDOW) - 1, brushSelect: false},
      {type: 'slider', yAxisIndex: 0, right: 6, width: 14, showDetail: false, filterMode: 'filter', startValue: 0, endValue: Math.min(rows.length, MATRIX_WINDOW) - 1, brushSelect: false},
      {type: 'inside', xAxisIndex: 0, filterMode: 'filter', zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false, moveOnMouseMove: true},
      {type: 'inside', yAxisIndex: 0, filterMode: 'filter', zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false, moveOnMouseMove: true}],
    series: [{type: 'heatmap', data, label: {show: true, fontSize: 11, formatter: p => p.value[2] ? fmt(p.value[2]) : ''},
      itemStyle: {borderColor: '#94a3b8', borderWidth: 1},
      emphasis: {itemStyle: {shadowBlur: 12, shadowColor: 'rgba(0,0,0,.45)', borderColor: '#0f172a', borderWidth: 2}}}]
  }, {click: p => { if (!p.value[2]) return; const a = rows[p.value[1]], b = cols[p.value[0]];
      // filter every clash placed in this cell (both orientations, with or without BS-/UU- prefix)
      const cellKey = normDisc(a) + '|' + normDisc(b), hit = SR.filter(r => { const pl = placePair(r.d1, r.d2); return pl && pl.key === cellKey; });
      S.F.d1 = new Set(uniq(hit.map(r => r.d1))); S.F.d2 = new Set(uniq(hit.map(r => r.d2)));
      syncFilters(); update(); toast(`Filtered ${a} × ${b}`); }});
  return ch;
}
function pageMatrix() {
  const SR = snapRecords(S.cur);
  if (!SR.length) { ['mxHeat', 'mxPrio', 'mxGraph', 'mxSun', 'mxPairStatus'].forEach(id => empty(id)); return; }
  // App L Clash Matrix reference: AR, ST, UU, BS, CV, AS, DE, then other disciplines.
  // Sort sub-disciplines numerically (AR01, AR02, ..., ST01) rather than by clash count.
  const matrixGroups=['AR','ST','UU','BS','CV','AS','DE'];
  const disciplineSort=(a,b)=>{
    const norm=x=>String(x).toUpperCase().replace(/[^A-Z0-9]/g,'');
    const group=x=>{const v=norm(x);return matrixGroups.find(g=>v.startsWith(g))||v.match(/^[A-Z]+/)?.[0]||'ZZ';};
    const ga=group(a),gb=group(b),ia=matrixGroups.indexOf(ga),ib=matrixGroups.indexOf(gb);
    const ra=ia<0?matrixGroups.length:ia,rb=ib<0?matrixGroups.length:ib;
    return ra-rb || (ra===matrixGroups.length?ga.localeCompare(gb):0) || String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:'base'});
  };
  const d1s=uniq(SR.map(r=>r.d1)).sort(disciplineSort), d2s=uniq(SR.map(r=>r.d2)).sort(disciplineSort);
  const axisGroups = values => {const out=[];for(let i=0;i<values.length;){const name=prefixOf(values[i]);let end=i+1;while(end<values.length&&prefixOf(values[end])===name)end++;out.push({name,start:i,end});i=end;}return out;};
  const xGroups=axisGroups(d2s),yGroups=axisGroups(d1s);
  const c = countBy(SR, r => r.d1 + '\u0001' + r.d2), data = [];
  d1s.forEach((a, j) => d2s.forEach((b, i) => { const v = c.get(a + '\u0001' + b); if (v) data.push([i, j, v]); }));
  const xEnd = Math.min(d2s.length, MATRIX_WINDOW) - 1, yEnd = Math.min(d1s.length, MATRIX_WINDOW) - 1;
  const zoomX = d2s.length > MATRIX_WINDOW, zoomY = d1s.length > MATRIX_WINDOW;
  const matrixChart = draw('mxHeat', {graphic: [], tooltip: {formatter: p => `${d1s[p.value[1]]} × ${d2s[p.value[0]]}<br><b>${fmt(p.value[2])}</b> clashes`},
    toolbox: toolbox({dataZoom: {title: {zoom: 'Box Zoom', back: 'Undo Zoom'}}}),
    grid: grid({top: 118, bottom: 74, left: 138, right: 40}),
    xAxis: {type: 'category', data: d2s, position: 'top', splitArea: {show: true}, axisLabel: {interval: 0, rotate: Math.min(d2s.length, MATRIX_WINDOW) > 10 ? 60 : 0, fontSize: 11, hideOverlap: false}},
    yAxis: {type: 'category', data: d1s, inverse: true, splitArea: {show: true}, axisLabel: {interval: 0, fontSize: 11, width: 92, overflow: 'truncate'}},
    // Zoom: drag the sliders, use the Box Zoom tool, or hold Ctrl + mouse wheel over the matrix; drag the matrix to pan.
    dataZoom: [
      {type: 'slider', xAxisIndex: 0, bottom: 44, height: 14, showDetail: false, filterMode: 'filter', startValue: 0, endValue: xEnd, brushSelect: false},
      {type: 'slider', yAxisIndex: 0, right: 6, width: 14, showDetail: false, filterMode: 'filter', startValue: 0, endValue: yEnd, brushSelect: false},
      {type: 'inside', xAxisIndex: 0, filterMode: 'filter', zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false, moveOnMouseMove: true},
      {type: 'inside', yAxisIndex: 0, filterMode: 'filter', zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false, moveOnMouseMove: true}],
    visualMap: {min: 0, max: Math.max(1, ...data.map(d => d[2])), calculable: true, orient: 'horizontal', left: 'center', bottom: 4, itemHeight: 200, text: ['High', 'Low'],
      inRange: {color: ['#eff6ff', '#93c5fd', '#3b82f6', '#1d4ed8', '#172554']}},
    series: [{type: 'heatmap', data, label: {show: true, fontSize: 11}, itemStyle: {borderColor: '#fff', borderWidth: 2, borderRadius: 3},
      emphasis: {itemStyle: {shadowBlur: 12, shadowColor: 'rgba(0,0,0,.45)', borderColor: '#f97316', borderWidth: 2}}}]
  }, {click: p => { const a = d1s[p.value[1]], b = d2s[p.value[0]]; const add = ctrl(p); if (!add) { S.F.d1.clear(); S.F.d2.clear(); } S.F.d1.add(a); S.F.d2.add(b); syncFilters(); update(); toast(`Filtered ${a} × ${b}`); }});
  // Discipline group bands (AR, ST ...) follow the visible zoom window.
  const drawGroups = () => {
    if (matrixChart.isDisposed()) return;
    const gm = matrixChart.getModel().getComponent('grid', 0); if (!gm || !gm.coordinateSystem) return;
    const rect = gm.coordinateSystem.getRect(), out = [];
    const visible = (axis, g) => { const px = [];
      for (let i = g.start; i < g.end; i++) { const v = matrixChart.convertToPixel(axis, i);
        if (Number.isFinite(v) && (axis.xAxisIndex === 0 ? v >= rect.x - 1 && v <= rect.x + rect.width + 1 : v >= rect.y - 1 && v <= rect.y + rect.height + 1)) px.push(v); }
      return px; };
    xGroups.forEach(g => { const px = visible({xAxisIndex: 0}, g); if (px.length) out.push({type: 'text', silent: true, style: {x: (Math.min(...px) + Math.max(...px)) / 2, y: 13, text: g.name, fill: '#1e3a5f', font: 'bold 12px Segoe UI', textAlign: 'center'}}); });
    yGroups.forEach(g => { const px = visible({yAxisIndex: 0}, g); if (px.length) out.push({type: 'text', silent: true, style: {x: 12, y: (Math.min(...px) + Math.max(...px)) / 2, text: g.name, fill: '#1e3a5f', font: 'bold 12px Segoe UI', textVerticalAlign: 'middle'}}); });
    matrixChart.setOption({graphic: out}, {replaceMerge: ['graphic']});
  };
  drawGroups();
  matrixChart.off('datazoom'); matrixChart.on('datazoom', () => requestAnimationFrame(drawGroups));
  matrixChart.off('restore'); matrixChart.on('restore', () => setTimeout(drawGroups, 0));
  $('mxHint').textContent = (zoomX || zoomY)
    ? `Showing the first ${MATRIX_WINDOW} of ${d1s.length} × ${d2s.length} disciplines. Drag the sliders, use Box Zoom, or Ctrl + mouse wheel to zoom; drag to pan.`
    : 'Drag the sliders, use Box Zoom, or Ctrl + mouse wheel to zoom; drag to pan.';
  const inv = new Map(), self = new Map(), edges = new Map();
  for (const r of SR) {
    inv.set(r.d1, (inv.get(r.d1) || 0) + 1); if (r.d2 !== r.d1) inv.set(r.d2, (inv.get(r.d2) || 0) + 1);
    if (r.d1 === r.d2) self.set(r.d1, (self.get(r.d1) || 0) + 1);
    else { const k = [r.d1, r.d2].sort().join('\u0001'); edges.set(k, (edges.get(k) || 0) + 1); }
  }
  const mxN = Math.max(1, ...inv.values()), mxE = Math.max(1, ...edges.values());
  draw('mxGraph', {tooltip: {formatter: p => p.dataType === 'edge' ? `${p.data.source} ↔ ${p.data.target}<br><b>${fmt(p.data.value)}</b>` : `${p.name}<br>InvolvedClash <b>${fmt(p.value)}</b><br>DisciplineInternal ${fmt(self.get(p.name) || 0)}`},
    series: [{type: 'graph', layout: 'circular', circular: {rotateLabel: true}, roam: true, top: 60, bottom: 60, left: 70, right: 70,
      label: {show: true, position: 'right', fontSize: 12, fontWeight: 600}, emphasis: {focus: 'adjacency', lineStyle: {width: 10}},
      data: [...inv].map(([n, v], i) => ({name: n, value: v, symbolSize: 16 + 44 * Math.sqrt(v / mxN), itemStyle: {color: PALETTE[i % PALETTE.length]}})),
      links: [...edges].map(([k, v]) => { const [s, t] = k.split('\u0001'); return {source: s, target: t, value: v, lineStyle: {width: 1 + 11 * v / mxE}}; }),
      lineStyle: {color: 'source', curveness: .3, opacity: .55}}]});
  drawPriorityMatrix(SR);
  drawMatrixSunburst(SR);
  const tp = sortedEntries(countBy(SR, 'pair')).slice(0, 25).map(e => e[0]), sts = orderStatus(uniq(SR.map(r => r.status))), ps = countBy(SR, r => r.pair + '\u0001' + r.status);
  draw('mxPairStatus', {tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}}, legend: legend(), grid: grid({top: 36}),
    toolbox: toolbox({magicType: {type: ['stack', 'bar'], title: {stack: 'Stacked/Grouped', bar: 'Bar'}}}),
    xAxis: {type: 'category', data: tp, axisLabel: {interval: 0, rotate: 35, fontSize: 10}}, yAxis: {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}},
    series: sts.map(s => ({name: s, type: 'bar', stack: 'p', barMaxWidth: 30, itemStyle: {color: statusColor(s)}, emphasis: {focus: 'series'}, blur: {itemStyle: {opacity: .15}},
      data: tp.map(p => ps.get(p + '\u0001' + s) || 0)}))
  }, {click: p => { const [a, b] = p.name.split(' × '); S.F.d1 = new Set([a]); S.F.d2 = new Set([b]); syncFilters(); update(); }});
}
/* ---------- Sunburst (moved here from the former Hierarchy Analysis page) ---------- */
const HDIMS = ['levelZ','pair', 'd1', 'd2', 'test', 'status', 'zone', 'group', 'severity', 'date', 'file'];
function buildTree(R, levels, top, valFn) {
  if (!levels.length) return [];
  const [lv, ...rest] = levels, groups = new Map();
  for (const r of R) { const k = r[lv]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  let ents = [...groups].map(([k, rs]) => [k, rs, sum(rs.map(valFn))]).filter(e => e[2] > 0).sort((a, b) => b[2] - a[2]);
  if (ents.length > top) { const other = ents.slice(top).flatMap(e => e[1]); ents = ents.slice(0, top); ents.push(['Other (' + (groups.size - top) + ')', other, sum(other.map(valFn))]); }
  return ents.map(([k, rs, v]) => {
    const n = {name: String(k), value: v, dim: lv};
    if (lv === 'status') n.itemStyle = {color: statusColor(k)};
    const kids = buildTree(rs, rest, top, valFn); if (kids.length) n.children = kids;
    return n;
  });
}
function drawMatrixSunburst(SR = snapRecords(S.cur)) {
  const levels = ['hL1', 'hL2', 'hL3'].map(id => $(id).value).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
  const top = +$('hTop').value, valFn = $('hMetric').value === 'open' ? (r => r.open ? 1 : 0) : (() => 1);
  const tree = buildTree(SR, levels, top, valFn);
  if (!tree.length) return empty('mxSun');
  const path = p => (p.treePathInfo || []).slice(1).map(x => x.name).join(' › ');
  draw('mxSun', {tooltip: {formatter: p => `${path(p)}<br><b>${fmt(p.value)}</b>`},
    series: [{type: 'sunburst', data: tree, radius: [30, '94%'], center: ['50%', '52%'], sort: undefined, nodeClick: 'rootToNode',
      emphasis: {focus: 'ancestor'}, blur: {itemStyle: {opacity: .25}}, itemStyle: {borderColor: '#fff', borderWidth: 2, borderRadius: 4},
      levels: [{}, {r0: 30, r: '42%', label: {rotate: 'tangential', fontSize: 11, minAngle: 8}},
        {r0: '42%', r: '72%', label: {align: 'right', fontSize: 10, minAngle: 6}}, {r0: '72%', r: '94%', label: {position: 'outside', fontSize: 9, minAngle: 5, silent: false}}]}]});
}
/* ================= 7. Spatial ================= */
let spSeries = [];
/* ================= 7. Spatial: three offline Plotly 3D charts ================= */
const spatial3dIds = ['spXY','spHeat','spXZ'];
let spatial3dRows = [];
function plot3d(id, traces, layout) {
  const el = $(id);
  if (typeof Plotly === 'undefined') { el.textContent = '3D library missing: vendor/plotly.min.js'; return; }
  const base = {paper_bgcolor:'#fff',plot_bgcolor:'#fff',margin:{l:4,r:4,t:16,b:4},
    font:{family:'Segoe UI, Arial, sans-serif',size:11,color:'#41536b'},showlegend:true,
    legend:{orientation:'h',x:0,y:1.07,bgcolor:'rgba(255,255,255,.85)'},
    scene:{aspectmode:'data',xaxis:{title:'X',backgroundcolor:'#f8fafc',gridcolor:'#e2e8f0',showbackground:true},
      yaxis:{title:'Y',backgroundcolor:'#f8fafc',gridcolor:'#e2e8f0',showbackground:true},
      zaxis:{title:'Z (Elevation)',backgroundcolor:'#f8fafc',gridcolor:'#e2e8f0',showbackground:true},
      camera:{eye:{x:1.55,y:1.55,z:.85}}}};
  const cfg={responsive:true,displaylogo:false,scrollZoom:true,modeBarButtonsToRemove:['lasso2d','select2d'],toImageButtonOptions:{format:'png',scale:2,filename:'clash_'+id}};
  Plotly.react(el,traces,Object.assign(base,layout||{}),cfg).then(()=>{
    if (el.removeAllListeners) el.removeAllListeners('plotly_click');
    el.on('plotly_click',event=>{
      const point=event.points&&event.points[0];if(!point)return;
      const index=point.customdata;
      const r=Number.isInteger(index)?spatial3dRows[index]:null;
      if(!r)return;
      const show=()=>{const d=detailCache.get(r.code)||{};
        $('spSelInfo').textContent=`Selected: ${d.name||d.id||'Clash'} · ${r.test} · Z ${r.z}`;
        table('spTable',['Detection Date','Clash Test','Clash Name','Status','Zone','X','Y','Z','Clash ID'],
          [[r.date,r.test,d.name??'…',r.status,r.zone,r.x,r.y,r.z,d.id??'…']]);};
      show(); if(!detailCache.has(r.code)) fetchDetails([r]).then(show).catch(e=>toast('Unable to load clash details: '+e.message));
    });
  }).catch(e=>{console.error('3D render error',id,e);el.textContent='Unable to render 3D chart: '+e.message;});
}
function spatialEmpty(text) {
  for (const id of spatial3dIds) {
    const el=$(id);
    if(typeof Plotly!=='undefined' && el.data) Plotly.purge(el);
    el.textContent=text;
    el.style.display='flex';el.style.alignItems='center';el.style.justifyContent='center';el.style.color='#94a3b8';
  }
  table('spTable',['Information'],[[text]]);
}
const MAX_3D_POINTS = 30000; // WebGL point budget per 3D chart; hotspots always use every point
function sampleIndices(n, max) {
  if (n <= max) return Array.from({length: n}, (_, i) => i);
  const step = n / max, out = new Array(max);
  for (let k = 0; k < max; k++) out[k] = Math.floor(k * step); // even stride keeps status/space proportions
  return out;
}
function pageSpatial() {
  const SR=snapRecords(S.cur);
  const points=SR.filter(r=>Number.isFinite(r.x)&&Number.isFinite(r.y)&&Number.isFinite(r.z));
  if(!points.length) {spatialEmpty('No valid X / Y / Z coordinates in the selected clash results.');return;}
  for(const id of spatial3dIds){const el=$(id);el.style.display='block';el.style.color='';}
  spatial3dRows=points;
  const shown=sampleIndices(points.length,MAX_3D_POINTS), sampled=shown.length<points.length;
  const statuses=orderStatus(uniq(points.map(r=>r.status)));
  const colors={New:'#ef4444',Active:'#f59e0b',Resolved:'#22c55e'};
  const hover=r=>`${r.test}<br>Status: ${r.status}<br>Zone: ${r.zone}<br>X: ${r.x}<br>Y: ${r.y}<br>Z: ${r.z}<br><i>Click for clash name / ID</i>`;
  // 1. 3D point cloud (sampled for WebGL); customdata = index into the full point list.
  const cloud=statuses.map(status=>{
    const idx=shown.filter(i=>points[i].status===status);
    return {type:'scatter3d',mode:'markers',name:status,
      x:idx.map(i=>points[i].x),y:idx.map(i=>points[i].y),z:idx.map(i=>points[i].z),
      customdata:idx,text:idx.map(i=>hover(points[i])),hovertemplate:'%{text}<extra></extra>',
      marker:{size:4,opacity:.8,color:colors[status]||'#64748b',line:{width:.25,color:'#fff'}}};
  });
  plot3d('spXY',cloud,{scene:{aspectmode:'data',camera:{eye:{x:1.7,y:1.4,z:.9}}}});
  // 2. 3D hotspot density from ALL points (voxel bins; no sampling).
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity,zmin=Infinity,zmax=-Infinity;
  for(const r of points){if(r.x<xmin)xmin=r.x;if(r.x>xmax)xmax=r.x;if(r.y<ymin)ymin=r.y;if(r.y>ymax)ymax=r.y;if(r.z<zmin)zmin=r.z;if(r.z>zmax)zmax=r.z;}
  const NX=14,NY=14,NZ=9;
  const bin=(v,min,max,n)=>max===min?0:Math.min(n-1,Math.floor((v-min)/(max-min)*n));
  const bins=new Map();
  points.forEach((r,i)=>{const key=bin(r.x,xmin,xmax,NX)*10000+bin(r.y,ymin,ymax,NY)*100+bin(r.z,zmin,zmax,NZ);
    let c=bins.get(key);if(!c){c={x:0,y:0,z:0,n:0,first:i};bins.set(key,c)}c.x+=r.x;c.y+=r.y;c.z+=r.z;c.n++;});
  const vox=[...bins.values()];let mx=1;for(const v of vox)if(v.n>mx)mx=v.n;
  plot3d('spHeat',[{type:'scatter3d',mode:'markers',name:'3D Density',showlegend:false,
    x:vox.map(v=>v.x/v.n),y:vox.map(v=>v.y/v.n),z:vox.map(v=>v.z/v.n),customdata:vox.map(v=>v.first),
    text:vox.map(v=>`${v.n} clashes in 3D spatial bin`),hovertemplate:'%{text}<br>X %{x:.2f}<br>Y %{y:.2f}<br>Z %{z:.2f}<extra></extra>',
    marker:{size:vox.map(v=>5+19*Math.cbrt(v.n/mx)),opacity:.75,color:vox.map(v=>v.n),colorscale:'YlOrRd',showscale:true,
      colorbar:{title:'Clashes',thickness:10,len:.65},line:{color:'#fff',width:.3}}}],
    {scene:{aspectmode:'data',camera:{eye:{x:1.3,y:1.5,z:1.2}}}});
  // 3. 3D elevation scatter (same sample); color encodes Z.
  const order=[...shown].sort((a,b)=>points[a].z-points[b].z);
  plot3d('spXZ',[{type:'scatter3d',mode:'markers',name:'Elevation',showlegend:false,
    x:order.map(i=>points[i].x),y:order.map(i=>points[i].y),z:order.map(i=>points[i].z),customdata:order,
    text:order.map(i=>hover(points[i])),hovertemplate:'%{text}<extra></extra>',
    marker:{size:4.5,opacity:.85,color:order.map(i=>points[i].z),colorscale:'Viridis',showscale:true,
      colorbar:{title:'Z',thickness:10,len:.7},line:{width:.2,color:'#fff'}}}],
    {scene:{aspectmode:'data',camera:{eye:{x:1.8,y:.65,z:1.15}}}});
  $('spSelInfo').textContent=`${fmt(points.length)} clashes with valid X, Y and Z`+
    (sampled?` · point views show an even sample of ${fmt(shown.length)} (hotspots use all points)`:'')+'. Orbit: drag · Zoom: wheel · Inspect: click point.';
  table('spTable',['Information'],[['Click any 3D point to inspect its clash record. All three views respect the existing filters.']]);
}
/* ================= 8. Chart builder ================= */
let builderPivot = {heads: [], rows: []};
function metricFn(m) {
  const mm = r => r.dist == null ? null : Math.abs(r.dist) * (Math.abs(r.dist) < 5 ? 1000 : 1);
  return {count: rs => rs.length, unique: rs => new Set(rs.map(r => r.key)).size, open: rs => rs.filter(r => r.open).length,
    closed: rs => rs.filter(r => r.closed).length, rate: rs => { const c = rs.filter(r => r.closed).length, o = rs.filter(r => r.open).length; return c + o ? +pct(c, c + o).toFixed(1) : 0; },
    dist: rs => { const v = rs.map(mm).filter(x => x != null); return v.length ? +(sum(v) / v.length).toFixed(1) : 0; }}[m];
}
function pageBuilder() {
  const RR = $('bScope').value === 'snap' ? snapRecords(S.cur) : S.cur;
  const X = $('bX').value, SD = $('bS').value === X ? '' : $('bS').value, M = $('bM').value, T = $('bT').value, top = +$('bTop').value, sortBy = $('bSort').value, labels = $('bLabels').checked;
  const mf = metricFn(M), mName = $('bM').selectedOptions[0].textContent;
  const gx = new Map(); for (const r of RR) { if (!gx.has(r[X])) gx.set(r[X], []); gx.get(r[X]).push(r); }
  let xs = [...gx.keys()].map(k => [k, mf(gx.get(k))]);
  if (sortBy === 'name' || X === 'date') xs.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  else xs.sort((a, b) => sortBy === 'asc' ? a[1] - b[1] : b[1] - a[1]);
  if (X === 'status') xs.sort((a, b) => STATUS_ORDER.indexOf(a[0]) - STATUS_ORDER.indexOf(b[0]));
  if (X === 'severity') xs.sort((a, b) => SEV_ORDER.indexOf(a[0]) - SEV_ORDER.indexOf(b[0]));
  const truncated = xs.length > top; xs = xs.slice(0, top);
  const cats = xs.map(e => String(e[0]));
  let sers = [];
  if (SD) { const t = new Map(); for (const r of RR) if (gx.has(r[X]) && cats.includes(String(r[X]))) t.set(r[SD], (t.get(r[SD]) || 0) + 1);
    sers = [...t].sort((a, b) => b[1] - a[1]).slice(0, 15).map(e => String(e[0]));
    if (SD === 'status') sers = orderStatus(sers); if (SD === 'date') sers.sort(); }
  const cell = (c, s) => mf(gx.get(xs[cats.indexOf(c)][0]).filter(r => !SD || String(r[SD]) === s));
  const M2 = SD ? sers.map(s => cats.map(c => cell(c, s))) : [cats.map((_, i) => xs[i][1])];
  const names = SD ? sers : [mName];
  const color = (s, i) => SD === 'status' ? statusColor(s) : PALETTE[i % PALETTE.length];
  builderPivot = {heads: [DIMS[X], ...(SD ? sers : []), 'Total ' + mName], rows: cats.map((c, i) => [c, ...(SD ? sers.map((_, j) => M2[j][i]) : []), xs[i][1]])};
  table('bTable', builderPivot.heads, builderPivot.rows, {num: builderPivot.heads.map((_, i) => i).slice(1)});
  if (truncated) $('bTable').insertAdjacentHTML('beforeend', '<div class="hint" style="padding:6px 10px">Showing first ' + top + ' items (adjust in “Top” settings)</div>');
  if (!cats.length) return empty('bChart');
  const lab = {show: labels, fontSize: 10}, emph = {focus: 'series', blurScope: 'coordinateSystem'}, blur = {itemStyle: {opacity: .15}, lineStyle: {opacity: .12}};
  const xCat = {type: 'category', data: cats, axisLabel: {interval: 0, rotate: cats.length > 8 ? 35 : 0, width: 120, overflow: 'truncate', fontSize: 11}};
  const yVal = {type: 'value', splitLine: {lineStyle: {type: 'dashed'}}};
  const click = {click: p => { if (FILTER_DIMS.includes(X) && cats.includes(p.name)) crossFilter(X, p.name, ctrl(p)); }};
  const cart = (type, extra = {}) => draw('bChart', Object.assign({tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}}, legend: legend({right: 120}), grid: grid({top: 44}),
    toolbox: toolbox({magicType: {type: ['line', 'bar', 'stack'], title: {line: 'Line', bar: 'Bar', stack: 'Stacked'}}}), dataZoom: cats.length > 30 ? [{type: 'slider', bottom: 2, height: 14}, {type: 'inside'}] : []}, extra), click);
  const one = names.length === 1;
  switch (T) {
    case 'bar': case 'stack': case 'line': case 'area': case 'stackarea': {
      const isLine = ['line', 'area', 'stackarea'].includes(T), stack = (T === 'stack' || T === 'stackarea') ? 's' : undefined;
      cart(T, {xAxis: Object.assign(xCat, {boundaryGap: !isLine}), yAxis: yVal, series: names.map((n, i) => ({name: n, type: isLine ? 'line' : 'bar', stack, smooth: isLine,
        symbolSize: 7, barMaxWidth: 40, label: Object.assign({position: stack && !isLine ? 'inside' : 'top'}, lab), areaStyle: T === 'line' ? undefined : (isLine ? {opacity: .35} : undefined),
        itemStyle: Object.assign({color: one ? undefined : color(n, i)}, isLine ? {} : {borderRadius: stack ? 0 : [4, 4, 0, 0]}),
        colorBy: one && !isLine ? 'data' : 'series', emphasis: Object.assign({scale: 1.8}, emph), blur, data: M2[i]}))}); break; }
    case 'pct': {
      const tot = cats.map((_, k) => sum(M2.map(a => a[k])) || 1);
      cart(T, {tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}, valueFormatter: v => v + '%'}, xAxis: xCat, yAxis: {type: 'value', max: 100, axisLabel: {formatter: '{value}%'}},
        series: names.map((n, i) => ({name: n, type: 'bar', stack: 'p', barMaxWidth: 40, itemStyle: {color: color(n, i)}, label: Object.assign({position: 'inside', formatter: p => p.value >= 6 ? p.value + '%' : ''}, lab),
          emphasis: emph, blur, data: M2[i].map((v, k) => +(v / tot[k] * 100).toFixed(1))}))}); break; }
    case 'hbar':
      cart(T, {xAxis: yVal, yAxis: {type: 'category', data: cats, inverse: true, axisLabel: axisLabel(150)}, dataZoom: [],
        series: names.map((n, i) => ({name: n, type: 'bar', stack: SD ? 's' : undefined, barMaxWidth: 20, colorBy: one ? 'data' : 'series', itemStyle: {color: one ? undefined : color(n, i), borderRadius: SD ? 0 : [0, 5, 5, 0]},
          label: Object.assign({position: SD ? 'inside' : 'right'}, lab), emphasis: emph, blur, data: M2[i]}))}); break;
    case 'polar':
      draw('bChart', {tooltip: {trigger: 'item'}, legend: legend(), polar: {radius: [30, '78%'], center: ['50%', '55%']}, angleAxis: {type: 'value', startAngle: 90},
        radiusAxis: {type: 'category', data: cats, axisLabel: {fontSize: 10, width: 90, overflow: 'truncate'}, z: 10},
        series: names.map((n, i) => ({name: n, type: 'bar', coordinateSystem: 'polar', stack: SD ? 's' : undefined, colorBy: one ? 'data' : 'series',
          itemStyle: {color: one ? undefined : color(n, i)}, emphasis: emph, blur, label: {show: labels, position: 'middle', fontSize: 9}, data: M2[i]}))}, click); break;
    case 'pareto': {
      const tot = sum(xs.map(e => e[1])) || 1; let acc = 0; const cum = xs.map(e => +((acc += e[1]) / tot * 100).toFixed(1));
      draw('bChart', {tooltip: {trigger: 'axis', axisPointer: {type: 'cross'}}, legend: legend(), grid: grid({top: 44}), xAxis: xCat,
        yAxis: [yVal, {type: 'value', max: 100, axisLabel: {formatter: '{value}%'}, splitLine: {show: false}}],
        series: [{name: mName, type: 'bar', barMaxWidth: 40, itemStyle: {color: '#3b82f6', borderRadius: [4, 4, 0, 0]}, label: lab, data: xs.map(e => e[1]), emphasis: {focus: 'self'}},
          {name: 'Cumulative Share', type: 'line', yAxisIndex: 1, smooth: true, symbolSize: 7, itemStyle: {color: '#ef4444'}, label: {show: labels, formatter: '{c}%', fontSize: 10}, data: cum,
            markLine: {symbol: 'none', data: [{yAxis: 80}], label: {formatter: '80%'}, lineStyle: {type: 'dashed', color: '#f97316'}}}]}, click); break; }
    case 'pictorial':
      draw('bChart', {tooltip: {trigger: 'axis', axisPointer: {type: 'none'}}, grid: grid({top: 30}), xAxis: Object.assign(xCat, {axisTick: {show: false}, axisLine: {show: false}}),
        yAxis: {type: 'value', splitLine: {show: false}, axisLabel: {show: false}},
        series: [{type: 'pictorialBar', symbol: 'path://M0,10 L10,10 C5.5,10 5.5,5 5,0 C4.5,5 4.5,10 0,10 z', barCategoryGap: '-60%', itemStyle: {opacity: .6},
          emphasis: {itemStyle: {opacity: 1}}, label: {show: true, position: 'top', fontSize: 11, fontWeight: 'bold'}, colorBy: 'data', data: xs.map(e => e[1])}]}, click); break;
    case 'pie': case 'donut': case 'rose':
      draw('bChart', {tooltip: {trigger: 'item', formatter: p => `${p.name}<br><b>${fmt(p.value)}</b> (${p.percent}%)`}, legend: legend({type: 'scroll', orient: 'vertical', left: 'left', top: 30, right: 'auto'}),
        series: [{type: 'pie', radius: T === 'pie' ? '70%' : ['38%', '72%'], roseType: T === 'rose' ? 'area' : undefined, center: ['58%', '54%'],
          itemStyle: {borderColor: '#fff', borderWidth: 2, borderRadius: T === 'pie' ? 0 : 6}, label: {formatter: '{b}: {d}%', fontSize: 11},
          emphasis: {scaleSize: 12, itemStyle: {shadowBlur: 15, shadowColor: 'rgba(0,0,0,.3)'}},
          data: xs.map(e => ({name: String(e[0]), value: e[1], itemStyle: X === 'status' ? {color: statusColor(e[0])} : undefined}))}]}, click); break;
    case 'funnel':
      draw('bChart', {tooltip: {trigger: 'item', formatter: '{b}<br><b>{c}</b>'}, legend: legend(),
        series: [{type: 'funnel', left: '12%', right: '12%', top: 40, bottom: 10, sort: 'descending', gap: 3, label: {position: 'inside', formatter: '{b} {c}'},
          emphasis: {label: {fontSize: 14}}, data: xs.map(e => ({name: String(e[0]), value: e[1]}))}]}, click); break;
    case 'treemap': case 'sunburst': {
      const data = cats.map((c, i) => ({name: c, value: xs[i][1], children: SD ? sers.map((s, j) => ({name: s, value: M2[j][i], itemStyle: SD === 'status' ? {color: statusColor(s)} : undefined})).filter(k => k.value > 0) : undefined}));
      draw('bChart', {tooltip: {formatter: p => `${(p.treePathInfo || []).slice(1).map(x => x.name).join(' › ')}<br><b>${fmt(p.value)}</b>`},
        series: [T === 'treemap'
          ? {type: 'treemap', name: 'All', data, top: 30, bottom: 30, nodeClick: 'zoomToNode', breadcrumb: {bottom: 4}, label: {formatter: '{b}\n{c}'}, upperLabel: {show: true, height: 28, color: '#fff', fontSize: 12, lineHeight: 18, verticalAlign: 'middle', padding: [5, 5, 3, 5], overflow: 'truncate'},
             levels: [{itemStyle: {gapWidth: 3, borderWidth: 0}, upperLabel: {show: false}}, {itemStyle: {gapWidth: 1, borderWidth: 3, borderColor: '#475569'}, colorSaturation: [.35, .55]}]}
          : {type: 'sunburst', data, radius: [30, '92%'], nodeClick: 'rootToNode', emphasis: {focus: 'ancestor'}, itemStyle: {borderColor: '#fff', borderWidth: 2}, label: {rotate: 'radial', fontSize: 10, minAngle: 6}}]}); break; }
    case 'heatmap': {
      const ss = SD ? sers : ['(Select a series dimension)'], data = [];
      ss.forEach((s, j) => cats.forEach((c, i) => data.push([i, j, SD ? M2[j][i] : xs[i][1]])));
      draw('bChart', {tooltip: {formatter: p => `${ss[p.value[1]]} · ${cats[p.value[0]]}<br><b>${fmt(p.value[2])}</b>`}, grid: grid({top: 20, bottom: 56}),
        xAxis: Object.assign(xCat, {splitArea: {show: true}}), yAxis: {type: 'category', data: ss, axisLabel: axisLabel(140), splitArea: {show: true}},
        visualMap: {min: 0, max: Math.max(1, ...data.map(d => d[2])), calculable: true, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 160, inRange: {color: ['#f8fafc', '#a5f3fc', '#0ea5e9', '#1e3a8a']}},
        series: [{type: 'heatmap', data, label: {show: data.length <= 400, fontSize: 10}, emphasis: {itemStyle: {shadowBlur: 10, shadowColor: 'rgba(0,0,0,.4)'}}}]}); break; }
    case 'radar': {
      if (cats.length < 3) return empty('bChart', 'Radar chart requires at least 3 categories');
      const mx = Math.max(1, ...M2.flat());
      draw('bChart', {tooltip: {trigger: 'item'}, legend: legend(), radar: {center: ['50%', '56%'], radius: '66%', indicator: cats.map(c => ({name: c.length > 16 ? c.slice(0, 15) + '…' : c, max: Math.ceil(mx * 1.1)})), axisName: {color: '#475569'}},
        series: [{type: 'radar', areaStyle: {opacity: .12}, emphasis: {focus: 'series', lineStyle: {width: 4}, areaStyle: {opacity: .35}}, blur: {lineStyle: {opacity: .1}},
          data: names.map((n, i) => ({name: n, value: M2[i], itemStyle: {color: color(n, i)}}))}]}); break; }
  }
}
/* ================= 9. Details ================= */
const DT_COLS = [['date', 'Detection Date'], ['file', 'File'], ['test', 'Clash Test'], ['name', 'Clash Name'], ['status', 'Status'], ['d1', 'Clash 1'], ['d2', 'Clash 2'],
  ['zone', 'Zone / Level'], ['grid', 'Grid'], ['group', 'Group'], ['dist', 'Distance'], ['item1', 'Item 1'], ['item2', 'Item 2'], ['id', 'Clash ID']];
function sortedDetails() {
  const k = S.dt.sortKey, d = S.dt.sortDir;
  return [...S.cur].sort((a, b) => { const x = a[k], y = b[k]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
    return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), undefined, {numeric: true})) * d; });
}
let dtToken = 0;
function renderDetailRows(slice) {
  table('dtTable', DT_COLS.map(c => c[1]), slice.map(r => DT_COLS.map(([k]) => k === 'status' ? {badge: r.status} : cell(r, k))), {
    num: [10], sortCol: DT_COLS.findIndex(c => c[0] === S.dt.sortKey), sortDir: S.dt.sortDir,
    onSort: i => { const k = DT_COLS[i][0];
      if (DETAIL_KEYS.has(k)) { toast('Sorting by this text column is not available for large datasets; use Keyword search instead.'); return; }
      S.dt.sortDir = S.dt.sortKey === k ? -S.dt.sortDir : 1; S.dt.sortKey = k; S.dt.page = 0; pageDetails(); }});
}
function pageDetails() {
  const rows = sortedDetails(), size = S.printing ? 200 : +$('dtSize').value, pages = Math.max(1, Math.ceil(rows.length / size));
  S.dt.page = Math.min(S.dt.page, pages - 1);
  const slice = S.printing ? rows.slice(0, 200) : rows.slice(S.dt.page * size, (S.dt.page + 1) * size);
  $('dtInfo').textContent = `Total ${fmt(rows.length)} records (affected by all filters)` + (S.printing && rows.length > 200 ? ', PDF includes first 200 clashes, export full data as CSV' : '');
  $('dtPage').textContent = `${S.dt.page + 1} / ${pages}`;
  $('dtJump').max = String(pages); $('dtJump').value = String(S.dt.page + 1);
  renderDetailRows(slice);
  if (slice.some(r => !detailCache.has(r.code))) {
    const tok = ++dtToken;
    fetchDetails(slice).then(() => { if (tok === dtToken) renderDetailRows(slice); })
      .catch(e => toast('Unable to load clash details: ' + e.message));
  }
}
/* ================= 10. Definitions ================= */
function pageDefs() {
  table('defTable', ['Metric / Concept', 'Definition and Notes'], [
    ['Detection Date', 'Parsed from the filename (YYYYMMDD, e.g. 20250102.xml). Invalid or missing dates appear as Undated.'],
    ['Clash Record Count', 'Number of clash result rows in selected reports. The same clash may appear in multiple dates; accumulated counts are not deduplicated.'],
    ['Snapshot Scope', 'Overview, Discipline Matrix and Spatial Analysis default to the latest detection date; select any date or all dates in the snapshot selector. Trend and comparison views are date-specific.'],
    ['Open / Closed', 'Open = New + Active. Closed = Resolved. Results whose resultstatus is Reviewed or Approved are discarded when the report is read and are not counted, filtered or displayed anywhere.'],
    ['Resolution Rate', 'Closed / (Open + Closed) × 100%.'],
    ['Discarded results', 'Reviewed and Approved results are removed from every report. In Change Tracking, a clash that changes to Reviewed or Approved therefore appears as Removed on that date.'],
    ['New / Removed', 'Matches Clash IDs (GUIDs) between dates; falls back to Test + Clash Name when no ID exists. Regenerated GUIDs can inflate new/removed counts.'],
    ['Discipline Clash 1 / Clash 2', 'Uses explicit discipline fields where available; otherwise infers disciplines from the Test name (e.g. ARC VS STR).'],
    ['Zone / Level', 'Uses Zone / Level where available; XML reports derive level from Grid Location.'],
    ['Clash Severity', 'Classified by absolute Distance. Values below 5 are assumed to be metres and converted to millimetres. The Overview severity chart shows Open (New + Active) clashes only and ignores the sidebar filters; it follows the Snapshot selector.'],
    ['Interaction', 'Click chart elements to cross-filter (Ctrl for multiple selection). Chart toolboxes support chart switching, data view, image export, zoom and brushing.']]);
  table('dqTable', ['File', 'Detection Date', 'Format', 'Record Count', 'ID', 'Name', 'Status', 'Test', 'Discipline Fields', 'Zone / Level', 'Grid', 'Group', 'X/Y/Z', 'Distance', 'Modified'],
    S.reports.map(r => { const m = r.mapping || {}, ok = f => m[f] ? '✓' : '—';
      return [r.file, r.date, r.format, r.count, ok('id'), ok('name'), ok('status'), ok('test'), m.d1 ? '✓' : 'Derived from Test inferred', ok('zone'), ok('grid'), ok('group'), m.x && m.y ? (m.z ? '✓' : 'X/Y') : '—', ok('dist'), r.modified]; }), {num: [3]});
}
/* ================= wiring ================= */
const PAGES = {overview: pageOverview, trend: pageTrend, compare: pageCompare, change: pageChange, matrix: pageMatrix,
  spatial: pageSpatial, builder: pageBuilder, details: pageDetails, defs: pageDefs};
const SNAP_PAGES = ['overview', 'matrix', 'spatial'];
const MS = {};
function renderPage(p) {
  try { PAGES[p](); } catch (e) { console.error(e); toast('Chart TypeRender error: ' + e.message); }
  S.dirty.delete(p);
}
function update() {
  S.cur = filtered();
  updateKpis(); renderChips(); syncSnapshot();
  S.dirty = new Set(Object.keys(PAGES));
  renderPage(S.page);
  $('snapshot').closest('.snap').style.visibility = SNAP_PAGES.includes(S.page) || S.page === 'builder' ? 'visible' : 'hidden';
}
function showPage(p) {
  if (!PAGES[p]) p = 'overview';
  S.page = p;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.page === p));
  document.querySelectorAll('.page').forEach(s => s.classList.toggle('on', s.id === 'p-' + p));
  $('snapshot').closest('.snap').style.visibility = SNAP_PAGES.includes(p) || p === 'builder' ? 'visible' : 'hidden';
  if (S.dirty.has(p)) renderPage(p);
  requestAnimationFrame(() => document.querySelectorAll('#p-' + p + ' .chart').forEach(el => { const c = echarts.getInstanceByDom(el); if (c) c.resize(); }));
}
function syncFilters() {
  for (const d of FILTER_DIMS) {
    const c = countBy(filteredRaw([d]), d);
    const vals = uniq([...S.records.map(r => r[d]), ...(d === 'status' ? ['New','Active','Resolved'] : [])]);
    vals.sort((a, b) => d === 'status' ? STATUS_ORDER.indexOf(a) - STATUS_ORDER.indexOf(b) : String(a).localeCompare(String(b), undefined, {numeric: true}));
    if (MS[d]) MS[d].setOptions(vals.map(v => ({v, c: c.get(v) || 0}))); 
  }
  $('q').value = S.F.q; $('from').value = S.F.from; $('to').value = S.F.to;
  document.querySelectorAll('#stateSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === S.F.state));
}
function renderChips() {
  const host = $('chips'), frag = document.createDocumentFragment();
  const chip = (text, clear) => { const c = document.createElement('span'); c.className = 'chip'; c.append(text);
    const b = document.createElement('button'); b.type = 'button'; b.textContent = '✕'; b.setAttribute('aria-label', 'Remove filter ' + text);
    b.addEventListener('click', () => { clear(); syncFilters(); update(); }); c.append(b); frag.append(c); };
  for (const d of FILTER_DIMS) if (S.F[d].size) { const v = [...S.F[d]]; chip(`${DIMS[d]}: ${v.slice(0, 3).join(', ')}${v.length > 3 ? ` and others ${v.length} items` : ''}`, () => S.F[d].clear()); }
  if (S.F.from || S.F.to) chip(`Date: ${S.F.from || '…'} ~ ${S.F.to || '…'}`, () => { S.F.from = S.F.to = ''; });
  if (S.F.state !== 'all') chip(S.F.state === 'open' ? 'Open Only' : 'Closed Only', () => { S.F.state = 'all'; });
  if (S.F.q) chip(`Keyword: ${S.F.q}`, () => { S.F.q = ''; });
  if (!frag.childNodes.length) { const s = document.createElement('span'); s.className = 'chip none'; s.textContent = 'No filters applied · ClickChart Typea chart element to cross-filter'; frag.append(s); }
  host.replaceChildren(frag);
}
function syncSnapshot() {
  const ds = datesOf(S.cur), sel = $('snapshot');
  if (S.snapshot !== 'latest' && S.snapshot !== 'all' && !ds.includes(S.snapshot)) S.snapshot = 'latest';
  sel.replaceChildren(new Option(`Latest Detection (${ds[ds.length - 1] || '—'})`, 'latest'), ...[...ds].reverse().map(d => new Option(d, d)), new Option('All Selected Dates (Cumulative)', 'all'));
  sel.value = S.snapshot;
}
function resetAll() {
  for (const d of FILTER_DIMS) S.F[d].clear();
  S.F.status = new Set(['New','Active','Resolved']);
  Object.assign(S.F, {from: '', to: '', state: 'all', q: ''}); S.snapshot = 'latest';
  syncFilters(); update(); toast('All filters cleared');
}
let selectedReportNames = [];
let selectedProject = "";
let projectListRequest = 0;
async function showProjectChooser(){
  const requestId = ++projectListRequest;
  $("reportChooser").hidden=true;$("projectChooser").hidden=false;
  const host=$("projectChooserList");host.replaceChildren();
  try{await loadManifest();const data={projects:manifest.projects.map(p=>({name:p.name,files:p.files.length}))};
    if(requestId !== projectListRequest) return;
    const uniqueProjects = [...new Map(data.projects.map(project => [project.name, project])).values()];
    for(const project of uniqueProjects){const btn=document.createElement("button");btn.type="button";btn.className="project-choice";btn.textContent=project.name+" ("+project.files+" reports)";btn.addEventListener("click",()=>{selectedProject=project.name;$('brandTitle').textContent='◈ Clash Intelligence - '+selectedProject;selectedReportNames=[];$("projectChooser").hidden=true;showReportChooser();});host.append(btn);}
    $("projectChooserStatus").textContent=uniqueProjects.length?"Select one project to continue.":"No projects are assigned to your account. Please contact the administrator.";
  }catch(e){$("projectChooserStatus").textContent="Unable to list projects: "+e.message;}
}
async function showReportChooser() {
  if(!selectedProject){showProjectChooser();return;}
  const box=$('reportChooser');box.hidden=false;
  $('reportChooserTitle').textContent='Select Clash Reports · '+selectedProject;
  $('reportChooserStatus').textContent='Reading report filenames...';
  try {
    await loadManifest();const pinfo=projectInfo(selectedProject);if(!pinfo)throw Error('Project not found in published data');
    const data={files:pinfo.files};const host=$('reportChooserList');host.replaceChildren();
    for(const file of data.files){
      const label=document.createElement('label'),cb=document.createElement('input'),name=document.createElement('span'),size=document.createElement('small');
      cb.type='checkbox';cb.value=file.name;cb.checked=selectedReportNames.includes(file.name);
      name.textContent=file.name;size.textContent=(file.bytes/1048576).toFixed(1)+' MB';
      label.append(cb,name,size);host.append(label);
    }
    $('reportChooserStatus').textContent=`${data.files.length} available reports. Select at least one.`;
  }catch(e){$('reportChooserStatus').textContent='Unable to list reports: '+e.message}
}
function selectedInChooser(){return [...$('reportChooserList').querySelectorAll('input:checked')].map(x=>x.value)}
let refreshBusy = false;
function loadingUpdate(done,total,label,detail) {
  const box=$('loadingPanel');box.hidden=false;
  const percent=total?Math.round(done/total*100):0;
  $('loadingProgress').value=percent;
  $('loadingPercent').textContent=percent+'%';
  $('loadingLabel').textContent=label;
  $('loadingFile').textContent=detail || '';
}
async function refresh(silent = false) {
  if(refreshBusy) return;
  refreshBusy=true;
  const reports=[],errors=[];
  let total=0,done=0;
  loadingUpdate(0,0,'Loading clash reports...','Connecting to the server');
  try {
    if(location.protocol==='file:')throw Error('Open the published site (or run preview.bat), not the HTML file directly');
    await loadManifest();
    const pinfo=projectInfo(selectedProject);if(!pinfo)throw Error('Project "'+selectedProject+'" is not in the published data');
    const files=pinfo.files.filter(f=>selectedReportNames.includes(f.name));
    total=files.length;loadingUpdate(0,total,'Loading clash reports...',`${total} report files selected`);
    for(const f of files){
      loadingUpdate(done,total,'Downloading clash reports...',`File ${done+1} of ${total}: ${f.name}`);
      try{const rep=await fetchData(`${pinfo.dir}/${f.key}.json.gz`);rep._dir=pinfo.dir;rep._key=f.key;rep._chunks=f.chunks;reports.push(rep);}
      catch(err){errors.push({file:f.name,error:err.message});}
      done++;loadingUpdate(done,total,'Reading clash reports...',`Completed ${done} / ${total}: ${f.name}`);
    }
    loadingUpdate(total,total,'Loading complete',`${reports.length} reports loaded; ${errors.length} errors`);
    const sig=selectedProject+JSON.stringify(reports.map(r=>r._key));
    if(silent&&sig===S.sig)return;
    const isNew=S.sig&&sig!==S.sig;S.sig=sig;
    S.reports=reports;S.records=normalize(S.reports);detailCache.clear();chunkCache.clear();searchCache.clear();S.qHits=null;await fetchLevels();
    S.reports.forEach(r=>{delete r.rows});
    const errs=errors.map(e=>`⚠ ${e.file}: ${e.error}`);
    const und=S.reports.filter(r=>r.date==='Undated').map(r=>`⚠ ${r.file}: Missing YYYYMMDD date in filename`);
    $('msg').textContent=[...errs,...und].join('\n');
    $('brandTitle').textContent='◈ Clash Intelligence - '+selectedProject;
    $('dataInfo').textContent=`${S.reports.length} reports · ${fmt(S.records.length)} records · ${datesOf(S.records).length} detection dates · Published ${manifest.built.replace('T',' ')}`;
    if(!S.reports.length&&!errors.length)$('msg').textContent='No reports selected.';
    syncFilters();update();if(S.F.q)runSearch(S.F.q);if(isNew)toast('New data detected and loaded');
  }catch(e){$('msg').textContent='Unable to load data: '+e.message;
    loadingUpdate(done,total,'Loading failed',e.message);
    if(!silent){S.cur=[];updateKpis();renderPage(S.page)}
  }finally{refreshBusy=false;setTimeout(()=>{$('loadingPanel').hidden=true},2500)}
}
/* ---------- share view (URL hash) ---------- */
function viewState() {
  const f = {}; for (const d of FILTER_DIMS) if (S.F[d].size) f[d] = [...S.F[d]];
  return {p: S.page, f, from: S.F.from, to: S.F.to, st: S.F.state, q: S.F.q, snap: S.snapshot, countMode: $('groupCountMode').value, levelSource: $('overviewLevelSource').value};
}
function applyView(v) {
  if (!v) return;
  for (const d of FILTER_DIMS) S.F[d] = new Set((v.f && v.f[d]) || []);
  Object.assign(S.F, {from: v.from || '', to: v.to || '', state: v.st || 'all', q: v.q || ''}); S.snapshot = v.snap || 'latest';
  if (v.countMode) $('groupCountMode').value=v.countMode; if(v.levelSource) $('overviewLevelSource').value=v.levelSource;
  if (v.p && PAGES[v.p]) S.page = v.p;
}
function readHash() { try { const m = /#v=(.+)$/.exec(location.hash); return m ? JSON.parse(decodeURIComponent(escape(atob(m[1])))) : null; } catch { return null; } }
async function shareView() {
  const url = location.origin + location.pathname + '#v=' + btoa(unescape(encodeURIComponent(JSON.stringify(viewState()))));
  history.replaceState(null, '', url);
  try { await navigator.clipboard.writeText(url); toast('View link copied. Share it with colleagues.'); } catch { prompt('Copy this link:', url); }
}
/* ---------- export ---------- */
let exporting = false;
async function exportCsv() {
  if (exporting) return; exporting = true;
  try {
    const rows = sortedDetails(), out = [];
    for (let i = 0; i < rows.length; i += 20000) {
      toast(`Preparing CSV… ${fmt(Math.min(i + 20000, rows.length))} / ${fmt(rows.length)}`);
      const chunk = rows.slice(i, i + 20000), got = await requestDetails(chunk);
      chunk.forEach((r, k) => { const d = got[k] || {};
        out.push([...DT_COLS.map(([c]) => DETAIL_KEYS.has(c) ? (d[c] ?? '') : (r[c] ?? '')), r.x ?? '', r.y ?? '', r.z ?? '', r.closed ? 'Y' : 'N']); });
    }
    downloadCsv('clash_filtered_' + new Date().toISOString().slice(0, 10) + '.csv', [...DT_COLS.map(c => c[1]), 'X', 'Y', 'Z', 'Closed'], out);
  } catch (e) { toast('CSV export failed: ' + e.message); }
  finally { exporting = false; }
}
function filterSummary() {
  const parts = [];
  for (const d of FILTER_DIMS) if (S.F[d].size) parts.push(`${DIMS[d]}=${[...S.F[d]].join('/')}`);
  if (S.F.from || S.F.to) parts.push(`Date ${S.F.from || '…'}~${S.F.to || '…'}`);
  if (S.F.state !== 'all') parts.push(S.F.state === 'open' ? 'Open Only' : 'Closed Only');
  if (S.F.q) parts.push('Keyword ' + S.F.q);
  return parts.join('; ') || 'None';
}
let printing = false;
async function exportPdf() {
  if (!S.records.length) return toast('No data to export');
  if (printing) return; printing = true;
  toast('Preparing PDF, please wait...');
  S.printing = true; document.body.classList.add('printing');
  const cover = $('printCover'); cover.replaceChildren();
  const h = document.createElement('h2'); h.textContent = 'Clash Intelligence · Navisworks Clash Detection Analysis Report';
  const lines = [`Generated at: ${new Date().toLocaleString()}`, `Data:${S.reports.length} reports (${S.reports.map(r => r.file).join(', ')})`,
    `Active filters: ${filterSummary()}`, `Snapshot Scope: ${snapLabel(S.cur)}`, `This report includes all ${Object.keys(PAGES).length} analysis pages; the details page lists up to 200 records.`];
  cover.append(h, ...lines.map(t => { const p = document.createElement('p'); p.textContent = t; return p; }));
  document.querySelectorAll('.page').forEach(s => s.classList.add('on'));
  try { await fetchDetails(sortedDetails().slice(0, 200)); } catch (e) { console.warn('PDF detail text unavailable', e); }
  await sleep(80);
  for (const p of Object.keys(PAGES)) renderPage(p);
  await sleep(60);
  Object.values(charts).forEach(c => { if (!c.isDisposed()) c.resize(); });
  await sleep(400);
  window.print();
}
function finishPrint() {
  if (!S.printing) return;
  S.printing = false; printing = false; document.body.classList.remove('printing');
  S.dirty = new Set(Object.keys(PAGES));
  showPage(S.page);
  setTimeout(() => Object.values(charts).forEach(c => { if (!c.isDisposed()) c.resize(); }), 60);
}
window.addEventListener('afterprint', finishPrint);
/* ---------- init ---------- */
function initControls() {
  $('addLevel').addEventListener('click',()=>addLevelRow());
  $('clearLevels').addEventListener('click',()=>{$('levelRows').replaceChildren();$('levelMessage').textContent='Click Save to confirm clearing all levels.'});
  $('saveLevels').addEventListener('click',()=>saveLevels().catch(e=>{$('levelMessage').textContent=e.message}));
  $('resetLevels').addEventListener('click',async()=>{localStorage.removeItem(levelKey());await fetchLevels();syncFilters();update();$('levelMessage').textContent='Using the published level settings.';});
  for (const d of FILTER_DIMS.filter(d=>d!=='gridLevel')) MS[d] = new MultiSelect($('msHost'), DIMS[d], S.F[d], () => { syncFilters(); update(); });
  cmpDatesMS = new MultiSelect($('cmpDatesHost'), 'Comparison Dates (Multi-select)', S.cmp.dates, () => renderPage('compare'));
  cmpTestsMS = new MultiSelect($('cmpTestsHost'), 'Clash Tests (Multi-select)', S.cmp.tests, () => renderPage('compare'));
  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => showPage(b.dataset.page)));
  document.querySelectorAll('#stateSeg button').forEach(b => b.addEventListener('click', () => { S.F.state = b.dataset.v; syncFilters(); update(); }));
  document.querySelectorAll('#cmpMode button').forEach(b => b.addEventListener('click', () => {
    S.cmp.mode = b.dataset.v; document.querySelectorAll('#cmpMode button').forEach(x => x.classList.toggle('on', x === b)); renderPage('compare'); }));
  let qt; $('q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => runSearch(e.target.value.trim().toLowerCase()), 350); });
  for (const id of ['from', 'to']) $(id).addEventListener('change', e => { S.F[id] = e.target.value; syncFilters(); update(); });
  $('groupCountMode').addEventListener('change',()=>{const raw=filteredRaw();$('groupCountInfo').textContent=$('groupCountMode').value==='groups'?`${raw.length.toLocaleString()} results represented by ${collapseGroups(raw).length.toLocaleString()} grouped/ungrouped issues.`:'Each clash result counts as one.';update();});
  $('overviewLevelSource').addEventListener('change',()=>renderPage('overview'));
  $('snapshot').addEventListener('change', e => { S.snapshot = e.target.value; update(); });
  $('resetAll').addEventListener('click', resetAll);
  $('refresh').addEventListener('click', () => refresh(false).then(() => toast('Data refreshed')));
  $('exportCsv').addEventListener('click', exportCsv);
  $('exportPdf').addEventListener('click', exportPdf);
  $('shareView').addEventListener('click', shareView);
  $('togglePane').addEventListener('click', () => { document.querySelector('.shell').classList.toggle('collapsed'); setTimeout(() => Object.values(charts).forEach(c => c.resize()), 50); });
  for (const id of ['cmpAxis', 'cmpMetric', 'cmpSort', 'cmpLabels']) $(id).addEventListener('change', () => renderPage('compare'));
  for (const id of ['chgBase', 'chgTarget']) $(id).addEventListener('change', () => renderPage('change'));
  const dimOpts = (sel, list, withNone) => { sel.replaceChildren(...(withNone ? [new Option('(None)', '')] : []), ...list.map(d => new Option(DIMS[d], d))); };
  dimOpts($('hL1'), HDIMS); dimOpts($('hL2'), HDIMS, true); dimOpts($('hL3'), HDIMS, true);
  $('hL1').value = 'pair'; $('hL2').value = 'test'; $('hL3').value = 'status';
  // Sunburst controls (Discipline Matrix page) redraw only the sunburst, so the Clash Matrix zoom is kept.
  for (const id of ['hL1', 'hL2', 'hL3', 'hMetric', 'hTop']) $(id).addEventListener('change', () => { if (S.cur.length) drawMatrixSunburst(); });
  dimOpts($('bX'), HDIMS); dimOpts($('bS'), HDIMS, true); $('bX').value = 'test'; $('bS').value = 'status'; $('bT').value = 'stack';
  for (const id of ['bX', 'bS', 'bM', 'bT', 'bTop', 'bSort', 'bScope', 'bLabels']) $(id).addEventListener('change', () => renderPage('builder'));
  $('bExport').addEventListener('click', () => downloadCsv('pivot_' + $('bX').value + '.csv', builderPivot.heads, builderPivot.rows));
  $('dtSize').addEventListener('change', () => { S.dt.page = 0; pageDetails(); });
  const goToDetailPage = () => {const n=Number($('dtJump').value);const rows=sortedDetails();const max=Math.max(1,Math.ceil(rows.length / +$('dtSize').value));if(!Number.isFinite(n)||!Number.isInteger(n)||n<1||n>max){$('dtJump').value=String(S.dt.page+1);toast('Enter a page from 1 to '+max);return;}S.dt.page=n-1;pageDetails();};
  $('dtGo').addEventListener('click',goToDetailPage);
  $('dtJump').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();goToDetailPage();}});
  $('dtPrev').addEventListener('click', () => { S.dt.page = Math.max(0, S.dt.page - 1); pageDetails(); });
  $('dtNext').addEventListener('click', () => { S.dt.page++; pageDetails(); });
  let timer; $('autoRefresh').addEventListener('change', e => { clearInterval(timer); if (e.target.checked) { timer = setInterval(() => refresh(true), 60000); toast('Auto-refresh enabled (checks every 60 seconds)'); } });
}
if (typeof echarts === 'undefined') { document.body.insertAdjacentHTML('afterbegin', '<p style="background:#fee2e2;padding:12px;margin:0">Missing vendor/echarts.min.js. Please extract the complete package.</p>'); return; }
initControls();
applyView(readHash());
showPage(S.page);
$('signInForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('button'); btn.disabled = true; $('signInErr').textContent = 'Signing in…';
  try { await signIn($('siUser').value, $('siPass').value); $('signInBox').hidden = true; $('siPass').value = ''; showSignedInUser(); showProjectChooser(); }
  catch (err) { $('signInErr').textContent = err.message; }
  finally { btn.disabled = false; }
});
const doSignOut = () => { sessionStorage.removeItem(SESSION_KEY); location.reload(); };
$('signOut').addEventListener('click', doSignOut); $('signOut2').addEventListener('click', doSignOut);
startApp();
window.__clashBI = S; // for troubleshooting in the browser console
/* REPORT_CHOOSER_FIX_2026: initialize after DOM is ready, avoid relying on string-matched old handlers. */
(function bindReportChooserFix(){
  const get=id=>document.getElementById(id);
  const bind=(id,handler)=>{const el=get(id);if(!el)throw Error('Missing control '+id);el.addEventListener('click',handler);};
  bind('reportSelectAll',()=>get('reportChooserList').querySelectorAll('input[type=checkbox]').forEach(x=>x.checked=true));
  bind('reportSelectNone',()=>get('reportChooserList').querySelectorAll('input[type=checkbox]').forEach(x=>x.checked=false));
  bind('reportReloadList',()=>showReportChooser());
  bind('reportLoadSelected',async()=>{
    const chosen=[...get('reportChooserList').querySelectorAll('input[type=checkbox]:checked')].map(x=>x.value);
    const msg=get('reportChooserStatus');
    if(!chosen.length){msg.textContent='Please select at least one report.';return;}
    const btn=get('reportLoadSelected');btn.disabled=true;msg.textContent='Preparing '+chosen.length+' selected report(s)...';
    try{
      selectedReportNames=chosen;
      get('reportChooser').hidden=true;
      await refresh(false);
    }catch(e){get('reportChooser').hidden=false;msg.textContent='Unable to load reports: '+e.message;console.error(e);}
    finally{btn.disabled=false;}
  });
  const choose=get('chooseReports');if(choose)choose.addEventListener('click',()=>showReportChooser());
  get('changeProject').addEventListener('click',showProjectChooser);
  get('projectBack').addEventListener('click',()=>{get('reportChooser').hidden=true;showProjectChooser();});
  // Show the chooser at startup even if the old startup hook was not matched.
})();
})();
