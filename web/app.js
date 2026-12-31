// =============================================================================
// Delhi Summer Heat Map v2 — Zero-Build Interactive Leaflet Application
// =============================================================================
// Reads ./data/delhi_wards_2022_heat.geojson (252 Delhi areas) and
// ./web/localities.json (60 Delhi localities/metro hubs/pincodes) locally.
// Self-hosted Leaflet 1.9.4 is loaded from ./web/vendor/.

const GEOJSON_URL = './data/delhi_wards_2022_heat.geojson';
const LOCALITIES_URL = './web/localities.json';
const MCD_NAME = 'Municipal Corporation of Delhi';

const ZONE_LABELS = {
  'City S.P.Zone': 'City–Sadar Paharganj',
  'DELHI CANTT': 'Delhi Cantonment (Non-MCD)',
  'NEW DELHI': 'New Delhi / NDMC (Non-MCD)',
  'Karolbagh': 'Karol Bagh',
  'Civil Line': 'Civil Lines',
  'Keshavpuram': 'Keshav Puram',
  'Narela': 'Narela Zone',
  'Rohini': 'Rohini Zone',
};

const VALIDATION_PINS = [
  { name: 'Lodhi Garden', expected: 'Cool', lst: 38.08, ndvi: 0.572, lat: 28.5931, lon: 77.2197, note: 'Dense irrigated canopy & lawns (−5.73 °C vs 2026 median).' },
  { name: 'Yamuna Biodiversity Park', expected: 'Cool', lst: 38.59, ndvi: 0.502, lat: 28.7342, lon: 77.2147, note: 'Restored floodplain forest & wetland edge (−5.23 °C).' },
  { name: 'Central Ridge Forest', expected: 'Cool', lst: 40.05, ndvi: 0.489, lat: 28.6195, lon: 77.1675, note: 'Dry rocky Aravalli forest (−3.76 °C; ~2 °C warmer than irrigated park).' },
  { name: 'Bawana Industrial Area', expected: 'Hot', lst: 45.18, ndvi: 0.282, lat: 28.8055, lon: 77.0463, note: 'Industrial sheds & exposed lots (+1.37 °C vs 2026 median).' },
  { name: 'Chandni Chowk (Old Delhi)', expected: 'Hot', lst: 45.24, ndvi: 0.146, lat: 28.6560, lon: 77.2310, note: 'Lowest NDVI of the 6 spots (+1.43 °C; shaded lanes reduce tarmac peak).' },
  { name: 'IGI Airport (Tarmac)', expected: 'Hot', lst: 46.99, ndvi: 0.210, lat: 28.5562, lon: 77.1000, note: 'Unshaded Terminal 3 concrete aprons (+3.17 °C; persistent 5/5 summers).' },
];

const TEMP_PALETTE = ['#2c7bb6', '#abd9e9', '#fde68a', '#fdae61', '#d7191c'];
const NDVI_PALETTE = ['#d7c7a3', '#e5e9b5', '#b8e186', '#4dac26', '#1b7837'];
const PERSIST_CLASSES = [
  { label: '0% (none persistent)', color: '#e2e8f0', test: (v) => v === 0 },
  { label: '>0% – 15%', color: '#fde68a', test: (v) => v > 0 && v < 15 },
  { label: '15% – 30%', color: '#f97316', test: (v) => v >= 15 && v < 30 },
  { label: '30%+', color: '#b91c1c', test: (v) => v >= 30 },
];
const ABSOLUTE_TEMP_CLASSES = [
  { label: '< 41.0 °C', color: TEMP_PALETTE[0], test: (v) => v < 41 },
  { label: '41.0 – 42.5 °C', color: TEMP_PALETTE[1], test: (v) => v >= 41 && v < 42.5 },
  { label: '42.5 – 44.0 °C', color: TEMP_PALETTE[2], test: (v) => v >= 42.5 && v < 44 },
  { label: '44.0 – 45.5 °C', color: TEMP_PALETTE[3], test: (v) => v >= 44 && v < 45.5 },
  { label: '≥ 45.5 °C', color: TEMP_PALETTE[4], test: (v) => v >= 45.5 },
];

const LAYER_LABELS = {
  lst_5yr: '5-Yr Surface Temp (°C)',
  lst_builtup: 'Built-Up-Only Temp (°C)',
  ndvi_5yr: 'Greenness (NDVI)',
  persist_pct: 'Persistent Hot Spot (%)',
  exposure: 'People Exposure (Screening)',
};

let activeLayerKey = 'lst_5yr';
let scaleMode = 'quantile'; // 'quantile' | 'absolute'
let geojsonLayer = null;
let selectedEntry = null;
let compareIds = new Set();
let allEntries = [];
let localities = [];
let pinsLayer = null;
let pinsVisible = false;
let labelTooltipsBound = false;
let showAllSearch = false;
let searchFlatItems = [];
let highlightIdx = -1;
let activeBrowserTab = 'wards';

let cityStats = {
  minLst: 0, maxLst: 0, medianLst: 0,
  slope: 0, intercept: 0, r2: 0,
  hottestEntry: null, coolestEntry: null,
  zoneMedians: {},
  breaks: {},
};

// DOM references
const appShell = document.getElementById('app-shell');
const sidebarEl = document.getElementById('sidebar');
const sheetToggleBtn = document.getElementById('sheet-toggle');
const sheetLabelEl = document.getElementById('sheet-label');
const scaleToggleEl = document.getElementById('scale-toggle');
const statusEl = document.getElementById('map-status');
const legendEl = document.getElementById('map-legend');
const infoCardEl = document.getElementById('info-card');
const searchInput = document.getElementById('ward-search');
const searchResultsEl = document.getElementById('search-results');
const locBtn = document.getElementById('btn-locate');
const locStatusEl = document.getElementById('loc-status');
const resetBtnSidebar = document.getElementById('btn-reset-view');
const resetBtnMap = document.getElementById('map-reset-btn');
const compareCountEl = document.getElementById('compare-count');
const pinsBtn = document.getElementById('btn-toggle-pins');
const browserDialog = document.getElementById('browser-dialog');
const browserToolbar = document.getElementById('browser-toolbar');
const browserSearch = document.getElementById('browser-search');
const browserZone = document.getElementById('browser-zone');
const browserSort = document.getElementById('browser-sort');
const browserPanel = document.getElementById('browser-panel');
const chartsDialog = document.getElementById('charts-dialog');
const chartsBody = document.getElementById('charts-body');
const compareDialog = document.getElementById('compare-dialog');
const compareBody = document.getElementById('compare-body');
const aboutDialog = document.getElementById('about-dialog');

// Embed mode (?embed=1)
if (new URLSearchParams(window.location.search).get('embed') === '1') {
  document.body.classList.add('is-embed');
}

// Guard if Leaflet failed to load
if (typeof L === 'undefined') {
  statusEl.textContent = 'Map library (Leaflet) could not be loaded.';
  throw new Error('Leaflet failed to load from ./web/vendor/leaflet.js');
}

// -----------------------------------------------------------------------------
// 1. Initialize Leaflet Map
// -----------------------------------------------------------------------------
const map = L.map('map', {
  center: [28.63, 77.15],
  zoom: 11,
  minZoom: 9,
  maxZoom: 16,
});

L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  maxZoom: 19,
}).addTo(map);

