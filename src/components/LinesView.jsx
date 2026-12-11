import { useCallback, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { batch } from '@preact/signals';
import {
  weekendDates, plans, days, today, extraDays, sheet, patchDay, removeDay, addDay, view, mapDay, say, weekend, weekends, settings, setSettings,
  hasDemo, clearDemo, lineOf, lineStyle, setDayColor, pickedWeekend, placeStop, unsplit,
} from '../state.js';
import { fmtDayLong, fmtDay, fmtTime, fmtDur, toHHMM, weekendLabel, dow, addDays, weekendDays, weekendOf, parse } from '../lib/dates.js';
import { gmapsRoute } from '../lib/geo.js';
import { metroText } from '../lib/legs.js';
import { dayText } from '../lib/share.js';
import { PALETTE, DEFAULT_LINE } from '../lib/kinds.js';
import { DemoNote, Popover } from './bits.jsx';
import { pathName, planLanes } from '../lib/timeline.js';
import { Ico, MODE_ICON } from './icons.jsx';

const selId = () => (sheet.value?.type === 'stop' ? sheet.value.stopId : null);
const openStop = (date, stopId) => (sheet.value = { type: 'stop', date, stopId });

export function LinesView() {
  const layout = settings.value.linesLayout === 'rows' ? 'rows' : 'columns';
  const ds = weekendDates.value;
  return (
    <section class={`lines-view ${layout}`}>
      <div class="lines-bar">
        <Summary />
        <div class="keys seg" role="radiogroup" aria-label="Layout">
          <button class="key sq" role="radio" aria-checked={layout === 'columns'} onClick={() => setSettings({ linesLayout: 'columns' })} title="Days side by side" aria-label="Days side by side">
            <Ico name="lines" />
          </button>
          <button class="key sq" role="radio" aria-checked={layout === 'rows'} onClick={() => setSettings({ linesLayout: 'rows' })} title="Days stacked" aria-label="Days stacked">
            <Ico name="rows" />
          </button>
        </div>
      </div>
      <DemoNote hasDemo={hasDemo.value} onClear={clearDemo} />
      <div class="lines" style={{ '--n': ds.length }}>
        {ds.map((d) => (layout === 'rows' ? <DayRow key={d} date={d} /> : <DayColumn key={d} date={d} />))}
      </div>
      <AddDay />
    </section>
  );
}

/** One sentence about the weekend. */
function Summary() {
  const ds = weekendDates.value;
  const ps = ds.map((d) => plans.value[d]);
  const stops = ps.reduce((n, p) => n + p.stops.length, 0);
  const transit = ps.reduce((n, p) => n + p.transit, 0);
  const free = ps.reduce((n, p) => n + p.free, 0);
  const label = weekendLabel(weekend.value, weekends.value[0]);
  if (!stops)
    return (
      <p class="summary">
        <b>{label}</b> is wide open. Not a single stop yet.
      </p>
    );
  return (
    <p class="summary">
      <b>{label}</b>: {stops} stop{stops > 1 ? 's' : ''} on {ds.length} line{ds.length > 1 ? 's' : ''}
      {transit ? (
        <>
          , <mark>{fmtDur(transit)}</mark> getting around
        </>
      ) : null}
      {free ? (
        <>
          {' '}
          and <mark>{fmtDur(free)}</mark> to spare
        </>
      ) : null}
      .
    </p>
  );
}

/**
 * Add another day to the weekend: the nearest free one (Friday, then Monday,
 * then earlier in the week), on a line of a colour picked at random from the
 * ones not already running. The calendar button beside it picks the day.
 */
function AddDay() {
  const [open, setOpen] = useState(false);
  const [roll, setRoll] = useState(() => Math.random());
  const sat = weekend.value;
  const have = new Set(weekendDates.value);
  const free = [-1, 2, -2, -3, -4].map((k) => addDays(sat, k)).filter((d) => d >= today.value && !have.has(d));
  const used = new Set(weekendDates.value.map((d) => lineOf(d).key));
  const left = Object.keys(PALETTE).filter((k) => !used.has(k));
  const pool = left.length ? left : Object.keys(PALETTE);
  const key = pool[Math.floor(roll * pool.length)];
  const look = { '--c': PALETTE[key].color, '--on': PALETTE[key].on };
  const next = free[0];
  // the calendar: Monday of this week, on past the weekend you're looking at
  const t0 = today.value;
  const start = addDays(t0, -((dow(t0) + 6) % 7));
  let weeks = 3;
  while (addDays(start, weeks * 7 - 1) < addDays(sat, 2)) weeks++;
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const isOn = (d) => weekendDays(weekendOf(d), extraDays.value).includes(d);
  const add = (d) => {
    setOpen(false);
    batch(() => {
      addDay(d);
      setDayColor(d, key);
    });
    setRoll(Math.random());
    say(`${fmtDay(d)} added, on the ${PALETTE[key].name} line`);
  };
  return (
    <div class="add-days pop-anchor" style={look}>
      {next ? (
        <button class="add-day" onClick={() => add(next)}>
          <span class="dot" />
          <b>Add another day</b>
          <span class="stub" />
          <span class="ln">
            {fmtDay(next)} · {PALETTE[key].name} line
          </span>
          <Ico name="plus" />
        </button>
      ) : (
        <button class="add-day" onClick={() => setOpen(true)}>
          <span class="dot" />
          <b>Add another day</b>
          <span class="stub" />
          <span class="ln">pick one · {PALETTE[key].name} line</span>
          <Ico name="calendar" />
        </button>
      )}
      <button class="add-day pick" aria-haspopup="dialog" aria-expanded={open} aria-label="Pick which day" title="Pick which day" onClick={() => setOpen(!open)}>
        <Ico name="calendar" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align="right" label="Pick a day to add" class="day-pop cal-pop">
        <div class="cal-top">
          <b>{[...new Set(cells.map((d) => parse(d).toLocaleString('en', { month: 'long' })))].join(' – ')}</b>
          <span class="pop-h">
            <i class="cal-swatch" /> {PALETTE[key].name} line
          </span>
        </div>
        <div class="cal">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x, i) => (
            <span key={`h${i}`} class="cal-h">
              {x}
            </span>
          ))}
          {cells.map((d, i) => {
            const past = d < t0;
            const on = isOn(d);
            const n = parse(d).getDate();
            return (
              <button
                key={d}
                class={`cal-d ${past ? 'past' : ''} ${on ? 'on' : ''} ${on && weekendOf(d) === sat ? 'here' : ''} ${d === t0 ? 'today' : ''}`}
                style={on ? lineStyle(d) : undefined}
                disabled={past}
                title={on ? `${fmtDay(d)}: already a line. Show its weekend` : `Add ${fmtDay(d)}`}
                onClick={() => {
                  if (!on) return add(d);
                  pickedWeekend.value = weekendOf(d);
                  setOpen(false);
                }}
              >
                {n}
              </button>
            );
          })}
        </div>
        <p class="cal-note">Filled days are lines already. A new day joins the weekend it leads into.</p>
      </Popover>
    </div>
  );
}

