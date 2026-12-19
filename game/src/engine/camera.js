import { buildBasis, clamp, lerp, wrapAngle } from './math3d.js';

/**
 * Flight camera controller supporting smooth Chase View,
 * immersive Cockpit View, and frozen deterministic Shot poses.
 */
export class FlightCamera {
  constructor() {
    this.mode = 'chase'; // 'chase' | 'cockpit'
    this.x = 0;
    this.y = 120;
    this.z = -50;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.fovDeg = 58;
    this.initialized = false;
  }

  toggleMode() {
    this.mode = this.mode === 'chase' ? 'cockpit' : 'chase';
    return this.mode;
  }

  snapToFlight(flight) {
    this.initialized = false;
    this.update(flight, 1.0);
  }

  update(flight, dt) {
    const t = this.initialized ? clamp(dt * 7.5, 0, 1) : 1;
    this.initialized = true;

    const basis = buildBasis(flight.yaw, flight.pitch, flight.roll);

    if (this.mode === 'cockpit') {
      this.x = flight.x + basis.forward.x * 2.2 + basis.up.x * 1.4;
      this.y = flight.y + basis.forward.y * 2.2 + basis.up.y * 1.4;
      this.z = flight.z + basis.forward.z * 2.2 + basis.up.z * 1.4;
      this.yaw = flight.yaw;
      this.pitch = flight.pitch;
      this.roll = flight.roll * 0.85;
      this.fovDeg = 62;
      return;
    }

    // Chase view: positioned behind and slightly above aircraft so terrain,
    // plane centre-frame, and target ring ahead align clearly.
    const chaseBack = 25;
    const chaseUp = 6.2;
    const targetX = flight.x - basis.forward.x * chaseBack + basis.up.x * chaseUp * 0.35;
    const targetY = flight.y - basis.forward.y * chaseBack + chaseUp;
    const targetZ = flight.z - basis.forward.z * chaseBack + basis.up.z * chaseUp * 0.35;

    this.x = lerp(this.x, targetX, t);
    this.y = lerp(this.y, targetY, t);
    this.z = lerp(this.z, targetZ, t);

    const yawDiff = wrapAngle(flight.yaw - this.yaw);
    this.yaw = wrapAngle(this.yaw + yawDiff * t);
    this.pitch = lerp(this.pitch, flight.pitch - 0.045, t);
    this.roll = lerp(this.roll, flight.roll * 0.36, t);
    this.fovDeg = 58;
  }

  /** Builds projection snapshot for current canvas dimensions. */
  getProjection(width, height) {
    const basis = buildBasis(this.yaw, this.pitch, this.roll);
    const fovRad = (this.fovDeg * Math.PI) / 180;
    const focal = (height * 0.5) / Math.tan(fovRad * 0.5);
    return {
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      pitch: this.pitch,
      roll: this.roll,
      forward: basis.forward,
      right: basis.right,
      up: basis.up,
      width,
      height,
      halfW: width * 0.5,
      halfH: height * 0.5,
      focal,
      mode: this.mode,
    };
  }
}
