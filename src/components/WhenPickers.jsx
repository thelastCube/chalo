// The add dialog's own date and time pickers, in place of the browser's.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { extraDays, lineStyle, today } from '../state.js';
import { addDays, dow, fmtDay, iso, parse, parseTime, toMin, toHHMM, weekendDays, weekendOf } from '../lib/dates.js';
import { Popover } from './bits.jsx';
import { Ico } from './icons.jsx';

const MONTH = (s) => parse(s).toLocaleString('en', { month: 'long', year: 'numeric' });
const firstOf = (s) => `${s.slice(0, 8)}01`;
const shiftMonth = (s, n) => {
  const d = parse(firstOf(s));
  d.setMonth(d.getMonth() + n);
  return iso(d);
};

/** A date, picked off a month of round days. Weekend days carry their line's colour. */
export function DateField({ value, onChange, placeholder = 'Any day', look }) {
  const [open, setOpen] = useState(false);
  const t0 = today.value;
  const [month, setMonth] = useState(firstOf(value || t0));
  useEffect(() => open && setMonth(firstOf(value || t0)), [open]);
  const start = addDays(month, -((dow(month) + 6) % 7)); // the Monday on or before the 1st
  const end = shiftMonth(month, 1);
  const weeks = Math.ceil(((parse(end) - parse(start)) / 864e5) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const isLine = (d) => weekendDays(weekendOf(d), extraDays.value).includes(d);
  const pick = (d) => {
    onChange(d);
    setOpen(false);
  };
  return (
    <span class="pick pop-anchor">
      <button type="button" class={`pick-btn ${value ? '' : 'empty'}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Ico name="calendar" />
        {value ? fmtDay(value) : placeholder}
      </button>
      <Popover portal open={open} onClose={() => setOpen(false)} label="Pick a date" class="cal-pop date-pop">
        <div class="pick-look" style={look}>
        <div class="cal-top">
          <button type="button" class="cal-nav" aria-label="Previous month" disabled={month <= firstOf(t0)} onClick={() => setMonth(shiftMonth(month, -1))}>
            ‹
          </button>
          <b>{MONTH(month)}</b>
          <button type="button" class="cal-nav" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
            ›
          </button>
        </div>
        <div class="cal">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x, i) => (
            <span key={`h${i}`} class="cal-h">
              {x}
            </span>
          ))}
          {cells.map((d) => {
            const out = d < month || d >= end;
            const past = d < t0 && d !== value;
            const line = isLine(d);
            return (
              <button
                type="button"
                key={d}
                class={`cal-d ${out ? 'out' : ''} ${past ? 'past' : ''} ${line ? 'line' : ''} ${d === value ? 'sel' : ''} ${d === t0 ? 'today' : ''}`}
                style={line ? lineStyle(d) : undefined}
                disabled={past}
                aria-pressed={d === value}
                onClick={() => pick(d)}
              >
                {parse(d).getDate()}
              </button>
            );
          })}
        </div>
        <div class="pick-foot">
          <button type="button" class="link" onClick={() => pick(t0)}>
            Today
          </button>
          {value && (
            <button type="button" class="link" onClick={() => pick(undefined)}>
              Any day
            </button>
          )}
        </div>
        </div>
      </Popover>
    </span>
  );
}

const STEP = 15;
/** At most four digits ("1930"), plus a colon or dot and am/pm. */
export const capDigits = (s) => {
  let n = 0;
  return s.replace(/[^\d:. apmAPM]/g, '').replace(/\d/g, (c) => (++n <= 4 ? c : ''));
};
const SLOTS = Array.from({ length: 1440 / STEP }, (_, i) => i * STEP);

/**
 * A time: type it whole ("19:30", "7.30pm", "730p") or scroll a day's
 * timetable, 00:00 to 23:45, run like a metro line with a stop every quarter.
 */
export function TimeField({ value, onChange, placeholder = 'Any time', guess = 18 * 60, label, look }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value || '');
  const [bad, setBad] = useState(false);
  useEffect(() => setText(value || ''), [value]);
  const typed = parseTime(text);
  const at = toMin(typed || value) ?? null; // what the timetable shows as chosen
  const commit = () => {
    if (!text.trim()) {
      setBad(false);
      if (value) onChange(undefined);
      return;
    }
    if (typed) {
      setBad(false);
      setText(typed);
      if (typed !== value) onChange(typed);
    } else setBad(true);
  };
  const pick = (m) => {
    const v = toHHMM(m);
    setBad(false);
    setText(v);
    onChange(v);
    setOpen(false);
  };
  return (
    <span class={`pick time pop-anchor ${bad ? 'bad' : ''}`}>
      <Ico name="clock" />
      <input
        class="pick-in"
        value={text}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        spellcheck={false}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        maxLength={7}
        onInput={(e) => {
          const v = capDigits(e.currentTarget.value);
          if (v !== e.currentTarget.value) e.currentTarget.value = v; // a fifth digit just doesn't go in
          setText(v);
          setBad(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Tab') setOpen(false);
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            if (parseTime(text) || !text.trim()) setOpen(false);
          }
        }}
      />
      {value && (
        <button type="button" class="pick-x" aria-label="Clear the time" onClick={() => (setText(''), onChange(undefined))}>
          <Ico name="close" />
        </button>
      )}
      <Popover portal open={open} onClose={() => setOpen(false)} label="Pick a time" class="time-pop">
        <div class="pick-look" style={look}>
          <Timetable at={at} guess={guess} onPick={pick} />
          <p class="pick-tip">{bad ? 'Can’t read that time. Try 19:30 or 7.30pm.' : 'Or type it: 1930, 19:30, 7.30pm'}</p>
        </div>
      </Popover>
    </span>
  );
}

function Timetable({ at, guess, onPick }) {
  const ref = useRef(null);
  const near = at == null ? null : Math.floor(at / STEP) * STEP;
  // bring the chosen time (or a likely one) to the middle when it opens or the typing moves it
  useLayoutEffect(() => {
    const box = ref.current;
    const row = box?.querySelector(`[data-m="${near ?? Math.floor(guess / STEP) * STEP}"]`);
    if (row) box.scrollTop = row.offsetTop - box.clientHeight / 2 + row.offsetHeight / 2;
  }, [near]);
  return (
    <ol class="tt" ref={ref}>
      {SLOTS.map((m) => {
        const hour = m % 60 === 0;
        const on = m === near;
        return (
          <li key={m} data-m={m} class={`tt-r ${hour ? 'hr' : ''} ${on ? 'on' : ''} ${m < 6 * 60 ? 'night' : ''}`}>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(on && at != null ? at : m)}>
              <span class="tt-stop" />
              <span class="tt-t">{on && at != null ? toHHMM(at) : toHHMM(m)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const short = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}${m % 60 === 30 ? '½' : m % 60 ? `:${m % 60}` : ''}h`);

/** How long you stay: a pop-up of stays, with the kind's usual one first. */
export function StayField({ value, onChange, options, fmt, usual, look }) {
  const [open, setOpen] = useState(false);
  const pick = (m) => {
    onChange(m);
    setOpen(false);
  };
  return (
    <span class="pick pop-anchor">
      <button type="button" class="pick-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Ico name="clock" />
        {value ? fmt(value) : usual}
      </button>
      <Popover portal open={open} onClose={() => setOpen(false)} label="How long you stay" class="stay-pop">
        <div class="pick-look" style={look}>
          <button type="button" class={`stay-k usual ${value ? '' : 'on'}`} aria-pressed={!value} onClick={() => pick(undefined)}>
            {usual}
          </button>
          <div class="stay-grid">
            {options.map((m) => (
              <button type="button" key={m} class={`stay-k ${value === m ? 'on' : ''}`} aria-pressed={value === m} onClick={() => pick(m)}>
                {short(m)}
              </button>
            ))}
          </div>
        </div>
      </Popover>
    </span>
  );
}
