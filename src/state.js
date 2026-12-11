import { signal, computed, effect, batch } from '@preact/signals';
import { todayIso, upcomingWeekends, weekendDays, weekendOf, nowMin, toMin, dow } from './lib/dates.js';
import { planDay, availableOn, branchRoute, forkIndex, FROM_HOME } from './lib/timeline.js';
export { FROM_HOME };
import { kindOf, PALETTE, DEFAULT_LINE } from './lib/kinds.js';
import { buildDemo, DEMO_VERSION } from './lib/demo.js';
import { loadMetro } from './lib/metro.js';
import { legResolver, routeKey } from './lib/legs.js';
import { makeQueue } from './lib/routing.js';
import { hasLoc, km } from './lib/geo.js';

const KEY = 'chalo:v1';
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};
const saved = load();

export const today = signal(todayIso());
export const clock = signal(nowMin());

// thing: { id, title, kind, place, lat, lng, url, notes, from, to, start, end, mins, visited, created }
export const things = signal(saved.things || {});
// days[date] = { name, leave, color, stops: [{ id, thing, at, mins, travel, via }],
//   branch?: { name, from, rejoin, flipped, stops: [...] } }  (Plan B, see branchRoute)
export const days = signal(saved.days || {});
export const extraDays = signal(saved.extraDays || []);

/** Where days set off from unless you pin your own home. */
export const DEFAULT_HOME = { lat: 28.6045, lng: 77.2894, name: 'Mayur Vihar Phase 1' };
const SETTINGS = {
  theme: 'day', // day | night | crt
  home: DEFAULT_HOME,
  mapPlatform: true, // show the wishlist on the map
  mapMode: 'diagram', // diagram | map
  diagram: 'branches', // branches | schematic
  legLabels: true, // travel icon + minutes on the map
  linesLayout: 'columns', // columns (days side by side) | rows (days stacked)
  tabText: true, // names on the view buttons and Add, or icons only
  font: 'shoulders', // shoulders | barlow | plex | space | michroma
};
const savedSettings = { ...saved.settings };
if (!savedSettings.v) {
  // v2: home defaults to Mayur Vihar Phase 1; "platform" became the itinerary
  if (!savedSettings.home) delete savedSettings.home;
  if (!['day', 'night', 'crt'].includes(savedSettings.theme)) delete savedSettings.theme;
}
// v3: the font Barlow was only ever the default; the sign's face replaces it
if ((savedSettings.v || 0) < 3 && savedSettings.font === 'barlow') delete savedSettings.font;
export const settings = signal({ ...SETTINGS, ...savedSettings, v: 3 });
export const setSettings = (patch) => (settings.value = { ...settings.value, ...patch });
const savedView = saved.view === 'platform' ? 'itinerary' : saved.view;
export const view = signal(['lines', 'map', 'itinerary'].includes(savedView) ? savedView : 'lines');
export const pickedWeekend = signal(null);
export const mapDay = signal(null); // map: only this day's line
export const sheet = signal(null); // { type: 'thing' | 'stop' | 'board' | 'add' | 'menu', ... }
export const picking = signal(null); // { for: 'thing' | 'home', at }
export const mapSelected = signal(null); // thing id
export const toast = signal(null);
// What the demo added beyond its things (which carry demo: true), so it can be cleared.
export const demoMeta = signal(saved.demoMeta || null); // { days: [...], extraDays: [...] }

effect(() => {
  const data = { things: things.value, days: days.value, extraDays: extraDays.value, settings: settings.value, view: view.value, demoMeta: demoMeta.value };
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* private mode: keep going in memory */
  }
});

export const uid = () => Math.random().toString(36).slice(2, 9);
export const getThing = (id) => things.peek()[id] || things.value[id];

/** The line a day runs: its own colour if you picked one, else its weekday's. */
export function lineOf(date) {
  const key = days.value[date]?.color || DEFAULT_LINE[dow(date)];
  return { key, ...(PALETTE[key] || PALETTE.yellow) };
}
export const lineStyle = (date) => {
  const l = lineOf(date);
  return { '--c': l.color, '--on': l.on };
};
export const setDayColor = (date, key) => patchDay(date, { color: key === DEFAULT_LINE[dow(date)] ? null : key });

// ---------- derived ----------

export const weekends = computed(() => {
  const planned = Object.keys(days.value).filter((d) => days.value[d].stops?.length);
  return upcomingWeekends(today.value, 12, extraDays.value, planned);
});

