// What a thing is. `fixed` kinds start at their time; the others are open
// between their times (opening hours).
export const KINDS = {
  event: { label: 'Event', icon: 'event', fixed: true, mins: 120 },
  workshop: { label: 'Workshop', icon: 'workshop', fixed: true, mins: 150 },
  space: { label: 'Space', icon: 'space', fixed: false, mins: 90 },
  food: { label: 'Food', icon: 'food', fixed: false, mins: 60 },
  other: { label: 'Other', icon: 'other', fixed: false, mins: 60 },
};
export const kindOf = (t) => KINDS[t?.kind] || KINDS.other;

// Colours you can give a day, after Delhi Metro's lines. Red is kept for
// warnings ("you'd be late"), so no day runs red.
export const PALETTE = {
  yellow: { name: 'Yellow', color: '#e5a50a', on: '#1b1a17' },
  violet: { name: 'Violet', color: '#7b4bb3', on: '#ffffff' },
  blue: { name: 'Blue', color: '#2b63d9', on: '#ffffff' },
  green: { name: 'Green', color: '#1e8e55', on: '#ffffff' },
  orange: { name: 'Orange', color: '#e2742a', on: '#ffffff' },
  pink: { name: 'Pink', color: '#e0609a', on: '#1b1a17' },
  magenta: { name: 'Magenta', color: '#b0307f', on: '#ffffff' },
  aqua: { name: 'Aqua', color: '#0f9aa0', on: '#ffffff' },
  grey: { name: 'Grey', color: '#7d848c', on: '#ffffff' },
};

// The line each weekday runs by default (0 = Sunday).
export const DEFAULT_LINE = { 6: 'yellow', 0: 'violet', 5: 'orange', 1: 'green', 2: 'pink', 3: 'aqua', 4: 'magenta' };
