import { evaluateWeatherForecast } from '../data/weather.js';
import { buildBasis, clamp, headingDegrees, lerp, wrapAngle } from './math3d.js';

/**
 * Aerodynamic flight physics state & integrator.
 * Models throttle, thrust, drag, speed-dependent lift, stall drop & warning,
 * coordinated bank-to-turn yaw, weather crosswind & gusts, thermal updrafts,
 * and terrain/water/runway touchdown detection.
 */
export function createFlightState(mission, aircraft) {
  const s = mission.start;
  return {
    x: s.x,
    y: s.y,
    z: s.z,
    yaw: s.heading || 0,
    pitch: 0.01,
    roll: 0,
    speed: clamp(s.speed || aircraft.flight.cruiseSpeed, aircraft.flight.minSpeed, aircraft.flight.maxSpeed),
    throttle: 0.68,
    vx: Math.sin(s.heading || 0) * (s.speed || aircraft.flight.cruiseSpeed),
    vy: 0,
    vz: Math.cos(s.heading || 0) * (s.speed || aircraft.flight.cruiseSpeed),
    vsi: 0, // vertical speed in ft/min equivalent
    agl: 100, // altitude above terrain/water
    altitudeFt: Math.round(s.y * 3.28084),
    speedKts: Math.round(s.speed || aircraft.flight.cruiseSpeed),
    headingDeg: Math.round(headingDegrees(s.heading || 0)),
    gLoad: 1.0,
    stallWarning: false,
    terrainWarning: false,
    windWarning: false,
    shearWarning: false,
    overGWarning: false,
    onGround: false,
    onWater: false,
    landed: false,
    crashed: false,
    crashReason: '',
    propPhase: 0,
    aileronInput: 0,
    elevatorInput: 0,
    rudderInput: 0,
    time: 0,
    // Trait & forecast live telemetry
    boostTimer: 0,
    waterSkimSeconds: 0,
    peakSpeedKts: Math.round(s.speed || aircraft.flight.cruiseSpeed),
    stallCount: 0,
    overGCount: 0,
    shearEventsSurvived: 0,
    _wasInShear: false,
    weatherForecast: null,
  };
}

/**
 * Advances flight simulation by dt seconds using aircraft parameters,
 * active weather preset, terrain heightfield, and pilot controls.
 */
