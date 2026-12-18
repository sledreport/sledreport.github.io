// Builds data.json from USDA SNOTEL (snowpack) and National Weather Service (forecast).
// Run: node scripts/update.mjs        (needs internet; runs on GitHub Actions)
// Test: MOCK_DIR=test/fixtures node scripts/update.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { areaInputs, score, verdict } from '../score.js';

const ROOT = new URL('..', import.meta.url);
const UA = process.env.NWS_USER_AGENT || 'SledReport (sled report site)';
const MOCK = process.env.MOCK_DIR;
const DAYS = 14;

async function get(url, { json = false, headers = {} } = {}) {
  if (MOCK) {
    const key = url.replace(/[^a-z0-9]+/gi, '_').slice(0, 180);
    const body = await readFile(new URL(`${MOCK}/${key}`, ROOT), 'utf8');
    return json ? JSON.parse(body) : body;
  }
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: json ? 'application/geo+json' : '*/*', ...headers } });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return json ? await r.json() : await r.text();
    } catch (e) {
      if (i === 2) throw e;
      await new Promise(res => setTimeout(res, 2000 * (i + 1)));
    }
  }
}

// ---------- SNOTEL ----------
export function snotelUrl(triplet) {
  const els = 'name,elevation,latitude,longitude,SNWD::value,WTEQ::value,WTEQ::median_1991,WTEQ::pctOfMedian_1991';
  return `https://wcc.sc.egov.usda.gov/reportGenerator/view_csv/customSingleStationReport/daily/${triplet}/-${DAYS - 1},0/${els}`;
}