// -----------------------------------------------------------------------------
// 2. Helpers: formatting, stats, point-in-polygon, classification breaks
// -----------------------------------------------------------------------------
function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function cleanZone(z) {
  return ZONE_LABELS[z] || z;
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function entryId(p) {
  if (p.ward_no) return `w${p.ward_no}`;
  return p.local_body === 'New Delhi Municipal Council' ? 'ndmc' : 'cantt';
}

function computeMedian(nums) {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function computeOls(xs, ys) {
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0, ssTot = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
    ssTot += (ys[i] - my) ** 2;
  }
  const slope = num / den;
  const intercept = my - slope * mx;
  let ssRes = 0;
  for (let i = 0; i < xs.length; i++) {
    ssRes += (ys[i] - (slope * xs[i] + intercept)) ** 2;
  }
  return { slope, intercept, r2: 1 - ssRes / ssTot };
}

function buildQuantileClasses(vals, palette, fmt, reverseLabel = false) {
  const sorted = [...vals].filter((v) => v !== null && !Number.isNaN(v)).sort((a, b) => a - b);
  const n = sorted.length;
  const q = (p) => sorted[Math.min(n - 1, Math.max(0, Math.round(p * (n - 1))))];
  const cuts = [q(0), q(0.2), q(0.4), q(0.6), q(0.8), q(1.0)];
  const classes = [];
  for (let i = 0; i < 5; i++) {
    const lo = cuts[i];
    const hi = cuts[i + 1];
    const isLast = i === 4;
    const test = isLast ? (v) => v !== null && v >= lo : (v) => v !== null && v >= lo && v < hi;
    const label = i === 0
      ? `< ${fmt(hi)}`
      : isLast
        ? `≥ ${fmt(lo)}`
        : `${fmt(lo)} – ${fmt(hi)}`;
    classes.push({ label, color: palette[i], test, count: 0 });
  }
  vals.forEach((v) => {
    if (v === null || Number.isNaN(v)) return;
    const cls = classes.find((c) => c.test(v));
    if (cls) cls.count += 1;
  });
  return reverseLabel ? classes.reverse() : classes;
}

function getActiveClasses() {
  if (activeLayerKey === 'persist_pct') {
    const classes = PERSIST_CLASSES.map((c) => ({ ...c, count: 0 }));
    allEntries.forEach((e) => {
      const cls = classes.find((c) => c.test(e.feature.properties.persist_pct));
      if (cls) cls.count += 1;
    });
    return { classes, note: '0% means no land inside the ward met the 4-of-5-summer top-20% cutoff.' };
  }
  if ((activeLayerKey === 'lst_5yr' || activeLayerKey === 'lst_builtup') && scaleMode === 'absolute') {
    const classes = ABSOLUTE_TEMP_CLASSES.map((c) => ({ ...c, count: 0 }));
    allEntries.forEach((e) => {
      const cls = classes.find((c) => c.test(e.feature.properties[activeLayerKey]));
      if (cls) cls.count += 1;
    });
    return { classes, note: 'Fixed °C bins highlight extreme outliers clearly.' };
  }
  if (activeLayerKey === 'exposure') {
    const expVals = allEntries.map((e) => e.feature.properties.exposure);
    const zeroCount = expVals.filter((v) => v === 0).length;
    const nullCount = expVals.filter((v) => v === null).length;
    const pos = expVals.filter((v) => v !== null && v > 0).sort((a, b) => a - b);
    const q = (p) => pos[Math.min(pos.length - 1, Math.max(0, Math.round(p * (pos.length - 1))))];
    const c1 = q(0.25), c2 = q(0.5), c3 = q(0.75);
    const fmtK = (v) => `${Math.round(v / 1000)}k`;
    const classes = [
      { label: '0 (at/below median)', color: '#e2e8f0', test: (v) => v === 0, count: zeroCount },
      { label: `>0 – ${fmtK(c1)}`, color: '#fde68a', test: (v) => v !== null && v > 0 && v < c1, count: 0 },
      { label: `${fmtK(c1)} – ${fmtK(c2)}`, color: '#fdae61', test: (v) => v !== null && v >= c1 && v < c2, count: 0 },
      { label: `${fmtK(c2)} – ${fmtK(c3)}`, color: '#f46d43', test: (v) => v !== null && v >= c2 && v < c3, count: 0 },
      { label: `≥ ${fmtK(c3)}`, color: '#b91c1c', test: (v) => v !== null && v >= c3, count: 0 },
      { label: 'No GSDL pop (Non-MCD)', color: '#cbd5e1', test: (v) => v === null, count: nullCount },
    ];
    pos.forEach((v) => {
      const cls = classes.slice(1, 5).find((c) => c.test(v));
      if (cls) cls.count += 1;
    });
    return { classes, note: 'Screening score: GSDL pop × excess °C above median (not a vulnerability index).' };
  }
  return {
    classes: cityStats.breaks[activeLayerKey] || [],
    note: 'Equal-count quintiles (~50 wards per band) reveal neighbourhood differences clearly.',
  };
}

function colorForEntry(p) {
  const { classes } = getActiveClasses();
  const val = p[activeLayerKey];
  const hit = classes.find((c) => c.test(val));
  return hit ? hit.color : '#cbd5e1';
}

function styleForFeature(feature) {
  return {
    fillColor: colorForEntry(feature.properties),
    fillOpacity: 0.8,
    color: '#334155',
    weight: 0.85,
  };
}

function formatMetric(key, val) {
  if (val === null || val === undefined || Number.isNaN(val)) return 'N/A';
  if (key === 'lst_5yr' || key === 'lst_builtup') return `${val.toFixed(2)} °C`;
  if (key === 'ndvi_5yr') return val.toFixed(3);
  if (key === 'persist_pct') return `${val.toFixed(1)}%`;
  if (key === 'exposure') return `${Math.round(val).toLocaleString('en-IN')}`;
  return String(val);
}

// Pure in-browser point-in-polygon lookup (no coordinates leave the device)
function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = ((yi > lat) !== (yj > lat)) && (lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInGeometry(lon, lat, geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  for (const poly of polys) {
    if (!pointInRing(lon, lat, poly[0])) continue;
    let inHole = false;
    for (let h = 1; h < poly.length; h++) {
      if (pointInRing(lon, lat, poly[h])) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

function findEntryAtLatLon(lat, lon) {
  return allEntries.find((e) => pointInGeometry(lon, lat, e.feature.geometry)) || null;
}

// -----------------------------------------------------------------------------
// 3. Legend, tooltips, zoom labels, URL hash
// -----------------------------------------------------------------------------
function renderLegend() {
  const { classes, note } = getActiveClasses();
  const rows = classes.map((c) => `
    <div class="legend-row">
      <span class="legend-left">
        <span class="legend-swatch" style="background:${c.color};"></span>
        <span>${escapeHtml(c.label)}</span>
      </span>
      <span class="legend-count">(${c.count})</span>
    </div>
  `).join('');
  legendEl.innerHTML = `
    <div class="legend-title">${escapeHtml(LAYER_LABELS[activeLayerKey])}</div>
    <div class="legend-list">${rows}</div>
    <div class="legend-note">${escapeHtml(note)}</div>
  `;
}

function tooltipHtml(p) {
  const prefix = p.ward_no ? `W${p.ward_no} ` : '';
  return `<strong>${prefix}${escapeHtml(p.name)}</strong><br/>${escapeHtml(LAYER_LABELS[activeLayerKey])}: <strong>${formatMetric(activeLayerKey, p[activeLayerKey])}</strong>`;
}

function updateUrlHash() {
  const params = new URLSearchParams();
  if (selectedEntry) {
    const p = selectedEntry.feature.properties;
    if (p.ward_no) params.set('ward', String(p.ward_no));
    else params.set('area', p.local_body === 'New Delhi Municipal Council' ? 'NDMC' : 'CANTT');
  }
  if (activeLayerKey !== 'lst_5yr') params.set('layer', activeLayerKey);
  if (scaleMode !== 'quantile') params.set('scale', scaleMode);
  if (compareIds.size > 0) params.set('compare', [...compareIds].join(','));
  const s = params.toString();
  history.replaceState(null, '', s ? `#${s}` : window.location.pathname + window.location.search);
}

function setSheetState(state) {
  sidebarEl.dataset.sheet = state;
  sheetToggleBtn.setAttribute('aria-expanded', String(state !== 'collapsed'));
  sheetLabelEl.textContent =
    state === 'full' ? 'Tap to shrink panel' :
    state === 'half' ? 'Tap to expand panel' :
    selectedEntry ? `W${selectedEntry.feature.properties.ward_no || ''} ${selectedEntry.feature.properties.name} — tap for details` :
    'Tap to search & change layers';
}

function updateZoomLabels() {
  if (!geojsonLayer) return;
  const zoomed = map.getZoom() >= 13;
  geojsonLayer.eachLayer((layer) => {
    const p = layer.feature.properties;
    if (zoomed && !layer._wardLblBound) {
      layer.bindTooltip(p.ward_no ? `${p.ward_no} ${p.name}` : p.name, {
        permanent: true,
        direction: 'center',
        className: 'ward-label-tooltip',
      });
      layer._wardLblBound = true;
    } else if (!zoomed && layer._wardLblBound) {
      layer.bindTooltip(tooltipHtml(p), { sticky: true });
      layer._wardLblBound = false;
    }
  });
}

// -----------------------------------------------------------------------------
// 4. Info Card (Land-cover context, inequality, 5-yr sparkline, residual)
// -----------------------------------------------------------------------------
function renderSparkline(yrs, avg) {
  const labels = ['22', '23', '24', '25', '26'];
  const lo = Math.min(...yrs, avg) - 0.8;
  const hi = Math.max(...yrs, avg) + 0.8;
  const w = 320, h = 56, px = 20, py = 12;
  const sx = (i) => px + (i / 4) * (w - px * 2);
  const sy = (v) => h - py - ((v - lo) / (hi - lo)) * (h - py * 2);
  const pts = yrs.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
  const dots = yrs.map((v, i) => `
    <circle cx="${sx(i).toFixed(1)}" cy="${sy(v).toFixed(1)}" r="3.2" fill="#d7191c" stroke="#fff" stroke-width="1"/>
    <text x="${sx(i).toFixed(1)}" y="${h - 1}" text-anchor="middle" font-size="9.5" fill="#475569">${labels[i]}</text>
  `).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="spark-svg" aria-label="2022 to 2026 annual summer temperature sparkline">
    <line x1="${px}" y1="${sy(avg).toFixed(1)}" x2="${w - px}" y2="${sy(avg).toFixed(1)}" stroke="#94a3b8" stroke-dasharray="4,3" stroke-width="1"/>
    <polyline points="${pts}" fill="none" stroke="#d7191c" stroke-width="2.2"/>
    ${dots}
  </svg>`;
}

function renderEmptyCard() {
  const spread = (cityStats.maxLst - cityStats.minLst).toFixed(2);
  const hot = cityStats.hottestEntry?.feature.properties;
  const cool = cityStats.coolestEntry?.feature.properties;
  infoCardEl.innerHTML = `
    <div class="empty-state">
      <h2>Click any ward on the map</h2>
      <p>Inspect its surface heat, <strong>built-up-only heat</strong>, land cover, internal spread, 5-year history, and people-exposure score.</p>
      <div class="headline-stats">
        <div class="mini-stat">
          <span class="mini-value">${spread} °C</span>
          <span class="mini-label">Hottest–coolest gap</span>
        </div>
        <div class="mini-stat">
          <span class="mini-value">R² = ${cityStats.r2.toFixed(2)}</span>
          <span class="mini-label">Greenness vs. heat</span>
        </div>
      </div>
      <p class="dual-lens-hint">
        <strong>Two ways to read Delhi:</strong> Switching to <strong>Built-Up Temp</strong> or <strong>People Exposure</strong> separates dry farmland (like Isapur, 82.8% cropland/bare) from dense urban neighbourhoods.
      </p>
      <div class="quick-jumps">
        ${hot ? `<button type="button" class="chip" data-jump-id="${entryId(hot)}">Hottest land: W${hot.ward_no} ${escapeHtml(hot.name)}</button>` : ''}
        ${cool ? `<button type="button" class="chip" data-jump-id="${entryId(cool)}">Coolest: W${cool.ward_no} ${escapeHtml(cool.name)}</button>` : ''}
        <button type="button" class="chip" data-jump-id="ndmc">NDMC</button>
      </div>
    </div>
  `;
  infoCardEl.querySelectorAll('[data-jump-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = allEntries.find((e) => entryId(e.feature.properties) === btn.dataset.jumpId);
      if (target) selectEntry(target, true);
    });
  });
}

function renderInfoCard(p) {
  const isMcd = p.local_body === MCD_NAME;
  const id = entryId(p);
  const inCompare = compareIds.has(id);
  const diff = p.lst_5yr - cityStats.medianLst;
  const tone = diff >= 1.5 ? 'is-hot' : diff <= -1.5 ? 'is-cool' : '';
  const diffTxt = Math.abs(diff) < 0.25
    ? `Right near Delhi's median (${cityStats.medianLst.toFixed(2)} °C)`
    : `<strong>${Math.abs(diff).toFixed(2)} °C ${diff > 0 ? 'warmer' : 'cooler'}</strong> than Delhi's median ward`;

  const persistNote = p.persist_pct === 0
    ? 'No land meets the 4-of-5-summer top-20% cutoff.'
    : `${p.persist_pct.toFixed(1)}% of land in top 20% in 4–5 of 5 summers.`;

  const spread = p.p90 - p.p10;
  const hotPocketFlag = p.lst_5yr < 42.5 && (p.pct_gt44 >= 10 || p.persist_pct >= 10);
  const diff2026 = p.lst_2026 - p.lst_5yr;
  const resSign = p.residual >= 0 ? '+' : '−';
  const resLabel = Math.abs(p.residual) < 0.3
    ? 'Close to what greenness alone predicts'
    : `<strong>${resSign}${Math.abs(p.residual).toFixed(2)} °C</strong> ${p.residual > 0 ? 'warmer' : 'cooler'} than its greenness predicts`;

  const otherLc = Math.max(0, 100 - p.pct_built - p.pct_tree - p.pct_crop_bare);
  const popText = p.pop ? p.pop.toLocaleString('en-IN') : 'Not listed (Non-MCD)';

  infoCardEl.innerHTML = `
    <div class="ward-head-row">
      <span class="ward-badge ${isMcd ? '' : 'is-non-mcd'}">${isMcd ? `MCD Ward #${p.ward_no}` : 'Non-MCD Area'}</span>
      <div class="ward-actions">
        <button type="button" class="action-btn ${inCompare ? 'is-active' : ''}" id="btn-compare-toggle">${inCompare ? '✓ Comparing' : '+ Compare'}</button>
        <button type="button" class="action-btn" id="btn-copy-link">Copy link</button>
        <button type="button" class="action-btn" id="btn-print-sheet">Print sheet</button>
      </div>
    </div>
    <h2 class="ward-title">${escapeHtml(p.name)}</h2>
    <p class="ward-sub">${isMcd ? `${escapeHtml(cleanZone(p.zone))} • AC: ${escapeHtml(p.ac_name)}` : `${escapeHtml(p.local_body)} (single area polygon)`}</p>
    <p class="ward-takeaway ${tone}">${diffTxt}. Built-up areas alone average <strong>${p.lst_builtup.toFixed(2)} °C</strong>.</p>

    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">5-Yr Surface Temp</div>
        <div class="kpi-val">${p.lst_5yr.toFixed(2)} °C</div>
        <div class="kpi-note">Heat rank #${p.rank_all} of 252${p.rank_mcd ? ` (#${p.rank_mcd} MCD)` : ''}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Greenness (NDVI)</div>
        <div class="kpi-val">${p.ndvi_5yr.toFixed(3)}</div>
        <div class="kpi-note">${ordinal(p.rank_green)} greenest of 252 (1 = greenest)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Persistent Hot Spot</div>
        <div class="kpi-val">${p.persist_pct.toFixed(1)}%</div>
        <div class="kpi-note">${persistNote}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">People Exposure</div>
        <div class="kpi-val">${p.rank_exp ? `#${p.rank_exp}` : '—'}</div>
        <div class="kpi-note">${p.rank_exp ? `of 250 MCD wards (screening score)` : 'No GSDL pop for Non-MCD'}</div>
      </div>
    </div>

    <div class="detail-box">
      <div class="detail-title">
        <span>Land cover (ESA WorldCover)</span>
        <span>Built-up LST: ${p.lst_builtup.toFixed(2)} °C</span>
      </div>
      <div class="lc-bar" role="img" aria-label="Land cover breakdown">
        <div class="lc-built" style="width:${p.pct_built.toFixed(1)}%"></div>
        <div class="lc-tree" style="width:${p.pct_tree.toFixed(1)}%"></div>
        <div class="lc-crop" style="width:${p.pct_crop_bare.toFixed(1)}%"></div>
      </div>
      <div class="lc-labels">
        <span><i class="dot-swatch" style="background:#64748b"></i>Built-up ${p.pct_built.toFixed(1)}%</span>
        <span><i class="dot-swatch" style="background:#16a34a"></i>Trees ${p.pct_tree.toFixed(1)}%</span>
        <span><i class="dot-swatch" style="background:#eab308"></i>Crop/bare ${p.pct_crop_bare.toFixed(1)}%</span>
        ${otherLc >= 2 ? `<span>Other ${otherLc.toFixed(0)}%</span>` : ''}
      </div>
      <div class="residual-line">${resLabel} <span style="color:#64748b">(association, not causation)</span>.</div>
    </div>

    <div class="detail-box">
      <div class="detail-title">
        <span>Within-ward spread (p10–p90)</span>
        <span>${p.p10.toFixed(1)}–${p.p90.toFixed(1)} °C (${spread.toFixed(1)} °C gap)</span>
      </div>
      <div class="kpi-note">${p.pct_gt44.toFixed(1)}% of land averages ≥ 44 °C across 2022–2026.</div>
      ${hotPocketFlag ? `<div class="pocket-flag">Average looks cooler, yet ${Math.max(p.pct_gt44, p.persist_pct).toFixed(1)}% of its land has hot pockets.</div>` : ''}
    </div>

    <div class="detail-box">
      <div class="detail-title">
        <span>5-Year summer history (2022–2026)</span>
        <span>2026: ${p.lst_2026.toFixed(2)} °C</span>
      </div>
      ${renderSparkline(p.lst_yr, p.lst_5yr)}
      <div class="spark-note">2026 was <strong>${diff2026 >= 0 ? '+' : '−'}${Math.abs(diff2026).toFixed(2)} °C ${diff2026 >= 0 ? 'warmer' : 'cooler'}</strong> than this ward's 5-year mean (5 summers only; not a trend test).</div>
    </div>

    <div class="pop-footnote">
      <span>Pop (GSDL 2022 file): <strong>${popText}</strong></span>
      <span>2026 NDVI: <strong>${p.ndvi_2026.toFixed(3)}</strong></span>
    </div>
  `;

  document.getElementById('btn-compare-toggle').addEventListener('click', () => {
    if (compareIds.has(id)) {
      compareIds.delete(id);
    } else if (compareIds.size < 4) {
      compareIds.add(id);
    } else {
      window.alert('You can compare up to 4 wards at a time. Remove one in Compare first.');
      return;
    }
    updateCompareBadge();
    updateUrlHash();
    renderInfoCard(p);
  });

  const copyBtn = document.getElementById('btn-copy-link');
  copyBtn.addEventListener('click', async () => {
    const shareUrl = window.location.href;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { if (copyBtn) copyBtn.textContent = 'Copy link'; }, 1800);
        return;
      } catch {
        // Fall through to manual prompt without claiming Copied!
      }
    }
    copyBtn.textContent = 'Copy manually';
    window.prompt('Copy this shareable link:', shareUrl);
    setTimeout(() => { if (copyBtn) copyBtn.textContent = 'Copy link'; }, 1800);
  });

  document.getElementById('btn-print-sheet').addEventListener('click', () => window.print());
}

function updateCompareBadge() {
  compareCountEl.textContent = String(compareIds.size);
  compareCountEl.hidden = compareIds.size === 0;
}

function selectEntry(entry, shouldZoom = false) {
  if (selectedEntry && geojsonLayer) {
    geojsonLayer.resetStyle(selectedEntry.layer);
  }
  selectedEntry = entry;
  entry.layer.setStyle({ color: '#0f172a', weight: 3.2, fillOpacity: 0.92 });
  if (entry.layer.bringToFront) entry.layer.bringToFront();
  resetBtnSidebar.hidden = false;
  resetBtnMap.hidden = false;
  renderInfoCard(entry.feature.properties);
  updateUrlHash();
  if (window.innerWidth <= 860) {
    setSheetState('half');
  }
  if (shouldZoom) {
    map.fitBounds(entry.layer.getBounds(), { padding: [50, 50], maxZoom: 14 });
  }
}

function resetView() {
  if (selectedEntry && geojsonLayer) geojsonLayer.resetStyle(selectedEntry.layer);
  selectedEntry = null;
  searchInput.value = '';
  closeDropdown();
  resetBtnSidebar.hidden = true;
  resetBtnMap.hidden = true;
  renderEmptyCard();
  updateUrlHash();
  if (geojsonLayer) map.fitBounds(geojsonLayer.getBounds(), { padding: [20, 20] });
}

function setActiveLayer(layerKey, updateHash = true) {
  if (!LAYER_LABELS[layerKey]) return;
  activeLayerKey = layerKey;
  document.querySelectorAll('.layer-tab').forEach((b) => {
    const active = b.dataset.layer === layerKey;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  scaleToggleEl.hidden = !(layerKey === 'lst_5yr' || layerKey === 'lst_builtup');
  renderLegend();
  if (geojsonLayer) {
    geojsonLayer.eachLayer((layer) => {
      geojsonLayer.resetStyle(layer);
      if (!layer._wardLblBound) layer.setTooltipContent(tooltipHtml(layer.feature.properties));
    });
    if (selectedEntry) {
      selectedEntry.layer.setStyle({ color: '#0f172a', weight: 3.2, fillOpacity: 0.92 });
      if (selectedEntry.layer.bringToFront) selectedEntry.layer.bringToFront();
    }
  }
  if (updateHash) updateUrlHash();
}

// -----------------------------------------------------------------------------
// 5. Grouped Search (Wards, Localities/Metro/Pincodes, Zones, ACs)
// -----------------------------------------------------------------------------
function closeDropdown() {
  searchResultsEl.hidden = true;
  searchResultsEl.innerHTML = '';
  searchInput.setAttribute('aria-expanded', 'false');
  searchInput.setAttribute('aria-activedescendant', '');
  searchFlatItems = [];
  highlightIdx = -1;
}

function updateSearchHighlight() {
  const opts = searchResultsEl.querySelectorAll('[role="option"]');
  opts.forEach((el, i) => {
    const active = i === highlightIdx;
    el.classList.toggle('is-highlighted', active);
    el.setAttribute('aria-selected', String(active));
    if (active) {
      searchInput.setAttribute('aria-activedescendant', el.id);
      el.scrollIntoView({ block: 'nearest' });
    }
  });
}

function renderSearchDropdown() {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) {
    closeDropdown();
    return;
  }

  const wardMatches = [];
  const locMatches = [];
  const zoneMatches = [];
  const acMatches = [];

  // Wards & Local Bodies
  allEntries.forEach((entry) => {
    const p = entry.feature.properties;
    const nameL = p.name.toLowerCase();
    const zClean = cleanZone(p.zone).toLowerCase();
    const acL = (p.ac_name || '').toLowerCase();
    const wardStr = p.ward_no ? String(p.ward_no) : '';

    let score = 99;
    let reason = cleanZone(p.zone);
    if (wardStr && (q === wardStr || q === `w${wardStr}` || q === `ward ${wardStr}`)) score = 0;
    else if (entry.aliases.some((a) => a === q)) { score = 1; reason = `${cleanZone(p.zone)} • matched alias`; }
    else if (nameL.startsWith(q)) score = 2;
    else if (wardStr && wardStr.startsWith(q)) score = 3;
    else if (nameL.split(/\s+/).some((w) => w.startsWith(q)) || nameL.includes(q)) score = 4;
    else if (entry.aliases.some((a) => a.includes(q))) { score = 5; reason = `${cleanZone(p.zone)} • matched alias`; }
    else if (acL.includes(q)) {
      acMatches.push({ entry, reason: `Matched AC: ${p.ac_name}` });
      return;
    } else if (zClean.includes(q) || p.zone.toLowerCase().includes(q)) {
      zoneMatches.push({ entry, reason: `In ${cleanZone(p.zone)}` });
      return;
    }

    if (score < 99) wardMatches.push({ entry, score, reason });
  });

  wardMatches.sort((a, b) => a.score - b.score || a.entry.feature.properties.rank_all - b.entry.feature.properties.rank_all);

  // Localities, Landmarks, Metro & Pincodes
  localities.forEach((loc) => {
    const hay = `${loc.name} ${loc.type} ${loc.pin}`.toLowerCase();
    if (hay.includes(q) && loc.entry) {
      locMatches.push({
        entry: loc.entry,
        label: loc.name,
        reason: `${loc.type} • ${loc.pin} → ${loc.entry.feature.properties.ward_no ? `W${loc.entry.feature.properties.ward_no} ` : ''}${loc.entry.feature.properties.name}`,
      });
    }
  });

  const maxPerGroup = showAllSearch ? 999 : 6;
  const groups = [
    { title: 'Wards & Local Bodies', items: wardMatches.map((m) => ({ entry: m.entry, label: `${m.entry.feature.properties.ward_no ? `W${m.entry.feature.properties.ward_no} ` : ''}${m.entry.feature.properties.name}`, reason: m.reason })) },
    { title: 'Localities, Metro & Pincodes', items: locMatches },
    { title: 'By Assembly Constituency', items: acMatches.map((m) => ({ entry: m.entry, label: `${m.entry.feature.properties.ward_no ? `W${m.entry.feature.properties.ward_no} ` : ''}${m.entry.feature.properties.name}`, reason: m.reason })) },
    { title: 'By Zone', items: zoneMatches.map((m) => ({ entry: m.entry, label: `${m.entry.feature.properties.ward_no ? `W${m.entry.feature.properties.ward_no} ` : ''}${m.entry.feature.properties.name}`, reason: m.reason })) },
  ].filter((g) => g.items.length > 0);

  searchResultsEl.innerHTML = '';
  searchFlatItems = [];
  highlightIdx = -1;

  if (groups.length === 0) {
    searchResultsEl.innerHTML = '<div style="padding:10px 12px;font-size:0.88rem;color:#64748b;">No matches found. Try a ward name, number, locality, or pincode.</div>';
    searchResultsEl.hidden = false;
    searchInput.setAttribute('aria-expanded', 'true');
    return;
  }

  let totalHidden = 0;
  groups.forEach((grp) => {
    const hdr = document.createElement('div');
    hdr.className = 'search-group-hdr';
    hdr.textContent = `${grp.title} (${grp.items.length})`;
    searchResultsEl.appendChild(hdr);

    const slice = grp.items.slice(0, maxPerGroup);
    totalHidden += grp.items.length - slice.length;

    slice.forEach((item) => {
      const idx = searchFlatItems.length;
      searchFlatItems.push(item);
      const p = item.entry.feature.properties;
      const opt = document.createElement('div');
      opt.className = 'search-opt';
      opt.id = `sopt-${idx}`;
      opt.setAttribute('role', 'option');
      opt.setAttribute('aria-selected', 'false');
      opt.innerHTML = `
        <span>
          <strong>${escapeHtml(item.label)}</strong>
          <span class="search-meta">${escapeHtml(item.reason)} • #${p.rank_all}</span>
        </span>
        <span class="search-val">${p.lst_5yr.toFixed(1)} °C</span>
      `;
      opt.addEventListener('click', () => {
        searchInput.value = item.label;
        closeDropdown();
        selectEntry(item.entry, true);
      });
      opt.addEventListener('mouseenter', () => {
        highlightIdx = idx;
        updateSearchHighlight();
      });
      searchResultsEl.appendChild(opt);
    });
  });

  if (totalHidden > 0) {
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'search-more-btn';
    moreBtn.textContent = `Show all ${searchFlatItems.length + totalHidden} matches`;
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showAllSearch = true;
      renderSearchDropdown();
    });
    searchResultsEl.appendChild(moreBtn);
  }

  searchResultsEl.hidden = false;
  searchInput.setAttribute('aria-expanded', 'true');
}

// -----------------------------------------------------------------------------
// 6. Data Browser (All 252 Areas + 12 MCD Zones separated from Non-MCD)
// -----------------------------------------------------------------------------
function renderBrowserPanel() {
  browserToolbar.hidden = activeBrowserTab !== 'wards';
  if (activeBrowserTab === 'zones') {
    const mcdZones = new Map();
    const nonMcd = [];
    allEntries.forEach((e) => {
      const p = e.feature.properties;
      if (p.local_body !== MCD_NAME) {
        nonMcd.push(p);
        return;
      }
      if (!mcdZones.has(p.zone)) {
        mcdZones.set(p.zone, { zone: p.zone, n: 0, lst: 0, built: 0, ndvi: 0, persist: 0 });
      }
      const g = mcdZones.get(p.zone);
      g.n += 1; g.lst += p.lst_5yr; g.built += p.lst_builtup; g.ndvi += p.ndvi_5yr; g.persist += p.persist_pct;
    });

    const zRows = [...mcdZones.values()]
      .map((g) => ({ ...g, lst: g.lst / g.n, built: g.built / g.n, ndvi: g.ndvi / g.n, persist: g.persist / g.n }))
      .sort((a, b) => b.lst - a.lst);

    browserPanel.innerHTML = `
      <h3 class="section-subhead">12 MCD Zones (unweighted average of ward values)</h3>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>Zone</th><th class="num-col">Wards</th><th class="num-col">Avg LST</th><th class="num-col">Built-Up</th><th class="num-col">NDVI</th><th class="num-col">Persist</th></tr></thead>
          <tbody>
            ${zRows.map((z) => `<tr>
              <td><strong>${escapeHtml(cleanZone(z.zone))}</strong></td>
              <td class="num-col">${z.n}</td>
              <td class="num-col">${z.lst.toFixed(2)} °C</td>
              <td class="num-col">${z.built.toFixed(2)} °C</td>
              <td class="num-col">${z.ndvi.toFixed(3)}</td>
              <td class="num-col">${z.persist.toFixed(1)}%</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <h3 class="section-subhead">Non-MCD Local Bodies (single unsubdivided areas)</h3>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>Local Body</th><th class="num-col">LST</th><th class="num-col">Built-Up</th><th class="num-col">NDVI</th><th class="num-col">Persist</th></tr></thead>
          <tbody>
            ${nonMcd.map((p) => `<tr>
              <td><button type="button" class="row-link-btn" data-pick-id="${entryId(p)}">${escapeHtml(p.name)}</button></td>
              <td class="num-col">${p.lst_5yr.toFixed(2)} °C</td>
              <td class="num-col">${p.lst_builtup.toFixed(2)} °C</td>
              <td class="num-col">${p.ndvi_5yr.toFixed(3)}</td>
              <td class="num-col">${p.persist_pct.toFixed(1)}%</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
    browserPanel.querySelectorAll('[data-pick-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = allEntries.find((e) => entryId(e.feature.properties) === btn.dataset.pickId);
        if (target) { browserDialog.close(); selectEntry(target, true); }
      });
    });
    return;
  }

  const q = browserSearch.value.trim().toLowerCase();
  const zFilter = browserZone.value;
  const [sortField, sortDir] = browserSort.value.split(':');

  const filtered = allEntries
    .filter((e) => {
      const p = e.feature.properties;
      if (zFilter && p.zone !== zFilter) return false;
      if (q && !e.searchText.includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      const pa = a.feature.properties;
      const pb = b.feature.properties;
      const va = sortField === 'spread' ? (pa.p90 - pa.p10) : (pa[sortField] ?? -1);
      const vb = sortField === 'spread' ? (pb.p90 - pb.p10) : (pb[sortField] ?? -1);
      return sortDir === 'desc' ? vb - va : va - vb;
    });

  browserPanel.innerHTML = `
    <p style="margin:0 0 8px 0;font-size:0.86rem;color:#475569;">Showing <strong>${filtered.length}</strong> of 252 areas. Click any ward name to jump straight to it on the map.</p>
    <div class="table-scroll">
      <table class="data-table">
        <thead><tr><th>Rank</th><th>Ward / Area</th><th class="num-col">LST</th><th class="num-col">Built-Up</th><th class="num-col">NDVI</th><th class="num-col">Persist</th><th class="num-col">p10–p90</th></tr></thead>
        <tbody>
          ${filtered.map((e) => {
            const p = e.feature.properties;
            const prefix = p.ward_no ? `W${p.ward_no} ` : '';
            return `<tr>
              <td>#${p.rank_all}</td>
              <td>
                <button type="button" class="row-link-btn" data-pick-id="${entryId(p)}">${prefix}${escapeHtml(p.name)}</button>
                <span class="search-meta">${escapeHtml(cleanZone(p.zone))}</span>
              </td>
              <td class="num-col"><strong>${p.lst_5yr.toFixed(2)} °C</strong></td>
              <td class="num-col">${p.lst_builtup.toFixed(2)} °C</td>
              <td class="num-col">${p.ndvi_5yr.toFixed(3)}</td>
              <td class="num-col">${p.persist_pct.toFixed(1)}%</td>
              <td class="num-col">${(p.p90 - p.p10).toFixed(1)} °C</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
  browserPanel.querySelectorAll('[data-pick-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = allEntries.find((e) => entryId(e.feature.properties) === btn.dataset.pickId);
      if (target) { browserDialog.close(); selectEntry(target, true); }
    });
  });
}

// -----------------------------------------------------------------------------
// 7. Linked Scatter Plot & Histogram (Click any dot → jump to ward!)
// -----------------------------------------------------------------------------
function renderChartsModal() {
  const selId = selectedEntry ? entryId(selectedEntry.feature.properties) : null;
  const xLo = 0.08, xHi = 0.48, yLo = 38.0, yHi = 48.5;
  const w = 780, h = 320, l = 58, r = 755, t = 18, b = 278;
  const sx = (v) => l + ((v - xLo) / (xHi - xLo)) * (r - l);
  const sy = (v) => b - ((v - yLo) / (yHi - yLo)) * (b - t);

  const dots = allEntries.map((e) => {
    const p = e.feature.properties;
    const isSel = entryId(p) === selId;
    return `<circle class="scatter-dot" data-pick-id="${entryId(p)}" cx="${sx(p.ndvi_5yr).toFixed(1)}" cy="${sy(p.lst_5yr).toFixed(1)}" r="${isSel ? 8 : 4.5}" fill="${isSel ? '#0f172a' : '#d7191c'}" fill-opacity="${isSel ? 1 : 0.65}" stroke="#ffffff" stroke-width="${isSel ? 2 : 0.6}"><title>${escapeHtml(p.name)}: ${p.lst_5yr.toFixed(2)} °C, NDVI ${p.ndvi_5yr.toFixed(3)}</title></circle>`;
  }).join('');

  const lineY1 = cityStats.slope * 0.10 + cityStats.intercept;
  const lineY2 = cityStats.slope * 0.46 + cityStats.intercept;

  // Histogram (10 bins of 1 °C from 38 to 48)
  const bins = Array.from({ length: 10 }, (_, i) => ({ lo: 38 + i, hi: 39 + i, count: 0 }));
  allEntries.forEach((e) => {
    const bi = Math.min(9, Math.max(0, Math.floor(e.feature.properties.lst_5yr - 38)));
    bins[bi].count += 1;
  });
  const maxC = Math.max(...bins.map((x) => x.count));
  const hw = 780, hh = 155, hl = 48, hr = 755, hb = 128, ht = 16;
  const bw = (hr - hl) / 10;
  const bars = bins.map((bin, i) => {
    const bh = (bin.count / maxC) * (hb - ht);
    const x = hl + i * bw + 4;
    const y = hb - bh;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 8).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="#2c7bb6" opacity="0.82"/>
      <text x="${(x + (bw - 8) / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="#334155">${bin.count}</text>
      <text x="${(x + (bw - 8) / 2).toFixed(1)}" y="${hb + 16}" text-anchor="middle" font-size="11" fill="#475569">${bin.lo}–${bin.hi}°</text>`;
  }).join('');

  const selMarker = selectedEntry
    ? `<line x1="${(hl + ((selectedEntry.feature.properties.lst_5yr - 38) / 10) * (hr - hl)).toFixed(1)}" y1="${ht}" x2="${(hl + ((selectedEntry.feature.properties.lst_5yr - 38) / 10) * (hr - hl)).toFixed(1)}" y2="${hb}" stroke="#b91c1c" stroke-width="2.5" stroke-dasharray="5,3"/>`
    : '';

  chartsBody.innerHTML = `
    <div class="chart-box">
      <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Interactive scatter plot of greenness versus surface temperature">
        ${[38, 40, 42, 44, 46, 48].map((ty) => `<line x1="${l}" y1="${sy(ty)}" x2="${r}" y2="${sy(ty)}" stroke="#e2e8f0"/><text x="${l - 8}" y="${sy(ty) + 4}" text-anchor="end" font-size="11.5" fill="#64748b">${ty}°C</text>`).join('')}
        ${[0.10, 0.20, 0.30, 0.40].map((tx) => `<text x="${sx(tx)}" y="${b + 18}" text-anchor="middle" font-size="11.5" fill="#64748b">${tx.toFixed(2)}</text>`).join('')}
        <line x1="${sx(0.10)}" y1="${sy(lineY1)}" x2="${sx(0.46)}" y2="${sy(lineY2)}" stroke="#0f172a" stroke-width="2" stroke-dasharray="6,4"/>
        ${dots}
        <text x="${(l + r) / 2}" y="${b + 38}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#334155">5-Year Mean Greenness (NDVI)</text>
      </svg>
      <p class="chart-caption">Live OLS fit: <code>LST = ${cityStats.slope.toFixed(2)} × NDVI + ${cityStats.intercept.toFixed(2)}</code> (<strong>R² = ${cityStats.r2.toFixed(3)}</strong>). Click any dot to jump to that ward on the map.</p>
    </div>
    <div class="chart-box">
      <svg viewBox="0 0 ${hw} ${hh}" role="img" aria-label="Distribution histogram of 252 ward surface temperatures">
        ${bars}
        ${selMarker}
      </svg>
      <p class="chart-caption">Distribution of 5-year mean surface temperatures across all 252 areas${selectedEntry ? ` (dashed red line = <strong>${escapeHtml(selectedEntry.feature.properties.name)}</strong>)` : ''}.</p>
    </div>
  `;

  chartsBody.querySelectorAll('[data-pick-id]').forEach((dot) => {
    dot.addEventListener('click', () => {
      const target = allEntries.find((e) => entryId(e.feature.properties) === dot.dataset.pickId);
      if (target) { chartsDialog.close(); selectEntry(target, true); }
    });
  });
}

// -----------------------------------------------------------------------------
// 8. Compare Wards Modal (2–4 wards side-by-side)
// -----------------------------------------------------------------------------
function renderCompareModal() {
  const chosen = [...compareIds]
    .map((id) => allEntries.find((e) => entryId(e.feature.properties) === id))
    .filter(Boolean);

  if (chosen.length === 0) {
    compareBody.innerHTML = '<p style="font-size:0.94rem;color:#475569;">No wards selected yet. Click any ward on the map and press <strong>+ Compare</strong> to compare up to 4 wards side-by-side.</p>';
    return;
  }

  compareBody.innerHTML = `
    <div class="compare-grid">
      ${chosen.map((e) => {
        const p = e.feature.properties;
        const zMed = cityStats.zoneMedians[p.zone] ?? cityStats.medianLst;
        const dCity = p.lst_5yr - cityStats.medianLst;
        const dZone = p.lst_5yr - zMed;
        return `<div class="compare-card">
          <h3>${p.ward_no ? `W${p.ward_no} ` : ''}${escapeHtml(p.name)}</h3>
          <div class="search-meta" style="margin-bottom:8px;">${escapeHtml(cleanZone(p.zone))}</div>
          <div class="compare-row-item"><span>5-Yr LST</span><strong>${p.lst_5yr.toFixed(2)} °C</strong></div>
          <div class="compare-row-item"><span>vs City median</span><strong>${dCity >= 0 ? '+' : '−'}${Math.abs(dCity).toFixed(2)} °C</strong></div>
          <div class="compare-row-item"><span>vs Zone median</span><strong>${dZone >= 0 ? '+' : '−'}${Math.abs(dZone).toFixed(2)} °C</strong></div>
          <div class="compare-row-item"><span>Built-up only</span><strong>${p.lst_builtup.toFixed(2)} °C</strong></div>
          <div class="compare-row-item"><span>NDVI</span><strong>${p.ndvi_5yr.toFixed(3)}</strong></div>
          <div class="compare-row-item"><span>Persistent %</span><strong>${p.persist_pct.toFixed(1)}%</strong></div>
          <div class="compare-row-item"><span>Crop / Bare</span><strong>${p.pct_crop_bare.toFixed(1)}%</strong></div>
          <button type="button" class="action-btn" style="margin-top:8px;width:100%;" data-remove-cmp="${entryId(p)}">Remove</button>
        </div>`;
      }).join('')}
    </div>
  `;
  compareBody.querySelectorAll('[data-remove-cmp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      compareIds.delete(btn.dataset.removeCmp);
      updateCompareBadge();
      updateUrlHash();
      renderCompareModal();
      if (selectedEntry) renderInfoCard(selectedEntry.feature.properties);
    });
  });
}

// -----------------------------------------------------------------------------
// 9. Stage 2 Validation Pins Overlay
// -----------------------------------------------------------------------------
function toggleValidationPins() {
  pinsVisible = !pinsVisible;
  pinsBtn.setAttribute('aria-pressed', String(pinsVisible));
  if (!pinsLayer) {
    pinsLayer = L.layerGroup(VALIDATION_PINS.map((pt) => {
      const m = L.circleMarker([pt.lat, pt.lon], {
        radius: 8,
        fillColor: pt.expected === 'Cool' ? '#0284c7' : '#b91c1c',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 0.95,
      });
      m.bindPopup(`<strong>${escapeHtml(pt.name)}</strong> (${pt.expected})<br/>2026 LST: <strong>${pt.lst.toFixed(2)} °C</strong> • NDVI: <strong>${pt.ndvi.toFixed(3)}</strong><br/>${escapeHtml(pt.note)}`);
      return m;
    }));
  }
  if (pinsVisible) pinsLayer.addTo(map);
  else map.removeLayer(pinsLayer);
}

// -----------------------------------------------------------------------------
// 10. Load Data & Wire Events
// -----------------------------------------------------------------------------
function applyInitialHash() {
  // Support BOTH query params (?embed=1&ward=126) and hash params (#ward=126&layer=...)
  const params = new URLSearchParams(window.location.search);
  const rawHash = window.location.hash.replace(/^#/, '');
  if (rawHash) {
    const hashParams = new URLSearchParams(rawHash);
    hashParams.forEach((v, k) => params.set(k, v));
  }
  if (![...params.keys()].length) return;
  const scaleParam = params.get('scale');
  if (scaleParam === 'absolute' || scaleParam === 'quantile') {
    scaleMode = scaleParam;
    document.querySelectorAll('.scale-btn').forEach((b) => {
      const active = b.dataset.scale === scaleMode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }
  const layerParam = params.get('layer');
  if (layerParam && LAYER_LABELS[layerParam]) {
    setActiveLayer(layerParam, false);
  }
  const cmpParam = params.get('compare');
  if (cmpParam) {
    cmpParam.split(',').slice(0, 4).forEach((id) => {
      if (allEntries.some((e) => entryId(e.feature.properties) === id)) compareIds.add(id);
    });
    updateCompareBadge();
  }
  const wardParam = params.get('ward');
  const areaParam = (params.get('area') || '').toUpperCase();
  let target = null;
  if (wardParam) target = allEntries.find((e) => e.feature.properties.ward_no === Number(wardParam));
  else if (areaParam === 'NDMC') target = allEntries.find((e) => e.feature.properties.local_body === 'New Delhi Municipal Council');
  else if (areaParam === 'CANTT') target = allEntries.find((e) => e.feature.properties.local_body === 'Delhi Cantonment Board');
  if (target) selectEntry(target, true);
}

async function initApp() {
  try {
    const [geoResp, locResp] = await Promise.all([
      fetch(GEOJSON_URL),
      fetch(LOCALITIES_URL).catch(() => null),
    ]);
    if (!geoResp.ok) throw new Error(`HTTP ${geoResp.status} loading GeoJSON`);
    const geojson = await geoResp.json();
    const rawLocs = (locResp && locResp.ok) ? await locResp.json() : [];

    // Compute all dynamic stats (zero hard-coded ranks or R²)
    const lstVals = geojson.features.map((f) => f.properties.lst_5yr);
    const ndviVals = geojson.features.map((f) => f.properties.ndvi_5yr);
    const builtVals = geojson.features.map((f) => f.properties.lst_builtup);
    const ols = computeOls(ndviVals, lstVals);

    const byZoneLst = {};
    geojson.features.forEach((f) => {
      const z = f.properties.zone;
      (byZoneLst[z] ||= []).push(f.properties.lst_5yr);
    });
    const zoneMedians = {};
    Object.keys(byZoneLst).forEach((z) => { zoneMedians[z] = computeMedian(byZoneLst[z]); });

    cityStats = {
      minLst: Math.min(...lstVals),
      maxLst: Math.max(...lstVals),
      medianLst: computeMedian(lstVals),
      slope: ols.slope,
      intercept: ols.intercept,
      r2: ols.r2,
      hottestEntry: null,
      coolestEntry: null,
      zoneMedians,
      breaks: {
        lst_5yr: buildQuantileClasses(lstVals, TEMP_PALETTE, (v) => `${v.toFixed(1)}°`),
        lst_builtup: buildQuantileClasses(builtVals, TEMP_PALETTE, (v) => `${v.toFixed(1)}°`),
        ndvi_5yr: buildQuantileClasses(ndviVals, NDVI_PALETTE, (v) => v.toFixed(2)),
      },
    };

    const aboutR2 = document.getElementById('about-r2');
    if (aboutR2) aboutR2.textContent = `R² = ${ols.r2.toFixed(3)}`;

    geojsonLayer = L.geoJSON(geojson, {
      style: styleForFeature,
      onEachFeature: (feature, layer) => {
        const p = feature.properties;
        const aliases = [];
        if (p.ward_no) aliases.push(String(p.ward_no), `w${p.ward_no}`, `ward ${p.ward_no}`);
        if (p.local_body === 'New Delhi Municipal Council') aliases.push('ndmc', 'lutyens', 'new delhi');
        if (p.local_body === 'Delhi Cantonment Board') aliases.push('cantt', 'cantonment', 'delhi cantt');

        const entry = {
          feature,
          layer,
          aliases,
          searchText: `${p.ward_no ? `W${p.ward_no} ` : ''}${p.name} ${p.zone} ${cleanZone(p.zone)} ${p.ac_name} ${p.local_body} ${aliases.join(' ')}`.toLowerCase(),
        };
        allEntries.push(entry);
        if (!cityStats.hottestEntry || p.rank_all < cityStats.hottestEntry.feature.properties.rank_all) {
          cityStats.hottestEntry = entry;
        }
        if (!cityStats.coolestEntry || p.rank_all > cityStats.coolestEntry.feature.properties.rank_all) {
          cityStats.coolestEntry = entry;
        }

        layer.bindTooltip(tooltipHtml(p), { sticky: true });
        layer.on({
          mouseover: (e) => {
            if (!selectedEntry || e.target !== selectedEntry.layer) {
              e.target.setStyle({ weight: 2, color: '#0f172a', fillOpacity: 0.9 });
            }
          },
          mouseout: (e) => {
            if (!selectedEntry || e.target !== selectedEntry.layer) {
              geojsonLayer.resetStyle(e.target);
            }
          },
          click: () => {
            searchInput.value = '';
            closeDropdown();
            selectEntry(entry, false);
          },
        });
      },
    }).addTo(map);

    // Resolve localities via exact point-in-polygon against real ward boundaries
    localities = rawLocs.map((loc) => ({ ...loc, entry: findEntryAtLatLon(loc.lat, loc.lon) })).filter((l) => l.entry);

    // Populate zone dropdown in Data Browser
    const uniqZones = [...new Set(allEntries.map((e) => e.feature.properties.zone))].sort();
    uniqZones.forEach((z) => {
      const opt = document.createElement('option');
      opt.value = z;
      opt.textContent = cleanZone(z);
      browserZone.appendChild(opt);
    });

    if (!labelTooltipsBound) {
      map.on('zoomend', updateZoomLabels);
      labelTooltipsBound = true;
    }

    map.fitBounds(geojsonLayer.getBounds(), { padding: [20, 20] });
    renderLegend();
    renderEmptyCard();
    applyInitialHash();
    statusEl.classList.add('is-hidden');
  } catch (err) {
    console.error('Initialization failed:', err);
    statusEl.textContent = 'Could not load map data. Serve via HTTP (see README).';
  }
}

// Event Wiring
document.querySelectorAll('.layer-tab').forEach((btn) => {
  btn.addEventListener('click', () => setActiveLayer(btn.dataset.layer));
  btn.addEventListener('keydown', (e) => {
    const tabs = [...document.querySelectorAll('.layer-tab')];
    const i = tabs.indexOf(btn);
    if (e.key === 'ArrowRight') { tabs[(i + 1) % tabs.length].focus(); setActiveLayer(tabs[(i + 1) % tabs.length].dataset.layer); }
    if (e.key === 'ArrowLeft') { tabs[(i - 1 + tabs.length) % tabs.length].focus(); setActiveLayer(tabs[(i - 1 + tabs.length) % tabs.length].dataset.layer); }
  });
});

document.querySelectorAll('.scale-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    scaleMode = btn.dataset.scale;
    document.querySelectorAll('.scale-btn').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    setActiveLayer(activeLayerKey);
  });
});

searchInput.addEventListener('input', () => { showAllSearch = false; renderSearchDropdown(); });
searchInput.addEventListener('focus', renderSearchDropdown);
searchInput.addEventListener('keydown', (e) => {
  const q = searchInput.value.trim();
  if (e.key === 'ArrowDown') {
    if (searchFlatItems.length === 0) return;
    e.preventDefault();
    highlightIdx = (highlightIdx + 1) % searchFlatItems.length;
    updateSearchHighlight();
  } else if (e.key === 'ArrowUp') {
    if (searchFlatItems.length === 0) return;
    e.preventDefault();
    highlightIdx = (highlightIdx - 1 + searchFlatItems.length) % searchFlatItems.length;
    updateSearchHighlight();
  } else if (e.key === 'Enter') {
    if (!q) return;
    e.preventDefault();
    const chosen = highlightIdx >= 0 ? searchFlatItems[highlightIdx] : searchFlatItems[0];
    if (chosen) {
      searchInput.value = chosen.label;
      closeDropdown();
      selectEntry(chosen.entry, true);
    }
  } else if (e.key === 'Escape') {
    closeDropdown();
  }
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-block')) closeDropdown();
});

locBtn.addEventListener('click', () => {
  if (!navigator.geolocation) {
    locStatusEl.textContent = 'Location is not available in this browser.';
    locStatusEl.hidden = false;
    return;
  }
  locStatusEl.textContent = 'Checking your location locally (never sent to a server)…';
  locStatusEl.hidden = false;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const match = findEntryAtLatLon(pos.coords.latitude, pos.coords.longitude);
      if (match) {
        locStatusEl.textContent = `Approximate match: ${match.feature.properties.name} (verify near boundaries).`;
        selectEntry(match, true);
      } else {
        locStatusEl.textContent = 'Your location appears to be outside NCT of Delhi ward boundaries.';
      }
    },
    () => {
      locStatusEl.textContent = 'Location permission declined — try searching a locality or pincode instead.';
    },
    { enableHighAccuracy: false, timeout: 8000 }
  );
});

resetBtnSidebar.addEventListener('click', resetView);
resetBtnMap.addEventListener('click', resetView);
pinsBtn.addEventListener('click', toggleValidationPins);

// Mobile bottom-sheet cycling
sheetToggleBtn.addEventListener('click', () => {
  const cur = sidebarEl.dataset.sheet;
  setSheetState(cur === 'collapsed' ? 'half' : cur === 'half' ? 'full' : 'collapsed');
});

// Dialogs
document.getElementById('btn-open-browser').addEventListener('click', () => {
  renderBrowserPanel();
  browserDialog.showModal();
});
document.getElementById('btn-open-charts').addEventListener('click', () => {
  renderChartsModal();
  chartsDialog.showModal();
});
document.getElementById('btn-open-compare').addEventListener('click', () => {
  renderCompareModal();
  compareDialog.showModal();
});
document.getElementById('btn-open-about').addEventListener('click', () => aboutDialog.showModal());

document.querySelectorAll('[data-browser-tab]').forEach((tab) => {
  tab.addEventListener('click', () => {
    activeBrowserTab = tab.dataset.browserTab;
    document.querySelectorAll('[data-browser-tab]').forEach((t) => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });
    renderBrowserPanel();
  });
});

[browserSearch, browserZone, browserSort].forEach((el) => {
  el.addEventListener('input', renderBrowserPanel);
  el.addEventListener('change', renderBrowserPanel);
});

document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => document.getElementById(btn.dataset.closeDialog).close());
});
[browserDialog, chartsDialog, compareDialog, aboutDialog].forEach((dlg) => {
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
});

initApp();
