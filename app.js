import { areaInputs, score, verdict } from './score.js?v=9';

// ---- settings you can change ----
const TIP_URL = 'https://venmo.com/u/sled-report'; // e.g. 'https://buymeacoffee.com/yourname' — the tip section shows once this is set
const AVY = {
  caic: ['CAIC avalanche forecast', 'https://avalanche.state.co.us'],
  btac: ['Bridger-Teton avalanche', 'https://bridgertetonavalanchecenter.org'],
  gnfac: ['Gallatin avalanche (GNFAC)', 'https://www.mtavalanche.com'],
  wcmac: ['West Central Montana avalanche', 'https://www.missoulaavalanche.org'],
  ipac: ['Idaho Panhandle avalanche', 'https://www.idahopanhandleavalanche.org'],
  sac: ['Sawtooth avalanche', 'https://www.sawtoothavalanche.com'],
  pac: ['Payette avalanche', 'https://payetteavalanche.org'],
  uac: ['Utah avalanche forecast', 'https://utahavalanchecenter.org'],
};
const TOWNS = [
  ['Worthington, MN', 43.62, -95.60], ['Marshall, MN', 44.45, -95.79], ['Mankato, MN', 44.16, -94.00], ['Minneapolis, MN', 44.98, -93.27],
  ['St. Cloud, MN', 45.56, -94.16], ['Rochester, MN', 44.02, -92.46], ['Duluth, MN', 46.79, -92.10], ['Sioux Falls, SD', 43.55, -96.73],
  ['Brookings, SD', 44.31, -96.80], ['Aberdeen, SD', 45.46, -98.49], ['Rapid City, SD', 44.08, -103.23], ['Fargo, ND', 46.88, -96.79],
  ['Grand Forks, ND', 47.93, -97.03], ['Bismarck, ND', 46.81, -100.78], ['Sioux City, IA', 42.50, -96.40], ['Des Moines, IA', 41.59, -93.62],
  ['Cedar Rapids, IA', 41.98, -91.67], ['Omaha, NE', 41.26, -95.94], ['Lincoln, NE', 40.81, -96.70], ['Kansas City, MO', 39.10, -94.58],
  ['Madison, WI', 43.07, -89.40], ['Milwaukee, WI', 43.04, -87.91], ['Chicago, IL', 41.88, -87.63], ['Denver, CO', 39.74, -104.99],
  ['Fort Collins, CO', 40.59, -105.08], ['Cheyenne, WY', 41.14, -104.82], ['Casper, WY', 42.87, -106.31], ['Billings, MT', 45.78, -108.50],
  ['Bozeman, MT', 45.68, -111.04], ['Missoula, MT', 46.87, -113.99], ['Boise, ID', 43.62, -116.20], ['Idaho Falls, ID', 43.49, -112.03],
  ['Salt Lake City, UT', 40.76, -111.89],
];

