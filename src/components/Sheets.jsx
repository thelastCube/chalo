import { useEffect, useState } from 'preact/hooks';
import { sync, signIn, signOut, syncNow } from '../sync.js';
import { SYNC_EMAIL } from '../lib/syncConfig.js';
import {
  sheet, toast, things, days, plans, platform, placement, boardableDays, settings, setSettings, today, view, picking, pickedWeekend, weekends, weekend, extraDays, mapDay,
  routes, metroVersion, board, unboard, removeStop, moveStop, patchStop, setVisited, exportJson, importJson, say, fitsDay, hasDemo, loadDemo, clearDemo,
  makeBranch, dropBranch, setRejoin, renameBranch, crossOver, lineOf, lineStyle, DEFAULT_HOME, FROM_HOME,
} from '../state.js';
import { fmtDay, fmtTime, fmtDur, weekendOf, weekendDays, weekendLabel, fmtRange, parse } from '../lib/dates.js';
import { whenText, stayMins } from '../lib/timeline.js';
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
  if (s.type === 'thing') body = <ThingForm key={s.draft.id || 'new'} draft={s.draft} boardTo={s.boardTo} branch={s.branch} />;
  if (s.type === 'board') body = <BoardSheet thingId={s.thingId} />;
  if (s.type === 'add') body = <AddStopSheet date={s.date} branch={s.branch} />;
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

