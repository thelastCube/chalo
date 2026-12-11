import { useEffect, useState } from 'preact/hooks';
import { sync, signIn, signOut, syncNow } from '../sync.js';
import { SYNC_EMAIL } from '../lib/syncConfig.js';
import {
  sheet, toast, things, days, plans, platform, placement, boardableDays, settings, setSettings, today, view, picking, pickedWeekend, weekends, weekend, extraDays, mapDay,
  routes, metroVersion, board, unboard, removeStop, moveStop, canMove, patchStop, setVisited, exportJson, importJson, say, fitsDay, hasDemo, loadDemo, clearDemo,
  placeStop, toPath, toLine, unsplit, lineOf, lineStyle, DEFAULT_HOME,
} from '../state.js';
import { fmtDay, fmtTime, fmtDur, weekendOf, weekendDays, weekendLabel, fmtRange, parse } from '../lib/dates.js';
import { whenText, stayMins, pathName, steps } from '../lib/timeline.js';
import { gmapsPlace, gmapsRoute, hasLoc } from '../lib/geo.js';
import { kindOf } from '../lib/kinds.js';
import { legOptions, metroText } from '../lib/legs.js';
import { ThingForm } from './ThingForm.jsx';
import { KindIcon, LinePill } from './bits.jsx';
import { Ico, MODE_ICON } from './icons.jsx';
import { setTheme, THEMES, THEME_LABEL } from './theme.js';

