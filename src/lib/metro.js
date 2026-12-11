// Metro routing over the Delhi NCR network in data/metro.json (OpenStreetMap).
// Runs entirely in the browser: nothing about your places is sent anywhere.

const R = Math.PI / 180;
const km = (a, b) => {
  const h = Math.sin(((b[1] - a[1]) * R) / 2) ** 2 + Math.cos(a[1] * R) * Math.cos(b[1] * R) * Math.sin(((b[0] - a[0]) * R) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

export const METRO = {
  walkKmh: 4.5,
  detour: 1.3, // streets aren't straight
  maxWalkKm: 1.6, // to or from a station
  entry: 5, // gate, security, platform
  wait: 4, // half a typical headway
  exit: 2,
  change: 6, // walk between platforms + wait
  rideKmh: 34, // average incl. stops
  airportKmh: 60,
};

const walkMins = (km_) => (km_ * METRO.detour * 60) / METRO.walkKmh;

/** Project a point onto a polyline: segment index, the point, and distance along. */
function project(path, cum, p) {
  let best = { d: Infinity };
  const kx = Math.cos(p[1] * R);
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = [path[i][0] * kx, path[i][1]];
    const [bx, by] = [path[i + 1][0] * kx, path[i + 1][1]];
    const dx = bx - ax;
    const dy = by - ay;
    const L = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((p[0] * kx - ax) * dx + (p[1] - ay) * dy) / L));
    const q = [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t];
    const d = km(q, p);
    if (d < best.d) best = { d, i, q, along: cum[i] + km(path[i], q) };
  }
  return best;
}

let NET = null;

/** Build the routing graph. Nodes are (line, stop) pairs. */
export function loadMetro(data) {
  const stations = data.stations.map(([name, hi, lat, lng], i) => ({ i, name, hi, lat, lng, p: [lng, lat] }));
  const lines = data.lines.map((l, li) => {
    const cum = [0];
    for (let i = 1; i < l.path.length; i++) cum.push(cum[i - 1] + km(l.path[i - 1], l.path[i]));
    const proj = l.stops.map((s) => project(l.path, cum, stations[s].p));
    return { ...l, li, cum, proj, kmh: /airport/i.test(l.name) ? METRO.airportKmh : METRO.rideKmh };
  });
  const nodes = [];
  const byStation = new Map();
  for (const l of lines)
    l.stops.forEach((s, k) => {
      const n = { id: nodes.length, li: l.li, k, s, edges: [] };
      nodes.push(n);
      if (!byStation.has(s)) byStation.set(s, []);
      byStation.get(s).push(n);
    });
  const nodeAt = new Map(nodes.map((n) => [`${n.li}:${n.k}`, n]));
  for (const l of lines)
    for (let k = 0; k < l.stops.length - 1; k++) {
      const a = nodeAt.get(`${l.li}:${k}`);
      const b = nodeAt.get(`${l.li}:${k + 1}`);
      const d = Math.abs(l.proj[k + 1].along - l.proj[k].along) || km(stations[a.s].p, stations[b.s].p);
      const mins = Math.max(1.5, (d / l.kmh) * 60 + 0.5);
      a.edges.push({ to: b.id, mins, ride: true });
      b.edges.push({ to: a.id, mins, ride: true });
    }
  // changes: same station on another line, or a station a short walk away
  for (const a of nodes)
    for (const b of nodes) {
      if (a.li === b.li) continue;
      const d = a.s === b.s ? 0 : km(stations[a.s].p, stations[b.s].p);
      if (d < 0.4) a.edges.push({ to: b.id, mins: METRO.change + walkMins(d), change: true });
    }
  NET = { stations, lines, nodes, byStation };
  return NET;
}

export const metroLoaded = () => Boolean(NET);
export const metroNet = () => NET;

