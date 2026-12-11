import { useEffect, useState } from 'preact/hooks';
import { nextUp, today, sheet, view, platform, plans, weekendDates, weekend, weekends, pickedWeekend, mapDay, settings, extraDays, openNewThing, lineOf } from '../state.js';
import { fmtDay, fmtTime, weekendDays, weekendLabel, fmtRange, dayName } from '../lib/dates.js';
import { Mark, Flap, Popover } from './bits.jsx';
import { WeekendLine } from './Sheets.jsx';
import { Ico } from './icons.jsx';
import { setTheme, THEMES, THEME_LABEL } from './theme.js';

/** What the sign cycles through: the next stop, each line, any warning, the wishlist. */
function frames() {
  const out = [];
  const n = nextUp.value;
  if (n) {
    const when = n.date === today.value ? 'Today' : fmtDay(n.date);
    out.push({ k: n.now ? 'Now at' : 'Next stop', v: n.row.thing.place || n.row.thing.title, m: `${when} ${fmtTime(n.row.start)}` });
  } else out.push({ k: 'No trains yet', v: 'Board something from the itinerary', m: '' });
  for (const d of weekendDates.value) {
    const p = plans.value[d];
    if (!p?.stops.length) continue;
    out.push({ k: `${lineOf(d).name} line`, v: `${dayName(d)} · ${p.stops.length} stop${p.stops.length > 1 ? 's' : ''}`, m: `home by ${fmtTime(p.end)}` });
    for (const r of p.stops) for (const w of r.warnings) out.push({ k: 'Mind the gap', v: w, m: fmtDay(d), warn: true });
  }
  const wish = platform.value.length;
  if (wish) out.push({ k: 'Itinerary', v: `${wish} thing${wish > 1 ? 's' : ''} on the wishlist`, m: '' });
  return out;
}