export function stepFlightPhysics(state, controls, aircraft, weather, terrain, dt) {
  if (state.crashed || state.landed) return state;

  const f = aircraft.flight;
  const traitFx = aircraft.trait?.effects || {};
  const clampedDt = Math.min(dt, 0.05);
  state.time += clampedDt;
  if (state.boostTimer > 0) state.boostTimer = Math.max(0, state.boostTimer - clampedDt);

  // Evaluate deterministic weather forecast & active wind-shear front
  const forecast = evaluateWeatherForecast(weather, state.time);
  state.weatherForecast = forecast;
  const shearMitigation = 1 - clamp(traitFx.shearResistance || 0, 0, 0.75);
  const shearIntensity = forecast.intensity * shearMitigation;
  state.shearWarning = forecast.status === 'ACTIVE' || (forecast.status === 'INCOMING' && forecast.countdownSec <= 6);
  if (forecast.status === 'ACTIVE' && !state._wasInShear) {
    state._wasInShear = true;
  } else if (forecast.status !== 'ACTIVE' && state._wasInShear) {
    state._wasInShear = false;
    state.shearEventsSurvived += 1;
  }

  // Throttle control
  state.throttle = clamp(state.throttle + controls.throttleDelta * clampedDt * 0.82, 0, 1);

  // Smooth control surface inputs
  state.aileronInput = lerp(state.aileronInput, controls.roll, clamp(clampedDt * 9, 0, 1));
  state.elevatorInput = lerp(state.elevatorInput, controls.pitch, clamp(clampedDt * 9, 0, 1));
  state.rudderInput = lerp(state.rudderInput, controls.yaw, clamp(clampedDt * 8, 0, 1));

  // Weather turbulence, gusts, and active wind-shear roll/pitch disturbance (mitigated by aircraft trait)
  const t = state.time;
  const gustWave =
    Math.sin(t * 1.7 + state.x * 0.004) * 0.55 +
    Math.cos(t * 3.1 + state.z * 0.005) * 0.45;
  const shearRollImpulse = Math.sin(t * 4.2 + 0.7) * shearIntensity * 0.55;
  const shearPitchImpulse = Math.cos(t * 3.4) * shearIntensity * 0.24;
  const turbRoll = (gustWave * weather.turbulence * 0.34 * (1.25 - f.stability * 0.5) + shearRollImpulse) * shearMitigation;
  const turbPitch = (Math.sin(t * 2.4 + state.z * 0.003) * weather.turbulence * 0.16 + shearPitchImpulse) * shearMitigation;

  // Control authority scales gently with airspeed
  const speedAuth = clamp((state.speed - f.minSpeed * 0.5) / (f.cruiseSpeed - f.minSpeed * 0.5), 0.35, 1.25);

  // Roll update with trait-enhanced self-leveling when hands off
  const rollDelta = (state.aileronInput * f.rollRate * speedAuth + turbRoll) * clampedDt;
  state.roll = clamp(state.roll + rollDelta, -1.28, 1.28);
  if (Math.abs(controls.roll) < 0.05) {
    const levelRate = (0.45 + f.stability * 0.55) * (traitFx.selfLevelBoost || 1);
    state.roll = lerp(state.roll, 0, clampedDt * levelRate);
  }

  // Pitch update
  const pitchDelta = (state.elevatorInput * f.pitchRate * speedAuth + turbPitch) * clampedDt;
  state.pitch = clamp(state.pitch + pitchDelta, -0.78, 0.78);
  if (Math.abs(controls.pitch) < 0.05 && !state.stallWarning) {
    state.pitch = lerp(state.pitch, 0.015, clampedDt * 0.45 * (traitFx.selfLevelBoost || 1));
  }

  // Coordinated bank-to-turn yaw + explicit rudder (boosted by aerobatic trait)
  const agilityTurn = ((aircraft.stats?.agility || 60) / 100) * 0.42 * (traitFx.turnAuthorityBoost || 1);
  const bankTurnRate = Math.sin(state.roll) * (0.68 + agilityTurn) * clamp(110 / Math.max(state.speed, 60), 0.55, 1.35);
  state.yaw = wrapAngle(state.yaw + (bankTurnRate + state.rudderInput * f.yawRate) * clampedDt);

  // Thrust (with Jet High-Altitude Cruise & Racer Slipstream Gate Boost), drag, gravity
  const highAltMult = traitFx.highAltThrustBoost && state.y > 183 ? traitFx.highAltThrustBoost : 1;
  const boostBonus = state.boostTimer > 0 && traitFx.ringSpeedBoostKts ? traitFx.ringSpeedBoostKts : 0;
  const targetMax = f.maxSpeed + boostBonus;
  const thrust = state.throttle * f.thrustAccel * highAltMult + (boostBonus > 0 ? 18 : 0);
  const drag = f.dragCoeff * state.speed * state.speed * (1 + Math.abs(state.roll) * 0.14);
  const gravityAccel = -Math.sin(state.pitch) * 34.0;
  const airspeedAccel = thrust - drag + gravityAccel;

  state.speed = clamp(state.speed + airspeedAccel * clampedDt, f.minSpeed * 0.65, targetMax);

  // Stall detection & nose drop
  const isStalling = state.speed < f.stallSpeed && !state.onGround;
  state.stallWarning = state.speed < f.stallSpeed + 6;
  if (isStalling) {
    const stallSeverity = clamp((f.stallSpeed - state.speed) / 18, 0, 1);
    state.pitch = lerp(state.pitch, -0.36, clampedDt * (1.2 + stallSeverity * 1.4));
  }

  // Velocity vector from aircraft forward axis + weather wind + glider thermals
  const basis = buildBasis(state.yaw, state.pitch, state.roll);
  const worldSpeed = state.speed * 0.88; // meters per second scaling for rich terrain sense of scale

  // Thermal updrafts near mountains / volcanic caldera for gliders & bush planes
  const groundH = terrain.getHeight(state.x, state.z);
  const surfaceH = terrain.getSurfaceHeight(state.x, state.z);
  let thermalVy = 0;
  if (f.thermalLift > 0 && groundH > terrain.waterLevel + 35) {
    thermalVy = f.thermalLift * clamp(1 - Math.abs(state.y - groundH) / 360, 0, 1);
  }

  // Lift drop when stalling or steeply banked
  const stallSink = isStalling ? -16 * clamp((f.stallSpeed - state.speed) / 15, 0.2, 1.2) : 0;
  const bankSink = -Math.abs(Math.sin(state.roll)) * 3.2;

  const gustScale = 1 + gustWave * weather.gustStrength;
  const windVx = weather.windX * 0.36 * gustScale + forecast.shearVx * shearMitigation;
  const windVz = weather.windZ * 0.36 * gustScale + forecast.shearVz * shearMitigation;
  // Glider converts vertical wind-shear gusts into soaring updraft lift
  const shearVy = traitFx.shearToLift
    ? Math.abs(forecast.shearVy) * 0.85
    : forecast.shearVy * shearMitigation;

  state.vx = basis.forward.x * worldSpeed + windVx;
  state.vy = basis.forward.y * worldSpeed * f.climbPower + thermalVy + shearVy + stallSink + bankSink;
  state.vz = basis.forward.z * worldSpeed + windVz;

  state.x += state.vx * clampedDt;
  state.y += state.vy * clampedDt;
  state.z += state.vz * clampedDt;

  // Altitude ceiling
  if (state.y > 1150) {
    state.y = 1150;
    if (state.pitch > 0) state.pitch *= 0.85;
  }

  // Re-sample ground/water height at new position
  const newGroundH = terrain.getHeight(state.x, state.z);
  const newSurfaceH = Math.max(newGroundH, terrain.waterLevel);
  const isOverWater = newGroundH <= terrain.waterLevel + 0.5;
  state.agl = Math.max(0, state.y - newSurfaceH);

  // Telemetry & annunciators
  state.altitudeFt = Math.max(0, Math.round(state.y * 3.28084));
  state.speedKts = Math.round(state.speed);
  if (state.speedKts > state.peakSpeedKts) state.peakSpeedKts = state.speedKts;
  state.headingDeg = Math.round(headingDegrees(state.yaw)) % 360;
  state.vsi = Math.round(state.vy * 196.85);
  state.gLoad = clamp(1 / Math.max(Math.cos(state.roll), 0.35) + state.elevatorInput * 0.75, 0.2, 5.5);
  state.terrainWarning = state.agl < 26 && state.vy < -3 && !terrain.isOnRunway(state.x, state.z, 24);
  state.windWarning = Math.hypot(weather.windX, weather.windZ) >= 14 || state.shearWarning;
  const wasOverG = state.overGWarning;
  state.overGWarning = state.gLoad > 3.6;
  if (state.overGWarning && !wasOverG) state.overGCount += 1;
  if (isStalling && Math.floor(state.time * 2) !== Math.floor((state.time - clampedDt) * 2)) {
    state.stallCount += 1;
  }
  if (isOverWater && state.agl < 65 && !terrain.map.waterStyle.emissive) {
    state.waterSkimSeconds += clampedDt;
  }

  // Propeller / jet spin phase
  state.propPhase += clampedDt * (24 + state.throttle * 48);

  // Touchdown & crash evaluation (STOL trait widens safe margin & cuts rollout distance)
  const clearance = 3.2;
  if (state.y <= newSurfaceH + clearance) {
    const landingBoost = traitFx.landingMarginBoost || 1;
    const onRunway = terrain.isOnRunway(state.x, state.z, 18 * landingBoost);
    const onSummit = terrain.isOnSummitPad(state.x, state.z);
    const gentleAttitude = Math.abs(state.roll) < 0.38 * landingBoost && state.pitch > -0.32 * landingBoost && state.vy > -18 * landingBoost;
    const safeSpeed = state.speed <= f.cruiseSpeed * 1.18 * landingBoost;

    const canWaterLand = isOverWater && aircraft.waterCapable && !terrain.map.waterStyle.emissive;

    if ((onRunway || onSummit || canWaterLand) && gentleAttitude && safeSpeed) {
      state.y = newSurfaceH + clearance;
      state.pitch = lerp(state.pitch, 0, clampedDt * 8);
      state.roll = lerp(state.roll, 0, clampedDt * 8);
      state.onGround = !isOverWater;
      state.onWater = isOverWater;
      // Rollout deceleration when throttle is reduced (STOL brakes faster)
      const brakeRate = 42 * (traitFx.stolRolloutFactor || 1);
      if (state.throttle < 0.34) {
        state.speed = Math.max(0, state.speed - clampedDt * brakeRate);
      }
      const stopThreshold = 48 * (traitFx.stolRolloutFactor || 1);
      if (state.speed < stopThreshold || (onSummit && state.speed < 78 * (traitFx.stolRolloutFactor || 1))) {
        state.landed = true;
      }
    } else if (isOverWater && terrain.map.waterStyle.emissive) {
      state.crashed = true;
      state.crashReason = 'Lost over molten caldera magma';
    } else if (isOverWater) {
      state.crashed = true;
      state.crashReason = 'Water impact — only the Albatross seaplane can land on water';
    } else if (onRunway || onSummit) {
      state.crashed = true;
      state.crashReason = 'Hard touchdown — reduce speed and level wings before landing';
    } else {
      state.crashed = true;
      state.crashReason = 'Terrain impact — watch ALT and TERRAIN warning';
    }
  } else {
    state.onGround = false;
    state.onWater = false;
  }

  return state;
}

