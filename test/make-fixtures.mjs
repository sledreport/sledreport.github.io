// Writes fake SNOTEL CSVs and NWS JSON so the updater can be tested offline.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { snotelUrl } from '../scripts/update.mjs';
const dir = new URL('./fixtures/', import.meta.url);
await mkdir(dir, { recursive: true });
const key = u => u.replace(/[^a-z0-9]+/gi, '_').slice(0, 180);
const areas = JSON.parse(await readFile(new URL('../areas.json', import.meta.url), 'utf8'));
const coords = { // approximate, test only
  'rabbit-ears':[40.37,-106.68],'cameron-pass':[40.533,-105.887],'grand-lake':[40.3,-106.05],'vail-pass':[39.55,-106.2],'grand-mesa':[39.05,-108.05],
  'crested-butte':[39.0,-107.05],'monarch-pass':[38.4888,-106.3397],'red-mountain':[37.8917,-107.7139],'wolf-creek':[37.479,-106.8023],'snowy-range':[41.36,-106.2],
  'sierra-madre':[41.1117,-107.1706],'togwotee':[43.75,-110.06],'greys-river':[42.9,-110.75],'lander':[42.6953,-108.8957],'bighorns':[44.8,-107.6],
  'black-hills':[44.2,-103.8],'cooke-city':[45.0,-109.9],'west-yellowstone':[44.6,-111.1],'big-sky':[45.27,-111.43],'seeley-lake':[47.2726,-113.7563],
  'island-park':[44.4,-111.4],'lolo-pass':[46.6345,-114.5807],'lookout-pass':[47.4579,-115.7058],'stanley':[44.3034,-115.2345],'mccall':[45.0432,-116.1325],
  'franklin-basin':[42.05,-111.6],'logan-canyon':[41.8983,-111.6296],'monte-cristo':[41.4655,-111.4969],'uintas':[40.678,-110.9487],'strawberry':[40.1648,-111.2067]};
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const today = new Date('2026-12-17T12:00:00Z');
for (const a of areas) {
  const [lat, lon] = coords[a.id];
  const baseDepth = Math.round(8 + rnd() * 40);
  for (const [t] of a.stations) {
    let d = baseDepth - 10 + Math.round(rnd() * 6);
    const rows = [];
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(today - i * 864e5).toISOString().slice(0, 10);
      if (rnd() < 0.25) d += Math.round(rnd() * 8); else d -= rnd() < 0.3 ? 1 : 0;
      const swe = (d * 0.27).toFixed(1), med = (d * 0.27 * (0.7 + rnd() * 0.15)).toFixed(1);
      const pct = Math.round(55 + rnd() * 50);
      rows.push(`${dt},"Test ${t.split(':')[0]}",${8000 + Math.round(rnd() * 2000)},${lat},${lon},${i === 4 ? '' : d},${swe},${med},${pct}`);
    }
    const csv = `#------\n# Test file\n#------\nDate,Station Name,Elevation (ft),Latitude,Longitude,Snow Depth (in) Start of Day Values,Snow Water Equivalent (in) Start of Day Values,Median Snow Water Equivalent (1991-2020) (in) Start of Day Values,Snow Water Equivalent % of Median (1991-2020) Start of Day Values\n${rows.join('\n')}\n`;
    await writeFile(new URL(key(snotelUrl(t)), dir), csv);
  }
  const pt = `https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`;
  const grid = `https://api.weather.gov/gridpoints/TST/${a.id}`;
  await writeFile(new URL(key(pt), dir), JSON.stringify({ properties: { forecastGridData: grid } }));
  const vals = [];
  const start = new Date(Date.now() - 3 * 36e5); start.setUTCMinutes(0, 0, 0);
  for (let h = 0; h < 7 * 24; h += 6) vals.push({ validTime: new Date(start.getTime() + h * 36e5).toISOString().replace('.000Z', '+00:00') + '/PT6H', value: rnd() < 0.35 ? Math.round(rnd() * 60) : 0 });
  if (a.id !== 'lookout-pass') await writeFile(new URL(key(grid), dir), JSON.stringify({ properties: { snowfallAmount: { uom: 'wmoUnit:mm', values: vals } } }));
}
console.log('fixtures written');