function share(date, p, day) {
  const text = dayText(date, p, day.name, lineOf(date).name);
  (async () => {
    try {
      if (navigator.share) await navigator.share({ title: `${lineOf(date).name} line · ${fmtDay(date)}`, text });
      else {
        await navigator.clipboard.writeText(text);
        say('Copied the day. Paste it anywhere.');
      }
    } catch {
      /* share sheet dismissed */
    }
  })();
}

/** The colour of a day's line: any Delhi Metro colour but red (red means late). */
function Swatch({ date }) {
  const cur = lineOf(date).key;
  return (
    <details class="swatch">
      <summary aria-label={`Colour for ${fmtDay(date)}`} title="Line colour">
        <i />
      </summary>
      <div class="swatch-pop" role="radiogroup" aria-label="Line colour">
        {Object.entries(PALETTE).map(([k, v]) => (
          <button
            key={k}
            role="radio"
            aria-checked={k === cur}
            style={{ '--c': v.color }}
            onClick={(e) => {
              setDayColor(date, k);
              e.currentTarget.closest('details').open = false;
            }}
          >
            <i />
            {v.name}
            {k === DEFAULT_LINE[dow(date)] && <small>usual</small>}
          </button>
        ))}
      </div>
    </details>
  );
}

function DayHead({ date, p, day, past, extra }) {
  const line = lineOf(date);
  // directions follow the line, taking path A through any split
  const route = gmapsRoute(
    planLanes(p)[0].rows.filter((r) => r.type === 'stop').map((r) => r.thing),
    settings.value.home,
  );
  const late = p.stops.reduce((n, r) => n + r.warnings.length, 0);
  const [dd, dn] = fmtDay(date).split(' ');
  return (
    <header class="day-head">
      <div class="plate">
        <b>{dd.toUpperCase()}</b>
        <small>{dn}</small>
      </div>
      <div class="dh-t">
        <h2>
          {fmtDayLong(date)}
          {past && <span class="tag">gone by</span>}
        </h2>
        <div class="dh-sub">
          <Swatch date={date} />
          <span>{line.name} line</span>
          <span class="sep">·</span>
          <input class="day-name" value={day.name || ''} placeholder="name this line…" aria-label={`Name for ${fmtDay(date)}`} onChange={(e) => patchDay(date, { name: e.currentTarget.value.trim() })} />
        </div>
      </div>
      <div class="dh-acts">
        {p.stops.length > 0 && (
          <>
            <button class="icon-btn" onClick={() => share(date, p, day)} title="Share the day" aria-label="Share the day">
              <Ico name="share" />
            </button>
            {route && (
              <a class="icon-btn" href={route} target="_blank" rel="noreferrer" title="Directions ↗" aria-label="Directions">
                <Ico name="directions" />
              </a>
            )}
            <button
              class="icon-btn"
              title="On the map"
              aria-label="On the map"
              onClick={() => {
                mapDay.value = date;
                view.value = 'map';
              }}
            >
              <Ico name="map" />
            </button>
          </>
        )}
        {extra && !past && (
          <button class="icon-btn" onClick={() => removeDay(date)} title="Remove this day" aria-label={`Remove ${fmtDay(date)}`}>
            <Ico name="trash" />
          </button>
        )}
      </div>
      <dl class="stats">
        {p.stops.length ? (
          <>
            <div>
              <dt>Stops</dt>
              <dd>{p.stops.length}</dd>
            </div>
            <div>
              <dt>Moving</dt>
              <dd>{fmtDur(p.transit)}</dd>
            </div>
            <div>
              <dt>Free</dt>
              <dd>{fmtDur(p.free)}</dd>
            </div>
            <div>
              <dt>Home</dt>
              <dd>{fmtTime(p.end)}</dd>
            </div>
            {late > 0 && (
              <div class="w">
                <dt>Warnings</dt>
                <dd>{late}</dd>
              </div>
            )}
          </>
        ) : (
          <div>
            <dt>Stops</dt>
            <dd>none yet</dd>
          </div>
        )}
      </dl>
    </header>
  );
}

