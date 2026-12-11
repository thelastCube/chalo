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

/**
 * Lay a day out in time. Nothing is reordered or suggested: stops run in the
 * order you put them, each starting when you arrive, or at its fixed time /
 * opening time if that's later. Travel between stops is a rough estimate.
 *
 * Returns rows of { type: 'leg' | 'free' | 'stop' } with start/end minutes.
 */
export function planDay(day, getThing, { home, leg } = {}) {
  // leg(a, b, via) -> { mins, mode, km, path?, metro? }; without one, a rough estimate
  const legFor = (a, b, via) => (leg ? leg(a, b, via) : travel(a, b));
  const list = (day?.stops || []).map((stop) => ({ stop, thing: getThing(stop.thing) })).filter((x) => x.thing);
  const rows = [];
  let clock = day?.leave ? toMin(day.leave) : null;
  let leave = clock;
  let prev = hasLoc(home) ? { ...home, home: true } : null;
  let transit = 0;
  let free = 0;

  list.forEach(({ stop, thing }, i) => {
    const k = kindOf(thing);
    const est = prev && hasLoc(thing) ? legFor(prev, thing, stop.via) : null;
    const legMins = stop.travel != null ? stop.travel : (est?.mins ?? 0);
    const pinned = stop.at ? toMin(stop.at) : k.fixed && thing.start ? toMin(thing.start) : null;
    const opens = !k.fixed && thing.start ? toMin(thing.start) : null;
    const closes = !k.fixed && thing.end ? toMin(thing.end) : null;

    if (clock == null) {
      // No leaving time set: leave just in time for the first stop
      // (its fixed time, else late morning or whenever it opens).
      clock = (pinned ?? Math.max(opens ?? 0, DEFAULT_START)) - legMins;
      leave = clock;
    }
    if (prev || stop.travel != null) {
      const mode = stop.travel != null ? 'set' : !hasLoc(thing) ? 'unknown' : est.mode;
      rows.push({ type: 'leg', start: clock, end: clock + legMins, mins: legMins, km: est?.km ?? null, mode, leg: est, from: prev, to: thing, fromHome: Boolean(prev?.home) });
    }
    const arrive = clock + legMins;
    transit += legMins;

    const target = pinned ?? opens;
    const start = target != null ? Math.max(arrive, target) : arrive;
    if (start > arrive) {
      rows.push({ type: 'free', start: arrive, end: start, mins: start - arrive });
      free += start - arrive;
    }
    const mins = stayMins(stop, thing);
    const end = start + mins;
    const warnings = [];
    if (pinned != null && arrive > pinned + 5) warnings.push(`Starts ${fmtTime(pinned)}, you’d get there ${fmtDur(arrive - pinned)} late`);
    if (opens != null && opens >= end) warnings.push(`Opens only at ${fmtTime(opens)}`);
    if (closes != null && end > closes) warnings.push(start >= closes ? `Closed by then (shuts ${fmtTime(closes)})` : `Shuts at ${fmtTime(closes)}, before you’re done`);
    if (day?.date && !availableOn(thing, day.date)) warnings.push(`Not on this day (${whenText(thing)})`);
    rows.push({ type: 'stop', n: i + 1, stop, thing, arrive, start, end, mins, pinned: pinned != null, warnings });
    clock = end;
    if (hasLoc(thing)) prev = thing;
  });

  // and the way back home from the last place, so "home by" is when you're home
  if (prev && !prev.home && hasLoc(home) && clock != null) {
    const est = legFor(prev, home);
    if (est) {
      rows.push({ type: 'leg', start: clock, end: clock + est.mins, mins: est.mins, km: est.km ?? null, mode: est.mode, leg: est, from: prev, to: { ...home, home: true }, toHome: true });
      transit += est.mins;
      clock += est.mins;
    }
  }

  const stops = rows.filter((r) => r.type === 'stop');
  return { rows, stops, leave, end: clock, transit, free, warnings: stops.reduce((n, r) => n + r.warnings.length, 0) };
}

/**
 * A day's Plan B: a branch that leaves the line after one stop (`from`) and
 * rejoins it at a later one (`rejoin`), or runs to the end of the day.
 * Returns the stop list as it would run on Plan B, plus what it skips.
 */
/** A Plan B with this as its `from` parts from the line at home, before the first stop. */
export const FROM_HOME = '@home';

/** Where a Plan B parts from the line: a stop's index, -1 for home, or null if its stop has gone. */
export function forkIndex(stops, from) {
  if (from === FROM_HOME) return -1;
  const i = stops.findIndex((s) => s.id === from);
  return i < 0 ? null : i;
}

export function branchRoute(day) {
  const b = day?.branch;
  const main = day?.stops || [];
  if (!b) return null;
  const fi = forkIndex(main, b.from);
  if (fi == null) return null;
  let ri = b.rejoin ? main.findIndex((s) => s.id === b.rejoin) : -1;
  if (ri <= fi) ri = -1;
  const end = ri < 0 ? main.length : ri;
  return { stops: [...main.slice(0, fi + 1), ...(b.stops || []), ...main.slice(end)], fork: fi, rejoin: ri < 0 ? null : ri, skipped: main.slice(fi + 1, end), ids: new Set((b.stops || []).map((s) => s.id)) };
}

/** "In which I go to A, B and C." */
export function inWhich(names) {
  if (!names.length) return '';
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `In which I go to ${list}.`;
}