export function parseSnotel(csv) {
  const lines = csv.split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#'));
  if (lines.length < 2) throw new Error('no SNOTEL rows');
  const split = l => {
    const out = []; let cur = '', q = false;
    for (const ch of l) {
      if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out.map(s => s.trim());
  };
  const head = split(lines[0]).map(h => h.toLowerCase());
  const col = test => head.findIndex(test);
  const iName = col(h => h.includes('name'));
  const iElev = col(h => h.startsWith('elev'));
  const iLat = col(h => h.startsWith('lat'));
  const iLon = col(h => h.startsWith('lon'));
  const iDepth = col(h => h.includes('snow depth'));
  const iPct = col(h => h.includes('median') && (h.includes('%') || h.includes('percent') || h.includes('pct')));
  const iSwe = col(h => h.includes('snow water equivalent') && !h.includes('median'));
  const iMed = col(h => h.includes('median') && !(h.includes('%') || h.includes('percent') || h.includes('pct')));
  if (iDepth < 0) throw new Error('no snow depth column: ' + lines[0]);
  const num = v => (v === undefined || v === '' ? null : Number(v));
  const rows = lines.slice(1).map(split);
  const depth = rows.map(r => num(r[iDepth]));
  // carry gaps forward so one missing day doesn't zero things out
  for (let i = 1; i < depth.length; i++) if (depth[i] == null) depth[i] = depth[i - 1];
  let pct = null;
  for (let i = rows.length - 1; i >= 0 && pct == null; i--) {
    const r = rows[i];
    if (iPct >= 0 && num(r[iPct]) != null) pct = num(r[iPct]);
    else if (iSwe >= 0 && iMed >= 0 && num(r[iSwe]) != null && num(r[iMed])) pct = Math.round((num(r[iSwe]) / num(r[iMed])) * 100);
  }
  const first = rows[0];
  return {
    name: iName >= 0 ? first[iName] : null,
    elev: iElev >= 0 ? num(first[iElev]) : null,
    lat: iLat >= 0 ? num(first[iLat]) : null,
    lon: iLon >= 0 ? num(first[iLon]) : null,
    depth: depth.slice(-DAYS),
    pct,
  };
}

// ---------- NWS ----------
const MM_PER_IN = 25.4;
export function sumSnow(values, now = new Date()) {
  // values: [{validTime:"2026-12-17T12:00:00+00:00/PT6H", value: mm}]
  const start = now.getTime();
  const day = 864e5;
  let d1_2 = 0, d1_5 = 0, d6_7 = 0, any = false;
  for (const v of values || []) {
    if (v.value == null) continue;
    const [t, dur] = v.validTime.split('/');
    const t0 = Date.parse(t);
    const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(dur || 'PT1H');
    const hours = (Number(m[1] || 0) * 24) + Number(m[2] || 0) || 1;
    const t1 = t0 + hours * 36e5;
    // split the period's amount across the windows it overlaps
    const amt = v.value / MM_PER_IN;
    const overlap = (a, b) => Math.max(0, Math.min(t1, b) - Math.max(t0, a)) / (t1 - t0);
    d1_2 += amt * overlap(start, start + 2 * day);
    d1_5 += amt * overlap(start, start + 5 * day);
    d6_7 += amt * overlap(start + 5 * day, start + 7 * day);
    any = true;
  }
  if (!any) return null;
  return { d1_2: Math.round(d1_2 * 10) / 10, d1_5: Math.round(d1_5 * 10) / 10, d6_7: Math.round(d6_7 * 10) / 10 };
}

async function nwsForecast(lat, lon) {
  const p = await get(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, { json: true });
  const grid = await get(p.properties.forecastGridData, { json: true });
  const uom = grid.properties.snowfallAmount?.uom || 'wmoUnit:mm';
  let vals = grid.properties.snowfallAmount?.values || [];
  if (!uom.endsWith(':mm')) throw new Error('unexpected unit ' + uom);
  return { ...sumSnow(vals), link: `https://forecast.weather.gov/MapClick.php?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}` };
}

// ---------- Avalanche danger (avalanche.org national map layer) ----------
function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function polys(g) { return g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : []; }
function inFeature(lon, lat, f) {
  return polys(f.geometry).some(p => inRing(lon, lat, p[0]) && !p.slice(1).some(h => inRing(lon, lat, h)));
}
function nearKm(lon, lat, f) {
  let best = Infinity;
  for (const p of polys(f.geometry)) for (const [x, y] of p[0]) {
    const dx = (x - lon) * 111 * Math.cos(lat * Math.PI / 180), dy = (y - lat) * 111;
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}
export function avyFor(points, layer) {
  const feats = layer?.features || [];
  let f = null;
  for (const [lat, lon] of points) { f = feats.find(ft => inFeature(lon, lat, ft)); if (f) break; }
  if (!f && points.length) {
    const [lat, lon] = points[0];
    const near = feats.map(ft => [ft, nearKm(lon, lat, ft)]).sort((a, b) => a[1] - b[1])[0];
    if (near && near[1] <= 25) f = near[0];
  }
  if (!f) return null;
  const p = f.properties || {};
  return { level: p.off_season ? null : (p.danger_level ?? null), danger: p.danger || null, zone: p.name || null, center: p.center || null, link: p.link || p.center_link || null, off: !!p.off_season };
}

// ---------- main ----------
async function main() {
  const areas = JSON.parse(await readFile(new URL('areas.json', ROOT), 'utf8'));
  let prev = {};
  try { prev = JSON.parse(await readFile(new URL('data.json', ROOT), 'utf8')); } catch {}
  const prevById = Object.fromEntries((prev.areas || []).map(a => [a.id, a]));
  const problems = [];
  const out = [];
  let avyLayer = null;
  try { avyLayer = await get('https://api.avalanche.org/v2/public/products/map-layer', { json: true }); }
  catch (e) { problems.push(`avalanche map: ${e.message}`); }

  for (const area of areas) {
    const stations = [];
    for (const [triplet, w] of area.stations) {
      try {
        const s = parseSnotel(await get(snotelUrl(triplet)));
        stations.push({ id: triplet, w, ...s });
      } catch (e) {
        problems.push(`${area.id} ${triplet}: ${e.message}`);
        const old = prevById[area.id]?.stations?.find(s => s.id === triplet);
        if (old) stations.push({ ...old, stale: true });
      }
    }
    // forecast point = the main station (largest weight, then highest)
    const pt = [...stations].filter(s => s.lat != null).sort((a, b) => b.w - a.w || (b.elev || 0) - (a.elev || 0))[0];
    let fc = null;
    if (pt) {
      try { fc = await nwsForecast(pt.lat, pt.lon); }
      catch (e) { problems.push(`${area.id} forecast: ${e.message}`); }
    }
    const avy = avyLayer ? avyFor(stations.filter(s => s.lat != null).sort((a, b) => b.w - a.w).map(s => [s.lat, s.lon]), avyLayer) : (prevById[area.id]?.avy ?? null);
    const inp = areaInputs({ stations });
    const sc = score(inp, fc);
    out.push({
      ...area,
      stations: stations.map(({ id, w, name, elev, lat, lon, depth, pct, stale }) => ({ id, w, name, elev, lat, lon, depth, pct, ...(stale ? { stale } : {}) })),
      lat: pt?.lat ?? prevById[area.id]?.lat ?? null,
      lon: pt?.lon ?? prevById[area.id]?.lon ?? null,
      forecast: fc,
      avy,
      inputs: inp,
      score: sc ? sc.total : null,
      verdict: sc ? verdict(sc.total).key : null,
    });
    if (!MOCK) await new Promise(r => setTimeout(r, 300));
  }

  const data = { updated: new Date().toISOString(), sources: { snowpack: 'USDA NRCS SNOTEL', forecast: 'National Weather Service', avalanche: 'avalanche.org' }, problems, areas: out };
  await writeFile(new URL('data.json', ROOT), JSON.stringify(data, null, 1) + '\n');
  console.log(`Wrote ${out.length} areas. ${problems.length} problems.`);
  for (const p of problems) console.log(' -', p);
  if (out.every(a => a.score == null)) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
