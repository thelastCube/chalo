import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { saveThing, deleteThing, board, sheet, picking, view, say, placement, lineOf, lineStyle, settings, weekendDates, today, weekends, boardableDays, extraDays, addDay } from '../state.js';
import { KINDS } from '../lib/kinds.js';
import { hasLoc, parseCoords, searchPlaces } from '../lib/geo.js';
import { fmtDay, weekendOf, weekendDays, weekendLabel, toMin, toHHMM } from '../lib/dates.js';
import { KindIcon } from './bits.jsx';
import { Ico } from './icons.jsx';
import { DateField, TimeField, StayField } from './WhenPickers.jsx';

const STAYS = [30, 45, 60, 90, 120, 150, 180, 240];
const fmtStay = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`);

/** A made-up QR code for the slip, the same every time for a serial. */
function QR({ seed, n = 21 }) {
  let x = Number(seed) || 1;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const finder = (i, j) => {
    for (const [a, b] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      const u = i - a;
      const v = j - b;
      if (u >= 0 && u < 7 && v >= 0 && v < 7) return { on: u === 0 || u === 6 || v === 0 || v === 6 || (u >= 2 && u <= 4 && v >= 2 && v <= 4) };
      if (u >= -1 && u <= 7 && v >= -1 && v <= 7) return { on: false };
    }
    return null;
  };
  let d = '';
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const f = finder(i, j);
      if (f ? f.on : rnd() < 0.48) d += `M${i} ${j}h1v1h-1z`;
    }
  return (
    <svg class="sl-qr" viewBox={`-1 -1 ${n + 2} ${n + 2}`} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/**
 * A conductor's ticket punch: shaded steel jaws and rubber handles, crossed
 * at a rivet like pliers. It comes down from above (bigger, its shadow far
 * and soft), lands with its die on the hole as the jaws close, and lifts
 * away. The die's face is at (106, 46), which sits on the hole.
 */
function Puncher() {
  return (
    <span class="pp-wrap" aria-hidden="true">
      <svg class="pp" viewBox="0 0 120 80" width="120" height="80">
        <defs>
          <linearGradient id="ppSteel" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#eeeae0" />
            <stop offset="0.45" stop-color="#a39e92" />
            <stop offset="1" stop-color="#4f4c46" />
          </linearGradient>
          <radialGradient id="ppRivet" cx="0.35" cy="0.3" r="0.75">
            <stop offset="0" stop-color="#ffffff" />
            <stop offset="0.35" stop-color="#c4bfb3" />
            <stop offset="1" stop-color="#3f3d39" />
          </radialGradient>
        </defs>
        {/* one arm: the anvil under the ticket and the upper handle */}
        <g class="pp-b">
          <path class="pp-steel" d="M80 43 L112 48 Q119 49.5 118 53 L115 57 L84 52 Z" />
          <path class="pp-bar" d="M78 38 C 62 33, 40 24, 12 16" />
          <path class="pp-grip" d="M46 26.5 C 34 22.5, 22 19, 12 16" />
          <path class="pp-shine" d="M76 35.6 C 60 31, 40 22, 14 13.8" />
        </g>
        <g class="pp-spring">
          <path d="M60 36 l3.5 3.5 -3.5 3 3.5 3 -3.5 3 3.5 3" />
        </g>
        {/* the other: the jaw with the die, and the lower handle */}
        <g class="pp-a">
          <path class="pp-bar" d="M78 43 C 62 48, 40 56, 12 63" />
          <path class="pp-grip" d="M46 54.5 C 34 58, 22 61, 12 63" />
          <path class="pp-shine" d="M76 41.2 C 60 46, 40 54, 14 60.8" />
          <path class="pp-steel" d="M72 33 Q92 29.5 111 34 Q116 35.2 115 39 L111 41 L76 44 Z" />
          <rect class="pp-steel" x="102" y="38.5" width="8" height="7.5" rx="1" />
          <ellipse cx="106" cy="46" rx="4" ry="1.6" fill="#24231f" />
        </g>
        <circle cx="78" cy="40" r="5.5" fill="url(#ppRivet)" stroke="#2b2a27" stroke-width="0.8" />
      </svg>
    </span>
  );
}

/** The add/edit dialog, printed like a metro QR ticket: a paper slip with a tear-off foot. */
export function ThingForm({ draft: initial, boardTo, branch }) {
  const [d, setD] = useState({ kind: 'event', ...initial });
  const set = (patch) => setD((x) => ({ ...x, ...patch }));
  const k = KINDS[d.kind] || KINDS.other;
  const isNew = !initial.id;
  const onDays = (!isNew && placement.value.get(initial.id)) || [];
  const close = () => (sheet.value = null);
  const serial = useMemo(() => String(Math.floor(Math.random() * 900000) + 100000), []);
  // the days it rides: punch a day's ticket to put it on that line
  const [ride, setRide] = useState(() => (boardTo ? [boardTo] : []));
  const [more, setMore] = useState([]); // days picked from "any other day"
  const [others, setOthers] = useState(false);
  // a date you set yourself narrows the tickets to that one day, whatever day it is
  const [pinned, setPinned] = useState(null);
  const offered = pinned ? [pinned] : [...new Set([...weekendDates.value.filter((x) => x >= today.value), ...(boardTo ? [boardTo] : []), ...more])].sort();
  const toggle = (x) => setRide((r) => (r.includes(x) ? r.filter((y) => y !== x) : [...r, x].sort()));
  const later = pinned ? [] : boardableDays.value.filter((x) => !offered.includes(x));
  const pickOther = (x) => {
    setMore((m) => [...m, x]);
    setRide((r) => [...r, x].sort());
    setOthers(false);
  };
  const first = ride[0];
  // punching a day fills in the date (one day: On; several: from the first to the last),
  // and keeps doing so until you set the date yourself
  const autoDate = useRef(null);
  useEffect(() => {
    if (!isNew) return;
    setD((x) => {
      const a = autoDate.current;
      const ours = (x.from == null && x.to == null) || (a && x.from === a.from && x.to === a.to);
      if (!ours) return x;
      const next = { from: ride[0], to: ride.length > 1 ? ride.at(-1) : undefined };
      autoDate.current = next;
      return { ...x, ...next };
    });
  }, [ride.join(',')]);
  // and the other way: a date you pick leaves just that day's ticket, punched (a weekday
  // too: saving adds it as a day, to the weekend it leads into). "Any day" brings them all back.
  const pickDate = (v) => {
    set({ from: v, to: undefined });
    if (!isNew) return;
    autoDate.current = null; // your date now: punching no longer moves it
    if (!v && pinned && ride.includes(pinned)) setMore((m) => [...new Set([...m, pinned])]); // keep its card in sight
    setPinned(v || null);
    setOthers(false);
    if (v) setRide([v]);
  };

  const save = (e) => {
    e.preventDefault();
    if (!d.title?.trim()) return;
    const clean = { ...d };
    if (clean.to && clean.from && clean.to < clean.from) [clean.from, clean.to] = [clean.to, clean.from];
    const id = saveThing(clean);
    if (ride.length) {
      for (const x of ride) {
        if (!weekendDays(weekendOf(x), extraDays.value).includes(x)) addDay(x);
        board(id, x, { branch: x === boardTo && branch });
      }
      say(`All aboard for ${ride.map(fmtDay).join(' and ')}`);
    } else if (isNew) say('On the wishlist. Put it on a day when you’re ready.');
    sheet.value = null;
  };

  const pickOnMap = () => {
    picking.value = { for: 'thing', draft: d, boardTo, branch, back: view.peek() };
    sheet.value = null;
    view.value = 'map';
  };

  // no end unless you give one: how long you stay says when you leave
  const [showEnd, setShowEnd] = useState(false);
  const stay = d.mins || (k.fixed && d.start && d.end ? Math.max(15, toMin(d.end) - toMin(d.start)) : k.mins || 60);
  const whenHint = !d.start
    ? `${d.from ? '' : 'No date: any day works. '}${k.fixed ? 'No start time: it fits wherever you put it.' : 'No hours: open whenever you get there.'}`
    : k.fixed
      ? `You’d leave around ${toHHMM(toMin(d.start) + stay)}${d.end && !d.mins ? ', when it ends' : `, after ${fmtStay(stay)}`}.`
      : `Open from ${d.start}${d.end ? ` till ${d.end}` : ''}. You stay ${fmtStay(stay)} once you’re there.`;
  const look = first ? lineStyle(first) : { '--c': 'var(--ink)', '--on': 'var(--bg)' };
  const home = settings.value.home;
  const type = isNew ? (ride.length > 1 ? `Return journey · ${ride.length} days` : ride.length ? `Single journey${branch && first === boardTo ? ' · Plan B' : ''}` : 'Wishlist pass') : 'Amended ticket';
  return (
    <form class="ticket-form slip" onSubmit={save} style={look}>
      <div class="tf-main">
        <header class="sl-head">
          <span class="tf-brand">
            CHALO <span lang="hi">चलो</span>
          </span>
          <span class="sl-type">{type}</span>
          <button type="button" class="icon-btn" onClick={close} aria-label="Close">
            <Ico name="close" />
          </button>
        </header>

        <div class="sl-route" aria-hidden="true">
          <div class="sl-end">
            <small>From</small>
            <b>{home?.name || 'Home'}</b>
          </div>
          <span class="sl-line">
            <i />
            <KindIcon kind={d.kind} />
            <i />
          </span>
          <div class="sl-end to">
            <small>To</small>
            <b>{d.title?.trim() || 'Somewhere new'}</b>
          </div>
        </div>
        <h2 class="sl-meta">
          {isNew ? (ride.length ? `New stop · ${ride.map((x) => `${fmtDay(x)} · ${lineOf(x).name} line`).join(' + ')}` : 'Something to visit · any day') : `Edit · № ${serial}`}
        </h2>

        {isNew && offered.length > 0 && (
          <div class="field">
            <span>{pinned ? 'Ride on · the day you picked' : 'Ride on · punch a day, or none for the wishlist'}</span>
            <div class="punch-days">
              {offered.map((x) => {
                const on = ride.includes(x);
                return (
                  <button type="button" key={x} class={`punch-day ${on ? 'on' : ''}`} style={lineStyle(x)} aria-pressed={on} onClick={() => toggle(x)}>
                    <span class="pd-band" />
                    <small>{lineOf(x).name}</small>
                    <b>{fmtDay(x)}</b>
                    <span class="pd-hole" aria-hidden="true" />
                    {on && <span class="pd-chad" aria-hidden="true" />}
                    {on && <Puncher />}
                  </button>
                );
              })}
              {later.length > 0 && (
                <button type="button" class="punch-day other" aria-expanded={others} onClick={() => setOthers(!others)}>
                  <small>Not this weekend</small>
                  <b>Any other day</b>
                  <Ico name={others ? 'up' : 'calendar'} />
                </button>
              )}
            </div>
            {others && (
              <div class="other-days">
                {weekends.value
                  .map((w) => [w, later.filter((x) => weekendOf(x) === w)])
                  .filter(([, ds]) => ds.length)
                  .map(([w, ds]) => (
                    <div key={w} class="od-week">
                      <small>{weekendLabel(w, weekends.value[0])}</small>
                      <div>
                        {ds.map((x) => (
                          <button type="button" key={x} class="od-day" style={lineStyle(x)} onClick={() => pickOther(x)}>
                            <i />
                            {fmtDay(x)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        <label class="field big">
          <span>What</span>
          <input value={d.title || ''} onInput={(e) => set({ title: e.currentTarget.value })} placeholder="e.g. Block printing at Sunder Nursery" autoFocus={isNew} required />
        </label>

        <div class="field">
          <span>Kind</span>
          <div class="kinds">
            {Object.entries(KINDS).map(([key, v]) => (
              <button type="button" key={key} class="kind-chip" aria-pressed={d.kind === key} onClick={() => set({ kind: key })}>
                <KindIcon kind={key} /> {v.label}
              </button>
            ))}
          </div>
        </div>

        <PlaceField d={d} set={set} onPick={pickOnMap} />

        <fieldset class="field when">
          <legend>When</legend>
          <div class="pair">
            <div class="wf">
              <span>On</span>
              <DateField look={look} value={d.from} onChange={pickDate} />
            </div>
            <div class="wf">
              <span>{k.fixed ? 'Starts' : 'Opens'}</span>
              <TimeField look={look} value={d.start} onChange={(v) => set({ start: v })} guess={k.fixed ? 18 * 60 : 10 * 60} label={k.fixed ? 'Starts at' : 'Opens at'} />
            </div>
          </div>
          {d.to && d.to !== d.from && (
            <p class="hint">
              Runs till {fmtDay(d.to)}.{' '}
              <button type="button" class="link" onClick={() => set({ to: undefined })}>
                Just the one day
              </button>
            </p>
          )}
          <div class="pair">
            <div class="wf">
              <span>Stay about</span>
              <StayField
                look={look}
                value={d.mins}
                onChange={(m) => set({ mins: m })}
                options={STAYS}
                fmt={fmtStay}
                usual={k.fixed && d.start && d.end ? 'As long as it runs' : `${fmtStay(k.mins || 60)} · usual`}
              />
            </div>
            {d.end || showEnd ? (
              <div class="wf">
                <span>{k.fixed ? 'Ends' : 'Closes'}</span>
                <TimeField
                  look={look}
                  value={d.end}
                  onChange={(v) => {
                    set({ end: v });
                    if (!v) setShowEnd(false);
                  }}
                  guess={(toMin(d.start) ?? (k.fixed ? 18 * 60 : 10 * 60)) + (k.fixed ? 120 : 8 * 60)}
                  label={k.fixed ? 'Ends at' : 'Closes at'}
                />
              </div>
            ) : (
              <div class="wf">
                <span>&nbsp;</span>
                <button type="button" class="add-end" onClick={() => setShowEnd(true)}>
                  <Ico name="plus" /> {k.fixed ? 'Ends at' : 'Closes at'}
                </button>
              </div>
            )}
          </div>
          <p class="hint">{whenHint}</p>
        </fieldset>

        <label class="field">
          <span>Link</span>
          <input type="url" value={d.url || ''} onInput={(e) => set({ url: e.currentTarget.value || undefined })} placeholder="Instagram, Insider, Luma…" />
        </label>

        <label class="field">
          <span>Notes</span>
          <textarea rows={2} value={d.notes || ''} onInput={(e) => set({ notes: e.currentTarget.value || undefined })} placeholder="Who’s coming, what to carry, RSVP…" />
        </label>
        {onDays.length > 0 && <p class="hint">Riding on {onDays.map((x) => fmtDay(x.date)).join(', ')}.</p>}
      </div>

      <footer class="sl-foot">
        <QR seed={serial} />
        <div class="sl-foot-t">
          <small>Admit one · valid {ride.length ? ride.map(fmtDay).join(', ') : 'any day'}</small>
          <b>{ride.length ? ride.map((x) => lineOf(x).name).join(' + ') : 'Wishlist'}</b>
          <span class="tf-serial">№ {serial}</span>
          {!isNew && (
            <button
              type="button"
              class="danger link"
              onClick={() => {
                deleteThing(initial.id);
                sheet.value = null;
              }}
            >
              Delete
            </button>
          )}
        </div>
        <button type="submit" class="punch-btn" disabled={!d.title?.trim()}>
          <Ico name="punch" />
          {ride.length ? 'Save & board' : isNew ? 'Punch it in' : 'Save'}
        </button>
      </footer>
    </form>
  );
}

function PlaceField({ d, set, onPick }) {
  const [q, setQ] = useState(d.place || '');
  const [results, setResults] = useState([]);
  const [state, setState] = useState('idle'); // idle | busy | err
  const [open, setOpen] = useState(false);
  const timer = useRef();

  useEffect(() => {
    clearTimeout(timer.current);
    if (!open || q.trim().length < 3) return setResults([]);
    const ctl = new AbortController();
    timer.current = setTimeout(() => {
      setState('busy');
      searchPlaces(q.trim(), ctl.signal)
        .then((r) => {
          setResults(r);
          setState('idle');
        })
        .catch((e) => e.name !== 'AbortError' && setState('err'));
    }, 380);
    return () => {
      clearTimeout(timer.current);
      ctl.abort();
    };
  }, [q, open]);

  const onInput = (e) => {
    const v = e.currentTarget.value;
    const c = parseCoords(v);
    if (c) {
      set({ ...c });
      setOpen(false);
      say('Pinned from that link');
      return;
    }
    setQ(v);
    setOpen(true);
    set({ place: v || undefined });
  };

  return (
    <div class="field place">
      <span>Where</span>
      <div class="place-row">
        <input value={q} onInput={onInput} placeholder="Search a place, or paste a Google Maps link" aria-label="Where" />
        <button type="button" class="key" onClick={onPick}>
          <Ico name="pin" />
          {hasLoc(d) ? 'Move pin' : 'Pick on map'}
        </button>
      </div>
      <p class="hint">
        {hasLoc(d) ? (
          <>
            <span class="pinned">● pinned</span> {d.lat.toFixed(4)}, {d.lng.toFixed(4)} ·{' '}
            <button type="button" class="link" onClick={() => set({ lat: undefined, lng: undefined })}>
              unpin
            </button>
          </>
        ) : (
          'No pin: it’ll sit on the line, just without travel times.'
        )}
        {state === 'busy' && ' · searching…'}
        {state === 'err' && ' · search is offline, pick on the map instead'}
      </p>
      {open && results.length > 0 && (
        <ul class="results" role="listbox">
          {results.map((r) => (
            <li key={`${r.lat},${r.lng}`}>
              <button
                type="button"
                onClick={() => {
                  set({ place: r.name, lat: r.lat, lng: r.lng, title: d.title || r.name });
                  setQ(r.name);
                  setOpen(false);
                }}
              >
                <b>{r.name}</b>
                <span>{r.area}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
