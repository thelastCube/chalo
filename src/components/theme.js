import { settings, setSettings } from '../state.js';
import { reduced } from './bits.jsx';

export const THEMES = ['day', 'night', 'crt'];
export const THEME_LABEL = { day: 'Day', night: 'Night', crt: 'CRT' };
const META = { day: '#f4f2ee', night: '#0f1113', crt: '#070401' };

export function paintTheme(t) {
  const el = document.documentElement;
  el.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', META[t] || META.day);
}

// angle of a falling slat over normalised time u: gravity, then a small bounce
function slatTheta(u) {
  if (u <= 0) return 0;
  if (u >= 1) return Math.PI;
  if (u < 0.74) return Math.PI * (u / 0.74) ** 2;
  return Math.PI - 0.13 * Math.PI * Math.sin((Math.PI * (u - 0.74)) / 0.26);
}

let busy = false;

/**
 * Change theme like a departure board: the new look drops in slat by slat
 * (the blinds from poster C) while the header panel flips over on its own.
 */
export function setTheme(to) {
  const from = settings.peek().theme;
  if (to === from || busy) return;
  if (typeof document === 'undefined' || !document.startViewTransition || reduced()) {
    setSettings({ theme: to });
    paintTheme(to);
    return;
  }
  busy = true;
  const W = innerWidth;
  const H = innerHeight;
  const N = Math.max(8, Math.min(18, Math.round(H / 62)));
  const sh = H / N;
  const DUR = 330;
  const STAG = 46;
  const TOTAL = DUR + STAG * (N - 1);
  let fx;
  let seams;
  const vt = document.startViewTransition(() => {
    setSettings({ theme: to });
    paintTheme(to);
    fx = document.createElement('div');
    fx.className = 'vt-fx';
    seams = document.createElement('div');
    seams.className = 'vt-seams';
    seams.style.backgroundImage = `repeating-linear-gradient(to bottom, rgba(0,0,0,.5) 0 1px, rgba(255,255,255,.14) 1px 2px, transparent 2px ${sh / 2}px, rgba(0,0,0,.22) ${sh / 2}px ${sh / 2 + 1}px, transparent ${sh / 2 + 1}px ${sh}px)`;
    document.body.append(fx, seams);
  });
  vt.ready
    .then(() => {
      const frames = 44;
      const kNew = [];
      const kFx = [];
      const f = (n) => n.toFixed(1);
      const poly = (rects) => `polygon(${rects.map(([a, b]) => `0px ${f(a)}px, ${W}px ${f(a)}px, ${W}px ${f(b)}px, 0px ${f(b)}px`).join(', ')})`;
      for (let fr = 0; fr <= frames; fr++) {
        const t = (fr / frames) * TOTAL;
        const rn = [];
        const rf = [];
        for (let i = 0; i < N; i++) {
          const top = i * sh;
          const th = slatTheta((t - i * STAG) / DUR);
          const front = top + (sh * (1 - Math.cos(th))) / 2;
          const hinge = top + sh / 2;
          rn.push([top, th >= Math.PI ? top + sh + 1 : front]);
          rf.push(th > 0 && th < Math.PI ? [Math.min(front, hinge), Math.max(front, hinge)] : [top, top]);
        }
        kNew.push({ clipPath: poly(rn), offset: fr / frames });
        kFx.push({ clipPath: poly(rf), offset: fr / frames });
      }
      const opt = (p) => ({ duration: TOTAL, easing: 'linear', fill: 'both', pseudoElement: p });
      const root = document.documentElement;
      root.animate(kNew, opt('::view-transition-new(root)'));
      root.animate(kFx, opt('::view-transition-new(vtfx)'));
      root.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.86 }, { opacity: 0 }], opt('::view-transition-new(vtseams)'));
    })
    .catch(() => {});
  vt.finished.finally(() => {
    fx?.remove();
    seams?.remove();
    busy = false;
  });
}