// ---------------------------------------------------------------------------
// Columns: each day a vertical line, time running down. Heights follow the
// minutes, within limits, so a short hop still has room for its label.
// ---------------------------------------------------------------------------

const PX = 1.4;
const TX = 88; // where the track runs, after the gutter of times
const DIVERGE = 56; // how far down a path curves away from the line (and back)
const H = {
  leg: (m) => Math.max(60, Math.min(110, m * PX)),
  free: (m) => Math.max(40, Math.min(120, m * PX)),
  stop: (m) => Math.max(90, Math.min(260, m * PX)),
};

function useWidth(fallback) {
  const ref = useRef();
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** The width inside an element that may come and go (a callback ref). */
function useElWidth(fallback) {
  const [w, setW] = useState(fallback);
  const ro = useRef(null);
  const ref = useCallback((el) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    ro.current = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width) || fallback));
    ro.current.observe(el);
  }, []);
  return [ref, w];
}

/** Lay rows down the page from y0 on one track; pushes pieces with their y and height. */
function stackRows(rows, y0, at, out) {
  let y = y0;
  for (const r of rows) {
    const h = r.type === 'leg' ? H.leg(r.mins) : r.type === 'free' ? H.free(r.mins) : H.stop(r.mins);
    out.push({ r, rows, y, h, ...at });
    y += h;
  }
  return y;
}

