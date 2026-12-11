import { describe, expect, it } from 'vitest';
import { weekendOf, weekendDays, upcomingWeekends, fmtTime, fmtDur, fmtRange, parseTime } from './dates.js';
import { capDigits } from '../components/WhenPickers.jsx';
import { planDay, availableOn, inWhich, branchRoute, FROM_HOME } from './timeline.js';
import { parseCoords, travel, gmapsRoute } from './geo.js';

describe('dates', () => {
  it('puts Fri before and Sun/Mon after into the same weekend', () => {
    expect(weekendOf('2026-12-10')).toBe('2026-12-12'); // Thu
    expect(weekendOf('2026-12-11')).toBe('2026-12-12'); // Fri
    expect(weekendOf('2026-12-13')).toBe('2026-12-12'); // Sun
    expect(weekendOf('2026-12-14')).toBe('2026-12-12'); // Mon
    expect(weekendOf('2026-12-15')).toBe('2026-12-19'); // Tue
  });
  it('lists upcoming weekends, skipping one that is over', () => {
    expect(upcomingWeekends('2026-12-10', 3)).toEqual(['2026-12-12', '2026-12-19', '2026-12-26']);
    expect(upcomingWeekends('2026-12-14', 2)).toEqual(['2026-12-19', '2026-12-26']); // Monday
    expect(upcomingWeekends('2026-12-14', 1, ['2026-12-14'])).toEqual(['2026-12-12']); // a holiday Monday keeps it going
    expect(upcomingWeekends('2026-12-10', 1, [], ['2027-01-23'])).toEqual(['2026-12-12', '2027-01-23']);
  });
  it('adds a long-weekend day in order', () => {
    expect(weekendDays('2026-12-26', ['2026-12-25', '2026-12-31'])).toEqual(['2026-12-25', '2026-12-26', '2026-12-27']);
  });
  it('formats', () => {
    expect(fmtTime(690)).toBe('11:30 am');
    expect(fmtTime(12 * 60)).toBe('12 pm');
    expect(fmtTime(19 * 60 + 5)).toBe('7:05 pm');
    expect(fmtDur(95)).toBe('1h 35m');
    expect(fmtRange(['2026-12-31', '2027-01-01'])).toBe('31 Dec – 1 Jan');
  });
});

const lodhi = { id: 'a', title: 'Lodhi Garden', kind: 'space', lat: 28.5933, lng: 77.2197, start: '06:00', end: '19:30', mins: 60 };
const khan = { id: 'b', title: 'Bookshop', kind: 'space', lat: 28.6002, lng: 77.2270 };
const gig = { id: 'c', title: 'Gig', kind: 'event', lat: 28.5245, lng: 77.1855, start: '19:00', end: '21:00' };
const zine = { id: 'd', title: 'Zine fair', kind: 'workshop', from: '2026-12-13', start: '12:00' };
const T = Object.fromEntries([lodhi, khan, gig, zine].map((t) => [t.id, t]));
const day = (ids, extra = {}) => ({ date: '2026-12-12', stops: ids.map((id, i) => ({ id: `s${i}`, thing: id })), ...extra });

