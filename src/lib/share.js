import { fmtDayLong, fmtTime, fmtDur } from './dates.js';

const LEG = { walk: 'walk', road: 'auto/cab', metro: 'metro', set: '', unknown: '', same: '' };

/** A day as plain text, to send to whoever's coming along. */
export function dayText(date, plan, name, lineName) {
  const lines = [`${lineName} line · ${fmtDayLong(date)}${name ? ` · ${name}` : ''}`, ''];
  for (const r of plan.rows) {
    if (r.type === 'stop') {
      const t = r.thing;
      lines.push(`${fmtTime(r.start).padEnd(8)} ${t.title}${t.place && t.place !== t.title ? ` (${t.place})` : ''}`);
      if (t.url) lines.push(`         ${t.url}`);
    } else if (r.type === 'leg' && r.mins && !r.toHome) lines.push(`         ↓ ${fmtDur(r.mins)}${LEG[r.mode] ? ` ${LEG[r.mode]}` : ''}`);
  }
  // done when the last stop is, not when you're home: your trip back is yours
  if (plan.stops.length) lines.push('', `Done by ${fmtTime(plan.stops.at(-1).end)}`);
  return lines.join('\n');
}
