import { describe, expect, it, vi } from 'vitest';
import { buildDemo } from './demo.js';
import { planDay, FROM_HOME } from './timeline.js';
import { weekendOf } from './dates.js';

describe('demo data', () => {
  it('lands on the coming weekends, whatever today is', () => {
    for (const today of ['2026-12-10', '2026-12-12', '2026-12-13', '2026-12-14']) {
      const d = buildDemo(today);
      const dates = Object.keys(d.days).sort();
      expect(dates[0] >= today).toBe(true);
      expect(new Set(dates.map(weekendOf)).size).toBe(3);
      for (const day of Object.values(d.days)) for (const s of [...day.stops, ...(day.branch?.stops || [])]) expect(d.things[s.thing]?.demo).toBe(true);
    }
  });
  it('shows every kind of Plan B', () => {
    const bs = Object.values(buildDemo('2026-12-10').days)
      .map((d) => d.branch)
      .filter(Boolean);
    expect(bs.some((b) => b.stops.length === 0)).toBe(true); // a shortcut
    expect(bs.some((b) => !b.rejoin)).toBe(true); // never comes back
    expect(bs.some((b) => b.flipped)).toBe(true); // already switched
    expect(bs.some((b) => b.stops.length > 1)).toBe(true); // the long way round
    expect(bs.some((b) => b.from === FROM_HOME)).toBe(true); // two ways out of the door
  });
  it('plans without warnings, so it shows the app at its best', () => {
    const d = buildDemo('2026-12-10');
    for (const [date, day] of Object.entries(d.days)) {
      const p = planDay({ ...day, date }, (id) => d.things[id]);
      expect(p.warnings, date).toBe(0);
    }
  });
});

describe('clearing the demo keeps your own things', async () => {
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  });
  vi.resetModules();
  const S = await import('../state.js');

  it('removes demo things, stops and days, but not yours or ones you edited', () => {
    expect(S.hasDemo.value).toBe(true);
    const sat = S.demoMeta.value.days.sort()[0];
    const mine = S.saveThing({ title: 'My own gig', kind: 'event', from: sat, start: '21:30' });
    S.board(mine, sat);
    const edited = S.saveThing({ ...S.things.value['demo-knma'], notes: 'going with Ria' });
    S.clearDemo();
    expect(Object.keys(S.things.value).sort()).toEqual([edited, mine].sort());
    expect(S.days.value[sat].stops.map((s) => s.thing)).toEqual([mine]);
    expect(S.extraDays.value).toEqual([]);
    expect(S.demoMeta.value).toBe(null);
  });
});