/**
 * Restores an aircraft cleanly to a saved ring checkpoint (or mission start)
 * after a crash, stall, or missed ring. Levels wings, clears warnings, and
 * ensures safe terrain clearance facing the next gate.
 */
export function resetFlightToCheckpoint(state, checkpoint, aircraft, terrain) {
  const f = aircraft.flight;
  const surfH = terrain ? terrain.getSurfaceHeight(checkpoint.x, checkpoint.z) : 40;
  const safeY = Math.max(checkpoint.y, surfH + 45);
  const safeSpeed = clamp(checkpoint.speed || f.cruiseSpeed, f.stallSpeed + 18, f.maxSpeed * 0.92);
  const yaw = checkpoint.heading || 0;

  state.x = checkpoint.x;
  state.y = safeY;
  state.z = checkpoint.z;
  state.yaw = yaw;
  state.pitch = 0.015;
  state.roll = 0;
  state.speed = safeSpeed;
  state.throttle = 0.72;
  state.vx = Math.sin(yaw) * safeSpeed * 0.88;
  state.vy = 0;
  state.vz = Math.cos(yaw) * safeSpeed * 0.88;
  state.vsi = 0;
  state.agl = Math.max(0, safeY - surfH);
  state.altitudeFt = Math.max(0, Math.round(safeY * 3.28084));
  state.speedKts = Math.round(safeSpeed);
  state.headingDeg = Math.round(headingDegrees(yaw)) % 360;
  state.gLoad = 1.0;
  state.stallWarning = false;
  state.terrainWarning = false;
  state.overGWarning = false;
  state.onGround = false;
  state.onWater = false;
  state.landed = false;
  state.crashed = false;
  state.crashReason = '';
  state.aileronInput = 0;
  state.elevatorInput = 0;
  state.rudderInput = 0;
  return state;
}


