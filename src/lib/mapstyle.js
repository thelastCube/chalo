// OpenFreeMap's Positron (no key), repainted like a printed transit map.
const BASE_URL = 'https://tiles.openfreemap.org/styles/positron';
let base;
export const loadBaseStyle = () =>
  (base ||= fetch(BASE_URL).then((r) => {
    if (!r.ok) throw new Error(`map style ${r.status}`);
    return r.json();
  }));

// matched to the app's three looks: daylight paper, night, and amber CRT phosphor
export const PALETTES = {
  day: { land: '#f4f2ee', water: '#d7e1e4', park: '#e3e8dc', resid: '#efece6', building: '#e7e3dc', road: '#ffffff', major: '#f6ecd2', casing: '#ddd8cf', path: '#e6e1d8', rail: '#cfc9be', label: '#7a756c', halo: '#f4f2ee', waterLabel: '#5e8593' },
  night: { land: '#0f1113', water: '#14232a', park: '#141c17', resid: '#121417', building: '#191c20', road: '#22262b', major: '#2c2a24', casing: '#0b0c0e', path: '#1d2024', rail: '#30353a', label: '#7b776f', halo: '#0f1113', waterLabel: '#5a8794' },
  crt: { land: '#070401', water: '#1e1405', park: '#0e0903', resid: '#0a0602', building: '#120c04', road: '#1f1506', major: '#3a2709', casing: '#070401', path: '#1a1105', rail: '#4a320e', label: '#8d5c17', halo: '#070401', waterLabel: '#d08a26' },
};

const DROP = /^(boundary|label_country|label_state|aeroway|road_shield|highway-shield|landcover_ice|landcover_glacier|poi)/;

export function themedStyle(style, theme) {
  const c = PALETTES[theme] || PALETTES.day;
  const s = structuredClone(style);
  s.layers = s.layers
    .filter((l) => !DROP.test(l.id))
    .map((l) => {
      const p = { ...(l.paint || {}) };
      const id = l.id;
      // match on type as well as id: e.g. waterway_line_label is a symbol layer
      if (l.type === 'background') p['background-color'] = c.land;
      else if (l.type === 'fill') {
        if (/^water/.test(id)) p['fill-color'] = c.water;
        else if (/park|wood|grass/.test(id)) p['fill-color'] = c.park;
        else if (/residential/.test(id)) p['fill-color'] = c.resid;
        else if (id === 'building') {
          p['fill-color'] = c.building;
          delete p['fill-outline-color'];
        } else if (/road_area/.test(id)) p['fill-color'] = c.road;
      } else if (l.type === 'line') {
        if (/waterway/.test(id)) p['line-color'] = c.water;
        else if (/casing/.test(id)) p['line-color'] = c.casing;
        else if (/motorway|major|trunk|primary/.test(id)) p['line-color'] = c.major;
        else if (/minor|secondary|tertiary|pier/.test(id)) p['line-color'] = c.road;
        else if (/path/.test(id)) p['line-color'] = c.path;
        else if (/rail/.test(id)) p['line-color'] = c.rail;
      } else if (l.type === 'symbol') {
        p['text-color'] = /water/.test(id) ? c.waterLabel : c.label;
        p['text-halo-color'] = c.halo;
        p['text-halo-width'] = 1.4;
      }
      return { ...l, paint: p };
    });
  return s;
}