const TAIL = 34; // track after the last leg, so Home never sits on a card

/**
 * Where everything goes down the page. The line runs at TX; a split's paths
 * run side by side, A straight on down the line and the others each curving
 * away to a track of their own, all curving back to meet at the next stop.
 */
function layoutDay(p, W) {
  const pieces = [];
  const splits = [];
  let y = 60; // room for the set-off terminal
  for (const r of p.rows) {
    if (r.type !== 'split') {
      y = stackRows([r], y, { x: TX, right: 0, lane: 0 }, pieces);
      continue;
    }
    const n = r.paths.length;
    const xs = r.paths.map((_, k) => (k ? Math.round(TX + ((W - TX) * k) / n) : TX));
    const yF = y;
    // path A carries straight on while the others curve away
    pieces.push({ hold: true, x: TX, y: yF, h: DIVERGE });
    const ends = r.paths.map((path, k) => stackRows(path.rows, yF + DIVERGE, { x: xs[k], right: k < n - 1 ? W - xs[k + 1] + 26 : 0, lane: k, path, split: r }, pieces));
    const yJoin = Math.max(...ends) + DIVERGE;
    pieces.push({ hold: true, x: TX, y: ends[0], h: yJoin - ends[0] });
    splits.push({ r, xs, yF, ends, yJoin });
    y = yJoin;
  }
  return { pieces, splits, last: y, end: y + TAIL };
}

const MODE_WORD = { walk: 'walk', road: 'auto or cab', metro: 'metro', set: 'travel', same: 'next door', unknown: 'no place yet' };

