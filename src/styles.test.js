import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

// The map's container must outrank MapLibre's `.maplibregl-map { position: relative }`,
// which loads after ours (the map is lazy-loaded), or the map collapses to 0px.
describe('map container CSS', () => {
  it('fills its frame with a selector stronger than one class', () => {
    const rule = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].find(([, sel, body]) => sel.split(',').some((x) => /\.map\b(?![-\w])/.test(x) && x.trim().split(/\s+/).length > 1) && /position:\s*absolute/.test(body));
    expect(rule, 'a descendant selector for .map with position: absolute').toBeTruthy();
    expect(rule[2]).toMatch(/height:\s*100%/);
  });
});
