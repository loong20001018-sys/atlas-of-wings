import { ALPINE_LAKES_MAP } from './alpineLakes.js';
import { DESERT_CANYON_MAP } from './desertCanyon.js';
import { EMERALD_ARCHIPELAGO_MAP } from './emeraldArchipelago.js';
import { NEON_COAST_MAP } from './neonCoast.js';
import { VOLCANIC_CALDERA_MAP } from './volcanicCaldera.js';
import { ARCTIC_FJORDS_MAP } from './arcticFjords.js';

/** Complete Atlas of 6 distinct terrain regions. */
export const MAPS = [
  ALPINE_LAKES_MAP,
  DESERT_CANYON_MAP,
  EMERALD_ARCHIPELAGO_MAP,
  NEON_COAST_MAP,
  VOLCANIC_CALDERA_MAP,
  ARCTIC_FJORDS_MAP,
];

export const MAP_BY_ID = Object.fromEntries(MAPS.map((m) => [m.id, m]));

export function getMapById(id) {
  return MAP_BY_ID[id] || MAPS[0];
}
