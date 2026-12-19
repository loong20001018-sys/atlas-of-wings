import { AIRCRAFT } from './aircraft.js';
import { CONTRACTS } from './contracts.js';
import { FEATS } from './feats.js';
import { MAPS } from './maps/index.js';
import { MISSIONS } from './missions/index.js';
import { WEATHERS } from './weather.js';

/**
 * Dynamically computed true content dimensions of Atlas of Wings,
 * derived directly from the live data tables so UI, HUD, and docs always match.
 */
export function getAtlasContentStats() {
  const totalRings = MISSIONS.reduce((sum, m) => sum + (m.rings?.length || 0), 0);
  const totalRunways = MAPS.filter((m) => Boolean(m.runway)).length;
  const totalSummitPads = MAPS.filter((m) => Boolean(m.summitPad)).length;
  const totalLandingSites = totalRunways + totalSummitPads;

  return {
    maps: MAPS.length,
    missions: MISSIONS.length,
    ringGates: totalRings,
    landingSites: totalLandingSites,
    runways: totalRunways,
    summitPads: totalSummitPads,
    aircraft: AIRCRAFT.length,
    contracts: CONTRACTS.length,
    weathers: WEATHERS.length,
    feats: FEATS.length,
  };
}

export const ATLAS_STATS = getAtlasContentStats();
