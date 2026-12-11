import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { kindOf } from '../lib/kinds.js';
import { lineOf, lineStyle } from '../state.js';
import { Ico } from './icons.jsx';

export { lineOf, lineStyle };

/**
 * A small panel pinned under the button that opened it (put both in a
 * .pop-anchor), kept inside the window. Closes on Escape or a tap anywhere else.
 */
export function Popover({ open, onClose, align = 'left', label, class: cls = '', portal = false, children }) {
  const ref = useRef(null);
  const mark = useRef(null); // stands in the anchor when the panel is portalled out
  const anchorOf = () => (portal ? mark.current?.parentElement : ref.current?.parentElement);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const el = ref.current;
      const box = anchorOf();
      if (!el || !box) return;
      const a = box.getBoundingClientRect();
      const M = 10;
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const w = Math.min(el.offsetWidth, vw - 2 * M);
      let x = align === 'right' ? a.right - w : align === 'center' ? a.left + a.width / 2 - w / 2 : a.left;
      x = Math.max(M, Math.min(x, vw - w - M));
      // below the button if it fits, else above it, else wherever there's more room
      const vh = window.innerHeight;
      el.style.maxHeight = 'none';
      const h = el.scrollHeight;
      const below = vh - a.bottom - 8 - M;
      const above = a.top - 8 - M;
      const up = h > below && above > below;
      const room = up ? above : below;
      const hh = Math.min(h, room);
      const y = up ? a.top - 8 - hh : a.bottom + 8;
      el.style.left = `${Math.round(x)}px`;
      el.style.top = `${Math.round(Math.max(M, y))}px`;
      el.style.maxWidth = `${vw - 2 * M}px`;
      el.style.maxHeight = `${Math.round(room)}px`;
      el.style.transformOrigin = up ? 'bottom center' : 'top center';
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, align]);
  useEffect(() => {
    if (!open) return;
    const down = (e) => {
      const box = anchorOf();
      if (box && !box.contains(e.target) && !ref.current?.contains(e.target)) onClose();
    };
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // close just this, not the dialog it sits in
      onClose();
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  if (!open) return null;
  const panel = (
    <div ref={ref} class={`pop pop-${align} ${cls}`} role="dialog" aria-label={label}>
      {children}
    </div>
  );
  // inside a masked or filtered box (the add dialog) a fixed panel gets clipped: lift it out to the page
  if (portal && typeof document !== 'undefined')
    return (
      <>
        <i ref={mark} hidden />
        {createPortal(panel, document.body)}
      </>
    );
  return panel;
}

export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function KindIcon({ thing, kind }) {
  const k = kindOf(thing || { kind });
  return <Ico name={k.icon} title={k.label} />;
}

export function LinePill({ date, children }) {
  const l = lineOf(date);
  return (
    <span class="pill" style={lineStyle(date)}>
      {children || `${l.name} line`}
    </span>
  );
}

// The destination-sign mark: two lines meet at an interchange and run on to a
// buffer stop, one LED per pixel (16 x 11). The same mark as round four's sign.
const G16 = [
  'yyyy............',
  '....y...........',
  '.....y.........k',
  '.......rrr.....k',
  '......r...r....k',
  '......r...rkkkkk',
  '......r...r....k',
  '.......rrr.....k',
  '.....b.........k',
  '....b...........',
  'bbbb............',
];
const MARK = (() => {
  const p = 4;
  const r = p * 0.4;
  const lit = [];
  const ring = [];
  const off = [];
  G16.forEach((row, j) => [...row].forEach((ch, i) => (ch === '.' ? off : ch === 'r' ? ring : lit).push([i, j])));
  const d = (cells) => cells.map(([i, j]) => `M${((i + 0.5) * p - r).toFixed(2)} ${((j + 0.5) * p).toFixed(2)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join('');
  return { off: d(off), lit: d(lit), ring: d(ring) };
})();

export function Mark() {
  return (
    <svg class="mark" viewBox="0 0 64 44" aria-hidden="true">
      <path class="mk-off" d={MARK.off} />
      <path class="mk-lit" d={MARK.lit} />
      <path class="mk-ring" d={MARK.ring} />
    </svg>
  );
}

/** Text that flips in one character at a time, like a destination sign. */
export function Flap({ text, lang = 'en', class: cls = '' }) {
  const parts = lang === 'hi' ? text.split(/(\s+)/) : [...text];
  return (
    <span class={`flap-t ${cls}`} lang={lang} key={text}>
      {reduced()
        ? text
        : parts.map((ch, i) => (
            <span class="fl" style={{ '--i': i }} key={i}>
              {ch}
            </span>
          ))}
    </span>
  );
}

/**
 * The points lever. Pull it and the arm swings over with a snap, the base
 * gives a little jolt, and then `onThrow` runs (the plans swap).
 */
export function Lever({ on, onThrow, label, sub, mini = false }) {
  const [busy, setBusy] = useState(false);
  const t = useRef();
  useEffect(() => () => clearTimeout(t.current), []);
  const pull = () => {
    if (busy) return;
    if (reduced()) return onThrow();
    setBusy(true);
    t.current = setTimeout(() => {
      onThrow();
      setBusy(false);
    }, 420);
  };
  const thrown = busy ? !on : on;
  return (
    <button
      class={`lever ${mini ? 'mini' : ''} ${thrown ? 'thrown' : ''} ${busy ? 'moving' : ''}`}
      onClick={pull}
      aria-pressed={on}
      aria-label={`${label}: switch plans`}
      title={mini ? `${label}${sub ? ` (${sub})` : ''}. Switch plans` : undefined}
    >
      <svg viewBox="0 0 44 40" aria-hidden="true">
        <path class="lv-quad" d="M6 30a16 16 0 0 1 32 0" />
        <path class="lv-notch" d="M8.5 21.5l2.2 1.6M35.5 21.5l-2.2 1.6" />
        <g class="lv-arm">
          <path d="M22 31V9" />
          <circle cx="22" cy="8" r="4.2" />
        </g>
        <rect class="lv-base" x="10" y="29" width="24" height="7" rx="2" />
      </svg>
      {!mini && (
        <span class="lv-t">
          <b>{label}</b>
          {sub && <small>{sub}</small>}
        </span>
      )}
    </button>
  );
}

/** A taped-on note while demo data is showing. */
export function DemoNote({ hasDemo, onClear }) {
  if (!hasDemo) return null;
  return (
    <aside class="demo-note">
      <span>
        <b>These are demo plans</b>, to show how a weekend looks. Clear them when you’re ready to plan your own; anything you add or edit stays.
      </span>
      <button class="key" onClick={onClear}>
        Clear demo
      </button>
    </aside>
  );
}
