import { describe, expect, it } from 'vitest';
import { placeLabels } from './labels.js';

const hits = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

describe('label placement', () => {
  it('keeps two labels for stations side by side from landing on each other', () => {
    const items = [
      { id: 'a', x: 100, y: 100, w: 120, h: 30, prefer: 'right' },
      { id: 'b', x: 160, y: 100, w: 120, h: 30, prefer: 'right' },
    ];
    const out = placeLabels(items, [], 600, 400);
    expect(hits(out.get('a').box, out.get('b').box)).toBe(false);
  });

  it('moves off a line in the way, and stays on screen', () => {
    const line = [];
    for (let x = 100; x < 400; x += 6) line.push([x - 3, 97, x + 3, 103]);
    const out = placeLabels([{ id: 'a', x: 100, y: 100, w: 120, h: 30, prefer: 'right' }], line, 600, 400);
    const box = out.get('a').box;
    expect(line.some((o) => hits(box, o))).toBe(false);
    const edge = placeLabels([{ id: 'e', x: 590, y: 100, w: 120, h: 30, prefer: 'right' }], [], 600, 400).get('e').box;
    expect(edge[2]).toBeLessThanOrEqual(600);
  });
});