export const weekend = computed(() => {
  const w = pickedWeekend.value;
  return w && weekends.value.includes(w) ? w : weekends.value[0];
});

export const weekendDates = computed(() => weekendDays(weekend.value, extraDays.value));

/** thing id -> [{ date, branch }], for days that haven't passed, in date order. */
export const placement = computed(() => {
  const m = new Map();
  const put = (id, date, branch) => {
    if (!m.has(id)) m.set(id, []);
    if (!m.get(id).some((p) => p.date === date)) m.get(id).push({ date, branch });
  };
  for (const date of Object.keys(days.value).sort()) {
    if (date < today.value) continue;
    const d = days.value[date];
    for (const s of d.stops || []) put(s.thing, date, false);
    for (const s of d.branch?.stops || []) put(s.thing, date, true);
  }
  return m;
});

/** Waiting on the wishlist: wanted, not visited, not on an upcoming day. */
export const platform = computed(() =>
  Object.values(things.value)
    .filter((t) => !t.visited && !placement.value.has(t.id))
    .sort((a, b) => (a.to || a.from || '9999').localeCompare(b.to || b.from || '9999') || b.created - a.created),
);

// ---------- getting around ----------

// The metro network loads in the background (32 KB); plans redo themselves when it lands.
export const metroVersion = signal(0);
if (typeof window !== 'undefined')
  import('../data/metro.json').then((m) => {
    loadMetro(m.default);
    metroVersion.value++;
  });

// Fetched road/walk routes, keyed by mode and the two places (see lib/legs.js).
const RKEY = 'chalo:routes:v1';
export const routes = signal(
  (() => {
    try {
      return JSON.parse(localStorage.getItem(RKEY)) || {};
    } catch {
      return {};
    }
  })(),
);
effect(() => {
  const all = Object.entries(routes.value).filter(([, v]) => !v.failed);
  try {
    localStorage.setItem(RKEY, JSON.stringify(Object.fromEntries(all.slice(-600))));
  } catch {
    /* full or private: routes just get fetched again */
  }
});

export const leg = computed(() => legResolver(routes.value, metroVersion.value));

/** Leg pairs on days still to come, including out from home and back to it. */
export const legPairs = computed(() => {
  const ts = things.value;
  const home = settings.value.home;
  const out = [];
  for (const [date, d] of Object.entries(days.value)) {
    if (date < today.value) continue;
    for (const list of [d.stops || [], branchRoute(d)?.stops || []]) {
      const located = list.map((s) => ts[s.thing]).filter(hasLoc);
      for (let i = 1; i < located.length; i++) out.push([located[i - 1], located[i]]);
      if (hasLoc(home) && located.length) out.push([home, located[0]], [located.at(-1), home]);
    }
  }
  return out;
});

const enqueue = makeQueue((key, res) => (routes.value = { ...routes.value, [key]: res }));
export function fetchMissingRoutes() {
  const have = routes.peek();
  for (const [a, b] of legPairs.value) {
    const d = km(a, b);
    if (d < 0.08) continue;
    for (const mode of d < 4 ? ['foot', 'car'] : ['car']) {
      const key = routeKey(mode, a, b);
      if (!have[key]) enqueue(key, mode, a, b);
    }
  }
}
if (typeof window !== 'undefined' && typeof fetch === 'function') effect(fetchMissingRoutes);

export const plans = computed(() => {
  const home = settings.value.home;
  const legFn = leg.value;
  const out = {};
  const ts = things.value;
  const get = (id) => ts[id];
  for (const date of new Set([...weekendDates.value, ...Object.keys(days.value)])) {
    const day = { ...days.value[date], date };
    const p = planDay(day, get, { home, leg: legFn });
    // the way back home is the plan's last row (the map draws it too)
    const tail = p.rows.at(-1);
    if (tail?.toHome) p.back = tail;
    const route = branchRoute(day);
    if (route) {
      const alt = planDay({ ...day, stops: route.stops }, get, { home, leg: legFn });
      const ids = route.ids;
      // from home (fork -1) the branch's rows start with its own way out of the door
      const fid = route.fork >= 0 ? day.stops[route.fork].id : null;
      const a = fid ? alt.rows.findIndex((r) => r.type === 'stop' && r.stop.id === fid) : -1;
      const rid = route.rejoin != null ? day.stops[route.rejoin].id : null;
      const b = rid ? alt.rows.findIndex((r) => r.type === 'stop' && r.stop.id === rid) : alt.rows.length;
      p.branch = {
        name: day.branch.name || 'Plan B',
        flipped: Boolean(day.branch.flipped),
        route,
        plan: alt,
        rows: alt.rows.slice(a + 1, b), // legs, waits and stops between the fork and the rejoin
        stops: alt.stops.filter((r) => ids.has(r.stop.id)),
        fromHome: route.fork < 0,
        forkStop: route.fork >= 0 ? p.stops[route.fork] : null,
        rejoinStop: rid ? alt.stops.find((r) => r.stop.id === rid) : null,
        mainRejoin: rid ? p.stops.find((r) => r.stop.id === rid) : null,
      };
    }
    out[date] = p;
  }
  return out;
});

