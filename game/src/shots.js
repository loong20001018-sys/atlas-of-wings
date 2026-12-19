import { getAircraftById } from './data/aircraft.js';
import { ATLAS_STATS } from './data/atlasStats.js';
import { FEATS } from './data/feats.js';
import { getMapById } from './data/maps/index.js';
import { getMissionById } from './data/missions/index.js';
import { evaluateWeatherForecast, getWeatherById } from './data/weather.js';
import { FlightCamera } from './engine/camera.js';
import { createFlightState } from './engine/flightPhysics.js';
import { headingDegrees } from './engine/math3d.js';
import { MissionRunner } from './engine/missionRunner.js';
import { TerrainField } from './engine/terrainField.js';

/**
 * Deterministic frozen screenshot scene definitions for URL query ?shot=<name>.
 * Supported scenes match shots.json exactly: cover, course, menu, results.
 */
export const SHOT_NAMES = ['cover', 'course', 'menu', 'results'];

export function getRequestedShot() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  return SHOT_NAMES.includes(shot) ? shot : null;
}

/**
 * Builds deterministic frozen flight state, camera, terrain, and mission runner
 * for a given shot name (zero animation randomness).
 */
export function buildShotScene(shotName) {
  if (shotName === 'course') {
    const map = getMapById('desert-canyon');
    const mission = getMissionById('desert-redrock-gorge');
    const aircraft = getAircraftById('jet');
    const weather = getWeatherById('golden-dusk');
    const terrain = new TerrainField(map);
    const runner = new MissionRunner(mission, map, aircraft, weather, terrain);

    // Mark first two rings cleared and place ring #3 dead ahead inside the redrock gorge
    runner.rings[0].cleared = true;
    runner.rings[1].cleared = true;
    runner.activeRingIndex = 2;
    runner.ringsCleared = 2;
    runner.perfectRings = 1;
    runner.ringScore = 2000;
    runner.precisionScore = 850;
    runner.elapsed = 24.6;

    const flight = createFlightState(mission, aircraft);
    flight.x = 130;
    flight.y = 148;
    flight.z = 640;
    flight.yaw = 0.24;
    flight.pitch = -0.015;
    flight.roll = -0.22;
    flight.speed = 214;
    flight.throttle = 0.92;
    flight.vsi = 220;
    flight.gLoad = 1.65;
    flight.propPhase = 1.4;
    flight.time = 19.5; // Active wind-shear window in Golden Dusk (17..25s)
    flight.weatherForecast = evaluateWeatherForecast(weather, flight.time);
    flight.shearWarning = true;
    flight.windWarning = true;
    flight.altitudeFt = Math.round(flight.y * 3.28084);
    flight.speedKts = Math.round(flight.speed);
    flight.headingDeg = Math.round(headingDegrees(flight.yaw));

    // Align active ring #3 dead ahead of nose for dramatic framing
    runner.rings[2].x = 205;
    runner.rings[2].y = 146;
    runner.rings[2].z = 945;
    runner.rings[2].heading = 0.24;
    runner.rings[2].radius = 44;

    const camera = new FlightCamera();
    camera.mode = 'chase';
    camera.snapToFlight(flight);

    return {
      shotName,
      mode: 'playing',
      map,
      mission,
      aircraft,
      weather,
      terrain,
      missionRunner: runner,
      flight,
      camera,
      time: 4.2,
      renderOptions: { showCoverBanner: false, hideHints: false },
    };
  }

  // Cover, Menu backdrop, and Results backdrop all showcase iconic Alpine Lakes
  const map = getMapById('alpine-lakes');
  const mission = getMissionById('alpine-lake-circuit');
  const aircraft = getAircraftById(shotName === 'results' ? 'trainer' : 'racer');
  const weather = getWeatherById('clear');
  const terrain = new TerrainField(map);
  const runner = new MissionRunner(mission, map, aircraft, weather, terrain);

  runner.rings[0].cleared = true;
  runner.rings[1].cleared = true;
  runner.activeRingIndex = 2;
  runner.ringsCleared = 2;
  runner.perfectRings = 2;
  runner.ringScore = 2000;
  runner.precisionScore = 1000;
  runner.elapsed = 19.4;

  const flight = createFlightState(mission, aircraft);
  flight.x = 32;
  flight.y = 158;
  flight.z = 42;
  flight.yaw = 0.14;
  flight.pitch = -0.025;
  flight.roll = 0.19;
  flight.speed = 162;
  flight.throttle = 0.82;
  flight.vsi = 180;
  flight.gLoad = 1.35;
  flight.propPhase = 0.85;
  flight.time = 18.0; // Incoming valley breeze forecast (T-9s)
  flight.weatherForecast = evaluateWeatherForecast(weather, flight.time);
  flight.boostTimer = 2.4; // Showcase Corsair R-1 Slipstream Gate Boost trait
  flight.altitudeFt = Math.round(flight.y * 3.28084);
  flight.speedKts = Math.round(flight.speed);
  flight.headingDeg = Math.round(headingDegrees(flight.yaw));

  // Place active golden ring dead ahead centre-frame with shoreline runway visible ahead-right
  runner.rings[2].x = 76;
  runner.rings[2].y = 152;
  runner.rings[2].z = 345;
  runner.rings[2].heading = 0.14;
  runner.rings[2].radius = 45;

  // Follow-up ring visible further down the glacier valley
  runner.rings[3].x = 128;
  runner.rings[3].y = 166;
  runner.rings[3].z = 780;
  runner.rings[3].heading = 0.08;

  const camera = new FlightCamera();
  camera.mode = 'chase';
  camera.snapToFlight(flight);

  const shotResult =
    shotName === 'results'
      ? {
          success: true,
          landed: false,
          failReason: '',
          missionId: mission.id,
          missionTitle: mission.title,
          missionCategory: mission.category,
          contractKind: 'photo-recon',
          contractName: 'Photo Recon',
          contractBonus: 1350,
          mapId: map.id,
          mapName: map.name,
          aircraftId: aircraft.id,
          aircraftName: aircraft.name,
          traitName: aircraft.trait?.name || 'Auto-Trim Stability',
          traitBonus: 1110,
          weatherId: 'crosswind',
          weatherName: 'Crosswind',
          elapsed: 44.6,
          parTime: 73,
          goldTime: 52,
          baseParTime: mission.parTime,
          baseGoldTime: mission.goldTime,
          parScaleFactor: 1.08,
          speedClass: aircraft.speedClass || 'STANDARD',
          checkpointRetries: 0,
          penaltySeconds: 0,
          ringsCleared: 8,
          totalRings: 8,
          perfectRings: 5,
          ringScore: 8000,
          precisionScore: 3100,
          timeBonus: 2720,
          landingBonus: 0,
          weatherMultiplier: 1.15,
          totalScore: 18722,
          stars: 3,
          medal: 'GOLD',
          newFeats: [FEATS[1], FEATS[2], FEATS[4]],
          totalFeatsUnlocked: 6,
          totalFeatsAvailable: ATLAS_STATS.feats,
        }
      : null;

  return {
    shotName,
    mode: shotName === 'menu' ? 'menu' : shotName === 'results' ? 'results' : 'playing',
    map,
    mission,
    aircraft,
    weather,
    terrain,
    missionRunner: runner,
    flight,
    camera,
    time: 2.8,
    shotResult,
    renderOptions: {
      showCoverBanner: shotName === 'cover',
      hideHints: shotName === 'cover',
      backdropOnly: shotName === 'menu',
    },
  };
}
