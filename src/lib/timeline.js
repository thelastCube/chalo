import { toMin, fmtTime, fmtDur, fmtDay } from './dates.js';
import { hasLoc, travel } from './geo.js';
import { kindOf } from './kinds.js';

export const DEFAULT_START = 11 * 60;

/** Is the thing on on this date? (no dates = any day) */
export function availableOn(t, date) {
  if (t.from && t.to) return date >= t.from && date <= t.to;
  if (t.from) return date === t.from;
  if (t.to) return date <= t.to;
  return true;
}

export function whenText(t) {
  const time = t.start ? (kindOf(t).fixed ? `, ${fmtTime(toMin(t.start))}` : `, ${fmtTime(toMin(t.start))}–${fmtTime(toMin(t.end || '23:59'))}`) : '';
  if (t.from && t.to) return `${fmtDay(t.from)} – ${fmtDay(t.to)}${time}`;
  if (t.from) return `${fmtDay(t.from)}${time}`;
  if (t.to) return `Until ${fmtDay(t.to)}${time}`;
  return t.start ? `Any day${time}` : 'Any day';
}

export function stayMins(stop, t) {
  if (stop?.mins != null) return stop.mins;
  if (kindOf(t).fixed && t.start && t.end) return Math.max(15, toMin(t.end) - toMin(t.start));
  return t.mins || kindOf(t).mins;
}

// ---------- splits: stops side by side ----------
//
// A day is one list of stops. A run of stops sharing a `split` id runs side by
// side instead of one after another: each `path` (0, 1, 2…) is its own track,
// leaving from where the line was and meeting again at the next stop on the
// line (or at home, if nothing comes after). Nothing else to it: no fork or
// rejoin to point at, the split is just where its stops are.

export const pathName = (k) => 'ABCDEFGH'[k] || String(k + 1);

const strip = ({ split: _s, path: _p, ...s }) => s;

/**
 * Keep a day's stops in shape: each split's stops together, path by path,
 * its paths numbered from 0; two splits with nothing between them are one;
 * and a split down to a single path is just the line again.
 */
export function tidyStops(stops) {
  const groups = [];
  const byId = new Map();
  for (const s of stops || []) {
    if (!s.split) {
      groups.push(s);
      continue;
    }
    if (!byId.has(s.split)) {
      const g = { id: s.split, members: [] };
      byId.set(s.split, g);
      groups.push(g);
    }
    byId.get(s.split).members.push(s);
  }
  // each split on its own: paths renumbered 0, 1, 2… in their order
  const norm = groups.map((g) => {
    if (!g.members) return g;
    const ks = [...new Set(g.members.map((s) => s.path ?? 0))].sort((a, b) => a - b);
    return { id: g.id, paths: ks.map((k) => g.members.filter((s) => (s.path ?? 0) === k)) };
  });
  // splits back to back meet nowhere: they're one split, path to path
  const merged = [];
  for (const g of norm) {
    const last = merged.at(-1);
    if (g.paths && last?.paths) g.paths.forEach((list, k) => (last.paths[k] = [...(last.paths[k] || []), ...list]));
    else merged.push(g.paths ? { ...g, paths: [...g.paths] } : g);
  }
  return merged.flatMap((g) => {
    if (!g.paths) return [g];
    if (g.paths.length < 2) return g.paths.flat().map(strip);
    return g.paths.flatMap((list, k) => list.map((s) => (s.split === g.id && s.path === k ? s : { ...s, split: g.id, path: k })));
  });
}

/** A day's stops as steps: a stop on the line, or a split of paths side by side. */
export function steps(stops) {
  const out = [];
  for (const s of stops || []) {
    const last = out.at(-1);
    if (!s.split) out.push({ stop: s });
    else if (last?.split === s.split) (last.paths[s.path ?? 0] ||= []).push(s);
    else {
      const paths = [];
      paths[s.path ?? 0] = [s];
      out.push({ split: s.split, paths });
    }
  }
  for (const st of out) if (st.paths) st.paths = st.paths.filter(Boolean);
  return out;
}

/** Every hop of a day, as pairs of stops (null for home): what routes to fetch. */
export function dayHops(stops) {
  const out = [];
  let ends = [null]; // where the day is at: home, or the last stop of each path
  for (const st of steps(stops)) {
    if (st.stop) {
      for (const a of ends) out.push([a, st.stop]);
      ends = [st.stop];
      continue;
    }
    const next = [];
    for (const path of st.paths) {
      path.forEach((s, i) => (i ? out.push([path[i - 1], s]) : ends.forEach((a) => out.push([a, s]))));
      next.push(path.at(-1));
    }
    ends = next;
  }
  for (const a of ends) if (a) out.push([a, null]);
  return out;
}