export function Sheet() {
  const s = sheet.value;
  useEffect(() => {
    if (!s) return;
    const onKey = (e) => e.key === 'Escape' && (sheet.value = null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s]);
  if (!s || s.type === 'stop') return null;
  const close = () => (sheet.value = null);
  let body = null;
  if (s.type === 'thing') body = <ThingForm key={s.draft.id || 'new'} draft={s.draft} boardTo={s.boardTo} onto={s.onto} />;
  if (s.type === 'board') body = <BoardSheet thingId={s.thingId} />;
  if (s.type === 'add') body = <AddStopSheet date={s.date} onto={s.onto} />;
  if (s.type === 'menu') body = <MenuSheet />;
  if (s.type === 'weekends') body = <WeekendLine onPick={() => (sheet.value = null)} />;
  return (
    <div class={`sheet-wrap ${s.type}`} onClick={(e) => e.target === e.currentTarget && close()}>
      <div class={`sheet ${s.type}`} role="dialog" aria-modal="true">
        {s.type !== 'thing' && (
          <button class="sheet-close icon-btn" onClick={close} aria-label="Close">
            <Ico name="close" />
          </button>
        )}
        {body}
      </div>
    </div>
  );
}

/** Find a stop in a day's plan, with the rows of the track it's on: the line, or its path. */
function findStop(date, stopId) {
  const p = plans.value[date];
  const r = p?.stops.find((x) => x.stop.id === stopId);
  if (!r) return null;
  const sp = r.split ? p.rows.find((x) => x.type === 'split' && x.split === r.split) : null;
  return { p, r, sp, rows: sp ? sp.paths.find((q) => q.k === r.path).rows : p.rows };
}

const titleOf = (p, stopId) => p.stops.find((x) => x.stop.id === stopId)?.thing.title;

/** The stop panel: the LED board up top, then how you get there, how long, and what next. */
export function StopPanel({ date, stopId }) {
  const f = findStop(date, stopId);
  const close = () => (sheet.value = null);
  if (!f)
    return (
      <div class="panel">
        <p class="muted">That stop has moved on.</p>
      </div>
    );
  const { p, r, sp, rows } = f;
  const t = r.thing;
  const stop = r.stop;
  const before = rows.slice(0, rows.indexOf(r)).findLast((x) => x.type !== 'free');
  // where paths meet, the leg in is the one from the path that gets there last
  const legIn = r.met ? r.legIn : before?.type === 'leg' ? before : null;
  const prevStop = legIn?.from && !legIn.from.home ? { thing: legIn.from } : null;
  const free = rows[rows.indexOf(r) - 1]?.type === 'free' ? rows[rows.indexOf(r) - 1].mins : 0;
  const mins = stayMins(stop, t);
  const late = r.warnings.some((w) => /late/.test(w));
  const closes = r.warnings.some((w) => /Shuts|Closed/.test(w));
  const dir = prevStop && hasLoc(t) ? gmapsRoute([t], prevStop.thing) : gmapsPlace(t);
  const others = (placement.value.get(t.id) || []).filter((x) => x.date !== date);
  const live = date >= today.value;
  // its place in the order: along its path, or along the line (a split counts as one place)
  const list = days.value[date]?.stops || [];
  const order = stop.split ? list.filter((x) => x.split === stop.split && x.path === stop.path) : steps(list);
  const at = order.findIndex((x) => (x.stop || x).id === stopId);

  return (
    <div class="panel" style={lineStyle(date)}>
      <div class="pn-top">
        <div>
          <LinePill date={date}>
            {lineOf(date).name} · {r.split ? `path ${pathName(r.path)}` : `stop ${r.n}`}
          </LinePill>
          <h2>
            <KindIcon thing={t} /> {t.title}
          </h2>
          <p class="muted">
            {t.place ? `${t.place} · ` : ''}
            {fmtDay(date)}
          </p>
        </div>
        <button class="icon-btn" onClick={close} aria-label="Close">
          <Ico name="close" />
        </button>
      </div>

      <div class="ledb" role="group" aria-label="Times">
        <div class={late ? 'late' : ''}>
          <span>Get there</span>
          <b>{fmtTime(r.arrive)}</b>
          <small>{late ? 'late' : r.met ? 'when all paths are in' : legIn ? (legIn.mode === 'unknown' ? 'place unknown' : `${legIn.mode} ${fmtDur(legIn.mins)}`) : 'first stop'}</small>
        </div>
        <div>
          <span>Start</span>
          <b>{fmtTime(r.start)}</b>
          <small>{free ? `${fmtDur(free)} free` : kindOf(t).fixed && t.start ? 'its own time' : 'when you arrive'}</small>
        </div>
        <div class={closes ? 'late' : ''}>
          <span>Leave</span>
          <b>{fmtTime(r.end)}</b>
          <small>stay {fmtDur(mins)}</small>
        </div>
      </div>
      {r.warnings.map((w) => (
        <p class="warning" key={w}>
          <Ico name="warn" /> {w}
        </p>
      ))}
      {t.notes && <p class="notes">{t.notes}</p>}

      {legIn?.from && hasLoc(t) && stop.travel == null && <ModePicker date={date} stop={stop} from={legIn.from} to={t} current={legIn} />}

      <div class="sec">
        <h3>Stay</h3>
        <div class="stepper">
          <button class="key sq" onClick={() => patchStop(date, stopId, { mins: Math.max(15, mins - 15) })} aria-label="15 minutes less">
            <Ico name="minus" />
          </button>
          <output>{fmtDur(mins)}</output>
          <button class="key sq" onClick={() => patchStop(date, stopId, { mins: mins + 15 })} aria-label="15 minutes more">
            <Ico name="plus" />
          </button>
          {stop.mins != null && (
            <button class="link small" onClick={() => patchStop(date, stopId, { mins: null })}>
              reset
            </button>
          )}
        </div>
      </div>

      <div class="sec two">
        <label>
          <h3>Start at</h3>
          <input type="time" value={stop.at || ''} onChange={(e) => patchStop(date, stopId, { at: e.currentTarget.value || null })} />
          <small class="hint">{stop.at ? 'pinned by you' : kindOf(t).fixed && t.start ? `its own time, ${fmtTime(r.start)}` : 'whenever you get there'}</small>
        </label>
        <div>
          <h3>Order</h3>
          <div class="order">
            <button class="key sq" disabled={!canMove(date, stopId, -1)} onClick={() => moveStop(date, stopId, -1)} aria-label="Earlier" title="Earlier">
              <Ico name="up" />
            </button>
            <button class="key sq" disabled={!canMove(date, stopId, 1)} onClick={() => moveStop(date, stopId, 1)} aria-label="Later" title="Later">
              <Ico name="down" />
            </button>
            <span class="hint">
              {at + 1} of {order.length}
              {stop.split ? ` on path ${pathName(stop.path)}` : ''}
            </span>
          </div>
        </div>
      </div>

      {legIn && (
        <div class="sec">
          <label class="inline">
            <h3>Or say the travel</h3>
            <input
              type="number"
              min="0"
              step="5"
              inputMode="numeric"
              value={stop.travel ?? ''}
              placeholder={legIn.mode === 'unknown' ? '?' : String(legIn.mins)}
              onChange={(e) => patchStop(date, stopId, { travel: e.currentTarget.value === '' ? null : Math.max(0, +e.currentTarget.value) })}
            />
            <span class="hint">min {stop.travel != null ? '(yours)' : '(worked out)'}</span>
          </label>
        </div>
      )}

      {live && <SideBySide date={date} p={p} r={r} sp={sp} />}

      <div class="sec">
        <h3>Also riding</h3>
        <div class="day-keys">
          {others.map((x) => (
            <button key={x.date} class="key day-key on" style={lineStyle(x.date)} onClick={() => (sheet.value = { type: 'stop', date: x.date, stopId: findStopId(x.date, t.id) })}>
              <i /> {fmtDay(x.date)}
            </button>
          ))}
          {boardableDays.value
            .filter((d) => d !== date && !others.some((x) => x.date === d))
            .slice(0, 6)
            .map((d) => (
              <button key={d} class={`key day-key ${fitsDay(t, d) ? '' : 'nofit'}`} style={lineStyle(d)} onClick={() => (board(t.id, d), say(`Also on ${fmtDay(d)}`))} title={`Add to ${fmtDay(d)} too`}>
                <i /> + {fmtDay(d)}
              </button>
            ))}
        </div>
      </div>

      <div class="pn-acts">
        <button class="key dark" onClick={() => setVisited(t.id, !t.visited)}>
          <Ico name="punch" /> {t.visited ? 'Unpunch' : 'Punch ticket'}
        </button>
        <a class="key" href={dir} target="_blank" rel="noreferrer">
          <Ico name="directions" /> Directions ↗
        </a>
        {t.url && (
          <a class="key" href={t.url} target="_blank" rel="noreferrer">
            <Ico name="link" /> Link ↗
          </a>
        )}
        <button class="key" onClick={() => (sheet.value = { type: 'thing', draft: t })}>
          <Ico name="edit" /> Edit
        </button>
        <button
          class="link"
          onClick={() => {
            removeStop(date, stopId);
            sheet.value = null;
          }}
        >
          Take off {fmtDay(date)}
        </button>
      </div>
    </div>
  );
}

const findStopId = (date, thingId) => days.value[date]?.stops?.find((s) => s.thing === thingId)?.id;

/**
 * Running stops side by side. On the line: pick any other stop of the day
 * and this one runs beside it, each on its own path, meeting at the next stop.
 * On a path: hop to another path, start a new one, or come back on the line.
 */
function SideBySide({ date, p, r, sp }) {
  const stopId = r.stop.id;
  const others = p.stops.filter((x) => x.stop.id !== stopId);
  const add = (onto) => (sheet.value = { type: 'add', date, onto });
  if (!sp)
    return (
      <div class="sec">
        <h3>Side by side</h3>
        <p class="hint">Run this at the same time as another stop, on paths of their own that meet at the stop after. Or drag its card onto the right-hand side of another.</p>
        {others.length > 0 && (
          <div class="side-keys">
            {others.map((x) => (
              <button key={x.stop.id} class="key" onClick={() => placeStop(date, stopId, x.stop.id, 'beside')} title={`Run ${r.thing.title} beside ${x.thing.title}`}>
                <Ico name="branch" /> {x.split ? `${pathName(x.path)} · ` : ''}
                {x.thing.title}
              </button>
            ))}
          </div>
        )}
        <button class="link" onClick={() => add({ beside: stopId })}>
          <Ico name="plus" /> Something else beside it
        </button>
      </div>
    );
  const n = sp.paths.length;
  const meets = sp.meets ? titleOf(p, sp.meets) : null;
  return (
    <div class="sec">
      <h3>
        Path {pathName(r.path)} of {n}
      </h3>
      <p class="hint">{meets ? `The paths meet at ${meets}.` : 'Nothing after on the line: each path heads home.'} Drag a card above or below another to put it in line with it, or onto its right-hand side to run beside it.</p>
      <div class="side-keys" role="radiogroup" aria-label="Which path">
        {sp.paths.map((q) => (
          <button key={q.k} class="key" role="radio" aria-checked={q.k === r.path} onClick={() => toPath(date, stopId, q.k)}>
            <b class="path-chip">{pathName(q.k)}</b> {q.stops.map((x) => x.thing.title).join(', ')}
          </button>
        ))}
        {sp.paths.find((q) => q.k === r.path).stops.length > 1 && (
          <button class="key" onClick={() => toPath(date, stopId, n)}>
            <Ico name="plus" /> New path {pathName(n)}
          </button>
        )}
      </div>
      <div class="row-btns">
        <button class="key" onClick={() => toLine(date, stopId)}>
          <Ico name="down" /> Back on the line{meets ? `, before ${meets}` : ''}
        </button>
        <button class="key" onClick={() => add({ split: r.split, path: r.path })}>
          <Ico name="plus" /> Add to path {pathName(r.path)}
        </button>
        <button class="link" onClick={() => unsplit(date, r.split)}>
          Back to one line
        </button>
      </div>
    </div>
  );
}

/** Walk, metro or road for the leg into this stop, each with its minutes. */
function ModePicker({ date, stop, from, to, current }) {
  const o = legOptions(from, to, routes.value, metroVersion.value);
  if (o.same) return null;
  const via = stop.via || 'auto';
  const set = (v) => patchStop(date, stop.id, { via: v === 'auto' ? null : v });
  const opt = (key, label, icon) => (
    <button key={key} class="key mode" aria-pressed={via === key} disabled={!o[key] && key !== 'auto'} onClick={() => set(key)}>
      <span class="lamp" />
      <Ico name={icon} />
      <b>{label}</b>
      <small>{key === 'auto' ? current.mode : o[key] ? fmtDur(o[key].mins) : '–'}</small>
    </button>
  );
  return (
    <div class="sec">
      <h3>Getting here{current.fromHome ? ' from home' : ''}</h3>
      <div class="modes">
        {opt('auto', 'Auto', 'target')}
        {opt('walk', 'Walk', 'walk')}
        {opt('metro', 'Metro', 'metro')}
        {opt('road', 'Road', 'auto')}
      </div>
      {current.mode === 'metro' && <p class="hint">{metroText(current.leg.metro)}</p>}
      {!o.metro && <p class="hint">No metro station within walking distance (about 1.5 km) of both ends.</p>}
    </div>
  );
}

/** Choose the days for a thing from the itinerary. */
function BoardSheet({ thingId }) {
  const t = things.value[thingId];
  if (!t) return null;
  const where = placement.value.get(thingId) || [];
  const on = new Set(where.map((x) => x.date));
  const byWeekend = new Map();
  for (const d of boardableDays.value) {
    const w = weekendOf(d);
    if (!byWeekend.has(w)) byWeekend.set(w, []);
    byWeekend.get(w).push(d);
  }
  const go = (d) => {
    if (on.has(d)) return removeStop(d, findStopId(d, thingId));
    board(thingId, d);
    say(`All aboard the ${lineOf(d).name} line · ${fmtDay(d)}`, {
      label: 'Show',
      run: () => {
        pickedWeekend.value = weekendOf(d);
        view.value = 'lines';
        sheet.value = null;
      },
    });
  };
  return (
    <div class="board-sheet">
      <h2 class="sheet-title">Which line?</h2>
      <p class="muted">
        {t.title} · {whenText(t)}. Tap more than one to ride it on several days.
      </p>
      {[...byWeekend].map(([w, ds]) => (
        <div class="board-week" key={w}>
          <span class="hint">{weekendLabel(w, weekends.value[0])}</span>
          <div class="day-tickets">
            {ds.map((d) => {
              const fit = fitsDay(t, d);
              const n = days.value[d]?.stops?.length || 0;
              const path = where.find((x) => x.date === d)?.path;
              return (
                <div key={d}>
                  <button class={`day-ticket ${fit ? '' : 'nofit'} ${on.has(d) ? 'on' : ''}`} style={lineStyle(d)} aria-pressed={on.has(d)} onClick={() => go(d)}>
                    <span class="dt-line">{lineOf(d).name}</span>
                    <b>{fmtDay(d)}</b>
                    <span class="dt-meta">{on.has(d) ? `on this line${path ? `, path ${path}` : ''} ✓` : fit ? (n ? `${n} stop${n > 1 ? 's' : ''} so far` : 'empty line') : 'not on, by its dates'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Add a stop to a day (or beside a stop, or onto a path): from the wishlist, from the day itself, from another day, or something new. */
function AddStopSheet({ date, onto }) {
  const waiting = platform.value;
  const fit = waiting.filter((t) => fitsDay(t, date));
  const nofit = waiting.filter((t) => !fitsDay(t, date));
  const dayStops = days.value[date]?.stops || [];
  const here = new Set(dayStops.map((s) => s.thing));
  const elsewhere = [...placement.value].filter(([id]) => !here.has(id)).map(([id, ps]) => ({ t: things.value[id], ps })).filter((x) => x.t);
  const add = (id) => {
    board(id, date, { onto });
    sheet.value = null;
  };
  const Item = ({ t, note }) => (
    <li>
      <button class="pick" onClick={() => add(t.id)}>
        <KindIcon thing={t} />
        <span>
          <b>{t.title}</b>
          <span class="muted">{note || [t.place, whenText(t)].filter(Boolean).join(' · ')}</span>
        </span>
        <Ico name="plus" class="plus" />
      </button>
    </li>
  );
  const nameOf = (id) => things.value[dayStops.find((s) => s.id === id)?.thing]?.title;
  const where = onto?.beside ? `beside ${nameOf(onto.beside)}` : onto?.split ? `path ${pathName(onto.path)}` : '';
  // stops already on this day that could move there
  const movable = !onto
    ? []
    : dayStops
        .filter((s) => (onto.beside ? s.id !== onto.beside : !(s.split === onto.split && s.path === onto.path)))
        .map((s) => ({ s, t: things.value[s.thing] }))
        .filter((x) => x.t);
  const move = (s) => {
    if (onto.beside) placeStop(date, s.id, onto.beside, 'beside');
    else if (s.split === onto.split) toPath(date, s.id, onto.path);
    else {
      const last = dayStops.filter((x) => x.split === onto.split && x.path === onto.path).at(-1);
      if (last) placeStop(date, s.id, last.id, 'after');
    }
    sheet.value = null;
  };
  return (
    <div style={lineStyle(date)}>
      <h2 class="sheet-title">
        <LinePill date={date} /> {fmtDay(date)}
        {where ? ` · ${where}` : ''}
      </h2>
      <button class="new-stop" onClick={() => (sheet.value = { type: 'thing', draft: { title: '', kind: 'event' }, boardTo: date, onto })}>
        <Ico name="plus" /> Something new
      </button>
      {movable.length > 0 && (
        <>
          <h3 class="group-title">On this day · move it {where}</h3>
          <ul class="picks">
            {movable.map(({ s, t }) => (
              <li key={s.id}>
                <button class="pick" onClick={() => move(s)}>
                  <KindIcon thing={t} />
                  <span>
                    <b>{t.title}</b>
                    <span class="muted">{s.split ? `now on path ${pathName(s.path)}` : 'now on the line'}</span>
                  </span>
                  <Ico name="branch" class="plus" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {fit.length > 0 && (
        <>
          <h3 class="group-title">From the wishlist</h3>
          <ul class="picks">
            {fit.map((t) => (
              <Item key={t.id} t={t} />
            ))}
          </ul>
        </>
      )}
      {nofit.length > 0 && (
        <>
          <h3 class="group-title">Not on {fmtDay(date)}, by their dates</h3>
          <ul class="picks nofit">
            {nofit.map((t) => (
              <Item key={t.id} t={t} />
            ))}
          </ul>
        </>
      )}
      {elsewhere.length > 0 && (
        <>
          <h3 class="group-title">Already on another line</h3>
          <ul class="picks">
            {elsewhere.map(({ t, ps }) => (
              <Item key={t.id} t={t} note={`on ${ps.map((x) => fmtDay(x.date)).join(', ')}; rides here too`} />
            ))}
          </ul>
        </>
      )}
      {!waiting.length && !elsewhere.length && !across.length && <p class="muted">Nothing on the wishlist. Add something new.</p>}
    </div>
  );
}

/**
 * The weekend line: weekends as stations on one line, the current one ringed.
 * Under each station a dot per day, lit in that day's colour if it has stops.
 */
export function WeekendLine({ onPick }) {
  const list = weekends.value;
  const cur = weekend.value;
  const go = (w) => {
    pickedWeekend.value = w;
    mapDay.value = null;
    onPick?.();
  };
  return (
    <div class="wkline">
      <h2 class="sheet-title">Pick a weekend</h2>
      <p class="muted">Each station is a weekend. The dots under it are its days, lit where something’s planned.</p>
      <div class="wkl-scroll">
        <ol class="wkl" style={{ '--n': list.length }}>
          {list.map((w, i) => {
            const ds = weekendDays(w, extraDays.value);
            const d = parse(w);
            const month = i === 0 || parse(list[i - 1]).getMonth() !== d.getMonth();
            return (
              <li key={w} class={w === cur ? 'on' : ''}>
                {month && <span class="wkl-mon">{d.toLocaleString('en', { month: 'long' })}</span>}
                <button onClick={() => go(w)} aria-current={w === cur ? 'true' : undefined} aria-label={`${weekendLabel(w, list[0])}, ${fmtRange(ds)}`}>
                  <span class="wkl-stn" />
                  <b>{fmtRange(ds)}</b>
                  <small>{weekendLabel(w, list[0])}</small>
                  <span class="wkl-days">
                    {ds.map((x) => (
                      <i key={x} class={days.value[x]?.stops?.length ? 'lit' : ''} style={lineStyle(x)} title={fmtDay(x)} />
                    ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <input
        class="wkl-range"
        type="range"
        min="0"
        max={list.length - 1}
        value={Math.max(0, list.indexOf(cur))}
        aria-label="Slide through the weekends"
        onInput={(e) => {
          pickedWeekend.value = list[+e.currentTarget.value];
          mapDay.value = null;
        }}
      />
    </div>
  );
}

const ago = (t) => {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

/** Signing in to sync between your devices. */
function SyncCtl() {
  const s = sync.value;
  const [email, setEmail] = useState(SYNC_EMAIL);
  const [pw, setPw] = useState('');
  if (s.status === 'off') return null;
  if (!s.email)
    return (
      <div class="ctl wrap">
        <h3>Sync</h3>
        <form
          class="sync-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await signIn(email.trim(), pw)) setPw('');
          }}
        >
          {SYNC_EMAIL ? (
            <input type="email" value={SYNC_EMAIL} autoComplete="username" hidden readOnly />
          ) : (
            <input type="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} placeholder="Email" autoComplete="username" required />
          )}
          <input type="password" value={pw} onInput={(e) => setPw(e.currentTarget.value)} placeholder="Password" autoComplete="current-password" required />
          <button class="key" disabled={s.status === 'busy' || s.status === 'starting'}>
            {s.status === 'busy' ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p class={`hint ${s.msg ? 'warn' : ''}`}>{s.msg || 'Sign in to keep your plans in step across your phone and laptop.'}</p>
      </div>
    );
  const line = {
    busy: 'Syncing…',
    synced: `Synced ${ago(s.at)}`,
    offline: 'Offline: it’ll save when you’re back',
    error: `Couldn’t sync: ${s.msg}`,
    starting: 'Starting…',
  }[s.status];
  return (
    <div class="ctl wrap">
      <h3>Sync</h3>
      <span class={`sync-state ${s.status}`}>
        <span class="lamp" /> {line}
      </span>
      <button class="key" disabled={s.status === 'busy'} onClick={() => syncNow()}>
        Sync now
      </button>
      <button class="link" onClick={() => signOut()}>
        Sign out
      </button>
      <p class="hint">Signed in as {s.email}. Changes save a couple of seconds after you make them.</p>
    </div>
  );
}

function MenuSheet() {
  const s = settings.value;
  const download = () => {
    const blob = new Blob([exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `chalo-${today.value}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const load = async (e) => {
    const f = e.currentTarget.files?.[0];
    if (!f) return;
    try {
      importJson(await f.text());
      sheet.value = null;
    } catch (err) {
      say(`Couldn’t load that: ${err.message}`);
    }
  };
  const seg = (key, opts) => (
    <div class="keys seg">
      {opts.map(([v, label]) => (
        <button key={String(v)} class="key" role="radio" aria-checked={s[key] === v} onClick={() => (key === 'theme' ? setTheme(v) : setSettings({ [key]: v }))}>
          <span class="lamp" />
          {label}
        </button>
      ))}
    </div>
  );
  return (
    <div class="menu">
      <h2 class="sheet-title">Settings</h2>
      <div class="ctl">
        <h3>Look</h3>
        {seg(
          'theme',
          THEMES.map((t) => [t, THEME_LABEL[t]]),
        )}
      </div>
      <div class="ctl">
        <h3>Font</h3>
        {seg('font', [
          ['shoulders', 'Big Shoulders'],
          ['space', 'Space Mono'],
          ['barlow', 'Barlow'],
          ['plex', 'Plex'],
          ['michroma', 'Michroma (wide)'],
        ])}
      </div>
      <div class="ctl">
        <h3>Buttons</h3>
        {seg('tabText', [
          [true, 'Icon and name'],
          [false, 'Icon only'],
        ])}
      </div>
      <div class="ctl">
        <h3>Lines</h3>
        {seg('linesLayout', [
          ['columns', 'Side by side'],
          ['rows', 'Stacked'],
        ])}
      </div>
      <div class="ctl wrap">
        <h3>Set off from</h3>
        <span>{s.home ? s.home.name || 'Your pin' : <span class="muted">Nowhere: days start at the first stop.</span>}</span>
        <button
          class="key"
          onClick={() => {
            picking.value = { for: 'home', back: view.peek() };
            sheet.value = null;
            view.value = 'map';
          }}
        >
          <Ico name="pin" /> {s.home ? 'Move home' : 'Pin home on the map'}
        </button>
        {s.home?.name !== DEFAULT_HOME.name && (
          <button class="link" onClick={() => setSettings({ home: DEFAULT_HOME })}>
            Mayur Vihar Phase 1
          </button>
        )}
        {s.home && (
          <button class="link" onClick={() => setSettings({ home: null })}>
            clear
          </button>
        )}
      </div>
      <div class="ctl wrap">
        <h3>Demo</h3>
        {hasDemo.value ? (
          <button
            class="key"
            onClick={() => {
              clearDemo();
              sheet.value = null;
            }}
          >
            Clear demo plans
          </button>
        ) : (
          <button
            class="key"
            onClick={() => {
              loadDemo();
              sheet.value = null;
              say('Demo plans added. Clear them from here any time.');
            }}
          >
            Show demo plans
          </button>
        )}
      </div>
      <SyncCtl />
      <div class="ctl wrap">
        <h3>Backup</h3>
        <button class="key" onClick={download}>
          Download
        </button>
        <label class="key">
          Load a backup
          <input type="file" accept="application/json,.json" onChange={load} hidden />
        </label>
        <p class="hint">{sync.value.email ? 'A file of everything, in case sync ever lets you down.' : 'Everything lives in this browser only. Keep a backup if you switch phones.'}</p>
      </div>
      <p class="colophon">
        Lines after The Pudding’s <a href="https://pudding.cool/2023/09/invisible-epidemic/">24 hours in an invisible epidemic</a>. Metro network and routes from OpenStreetMap (ODbL).
      </p>
    </div>
  );
}

export function Toast() {
  const t = toast.value;
  if (!t) return null;
  return (
    <div class="toast" role="status" key={t.id}>
      <span class="lamp on" />
      <span>{t.text}</span>
      {t.action && (
        <button
          onClick={() => {
            t.action.run();
            toast.value = null;
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}

export { MODE_ICON, unboard };
