import { useEffect } from 'preact/hooks';
import { view, settings, picking, sheet } from './state.js';
import { Header, TabBar, Credit } from './components/Header.jsx';
import { LinesView } from './components/LinesView.jsx';
import { Itinerary } from './components/Itinerary.jsx';
import { MapView } from './components/MapView.jsx';
import { Sheet, Toast, StopPanel } from './components/Sheets.jsx';
import { paintTheme } from './components/theme.js';

export function App() {
  const v = view.value;
  const theme = settings.value.theme;
  useEffect(() => paintTheme(theme), [theme]);
  const font = settings.value.font || 'shoulders';
  useEffect(() => {
    document.documentElement.dataset.font = font;
  }, [font]);
  const s = sheet.value;
  const detail = s?.type === 'stop' ? s : null;
  return (
    <div class={`app view-${v} ${detail ? 'has-detail' : ''}`}>
      <Header />
      <div class="stage">
        <main>
          {v === 'lines' && <LinesView />}
          {v === 'map' && <MapView />}
          {v === 'itinerary' && <Itinerary />}
        </main>
        <aside class="detail" aria-label="Stop details" inert={!detail}>
          {detail && <StopPanel key={`${detail.date}|${detail.stopId}`} date={detail.date} stopId={detail.stopId} />}
        </aside>
        {detail && <div class="scrim" onClick={() => (sheet.value = null)} />}
      </div>
      <Credit />
      {!picking.value && <TabBar />}
      <Sheet />
      <Toast />
      <div class="crt-fx" aria-hidden="true" />
    </div>
  );
}
