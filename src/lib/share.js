import { fmtDayLong, fmtTime, fmtDur } from './dates.js';
import { pathName } from './timeline.js';

const LEG = { walk: 'walk', road: 'auto/cab', metro: 'metro', set: '', unknown: '', same: '' };

/** A day as plain text, to send to whoever's coming along. */
export function dayText(date, plan, name, lineName) {
  const lines = [`${lineName} line · ${fmtDayLong(date)}${name ? ` · ${name}` : ''}`, ''];
  const put = (r, pad = '') => {
    if (r.type === 'stop') {
      const t = r.thing;
      lines.push(`${pad}${fmtTime(r.start).padEnd(8)} ${t.title}${t.place && t.place !== t.title ? ` (${t.place})` : ''}`);
      if (t.url) lines.push(`${pad}         ${t.url}`);
    } else if (r.type === 'leg' && r.mins && !r.toHome) lines.push(`${pad}         ↓ ${fmtDur(r.mins)}${LEG[r.mode] ? ` ${LEG[r.mode]}` : ''}`);
  };
  for (const r of plan.rows) {
    if (r.type !== 'split') {
      put(r);
      continue;
    }
    // side by side: each path in turn, then where they meet
    lines.push(`         Splitting up, ${r.paths.length} ways:`);
    for (const q of r.paths) {
      lines.push(`  ${pathName(q.k)}`);
      for (const x of q.rows) if (!x.meet) put(x, '  ');
    }
    if (r.meets) lines.push('         All meet at:');
  }
  // done when the last stop is, not when you're home: your trip back is yours
  if (plan.stops.length) lines.push('', `Done by ${fmtTime(Math.max(...plan.stops.map((r) => r.end)))}`);
  return lines.join('\n');
}
