// The map tab's drawing: one model of nodes and legs, two ways to lay it out
// as a diagram ("branches", git-like, and "schematic", octilinear), and the
// real places for the map. Plain data in, plain numbers out, so it's testable.
import { hasLoc } from './geo.js';

export const HOME_KEY = 'home';

/**
 * Nodes: home, each located stop of each shown day (and its Plan B), and,
 * if asked, wishlist things with a place. Legs join consecutive located stops.
 */
export function buildModel({ dates, plans, home, wishlist = [] }) {
  const nodes = [];
  const legs = [];
  const unpinned = [];
  const hasHome = hasLoc(home);
  if (hasHome) nodes.push({ key: HOME_KEY, kind: 'home', geo: home });
  dates.forEach((date, di) => {
    const p = plans[date];
    if (!p) return;
    const run = (rows, lane, startKey, endKey, endRow) => {
      let prev = startKey;
      let leg = null;
      const keys = [];
      for (const r of rows) {
        if (r.type === 'leg') leg = r;
        if (r.type !== 'stop') continue;
        if (!hasLoc(r.thing)) {
          if (lane === 'm') unpinned.push(r.thing);
          continue;
        }
        const key = `${date}|${lane}|${r.stop.id}`;
        nodes.push({ key, kind: 'stop', date, di, lane, row: r, thing: r.thing, geo: r.thing });
        keys.push(key);
        if (prev) legs.push({ a: prev, b: key, date, lane, mode: leg?.mode || 'unknown', mins: leg?.mins ?? null, row: leg });
        prev = key;
        leg = null;
      }
      if (endKey && prev) {
        const r = endRow || leg;
        legs.push({ a: prev, b: endKey, date, lane, mode: r?.mode || 'unknown', mins: r?.mins ?? null, row: r, back: Boolean(endRow?.toHome) });
      }
      return keys;
    };
    // the way home is on the map only: in the diagram it would cross back over the whole line
    const main = run(p.rows, 'm', hasHome ? HOME_KEY : null, hasHome && p.back ? HOME_KEY : null, p.back);
    const b = p.branch;
    if (b) {
      const forkKey = b.forkStop ? `${date}|m|${b.forkStop.stop.id}` : HOME_KEY;
      const rejoinKey = b.mainRejoin && hasLoc(b.mainRejoin.thing) ? `${date}|m|${b.mainRejoin.stop.id}` : null;
      const hasFork = b.forkStop ? main.includes(forkKey) : hasHome;
      run(b.rows, 'b', hasFork ? forkKey : null, rejoinKey);
    }
  });
  for (const t of wishlist) if (hasLoc(t)) nodes.push({ key: `wish|${t.id}`, kind: 'wish', thing: t, geo: t });
  return { nodes, legs, unpinned, dates };
}

const STEP_X = 170;
const STEP_Y = 120;

