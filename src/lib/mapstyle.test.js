import { describe, expect, it } from 'vitest';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { themedStyle } from './mapstyle.js';

// Layer ids and types of OpenFreeMap's Positron (Dec 2026). A paint property
// on the wrong layer type makes MapLibre reject the whole style: a blank map.
const LAYERS = [["background","background"],["park","fill"],["water","fill"],["landcover_ice_shelf","fill"],["landcover_glacier","fill"],["landuse_residential","fill"],["landcover_wood","fill"],["waterway","line"],["building","fill"],["tunnel_motorway_casing","line"],["tunnel_motorway_inner","line"],["aeroway-taxiway","line"],["aeroway-runway-casing","line"],["aeroway-area","fill"],["aeroway-runway","line"],["road_area_pier","fill"],["road_pier","line"],["highway_path","line"],["highway_minor","line"],["highway_major_casing","line"],["highway_major_inner","line"],["highway_major_subtle","line"],["highway_motorway_casing","line"],["highway_motorway_inner","line"],["highway_motorway_subtle","line"],["railway_transit","line"],["railway_transit_dashline","line"],["railway_service","line"],["railway_service_dashline","line"],["railway","line"],["railway_dashline","line"],["highway_motorway_bridge_casing","line"],["highway_motorway_bridge_inner","line"],["boundary_3","line"],["boundary_2","line"],["boundary_disputed","line"],["waterway_line_label","symbol"],["water_name_point_label","symbol"],["water_name_line_label","symbol"],["highway-name-path","symbol"],["highway-name-minor","symbol"],["highway-name-major","symbol"],["highway-shield-non-us","symbol"],["highway-shield-us-interstate","symbol"],["road_shield_us","symbol"],["airport","symbol"],["label_other","symbol"],["label_village","symbol"],["label_town","symbol"],["label_state","symbol"],["label_city","symbol"],["label_city_capital","symbol"],["label_country_3","symbol"],["label_country_2","symbol"],["label_country_1","symbol"]];

const base = {
  version: 8,
  sources: { openmaptiles: { type: 'vector', url: 'https://example.com/tiles.json' } },
  glyphs: 'https://example.com/{fontstack}/{range}.pbf',
  layers: LAYERS.map(([id, type]) => (type === 'background' ? { id, type } : { id, type, source: 'openmaptiles', 'source-layer': 'x' })),
};

describe('themed map style', () => {
  for (const theme of ['day', 'night', 'crt']) {
    it(`${theme} is a valid MapLibre style`, () => {
      expect(validateStyleMin(themedStyle(base, theme)).map((e) => e.message)).toEqual([]);
    });
  }
});
