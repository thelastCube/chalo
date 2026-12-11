import { signal, computed, effect, batch } from '@preact/signals';
import { todayIso, upcomingWeekends, weekendDays, weekendOf, nowMin, toMin, dow } from './lib/dates.js';
import { planDay, availableOn, tidyStops, steps, dayHops, migrateDay, pathName } from './lib/timeline.js';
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
// days[date] = { name, leave, color, stops: [{ id, thing, at, mins, travel, via, split?, path? }] }
// Stops sharing a split run side by side, one track per path (see lib/timeline.js).
/** Days saved before splits had one Plan B each: it becomes a split. */
export const migrateDays = (ds) => Object.fromEntries(Object.entries(ds || {}).map(([date, d]) => [date, migrateDay(d)]));
export const days = signal(migrateDays(saved.days));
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

/** thing id -> [{ date, path }], for days that haven't passed, in date order. path: its letter on a split, if on one. */
export const placement = computed(() => {
  const m = new Map();
  for (const date of Object.keys(days.value).sort()) {
    if (date < today.value) continue;
    for (const s of days.value[date].stops || []) {
      if (!m.has(s.thing)) m.set(s.thing, []);
      if (!m.get(s.thing).some((p) => p.date === date)) m.get(s.thing).push({ date, path: s.split ? pathName(s.path) : null });
    }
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
    // hops between located places; a stop with no place yet is skipped over
    const at = (s) => (s ? ts[s.thing] : home);
    const located = (d.stops || []).filter((s) => hasLoc(ts[s.thing]));
    for (const [a, b] of dayHops(located)) if (hasLoc(at(a)) && hasLoc(at(b))) out.push([at(a), at(b)]);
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
    const p = planDay({ ...days.value[date], date }, get, { home, leg: legFn });
    // the way back home is the plan's last row (the map draws it too)
    const tail = p.rows.at(-1);
    if (tail?.toHome) p.back = tail;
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

const patchDays = (date, fn) => {
  const d = days.value[date] || { stops: [] };
  const out = fn({ ...d, stops: [...(d.stops || [])] });
  days.value = { ...days.value, [date]: { ...out, stops: tidyStops(out.stops) } };
};

/** Put a stop in a list before, after or beside another: in line with it, or on a path of its own next to it. */
function placeIn(stops, stop, targetId, where) {
  const { split: _s, path: _p, ...s } = stop;
  const list = stops.filter((x) => x.id !== stop.id);
  const t = list.find((x) => x.id === targetId);
  if (!t) return stops;
  const at = list.indexOf(t);
  if (where === 'beside') {
    if (t.split) {
      // one more path on the split the target is on
      const n = Math.max(...list.filter((x) => x.split === t.split).map((x) => x.path)) + 1;
      list.splice(at + 1, 0, { ...s, split: t.split, path: n });
    } else {
      const id = uid();
      list.splice(at, 1, { ...t, split: id, path: 0 }, { ...s, split: id, path: 1 });
    }
    return list;
  }
  // in line with it: on its path, if it's on one
  list.splice(where === 'after' ? at + 1 : at, 0, t.split ? { ...s, split: t.split, path: t.path } : s);
  return list;
}

/** Put a thing on a day's line, or beside a stop, or on a path of a split. A thing can ride several days. */
export function board(thingId, date, { onto } = {}) {
  const t = things.value[thingId];
  if (days.value[date]?.stops?.some((s) => s.thing === thingId)) return date;
  patchDays(date, (d) => {
    const stop = { id: uid(), thing: thingId };
    if (onto?.beside) return { ...d, stops: placeIn(d.stops, stop, onto.beside, 'beside') };
    if (onto?.split) {
      const on = d.stops.filter((s) => s.split === onto.split);
      const last = on.filter((s) => s.path === onto.path).at(-1);
      if (last) return { ...d, stops: placeIn(d.stops, stop, last.id, 'after') };
      if (on.length) d.stops.splice(d.stops.indexOf(on.at(-1)) + 1, 0, { ...stop, split: onto.split, path: onto.path });
      else d.stops.push(stop);
      return d;
    }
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
      // not into the middle of a split: before it
      const hit = d.stops[i];
      if (hit?.split) i = d.stops.findIndex((s) => s.split === hit.split);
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
    if (stops.length !== (d.stops || []).length) had = true;
    next[date] = { ...d, stops: tidyStops(stops) };
  }
  if (had) days.value = next;
  if (had && !quiet) say('Back on the wishlist', { label: 'Undo', run: undo });
}

/** Take one stop off one day. */
export function removeStop(date, stopId) {
  const undo = snapshot();
  patchDays(date, (d) => ({ ...d, stops: d.stops.filter((s) => s.id !== stopId) }));
  say('Taken off the line', { label: 'Undo', run: undo });
}

/**
 * One place earlier or later: along its path if it's on a split, else along
 * the line, where a whole split counts as one place.
 */
export function moveStop(date, stopId, dir) {
  patchDays(date, (d) => {
    const s = d.stops.find((x) => x.id === stopId);
    if (!s) return d;
    if (s.split) {
      const mates = d.stops.filter((x) => x.split === s.split && x.path === s.path);
      const o = mates[mates.indexOf(s) + dir];
      if (!o) return d;
      const i = d.stops.indexOf(s);
      const j = d.stops.indexOf(o);
      [d.stops[i], d.stops[j]] = [d.stops[j], d.stops[i]];
      return d;
    }
    const st = steps(d.stops);
    const i = st.findIndex((x) => x.stop?.id === stopId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= st.length) return d;
    [st[i], st[j]] = [st[j], st[i]];
    return { ...d, stops: st.flatMap((x) => (x.stop ? [x.stop] : x.paths.flat())) };
  });
}

/** Can a stop move earlier (-1) or later (1)? */
export function canMove(date, stopId, dir) {
  const list = days.value[date]?.stops || [];
  const s = list.find((x) => x.id === stopId);
  if (!s) return false;
  if (s.split) {
    const mates = list.filter((x) => x.split === s.split && x.path === s.path);
    return Boolean(mates[mates.indexOf(s) + dir]);
  }
  const st = steps(list);
  return Boolean(st[st.findIndex((x) => x.stop?.id === stopId) + dir]);
}

export function patchStop(date, stopId, patch) {
  patchDays(date, (d) => ({ ...d, stops: d.stops.map((s) => (s.id === stopId ? clean({ ...s, ...patch }) : s)) }));
}

export const patchDay = (date, patch) => patchDays(date, (d) => clean({ ...d, ...patch }));

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));

// ---------- side by side ----------

/**
 * Move a stop before or after another (in line with it, on its path if it's on
 * one), or beside it: the two run side by side, or it takes a new path on the
 * split the other is on. Dropping a card does this; so do the stop's buttons.
 */
export function placeStop(date, stopId, targetId, where) {
  if (stopId === targetId) return;
  const undo = snapshot();
  const list = days.value[date]?.stops || [];
  const name = (id) => things.value[list.find((x) => x.id === id)?.thing]?.title;
  patchDays(date, (d) => {
    const s = d.stops.find((x) => x.id === stopId);
    return s ? { ...d, stops: placeIn(d.stops, s, targetId, where) } : d;
  });
  const what = where === 'beside' ? `${name(stopId)} runs beside ${name(targetId)}` : `${name(stopId)} goes ${where} ${name(targetId)}`;
  say(what, { label: 'Undo', run: undo });
}

/** Onto path k of the split a stop is on (k past the last: a new path), at its end. */
export function toPath(date, stopId, k) {
  patchDays(date, (d) => {
    const s = d.stops.find((x) => x.id === stopId);
    if (!s?.split || s.path === k) return d;
    const last = d.stops.filter((x) => x.split === s.split && x.path === k && x.id !== stopId).at(-1);
    if (last) return { ...d, stops: placeIn(d.stops, s, last.id, 'after') };
    return { ...d, stops: d.stops.map((x) => (x.id === stopId ? { ...x, path: k } : x)) };
  });
}

/** Off its path and back on the line, just after the split: where the paths meet. */
export function toLine(date, stopId) {
  patchDays(date, (d) => {
    const s = d.stops.find((x) => x.id === stopId);
    if (!s?.split) return d;
    const { split: _s, path: _p, ...plain } = s;
    const list = d.stops.filter((x) => x.id !== stopId);
    const last = list.findLastIndex((x) => x.split === s.split);
    list.splice(last < 0 ? list.length : last + 1, 0, plain);
    return { ...d, stops: list };
  });
}

/** Undo a split: its stops go back on the line, one after another, path A first. */
export function unsplit(date, splitId) {
  const undo = snapshot();
  patchDays(date, (d) => ({ ...d, stops: d.stops.map(({ split, path, ...s }) => (split === splitId ? s : { split, path, ...s })) }));
  say('Back to one line', { label: 'Undo', run: undo });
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
    days.value = migrateDays(j.days);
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
      // a day with nothing of yours on it takes the demo's whole, splits and all
      next[date] = own.length ? { ...day, ...mine, stops: tidyStops([...own, ...day.stops]) } : day;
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
      next[date] = { ...day, stops: tidyStops(stops) };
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
