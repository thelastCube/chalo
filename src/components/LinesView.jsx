import { useCallback, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { batch } from '@preact/signals';
import {
  weekendDates, plans, days, today, extraDays, sheet, patchDay, removeDay, addDay, view, mapDay, say, weekend, weekends, settings, setSettings,
  hasDemo, clearDemo, lineOf, lineStyle, setDayColor, switchPlans, pickedWeekend,
} from '../state.js';
import { fmtDayLong, fmtDay, fmtTime, fmtDur, toHHMM, weekendLabel, dow, addDays, weekendDays, weekendOf, parse } from '../lib/dates.js';
import { gmapsRoute } from '../lib/geo.js';
import { metroText } from '../lib/legs.js';
import { dayText } from '../lib/share.js';
import { PALETTE, DEFAULT_LINE } from '../lib/kinds.js';
import { DemoNote, Lever, Popover } from './bits.jsx';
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
  const route = gmapsRoute(
    p.stops.map((r) => r.thing),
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
const LEVER = 14; // a short straight after the fork stop, before the points
const DIVERGE = 56; // how far down the siding curves away (and back); the switch sits halfway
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

/** Lay rows down the page from y0; pushes pieces with their y and height. */
function stackRows(rows, y0, lane, out, src = 'main') {
  let y = y0;
  for (const r of rows) {
    const h = r.type === 'leg' ? H.leg(r.mins) : r.type === 'free' ? H.free(r.mins) : H.stop(r.mins);
    out.push({ r, lane, y, h, src, idle: src === 'branch' });
    y += h;
  }
  return y;
}

const TAIL = 34; // track after the last leg, so Done never sits on a card

/** Where the branch sits in the day's rows: the fork, the rejoin, and the live plan's rows between. */
function branchSpan(p) {
  const b = p.branch;
  // from home, the branch parts before the first row (the way out of the door)
  const fi = b.forkStop ? p.rows.findIndex((r) => r.type === 'stop' && r.stop.id === b.forkStop.stop.id) : -1;
  const ri = b.mainRejoin ? p.rows.indexOf(b.mainRejoin) : p.rows.length;
  return { fi, ri, mid: p.rows.slice(fi + 1, ri) };
}

/**
 * Which track the live plan runs on. A plan that only skips stops (no stops
 * of its own) is the straight line, and the one with stops takes the siding.
 * Otherwise Plan A is the line and Plan B the siding. Either way, throwing
 * the lever doesn't move anything: it only changes which track is live, like
 * points on a railway.
 */
function liveOnSiding(p) {
  const b = p.branch;
  const stopsIn = (rows) => rows.some((r) => r.type === 'stop');
  const live = stopsIn(branchSpan(p).mid);
  const other = stopsIn(b.rows);
  if (live !== other) return live; // the skip stays on the line
  return b.flipped; // after a switch the live rows are B's, on the siding
}

function layoutDay(p) {
  const pieces = [];
  const y0 = 60; // room for the set-off terminal
  const b = p.branch;
  if (!b) {
    const last = stackRows(p.rows, y0, 'm', pieces);
    return { pieces, last, end: last + TAIL, conn: null };
  }
  const flip = liveOnSiding(p);
  const { fi, ri, mid } = branchSpan(p);
  const yF = stackRows(p.rows.slice(0, fi + 1), y0, 'm', pieces);
  // the points: a short straight with the lever beside it, then the tracks part
  pieces.push({ hold: true, plain: true, lane: 'm', y: yF, h: LEVER });
  const yP = yF + LEVER;
  // nothing starts on either track until the siding has finished curving away
  const side = yP + DIVERGE;
  pieces.push({ hold: true, plain: true, lane: 'm', y: yP, h: DIVERGE, idle: flip });
  const yA = flip ? stackRows(b.rows, side, 'm', pieces, 'branch') : stackRows(mid, side, 'm', pieces);
  const yB = flip ? stackRows(mid, side, 'b', pieces) : stackRows(b.rows, side, 'b', pieces, 'branch');
  // the plans always meet again: at the rejoin stop, or else at home. Leave
  // the same room for the curve back as for the curve away
  const rejoins = true;
  const yJoin = Math.max(yA, yB) + DIVERGE;
  if (yA < yJoin) pieces.push({ hold: true, plain: true, lane: 'm', y: yA, h: yJoin - yA, idle: flip });
  const last = stackRows(p.rows.slice(ri), yJoin, 'm', pieces);
  return { pieces, last, end: last + TAIL, conn: { yF, yP, yB, yJoin, rejoins, flip } };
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

function DayColumn({ date }) {
  const day = days.value[date] || {};
  const p = plans.value[date];
  const past = date < today.value;
  const extra = extraDays.value.includes(date);
  const [ref, W] = useWidth(440);
  const sel = selId();
  const L = layoutDay(p);
  const bx = Math.round(TX + (W - TX) * 0.5);
  const b = p.branch;
  const home = settings.value.home;
  // a leg's label opens the stop it leads to
  const stopAfter = (rows, i) => rows.slice(i).find((x) => x.type === 'stop');

  return (
    <article class={`day col ${past ? 'past' : ''}`} style={lineStyle(date)}>
      <DayHead date={date} p={p} day={day} past={past} extra={extra} />
      <div class="tl" ref={ref} style={{ '--tx': `${TX}px`, '--bx': `${bx}px`, height: `${p.stops.length ? L.end + 96 : 230}px` }}>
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
              const { r, lane, y, h } = pc;
              const x = lane === 'b' ? bx : TX;
              const style = { top: `${y}px`, height: `${h}px`, '--lx': `${x}px` };
              if (pc.hold) return <span key={`h${i}`} class={`tk ${pc.plain ? '' : 'tk-hold'} ${pc.idle ? 'idle' : ''}`} style={style} />;
              const narrow = lane === 'm' && b && y >= L.conn.yF && y < L.conn.yJoin - 1;
              const cls = `piece lane-${lane} ${narrow ? 'narrow' : ''} ${pc.idle ? 'idle' : ''}`;
              if (r.type === 'leg') {
                const rows = pc.src === 'branch' ? b.rows : p.rows;
                const to = stopAfter(rows, rows.indexOf(r)) || (pc.src === 'branch' ? b.rejoinStop : null);
                return (
                  <div key={`l${lane}${i}`} class={cls}>
                    <span class={`tk tk-leg m-${r.mode}`} style={style} />
                    <div class="lg-wrap" style={{ top: `${y + h / 2}px`, '--lx': `${x}px` }}>
                      <LegLabel r={r} onClick={() => to && openStop(date, to.stop.id)} />
                    </div>
                  </div>
                );
              }
              if (r.type === 'free')
                return (
                  <div key={`f${lane}${i}`} class={cls}>
                    <span class="tk tk-free" style={style} />
                    <div class="fr" style={{ top: `${y + h / 2}px`, '--lx': `${x}px` }}>
                      {fmtDur(r.mins)} free
                    </div>
                  </div>
                );
              const t = r.thing;
              const isSel = sel === r.stop.id;
              const warn = r.warnings[0];
              return (
                <div key={r.stop.id} class={cls}>
                  <span class={`tk tk-stop ${isSel ? 'sel' : ''} ${warn ? 'late' : ''}`} style={style} />
                  {lane === 'm' && !pc.idle && (
                    <span class={`tm hi ${warn ? 'w' : ''}`} style={{ top: `${y + 12}px` }}>
                      {fmtTime(r.start)}
                    </span>
                  )}
                  <button
                    class={`card ${isSel ? 'sel' : ''} ${t.visited ? 'punched' : ''} ${h < 84 ? 'short' : ''}`}
                    style={{ top: `${y + 5}px`, height: `${h - 10}px`, '--lx': `${x}px` }}
                    onClick={() => openStop(date, r.stop.id)}
                    aria-label={`${t.title}, ${fmtTime(r.start)} to ${fmtTime(r.end)}. Open details`}
                  >
                    <span class="ct">
                      <span class="no">{t.visited ? '✓' : pc.src === 'branch' ? (b.flipped ? 'A' : 'B') : String(r.n).padStart(2, '0')}</span>
                      <span class="ttl">{t.title}</span>
                      <time>{`${fmtTime(r.start)}–${fmtTime(r.end)}`}</time>
                    </span>
                    {t.place && t.place !== t.title && <span class="pl">{t.place}</span>}
                    {warn ? <span class="wn">{warn}</span> : <span class="meta">{fmtDur(r.mins)} here</span>}
                  </button>
                </div>
              );
            })}
            {b && <BranchJoin date={date} p={p} L={L} bx={bx} />}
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

/** How Plan B compares with the line, in plain arithmetic. */
export function branchDelta(p) {
  const b = p.branch;
  const a = b.mainRejoin;
  const z = b.rejoinStop;
  if (a && z) {
    const d = Math.round(z.arrive - a.arrive);
    const when = d === 0 ? 'at the same time' : `${fmtDur(Math.abs(d))} ${d < 0 ? 'earlier' : 'later'}`;
    return `back at ${a.thing.place || a.thing.title} ${when}`;
  }
  const d = Math.round(b.plan.end - p.end);
  return d === 0 ? 'done at the same time' : `done ${fmtDur(Math.abs(d))} ${d < 0 ? 'earlier' : 'later'}`;
}

/** The fork and the rejoin, drawn as curves, and the lever at the points. */
function BranchJoin({ date, p, L, bx }) {
  const b = p.branch;
  const { yF, yP, yB, yJoin, rejoins, flip } = L.conn;
  // the siding is live only once the points are thrown
  const j = `j ${flip ? 'live' : 'idle'}`;
  const D = DIVERGE;
  return (
    <>
      <svg class="joins" width="100%" height={Math.max(yJoin, yB) + 12} aria-hidden="true">
        <path class={j} d={`M${TX} ${yP} C ${TX} ${yP + D * 0.6}, ${bx} ${yP + D * 0.4}, ${bx} ${yP + D}`} />
        {rejoins ? (
          <path class={j} d={`M${bx} ${yB} V ${yJoin - D} C ${bx} ${yJoin - D * 0.4}, ${TX} ${yJoin - D * 0.6}, ${TX} ${yJoin}`} />
        ) : (
          <circle class={`j-end ${flip ? '' : 'idle'}`} cx={bx} cy={yB} r="5" />
        )}
      </svg>
      {/* a small switch, sitting on the points */}
      <div class="points-at" style={{ left: `${TX}px`, top: `${yP}px` }}>
        <PointsLever date={date} p={p} />
      </div>
    </>
  );
}

/** The lever, saying which way the points are set. */
function PointsLever({ date, p }) {
  const b = p.branch;
  const label = b.flipped ? `Taking ${b.name}` : `${b.name}?`;
  const sub = b.flipped ? `old plan: ${branchDelta(p)}` : branchDelta(p);
  return <Lever mini on={b.flipped} onThrow={() => switchPlans(date)} label={label} sub={sub} />;
}

// ---------------------------------------------------------------------------
// Stacked: each day a strip across the page, time running left to right,
// like the coach's route strip.
// ---------------------------------------------------------------------------

function DayRow({ date }) {
  const day = days.value[date] || {};
  const p = plans.value[date];
  const past = date < today.value;
  const extra = extraDays.value.includes(date);
  const sel = selId();
  const [stripRef, laneW] = useElWidth(1000); // the strip's inner width: its lanes
  const b = p.branch;
  const end = Math.max(p.end, b?.plan.end ?? 0);
  const leave = Math.min(p.leave, b?.plan.leave ?? Infinity); // Plan B from home may set off earlier
  const t0 = Math.floor((leave - 20) / 60) * 60;
  const t1 = Math.max(t0 + 240, Math.ceil((end + 20) / 60) * 60);
  const X = (t) => ((t - t0) / (t1 - t0)) * 100;
  const pct = (t) => `${X(t)}%`;
  const w = (a, z) => `${Math.max(0, X(z) - X(a))}%`;
  const ticks = [];
  for (let t = Math.ceil(t0 / 60) * 60; t <= t1; t += 60) ticks.push(t);
  // as in the columns: the same plan keeps the same track; the lever only picks which is live
  const swap = b ? liveOnSiding(p) : false;
  let top = p.rows;
  let side = b?.rows || [];
  let rejoinAt = b?.rejoinStop;
  let idleRows = b?.rows || [];
  if (swap) {
    const { fi, ri, mid } = branchSpan(p);
    // the idle plan on the line runs on up to where the line picks up again, so there's no gap
    idleRows = b.rows.map((r, i, a) => (i === a.length - 1 && b.mainRejoin && r.end < b.mainRejoin.arrive ? { ...r, end: b.mainRejoin.arrive } : r));
    top = [...p.rows.slice(0, fi + 1), ...idleRows, ...p.rows.slice(ri)];
    side = mid;
    rejoinAt = b.mainRejoin;
  }
  const idle = new Set(idleRows);

  // Geometry along the strip in thousandths of its width (the siding's svg is
  // 1000 wide), with px() for fixed gaps that shouldn't stretch.
  const px = (n) => (n / Math.max(200, laneW)) * 1000;
  const U = (t) => X(t) * 10;
  const at = (u) => `${(u / 10).toFixed(3)}%`;
  const GAP = px(24);
  // the day ends a little past the arrival home, not on it
  let xEnd = U(p.end) + GAP;
  let sw = null;
  if (b) {
    // the points sit a little way into the track after the fork stop
    const xF = U(b.forkStop ? b.forkStop.end : leave);
    const after = top.slice(top.indexOf(b.forkStop) + 1).find((r) => r.type === 'stop');
    const xN = after ? U(after.start) : U(p.end);
    const xK = Math.min(xF + GAP, (xF + xN) / 2);
    // the plans always meet again: just before the rejoin stop, or else just before home
    const back = true;
    const xJ = Math.max(xK + px(40), b.mainRejoin ? U(b.mainRejoin.start) - GAP : U(p.end));
    const sideStops = side.filter((r) => r.type === 'stop');
    const s0 = sideStops.length ? U(sideStops[0].start) : xK;
    const s1 = sideStops.length ? U(sideStops.at(-1).end) : xK;
    const dx = px(34);
    // the siding's stops keep their real length; they only move right, past the curve down
    const shift = Math.max(xK + dx + px(6) - s0, 0);
    const fitU = (u) => u + shift;
    // it comes back up before the rejoin stop, or once its own stops are done if that's later
    // (the curve then meets the line under the rejoin's pill: it arrives there late)
    const xUp = back ? Math.max(xJ, fitU(s1) + dx + px(6)) : null;
    const xS = back ? xUp : fitU(s1) + GAP; // a siding that never comes back ends in its own circle
    const d = back
      ? `M${xK} 0 C ${xK + dx * 0.6} 0, ${xK + dx * 0.4} 98, ${xK + dx} 98 L ${xUp - dx} 98 C ${xUp - dx * 0.4} 98, ${xUp - dx * 0.6} 0, ${xUp} 0`
      : `M${xK} 0 C ${xK + dx * 0.6} 0, ${xK + dx * 0.4} 98, ${xK + dx} 98 L ${xS} 98`;
    sw = { xK, xS, back, d, fitU, stops: sideStops };
    // and if the siding is still out when the line gets home, home waits for it
    if (!b.mainRejoin) xEnd = Math.max(xEnd, xUp + GAP);
  }

  const lane = (rows, cls) =>
    rows.map((r, i) => {
      const off = idle.has(r) ? 'idle' : '';
      if (r.type === 'leg')
        return (
          <div key={`l${cls}${i}`} class={`sg sg-leg m-${r.mode} ${cls} ${off}`} style={{ left: pct(r.start), width: w(r.start, r.end) }}>
            {X(r.end) - X(r.start) > 3.2 && (
              <span class="sg-ico" title={`${r.mode} ${fmtDur(r.mins)}`}>
                <Ico name={MODE_ICON[r.mode] || 'road'} />
              </span>
            )}
          </div>
        );
      if (r.type === 'free') return cls === 'bl' ? null : <div key={`f${cls}${i}`} class={`sg sg-free ${cls} ${off}`} style={{ left: pct(r.start), width: w(r.start, r.end) }} />;
      const t = r.thing;
      const warn = r.warnings.length > 0;
      // on the siding, stops sit on its straight (see sw.fitU)
      const box = cls === 'bl' ? { left: at(sw.fitU(U(r.start))), width: at(sw.fitU(U(r.end)) - sw.fitU(U(r.start))) } : { left: pct(r.start), width: w(r.start, r.end) };
      return (
        <button
          key={r.stop.id}
          class={`st ${cls} ${off} ${sel === r.stop.id ? 'sel' : ''} ${warn ? 'late' : ''} ${t.visited ? 'punched' : ''} ${cls === 'ml' && X(r.start) > 82 ? 'rt' : ''}`}
          style={box}
          onClick={() => openStop(date, r.stop.id)}
          aria-label={`${t.title}, ${fmtTime(r.start)} to ${fmtTime(r.end)}`}
        >
          <span class="st-bar" />
          <span class="st-dot" />
          <span class="st-lbl">{t.place || t.title}</span>
          <span class="st-tm">{fmtTime(r.start)}</span>
        </button>
      );
    });

  return (
    <article class={`day row ${past ? 'past' : ''}`} style={lineStyle(date)} data-stub={`${lineOf(date).name} line · ${fmtDay(date)}`}>
      <DayHead date={date} p={p} day={day} past={past} extra={extra} />
      {p.stops.length ? (
        <div class={`strip ${b ? 'has-b' : ''}`} ref={stripRef}>
          <div class="axis" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t} style={{ left: pct(t) }}>
                {fmtTime(t)}
              </span>
            ))}
          </div>
          <div class="lane main">
            <span class="end-dot" style={{ left: pct(p.leave) }} title={`Set off ${fmtTime(p.leave)}`} />
            {lane(top, 'ml')}
            {/* a short run of track after the last stop, then home */}
            <span class="sg sg-tail" style={{ left: pct(p.end), width: at(xEnd - U(p.end)) }} />
            <span class="end-dot" style={{ left: at(xEnd) }} title={`Home ${fmtTime(p.end)}`} />
          </div>
          {sw && (
            <div class={`lane b ${swap ? '' : 'off'}`}>
              {/* the siding: down from the points, its stops on the straight, and back up before the rejoin */}
              <svg class="joins" viewBox="0 0 1000 98" preserveAspectRatio="none" aria-hidden="true">
                <path class={`j ${swap ? 'live' : 'idle'}`} vector-effect="non-scaling-stroke" d={sw.d} />
              </svg>
              {lane(sw.stops, 'bl')}
              {!sw.back && <span class={`end-dot ${swap ? '' : 'idle'}`} style={{ left: at(sw.xS) }} title="Plan B ends here" />}
            </div>
          )}
          {sw && (
            /* a small switch, sitting on the points */
            <div class="points-at row-pts" style={{ left: `calc(var(--sp) + (100% - 2 * var(--sp)) * ${(sw.xK / 1000).toFixed(4)})` }}>
              <PointsLever date={date} p={p} />
            </div>
          )}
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
