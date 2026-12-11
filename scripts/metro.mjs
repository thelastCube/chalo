// Builds data/metro.json: the Delhi NCR metro network (lines, ordered stations,
// track geometry) from OpenStreetMap, for routing and drawing rides on the map.
//
//   node scripts/metro.mjs            (fetch from Overpass)
//   node scripts/metro.mjs a.json b.json  (rebuild from saved Overpass responses)
//
// Data © OpenStreetMap contributors, ODbL.
import { readFileSync, writeFileSync } from 'node:fs';

const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const QUERY = `[out:json][timeout:170];
relation["route"~"^(subway|light_rail|monorail)$"]["network"~"Delhi Metro|Rapid Metro|Noida Metro",i](28.2,76.7,29.0,77.7);
out geom;
node(r);
out body;`;

async function fetchRaw() {
  for (const url of MIRRORS) {
    try {
      const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: QUERY }) });
      const j = await r.json();
      if (j.elements?.length) return j;
    } catch {
      /* next mirror */
    }
    console.warn(`no luck with ${url}`);
  }
  throw new Error('All Overpass mirrors failed');
}

const R = Math.PI / 180;
const km = (a, b) => {
  const h = Math.sin(((b[1] - a[1]) * R) / 2) ** 2 + Math.cos(a[1] * R) * Math.cos(b[1] * R) * Math.sin(((b[0] - a[0]) * R) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

/** Join a relation's ways into one polyline, flipping ways as needed. */
function stitch(ways) {
  const segs = ways.map((w) => w.geometry.map((p) => [p.lon, p.lat])).filter((s) => s.length > 1);
  if (!segs.length) return [];
  let line = segs[0];
  for (let i = 1; i < segs.length; i++) {
    let s = segs[i];
    const end = line.at(-1);
    if (same(s.at(-1), end) || (!same(s[0], end) && km(s.at(-1), end) < km(s[0], end))) s = [...s].reverse();
    if (i === 1 && !same(line.at(-1), s[0]) && (same(line[0], s[0]) || km(line[0], s[0]) < km(line.at(-1), s[0]))) line = [...line].reverse();
    line = line.concat(same(line.at(-1), s[0]) ? s.slice(1) : s);
  }
  return line;
}

/** Douglas-Peucker in metres (roughly). */
function simplify(pts, tolKm = 0.012) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  const kx = Math.cos(28.6 * R) * 111.32;
  const ky = 110.57;
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, ay] = [pts[i][0] * kx, pts[i][1] * ky];
    const [bx, by] = [pts[j][0] * kx, pts[j][1] * ky];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-9;
    let far = -1;
    let at = -1;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs(dy * (pts[k][0] * kx - ax) - dx * (pts[k][1] * ky - ay)) / len;
      if (d > far) [far, at] = [d, k];
    }
    if (far > tolKm) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

// "Hauz Khas (Magenta Line)" -> "Hauz Khas"
const clean = (s) => s.replace(/\s*\((?:[^)]*\b(?:line|metro)\b[^)]*)\)\s*$/i, '').replace(/\s+metro station$/i, '').trim();

const norm = (s) =>
  s
    .toLowerCase()
    .replace(/\b(metro|station|rapid|mrts)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .replace(/sikander/, 'sikandar');

const LINE_COLOURS = { 'aqua line': '#00b2b0', rmgl: '#8b8b8b' };

function build(raw) {
  const rels = raw.elements.filter((e) => e.type === 'relation');
  // `out geom` leaves member nodes without tags; the node(r) part carries them
  const tags = new Map(raw.elements.filter((e) => e.type === 'node').map((n) => [n.id, n.tags || {}]));
  const nameOf = (r, m) => {
    const t = tags.get(m.ref) || {};
    if (t.name || t['name:en']) return { name: clean(t['name:en'] || t.name), hi: t['name:hi'] };
    // unnamed stop position: borrow the nearest named platform of the same route
    const p = [m.lon, m.lat];
    const near = r.members
      .filter((x) => x.type === 'node' && /platform/.test(x.role) && tags.get(x.ref)?.name)
      .map((x) => ({ t: tags.get(x.ref), d: km(p, [x.lon, x.lat]) }))
      .sort((a, b) => a.d - b.d)[0];
    return near && near.d < 0.4 ? { name: clean(near.t['name:en'] || near.t.name), hi: near.t['name:hi'] } : { name: null };
  };
  const stations = [];
  const findStation = (name, p) => {
    const n = norm(name);
    let s = stations.find((x) => x.key === n && km(x.p, p) < 0.8);
    if (!s) {
      s = { key: n, name, hi: null, p, n: 0 };
      stations.push(s);
    }
    return s;
  };

  const seen = new Set();
  const lines = [];
  for (const r of rels) {
    const t = r.tags;
    const stops = r.members.filter((m) => m.type === 'node' && /^stop/.test(m.role));
    const named = stops.map((m) => nameOf(r, m));
    const names = named.map((n) => n.name);
    if (stops.length < 2) continue;
    // both directions are mapped; keep one of each pair
    const sig = `${t.network}|${t.ref}|${[...names].sort().join(',')}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const ways = r.members.filter((m) => m.type === 'way' && !/platform/.test(m.role) && m.geometry);
    const path = simplify(stitch(ways));
    const line = {
      name: (t.name || t.ref).replace(/\s*\(.*\)$/, '').replace(/:.*$/, '').replace(/Rapid MetroRail Gurgaon/, 'Rapid Metro'),
      colour: (t.colour && t.colour.startsWith('#') ? t.colour : LINE_COLOURS[(t.ref || '').toLowerCase()] || '#888888').toLowerCase(),
      path,
      stops: [],
    };
    stops.forEach((m, i) => {
      const p = [m.lon, m.lat];
      const s = findStation(names[i] || `Station ${i + 1}`, p);
      s.hi ||= named[i].hi || null;
      if (line.stops.at(-1) !== s) line.stops.push(s);
    });
    lines.push(line);
  }

  // index stations; average positions of merged stops
  const list = stations.map((s, i) => ({ ...s, i }));
  const out = {
    source: 'OpenStreetMap contributors (ODbL), via Overpass',
    built: new Date().toISOString().slice(0, 10),
    stations: list.map((s) => [s.name, s.hi || '', +s.p[1].toFixed(5), +s.p[0].toFixed(5)]),
    lines: lines.map((l) => ({
      name: l.name,
      colour: l.colour,
      stops: l.stops.map((s) => stations.indexOf(s)),
      path: l.path.map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]),
    })),
  };
  return out;
}

const files = process.argv.slice(2);
const raw = files.length ? { elements: files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).elements) } : await fetchRaw();
const out = build(raw);
const file = new URL('../data/metro.json', import.meta.url);
writeFileSync(file, JSON.stringify(out));
console.log(`${out.lines.length} lines, ${out.stations.length} stations, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB -> data/metro.json`);
for (const l of out.lines) console.log(`  ${l.name.padEnd(22)} ${l.colour}  ${l.stops.length} stops  ${l.path.length} pts`);
