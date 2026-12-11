import { describe, expect, it } from 'vitest';
import { planDay } from './timeline.js';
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
// Lodhi, then Khan Market beside Triveni (with an unpinned stop on A), meeting at the IHC
const day = {
  date: '2026-12-12',
  stops: [
    { id: 's1', thing: 'a' },
    { id: 's2', thing: 'b', split: 'x', path: 0 },
    { id: 's3', thing: 'x', split: 'x', path: 0 },
    { id: 'b1', thing: 'd', split: 'x', path: 1 },
    { id: 's4', thing: 'c' },
  ],
};

describe('map diagram', () => {
  const plans = { [day.date]: planDay(day, get, { home }) };
  const m = buildModel({ dates: [day.date], plans, home, wishlist: [T.d, T.x] });
  const K = (id) => `2026-12-12|${id}`;

  it('joins home and the located stops, the paths of a split each leaving and meeting the line', () => {
    expect(m.nodes.filter((n) => n.kind === 'stop').map((n) => n.key)).toEqual([K('s1'), K('s2'), K('b1'), K('s4')]);
    expect(m.unpinned.map((t) => t.id)).toEqual(['x']);
    expect(m.legs.filter((l) => !l.back).map((l) => [l.a, l.b])).toEqual([
      [HOME_KEY, K('s1')],
      [K('s1'), K('s2')],
      [K('s1'), K('b1')],
      [K('s2'), K('s4')],
      [K('b1'), K('s4')],
    ]);
    expect(m.legs.filter((l) => l.back).map((l) => [l.a, l.b])).toEqual([[K('s4'), HOME_KEY]]);
    expect(m.shapes.get(day.date)).toEqual([K('s1'), { paths: [[K('s2')], [K('b1')]] }, K('s4')]);
    expect(m.nodes.filter((n) => n.kind === 'wish').map((n) => n.thing.id)).toEqual(['d']); // no pin, no place on the map
  });

  it('lays out branches: one row per day, path B beside path A, the meeting stop after both', () => {
    const L = layoutBranches(m);
    const [ax, ay] = L.pos.get(K('s2'));
    const [bx, by] = L.pos.get(K('b1'));
    const [rx, ry] = L.pos.get(K('s4'));
    expect(L.pos.get(HOME_KEY)).toEqual([0, 0]);
    expect(bx).toBe(ax);
    expect(by).not.toBe(ay);
    expect(ry).toBe(ay);
    expect(rx).toBeGreaterThan(bx);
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
