// Dates are local ISO strings (YYYY-MM-DD); times are minutes after midnight.

const pad = (n) => String(n).padStart(2, '0');
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const todayIso = () => iso(new Date());
export const addDays = (s, n) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const dow = (s) => parse(s).getDay();

/**
 * The Saturday of the weekend a date belongs to. Fri and earlier weekdays lead
 * into the coming weekend; Sun and Mon trail the one just gone (long weekends).
 */
export function weekendOf(s) {
  const shift = [-1, -2, 4, 3, 2, 1, 0][dow(s)];
  return addDays(s, shift);
}

/** The days of a weekend: Sat, Sun and any extra days you added to it. */
export function weekendDays(sat, extra = []) {
  const set = new Set([sat, addDays(sat, 1), ...extra.filter((d) => weekendOf(d) === sat)]);
  return [...set].sort();
}

/** Upcoming weekends (Saturdays), starting with the one still in play today. */
export function upcomingWeekends(today, count, extra = [], alsoDates = []) {
  let first = weekendOf(today);
  if (weekendDays(first, extra).every((d) => d < today)) first = addDays(first, 7);
  const out = new Set();
  for (let i = 0; i < count; i++) out.add(addDays(first, 7 * i));
  for (const d of alsoDates) if (d >= today) out.add(weekendOf(d));
  return [...out].filter((s) => s >= first).sort();
}

export const fmtDay = (s) => {
  const d = parse(s);
  return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`;
};
export const fmtDayLong = (s) => {
  const d = parse(s);
  return `${DOW_LONG[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}`;
};
export const dayName = (s) => DOW_LONG[dow(s)];

export function fmtRange(days) {
  const a = parse(days[0]);
  const b = parse(days.at(-1));
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()} ${MON[a.getMonth()]}`;
  return `${a.getDate()} ${MON[a.getMonth()]} – ${b.getDate()} ${MON[b.getMonth()]}`;
}

export function weekendLabel(sat, firstSat) {
  const weeks = Math.round((parse(sat) - parse(firstSat)) / (7 * 864e5));
  if (weeks === 0) return 'This weekend';
  if (weeks === 1) return 'Next weekend';
  return `In ${weeks} weeks`;
}

export function toMin(t) {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}
export const toHHMM = (m) => `${pad(Math.floor((((m % 1440) + 1440) % 1440) / 60))}:${pad(((m % 60) + 60) % 60)}`;

/**
 * A time as you'd type it, to "HH:MM" (or null): "7:30pm", "7.30 pm", "730p",
 * "1930", "19:30", "9", "noon", "midnight".
 */
export function parseTime(s) {
  const t = String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/\./g, ':');
  if (t === 'noon') return '12:00';
  if (t === 'midnight') return '00:00';
  const m = t.match(/^(\d{1,2})(?::?(\d{2}))?(am|pm|a|p)?$/);
  if (!m) return null;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3][0] === 'p' ? 12 : 0);
  }
  return h > 23 ? null : `${pad(h)}:${pad(min)}`;
}

export function fmtTime(m) {
  if (m == null) return '';
  const mm = ((Math.round(m) % 1440) + 1440) % 1440;
  const h = Math.floor(mm / 60);
  const min = mm % 60;
  return `${h % 12 || 12}${min ? `:${pad(min)}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

export function fmtDur(m) {
  m = Math.round(m);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}

export const nowMin = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
