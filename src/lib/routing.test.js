import { describe, expect, it } from 'vitest';
import data from '../../data/metro.json';
import { loadMetro, metroRoute, nearStations } from './metro.js';
import { legOptions, pickLeg, routeKey, metroText, legResolver } from './legs.js';
import { planDay } from './timeline.js';

loadMetro(data);
const P = {
  khan: { lat: 28.6002, lng: 77.227 },
  chandni: { lat: 28.6562, lng: 77.23 },
  lodhi: { lat: 28.5931, lng: 77.2197 },
  haat: { lat: 28.5733, lng: 77.2088 },
  noida18: { lat: 28.5708, lng: 77.3261 },
  farm: { lat: 28.42, lng: 77.42 }, // nowhere near a station
};

describe('the metro network', () => {
  it('has the main lines and real interchanges', () => {
    const names = new Set(data.lines.map((l) => l.name));
    for (const n of ['Yellow Line', 'Blue Line', 'Violet Line', 'Pink Line', 'Magenta Line', 'Airport Express Line']) expect(names.has(n), n).toBe(true);
    const onLines = (name) => data.lines.filter((l) => l.stops.some((i) => data.stations[i][0] === name)).length;
    for (const x of ['Rajiv Chowk', 'Kashmere Gate', 'Central Secretariat', 'Hauz Khas']) expect(onLines(x), x).toBeGreaterThan(1);
  });

  it('routes with changes, along the track', () => {
    const r = metroRoute(P.khan, P.chandni);
    expect(r.rides.map((x) => x.line)).toEqual(['Violet Line', 'Yellow Line']);
    expect(r.rides[1].to.name).toBe('Chandni Chowk');
    expect(r.changes).toBe(1);
    expect(r.mins).toBeGreaterThan(25);
    expect(r.mins).toBeLessThan(60);
    for (const ride of r.rides) expect(ride.path.length).toBeGreaterThan(1);
    expect(metroText(r)).toBe('Violet → Yellow · Khan Market → Chandni Chowk · 1 change');
  });

  it('gives up when a place is far from any station', () => {
    expect(nearStations(P.farm)).toEqual([]);
    expect(metroRoute(P.farm, P.khan)).toBe(null);
  });
});

describe('choosing a leg', () => {
  it('walks short hops, takes the metro when it is not much slower, else the road', () => {
    expect(pickLeg(legOptions(P.lodhi, P.khan)).mode).toBe('walk');
    const far = legOptions(P.haat, P.noida18);
    expect(far.metro).toBeTruthy();
    const auto = pickLeg(far);
    expect(auto.mode).toBe(far.metro.mins <= far.road.mins * 1.2 ? 'metro' : 'road');
    expect(pickLeg(far, 'road').mode).toBe('road');
    expect(pickLeg(far, 'walk').mins).toBeGreaterThan(60);
  });

  it('uses fetched routes over estimates', () => {
    const cache = { [routeKey('car', P.haat, P.noida18)]: { secs: 1200, km: 14.2, path: [[77.2, 28.57], [77.32, 28.57]] } };
    const road = legOptions(P.haat, P.noida18, cache).road;
    expect(road.exact).toBe(true);
    expect(road.mins).toBe(40); // 20 min free-flow x1.6 + 8, to the next 5
    expect(road.path).toHaveLength(2);
  });

  it('flows into the day plan, with your choice per stop', () => {
    const T = { a: { id: 'a', title: 'A', kind: 'space', ...P.khan }, b: { id: 'b', title: 'B', kind: 'space', ...P.chandni } };
    const leg = legResolver({}, 1);
    const day = { date: '2026-12-12', stops: [{ id: 's1', thing: 'a' }, { id: 's2', thing: 'b', via: 'metro' }] };
    const p = planDay(day, (id) => T[id], { leg });
    const l = p.rows.find((r) => r.type === 'leg');
    expect(l.mode).toBe('metro');
    expect(l.leg.metro.rides).toHaveLength(2);
    day.stops[1].via = 'road';
    expect(planDay(day, (id) => T[id], { leg }).rows.find((r) => r.type === 'leg').mode).toBe('road');
  });
});
