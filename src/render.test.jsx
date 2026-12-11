import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'preact-render-to-string';

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
});
vi.mock('maplibre-gl', () => ({ Map: class {}, Marker: class {}, NavigationControl: class {}, LngLatBounds: class {}, setWorkerUrl: () => {} }));
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?url', () => ({ default: '' }));
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));

describe('app', async () => {
  const S = await import('./state.js');
  const { App } = await import('./App.jsx');
  S.today.value = '2026-12-10';

  it('seeds demo plans on the first visit, and clears them back to empty', () => {
    expect(S.hasDemo.value).toBe(true);
    let html = renderToString(<App />);
    expect(html).toContain('These are demo plans');
    expect(html).toContain('Morning walk, Lodhi Garden');
    expect(html).not.toContain('In which I go to');
    expect(html).toContain('Back to one line'); // the demo Saturday splits up, and can join up again
    expect(html).not.toContain('NaN');
    S.setSettings({ linesLayout: 'rows' });
    expect(renderToString(<App />)).not.toContain('NaN');
    S.setSettings({ linesLayout: 'columns' });
    for (const w of S.weekends.value.slice(0, 3)) {
      S.pickedWeekend.value = w;
      S.view.value = 'map';
      expect(renderToString(<App />)).not.toContain('NaN');
      S.view.value = 'lines';
      expect(renderToString(<App />)).not.toContain('NaN');
    }
    S.pickedWeekend.value = null;
    expect(html).toContain('github.com/thelastCube');
    S.view.value = 'itinerary';
    expect(renderToString(<App />)).toContain('Missed the train');
    S.view.value = 'map';
    expect(renderToString(<App />)).toContain('Leg times');
    S.view.value = 'lines';

    S.clearDemo();
    expect(S.things.value).toEqual({});
    expect(S.days.value).toEqual({});
    expect(S.extraDays.value).toEqual([]);
    S.toast.value.action.run(); // undo brings it all back
    expect(S.hasDemo.value).toBe(true);
    S.clearDemo();
    html = renderToString(<App />);
    expect(html).not.toContain('These are demo plans');
    expect(html).toContain('This weekend');
    expect(html).toContain('Add another day'); // the nearest free day, on a line of a random colour
    expect(html).toContain('Pick which day');
    expect(html).toContain('Nothing on the Yellow line yet');
    expect(html).toContain('Nothing on the Violet line yet');
    expect(html).toContain('No trains yet');
  });

  it('things go from the wishlist onto a line, in time order', () => {
    const a = S.saveThing({ title: 'Sunder Nursery', kind: 'space', lat: 28.5934, lng: 77.2441, start: '07:00', end: '18:00' });
    const b = S.saveThing({ title: 'Qawwali night', kind: 'event', lat: 28.5916, lng: 77.2421, from: '2026-12-12', start: '18:30' });
    const c = S.saveThing({ title: 'Block printing', kind: 'workshop', from: '2026-12-13', start: '11:00', end: '14:00' });
    S.view.value = 'itinerary';
    let html = renderToString(<App />);
    expect(html).toContain('Itinerary');
    expect(html).toContain('Works this weekend');
    expect(html).toContain('Whenever');

    S.board(b, '2026-12-12');
    S.board(a, '2026-12-12');
    S.board(c, '2026-12-13');
    expect(S.days.value['2026-12-12'].stops.map((s) => s.thing)).toEqual([b, a]); // appended after the fixed-time one
    S.moveStop('2026-12-12', S.days.value['2026-12-12'].stops[1].id, -1);
    expect(S.days.value['2026-12-12'].stops.map((s) => s.thing)).toEqual([a, b]);
    expect(S.platform.value).toHaveLength(0);

    S.view.value = 'lines';
    html = renderToString(<App />);
    expect(html).toContain('Sunder Nursery');
    expect(html).not.toContain('In which I go to');
    expect(html).toContain('to spare');
    expect(html).toContain('Directions ↗');
    expect(html).toContain('Next stop');
    S.setSettings({ linesLayout: 'rows' });
    expect(renderToString(<App />)).toContain('class="strip');
    S.setSettings({ linesLayout: 'columns' });

    S.sheet.value = { type: 'stop', date: '2026-12-12', stopId: S.days.value['2026-12-12'].stops[1].id };
    html = renderToString(<App />);
    expect(html).toContain('Punch ticket');
    expect(html).toContain('Getting here');
    expect(html).toContain('Get there');
    expect(html).toContain('Side by side');
    S.sheet.value = { type: 'add', date: '2026-12-13' };
    expect(renderToString(<App />)).toContain('Already on another line');
    S.sheet.value = { type: 'thing', draft: S.things.value[c] };
    expect(renderToString(<App />)).toContain('Block printing');
    S.sheet.value = null;
  });

  it('undo brings back a deleted thing and its place on the line', () => {
    const id = Object.values(S.things.value).find((t) => t.title === 'Qawwali night').id;
    S.deleteThing(id);
    expect(S.things.value[id]).toBeUndefined();
    expect(S.days.value['2026-12-12'].stops.some((s) => s.thing === id)).toBe(false);
    S.toast.value.action.run();
    expect(S.things.value[id]).toBeTruthy();
    expect(S.days.value['2026-12-12'].stops.some((s) => s.thing === id)).toBe(true);
  });

  it('a thing rides several days, and stops run side by side and back', () => {
    const c = Object.values(S.things.value).find((t) => t.title === 'Block printing').id;
    S.board(c, '2026-12-12');
    expect(S.placement.value.get(c).map((x) => x.date)).toEqual(['2026-12-12', '2026-12-13']);
    S.view.value = 'itinerary';
    expect(renderToString(<App />)).toContain('Already riding');
    S.view.value = 'lines';
    const D = '2026-12-12';
    const ids = () => S.days.value[D].stops.map((x) => x.id);
    const [a, b, k] = ids(); // Sunder Nursery, Block printing (11 am), Qawwali night (6:30 pm)
    const shape = () => S.days.value[D].stops.map((x) => (x.split ? `${x.id}:${x.path}` : x.id));
    // the block printing beside the nursery, meeting at the qawwali
    S.placeStop(D, b, a, 'beside');
    expect(shape()).toEqual([`${a}:0`, `${b}:1`, k]);
    expect(S.plans.value[D].stops.find((r) => r.stop.id === k).met).toBe(true);
    let html = renderToString(<App />);
    expect(html).toContain('Back to one line');
    S.sheet.value = { type: 'stop', date: D, stopId: b };
    html = renderToString(<App />);
    expect(html).toContain('Path B of 2');
    expect(html).toContain('The paths meet at Qawwali night');
    S.sheet.value = null;
    // the meeting stop joins path A, then the split runs on to home
    S.placeStop(D, k, a, 'after');
    expect(shape()).toEqual([`${a}:0`, `${k}:0`, `${b}:1`]);
    expect(S.canMove(D, k, -1)).toBe(true);
    S.moveStop(D, k, -1);
    expect(shape()).toEqual([`${k}:0`, `${a}:0`, `${b}:1`]);
    S.toPath(D, k, 2); // a path of its own
    expect(S.plans.value[D].rows.find((r) => r.type === 'split').paths).toHaveLength(3);
    S.toLine(D, k);
    expect(shape()).toEqual([`${a}:0`, `${b}:1`, k]);
    // adding straight onto a path, and beside a stop
    const z = S.saveThing({ title: 'Chai stop', kind: 'food' });
    S.board(z, D, { onto: { split: S.days.value[D].stops[0].split, path: 1 } });
    expect(shape()).toEqual([`${a}:0`, `${b}:1`, `${S.days.value[D].stops[2].id}:1`, k]);
    S.deleteThing(z);
    S.unsplit(D, S.days.value[D].stops[0].split);
    expect(shape()).toEqual([a, b, k]);
    S.toast.value.action.run(); // undo
    expect(shape()).toEqual([`${a}:0`, `${b}:1`, k]);
    S.unsplit(D, S.days.value[D].stops[0].split);
    S.removeStop(D, k);
    expect(shape()).toEqual([a, b]);
  });

  it('any free day, the map view, punching and the board sheet', () => {
    S.addDay('2026-12-11');
    expect(S.weekendDates.value).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
    S.view.value = 'map';
    let html = renderToString(<App />);
    expect(html).toContain('Whole weekend');
    const id = Object.values(S.things.value).find((t) => t.title === 'Sunder Nursery').id;
    S.setVisited(id, true);
    S.unboard(id);
    S.sheet.value = { type: 'board', thingId: id };
    html = renderToString(<App />);
    expect(html).toContain('Which line?');
    expect(html).toContain('Orange'); // Friday's line
    S.setDayColor('2026-12-11', 'aqua');
    expect(S.lineOf('2026-12-11').name).toBe('Aqua');
    S.sheet.value = { type: 'weekends' };
    expect(renderToString(<App />)).toContain('Pick a weekend');
    S.sheet.value = { type: 'menu' };
    html = renderToString(<App />);
    expect(html).toContain('Mayur Vihar Phase 1');
    expect(html).toContain('Icon only');
    expect(html).toContain('Big Shoulders');
    expect(html).toContain('Space Mono');
    expect(html).toContain('Michroma (wide)');
    const back = JSON.parse(S.exportJson());
    expect(Object.keys(back.things)).toHaveLength(3);
  });
});