/** A Plan B in the old shape (fork, rejoin, its own stops) as a split. */
export function migrateDay(day) {
  if (!day?.branch) return day;
  const { branch: b, ...rest } = day;
  const main = rest.stops || [];
  const fi = b.from === '@home' ? -1 : main.findIndex((s) => s.id === b.from);
  if (fi < 0 && b.from !== '@home') return rest;
  let ri = b.rejoin ? main.findIndex((s) => s.id === b.rejoin) : -1;
  if (ri <= fi) ri = -1;
  const end = ri < 0 ? main.length : ri;
  const skipped = main.slice(fi + 1, end);
  const alt = (b.stops || []).filter((s) => !main.some((m) => m.thing === s.thing));
  if (!alt.length) return rest;
  const id = `was-${b.from}`;
  const mid = skipped.length ? [...skipped.map((s) => ({ ...s, split: id, path: 0 })), ...alt.map((s) => ({ ...s, split: id, path: 1 }))] : alt;
  return { ...rest, stops: tidyStops([...main.slice(0, fi + 1), ...mid, ...main.slice(end)]) };
}

/**
 * Lay a day out in time. Nothing is reordered or suggested: stops run in the
 * order you put them, each starting when you arrive, or at its fixed time /
 * opening time if that's later. Travel between stops is a rough estimate.
 *
 * Returns rows of { type: 'leg' | 'free' | 'stop' | 'split' } with start/end
 * minutes. A split row carries its paths, each with rows of its own: out from
 * where the line was, its stops, and on to where the paths meet. The stop
 * they meet at starts once the last of them gets there; the others wait.
 */
