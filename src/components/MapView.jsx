import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { weekendDates, plans, settings, setSettings, mapDay, mapSelected, picking, sheet, view, things, placement, platform, say, today, metroVersion, lineOf, lineStyle } from '../state.js';
import { gmapsPlace, hasLoc } from '../lib/geo.js';
import { fmtDay, fmtTime, fmtDur, dayName } from '../lib/dates.js';
import { whenText } from '../lib/timeline.js';
import { buildModel, layoutBranches, layoutSchematic, legPoints, resample, fitter, N_PTS } from '../lib/diagram.js';
import { metroNet } from '../lib/metro.js';
import { placeLabels, textWidth } from '../lib/labels.js';
import { KindIcon, reduced } from './bits.jsx';
import { Ico, ICON_PATHS, MODE_ICON } from './icons.jsx';

const gone = (t, day) => (t.to || t.from) && (t.to || t.from) < day;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const f1 = (n) => n.toFixed(1);
// points per leg: enough to follow a real road once the diagram turns into the map
const LEG_PTS = 96;

/** A leg's real path, [lng, lat]s, when one is known (from home and back home too). */
function routeCoords(r) {
  const L = r?.leg;
  if (!L || !hasLoc(r.from) || !hasLoc(r.to)) return null;
  const a = [r.from.lng, r.from.lat];
  const b = [r.to.lng, r.to.lat];
  const m = L.mode === 'metro' ? L.metro : null;
  if (m?.rides?.length) return [a, m.walkIn?.to, ...m.rides.flatMap((x) => x.path), m.walkOut?.from, b].filter(Boolean);
  if (L.path?.length > 1) return [a, ...L.path, b];
  return null;
}

/** An SVG path through points, dropping the ones on a straight run (dotted lines dash evenly). */
function pathD(pts) {
  const keep = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = keep.at(-1);
    const b = pts[i];
    const c = pts[i + 1];
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    if (Math.abs(cross) / len > 0.35) keep.push(b); // off the straight line by more than a third of a pixel
  }
  if (pts.length > 1) keep.push(pts.at(-1));
  return `M${keep.map((q) => `${f1(q[0])} ${f1(q[1])}`).join('L')}`;
}

function shownDates() {
  const ds = weekendDates.value;
  return ds.includes(mapDay.value) ? [mapDay.value] : ds;
}

export function MapView() {
  const pk = picking.value;
  return (
    <section class={`map-view ${pk ? 'picking' : ''}`}>
      {!pk && <MapBar />}
      <Stage />
      {!pk && <TimeStrip />}
      {pk && <PickBar />}
      {!pk && <SelectedCard />}
    </section>
  );
}

// ---------------------------------------------------------------------------
// The day in time, under the map: one row a line, Plan B on a row of its own.
// ---------------------------------------------------------------------------

