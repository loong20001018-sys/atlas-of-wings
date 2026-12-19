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
  };
}

/**
 * Advances flight simulation by dt seconds using aircraft parameters,
 * active weather preset, terrain heightfield, and pilot controls.
 */
export function stepFlightPhysics(state, controls, aircraft, weather, terrain, dt) {
  if (state.crashed || state.landed) return state;

  const f = aircraft.flight;
  const clampedDt = Math.min(dt, 0.05);
  state.time += clampedDt;

  // Throttle control
  state.throttle = clamp(state.throttle + controls.throttleDelta * clampedDt * 0.82, 0, 1);

  // Smooth control surface inputs
  state.aileronInput = lerp(state.aileronInput, controls.roll, clamp(clampedDt * 9, 0, 1));
  state.elevatorInput = lerp(state.elevatorInput, controls.pitch, clamp(clampedDt * 9, 0, 1));
  state.rudderInput = lerp(state.rudderInput, controls.yaw, clamp(clampedDt * 8, 0, 1));

  // Weather turbulence & gust oscillation (deterministic smooth waves)
  const t = state.time;
  const gustWave =
    Math.sin(t * 1.7 + state.x * 0.004) * 0.55 +
    Math.cos(t * 3.1 + state.z * 0.005) * 0.45;
  const turbRoll = gustWave * weather.turbulence * 0.34 * (1.25 - f.stability * 0.5);
  const turbPitch = Math.sin(t * 2.4 + state.z * 0.003) * weather.turbulence * 0.16;

  // Control authority scales gently with airspeed
  const speedAuth = clamp((state.speed - f.minSpeed * 0.5) / (f.cruiseSpeed - f.minSpeed * 0.5), 0.35, 1.25);

  // Roll update with gentle self-leveling when hands off
  const rollDelta = (state.aileronInput * f.rollRate * speedAuth + turbRoll) * clampedDt;
  state.roll = clamp(state.roll + rollDelta, -1.28, 1.28);
  if (Math.abs(controls.roll) < 0.05) {
    state.roll = lerp(state.roll, 0, clampedDt * (0.45 + f.stability * 0.55));
  }

  // Pitch update
  const pitchDelta = (state.elevatorInput * f.pitchRate * speedAuth + turbPitch) * clampedDt;
  state.pitch = clamp(state.pitch + pitchDelta, -0.78, 0.78);
  if (Math.abs(controls.pitch) < 0.05 && !state.stallWarning) {
    state.pitch = lerp(state.pitch, 0.015, clampedDt * 0.45);
  }

  // Coordinated bank-to-turn yaw + explicit rudder
  const agilityTurn = ((aircraft.stats?.agility || 60) / 100) * 0.42;
  const bankTurnRate = Math.sin(state.roll) * (0.68 + agilityTurn) * clamp(110 / Math.max(state.speed, 60), 0.55, 1.35);
  state.yaw = wrapAngle(state.yaw + (bankTurnRate + state.rudderInput * f.yawRate) * clampedDt);

  // Thrust, aerodynamic drag, and gravity pitch energy exchange
  const targetMax = f.maxSpeed;
  const thrust = state.throttle * f.thrustAccel;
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
  const windVx = weather.windX * 0.36 * gustScale;
  const windVz = weather.windZ * 0.36 * gustScale;

  state.vx = basis.forward.x * worldSpeed + windVx;
  state.vy = basis.forward.y * worldSpeed * f.climbPower + thermalVy + stallSink + bankSink;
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
  state.headingDeg = Math.round(headingDegrees(state.yaw)) % 360;
  state.vsi = Math.round(state.vy * 196.85);
  state.gLoad = clamp(1 / Math.max(Math.cos(state.roll), 0.35) + state.elevatorInput * 0.75, 0.2, 5.5);
  state.terrainWarning = state.agl < 26 && state.vy < -3 && !terrain.isOnRunway(state.x, state.z, 24);
  state.windWarning = Math.hypot(weather.windX, weather.windZ) >= 14;
  state.overGWarning = state.gLoad > 3.6;

  // Propeller / jet spin phase
  state.propPhase += clampedDt * (24 + state.throttle * 48);

  // Touchdown & crash evaluation
  const clearance = 3.2;
  if (state.y <= newSurfaceH + clearance) {
    const onRunway = terrain.isOnRunway(state.x, state.z, 18);
    const onSummit = terrain.isOnSummitPad(state.x, state.z);
    const gentleAttitude = Math.abs(state.roll) < 0.38 && state.pitch > -0.32 && state.vy > -18;
    const safeSpeed = state.speed <= f.cruiseSpeed * 1.18;

    const canWaterLand = isOverWater && aircraft.waterCapable && !terrain.map.waterStyle.emissive;

    if ((onRunway || onSummit || canWaterLand) && gentleAttitude && safeSpeed) {
      state.y = newSurfaceH + clearance;
      state.pitch = lerp(state.pitch, 0, clampedDt * 8);
      state.roll = lerp(state.roll, 0, clampedDt * 8);
      state.onGround = !isOverWater;
      state.onWater = isOverWater;
      // Rollout deceleration when throttle is reduced
      if (state.throttle < 0.32) {
        state.speed = Math.max(0, state.speed - clampedDt * 42);
      }
      if (state.speed < 48 || (onSummit && state.speed < 72)) {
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