export function planDay(day, getThing, { home, leg } = {}) {
  // leg(a, b, via) -> { mins, mode, km, path?, metro? }; without one, a rough estimate
  const legFor = (a, b, via) => (leg ? leg(a, b, via) : travel(a, b));
  const homeAt = hasLoc(home) ? { ...home, home: true } : null;
  const known = (list) => list.map((stop) => ({ stop, thing: getThing(stop.thing) })).filter((x) => x.thing);
  const main = { rows: [], clock: day?.leave ? toMin(day.leave) : null, prev: homeAt, transit: 0, free: 0, leave: null };
  main.leave = main.clock;
  let n = 0;

  /** The leg into a thing from wherever this track is, as a row (or null). */
  const legInto = (cur, stop, thing) => {
    const est = cur.prev && hasLoc(thing) ? legFor(cur.prev, thing, stop.via) : null;
    const mins = stop.travel != null ? stop.travel : (est?.mins ?? 0);
    const row = cur.prev || stop.travel != null ? { type: 'leg', mins, km: est?.km ?? null, mode: stop.travel != null ? 'set' : !hasLoc(thing) ? 'unknown' : est.mode, leg: est, from: cur.prev, to: thing, fromHome: Boolean(cur.prev?.home) } : null;
    return { mins, row };
  };
  const targets = (thing, stop) => {
    const k = kindOf(thing);
    return {
      pinned: stop.at ? toMin(stop.at) : k.fixed && thing.start ? toMin(thing.start) : null,
      opens: !k.fixed && thing.start ? toMin(thing.start) : null,
      closes: !k.fixed && thing.end ? toMin(thing.end) : null,
    };
  };
  /** Stay at a stop you've got to by `arrive`, pushing its rows. */
  const stay = (cur, { stop, thing }, arrive, extra) => {
    const { pinned, opens, closes } = targets(thing, stop);
    const target = pinned ?? opens;
    const start = target != null ? Math.max(arrive, target) : arrive;
    if (start > arrive) {
      cur.rows.push({ type: 'free', start: arrive, end: start, mins: start - arrive });
      cur.free += start - arrive;
    }
    const mins = stayMins(stop, thing);
    const end = start + mins;
    const warnings = [];
    if (pinned != null && arrive > pinned + 5) warnings.push(`Starts ${fmtTime(pinned)}, you’d get there ${fmtDur(arrive - pinned)} late`);
    if (opens != null && opens >= end) warnings.push(`Opens only at ${fmtTime(opens)}`);
    if (closes != null && end > closes) warnings.push(start >= closes ? `Closed by then (shuts ${fmtTime(closes)})` : `Shuts at ${fmtTime(closes)}, before you’re done`);
    if (day?.date && !availableOn(thing, day.date)) warnings.push(`Not on this day (${whenText(thing)})`);
    n += 1;
    cur.rows.push({ type: 'stop', n, stop, thing, arrive, start, end, mins, pinned: pinned != null, warnings, ...extra });
    cur.clock = end;
    if (hasLoc(thing)) cur.prev = thing;
  };
  /** Go on to a stop: the leg there (setting off just in time if no time is set yet), then the stay. */
  const visit = (cur, x, extra) => {
    const { mins, row } = legInto(cur, x.stop, x.thing);
    if (cur.clock == null) {
      // No leaving time set: leave just in time for the first stop
      // (its fixed time, else late morning or whenever it opens).
      const { pinned, opens } = targets(x.thing, x.stop);
      cur.clock = (pinned ?? Math.max(opens ?? 0, DEFAULT_START)) - mins;
      cur.leave = cur.clock;
    }
    if (row) cur.rows.push({ ...row, start: cur.clock, end: cur.clock + mins });
    cur.transit += mins;
    stay(cur, x, cur.clock + mins, extra);
  };
  /** And home from the last place, so "home by" is when you're home. */
  const goHome = (cur) => {
    if (!cur.prev || cur.prev.home || !homeAt || cur.clock == null) return;
    const est = legFor(cur.prev, homeAt);
    if (!est) return;
    cur.rows.push({ type: 'leg', start: cur.clock, end: cur.clock + est.mins, mins: est.mins, km: est.km ?? null, mode: est.mode, leg: est, from: cur.prev, to: homeAt, toHome: true });
    cur.transit += est.mins;
    cur.clock += est.mins;
  };

  const all = steps((day?.stops || []).filter((s) => getThing(s.thing)));
  let met = null; // the paths just met: when the last got to this stop, and by which leg
  all.forEach((st, si) => {
    if (st.stop) {
      const [x] = known([st.stop]);
      if (!met) return visit(main, x);
      // everyone's here: the stop starts once the last path gets in
      stay(main, x, met.arrive, { met: true, legIn: met.legIn });
      met = null;
      return;
    }
    const start = main.clock;
    const tracks = st.paths.map((list, k) => {
      const cur = { rows: [], clock: start, prev: main.prev, transit: 0, free: 0, leave: start };
      for (const x of known(list)) visit(cur, x, { split: st.split, path: k });
      return { k, cur };
    });
    // where the paths meet: the next stop on the line, or else home
    const at = all[si + 1]?.stop ? known([all[si + 1].stop])[0] : null;
    let end;
    if (at) {
      for (const t of tracks) {
        const { mins, row } = legInto(t.cur, at.stop, at.thing);
        t.arrive = t.cur.clock + mins;
        t.legIn = row ? { ...row, start: t.cur.clock, end: t.arrive, meet: true } : null;
        if (t.legIn) t.cur.rows.push(t.legIn);
        t.cur.transit += mins;
      }
      end = Math.max(...tracks.map((t) => t.arrive));
      for (const t of tracks)
        if (t.arrive < end) {
          t.cur.rows.push({ type: 'free', start: t.arrive, end, mins: end - t.arrive, wait: true });
          t.cur.free += end - t.arrive;
        }
      met = { arrive: end, legIn: tracks.find((t) => t.arrive === end).legIn };
    } else {
      // nothing after it on the line: each path makes its own way home
      for (const t of tracks) {
        if (all[si + 1]) continue; // (another split straight after: they meet where they are)
        goHome(t.cur);
      }
      end = Math.max(...tracks.map((t) => t.cur.clock));
    }
    if (main.leave == null) main.leave = Math.min(...tracks.map((t) => t.cur.leave));
    const paths = tracks.map(({ k, cur, arrive, legIn }) => ({
      k,
      rows: cur.rows,
      stops: cur.rows.filter((r) => r.type === 'stop'),
      leave: cur.leave,
      end: at ? arrive : cur.clock,
      transit: cur.transit,
      free: cur.free,
      legIn: legIn || null,
    }));
    main.rows.push({ type: 'split', split: st.split, start: start ?? main.leave, end, paths, meets: at ? at.stop.id : null });
    main.transit += Math.max(...paths.map((p) => p.transit));
    main.free += Math.min(...paths.map((p) => p.free));
    main.clock = end;
    main.prev = at ? at.thing : all[si + 1] ? tracks.at(-1).cur.prev : homeAt;
  });
  goHome(main);

  const stops = [];
  for (const r of main.rows) {
    if (r.type === 'stop') stops.push(r);
    if (r.type === 'split') for (const p of r.paths) stops.push(...p.stops);
  }
  stops.sort((a, b) => a.n - b.n);
  return { rows: main.rows, stops, leave: main.leave, end: main.clock, transit: main.transit, free: main.free, warnings: stops.reduce((k, r) => k + r.warnings.length, 0) };
}

/**
 * A plan as lanes across the day, for the drawings that run along time: lane 0
 * is the line, taking path A through each split; lane k > 0 has path k's rows
 * of each split that has one, with where the split leaves and meets the line.
 */
export function planLanes(p) {
  const lanes = [{ k: 0, rows: [], spans: [] }];
  for (const r of p.rows) {
    if (r.type !== 'split') {
      lanes[0].rows.push(r);
      continue;
    }
    for (const path of r.paths) {
      lanes[path.k] ||= { k: path.k, rows: [], spans: [] };
      lanes[path.k].rows.push(...path.rows);
      lanes[path.k].spans.push({ split: r, path, home: !r.meets });
    }
  }
  return lanes.filter(Boolean);
}

/** "In which I go to A, B and C." */
export function inWhich(names) {
  if (!names.length) return '';
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `In which I go to ${list}.`;
}
