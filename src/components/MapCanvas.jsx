// The real map, loaded only when the Map tab opens, so the lines stay quick
// on a phone. It draws the roads and the metro network; the legs, stops and
// labels are drawn over it by MapView, which bends the diagram's lines onto
// the legs' real paths (routeGeoJSON is kept for drawing them on the map itself).
import { Map as MLMap, NavigationControl, LngLatBounds, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { metroNet } from '../lib/metro.js';
import { loadBaseStyle, themedStyle, PALETTES } from '../lib/mapstyle.js';
import { DELHI, NCR_BOUNDS, hasLoc } from '../lib/geo.js';

// MapLibre looks for its worker beside its own module, which Vite moves.
setWorkerUrl(workerUrl);

const SRC = 'lines';
const NET_SRC = 'metro-net';
const pt = (p) => [p.lng, p.lat];
const EMPTY = { type: 'FeatureCollection', features: [] };

/**
 * Each leg on its real path: roads for road legs, footpaths for walks, the
 * actual track for metro rides (the day's colour, a dashed line down the middle).
 * Until a route arrives it's a light dashed straight line. Plan B is dashed.
 */
export function routeGeoJSON(days) {
  const features = [];
  const add = (kind, coordinates, props = {}) => features.push({ type: 'Feature', properties: { kind, ...props }, geometry: { type: 'LineString', coordinates } });
  const dot = (p, props) => features.push({ type: 'Feature', properties: { kind: 'board', ...props }, geometry: { type: 'Point', coordinates: p } });
  for (const { color, rows, alt } of days) {
    for (const r of rows) {
      if (r.type !== 'leg' || !r.leg || !r.from || !hasLoc(r.to)) continue;
      const L = r.leg;
      const a = pt(r.from);
      const b = pt(r.to);
      const base = { color, alt: alt ? 1 : 0 };
      if (L.mode === 'metro') {
        const m = L.metro;
        add('walk-est', [a, m.walkIn.to], base);
        for (const ride of m.rides) {
          add('ride', ride.path, { ...base, line: ride.colour });
          dot(ride.path[0], base);
          dot(ride.path.at(-1), base);
        }
        add('walk-est', [m.walkOut.from, b], base);
      } else if (r.fromHome) add('home', [a, b], base); // never routed: your home stays private
      else if (L.path) add(L.mode, L.path, base);
      else if (L.mode !== 'same') add(L.mode === 'walk' ? 'walk-est' : 'road-est', [a, b], base);
    }
  }
  return { type: 'FeatureCollection', features };
}

function networkGeoJSON() {
  const net = metroNet();
  if (!net) return EMPTY;
  return { type: 'FeatureCollection', features: net.lines.map((l) => ({ type: 'Feature', properties: { line: l.colour }, geometry: { type: 'LineString', coordinates: l.path } })) };
}

function addLayers(map, theme, data) {
  if (map.getSource(SRC)) return;
  const c = PALETTES[theme] || PALETTES.day;
  const dark = theme !== 'day';
  const kind = (...k) => ['in', ['get', 'kind'], ['literal', k]];
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  const w = (lo, hi) => ['interpolate', ['linear'], ['zoom'], 10, lo, 15, hi];
  const op = (o) => ['case', ['==', ['get', 'alt'], 1], o * 0.55, o];
  map.addSource(NET_SRC, { type: 'geojson', data: networkGeoJSON() });
  map.addSource(SRC, { type: 'geojson', data: data || EMPTY });
  // the whole metro network, faintly, under everything
  // the network is faint and colourless: which metro lines you ride is told in the stop's details
  map.addLayer({ id: 'net', type: 'line', source: NET_SRC, layout: round, paint: { 'line-color': c.label, 'line-width': w(1.5, 3.5), 'line-opacity': dark ? 0.3 : 0.24 } });
  map.addLayer({ id: 'home-leg', type: 'line', source: SRC, filter: kind('home'), layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [1, 2], 'line-opacity': op(0.7) } });
  map.addLayer({ id: 'est', type: 'line', source: SRC, filter: kind('walk-est', 'road-est'), layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': w(2, 3.5), 'line-dasharray': [1, 1.6], 'line-opacity': op(0.8) } });
  map.addLayer({ id: 'road-case', type: 'line', source: SRC, filter: ['all', kind('road'), ['==', ['get', 'alt'], 0]], layout: round, paint: { 'line-color': c.land, 'line-width': w(8, 13) } });
  map.addLayer({ id: 'road', type: 'line', source: SRC, filter: ['all', kind('road'), ['==', ['get', 'alt'], 0]], layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': w(4, 7) } });
  map.addLayer({ id: 'road-alt', type: 'line', source: SRC, filter: ['all', kind('road'), ['==', ['get', 'alt'], 1]], layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': w(3, 5), 'line-dasharray': [2, 1.4], 'line-opacity': 0.8 } });
  map.addLayer({ id: 'walk', type: 'line', source: SRC, filter: kind('walk'), layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': w(3, 5), 'line-dasharray': [0.2, 1.6], 'line-opacity': op(1) } });
  map.addLayer({ id: 'ride-case', type: 'line', source: SRC, filter: kind('ride'), layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': w(10, 16), 'line-opacity': op(1) } });
  map.addLayer({ id: 'ride', type: 'line', source: SRC, filter: kind('ride'), layout: round, paint: { 'line-color': c.land, 'line-width': w(3, 5), 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'board', type: 'circle', source: SRC, filter: kind('board'), paint: { 'circle-radius': w(3, 6), 'circle-color': c.land, 'circle-stroke-color': c.label, 'circle-stroke-width': 2 } });
}

/** Make the map. Returns a small controller; `onMove` runs on every frame the view changes. */
export function createMap(container, { theme, onMove, onError, onReady }) {
  let map;
  let dead = false;
  let data = EMPTY;
  let cur = theme;
  loadBaseStyle()
    .then((style) => {
      if (dead) return;
      map = new MLMap({
        container,
        style: themedStyle(style, cur),
        center: [DELHI.lng, DELHI.lat],
        zoom: 11,
        maxBounds: NCR_BOUNDS,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      });
      map.touchZoomRotate.disableRotation();
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      map.on('style.load', () => {
        addLayers(map, cur, data);
        onReady?.();
      });
      map.on('move', () => onMove?.());
      map.on('resize', () => onMove?.());
      // a broken style or tiles otherwise fail silently to a blank map
      map.on('error', (e) => onError?.(e.error?.message || 'unknown error'));
    })
    .catch((e) => onError?.(e.message));
  return {
    ready: () => Boolean(map?.loaded() || map?.isStyleLoaded()),
    project: (p) => {
      const q = map.project([p.lng, p.lat]);
      return [q.x, q.y];
    },
    unproject: ([x, y]) => map.unproject([x, y]),
    center: () => map?.getCenter(),
    setRoutes(fc) {
      data = fc;
      map?.getSource(SRC)?.setData(fc);
    },
    refreshNetwork: () => map?.getSource(NET_SRC)?.setData(networkGeoJSON()),
    setTheme(t) {
      if (!map || t === cur) return;
      cur = t;
      loadBaseStyle().then((s) => map.setStyle(themedStyle(s, t), { diff: false }));
    },
    fit(points, { animate = false, padding } = {}) {
      if (!map || !points.length) return;
      const b = new LngLatBounds();
      for (const p of points) b.extend(pt(p));
      map.fitBounds(b, { padding: padding || { top: 70, bottom: 60, left: 60, right: 170 }, maxZoom: 14.5, duration: animate ? 600 : 0 });
    },
    jumpTo: (p, zoom) => map?.jumpTo({ center: pt(p), zoom: Math.max(map.getZoom(), zoom) }),
    resize: () => map?.resize(),
    remove() {
      dead = true;
      map?.remove();
    },
  };
}