/** Diagram one: home on the left, each day a horizontal branch, Plan B a lane beside it. */
export function layoutBranches(model) {
  const pos = new Map();
  const side = new Map();
  const n = model.dates.length;
  const laneY = (di) => (n === 1 ? 0 : (di - (n - 1) / 2) * STEP_Y * 1.5);
  pos.set(HOME_KEY, [0, 0]);
  side.set(HOME_KEY, 'below');
  const byDate = new Map();
  for (const nd of model.nodes) if (nd.kind === 'stop') (byDate.get(nd.date) || byDate.set(nd.date, []).get(nd.date)).push(nd);
  let maxY = 0;
  let maxX = 0;
  for (const [, list] of byDate) {
    const main = list.filter((x) => x.lane === 'm');
    const alt = list.filter((x) => x.lane === 'b');
    const di = list[0].di;
    const y = laneY(di);
    const dir = n === 1 ? 1 : di < (n - 1) / 2 ? -1 : 1;
    const by = y + dir * STEP_Y * 0.62;
    const lbl = dir < 0 && n > 1 ? 'above' : 'below';
    // columns: Plan B pushes the rejoin and what follows to the right, so it has room
    const forkKey = model.legs.find((l) => l.date === list[0].date && l.lane === 'b' && (l.a.includes('|m|') || l.a === HOME_KEY))?.a;
    const rejoinKey = model.legs.find((l) => l.date === list[0].date && l.lane === 'b' && l.b.includes('|m|'))?.b;
    // a Plan B that only skips stops runs straight along the line, and the
    // stops it skips drop down onto the siding instead
    const skip = !alt.length && forkKey && rejoinKey;
    let col = 0;
    // a Plan B from home parts before the first column
    let fcol = forkKey === HOME_KEY ? -1 : null;
    let between = forkKey === HOME_KEY;
    for (const nd of main) {
      if (nd.key === rejoinKey) between = false;
      if (nd.key === rejoinKey && fcol != null) col = Math.max(col, fcol + alt.length + 1);
      const down = skip && between;
      pos.set(nd.key, [STEP_X * (col + 1), down ? by : y]);
      side.set(nd.key, down ? (dir < 0 && n > 1 ? 'above' : 'below') : lbl);
      if (nd.key === forkKey) {
        fcol = col;
        between = true;
      }
      col++;
    }
    if (alt.length) {
      const f = fcol ?? -1;
      alt.forEach((nd, k) => {
        pos.set(nd.key, [STEP_X * (f + 2 + k), by]);
        side.set(nd.key, dir < 0 && n > 1 ? 'above' : 'below');
      });
    }
    for (const nd of list) {
      const [x, yy] = pos.get(nd.key);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, yy);
    }
  }
  const wish = model.nodes.filter((x) => x.kind === 'wish');
  const per = Math.max(3, Math.round(maxX / STEP_X));
  wish.forEach((nd, i) => {
    pos.set(nd.key, [STEP_X * (i % per), maxY + STEP_Y * (1.4 + Math.floor(i / per) * 0.75)]);
    side.set(nd.key, 'right');
  });
  const sidingY = wish.length ? maxY + STEP_Y * 1.0 : null;
  return { pos, side, curve: 'git', siding: wish.length ? { label: 'Wishlist', at: [-40, sidingY], horizontal: true } : null };
}

export const CELL = 76;

/**
 * Diagram two: a schematic, like the metro map on the wall. Places keep their
 * rough geography (the outskirts pulled in, as metro maps do), snapped to a
 * grid so lines run at 0, 45 and 90 degrees. The same place on two days is
 * one interchange. Wishlist things sit at their own places.
 */
export function layoutSchematic(model, net) {
  const geoNodes = model.nodes.filter((n) => hasLoc(n.geo));
  const home = model.nodes.find((n) => n.kind === 'home');
  const o = home?.geo || geoNodes[0]?.geo || { lat: 28.61, lng: 77.21 };
  const cos = Math.cos((o.lat * Math.PI) / 180);
  const warp = (lat, lng) => {
    const x = (lng - o.lng) * cos * 111.32;
    const y = (o.lat - lat) * 110.57;
    const r = Math.hypot(x, y);
    const k = r > 0 ? r ** 0.62 / r : 0;
    return [x * k, y * k];
  };
  // a grid fine enough for about fourteen cells across what's shown
  const W = geoNodes.map((n) => warp(n.geo.lat, n.geo.lng));
  const span = W.length ? Math.max(1e-3, ...W.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])))) : 1;
  const G = Math.max(0.12, (span * 2) / 14);
  const taken = new Map(); // cell -> place id
  const cellOf = new Map(); // place id -> cell
  const idOf = (n) => (n.kind === 'home' ? HOME_KEY : n.thing.id);
  const order = [...geoNodes].sort((a, b) => (a.kind === 'home' ? -1 : b.kind === 'home' ? 1 : (a.kind === 'wish') - (b.kind === 'wish')));
  for (const n of order) {
    const id = idOf(n);
    if (cellOf.has(id)) continue;
    const [wx, wy] = warp(n.geo.lat, n.geo.lng);
    const fx = wx / G;
    const fy = wy / G;
    let best = null;
    // the nearest free cell to where it really is
    for (let r = 0; r < 6 && !best; r++)
      for (let i = Math.round(fx) - r; i <= Math.round(fx) + r; i++)
        for (let j = Math.round(fy) - r; j <= Math.round(fy) + r; j++) {
          if (taken.has(`${i},${j}`)) continue;
          const d = Math.hypot(i - fx, j - fy);
          if (!best || d < best.d) best = { i, j, d };
        }
    best ||= { i: Math.round(fx), j: Math.round(fy) };
    taken.set(`${best.i},${best.j}`, id);
    cellOf.set(id, [best.i, best.j]);
  }
  const pos = new Map();
  const side = new Map();
  for (const n of geoNodes) {
    const c = cellOf.get(idOf(n));
    pos.set(n.key, [c[0] * CELL, c[1] * CELL]);
    side.set(n.key, 'right');
  }
  // the real metro, faintly, bent the same way
  const underlay = (net?.lines || []).map((l) => ({
    color: l.colour,
    pts: l.path.map(([lng, lat]) => {
      const [x, y] = warp(lat, lng);
      return [(x / G) * CELL, (y / G) * CELL];
    }),
  }));
  return { pos, side, curve: 'octi', siding: null, underlay };
}