/** How you get there: a round badge, the time, and the mode. Which metro lines is in the stop's details. */
function LegLabel({ r, onClick }) {
  const mode = r.mode;
  const m = mode === 'metro' ? r.leg?.metro : null;
  const sub = m && m.changes ? `metro · ${m.changes} change${m.changes > 1 ? 's' : ''}` : MODE_WORD[mode];
  const quiet = mode === 'unknown' || mode === 'same';
  return (
    <button
      class={`lg m-${mode}`}
      onClick={onClick}
      aria-label={mode === 'unknown' ? 'Travel time unknown: add a place' : `${MODE_WORD[mode]} ${r.mins} minutes. Change how you get there`}
    >
      <span class="lg-i">
        <Ico name={MODE_ICON[mode] || 'road'} />
      </span>
      <span class="lg-t">
        <b>{quiet ? MODE_WORD[mode] : fmtDur(r.mins)}</b>
        {!quiet && (
          <small>
            {sub}
            {r.fromHome ? ' · from home' : r.toHome ? ' · home' : ''}
          </small>
        )}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Dragging a stop: drop it on the top or bottom half of another to go before
// or after it, or on its far side to run beside it. Mouse: just drag. Touch:
// hold a moment, then drag. Tapping still opens the stop.
// ---------------------------------------------------------------------------

const ZONES = ['drop-before', 'drop-after', 'drop-beside'];

/** Which part of a card the pointer is over: columns read across for beside, rows read down. */
function zoneOf(el, x, y, axis) {
  const b = el.getBoundingClientRect();
  if (axis === 'y') {
    if (x > b.left + b.width * 0.6) return 'beside';
    return y < b.top + b.height / 2 ? 'before' : 'after';
  }
  if (y > b.top + b.height * 0.72) return 'beside';
  return x < b.left + b.width / 2 ? 'before' : 'after';
}

const WHERE = { before: 'Before', after: 'After', beside: 'Side by side with' };

function onStopPointerDown(e, date, stopId, axis) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (date < today.value) return;
  const el = e.currentTarget;
  const x0 = e.clientX;
  const y0 = e.clientY;
  const touch = e.pointerType !== 'mouse';
  let on = false;
  let ghost = null;
  let hit = null;
  let dx = 0;
  let dy = 0;
  const mark = (next) => {
    if (hit?.el !== next?.el || hit?.where !== next?.where) {
      hit?.el.classList.remove(...ZONES);
      next?.el.classList.add(`drop-${next.where}`);
      if (ghost) ghost.dataset.where = next ? `${WHERE[next.where]} ${next.el.dataset.title}` : 'Drop on a stop';
    }
    hit = next;
  };
  const begin = () => {
    on = true;
    const b = el.getBoundingClientRect();
    dx = x0 - b.left;
    dy = y0 - b.top;
    ghost = el.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.removeAttribute('data-stop');
    Object.assign(ghost.style, { position: 'fixed', left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px`, right: 'auto', margin: 0 });
    ghost.dataset.where = 'Drop on a stop';
    document.body.appendChild(ghost);
    el.classList.add('drag-src');
    document.documentElement.classList.add('dragging-stop');
    navigator.vibrate?.(8);
  };
  const timer = touch ? setTimeout(begin, 350) : null;
  const move = (ev) => {
    if (!on) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (touch) return done(); // moved before the hold: it's a scroll
      begin();
    }
    ev.preventDefault();
    ghost.style.left = `${ev.clientX - dx}px`;
    ghost.style.top = `${ev.clientY - dy}px`;
    const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-stop]');
    mark(t && t !== el && t.dataset.date === date ? { el: t, where: zoneOf(t, ev.clientX, ev.clientY, axis) } : null);
  };
  const block = (ev) => on && ev.preventDefault();
  const swallow = (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
  };
  function done(ev) {
    clearTimeout(timer);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', done);
    window.removeEventListener('pointercancel', done);
    window.removeEventListener('touchmove', block);
    if (!on) return;
    const drop = ev?.type === 'pointerup' ? hit : null;
    mark(null);
    ghost?.remove();
    el.classList.remove('drag-src');
    document.documentElement.classList.remove('dragging-stop');
    // the click that ends a drag isn't a tap
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    if (drop) placeStop(date, stopId, drop.el.dataset.stop, drop.where);
  }
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', done);
  window.addEventListener('pointercancel', done);
  window.addEventListener('touchmove', block, { passive: false });
}

/** What a stop's card or pill needs to be dragged and dropped on. */
const dragProps = (date, r, axis) => ({
  'data-stop': r.stop.id,
  'data-date': date,
  'data-title': r.thing.title,
  onPointerDown: (e) => onStopPointerDown(e, date, r.stop.id, axis),
  onContextMenu: (e) => e.preventDefault(),
});

function DayColumn({ date }) {
  const day = days.value[date] || {};
  const p = plans.value[date];
  const past = date < today.value;
  const extra = extraDays.value.includes(date);
  const [ref, W] = useWidth(440);
  const sel = selId();
  const L = layoutDay(p, W);
  const home = settings.value.home;
  // a leg's label opens the stop it leads to (into where paths meet: that stop)
  const stopAfter = (pc) => {
    const i = pc.rows.indexOf(pc.r);
    const next = pc.rows.slice(i).find((x) => x.type === 'stop');
    if (next) return next;
    if (!pc.split?.meets) return null;
    return p.stops.find((x) => x.stop.id === pc.split.meets);
  };

  return (
    <article class={`day col ${past ? 'past' : ''}`} style={lineStyle(date)}>
      <DayHead date={date} p={p} day={day} past={past} extra={extra} />
      <div class="tl" ref={ref} style={{ '--tx': `${TX}px`, height: `${p.stops.length ? L.end + 96 : 230}px` }}>
        {!p.stops.length ? (
          <>
            <span class="tk empty-rail" style={{ '--lx': `${TX}px` }} />
            <div class="empty">
              <b>{past ? 'Nothing went on this line.' : `Nothing on the ${lineOf(date).name} line yet.`}</b>
              {!past && (
                <button class="link" onClick={() => (sheet.value = { type: 'add', date })}>
                  Add a stop
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <span class="term-dot" style={{ top: '24px', '--lx': `${TX}px` }} />
            <span class="tm hi" style={{ top: '24px' }}>
              {fmtTime(p.leave)}
            </span>
            <div class="term" style={{ top: '24px', '--lx': `${TX}px` }}>
              <b>Home</b>
              <span>leave {home?.name ? `${home.name} ` : ''}at</span>
              <input type="time" class="leave" value={toHHMM(p.leave)} disabled={past} aria-label="Set off at" onChange={(e) => patchDay(date, { leave: e.currentTarget.value })} />
              {day.leave ? (
                <button class="link small" onClick={() => patchDay(date, { leave: null })}>
                  auto
                </button>
              ) : (
                <span class="muted small">just in time</span>
              )}
            </div>
            <span class="tk tk-lead" style={{ top: '24px', height: '36px', '--lx': `${TX}px` }} />
            {L.pieces.map((pc, i) => {
              const { r, y, h, x } = pc;
              const style = { top: `${y}px`, height: `${h}px`, '--lx': `${x}px` };
              if (pc.hold) return <span key={`h${i}`} class="tk" style={style} />;
              const cls = `piece lane-${pc.lane} ${pc.split ? 'narrow' : ''}`;
              const right = pc.right ? `${pc.right}px` : undefined;
              if (r.type === 'leg') {
                const to = stopAfter(pc);
                return (
                  <div key={`l${i}`} class={cls}>
                    <span class={`tk tk-leg m-${r.mode}`} style={style} />
                    <div class="lg-wrap" style={{ top: `${y + h / 2}px`, '--lx': `${x}px` }}>
                      <LegLabel r={r} onClick={() => to && openStop(date, to.stop.id)} />
                    </div>
                  </div>
                );
              }
              if (r.type === 'free')
                return (
                  <div key={`f${i}`} class={cls}>
                    <span class="tk tk-free" style={style} />
                    <div class="fr" style={{ top: `${y + h / 2}px`, '--lx': `${x}px` }}>
                      {fmtDur(r.mins)} {r.wait ? 'waiting' : 'free'}
                    </div>
                  </div>
                );
              const t = r.thing;
              const isSel = sel === r.stop.id;
              const warn = r.warnings[0];
              return (
                <div key={r.stop.id} class={cls}>
                  <span class={`tk tk-stop ${isSel ? 'sel' : ''} ${warn ? 'late' : ''}`} style={style} />
                  {pc.lane === 0 && (
                    <span class={`tm hi ${warn ? 'w' : ''}`} style={{ top: `${y + 12}px` }}>
                      {fmtTime(r.start)}
                    </span>
                  )}
                  <button
                    class={`card ${isSel ? 'sel' : ''} ${t.visited ? 'punched' : ''} ${h < 84 ? 'short' : ''}`}
                    style={{ top: `${y + 5}px`, height: `${h - 10}px`, '--lx': `${x}px`, right }}
                    onClick={() => openStop(date, r.stop.id)}
                    aria-label={`${t.title}, ${fmtTime(r.start)} to ${fmtTime(r.end)}. Open details`}
                    {...dragProps(date, r, 'y')}
                  >
                    <span class="ct">
                      <span class={`no ${r.split ? 'path' : ''}`}>{t.visited ? '✓' : r.split ? pathName(r.path) : String(r.n).padStart(2, '0')}</span>
                      <span class="ttl">{t.title}</span>
                      <time>{`${fmtTime(r.start)}–${fmtTime(r.end)}`}</time>
                    </span>
                    {t.place && t.place !== t.title && <span class="pl">{t.place}</span>}
                    {warn ? <span class="wn">{warn}</span> : <span class="meta">{fmtDur(r.mins)} here</span>}
                  </button>
                </div>
              );
            })}
            {L.splits.map((sp) => (
              <SplitTracks key={sp.r.split} date={date} sp={sp} past={past} />
            ))}
            <span class="tk tk-tail" style={{ top: `${L.last}px`, height: `${L.end - L.last}px`, '--lx': `${TX}px` }} />
            <span class="term-dot" style={{ top: `${L.end}px`, '--lx': `${TX}px` }} />
            <span class="tm hi" style={{ top: `${L.end}px` }}>
              {fmtTime(p.end)}
            </span>
            <div class="term" style={{ top: `${L.end}px`, '--lx': `${TX}px` }}>
              <b>Home</b>
              <span>back {home?.name ? `at ${home.name}` : 'home'}</span>
            </div>
            {!past && (
              <button class="add-stop" style={{ top: `${L.end + 30}px`, '--lx': `${TX}px` }} onClick={() => (sheet.value = { type: 'add', date })}>
                <Ico name="plus" /> Add a stop
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}

/** A split's tracks: each path curving away from the line and back, a + at the foot of each, and the undo. */
function SplitTracks({ date, sp, past }) {
  const { r, xs, yF, ends, yJoin } = sp;
  const D = DIVERGE;
  return (
    <>
      {/* each path but A: away from the line, then, past its own rows (they draw their own track), on down and back */}
      <svg class="joins" width="100%" height={yJoin + 12} aria-hidden="true">
        {xs.map((x, k) =>
          k ? (
            <path
              key={k}
              class="j"
              d={`M${TX} ${yF} C ${TX} ${yF + D * 0.6}, ${x} ${yF + D * 0.4}, ${x} ${yF + D} M${x} ${ends[k]} V ${yJoin - D} C ${x} ${yJoin - D * 0.4}, ${TX} ${yJoin - D * 0.6}, ${TX} ${yJoin}`}
            />
          ) : null,
        )}
      </svg>
      {xs.map((x, k) => (
        <span key={`p${k}`} class="path-tag" style={{ top: `${yF + D - 4}px`, '--lx': `${x}px` }}>
          {pathName(k)}
        </span>
      ))}
      {!past && (
        <button class="split-x" style={{ top: `${yF + D / 2}px` }} onClick={() => unsplit(date, r.split)} title="Back to one line: these stops one after another" aria-label="Back to one line">
          <Ico name="close" /> split
        </button>
      )}
      {!past &&
        xs.map((x, k) => (
          <button
            key={`a${k}`}
            class="path-add"
            style={{ top: `${ends[k] + 4}px`, '--lx': `${x}px` }}
            onClick={() => (sheet.value = { type: 'add', date, onto: { split: r.split, path: k } })}
            title={`Add a stop to path ${pathName(k)}`}
            aria-label={`Add a stop to path ${pathName(k)}`}
          >
            <Ico name="plus" />
          </button>
        ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Stacked: each day a strip across the page, time running left to right,
// like the coach's route strip. Path A of a split rides the line; the other
// paths each get a lane below, dropping down where the split starts and
// climbing back where the paths meet.
// ---------------------------------------------------------------------------

function DayRow({ date }) {
  const day = days.value[date] || {};
  const p = plans.value[date];
  const past = date < today.value;
  const extra = extraDays.value.includes(date);
  const sel = selId();
  const [stripRef, laneW] = useElWidth(1000); // the strip's inner width: its lanes
  const lanes = planLanes(p);
  const t0 = Math.floor((p.leave - 20) / 60) * 60;
  const t1 = Math.max(t0 + 240, Math.ceil((p.end + 20) / 60) * 60);
  const X = (t) => ((t - t0) / (t1 - t0)) * 100;
  const pct = (t) => `${X(t)}%`;
  const w = (a, z) => `${Math.max(0, X(z) - X(a))}%`;
  const ticks = [];
  for (let t = Math.ceil(t0 / 60) * 60; t <= t1; t += 60) ticks.push(t);
  // geometry along the strip in thousandths of its width (each siding's svg is 1000 wide)
  const px = (n) => (n / Math.max(200, laneW)) * 1000;
  const U = (t) => X(t) * 10;
  const xEnd = U(p.end) + px(24); // the day ends a little past the arrival home

  const pills = (rows, side) =>
    rows.map((r, i) => {
      if (r.type === 'leg')
        return (
          <div key={`l${i}`} class={`sg sg-leg m-${r.mode}`} style={{ left: pct(r.start), width: w(r.start, r.end) }}>
            {X(r.end) - X(r.start) > 3.2 && (
              <span class="sg-ico" title={`${r.mode} ${fmtDur(r.mins)}`}>
                <Ico name={MODE_ICON[r.mode] || 'road'} />
              </span>
            )}
          </div>
        );
      if (r.type === 'free') return side ? null : <div key={`f${i}`} class="sg sg-free" style={{ left: pct(r.start), width: w(r.start, r.end) }} />;
      const t = r.thing;
      const warn = r.warnings.length > 0;
      return (
        <button
          key={r.stop.id}
          class={`st ${side ? 'bl' : 'ml'} ${sel === r.stop.id ? 'sel' : ''} ${warn ? 'late' : ''} ${t.visited ? 'punched' : ''} ${!side && X(r.start) > 82 ? 'rt' : ''}`}
          style={{ left: pct(r.start), width: w(r.start, r.end) }}
          onClick={() => openStop(date, r.stop.id)}
          aria-label={`${t.title}, ${fmtTime(r.start)} to ${fmtTime(r.end)}`}
          {...dragProps(date, r, 'x')}
        >
          <span class="st-bar" />
          <span class="st-dot" />
          <span class="st-lbl">{r.split ? `${pathName(r.path)} · ` : ''}{t.place || t.title}</span>
          <span class="st-tm">{fmtTime(r.start)}</span>
        </button>
      );
    });

  // a lane's track: down from the line where its split starts, along, and back up where the paths meet
  const siding = (sp) => {
    const a = U(sp.split.start);
    const z = sp.home ? U(sp.path.end) : U(sp.split.end);
    const dx = Math.min(px(34), Math.max(px(8), (z - a) / 4));
    const down = `M${a} 0 C ${a + dx * 0.6} 0, ${a + dx * 0.4} 98, ${a + dx} 98`;
    return sp.home ? `${down} L ${z} 98` : `${down} L ${z - dx} 98 C ${z - dx * 0.4} 98, ${z - dx * 0.6} 0, ${z} 0`;
  };

  return (
    <article class={`day row ${past ? 'past' : ''}`} style={lineStyle(date)} data-stub={`${lineOf(date).name} line · ${fmtDay(date)}`}>
      <DayHead date={date} p={p} day={day} past={past} extra={extra} />
      {p.stops.length ? (
        <div class="strip" ref={stripRef}>
          <div class="axis" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t} style={{ left: pct(t) }}>
                {fmtTime(t)}
              </span>
            ))}
          </div>
          <div class="lane main">
            <span class="end-dot" style={{ left: pct(p.leave) }} title={`Set off ${fmtTime(p.leave)}`} />
            {pills(lanes[0].rows, false)}
            {/* a short run of track after the last stop, then home */}
            <span class="sg sg-tail" style={{ left: pct(p.end), width: `${Math.max(0, xEnd - U(p.end)) / 10}%` }} />
            <span class="end-dot" style={{ left: `${xEnd / 10}%` }} title={`Home ${fmtTime(p.end)}`} />
          </div>
          {lanes.slice(1).map((ln) => (
            <div key={ln.k} class="lane b">
              <svg class="joins" viewBox="0 0 1000 98" preserveAspectRatio="none" aria-hidden="true">
                {ln.spans.map((sp) => (
                  <path key={sp.split.split} class="j" vector-effect="non-scaling-stroke" d={siding(sp)} />
                ))}
              </svg>
              {pills(ln.rows, true)}
              {ln.spans
                .filter((sp) => sp.home)
                .map((sp) => (
                  <span key={`e${sp.split.split}`} class="end-dot" style={{ left: pct(sp.path.end) }} title={`Path ${pathName(ln.k)} home ${fmtTime(sp.path.end)}`} />
                ))}
            </div>
          ))}
        </div>
      ) : (
        <div class="strip empty-strip">
          <span>{past ? 'Nothing went on this line.' : `Nothing on the ${lineOf(date).name} line yet.`}</span>
        </div>
      )}
      {!past && (
        <button class="add-stop inline" onClick={() => (sheet.value = { type: 'add', date })}>
          <Ico name="plus" /> Add a stop
        </button>
      )}
    </article>
  );
}
