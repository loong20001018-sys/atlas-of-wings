/**
 * 5 atmospheric weather presets affecting flight physics (wind drift,
 * turbulence gusts, air density) and rendering (visibility fog, sky tint,
 * cloud cover, rain/mist effects).
 */
export const WEATHERS = [
  {
    id: 'clear',
    name: 'Clear Skies',
    shortName: 'Clear',
    badge: 'CAVOK',
    description: 'Calm air, crisp mountain visibility, steady sun.',
    scoreMultiplier: 1.0,
    parTimeFactor: 1.0,
    windX: 2.0,
    windZ: 1.5,
    gustStrength: 0.12,
    turbulence: 0.08,
    fogMultiplier: 0.88,
    skyTint: [255, 255, 255],
    tintStrength: 0.0,
    cloudMultiplier: 0.85,
    precipitation: 'none',
    sunIntensity: 1.08,
    forecast: {
      nextLabel: 'VALLEY BREEZE',
      shearDirDeg: 65,
      gustKts: 12,
      verticalDraft: 2.2,
      cycleSec: 34,
      leadSec: 12,
      durationSec: 7,
      severity: 'LIGHT',
    },
  },
  {
    id: 'crosswind',
    name: 'Crosswind',
    shortName: 'Crosswind',
    badge: 'X-WIND 24KT',
    description: 'Strong lateral ridge wind demanding crab angles on approach.',
    scoreMultiplier: 1.15,
    parTimeFactor: 1.08,
    windX: 16.5,
    windZ: -3.5,
    gustStrength: 0.48,
    turbulence: 0.36,
    fogMultiplier: 1.0,
    skyTint: [218, 232, 246],
    tintStrength: 0.12,
    cloudMultiplier: 1.15,
    precipitation: 'wind',
    sunIntensity: 0.96,
    forecast: {
      nextLabel: 'RIDGE X-WIND GUST',
      shearDirDeg: 275,
      gustKts: 28,
      verticalDraft: -4.2,
      cycleSec: 26,
      leadSec: 10,
      durationSec: 8,
      severity: 'MODERATE',
    },
  },
  {
    id: 'storm-gusts',
    name: 'Storm Gusts',
    shortName: 'Storm',
    badge: 'STORM 36KT',
    description: 'Heavy rain streaks, dramatic thunderheads, and strong gusts.',
    scoreMultiplier: 1.35,
    parTimeFactor: 1.16,
    windX: -20.0,
    windZ: 12.0,
    gustStrength: 0.92,
    turbulence: 0.78,
    fogMultiplier: 1.72,
    skyTint: [76, 94, 122],
    tintStrength: 0.42,
    cloudMultiplier: 1.65,
    precipitation: 'rain',
    sunIntensity: 0.62,
    forecast: {
      nextLabel: 'SQUALL WIND SHEAR',
      shearDirDeg: 310,
      gustKts: 42,
      verticalDraft: -7.5,
      cycleSec: 22,
      leadSec: 9,
      durationSec: 9,
      severity: 'SEVERE',
    },
  },
  {
    id: 'fog',
    name: 'Coastal Fog',
    shortName: 'Fog',
    badge: 'IFR FOG',
    description: 'Low visibility marine mist; rely on HUD, gauges, and minimap.',
    scoreMultiplier: 1.25,
    parTimeFactor: 1.12,
    windX: 5.5,
    windZ: 4.0,
    gustStrength: 0.22,
    turbulence: 0.18,
    fogMultiplier: 2.55,
    skyTint: [194, 210, 224],
    tintStrength: 0.52,
    cloudMultiplier: 1.4,
    precipitation: 'mist',
    sunIntensity: 0.72,
    forecast: {
      nextLabel: 'MARINE DRIFT FRONT',
      shearDirDeg: 195,
      gustKts: 18,
      verticalDraft: -2.8,
      cycleSec: 30,
      leadSec: 11,
      durationSec: 8,
      severity: 'MODERATE',
    },
  },
  {
    id: 'golden-dusk',
    name: 'Golden Dusk',
    shortName: 'Dusk',
    badge: 'GOLDEN HR',
    description: 'Warm sunset light, gentle evening thermals, long shadows.',
    scoreMultiplier: 1.1,
    parTimeFactor: 1.03,
    windX: 6.5,
    windZ: -4.5,
    gustStrength: 0.25,
    turbulence: 0.2,
    fogMultiplier: 1.12,
    skyTint: [255, 162, 92],
    tintStrength: 0.34,
    cloudMultiplier: 1.0,
    precipitation: 'none',
    sunIntensity: 1.04,
    forecast: {
      nextLabel: 'DUSK CANYON SHEAR',
      shearDirDeg: 285,
      gustKts: 26,
      verticalDraft: 4.6,
      cycleSec: 25,
      leadSec: 10,
      durationSec: 8,
      severity: 'MODERATE',
    },
  },
];

export const WEATHER_BY_ID = Object.fromEntries(WEATHERS.map((w) => [w.id, w]));

export function getWeatherById(id) {
  return WEATHER_BY_ID[id] || WEATHERS[0];
}

/**
 * Evaluates deterministic incoming weather forecast & active wind-shear state
 * at flight time `t` seconds. Returns warning lead countdown, active intensity [0..1],
 * gust direction (deg), strength (KTS), and world wind-shear vector components.
 */
export function evaluateWeatherForecast(weather, time) {
  const fc = weather.forecast || {
    nextLabel: 'STEADY AIR',
    shearDirDeg: 90,
    gustKts: 10,
    verticalDraft: 0,
    cycleSec: 32,
    leadSec: 10,
    durationSec: 7,
    severity: 'LIGHT',
  };

  const phase = ((time % fc.cycleSec) + fc.cycleSec) % fc.cycleSec;
  const activeStart = fc.cycleSec - fc.durationSec;
  const warnStart = Math.max(0, activeStart - fc.leadSec);

  let status = 'CLEAR'; // 'CLEAR' | 'INCOMING' | 'ACTIVE'
  let countdownSec = Math.max(0, Math.ceil(activeStart - phase));
  let intensity = 0;

  if (phase >= activeStart) {
    status = 'ACTIVE';
    countdownSec = Math.max(0, Math.ceil(fc.cycleSec - phase));
    const localT = (phase - activeStart) / Math.max(fc.durationSec, 1);
    intensity = Math.sin(localT * Math.PI);
  } else if (phase >= warnStart) {
    status = 'INCOMING';
    countdownSec = Math.max(1, Math.ceil(activeStart - phase));
    intensity = 0;
  }

  const rad = (fc.shearDirDeg * Math.PI) / 180;
  const gustMs = fc.gustKts * 0.42;

  return {
    status,
    nextLabel: fc.nextLabel,
    severity: fc.severity,
    shearDirDeg: fc.shearDirDeg,
    gustKts: fc.gustKts,
    countdownSec,
    intensity,
    shearVx: Math.sin(rad) * gustMs * intensity,
    shearVz: Math.cos(rad) * gustMs * intensity,
    shearVy: fc.verticalDraft * intensity,
  };
}

