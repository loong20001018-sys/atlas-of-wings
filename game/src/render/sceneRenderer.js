import { worldToCamera } from '../engine/math3d.js';
import { renderAircraft } from './aircraftRenderer.js';
import { renderCockpitDashboard } from './cockpitRenderer.js';
import { renderHUD } from './hudRenderer.js';
import { renderMinimap } from './minimapRenderer.js';
import { renderRings } from './ringRenderer.js';
import { renderSky, renderWeatherOverlay } from './skyRenderer.js';
import { renderTerrain } from './terrainRenderer.js';

/**
 * Master 3D Frame Render Pipeline:
 * 1. Sky gradient, stars/aurora, sun halo, 3D cumulus clouds
 * 2. Shaded 3D heightfield terrain, sparkling water, runway, summit pad, landmarks
 * 3. Far checkpoint rings (behind aircraft)
 * 4. Detailed 3D banking aircraft (in chase view)
 * 5. Near checkpoint rings (in front of aircraft so plane passes cleanly through!)
 * 6. Foreground weather overlay (rain/mist/wind streaks)
 * 7. Illuminated bottom cockpit dashboard, big HUD, tactical minimap
 */
export function renderFlightScene(ctx, width, height, state, options = {}) {
  const { camera, flight, terrain, missionRunner, map, aircraft, weather, time } = state;
  const cam = camera.getProjection(width, height);

  // 1. Sky & Atmosphere
  const atmo = renderSky(ctx, cam, map, weather, time);

  // 2. 3D Shaded Terrain, Water, Runway & Landmarks
  renderTerrain(ctx, cam, terrain, atmo, time);

  // Depth of aircraft relative to camera for clean ring-through-plane sorting
  const planeCam = worldToCamera(flight.x, flight.y, flight.z, cam);
  const planeDepth = Math.max(12, planeCam.z);

  // 3. Distant rings (farther than aircraft)
  renderRings(ctx, cam, missionRunner, time, planeDepth, 99999);

  // 4. Detailed 3D Aircraft (in chase camera)
  renderAircraft(ctx, cam, flight, aircraft, time);

  // 5. Very near rings (closer than aircraft, e.g., passing ring)
  renderRings(ctx, cam, missionRunner, time, 6, planeDepth);

  // 6. Weather rain / fog veil / wind streaks
  renderWeatherOverlay(ctx, cam, weather, flight, time);

  // 7. Avionics Dashboard, Big HUD & Tactical Minimap (omitted only when drawing scenic menu backdrop)
  if (!options.backdropOnly) {
    renderCockpitDashboard(ctx, width, height, flight, aircraft, missionRunner, cam.mode);
    renderHUD(ctx, cam, flight, missionRunner, map, aircraft, weather, options);
    renderMinimap(ctx, width, flight, terrain, missionRunner, weather);
  }
}
