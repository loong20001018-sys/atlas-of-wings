import { ALPINE_MISSIONS } from './alpineMissions.js';
import { DESERT_MISSIONS } from './desertMissions.js';
import { EMERALD_MISSIONS } from './emeraldMissions.js';
import { NEON_MISSIONS } from './neonMissions.js';
import { VOLCANIC_MISSIONS } from './volcanicMissions.js';
import { ARCTIC_MISSIONS } from './arcticMissions.js';

/** Full Atlas campaign: 24 missions across 6 distinct regions. */
export const MISSIONS = [
  ...ALPINE_MISSIONS,
  ...DESERT_MISSIONS,
  ...EMERALD_MISSIONS,
  ...NEON_MISSIONS,
  ...VOLCANIC_MISSIONS,
  ...ARCTIC_MISSIONS,
];

export const MISSION_BY_ID = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

export function getMissionById(id) {
  return MISSION_BY_ID[id] || MISSIONS[0];
}

export function getMissionsForMap(mapId) {
  return MISSIONS.filter((m) => m.mapId === mapId);
}

export function getNextMission(currentId) {
  const idx = MISSIONS.findIndex((m) => m.id === currentId);
  if (idx < 0) return MISSIONS[0];
  return MISSIONS[(idx + 1) % MISSIONS.length];
}
