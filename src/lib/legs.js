// How you get from one stop to the next: walk, road (auto/cab) or metro.
// Walk and road use real routes once fetched (see routing.js), rough estimates
// until then; metro is routed locally over the real network (metro.js).
import { km, hasLoc } from './geo.js';
import { metroRoute } from './metro.js';

export const ROAD = { traffic: 1.6, hail: 8 }; // OSRM is free-flow; Delhi isn't
export const WALK_OK = 20; // walk anything up to this many minutes
export const METRO_BIAS = 1.2; // take the metro unless the road is clearly quicker

const r5 = (x) => x.toFixed(5);
export const routeKey = (mode, a, b) => `${mode}|${r5(a.lat)},${r5(a.lng)}|${r5(b.lat)},${r5(b.lng)}`;
const to5 = (m) => Math.max(5, Math.ceil(m / 5) * 5);

const metroMemo = new Map();
function metroFor(a, b, version) {
  const k = `${version}|${routeKey('metro', a, b)}`;
  if (!metroMemo.has(k)) metroMemo.set(k, metroRoute(a, b));
  return metroMemo.get(k);
}

/** Every way of making a leg, with minutes. `cache` holds fetched routes. */
export function legOptions(a, b, cache = {}, metroVersion = 0) {
  const d = km(a, b);
  if (d < 0.08) return { same: { mode: 'same', mins: 0, km: 0 } };
  const w = cache[routeKey('foot', a, b)];
  const c = cache[routeKey('car', a, b)];
  const walk = w?.secs != null ? { mode: 'walk', mins: Math.max(1, Math.round(w.secs / 60)), km: w.km, path: w.path, exact: true } : { mode: 'walk', mins: Math.max(1, Math.round(((d * 1.35) / 4.5) * 60)), km: d * 1.35 };
  const road = c?.secs != null ? { mode: 'road', mins: to5((c.secs / 60) * ROAD.traffic + ROAD.hail), km: c.km, path: c.path, exact: true } : { mode: 'road', mins: to5(((d * 1.35) / 18) * 60 + 10), km: d * 1.35 };
  const m = metroFor(a, b, metroVersion);
  const metro = m ? { mode: 'metro', mins: m.mins, km: m.km, metro: m, exact: true } : null;
  return { walk, road, metro };
}

/** Your choice if you made one, else: walk if short, metro unless the road is clearly quicker. */
export function pickLeg(opts, via = 'auto') {
  if (opts.same) return opts.same;
  if (via && via !== 'auto' && opts[via]) return { ...opts[via], chosen: true };
  if (opts.walk.mins <= WALK_OK) return opts.walk;
  if (opts.metro && opts.metro.mins <= opts.road.mins * METRO_BIAS) return opts.metro;
  return opts.road;
}

/** For planDay: the leg between two places, by your preference. */
export const legResolver = (cache, metroVersion) => (a, b, via) => (hasLoc(a) && hasLoc(b) ? pickLeg(legOptions(a, b, cache, metroVersion), via) : null);

/** "Violet → Yellow · Khan Market → Chandni Chowk · 1 change" */
export function metroText(m) {
  if (!m) return '';
  const lines = m.rides.map((r) => r.line.replace(/ Line$/, '')).join(' → ');
  const ch = m.changes ? ` · ${m.changes} change${m.changes > 1 ? 's' : ''}` : '';
  return `${lines} · ${m.rides[0].from.name} → ${m.rides.at(-1).to.name}${ch}`;
}
