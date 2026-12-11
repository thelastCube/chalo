// One 24px icon set, 1.6 stroke, round joins (after the coach mockups).
const P = {
  lines: (
    <>
      <path d="M8 2.5v19M16 2.5v19" />
      <circle cx="8" cy="7" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="8" cy="15.5" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="16" cy="11" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="16" cy="18.5" r="2.2" fill="currentColor" stroke="none" />
    </>
  ),
  rows: (
    <>
      <path d="M2.5 8h19M2.5 16h19" />
      <circle cx="7" cy="8" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="8" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="11" cy="16" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="16" r="2.2" fill="currentColor" stroke="none" />
    </>
  ),
  map: (
    <>
      <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z" />
      <path d="M9 4v13.5M15 6.5V20" />
    </>
  ),
  ticket: (
    <>
      <path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4z" />
      <path d="M15.5 6v2.2M15.5 10.9v2.2M15.5 15.8V18" />
    </>
  ),
  add: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v8M8 12h8" />
    </>
  ),
  plus: <path d="M12 6v12M6 12h12" />,
  minus: <path d="M6 12h12" />,
  walk: (
    <>
      <circle cx="13.2" cy="4.3" r="1.8" />
      <path d="M12.6 8 10.2 14l3 2.6.9 4.6M10.7 12.6 9.3 15.8 6.6 20.6M12.6 8l2.6 3.2 3 .9M12.6 8 9.6 9.6 8.2 12.6" />
    </>
  ),
  metro: (
    <>
      <rect x="5" y="3" width="14" height="15" rx="3.6" />
      <path d="M5 10.5h14M9.5 6.2h5M9 21.2l1.6-3.2M15 21.2 13.4 18" />
      <circle cx="8.8" cy="14.2" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="15.2" cy="14.2" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  road: (
    <>
      <path d="M3.5 16.5V10.5a4.5 4.5 0 0 1 4.5-4.5h6l4.5 6.5h1a1 1 0 0 1 1 1v3" />
      <path d="M3.5 12.5H12V6" />
      <circle cx="7" cy="17" r="2" />
      <circle cx="17.5" cy="17" r="2" />
      <path d="M9 17h6.5" />
    </>
  ),
  auto: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.8 16.2 12 8l3.2 8.2M10 13.4h4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  prev: <path d="M14.5 6 8.5 12l6 6" />,
  next: <path d="M9.5 6l6 6-6 6" />,
  up: <path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" />,
  down: <path d="M12 5v14M6.5 13.5 12 19l5.5-5.5" />,
  directions: (
    <>
      <path d="M12 2.8 21.2 12 12 21.2 2.8 12z" />
      <path d="M9.3 14.5v-2.3a1.6 1.6 0 0 1 1.6-1.6h4M12.8 8.4l2.2 2.2-2.2 2.2" />
    </>
  ),
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  warn: (
    <>
      <path d="M12 3.8 21.2 19.8H2.8z" />
      <path d="M12 10v4.4" />
      <circle cx="12" cy="17.1" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  event: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9.8h17M8 3v4M16 3v4" />
      <path d="m12 12.2 1.1 2.1 2.3.4-1.7 1.6.4 2.3-2.1-1.1-2.1 1.1.4-2.3-1.7-1.6 2.3-.4z" stroke-width="1.3" />
    </>
  ),
  space: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
      <rect x="7" y="7" width="10" height="10" />
      <path d="m7 14.5 3-3 2.5 2.5 1.6-1.6L17 15.3" />
    </>
  ),
  workshop: (
    <>
      <circle cx="6.5" cy="17.5" r="2.6" />
      <circle cx="17.5" cy="17.5" r="2.6" />
      <path d="M8.4 15.6 18 4M15.6 15.6 6 4" />
    </>
  ),
  food: (
    <>
      <path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0z" />
      <path d="M9 8.2c0-1.6 1.6-1.6 1.6-3.4M13.6 8.2c0-1.6 1.6-1.6 1.6-3.4" />
    </>
  ),
  other: <path d="M12 3.2l2.4 6.4 6.4 2.4-6.4 2.4L12 20.8l-2.4-6.4L3.2 12l6.4-2.4z" />,
  pin: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  home: (
    <>
      <path d="M3.5 11.2 12 4l8.5 7.2M6 9.5V20h12V9.5" />
      <path d="M10 20v-5h4v5" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  share: (
    <>
      <path d="M12 3.5v11M7.5 8 12 3.5 16.5 8" />
      <path d="M6 12.5V20h12v-7.5" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16z" />
      <path d="m13 7 4 4" />
    </>
  ),
  branch: (
    <>
      <path d="M6 3v18M6 8c0 4 12 2 12 7v6" />
      <circle cx="6" cy="8" r="2" fill="currentColor" stroke="none" />
      <circle cx="18" cy="17" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  punch: (
    <>
      <path d="M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3z" />
      <circle cx="12" cy="12" r="2.1" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2.2" />
      <circle cx="8" cy="17" r="2.2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9.8h17M8 3v4M16 3v4" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" />
    </>
  ),
};

export const MODE_ICON = { walk: 'walk', road: 'auto', metro: 'metro', set: 'clock', unknown: 'pin', same: 'walk' };

export function Ico({ name, class: cls = '', title }) {
  return (
    <svg class={`i ${cls}`} viewBox="0 0 24 24" aria-hidden={title ? undefined : 'true'} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      {P[name] || P.other}
    </svg>
  );
}
export const ICON_PATHS = P;