/** The bend in an octilinear leg: diagonal first, then straight. */
export function elbow(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const n = Math.min(Math.abs(dx), Math.abs(dy));
  if (!n || Math.abs(dx) === Math.abs(dy)) return null;
  return [a[0] + Math.sign(dx) * n, a[1] + Math.sign(dy) * n];
}

/** Round a polyline's corners (quadratic curves of radius r). */
export function roundPts(pts, r, steps = 6) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [p0, p1, p2] = [pts[i - 1], pts[i], pts[i + 1]];
    const d1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const d2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (d1 < 1e-6 || d2 < 1e-6) continue;
    const rr = Math.min(r, d1 / 2, d2 / 2);
    const a = [p1[0] + ((p0[0] - p1[0]) * rr) / d1, p1[1] + ((p0[1] - p1[1]) * rr) / d1];
    const b = [p1[0] + ((p2[0] - p1[0]) * rr) / d2, p1[1] + ((p2[1] - p1[1]) * rr) / d2];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * p1[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p1[1] + t * t * b[1]]);
    }
  }
  out.push(pts.at(-1));
  return out;
}

export const N_PTS = 32;

/**
 * A leg in diagram space as N points. Octilinear legs take whichever of their
 * two bends keeps clear of other stations, with rounded corners; git-style
 * legs leave level, curve, and arrive level.
 */
export function legPoints(a, b, curve, N = N_PTS, avoid = []) {
  const out = [];
  if (curve === 'git' && a[1] !== b[1]) {
    const mx = (a[0] + b[0]) / 2;
    const c1 = [mx, a[1]];
    const c2 = [mx, b[1]];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const u = 1 - t;
      out.push([u ** 3 * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * b[0], u ** 3 * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * b[1]]);
    }
    return out;
  }
  if (curve !== 'octi') return resample([a, b], N);
  const e1 = elbow(a, b);
  if (!e1) return resample([a, b], N);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const n = Math.min(Math.abs(dx), Math.abs(dy));
  const e2 = [b[0] - Math.sign(dx) * n, b[1] - Math.sign(dy) * n]; // straight first, then the diagonal
  const near = (pts) => {
    let s = 0;
    for (const q of resample(pts, 24)) {
      if (Math.hypot(q[0] - a[0], q[1] - a[1]) < CELL * 0.5 || Math.hypot(q[0] - b[0], q[1] - b[1]) < CELL * 0.5) continue;
      for (const v of avoid) if (Math.hypot(q[0] - v[0], q[1] - v[1]) < CELL * 0.55) s++;
    }
    return s;
  };
  const c1 = [a, e1, b];
  const c2 = [a, e2, b];
  const pick = near(c2) < near(c1) ? c2 : c1;
  return resample(roundPts(pick, CELL * 0.45), N);
}

/** N evenly spaced points along a polyline. */
export function resample(pts, N) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    total += d;
  }
  if (!total) return Array.from({ length: N }, () => [...pts[0]]);
  const out = [];
  for (let k = 0; k < N; k++) {
    let want = (k / (N - 1)) * total;
    let i = 0;
    while (i < seg.length - 1 && want > seg[i]) want -= seg[i++];
    const t = seg[i] ? Math.min(1, want / seg[i]) : 0;
    out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]);
  }
  return out;
}

/** Fit a set of points into a W x H box with padding; returns p -> [x, y]. */
export function fitter(points, W, H, pad = { l: 60, r: 60, t: 50, b: 50 }, maxScale = 1.6) {
  if (!points.length) return (p) => [W / 2 + p[0], H / 2 + p[1]];
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const k = Math.min((W - pad.l - pad.r) / Math.max(x1 - x0, 1e-6), (H - pad.t - pad.b) / Math.max(y1 - y0, 1e-6), maxScale);
  const ox = pad.l + (W - pad.l - pad.r - (x1 - x0) * k) / 2;
  const oy = pad.t + (H - pad.t - pad.b - (y1 - y0) * k) / 2;
  return (p) => [ox + (p[0] - x0) * k, oy + (p[1] - y0) * k];
}
