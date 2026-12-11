import { render } from 'preact';
import './styles.css';
import { App } from './App.jsx';
import { settings } from './state.js';
import { paintTheme } from './components/theme.js';
import { startSync } from './sync.js';

paintTheme(settings.peek().theme);
document.documentElement.dataset.font = settings.peek().font || 'shoulders';

render(<App />, document.getElementById('app'));
startSync();