function TimeStrip() {
  const ds = shownDates().filter((d) => plans.value[d]?.stops.length);
  const sel = sheet.value?.type === 'stop' ? sheet.value.stopId : null;
  if (!ds.length) return <div class="tstrip empty">Nothing on these lines yet. The map still shows your wishlist.</div>;
  const ps = ds.map((d) => plans.value[d]);
  const A = Math.floor(Math.min(...ps.map((p) => p.leave)) / 60) * 60;
  const B = Math.ceil(Math.max(...ps.map((p) => Math.max(p.end, p.branch?.plan.end ?? 0))) / 60) * 60;
  const X = (m) => ((Math.max(A, Math.min(B, m)) - A) / Math.max(B - A, 60)) * 100;
  const ticks = [];
  for (let m = A; m <= B; m += B - A > 600 ? 120 : 60) ticks.push(m);
  const open = (date, id) => (sheet.value = { type: 'stop', date, stopId: id });
  const row = (date, rows, label, b) => (
    <div class={`srow ${b ? 'alt' : ''}`} style={lineStyle(date)} key={date + label}>
      <span class="srow-l">{label}</span>
      <div class="s-t">
        {rows.map((r, i) =>
          r.type === 'stop' ? (
            <button
              key={r.stop.id}
              class={`s-stop ${sel === r.stop.id ? 'sel' : ''} ${r.warnings.length ? 'late' : ''}`}
              style={{ left: `${X(r.start)}%`, width: `${X(r.end) - X(r.start)}%` }}
              onClick={() => open(date, r.stop.id)}
              title={`${r.thing.title}, ${fmtTime(r.start)}–${fmtTime(r.end)}`}
            >
              {r.thing.title}
            </button>
          ) : (
            <span key={i} class={`s-seg ${r.type} m-${r.mode || ''}`} style={{ left: `${X(r.start)}%`, width: `${X(r.end) - X(r.start)}%` }} />
          ),
        )}
      </div>
    </div>
  );
  return (
    <div class="tstrip">
      <div class="s-axis">
        {ticks.map((m) => (
          <span key={m} style={{ left: `${X(m)}%` }}>
            {fmtTime(m)}
          </span>
        ))}
      </div>
      {ds.map((d) => {
        const p = plans.value[d];
        return [row(d, p.rows, dayName(d).slice(0, 3).toUpperCase()), p.branch && row(d, p.branch.rows, 'B', true)];
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chips and switches
// ---------------------------------------------------------------------------

function MapBar() {
  const ds = weekendDates.value;
  const cur = ds.includes(mapDay.value) ? mapDay.value : null;
  const s = settings.value;
  const wish = s.mapPlatform !== false;
  const nWish = platform.value.filter((t) => hasLoc(t) && !gone(t, today.value)).length;
  const isMap = s.mapMode === 'map';
  return (
    <div class="map-bar">
      <div class="keys chips" role="radiogroup" aria-label="Which lines">
        <button class="key" role="radio" aria-checked={!cur} onClick={() => (mapDay.value = null)}>
          <span class="lamp" />
          Whole weekend
        </button>
        {ds.map((d) => (
          <button key={d} class="key day-key" role="radio" aria-checked={cur === d} style={lineStyle(d)} onClick={() => (mapDay.value = cur === d ? null : d)}>
            <i /> {fmtDay(d).split(' ')[0]}
          </button>
        ))}
      </div>
      <button class="key wish-key" aria-pressed={wish} onClick={() => setSettings({ mapPlatform: !wish })} title="Show the wishlist on the map">
        <span class="lamp" />
        <span class="tok" /> Wishlist {nWish > 0 && <small>{nWish}</small>}
      </button>
      <span class="grow" />
      <div class="keys seg" role="radiogroup" aria-label="Drawing">
        <button class="key" role="radio" aria-checked={!isMap} onClick={() => setSettings({ mapMode: 'diagram' })}>
          <span class="lamp" />
          Diagram
        </button>
        <button class="key" role="radio" aria-checked={isMap} onClick={() => setSettings({ mapMode: 'map' })}>
          <span class="lamp" />
          Map
        </button>
      </div>
      <div class={`keys seg ${isMap ? 'off' : ''}`} role="radiogroup" aria-label="Diagram style">
        <button class="key" role="radio" aria-checked={s.diagram !== 'schematic'} onClick={() => setSettings({ diagram: 'branches', mapMode: 'diagram' })} title="Days as branches off home">
          <Ico name="branch" />
          <span>Branches</span>
        </button>
        <button class="key" role="radio" aria-checked={s.diagram === 'schematic'} onClick={() => setSettings({ diagram: 'schematic', mapMode: 'diagram' })} title="A metro-map schematic">
          <Ico name="lines" />
          <span>Schematic</span>
        </button>
      </div>
      <button class="key" aria-pressed={s.legLabels !== false} onClick={() => setSettings({ legLabels: s.legLabels === false })} title="Show how and how long on each leg">
        <span class="lamp" />
        <Ico name="clock" />
        <span>Leg times</span>
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The stage: the real map underneath, and the drawing on top. The drawing
// morphs between the diagram and the stops' real places on the map.
// ---------------------------------------------------------------------------

let mapModule = null;
let live = null; // the map on screen, for picking a point

function useSize(ref) {
  const [s, setS] = useState({ W: 900, H: 560 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setS({ W: Math.round(e.contentRect.width) || 900, H: Math.round(e.contentRect.height) || 560 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return s;
}

function Stage() {
  const wrap = useRef(null);
  const mapEl = useRef(null);
  const eng = useRef(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState(null);
  const [, setTick] = useState(0);
  const { W, H } = useSize(wrap);
  const s = settings.value;
  const pk = picking.value;
  const goal = pk || s.mapMode === 'map' ? 1 : 0;
  const [t, setT] = useState(goal);
  const tRef = useRef(goal);
  const [vt, setVt] = useState({ k: 1, x: 0, y: 0 }); // your pan and zoom on the diagram

  // load the map once
  useEffect(() => {
    let raf = 0;
    const bump = () => {
      if (!raf) raf = requestAnimationFrame(() => ((raf = 0), setTick((n) => n + 1)));
    };
    let gone = false;
    (mapModule ? Promise.resolve(mapModule) : import('./MapCanvas.jsx'))
      .then((m) => {
        mapModule = m;
        if (gone || !mapEl.current) return;
        eng.current = m.createMap(mapEl.current, {
          theme: settings.peek().theme,
          onMove: bump,
          onError: (e) => setErr(e),
          onReady: () => setReady((x) => x || true),
        });
        live = eng.current;
      })
      .catch((e) => setErr(e.message));
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      eng.current?.remove();
      if (live === eng.current) live = null;
      eng.current = null;
    };
  }, []);

  // morph between the diagram and the map
  useEffect(() => {
    const from = tRef.current;
    if (from === goal) return;
    if (reduced()) {
      tRef.current = goal;
      setT(goal);
      return;
    }
    const t0 = performance.now();
    const D = 850;
    let raf;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / D);
      tRef.current = lerp(from, goal, p);
      setT(tRef.current);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [goal]);

  const dates = shownDates();
  const ps = plans.value;
  const home = s.home;
  const wish = s.mapPlatform !== false && !pk ? platform.value.filter((x) => !gone(x, today.value)) : [];
  const model = useMemo(() => buildModel({ dates, plans: ps, home, wishlist: wish }), [dates.join(), ps, home, wish.map((x) => x.id).join()]);
  const mv = metroVersion.value;
  const lay = useMemo(() => (s.diagram === 'schematic' ? layoutSchematic(model, metroNet()) : layoutBranches(model)), [model, s.diagram, mv]);
  const keySig = model.nodes.map((n) => n.key).join();
  // legs in diagram space, bending around the other stations
  const legD = useMemo(() => {
    const all = [...lay.pos.values()];
    return model.legs.map((l) => {
      const pa = lay.pos.get(l.a);
      const pb = lay.pos.get(l.b);
      if (!pa || !pb) return null;
      const avoid = all.filter((q) => (q[0] !== pa[0] || q[1] !== pa[1]) && (q[0] !== pb[0] || q[1] !== pb[1]));
      return legPoints(pa, pb, lay.curve, N_PTS, avoid);
    });
  }, [lay, model]);

  // any change (a day chip, the wishlist, the other diagram, fit and zoom)
  // glides from what was on screen to what's next, instead of jumping
  const drawn = useRef({ nodes: new Map(), legs: new Map() });
  const tw = useRef({ from: null, t0: 0 });
  const glide = () => {
    if (!reduced()) tw.current = { from: drawn.current, t0: performance.now() };
  };
  const sig = `${s.diagram}|${keySig}`;
  const lastSig = useRef(sig);
  if (lastSig.current !== sig) {
    lastSig.current = sig;
    glide();
  }
  const gp = tw.current.from ? Math.min(1, (performance.now() - tw.current.t0) / 700) : 1;
  const gk = ease(gp);
  useEffect(() => {
    if (gp >= 1) {
      tw.current.from = null;
      return;
    }
    const id = requestAnimationFrame(() => setTick((n) => n + 1));
    return () => cancelAnimationFrame(id);
  });

  // your pan and zoom resets when what's drawn changes
  useEffect(() => setVt({ k: 1, x: 0, y: 0 }), [keySig, s.diagram]);

  // the routes on the real map, and its framing
  const theme = s.theme;
  useEffect(() => eng.current?.setTheme(theme), [theme]);
  useEffect(() => {
    if (ready) eng.current?.refreshNetwork();
  }, [ready, metroVersion.value]);
  // the legs aren't drawn by the map itself: the drawing's own lines bend onto
  // the real routes, so diagram and map are one set of lines that changes shape
  const legGeo = useMemo(
    () =>
      model.legs.map((l) => {
        const c = routeCoords(l.row);
        return c ? resample(c, LEG_PTS).map(([lng, lat]) => ({ lng, lat })) : null;
      }),
    [model],
  );
  const geoOf = useMemo(() => new Map(model.nodes.map((n) => [n.key, n.geo])), [model]);
  const geoPts = model.nodes.map((n) => n.geo);
  const fitMap = (animate) => {
    if (!eng.current || !ready) return;
    eng.current.resize();
    eng.current.fit(geoPts.length ? geoPts : [home].filter(hasLoc), { animate });
  };
  useEffect(() => {
    if (!pk) fitMap(tRef.current > 0.5);
  }, [ready, keySig, W, H]);
  useEffect(() => {
    if (!ready || !pk) return;
    const at = pk.for === 'home' ? settings.peek().home : pk.draft;
    if (hasLoc(at)) eng.current.jumpTo(at, 14);
  }, [ready, pk]);

  // ---------- geometry ----------
  const e = ease(t);
  const diagPts = [...lay.pos.values()];
  const pad = W < 640 ? { l: 40, r: 120, t: 50, b: 50 } : { l: 70, r: 190, t: 60, b: 60 };
  const fd = useMemo(() => fitter(diagPts, W, H, pad, 1.25), [lay, W, H]);
  const D = (p) => {
    const q = fd(p);
    return [q[0] * vt.k + vt.x, q[1] * vt.k + vt.y];
  };
  // without the real map (offline, say) the places still go where they are
  const geoFit = useMemo(() => {
    const c = Math.cos((28.6 * Math.PI) / 180);
    const f = fitter(
      geoPts.map((g) => [g.lng * c, -g.lat]),
      W,
      H,
      pad,
      1e9,
    );
    return (g) => f([g.lng * c, -g.lat]);
  }, [keySig, W, H]);
  const mapOk = ready && !err && eng.current;
  const G = (g) => (mapOk ? eng.current.project(g) : geoFit(g));
  const T = new Map(); // where each station is headed
  for (const n of model.nodes) {
    const d = lay.pos.get(n.key);
    if (!d) continue;
    const a = D(d);
    const b = e > 0 ? G(n.geo) : a;
    T.set(n.key, [lerp(a[0], b[0], e), lerp(a[1], b[1], e)]);
  }
  const from = gk < 1 ? tw.current.from : null;
  const P = new Map(); // and where it is right now
  const fresh = new Set();
  for (const [k, q] of T) {
    const f = from?.nodes.get(k);
    if (from && !f) fresh.add(k);
    P.set(k, f ? [lerp(f[0], q[0], gk), lerp(f[1], q[1], gk)] : q);
  }

  // ---------- pan and zoom on the diagram ----------
  const ptrs = useRef(new Map());
  const last = useRef(null);
  const interactive = goal === 0 && !pk;
  const zoomAt = (cx, cy, f) =>
    setVt((v) => {
      const k = Math.max(0.4, Math.min(5, v.k * f));
      const g = k / v.k;
      return { k, x: cx - (cx - v.x) * g, y: cy - (cy - v.y) * g };
    });
  const rel = (ev) => {
    const r = wrap.current.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  };
  const onWheel = (ev) => {
    if (!interactive) return;
    ev.preventDefault();
    const [x, y] = rel(ev);
    zoomAt(x, y, Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0022)));
  };
  const onDown = (ev) => {
    if (!interactive) return;
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
    ptrs.current.set(ev.pointerId, rel(ev));
    last.current = null;
  };
  const onMoveP = (ev) => {
    if (!interactive || !ptrs.current.has(ev.pointerId)) return;
    const prev = ptrs.current.get(ev.pointerId);
    const now = rel(ev);
    ptrs.current.set(ev.pointerId, now);
    if (ptrs.current.size === 1) setVt((v) => ({ ...v, x: v.x + now[0] - prev[0], y: v.y + now[1] - prev[1] }));
    else if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (last.current) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dist / last.current);
      last.current = dist;
    }
  };
  const onUp = (ev) => {
    ptrs.current.delete(ev.pointerId);
    if (ptrs.current.size < 2) last.current = null;
  };
  useEffect(() => {
    const el = wrap.current?.querySelector('.ov-bg');
    if (!el) return;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  // ---------- drawing ----------
  const sel = sheet.value?.type === 'stop' ? sheet.value.stopId : null;
  const selWish = mapSelected.value;
  const legsOn = s.legLabels !== false;
  const legOp = 1;
  const many = dates.length > 1;
  const legs = model.legs.map((l, i) => {
    const dl = legD[i];
    if (!dl || !T.has(l.a) || !T.has(l.b)) return null;
    const dpts = resample(dl, LEG_PTS).map(D);
    let gpts = dpts;
    if (e > 0) {
      const A = G(geoOf.get(l.a));
      const B = G(geoOf.get(l.b));
      const route = legGeo[i];
      gpts = route ? route.map(G) : resample([A, B], LEG_PTS);
      gpts[0] = A; // the route starts and ends at the stations themselves
      gpts[LEG_PTS - 1] = B;
    }
    const tpts = dpts.map((q, k) => [lerp(q[0], gpts[k][0], e), lerp(q[1], gpts[k][1], e)]);
    const key = `${l.a}>${l.b}`;
    const f = from?.legs.get(key);
    const pts = f && f.length === tpts.length ? tpts.map((q, k) => [lerp(f[k][0], q[0], gk), lerp(f[k][1], q[1], gk)]) : tpts;
    const d = pathD(pts);
    const mode = l.mode === 'unknown' || l.mode === 'set' ? 'road' : l.mode;
    const m = Math.floor(pts.length / 2);
    const len = Math.hypot(tpts[0][0] - tpts.at(-1)[0], tpts[0][1] - tpts.at(-1)[1]);
    return { key, l, d, mode, mid: pts[m], tmid: tpts[m], i, pts, tpts, len, fresh: Boolean(from && !f) };
  });
  drawn.current = { nodes: P, legs: new Map(legs.filter(Boolean).map((x) => [x.key, x.pts])) };
  // the same place on two days (or a thing on both plans) is one interchange, with one label
  const groups = new Map();
  for (const n of model.nodes) {
    const p = T.get(n.key);
    if (!p) continue;
    const at = `${Math.round(p[0] / 4)},${Math.round(p[1] / 4)}`;
    if (!groups.has(at)) groups.set(at, { p, cur: P.get(n.key), nodes: [] });
    groups.get(at).nodes.push(n);
  }
  const rank = (g) => (g.nodes[0].kind === 'home' ? 0 : g.nodes[0].kind === 'stop' ? 1 : 2);
  const G2 = [...groups.values()].sort((a, b) => rank(a) - rank(b));
  const subOf = (n) => {
    const r = n.row;
    const late = r.warnings.length > 0;
    return `${n.lane === 'b' ? 'B ' : ''}${many ? `${dayName(n.date).slice(0, 3).toUpperCase()} ` : ''}${fmtTime(r.start)}–${fmtTime(r.end)}${late ? ' LATE' : ''}`;
  };
  for (const g of G2) {
    const n = g.nodes[0];
    if (n.kind === 'home') {
      g.title = 'Home';
      g.sub = (home?.name || 'home').toUpperCase();
    } else if (n.kind === 'wish') {
      g.title = n.thing.title;
      g.sub = '';
    } else {
      g.title = [...new Set(g.nodes.map((x) => x.thing.title))].join(' / ');
      g.sub = g.nodes.map(subOf).join(' · ');
      g.late = g.nodes.some((x) => x.row.warnings.length);
    }
    const small = n.kind === 'wish';
    g.w = Math.max(textWidth(g.title, small ? 13 : 15, 0.52), textWidth(g.sub, 11, 0.6)) + 4;
    g.h = g.sub ? 31 : 18;
    g.r = n.kind === 'home' ? 12 : n.kind === 'wish' ? 8 : 11;
    g.fresh = g.nodes.every((x) => fresh.has(x.key));
  }
  // keep labels off stations, lines and leg tags
  const obstacles = [];
  for (const g of G2) obstacles.push([g.p[0] - g.r - 2, g.p[1] - g.r - 2, g.p[0] + g.r + 2, g.p[1] + g.r + 2]);
  for (const x of legs) if (x && (!x.l.back || e > 0.5)) for (const q of x.tpts) obstacles.push([q[0] - 4, q[1] - 4, q[0] + 4, q[1] + 4]);
  const tagged = legsOn ? legs.filter((x) => x && (!x.l.back || e > 0.5) && x.l.mins != null && x.l.mode !== 'same' && x.l.mode !== 'unknown' && x.len > 60) : [];
  for (const x of tagged) {
    const w = tagW(x.l.mins);
    obstacles.push([x.tmid[0] - w / 2, x.tmid[1] - 11, x.tmid[0] + w / 2, x.tmid[1] + 11]);
  }
  const prefer = (n) => {
    if (e > 0.5) return 'right';
    const s = lay.side.get(n.key);
    return s === 'above' || s === 'below' ? s : 'right';
  };
  const spots = placeLabels(
    G2.map((g, i) => ({ id: i, x: g.p[0], y: g.p[1], w: g.w, h: g.h, prefer: prefer(g.nodes[0]) })),
    obstacles,
    W,
    H,
  );

  const stops = G2.map((g, i) => {
    const { nodes } = g;
    const p = g.cur;
    const n = nodes[0];
    const L = spots.get(i);
    // labels are placed for where things end up, and ride along with their station
    const tx = f1(p[0] + L.x - g.p[0]);
    const ty = p[1] + L.y - g.p[1];
    const op = g.fresh ? gk : 1;
    const label = (
      <>
        <text class={`ov-lbl ${n.kind === 'wish' ? 'small' : ''}`} x={tx} y={f1(ty + (g.sub ? 13 : 14))}>
          {g.title}
        </text>
        {g.sub && (
          <text class={`ov-sub ${g.late ? 'w' : ''}`} x={tx} y={f1(ty + 27)}>
            {g.sub}
          </text>
        )}
      </>
    );
    const [x, y] = [f1(p[0]), f1(p[1])];
    if (n.kind === 'home')
      return (
        <g key="home" class="ov-home" opacity={op}>
          <rect class="disc" x={f1(p[0] - 12)} y={f1(p[1] - 12)} width="24" height="24" rx="7" />
          <svg class="i" x={f1(p[0] - 8)} y={f1(p[1] - 8.5)} width="16" height="16" viewBox="0 0 24 24">
            {ICON_PATHS.home}
          </svg>
          {label}
        </g>
      );
    if (n.kind === 'wish')
      return (
        <g
          key={n.key}
          class={`ov-wish ${selWish === n.thing.id ? 'sel' : ''}`}
          opacity={op}
          role="button"
          tabIndex={0}
          aria-label={`${n.thing.title}, on the wishlist`}
          onClick={() => (mapSelected.value = n.thing.id)}
          onKeyDown={(ev) => ev.key === 'Enter' && (mapSelected.value = n.thing.id)}
        >
          <circle class="hit" cx={x} cy={y} r="16" />
          <circle class="disc" cx={x} cy={y} r="7" />
          {label}
        </g>
      );
    const r = n.row;
    const isSel = nodes.some((q) => q.row.stop.id === sel);
    const open = () => (sheet.value = { type: 'stop', date: n.date, stopId: r.stop.id });
    const inter = nodes.length > 1;
    const alt = n.lane === 'b' && !inter;
    const rad = inter ? 11.5 : many ? 10 : 11;
    return (
      <g
        key={n.key}
        class={`ov-stn ${isSel ? 'sel' : ''} ${alt ? 'alt' : ''} ${inter ? 'inter' : ''} ${r.warnings.length ? 'late' : ''}`}
        style={lineStyle(n.date)}
        opacity={op}
        role="button"
        tabIndex={0}
        aria-label={`${g.title}, ${nodes.map((q) => `${fmtDay(q.date)} ${fmtTime(q.row.start)}`).join(', ')}`}
        onClick={open}
        onKeyDown={(ev) => ev.key === 'Enter' && open()}
      >
        <circle class="hit" cx={x} cy={y} r="18" />
        {isSel && <circle class="selring" cx={x} cy={y} r={rad + 5.5} />}
        <circle class="dot" cx={x} cy={y} r={rad} />
        {inter ? (
          <circle class="in" cx={x} cy={y} r="4" />
        ) : r.thing.visited ? (
          <path class="tick" d={`M${f1(p[0] - 4)} ${f1(p[1] + 0.5)}l3 3 5-6`} />
        ) : (
          <text class="n" x={x} y={f1(p[1] + 0.5)}>
            {alt ? 'B' : r.n}
          </text>
        )}
        {r.warnings.length > 0 && !inter && <circle class="late-dot" cx={f1(p[0] + rad - 2)} cy={f1(p[1] - rad + 2)} r="4" />}
        {label}
      </g>
    );
  });

  // the real metro, faint, under the schematic
  const under = lay.underlay && e < 0.99 ? lay.underlay.map((u) => ({ c: u.color, d: `M${u.pts.map((q) => D(q).map(f1).join(' ')).join('L')}` })) : null;
  const sidingP = lay.siding && D(lay.siding.at);

  return (
    <div class={`stage-map ${interactive ? 'pan' : ''}`} ref={wrap} style={{ '--m': e.toFixed(3) }}>
      <div class="mapwrap" style={{ opacity: pk ? 1 : e, visibility: e < 0.01 && !pk ? 'hidden' : 'visible' }}>
        <div ref={mapEl} class="map" />
      </div>
      {!pk && (
        <svg class={`overlay ${interactive ? '' : 'thru'}`} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <rect class="ov-bg" width={W} height={H} onPointerDown={onDown} onPointerMove={onMoveP} onPointerUp={onUp} onPointerCancel={onUp} />
          {sidingP && (
            <text class="ov-siding" x={f1(sidingP[0])} y={f1(sidingP[1])} opacity={f1(1 - e)}>
              {lay.siding.label.toUpperCase()}
            </text>
          )}
          {under && (
            <g class="ov-under" opacity={f1((1 - e) * (s.diagram === 'schematic' ? 1 : 0))}>
              {under.map((u, i) => (
                <path key={i} d={u.d} />
              ))}
            </g>
          )}
          <g class="ov-legs" opacity={legOp.toFixed(3)}>
            {legs.map((x) => x && (!x.l.back || e > 0) && <path key={`c${x.key}`} class={`ov-case m-${x.mode} ${x.l.lane === 'b' ? 'alt' : ''}`} d={x.d} opacity={(x.fresh ? gk : 1) * (x.l.back ? e : 1)} />)}
            {legs.map(
              (x) =>
                x &&
                (!x.l.back || e > 0) && (
                  <g key={x.key} class={`ov-leg m-${x.mode} ${x.l.lane === 'b' ? 'alt' : ''}`} style={lineStyle(x.l.date)} opacity={(x.fresh ? gk : 1) * (x.l.back ? e : 1)}>
                    <path class="trk" d={x.d} />
                    {x.mode === 'metro' && x.l.lane !== 'b' && <path class="core" d={x.d} />}
                  </g>
                ),
            )}
          </g>
          <g class="ov-stops">{stops}</g>
          {legsOn && (
            <g class="ov-tags">
              {tagged.map((x) => (
                <LegTag key={x.key} x={x} />
              ))}
            </g>
          )}
        </svg>
      )}
      {pk && <div class="crosshair" aria-hidden="true" />}
      {!pk && (
        <div class="stage-ctl">
          <button
            class="key sq"
            title="Fit"
            aria-label="Fit everything in"
            onClick={() => {
              glide();
              setVt({ k: 1, x: 0, y: 0 });
              fitMap(true);
            }}
          >
            <Ico name="target" />
          </button>
          {interactive && (
            <>
              <button class="key sq" aria-label="Zoom in" onClick={() => (glide(), zoomAt(W / 2, H / 2, 1.3))}>
                <Ico name="plus" />
              </button>
              <button class="key sq" aria-label="Zoom out" onClick={() => (glide(), zoomAt(W / 2, H / 2, 1 / 1.3))}>
                <Ico name="minus" />
              </button>
            </>
          )}
        </div>
      )}
      {!pk && model.unpinned.length > 0 && (
        <p class="unpinned">
          <b>No pin yet:</b> {model.unpinned.map((x) => x.title).join(', ')}
        </p>
      )}
      <span class="map-note">{e > 0.5 ? (mapOk ? 'Real places · real routes' : 'Real places') : s.diagram === 'schematic' ? 'Schematic · drag, pinch or scroll' : 'Branches · drag, pinch or scroll'}</span>
      {err && e > 0.5 && <div class="map-msg">The map couldn’t load ({err}). The places are still where they are; the Lines view works offline.</div>}
    </div>
  );
}

const tagW = (mins) => 30 + fmtDur(mins).length * 7;

/** The icon and minutes on a leg, as a pill on the line. */
function LegTag({ x }) {
  const [cx, cy] = x.mid;
  const txt = fmtDur(x.l.mins);
  const w = tagW(x.l.mins);
  return (
    <g class={`ov-tag ${x.l.lane === 'b' ? 'alt' : ''}`} style={lineStyle(x.l.date)} transform={`translate(${f1(cx - w / 2)} ${f1(cy - 11)})`}>
      <rect width={f1(w)} height="22" rx="11" />
      <svg x="7" y="3.5" width="15" height="15" viewBox="0 0 24 24" class="i">
        {ICON_PATHS[MODE_ICON[x.l.mode] || 'road']}
      </svg>
      <text x="25" y="15">
        {txt}
      </text>
    </g>
  );
}

function PickBar() {
  const pk = picking.value;
  const done = (ok) => {
    const c = ok ? live?.center() : null;
    const point = c ? { lat: +c.lat.toFixed(5), lng: +c.lng.toFixed(5) } : null;
    picking.value = null;
    view.value = pk.back || 'lines';
    if (pk.for === 'home') {
      if (point) {
        setSettings({ home: { ...point, name: 'Your pin' } });
        say('Home pinned. Days now set off from here.');
      }
      sheet.value = { type: 'menu' };
    } else {
      sheet.value = { type: 'thing', draft: { ...pk.draft, ...(point || {}) }, boardTo: pk.boardTo, branch: pk.branch };
    }
  };
  return (
    <div class="pickbar">
      <p>{pk.for === 'home' ? 'Move the map until the cross sits on home.' : `Move the map until the cross sits on ${pk.draft?.title || 'the place'}.`}</p>
      <button class="key dark" onClick={() => done(true)}>
        <Ico name="pin" /> Drop the pin here
      </button>
      <button class="link" onClick={() => done(false)}>
        Cancel
      </button>
    </div>
  );
}

/** A wishlist thing picked on the map. */
function SelectedCard() {
  const id = mapSelected.value;
  const t = id && things.value[id];
  if (!t) return null;
  const on = placement.value.get(id) || [];
  return (
    <div class="map-card">
      <button class="icon-btn sheet-close" onClick={() => (mapSelected.value = null)} aria-label="Close">
        <Ico name="close" />
      </button>
      <p class="mc-line">{on.length ? `On ${on.map((x) => fmtDay(x.date)).join(', ')}` : 'On the wishlist'}</p>
      <h3>
        <KindIcon thing={t} /> {t.title}
      </h3>
      <p class="muted">{[t.place, whenText(t)].filter(Boolean).join(' · ')}</p>
      <div class="mc-acts">
        <button class="key dark" onClick={() => (sheet.value = { type: 'board', thingId: id })}>
          Board <Ico name="next" />
        </button>
        <a class="key" href={gmapsPlace(t)} target="_blank" rel="noreferrer">
          Directions ↗
        </a>
        <button class="key" onClick={() => (sheet.value = { type: 'thing', draft: t })}>
          Edit
        </button>
      </div>
    </div>
  );
}