// ---- helpers ----
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safe = u => (/^https:\/\//.test(u || '') ? u : '#');
const store = {
  get(k, d) { try { const v = localStorage.getItem('sps:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sps:' + k, JSON.stringify(v)); } catch {} },
};
const km = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
// straight line x 1.2 for roads, about 62 mph average
const driveHrs = (from, a) => (from && a.lat != null ? (km(from.lat, from.lon, a.lat, a.lon) * 1.2) / 100 : null);
const fmtHrs = h => (h == null ? '' : h < 1 ? 'under 1 hr' : `~${Math.round(h)} hr drive`);
const inch = v => (v == null ? '–' : `${Math.round(v)}″`);
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---- the one-liner on each area ----
function quip(a, s, fcTotal) {
  const { depth, gain, pct } = a.inputs;
  const pick = arr => arr[hash(a.id + (window.__day || '')) % arr.length];
  const d = Math.round(depth), f = Math.round(fcTotal || 0), g = Math.round(gain);
  if (depth < 12) return pick([`${d} inches on the ground. That's not a ride, that's a lawn with ambitions.`, `Only ${d} inches. Your skid plate would be doing most of the talking.`, `${d} inches. Leave the sled home and go ice fishing.`]);
  if (s.total >= 70 && f >= 12) return pick([`Load the trailer — ${d} inches down and about ${f} more on the way.`, `${d}-inch base with ${f} inches forecast. Call in sick accordingly.`]);
  if (s.total >= 70) return pick([`${d}-inch base and the snowpack's ${pct ?? '–'}% of normal. This is the one.`, `Solid ${d} inches on the ground. Quit reading and start packing.`]);
  if (f >= 15) return pick([`A real storm is coming — about ${f} inches forecast. Check back in a few days.`, `Thin now at ${d} inches, but ${f} more is on the way. Keep the trailer hitched.`]);
  if (g <= 1) return pick([`Hasn't snowed in a week. ${d} inches and holding, like leftovers in the fridge.`, `${d} inches and no new snow lately. Trails fine, powder not.`]);
  if (pct != null && pct < 65) return pick([`Snowpack's only ${pct}% of normal. Trails yes, hero lines no.`, `${d} inches but just ${pct}% of normal. Stay on the trail and stay humble.`]);
  if (s.total >= 55) return pick([`${d} inches and gained ${g} this week. Good trail riding, off-trail is still thin.`, `Decent at ${d} inches. One more storm and this jumps the line.`]);
  return pick([`${d} inches and ${g} new this week. Basically a dusting with ambition.`, `Not there yet at ${d} inches. Wax something and wait.`]);
}

// ---- state ----
let DATA = null;
let from = store.get('from', null);
let maxDrive = store.get('drive', 12);
let states = new Set(store.get('states', []));
let favs = new Set(store.get('favs', []));
let favOnly = store.get('favOnly', false);
let sortBy = store.get('sort', 'score');
const open = new Set();

function enrich(a) {
  const inputs = a.inputs || areaInputs(a);
  const s = score(inputs, a.forecast);
  const fcTotal = a.forecast ? (a.forecast.d1_5 || 0) + (a.forecast.d6_7 || 0) : null;
  return { ...a, inputs, s, v: s ? verdict(s.total) : null, fcTotal, drive: driveHrs(from, a) };
}

function visible() {
  let list = DATA.areas.map(enrich).filter(a => a.s);
  if (states.size) list = list.filter(a => states.has(a.state));
  if (favOnly) list = list.filter(a => favs.has(a.id));
  if (from && maxDrive < 20) list = list.filter(a => a.drive != null && a.drive <= maxDrive);
  const by = { score: (x, y) => y.s.total - x.s.total, drive: (x, y) => (x.drive ?? 1e9) - (y.drive ?? 1e9), fc: (x, y) => (y.fcTotal ?? -1) - (x.fcTotal ?? -1), depth: (x, y) => y.inputs.depth - x.inputs.depth };
  return list.sort(by[sortBy] || by.score);
}

const AVYLVL = { 1: ['Low', '#50b848', 'check'], 2: ['Moderate', '#fff200', 'one'], 3: ['Considerable', '#f7941e', 'two'], 4: ['High', '#ed1c24', 'x'], 5: ['Extreme', '#231f20', 'x'] };
function avyIcon(level) {
  const [name, fill, mark] = AVYLVL[level];
  const ink = level === 5 ? '#ed1c24' : '#111';
  const marks = {
    check: `<path d="M11 21 l4 4 l7 -9" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    one: `<rect x="15.2" y="11" width="3.6" height="10" rx="1.6" fill="${ink}"/><circle cx="17" cy="25" r="2" fill="${ink}"/>`,
    two: `<rect x="11.7" y="11" width="3.6" height="10" rx="1.6" fill="${ink}"/><circle cx="13.5" cy="25" r="2" fill="${ink}"/><rect x="18.7" y="11" width="3.6" height="10" rx="1.6" fill="${ink}"/><circle cx="20.5" cy="25" r="2" fill="${ink}"/>`,
    x: `<path d="M12 12 L22 22 M22 12 L12 22" stroke="${ink}" stroke-width="3.4" stroke-linecap="round" transform="translate(0 1)"/>`,
  };
  return `<svg class="avy" viewBox="0 0 34 34" width="30" height="30" role="img" aria-label="Avalanche danger ${level}, ${name}"><title>Avalanche danger ${level} – ${name}</title><path d="M17 1.5 L32.5 17 L17 32.5 L1.5 17 Z" fill="${fill}" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>${marks[mark]}</svg>`;
}
function avyPill(a) {
  const l = a.avy?.level;
  return AVYLVL[l] ? `<span class="avyw">${avyIcon(l).replace('width="30" height="30"', 'width="24" height="24"')}<span>${AVYLVL[l][0]}</span></span>` : '';
}

function spark(st) {
  const d = (st.depth || []).filter(v => v != null);
  if (d.length < 2) return '';
  const W = 120, H = 36, mx = Math.max(1, ...d) * 1.1;
  const pts = d.map((v, i) => `${(i / (d.length - 1)) * (W - 4) + 2},${H - 3 - (v / mx) * (H - 8)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" aria-label="${d.length}-day snow depth trend"><polyline fill="none" stroke="var(--ice)" stroke-width="2.5" stroke-linejoin="round" points="${pts}"/></svg>`;
}

function row(a, i) {
  const s = a.s, fc = a.forecast;
  const av = AVY[a.av];
  const segs = `<i style="width:${s.depth}%;background:var(--ice)"></i><i style="width:${s.pct}%;background:var(--mut)"></i><i style="width:${s.gain}%;background:var(--wait)"></i><i style="width:${s.fc}%;background:var(--fc)"></i>`;
  return `<li class="area${open.has(a.id) ? ' open' : ''}" id="a-${esc(a.id)}" data-id="${esc(a.id)}">
<div style="display:flex;align-items:center">
<button class="head" style="flex:1" type="button" aria-expanded="${open.has(a.id)}" data-toggle>
 <span class="badge ${a.v.key}" aria-label="Score ${s.total}">${s.total}</span>
 <span>
  <span class="nm">${esc(a.name)}</span> <span class="sub">${esc(a.state)}${a.drive != null ? ' · ' + fmtHrs(a.drive) : ''}</span>
  <span class="stats" style="display:flex"><b class="v-${a.v.key}">${a.v.label}</b><span>Base <b>${inch(a.inputs.depth)}</b></span><span>Last 7d <b>+${inch(a.inputs.gain)}</b></span><span>Next 7d <b>${fc ? inch(a.fcTotal) : 'n/a'}</b></span>${avyPill(a)}</span>
 </span>
</button>
<button class="star" type="button" data-star aria-pressed="${favs.has(a.id)}" aria-label="${favs.has(a.id) ? 'Remove ' : 'Add '}${esc(a.name)} ${favs.has(a.id) ? 'from' : 'to'} favorites">${favs.has(a.id) ? '★' : '☆'}</button>
</div>
<div class="more">
 <p class="quip">${esc(quip(a, s, a.fcTotal))}</p>
 <div class="bar" aria-hidden="true">${segs}</div>
 <div class="key"><span style="--c:var(--ice)">Base</span><span style="--c:var(--mut)">vs. normal${a.inputs.pct != null ? ' ' + a.inputs.pct + '%' : ''}</span><span style="--c:var(--wait)">Last 7 days</span><span style="--c:var(--fc)">Forecast${fc ? ` ${inch(fc.d1_5)} + ${inch(fc.d6_7)}` : ' missing'}</span></div>
 <p class="sub" style="margin:10px 0 0">${esc(a.sub)}</p>
 <div class="sts">${a.stations.map(st => `<div class="st"><span><a href="https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=${Number(String(st.id).split(':')[0])}">${esc(st.name || st.id)}</a>${st.elev ? ` · ${Number(st.elev).toLocaleString()} ft` : ''}<br><span class="sub">${inch((st.depth || []).filter(v => v != null).at(-1))} now${st.pct != null ? ` · ${Number(st.pct)}% of normal` : ''}${st.stale ? ' · old reading' : ''}</span></span>${spark(st)}</div>`).join('')}</div>
 <div class="links">${fc?.link ? `<a href="${esc(safe(fc.link))}">NWS forecast</a>` : ''}${a.avy?.link ? `<a href="${esc(safe(a.avy.link))}">${esc(a.avy.zone && !/zone$/i.test(a.avy.zone) ? a.avy.zone + ' avalanche forecast' : (a.avy.center || 'Avalanche') + ' forecast')}</a>` : av ? `<a href="${esc(safe(av[1]))}">${esc(av[0])}</a>` : '<span class="sub">No avalanche center covers this range</span>'}</div>
</div>
</li>`;
}

function render() {
  const list = visible();
  news(list.length ? list : DATA.areas.map(enrich).filter(a => a.s));
  $('#list').innerHTML = list.length ? list.map(row).join('') : `<li class="empty">No areas match. Try a longer drive, more states, or turn off favorites.</li>`;
  const total = DATA.areas.length;
  $('#count').textContent = `${list.length} of ${total} areas${from && maxDrive < 20 ? ` within ~${maxDrive} hr of ${from.name}` : ''}`;
  const go = list.filter(a => a.v.key === 'go').sort((x, y) => y.s.total - x.s.total);
  const best = [...list].sort((x, y) => y.s.total - x.s.total)[0];
  const where = from && maxDrive < 20 ? ` within ${maxDrive} hours` : '';
  $('#headline').textContent = !best ? 'Nothing matches your filters'
    : go.length >= 2 ? `${go[0].name} and ${go[1].name} lead${where} — load the trailer`
    : go.length === 1 ? `${go[0].name} is the call${where} at ${go[0].s.total}`
    : `Nothing's a Go yet${where} — ${best.name} is closest at ${best.s.total}`;
}

function news(list) {
  const items = [];
  const g24 = a => {
    let t = 0, w = 0;
    for (const st of a.stations) { const d = (st.depth || []).filter(v => v != null); if (d.length > 1) { t += st.w * Math.max(0, d.at(-1) - d.at(-2)); w += st.w; } }
    return w ? t / w : 0;
  };
  const top = (arr, f) => arr.map(a => [a, f(a)]).filter(x => x[1] != null).sort((x, y) => y[1] - x[1])[0];
  const link = a => `<a href="#a-${esc(a.id)}" data-jump="${esc(a.id)}">${esc(a.name)}</a>`;
  const used = new Set();
  const fell = top(list, g24);
  if (fell && fell[1] >= 3) { items.push(`${link(fell[0])} picked up about ${Math.round(fell[1])}″ in the last day.`); used.add(fell[0].id); }
  const soon = top(list.filter(a => !used.has(a.id)), a => a.forecast?.d1_2 ?? null);
  if (soon && soon[1] >= 4) { items.push(`${link(soon[0])} could get ${Math.round(soon[1])}″ in the next 2 days.`); used.add(soon[0].id); }
  const week = top(list.filter(a => !used.has(a.id)), a => a.forecast?.d1_5 ?? null);
  if (week && week[1] >= 8) items.push(`${link(week[0])} has ${Math.round(week[1])}″ in the 5-day forecast.`);
  if (!items.length) items.push('Quiet stretch — no big storms in the next few days.');
  $('#news').innerHTML = items.map(t => `<li>${t}</li>`).join('');
}

function renderStates() {
  const all = [...new Set(DATA.areas.map(a => a.state))].sort();
  $('#states').innerHTML = [`<button class="chip" type="button" data-state="" aria-pressed="${states.size === 0}">All</button>`, ...all.map(s => `<button class="chip" type="button" data-state="${esc(s)}" aria-pressed="${states.has(s)}">${esc(s)}</button>`)].join('');
}

function renderFrom() {
  $('#fromStatus').textContent = from ? `From ${from.name}` : 'Set a start to filter by drive time';
  $('#driveRow').hidden = !from;
  $('#drive').value = maxDrive;
  $('#driveOut').textContent = maxDrive >= 20 ? 'Any' : `${maxDrive} hr`;
}

function setFrom(f) { from = f; store.set('from', f); renderFrom(); render(); }

async function findTown(q) {
  q = q.trim();
  const ll = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(q);
  if (ll) return { name: q, lat: +ll[1], lon: +ll[2] };
  const hit = TOWNS.find(t => t[0].toLowerCase().startsWith(q.toLowerCase()));
  if (hit && hit[0].toLowerCase() === q.toLowerCase()) return { name: hit[0], lat: hit[1], lon: hit[2] };
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=us&limit=1&q=${encodeURIComponent(q)}`);
    const j = await r.json();
    if (j[0]) return { name: q.replace(/\b\w/g, c => c.toUpperCase()), lat: +j[0].lat, lon: +j[0].lon };
  } catch {}
  if (hit) return { name: hit[0], lat: hit[1], lon: hit[2] };
  return null;
}

function bind() {
  $('#towns').innerHTML = TOWNS.map(t => `<option value="${esc(t[0])}">`).join('');
  $('#fromForm').addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('#town').value; if (!q.trim()) return;
    $('#fromStatus').textContent = 'Looking up…';
    const f = await findTown(q);
    if (f) { setFrom(f); $('#town').value = ''; } else $('#fromStatus').textContent = `Couldn't find "${q}". Try "Town, ST" or a ZIP.`;
  });
  $('#geo').addEventListener('click', () => {
    if (!navigator.geolocation) { $('#fromStatus').textContent = 'Location isn’t available here — type your town instead.'; return; }
    $('#fromStatus').textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition(
      p => setFrom({ name: 'your location', lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) }),
      () => { $('#fromStatus').textContent = 'Location isn’t available — type your town instead.'; },
      { maximumAge: 36e5, timeout: 10000 });
  });
  $('#drive').addEventListener('input', e => { maxDrive = +e.target.value; store.set('drive', maxDrive); $('#driveOut').textContent = maxDrive >= 20 ? 'Any' : `${maxDrive} hr`; render(); });
  $('#states').addEventListener('click', e => {
    const b = e.target.closest('[data-state]'); if (!b) return;
    const s = b.dataset.state;
    if (!s) states.clear(); else states.has(s) ? states.delete(s) : states.add(s);
    store.set('states', [...states]); renderStates(); render();
  });
  const fo = $('#favOnly');
  fo.setAttribute('aria-pressed', favOnly);
  fo.addEventListener('click', () => { favOnly = !favOnly; store.set('favOnly', favOnly); fo.setAttribute('aria-pressed', favOnly); render(); });
  $('#sort').value = sortBy;
  $('#sort').addEventListener('change', e => { sortBy = e.target.value; store.set('sort', sortBy); render(); });
  $('#list').addEventListener('click', e => {
    const li = e.target.closest('.area'); if (!li) return;
    const id = li.dataset.id;
    if (e.target.closest('[data-star]')) {
      favs.has(id) ? favs.delete(id) : favs.add(id); store.set('favs', [...favs]); render(); return;
    }
    if (e.target.closest('[data-toggle]')) {
      open.has(id) ? open.delete(id) : open.add(id);
      li.classList.toggle('open'); li.querySelector('[data-toggle]').setAttribute('aria-expanded', open.has(id));
    }
  });
  $('#news').addEventListener('click', e => {
    const l = e.target.closest('[data-jump]'); if (!l) return;
    e.preventDefault();
    const id = l.dataset.jump;
    let li = document.getElementById('a-' + id);
    if (!li) { states.clear(); favOnly = false; maxDrive = 20; store.set('states', []); store.set('favOnly', false); store.set('drive', 20); $('#favOnly').setAttribute('aria-pressed', false); renderStates(); renderFrom(); render(); li = document.getElementById('a-' + id); }
    open.add(id); render(); li = document.getElementById('a-' + id);
    li?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  if (TIP_URL && safe(TIP_URL) !== '#') { $('#tipLink').href = TIP_URL; $('#tip').hidden = false; }
}

async function start() {
  bind();
  try {
    const r = await fetch('data.json', { cache: 'no-cache' });
    DATA = await r.json();
  } catch {
    $('#headline').textContent = 'Couldn’t load the snow data. Try again in a minute.';
    return;
  }
  window.__day = (DATA.updated || '').slice(0, 10);
  const up = DATA.updated ? new Date(DATA.updated) : null;
  $('#meta').textContent = `${up ? 'Updated ' + up.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' · ' : ''}${DATA.areas.length} riding areas · SNOTEL snowpack + National Weather Service forecast`;
  renderStates(); renderFrom(); render();
}
start();
