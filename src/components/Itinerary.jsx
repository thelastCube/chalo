import { useState } from 'preact/hooks';
import { platform, things, placement, weekendDates, today, sheet, openNewThing, setVisited, deleteThing, weekend, weekends, hasDemo, clearDemo, lineStyle } from '../state.js';
import { availableOn, whenText } from '../lib/timeline.js';
import { KINDS, kindOf } from '../lib/kinds.js';
import { parseCoords } from '../lib/geo.js';
import { weekendLabel, fmtDay } from '../lib/dates.js';
import { KindIcon, DemoNote } from './bits.jsx';
import { Ico } from './icons.jsx';

const gone = (t, day) => (t.to || t.from) && (t.to || t.from) < day;

export function Itinerary() {
  const [kind, setKind] = useState('all');
  const day = today.value;
  const wk = weekendDates.value.filter((d) => d >= day);
  const pick = (t) => kind === 'all' || t.kind === kind;
  const list = platform.value.filter(pick);
  const riding = [...placement.value.keys()]
    .map((id) => things.value[id])
    .filter((t) => t && !t.visited && pick(t));
  const groups = [
    [`Works ${weekendLabel(weekend.value, weekends.value[0]).toLowerCase()}`, list.filter((t) => !gone(t, day) && (t.from || t.to) && wk.some((d) => availableOn(t, d)))],
    ['Later on', list.filter((t) => !gone(t, day) && (t.from || t.to) && !wk.some((d) => availableOn(t, d)))],
    ['Whenever', list.filter((t) => !t.from && !t.to)],
    ['Missed the train', list.filter((t) => gone(t, day))],
    ['Already riding', riding],
  ];
  const punched = Object.values(things.value)
    .filter((t) => t.visited && pick(t))
    .sort((a, b) => String(b.visited).localeCompare(String(a.visited)));
  let n = 0;

  return (
    <section class="itinerary">
      <header class="pf-head">
        <h1>Itinerary</h1>
        <p class="dek">Everything you want to get to. The wishlist waits here until it rides a line; the bands show which days it’s on.</p>
      </header>
      <DemoNote hasDemo={hasDemo.value} onClear={clearDemo} />
      <QuickAdd />
      <div class="keys kinds" role="radiogroup" aria-label="Show">
        {[['all', { label: 'All' }], ...Object.entries(KINDS)].map(([k, v]) => (
          <button key={k} role="radio" aria-checked={kind === k} class="key" onClick={() => setKind(k)}>
            <span class="lamp" />
            {k !== 'all' && <KindIcon kind={k} />} {v.label}
          </button>
        ))}
      </div>

      {!Object.keys(things.value).length && (
        <p class="pf-empty">The wishlist’s empty. Type something you heard about up there, or tap Add.</p>
      )}

      {groups.map(([title, items]) =>
        items.length ? (
          <div class="group" key={title}>
            <h3 class="group-title">
              <span class="plate-no">{String(++n).padStart(2, '0')}</span>
              {title}
              <small>{items.length}</small>
            </h3>
            <div class="tickets">
              {items.map((t) => (
                <Ticket key={t.id} t={t} gone={gone(t, day)} />
              ))}
            </div>
          </div>
        ) : null,
      )}

      {punched.length > 0 && (
        <details class="group punched">
          <summary class="group-title">
            <span class="plate-no">✓</span>Punched tickets <small>{punched.length}</small>
          </summary>
          <div class="tickets">
            {punched.map((t) => (
              <Ticket key={t.id} t={t} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

/** A ticket. Its stub carries a band of colour for every day it rides. */
export function Ticket({ t, gone }) {
  const on = placement.value.get(t.id) || [];
  const edit = () => (sheet.value = { type: 'thing', draft: t });
  return (
    <article class={`ticket ${gone ? 'gone' : ''} ${t.visited ? 'is-punched' : ''} ${on.length ? 'riding' : ''}`}>
      <div class="stub">
        {on.length > 0 && (
          <span class="bands" aria-hidden="true">
            {on.map((x) => (
              <i key={x.date} style={lineStyle(x.date)} class={x.path ? 'b' : ''} />
            ))}
          </span>
        )}
        <span class="stub-ico">
          <KindIcon thing={t} />
        </span>
        <span class="stub-kind">{kindOf(t).label}</span>
      </div>
      <button class="tk-body" onClick={edit} aria-label={`Edit ${t.title}`}>
        <span class="tk-title">{t.title}</span>
        <span class="tk-where">{t.place || <i>no place yet</i>}</span>
        <span class="tk-when">{whenText(t)}</span>
        {on.length > 0 && (
          <span class="tk-on">
            {on.map((x) => (
              <span key={x.date} class="pill" style={lineStyle(x.date)}>
                {fmtDay(x.date)}
                {x.path ? ` · ${x.path}` : ''}
              </span>
            ))}
          </span>
        )}
      </button>
      <div class="tk-acts">
        {t.visited ? (
          <button class="link" onClick={() => setVisited(t.id, false)}>
            Unpunch
          </button>
        ) : gone ? (
          <button class="link" onClick={() => deleteThing(t.id)}>
            Let it go
          </button>
        ) : (
          <button class="key board-btn" onClick={() => (sheet.value = { type: 'board', thingId: t.id })} aria-label={on.length ? `Days for ${t.title}` : `Board ${t.title}`}>
            {on.length ? 'Days' : 'Board'} <Ico name="next" />
          </button>
        )}
      </div>
      {t.visited && <span class="punch-stamp">PUNCHED</span>}
    </article>
  );
}

/** One field: type a name or paste a link, then fill in the rest. */
function QuickAdd() {
  const [q, setQ] = useState('');
  const go = (e) => {
    e.preventDefault();
    const text = q.trim();
    if (!text) return openNewThing();
    const isUrl = /^https?:\/\//i.test(text);
    const coords = parseCoords(text);
    openNewThing(isUrl ? { url: text, title: '', ...(coords || {}) } : { title: text });
    setQ('');
  };
  return (
    <form class="quick" onSubmit={go}>
      <Ico name="ticket" />
      <input value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder="Heard about something? Name it or paste a link…" aria-label="Add something" />
      <button type="submit" class="key dark">
        Add
      </button>
    </form>
  );
}