function Sign() {
  const [i, setI] = useState(0);
  const [hi, setHi] = useState(false);
  useEffect(() => {
    const a = setInterval(() => setI((x) => x + 1), 5200);
    const b = setInterval(() => setHi((x) => !x), 4100);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, []);
  const F = frames();
  const f = F[i % F.length];
  return (
    <div class={`sign ${f.warn ? 'warn' : ''}`}>
      <button class="sign-brand" onClick={() => (view.value = 'lines')} aria-label="Chalo, back to Lines">
        <Mark />
        <span class="sign-word">{hi ? <Flap text="चलो" lang="hi" /> : <Flap text="CHALO" />}</span>
      </button>
      <span class="sign-arrows" aria-hidden="true">
        {[0, 1, 2].map((k) => (
          <svg key={k} viewBox="0 0 10 16">
            <path d="M2 2l6 6-6 6" />
          </svg>
        ))}
      </span>
      <div class="sign-msg" role="status" aria-label={`${f.k}: ${f.v}. ${f.m}`}>
        <span class="sign-k">{f.k}</span>
        <Flap text={f.v} class="sign-v" />
        {f.m && <span class="sign-m">{f.m}</span>}
      </div>
    </div>
  );
}

const VIEWS = [
  ['lines', 'Lines', 'lines'],
  ['map', 'Map', 'map'],
  ['itinerary', 'Itinerary', 'ticket'],
];

function ViewKeys() {
  const v = view.value;
  const n = platform.value.length;
  const text = settings.value.tabText !== false;
  return (
    <nav class={`keys views ${text ? '' : 'bare'}`} aria-label="Views">
      {VIEWS.map(([key, label, icon]) => (
        <button key={key} class="key" aria-current={v === key ? 'page' : undefined} aria-label={text ? undefined : label} title={label} onClick={() => (view.value = key)}>
          <span class="lamp" aria-hidden="true" />
          <Ico name={icon} />
          {text && <span>{label}</span>}
          {key === 'itinerary' && n > 0 && <b class="count">{n}</b>}
        </button>
      ))}
    </nav>
  );
}

function WeekendSwitch() {
  const list = weekends.value;
  const cur = weekend.value;
  const i = list.indexOf(cur);
  const [open, setOpen] = useState(false);
  const iconOnly = settings.value.tabText === false;
  const go = (w) => {
    pickedWeekend.value = w;
    mapDay.value = null;
  };
  return (
    <div class={`wk pop-anchor ${iconOnly ? 'bare' : ''}`}>
      <button class="wk-step" disabled={i <= 0} onClick={() => go(list[i - 1])} aria-label="Earlier weekend">
        <Ico name="prev" />
      </button>
      <button
        class={`wk-now ${iconOnly ? 'sq' : ''}`}
        onClick={() => setOpen(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Pick a weekend. Showing ${weekendLabel(cur, list[0])}, ${fmtRange(weekendDays(cur, extraDays.value))}`}
        title={iconOnly ? `${weekendLabel(cur, list[0])} · ${fmtRange(weekendDays(cur, extraDays.value))}` : undefined}
      >
        {iconOnly ? (
          <Ico name="calendar" />
        ) : (
          <>
            <small>{weekendLabel(cur, list[0])}</small>
            <b>{fmtRange(weekendDays(cur, extraDays.value))}</b>
          </>
        )}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align="center" label="Pick a weekend" class="wk-pop">
        <WeekendLine onPick={() => setOpen(false)} />
      </Popover>
      <button class="wk-step" disabled={i >= list.length - 1} onClick={() => go(list[i + 1])} aria-label="Later weekend">
        <Ico name="next" />
      </button>
    </div>
  );
}

/** The theme dial: a knob with three detents, Day, Night and CRT. */
function ThemeDial() {
  const t = settings.value.theme;
  const i = Math.max(0, THEMES.indexOf(t));
  const next = THEMES[(i + 1) % THEMES.length];
  return (
    <div class="dial">
      <button class="dial-knob" onClick={() => setTheme(next)} aria-label={`Theme: ${THEME_LABEL[t]}. Turn to ${THEME_LABEL[next]}`} title={`${THEME_LABEL[t]} · turn for ${THEME_LABEL[next]}`} style={{ '--a': `${(i - 1) * 50}deg` }}>
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle class="dk-ring" cx="20" cy="20" r="17" />
          <circle class="dk-cap" cx="20" cy="20" r="12.5" />
          <g class="dk-ptr">
            <path d="M20 9.5v8" />
          </g>
        </svg>
      </button>
    </div>
  );
}

export function Header() {
  return (
    <header class="ceiling">
      <Sign />
      <ViewKeys />
      <WeekendSwitch />
      <button class={`key add-key ${settings.value.tabText !== false ? '' : 'sq'}`} onClick={() => openNewThing()} aria-label="Add" title="Add">
        <Ico name="plus" />
        {settings.value.tabText !== false && <span>Add</span>}
      </button>
      <ThemeDial />
      <button class="key sq" onClick={() => (sheet.value = { type: 'menu' })} aria-label="Settings and backup" title="Settings">
        <Ico name="settings" />
      </button>
    </header>
  );
}

/** Phones: the views as a bar along the bottom. */
export function TabBar() {
  const v = view.value;
  const n = platform.value.length;
  return (
    <nav class="tabbar" aria-label="Views">
      {VIEWS.map(([key, label, icon]) => (
        <button key={key} aria-current={v === key ? 'page' : undefined} onClick={() => (view.value = key)}>
          <Ico name={icon} />
          <span>{label}</span>
          {key === 'itinerary' && n > 0 && <b class="count">{n}</b>}
        </button>
      ))}
      <button onClick={() => openNewThing()}>
        <Ico name="add" />
        <span>Add</span>
      </button>
    </nav>
  );
}

export function Credit() {
  return (
    <footer class="credit">
      <span>
        Coupled by Claude while{' '}
        <a href="https://github.com/thelastCube" target="_blank" rel="noreferrer">
          Chai
        </a>{' '}
        watched from the platform
      </span>
      <span class="credit-r">Map data © OpenStreetMap contributors</span>
    </footer>
  );
}

