import { describe, expect, it } from 'vitest';
import { planDay, branchRoute } from './timeline.js';
import { buildModel, layoutBranches, layoutSchematic, legPoints, elbow, resample, HOME_KEY, CELL } from './diagram.js';

const home = { lat: 28.6045, lng: 77.2894, name: 'Mayur Vihar Phase 1' };
const T = {
  a: { id: 'a', title: 'Lodhi Garden', kind: 'space', lat: 28.5931, lng: 77.2197 },
  b: { id: 'b', title: 'Khan Market', kind: 'food', lat: 28.6003, lng: 77.2270 },
  c: { id: 'c', title: 'India Habitat Centre', kind: 'event', lat: 28.5893, lng: 77.2253 },
  d: { id: 'd', title: 'Triveni', kind: 'space', lat: 28.6273, lng: 77.2346 },
  x: { id: 'x', title: 'No pin yet', kind: 'other' },
};
const get = (id) => T[id];
const day = {
  date: '2026-12-12',
  stops: [
    { id: 's1', thing: 'a' },
    { id: 's2', thing: 'b' },
    { id: 's3', thing: 'x' },
    { id: 's4', thing: 'c' },
  ],
  branch: { name: 'If it rains', from: 's1', rejoin: 's4', stops: [{ id: 'b1', thing: 'd' }] },
};

function plansFor(d) {
  const p = planDay(d, get, { home });
  const route = branchRoute(d);
  const alt = planDay({ ...d, stops: route.stops }, get, { home });
  const a = alt.rows.findIndex((r) => r.type === 'stop' && r.stop.id === 's1');
  const z = alt.rows.findIndex((r) => r.type === 'stop' && r.stop.id === 's4');
  p.branch = { rows: alt.rows.slice(a + 1, z), forkStop: p.stops[0], mainRejoin: p.stops[3], plan: alt };
  return { [d.date]: p };
}

describe('map diagram', () => {
  const plans = plansFor(day);
  const m = buildModel({ dates: [day.date], plans, home, wishlist: [T.d, T.x] });

  it('joins home and the located stops, with Plan B forking off and rejoining', () => {
    expect(m.nodes.filter((n) => n.kind === 'stop').map((n) => n.key)).toEqual(['2026-12-12|m|s1', '2026-12-12|m|s2', '2026-12-12|m|s4', '2026-12-12|b|b1']);
    expect(m.unpinned.map((t) => t.id)).toEqual(['x']);
    expect(m.legs.map((l) => [l.a, l.b, l.lane])).toEqual([
      [HOME_KEY, '2026-12-12|m|s1', 'm'],
      ['2026-12-12|m|s1', '2026-12-12|m|s2', 'm'],
      ['2026-12-12|m|s2', '2026-12-12|m|s4', 'm'],
      ['2026-12-12|m|s1', '2026-12-12|b|b1', 'b'],
      ['2026-12-12|b|b1', '2026-12-12|m|s4', 'b'],
    ]);
    expect(m.nodes.filter((n) => n.kind === 'wish').map((n) => n.thing.id)).toEqual(['d']); // no pin, no place on the map
  });

  it('lays out branches: one row per day, Plan B beside it, room before the rejoin', () => {
    const L = layoutBranches(m);
    const [, y1] = L.pos.get('2026-12-12|m|s1');
    const [bx, by] = L.pos.get('2026-12-12|b|b1');
    const [rx] = L.pos.get('2026-12-12|m|s4');
    expect(L.pos.get(HOME_KEY)).toEqual([0, 0]);
    expect(by).not.toBe(y1);
    expect(bx).toBeLessThan(rx);
    expect(L.siding?.label).toBe('Wishlist');
  });

  it('lays out a schematic on 45-degree steps, one cell per place', () => {
    const L = layoutSchematic(m);
    const pts = [...L.pos.entries()].filter(([k]) => !k.startsWith('wish'));
    const cells = new Set(pts.map(([, p]) => p.join()));
    expect(cells.size).toBe(pts.length);
    for (const [, [x, y]] of pts) {
      expect(Math.abs(x % CELL)).toBe(0);
      expect(Math.abs(y % CELL)).toBe(0);
    }
  });

  it('keeps the schematic roughly where things are, with the metro bent the same way', () => {
    const geo = new Map(m.nodes.map((n) => [n.key, n.geo]));
    const L = layoutSchematic(m, { lines: [{ colour: '#f00', path: [[77.2, 28.6], [77.3, 28.6]] }] });
    const keys = [...L.pos.keys()].filter((k) => k !== HOME_KEY);
    for (const a of keys)
      for (const b of keys) {
        const [ga, gb] = [geo.get(a), geo.get(b)];
        if (ga.lng - gb.lng > 0.02) expect(L.pos.get(a)[0]).toBeGreaterThanOrEqual(L.pos.get(b)[0]); // east stays east
      }
    expect(L.underlay[0].color).toBe('#f00');
    expect(L.underlay[0].pts[0][0]).toBeLessThan(L.underlay[0].pts[1][0]);
  });

  it('bends a leg the way that keeps clear of other stations', () => {
    const plain = legPoints([0, 0], [3 * CELL, CELL], 'octi', 32);
    const around = legPoints([0, 0], [3 * CELL, CELL], 'octi', 32, [[CELL, CELL]]);
    const near = (pts) => Math.min(...pts.map((q) => Math.hypot(q[0] - CELL, q[1] - CELL)));
    expect(near(around)).toBeGreaterThan(near(plain));
  });

  it('draws legs as octilinear elbows or git-style curves, all the same length in points', () => {
    expect(elbow([0, 0], [3, 1])).toEqual([1, 1]);
    expect(elbow([0, 0], [2, 2])).toBeNull();
    const o = legPoints([0, 0], [3, 1], 'octi', 9);
    expect(o).toHaveLength(9);
    expect(o[0]).toEqual([0, 0]);
    expect(o.at(-1)).toEqual([3, 1]);
    const g = legPoints([0, 0], [100, 50], 'git', 9);
    expect(g[1][1]).toBeLessThan(5); // leaves level, like a git branch
    expect(resample([[0, 0], [10, 0]], 3)).toEqual([[0, 0], [5, 0], [10, 0]]);
  });
});