/** The next thing coming up, for the departure board. */
export const nextUp = computed(() => {
  const t = today.value;
  const now = clock.value;
  const dates = Object.keys(days.value).filter((d) => d >= t && days.value[d].stops?.length).sort();
  for (const date of dates) {
    for (const r of plans.value[date].stops) {
      if (date > t || r.end > now) return { date, row: r, now: date === t && r.start <= now };
    }
  }
  return null;
});

// ---------- actions ----------

let undoTimer;
export function say(text, action) {
  clearTimeout(undoTimer);
  toast.value = { text, action, id: uid() };
  undoTimer = setTimeout(() => (toast.value = null), action ? 6000 : 3000);
}

function snapshot() {
  const s = { things: things.peek(), days: days.peek(), extraDays: extraDays.peek(), demoMeta: demoMeta.peek() };
  return () =>
    batch(() => {
      things.value = s.things;
      days.value = s.days;
      extraDays.value = s.extraDays;
      demoMeta.value = s.demoMeta;
    });
}

export function saveThing(draft) {
  const id = draft.id || uid();
  // editing a demo thing makes it yours: it stays when the demo is cleared
  const { demo: _, ...rest } = draft;
  const t = { ...rest, id, title: draft.title.trim(), created: draft.created || Date.now() };
  things.value = { ...things.value, [id]: t };
  return id;
}

export function deleteThing(id) {
  const undo = snapshot();
  const t = things.value[id];
  batch(() => {
    unboard(id, { quiet: true });
    const { [id]: _, ...rest } = things.value;
    things.value = rest;
  });
  say(`Deleted “${t?.title}”`, { label: 'Undo', run: undo });
}

/** Keep a day's Plan B pointing at stops that are still there. */
function tidy(d) {
  const b = d.branch;
  if (!b) return d;
  const fi = forkIndex(d.stops, b.from);
  if (fi == null) {
    const { branch: _, ...rest } = d;
    return rest;
  }
  const ri = b.rejoin ? d.stops.findIndex((s) => s.id === b.rejoin) : -1;
  return ri > fi || !b.rejoin ? d : { ...d, branch: { ...b, rejoin: null } };
}

const patchDays = (date, fn) => {
  const d = days.value[date] || { stops: [] };
  const copy = { ...d, stops: [...(d.stops || [])] };
  if (d.branch) copy.branch = { ...d.branch, stops: [...(d.branch.stops || [])] };
  days.value = { ...days.value, [date]: tidy(fn(copy)) };
};

/** Where in a day a stop lives: the main line or its Plan B. */
const listOf = (d, stopId) => (d.branch?.stops?.some((s) => s.id === stopId) ? d.branch.stops : d.stops);

/** Put a thing on a day's line, or on its Plan B. A thing can ride several days. */
export function board(thingId, date, { branch = false } = {}) {
  const t = things.value[thingId];
  const d0 = days.value[date];
  const list0 = branch ? d0?.branch?.stops : d0?.stops;
  if (list0?.some((s) => s.thing === thingId)) return date;
  patchDays(date, (d) => {
    if (branch && d.branch) {
      d.branch.stops.push({ id: uid(), thing: thingId });
      return d;
    }
    const stop = { id: uid(), thing: thingId };
    // keep fixed-time things in time order; everything else joins the end
    const at = kindOf(t).fixed && t.start ? toMin(t.start) : null;
    let i = d.stops.length;
    if (at != null) {
      const later = d.stops.findIndex((s) => {
        const o = things.value[s.thing];
        const oa = s.at ? toMin(s.at) : kindOf(o).fixed && o?.start ? toMin(o.start) : null;
        return oa != null && oa > at;
      });
      if (later >= 0) i = later;
    }
    d.stops.splice(i, 0, stop);
    return d;
  });
  return date;
}

