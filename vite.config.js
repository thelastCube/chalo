import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig(({ command }) => ({
  plugins: [preact()],
  // GitHub Pages serves the build at thelastcube.github.io/chalo/; dev stays at the root
  base: command === 'build' ? '/chalo/' : '/',
  server: { host: true },
  test: { environment: 'node' },
}));