describe('planDay', () => {
  it('leaves just in time, runs stops in your order, and estimates travel', () => {
    const p = planDay(day(['a', 'b', 'c']), (id) => T[id]);
    expect(p.leave).toBe(11 * 60);
    expect(p.stops.map((r) => r.thing.id)).toEqual(['a', 'b', 'c']);
    const legs = p.rows.filter((r) => r.type === 'leg');
    expect(legs.map((r) => r.mode)).toEqual(['walk', 'road']);
    // the gig is pinned at 7 pm: the gap before it is free time, not a shift
    const g = p.stops[2];
    expect(g.start).toBe(19 * 60);
    expect(g.end).toBe(21 * 60);
    expect(p.rows.some((r) => r.type === 'free')).toBe(true);
    expect(g.warnings).toEqual([]);
  });
  it('warns when you would be late, when a place shuts, and when it is not on', () => {
    const p = planDay(day(['c', 'a', 'd'], { leave: '18:30' }), (id) => T[id]);
    expect(p.stops[0].warnings).toEqual([]);
    expect(p.stops[1].warnings[0]).toMatch(/Closed by then/);
    expect(p.stops[2].warnings.some((w) => /Not on this day/.test(w))).toBe(true);
    const late = planDay(day(['a', 'c'], { leave: '18:00' }), (id) => T[id]);
    expect(late.stops[1].warnings[0]).toMatch(/late/);
  });
  it('honours your own times: pinned start, stay and travel', () => {
    const d = day(['a', 'b']);
    d.stops[1] = { ...d.stops[1], at: '15:00', mins: 30, travel: 40 };
    const p = planDay(d, (id) => T[id]);
    const leg = p.rows.filter((r) => r.type === 'leg')[0];
    expect(leg.mins).toBe(40);
    expect(leg.mode).toBe('set');
    expect(p.stops[1].start).toBe(15 * 60);
    expect(p.end).toBe(15 * 60 + 30);
  });
  it('things without a place still sit on the line', () => {
    const p = planDay(day(['a', 'd', 'b']), (id) => T[id]);
    expect(p.rows.filter((r) => r.type === 'leg').map((r) => r.mode)).toEqual(['unknown', 'walk']);
  });
  it('a home pin adds the first leg', () => {
    const p = planDay(day(['a']), (id) => T[id], { home: { lat: 28.55, lng: 77.25 } });
    expect(p.rows[0].fromHome).toBe(true);
    expect(p.leave).toBe(11 * 60 - p.rows[0].mins);
  });
  it('availability and sentences', () => {
    expect(availableOn(zine, '2026-12-13')).toBe(true);
    expect(availableOn(zine, '2026-12-12')).toBe(false);
    expect(availableOn({ to: '2026-12-20' }, '2026-12-19')).toBe(true);
    expect(inWhich(['A', 'B', 'C'])).toBe('In which I go to A, B and C.');
  });
});

describe('geo', () => {
  it('reads coordinates out of map links', () => {
    expect(parseCoords('https://www.google.com/maps/place/X/@28.5933,77.2197,17z')).toEqual({ lat: 28.5933, lng: 77.2197 });
    expect(parseCoords('https://maps.google.com/?q=28.61,77.23')).toEqual({ lat: 28.61, lng: 77.23 });
    expect(parseCoords('28.6, 77.2')).toEqual({ lat: 28.6, lng: 77.2 });
    expect(parseCoords('Lodhi Garden')).toBe(null);
  });
  it('walks short hops and rides the rest', () => {
    expect(travel(lodhi, { lat: 28.5960, lng: 77.2215 }).mode).toBe('walk');
    expect(travel(lodhi, gig).mode).toBe('road');
    expect(travel(lodhi, { title: 'nowhere' })).toBe(null);
  });
  it('builds a directions link', () => {
    const url = gmapsRoute([lodhi, khan, gig], { lat: 28.55, lng: 77.25 });
    expect(url).toContain('origin=28.55%2C77.25');
    expect(url).toContain('destination=28.5245%2C77.1855');
    expect(url).toContain('waypoints=');
  });
});

describe('typing a time', () => {
  it('reads the ways people type times', () => {
    expect(parseTime('19:30')).toBe('19:30');
    expect(parseTime('1930')).toBe('19:30');
    expect(parseTime('7:30pm')).toBe('19:30');
    expect(parseTime('7.30 PM')).toBe('19:30');
    expect(parseTime('730p')).toBe('19:30');
    expect(parseTime('9')).toBe('09:00');
    expect(parseTime('12am')).toBe('00:00');
    expect(parseTime('12pm')).toBe('12:00');
    expect(parseTime('noon')).toBe('12:00');
  });
  it('turns down what is not a time', () => {
    for (const s of ['', '25:00', '7:75', '13pm', 'soon', '193']) expect(parseTime(s)).toBe(null);
  });
});

describe('the time field', () => {
  it('takes four digits at most', () => {
    expect(capDigits('193045')).toBe('1930');
    expect(capDigits('19:305')).toBe('19:30');
    expect(capDigits('7.30pm')).toBe('7.30pm');
    expect(capDigits('7x3')).toBe('73');
  });
});

describe('a Plan B from home', () => {
  const day = { stops: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], branch: { from: FROM_HOME, rejoin: 'c', stops: [{ id: 'x' }] } };
  it('parts before the first stop and stands in for the ones it skips', () => {
    const r = branchRoute(day);
    expect(r.fork).toBe(-1);
    expect(r.stops.map((s) => s.id)).toEqual(['x', 'c']);
    expect(r.skipped.map((s) => s.id)).toEqual(['a', 'b']);
  });
  it('without a rejoin it is a whole other day', () => {
    expect(branchRoute({ ...day, branch: { ...day.branch, rejoin: null } }).stops.map((s) => s.id)).toEqual(['x']);
  });
});
