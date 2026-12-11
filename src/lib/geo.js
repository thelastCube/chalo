export const DELHI = { lat: 28.6139, lng: 77.209 };
export const NCR_BOUNDS = [[76.75, 28.3], [77.65, 28.95]];

export const hasLoc = (p) => Boolean(p) && Number.isFinite(p.lat) && Number.isFinite(p.lng);

export function km(a, b) {
  const R = 6371;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const ROAD = 1.35; // roads wander; straight-line km x this
const WALK_KMH = 4.5;
const RIDE_KMH = 18; // Delhi, door to door
const HAIL = 10; // finding an auto / parking

/** Douglas-Peucker on [lng, lat] points; tolerance in km. */
export function simplify(pts, tolKm = 0.01) {
  if (pts.length < 3) return pts;
  const R = Math.PI / 180;
  const kx = Math.cos(pts[0][1] * R) * 111.32;
  const ky = 110.57;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const ax = pts[i][0] * kx;
    const ay = pts[i][1] * ky;
    const dx = pts[j][0] * kx - ax;
    const dy = pts[j][1] * ky - ay;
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

/** A rough estimate, not routing: walk short hops, ride the rest. */
export function travel(a, b) {
  if (!hasLoc(a) || !hasLoc(b)) return null;
  const road = km(a, b) * ROAD;
  if (road < 0.08) return { mins: 0, km: 0, mode: 'same' };
  if (road <= 1.6) return { mins: Math.max(3, Math.round((road / WALK_KMH) * 60)), km: road, mode: 'walk' };
  return { mins: Math.ceil(((road / RIDE_KMH) * 60 + HAIL) / 5) * 5, km: road, mode: 'road' };
}

/** Coordinates from a pasted Google Maps link or a plain "28.6, 77.2". */
export function parseCoords(text) {
  if (!text) return null;
  const pats = [/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, /[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i, /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/];
  for (const p of pats) {
    const m = text.match(p);
    if (m) {
      const lat = +m[1];
      const lng = +m[2];
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}

const enc = encodeURIComponent;
const where = (t) => (hasLoc(t) ? `${t.lat},${t.lng}` : `${t.place || t.title}, Delhi`);

export const gmapsPlace = (t) => `https://www.google.com/maps/search/?api=1&query=${enc(where(t))}`;

/** Directions through a day's stops (Google allows ~9 waypoints). */
export function gmapsRoute(points, origin) {
  const pts = points.filter((p) => hasLoc(p) || p.place);
  if (!pts.length) return null;
  const dest = pts.at(-1);
  const via = pts.slice(0, -1).slice(-9);
  let url = `https://www.google.com/maps/dir/?api=1&destination=${enc(where(dest))}`;
  if (origin && hasLoc(origin)) url += `&origin=${enc(where(origin))}`;
  if (via.length) url += `&waypoints=${enc(via.map(where).join('|'))}`;
  return url;
}

/** Place search (Photon / OpenStreetMap), biased to Delhi NCR. Only the text you type is sent. */
export async function searchPlaces(q, signal) {
  const [[w, s], [e, n]] = NCR_BOUNDS;
  const url = `https://photon.komoot.io/api/?q=${enc(q)}&lat=${DELHI.lat}&lon=${DELHI.lng}&limit=6&lang=en&bbox=${w},${s},${e},${n}`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`search failed (${r.status})`);
  const j = await r.json();
  return j.features.map((f) => {
    const p = f.properties;
    const area = [p.street, p.district || p.locality, p.city].filter(Boolean).filter((x) => x !== p.name);
    return { name: p.name || p.street || q, area: [...new Set(area)].join(', '), lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
  });
}