/** Find a stop in a day's plan: on the line, or on its Plan B. */
function findStop(date, stopId) {
  const p = plans.value[date];
  if (!p) return null;
  let i = p.stops.findIndex((r) => r.stop.id === stopId);
  if (i >= 0) return { p, r: p.stops[i], i, list: p.stops, rows: p.rows, onB: false };
  const b = p.branch;
  i = b ? b.stops.findIndex((r) => r.stop.id === stopId) : -1;
  if (i >= 0) return { p, r: b.stops[i], i, list: b.stops, rows: b.plan.rows, onB: true };
  return null;
}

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
  const { p, r, i, list, rows, onB } = f;
  const t = r.thing;
  const stop = r.stop;
  const before = rows.slice(0, rows.indexOf(r)).findLast((x) => x.type !== 'free');
  const legIn = before?.type === 'leg' ? before : null;
  const prevStop = rows.slice(0, rows.indexOf(r)).findLast((x) => x.type === 'stop');
  const free = rows[rows.indexOf(r) - 1]?.type === 'free' ? rows[rows.indexOf(r) - 1].mins : 0;
  const mins = stayMins(stop, t);
  const late = r.warnings.some((w) => /late/.test(w));
  const closes = r.warnings.some((w) => /Shuts|Closed/.test(w));
  const dir = prevStop && hasLoc(t) ? gmapsRoute([t], prevStop.thing) : gmapsPlace(t);
  const others = (placement.value.get(t.id) || []).filter((x) => x.date !== date);
  const day = days.value[date] || {};
  const b = p.branch;
  // a Plan B from home is looked after from the first stop on the line
  const isFork = b && !onB && (b.forkStop ? b.forkStop.stop.id === stopId : i === 0);
  const later = p.stops.slice(i + 1);
  const canBranch = !onB && !b && date >= today.value;
  // where Plan B can come back to: any stop on the line after the fork
  const rejoinable = b ? p.stops.slice(p.stops.indexOf(b.forkStop) + 1) : later;

  return (
    <div class="panel" style={lineStyle(date)}>
      <div class="pn-top">
        <div>
          <LinePill date={date}>
            {lineOf(date).name} · {onB ? b.name : `stop ${r.n}`}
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
          <small>{late ? 'late' : legIn ? (legIn.mode === 'unknown' ? 'place unknown' : `${legIn.mode} ${fmtDur(legIn.mins)}`) : 'first stop'}</small>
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
            <button class="key sq" disabled={i === 0} onClick={() => moveStop(date, stopId, -1)} aria-label="Earlier" title="Earlier">
              <Ico name="up" />
            </button>
            <button class="key sq" disabled={i === list.length - 1} onClick={() => moveStop(date, stopId, 1)} aria-label="Later" title="Later">
              <Ico name="down" />
            </button>
            <span class="hint">
              {i + 1} of {list.length}
              {onB ? ' on Plan B' : ''}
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

      <div class="sec">
        <h3>Plan B</h3>
        {canBranch && (
          <div class="row-btns">
            <button class="key wide" onClick={() => makeBranch(date, stopId)}>
              <Ico name="branch" /> Branch off after this stop
            </button>
            {i === 0 && (
              <button class="key wide" onClick={() => makeBranch(date, FROM_HOME)}>
                <Ico name="home" /> Branch from home, before it
              </button>
            )}
          </div>
        )}
        {(isFork || onB) && (
          <div class="branch-ctl">
            <label>
              <span class="hint">Name</span>
              <input value={day.branch?.name || ''} onChange={(e) => renameBranch(date, e.currentTarget.value.trim())} placeholder="Plan B" />
            </label>
            <label>
              <span class="hint">Comes back to the line at</span>
              <select value={day.branch?.rejoin || ''} onChange={(e) => setRejoin(date, e.currentTarget.value || null)}>
                {rejoinable.map((x) => (
                  <option key={x.stop.id} value={x.stop.id}>
                    {x.thing.title}
                  </option>
                ))}
                <option value="">Doesn’t: both plans just head home</option>
              </select>
            </label>
            <div class="row-btns">
              <button class="key" onClick={() => (sheet.value = { type: 'add', date, branch: true })}>
                <Ico name="plus" /> Add a stop to {b.name}
              </button>
              <button class="link" onClick={() => dropBranch(date)}>
                Drop {b.name}
              </button>
            </div>
          </div>
        )}
        {onB && <p class="hint">On {b.name}. Throw the switch on the line to make it the plan.</p>}
        {!canBranch && !isFork && !onB && b && <p class="hint">This day already has a Plan B, {b.forkStop ? `after ${b.forkStop.thing.title}` : 'from home'}.</p>}
      </div>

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

const findStopId = (date, thingId) => {
  const d = days.value[date];
  return (d?.stops || []).concat(d?.branch?.stops || []).find((s) => s.thing === thingId)?.id;
};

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
  const on = new Set(where.filter((x) => !x.branch).map((x) => x.date));
  const onB = new Set(where.filter((x) => x.branch).map((x) => x.date));
  const byWeekend = new Map();
  for (const d of boardableDays.value) {
    const w = weekendOf(d);
    if (!byWeekend.has(w)) byWeekend.set(w, []);
    byWeekend.get(w).push(d);
  }
  const stopOn = (d, inB) => (inB ? days.value[d]?.branch?.stops : days.value[d]?.stops)?.find((s) => s.thing === thingId)?.id;
  // onto a day's Plan B: off it again, across from the line if it's there, or aboard fresh
  const goB = (d) => {
    const name = days.value[d].branch.name || 'Plan B';
    if (onB.has(d)) return removeStop(d, stopOn(d, true));
    if (on.has(d)) crossOver(d, stopOn(d, false));
    else board(thingId, d, { branch: true });
    say(`On ${name} · ${fmtDay(d)}`);
  };
  const go = (d) => {
    if (on.has(d)) return removeStop(d, stopOn(d, false));
    if (onB.has(d)) return crossOver(d, stopOn(d, true)); // from Plan B onto the line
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
              const br = days.value[d]?.branch;
              const fixed = br && [br.from, br.rejoin].includes(stopOn(d, false)); // the fork and rejoin stay on the line
              return (
                <div key={d} class="dt-wrap">
                  <button class={`day-ticket ${fit ? '' : 'nofit'} ${on.has(d) ? 'on' : ''}`} style={lineStyle(d)} aria-pressed={on.has(d)} onClick={() => go(d)}>
                    <span class="dt-line">{lineOf(d).name}</span>
                    <b>{fmtDay(d)}</b>
                    <span class="dt-meta">{on.has(d) ? 'on this line ✓' : onB.has(d) ? `on ${br?.name || 'Plan B'}` : fit ? (n ? `${n} stop${n > 1 ? 's' : ''} so far` : 'empty line') : 'not on, by its dates'}</span>
                  </button>
                  {br && !fixed && (
                    <button class={`dt-b ${onB.has(d) ? 'on' : ''}`} style={lineStyle(d)} aria-pressed={onB.has(d)} onClick={() => goB(d)}>
                      <Ico name="branch" /> {onB.has(d) ? `on ${br.name || 'Plan B'} ✓` : `${on.has(d) ? 'move to' : 'or'} ${br.name || 'Plan B'}`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Add a stop to a day (or its Plan B): from the wishlist, from another day, or something new. */
function AddStopSheet({ date, branch }) {
  const waiting = platform.value;
  const fit = waiting.filter((t) => fitsDay(t, date));
  const nofit = waiting.filter((t) => !fitsDay(t, date));
  const here = new Set((days.value[date]?.stops || []).concat(days.value[date]?.branch?.stops || []).map((s) => s.thing));
  const elsewhere = [...placement.value].filter(([id]) => !here.has(id)).map(([id, ps]) => ({ t: things.value[id], ps })).filter((x) => x.t);
  const add = (id) => {
    board(id, date, { branch });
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
  const b = plans.value[date]?.branch;
  // stops already on this day, on the other plan: move them across (not the fork or the rejoin)
  const dayB = days.value[date]?.branch;
  const across = !dayB
    ? []
    : (branch ? days.value[date].stops : dayB.stops).filter((s) => s.id !== dayB.from && s.id !== dayB.rejoin).map((s) => ({ s, t: things.value[s.thing] })).filter((x) => x.t);
  const move = (stopId) => {
    crossOver(date, stopId);
    sheet.value = null;
  };
  return (
    <div style={lineStyle(date)}>
      <h2 class="sheet-title">
        <LinePill date={date} /> {fmtDay(date)}
        {branch && b ? ` · ${b.name}` : ''}
      </h2>
      <button class="new-stop" onClick={() => (sheet.value = { type: 'thing', draft: { title: '', kind: 'event' }, boardTo: date, branch })}>
        <Ico name="plus" /> Something new
      </button>
      {across.length > 0 && (
        <>
          <h3 class="group-title">{branch ? `On the line · move to ${b?.name || 'Plan B'}` : `On ${b?.name || 'Plan B'} · move to the line`}</h3>
          <ul class="picks">
            {across.map(({ s, t }) => (
              <li key={s.id}>
                <button class="pick" onClick={() => move(s.id)}>
                  <KindIcon thing={t} />
                  <span>
                    <b>{t.title}</b>
                    <span class="muted">{branch ? 'leaves the line for the branch' : `leaves ${b?.name || 'Plan B'} for the line`}</span>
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
