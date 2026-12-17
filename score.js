// Shared scoring used by the updater and the website.
// Score 0-100: depth 40, % of median 20, snow gained last 7 days 15, forecast 25.

export function areaInputs(area) {
  let depth = 0, gain = 0, pct = 0, pctW = 0, wsum = 0;
  for (const s of area.stations) {
    const d = (s.depth || []).filter(v => v != null);
    if (!d.length) continue;
    const last = d[d.length - 1];
    const weekAgo = d[Math.max(0, d.length - 8)];
    depth += s.w * last;
    gain += s.w * Math.max(0, last - weekAgo);
    wsum += s.w;
    if (s.pct != null) { pct += s.w * s.pct; pctW += s.w; }
  }
  if (!wsum) return null;
  return {
    depth: Math.round((depth / wsum) * 10) / 10,
    gain: Math.round((gain / wsum) * 10) / 10,
    pct: pctW ? Math.round(pct / pctW) : null,
  };
}

export function score(inp, fc) {
  if (!inp) return null;
  const a = Math.min(inp.depth / 48, 1) * 40;
  const c = inp.pct == null ? null : Math.min(inp.pct / 100, 1) * 20;
  const b = Math.min(inp.gain / 18, 1) * 15;
  const hasF = fc && (fc.d1_5 != null || fc.d6_7 != null);
  const f = hasF ? Math.min(((fc.d1_5 || 0) + 0.75 * (fc.d6_7 || 0)) / 24, 1) * 25 : null;
  const max = 40 + 15 + (c == null ? 0 : 20) + (f == null ? 0 : 25);
  const raw = a + b + (c || 0) + (f || 0);
  const k = 100 / max;
  return { total: Math.round(raw * k), depth: a * k, pct: (c || 0) * k, gain: b * k, fc: (f || 0) * k, hasForecast: hasF };
}

export function verdict(t) {
  if (t >= 70) return { key: 'go', label: 'Go' };
  if (t >= 55) return { key: 'trail', label: 'Trail riding' };
  return { key: 'wait', label: 'Wait' };
}