/** Stations within walking distance, nearest first. */
export function nearStations(p, maxKm = METRO.maxWalkKm, max = 4) {
  if (!NET) return [];
  return NET.stations
    .map((s) => ({ s, d: km(s.p, [p.lng, p.lat]) }))
    .filter((x) => x.d <= maxKm)
    .sort((a, b) => a.d - b.d)
    .slice(0, max);
}

/** Track geometry between two stops of a line, in travel order. */
function slice(l, k1, k2) {
  const a = l.proj[k1];
  const b = l.proj[k2];
  if (a.along <= b.along) return [a.q, ...l.path.slice(a.i + 1, b.i + 1), b.q];
  return [a.q, ...l.path.slice(b.i + 1, a.i + 1).reverse(), b.q];
}

/**
 * The quickest metro journey from a to b ({lat, lng}), or null if either end
 * is too far from a station or the metro doesn't help.
 * Returns { mins, km, walkIn, rides: [{ line, colour, from, to, stops, mins, path }], changes, walkOut }.
 */
export function metroRoute(a, b) {
  if (!NET) return null;
  const from = nearStations(a);
  const to = new Map(nearStations(b).map((x) => [x.s.i, x.d]));
  if (!from.length || !to.size) return null;

  const N = NET.nodes.length;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const start = new Float64Array(N).fill(Infinity);
  const done = new Uint8Array(N);
  for (const { s, d } of from)
    for (const n of NET.byStation.get(s.i) || []) {
      const c = walkMins(d) + METRO.entry + METRO.wait;
      if (c < dist[n.id]) dist[n.id] = start[n.id] = c;
    }
  // small graph (~350 nodes): a plain O(n^2) Dijkstra is plenty
  for (;;) {
    let u = -1;
    for (let i = 0; i < N; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0) break;
    done[u] = 1;
    for (const e of NET.nodes[u].edges) {
      const c = dist[u] + e.mins;
      if (c < dist[e.to]) {
        dist[e.to] = c;
        prev[e.to] = u;
      }
    }
  }
  let best = null;
  for (const n of NET.nodes) {
    if (!to.has(n.s) || dist[n.id] === Infinity) continue;
    const total = dist[n.id] + METRO.exit + walkMins(to.get(n.s));
    if (!best || total < best.total) best = { n, total };
  }
  if (!best) return null;

  const chain = [];
  for (let u = best.n.id; u >= 0; u = prev[u]) chain.unshift(NET.nodes[u]);
  const rides = [];
  let run = [chain[0]];
  const flush = () => {
    if (run.length < 2) return;
    const l = NET.lines[run[0].li];
    const f = run[0];
    const t = run.at(-1);
    rides.push({
      line: l.name,
      colour: l.colour,
      from: NET.stations[f.s],
      to: NET.stations[t.s],
      stops: Math.abs(t.k - f.k),
      mins: run.slice(1).reduce((m, n, i) => m + (n.li === run[i].li ? NET.nodes[run[i].id].edges.find((e) => e.to === n.id).mins : 0), 0),
      path: slice(l, f.k, t.k),
    });
  };
  for (let i = 1; i < chain.length; i++) {
    if (chain[i].li === chain[i - 1].li) run.push(chain[i]);
    else {
      flush();
      run = [chain[i]];
    }
  }
  flush();
  if (!rides.length) return null; // boarding and alighting at the same station: just walk

  const first = rides[0].from;
  const last = rides.at(-1).to;
  const dIn = km([a.lng, a.lat], first.p);
  const dOut = km(last.p, [b.lng, b.lat]);
  return {
    mins: Math.round(best.total),
    km: rides.reduce((s, r) => s + r.path.reduce((t, p, i) => (i ? t + km(r.path[i - 1], p) : 0), 0), 0),
    walkIn: { mins: Math.round(walkMins(dIn)), km: dIn, from: [a.lng, a.lat], to: first.p },
    walkOut: { mins: Math.round(walkMins(dOut)), km: dOut, from: last.p, to: [b.lng, b.lat] },
    rides,
    changes: rides.length - 1,
  };
}