/** Take a thing off every line (it goes back to the wishlist). */
export function unboard(thingId, { quiet } = {}) {
  const undo = quiet ? null : snapshot();
  let had = false;
  const next = {};
  for (const [date, d] of Object.entries(days.value)) {
    const stops = (d.stops || []).filter((s) => s.thing !== thingId);
    let out = { ...d, stops };
    if (d.branch) out.branch = { ...d.branch, stops: (d.branch.stops || []).filter((s) => s.thing !== thingId) };
    if (stops.length !== (d.stops || []).length || out.branch?.stops.length !== d.branch?.stops?.length) had = true;
    next[date] = tidy(out);
  }
  if (had) days.value = next;
  if (had && !quiet) say('Back on the wishlist', { label: 'Undo', run: undo });
}

/** Take one stop off one day. */
export function removeStop(date, stopId) {
  const undo = snapshot();
  patchDays(date, (d) => {
    d.stops = d.stops.filter((s) => s.id !== stopId);
    if (d.branch) d.branch.stops = d.branch.stops.filter((s) => s.id !== stopId);
    return d;
  });
  say('Taken off the line', { label: 'Undo', run: undo });
}

export function moveStop(date, stopId, dir) {
  patchDays(date, (d) => {
    const list = listOf(d, stopId);
    const i = list.findIndex((s) => s.id === stopId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return d;
    [list[i], list[j]] = [list[j], list[i]];
    return d;
  });
}

export function patchStop(date, stopId, patch) {
  patchDays(date, (d) => {
    const map = (s) => (s.id === stopId ? clean({ ...s, ...patch }) : s);
    d.stops = d.stops.map(map);
    if (d.branch) d.branch.stops = d.branch.stops.map(map);
    return d;
  });
}

export const patchDay = (date, patch) => patchDays(date, (d) => clean({ ...d, ...patch }));

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));

// ---------- Plan B ----------

/**
 * Branch off after a stop, or from home (FROM_HOME) before the first one. By
 * default it rejoins two stops on, so it stands in for one.
 */
export function makeBranch(date, fromStopId) {
  patchDays(date, (d) => {
    const i = forkIndex(d.stops, fromStopId);
    if (i == null) return d;
    d.branch = { name: 'Plan B', from: fromStopId, rejoin: d.stops[i + 2]?.id || null, stops: [] };
    return d;
  });
}

/**
 * Move a stop across between the line and its Plan B, keeping its settings.
 * Onto Plan B it goes last; back onto the line, it goes just before the rejoin.
 */
export function crossOver(date, stopId) {
  patchDays(date, (d) => {
    if (!d.branch) return d;
    const onB = d.branch.stops.findIndex((s) => s.id === stopId);
    if (onB >= 0) {
      const [s] = d.branch.stops.splice(onB, 1);
      const ri = d.branch.rejoin ? d.stops.findIndex((x) => x.id === d.branch.rejoin) : -1;
      d.stops.splice(ri < 0 ? d.stops.length : ri, 0, s);
      return d;
    }
    const i = d.stops.findIndex((s) => s.id === stopId);
    if (i < 0 || stopId === d.branch.from) return d; // the fork stop stays: the branch hangs off it
    const [s] = d.stops.splice(i, 1);
    d.branch.stops.push(s);
    return d;
  });
}

export const setRejoin = (date, stopId) => patchDays(date, (d) => (d.branch ? { ...d, branch: { ...d.branch, rejoin: stopId } } : d));
export const renameBranch = (date, name) => patchDays(date, (d) => (d.branch ? { ...d, branch: { ...d.branch, name: name || 'Plan B' } } : d));

export function dropBranch(date) {
  const undo = snapshot();
  patchDays(date, (d) => {
    const { branch: _, ...rest } = d;
    return rest;
  });
  say('Plan B dropped', { label: 'Undo', run: undo });
}

/** Throw the points: Plan B becomes the line, and the stops it replaced become the branch. */
export function switchPlans(date) {
  const d = days.value[date];
  const route = branchRoute(d);
  if (!route) return;
  const from = route.fork >= 0 ? d.stops[route.fork].id : FROM_HOME;
  const rejoin = route.rejoin != null ? d.stops[route.rejoin].id : null;
  days.value = {
    ...days.value,
    [date]: { ...d, stops: route.stops, branch: { ...d.branch, from, rejoin, stops: route.skipped, flipped: !d.branch.flipped } },
  };
}

// ---------- days ----------

