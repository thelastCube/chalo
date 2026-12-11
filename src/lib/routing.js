// Real road and walking routes from the public OSRM servers run by FOSSGIS
// (routing.openstreetmap.de, OpenStreetMap data). Only the two places of a leg
// are sent, never your home pin. Results are cached in the browser.
import { simplify } from './geo.js';

const BASE = {
  car: 'https://routing.openstreetmap.de/routed-car/route/v1/driving/',
  foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/',
};

export async function fetchRoute(mode, a, b, signal) {
  const url = `${BASE[mode]}${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`routing ${r.status}`);
  const j = await r.json();
  const rt = j.code === 'Ok' && j.routes?.[0];
  if (!rt) return { none: true };
  return {
    secs: Math.round(rt.duration),
    km: +(rt.distance / 1000).toFixed(2),
    path: simplify(rt.geometry.coordinates, 0.008).map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]),
  };
}

/** A tiny polite queue: two at a time, one pair of places fetched once. */
export function makeQueue(onResult, { concurrency = 2, gapMs = 250 } = {}) {
  const pending = [];
  const busy = new Set();
  let running = 0;
  const pump = () => {
    while (running < concurrency && pending.length) {
      const job = pending.shift();
      running++;
      fetchRoute(job.mode, job.a, job.b)
        .then((res) => onResult(job.key, res))
        .catch(() => onResult(job.key, { failed: true }))
        .finally(() => {
          busy.delete(job.key);
          setTimeout(() => {
            running--;
            pump();
          }, gapMs);
        });
    }
  };
  return (key, mode, a, b) => {
    if (busy.has(key)) return;
    busy.add(key);
    pending.push({ key, mode, a, b });
    pump();
  };
}
