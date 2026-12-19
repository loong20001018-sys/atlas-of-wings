/**
 * 3D vector math, aviation Euler basis (yaw/pitch/roll), perspective projection,
 * near-plane polygon clipping, and deterministic value/ridge noise generators.
 */

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function wrapAngle(rad) {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingDegrees(yaw) {
  let deg = (yaw * RAD2DEG) % 360;
  if (deg < 0) deg += 360;
  return deg;
}

export function mixRgb(c1, c2, t) {
  const k = clamp(t, 0, 1);
  return [
    c1[0] + (c2[0] - c1[0]) * k,
    c1[1] + (c2[1] - c1[1]) * k,
    c1[2] + (c2[2] - c1[2]) * k,
  ];
}

export function rgbString(rgb, alpha = 1) {
  const r = clamp(Math.round(rgb[0]), 0, 255);
  const g = clamp(Math.round(rgb[1]), 0, 255);
  const b = clamp(Math.round(rgb[2]), 0, 255);
  if (alpha < 0.999) {
    return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  }
  return `rgb(${r},${g},${b})`;
}

export function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function normalize3(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Computes orthonormal aviation basis vectors (forward, right, up)
 * where yaw=0 faces +Z (North), +pitch raises nose, +roll banks right wing down.
 */
export function buildBasis(yaw, pitch, roll) {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  const sr = Math.sin(roll);
  const cr = Math.cos(roll);

  // Forward after yaw & pitch
  const forward = {
    x: sy * cp,
    y: sp,
    z: cy * cp,
  };

  // Horizontal right before roll
  const r0 = { x: cy, y: 0, z: -sy };
  // Up after pitch before roll
  const u1 = {
    x: -sy * sp,
    y: cp,
    z: -cy * sp,
  };

  // Apply roll around forward axis (+roll => right wing dips toward -u1)
  const right = {
    x: r0.x * cr - u1.x * sr,
    y: r0.y * cr - u1.y * sr,
    z: r0.z * cr - u1.z * sr,
  };
  const up = {
    x: r0.x * sr + u1.x * cr,
    y: r0.y * sr + u1.y * cr,
    z: r0.z * sr + u1.z * cr,
  };

  return { forward, right, up };
}

/** Transforms a world-space point into camera-local coordinates. */
export function worldToCamera(wx, wy, wz, cam) {
  const dx = wx - cam.x;
  const dy = wy - cam.y;
  const dz = wz - cam.z;
  return {
    x: dx * cam.right.x + dy * cam.right.y + dz * cam.right.z,
    y: dx * cam.up.x + dy * cam.up.y + dz * cam.up.z,
    z: dx * cam.forward.x + dy * cam.forward.y + dz * cam.forward.z,
  };
}

/** Projects a camera-space point (with z > near) onto 2D viewport pixels. */
export function projectCamPoint(pt, cam) {
  const invZ = cam.focal / pt.z;
  return {
    x: cam.halfW + pt.x * invZ,
    y: cam.halfH - pt.y * invZ,
    z: pt.z,
    scale: invZ,
  };
}

/** Projects a world point directly; returns null if behind near plane. */
export function projectWorldPoint(wx, wy, wz, cam, nearZ = 2.0) {
  const c = worldToCamera(wx, wy, wz, cam);
  if (c.z < nearZ) return null;
  return projectCamPoint(c, cam);
}

/**
 * Clips a polygon of camera-space points against z >= nearZ
 * so geometry crossing behind the camera never inverts or explodes.
 */
export function clipPolygonNear(pts, nearZ = 4.0) {
  const out = [];
  const len = pts.length;
  if (len === 0) return out;

  let prev = pts[len - 1];
  let prevIn = prev.z >= nearZ;

  for (let i = 0; i < len; i++) {
    const curr = pts[i];
    const currIn = curr.z >= nearZ;

    if (currIn !== prevIn) {
      const t = (nearZ - prev.z) / (curr.z - prev.z);
      out.push({
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
        z: nearZ,
      });
    }
    if (currIn) {
      out.push(curr);
    }
    prev = curr;
    prevIn = currIn;
  }
  return out;
}

/** Deterministic integer hash -> [0, 1). */
export function hash2D(ix, iz, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise in [0, 1]. */
export function valueNoise2D(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const v00 = hash2D(ix, iz, seed);
  const v10 = hash2D(ix + 1, iz, seed);
  const v01 = hash2D(ix, iz + 1, seed);
  const v11 = hash2D(ix + 1, iz + 1, seed);

  const a = v00 + (v10 - v00) * ux;
  const b = v01 + (v11 - v01) * ux;
  return a + (b - a) * uz;
}

/** Multi-octave fractal Brownian motion noise in [0, 1]. */
export function fbm2D(x, z, seed, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/** Sharp ridged multifractal noise for dramatic mountain crests. */
export function ridgedNoise2D(x, z, seed, octaves = 4) {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(x * freq, z * freq, seed + i * 131);
    const ridge = 1 - Math.abs(n * 2 - 1);
    sum += ridge * ridge * amp;
    norm += amp;
    amp *= 0.48;
    freq *= 2.07;
  }
  return sum / norm;
}