export function setVisited(id, on) {
  const t = things.value[id];
  things.value = { ...things.value, [id]: { ...t, visited: on ? today.value : undefined } };
  if (on) say(`Punched: ${t.title}`);
}

/** Any date can join the lines: it shows with the weekend it leads into. */
export function addDay(date) {
  batch(() => {
    if (!weekendDays(weekendOf(date)).includes(date) && !extraDays.value.includes(date)) extraDays.value = [...extraDays.value, date].sort();
    pickedWeekend.value = weekendOf(date);
  });
}

export function removeDay(date) {
  const undo = snapshot();
  batch(() => {
    extraDays.value = extraDays.value.filter((d) => d !== date);
    const { [date]: _, ...rest } = days.value;
    days.value = rest;
  });
  say('Day removed', { label: 'Undo', run: undo });
}

/** Days you could board onto: those of the coming weekends, in order. */
export const boardableDays = computed(() => weekends.value.flatMap((w) => weekendDays(w, extraDays.value)).filter((d) => d >= today.value));

export const fitsDay = (t, date) => availableOn(t, date);

export function openNewThing(patch = {}) {
  sheet.value = { type: 'thing', draft: { title: '', kind: 'event', ...patch } };
}

export function exportJson() {
  return JSON.stringify({ app: 'chalo', version: 1, things: things.value, days: days.value, extraDays: extraDays.value, settings: settings.value }, null, 2);
}

export function importJson(text) {
  const j = JSON.parse(text);
  if (!j || typeof j.things !== 'object' || typeof j.days !== 'object') throw new Error('Not a Chalo backup');
  const undo = snapshot();
  batch(() => {
    things.value = j.things;
    days.value = j.days;
    extraDays.value = j.extraDays || [];
    if (j.settings) settings.value = { ...settings.value, ...j.settings };
  });
  say('Backup loaded', { label: 'Undo', run: undo });
}

// keep "now" fresh for the departure board
if (typeof window !== 'undefined') {
  setInterval(() => {
    clock.value = nowMin();
    const t = todayIso();
    if (t !== today.peek()) today.value = t;
  }, 30000);
}

// ---------- demo data ----------

export const hasDemo = computed(() => Object.values(things.value).some((t) => t.demo));

/** Add the demo alongside whatever is already here. */
export function loadDemo() {
  const d = buildDemo(today.peek());
  batch(() => {
    things.value = { ...things.value, ...d.things };
    const next = { ...days.value };
    for (const [date, day] of Object.entries(d.days)) {
      const mine = next[date];
      const own = (mine?.stops || []).filter((s) => !d.things[s.thing]);
      // a day with nothing of yours on it takes the demo's whole, Plan B and all
      next[date] = own.length ? { ...day, ...mine, stops: [...own, ...day.stops] } : day;
    }
    days.value = next;
    extraDays.value = [...new Set([...extraDays.value, ...d.extraDays])].sort();
    demoMeta.value = { v: DEMO_VERSION, days: Object.keys(d.days), extraDays: d.extraDays };
    pickedWeekend.value = null;
  });
}

/** Take out every demo thing and stop; days the demo made go too, once empty. */
export function clearDemo() {
  const undo = snapshot();
  stripDemo();
  say('Demo cleared. The lines are all yours.', { label: 'Undo', run: undo });
}

function stripDemo() {
  const meta = demoMeta.value || { days: [], extraDays: [] };
  const demoIds = new Set(Object.values(things.value).filter((t) => t.demo).map((t) => t.id));
  batch(() => {
    things.value = Object.fromEntries(Object.entries(things.value).filter(([id]) => !demoIds.has(id)));
    const next = {};
    for (const [date, day] of Object.entries(days.value)) {
      const stops = (day.stops || []).filter((s) => !demoIds.has(s.thing));
      if (!stops.length && meta.days.includes(date)) continue;
      const out = { ...day, stops };
      if (day.branch) out.branch = { ...day.branch, stops: (day.branch.stops || []).filter((s) => !demoIds.has(s.thing)) };
      next[date] = tidy(out);
    }
    days.value = next;
    extraDays.value = extraDays.value.filter((x) => !meta.extraDays.includes(x) || next[x]?.stops?.length);
    demoMeta.value = null;
  });
}

// First visit ever: show what a planned weekend looks like. An older demo
// still showing is swapped for the current one; your own things stay.
if (!('things' in saved)) loadDemo();
else if (demoMeta.peek() && demoMeta.peek().v !== DEMO_VERSION) {
  stripDemo();
  loadDemo();
}
