// Place station labels so they don't sit on each other, on stations, or on
// the lines. Each label tries a few spots around its station and takes the
// one that overlaps least; earlier labels win. Plain numbers in and out.

// spots around a station; the ones above and below clear a side label at the same height
const SPOTS = {
  right: (x, y, w, h) => [x + 13, y - h / 2],
  left: (x, y, w, h) => [x - 13 - w, y - h / 2],
  below: (x, y, w) => [x - w / 2, y + 17],
  above: (x, y, w, h) => [x - w / 2, y - 17 - h],
  'right-up': (x, y, w, h) => [x + 6, y - 17 - h],
  'right-down': (x, y) => [x + 6, y + 17],
  'left-up': (x, y, w, h) => [x - 6 - w, y - 17 - h],
  'left-down': (x, y, w) => [x - 6 - w, y + 17],
};
const ORDER = ['right', 'left', 'below', 'above', 'right-up', 'right-down', 'left-up', 'left-down'];

const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** A rough width for a line of text at a font size, by character count. */
export const textWidth = (s, px, k = 0.5) => (s ? s.length * px * k : 0);

/**
 * items: [{ id, x, y, w, h, prefer? }] in priority order.
 * obstacles: boxes [x0, y0, x1, y1] the labels should keep off.
 * Returns Map id -> { x, y, box } where (x, y) is the label's top-left.
 */
export function placeLabels(items, obstacles, W, H) {
  const placed = [];
  const out = new Map();
  for (const it of items) {
    const order = it.prefer ? [it.prefer, ...ORDER.filter((s) => s !== it.prefer)] : ORDER;
    let best = null;
    order.forEach((name, rank) => {
      const [bx, by] = SPOTS[name](it.x, it.y, it.w, it.h);
      const box = [bx, by, bx + it.w, by + it.h];
      let score = rank * 6;
      for (const p of placed) score += overlap(box, p) * 6;
      for (const o of obstacles) score += overlap(box, o);
      const inside = Math.max(0, Math.min(box[2], W) - Math.max(box[0], 0)) * Math.max(0, Math.min(box[3], H) - Math.max(box[1], 0));
      score += (it.w * it.h - inside) * 3;
      if (!best || score < best.score) best = { score, x: bx, y: by, box };
    });
    placed.push(best.box);
    out.set(it.id, best);
  }
  return out;
}
