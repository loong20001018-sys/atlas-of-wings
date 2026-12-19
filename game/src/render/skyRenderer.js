import { clamp, hash2D, mixRgb, normalize3, projectCamPoint, rgbString, worldToCamera } from '../engine/math3d.js';

/**
 * Computes weather-tinted sky/fog colors for the active map & weather preset.
 */
export function resolveAtmosphere(map, weather) {
  const s = map.sky;
  const tint = weather.skyTint;
  const k = weather.tintStrength;

  return {
    zenith: mixRgb(s.zenith, tint, k * 0.72),
    mid: mixRgb(s.mid, tint, k * 0.85),
    horizon: mixRgb(s.horizon, tint, k),
    fogColor: mixRgb(s.fogColor, tint, k * 0.95),
    fogDensity: s.fogDensity * weather.fogMultiplier,
    sunDir: normalize3({ x: s.sunDir[0], y: s.sunDir[1], z: s.sunDir[2] }),
    sunColor: mixRgb(s.sunColor, tint, k * 0.35),
    sunIntensity: weather.sunIntensity,
    ambientTop: mixRgb(s.ambientTop, tint, k * 0.5),
    ambientBottom: s.ambientBottom,
    night: s.night,
    aurora: s.aurora,
    cloudDensity: s.cloudDensity * weather.cloudMultiplier,
  };
}

/**
 * Renders sky dome gradient aligned to camera pitch & roll,
 * stars/aurora, glowing sun/moon disc with halo, and 3D cumulus cloud deck.
 */
export function renderSky(ctx, cam, map, weather, time) {
  const atmo = resolveAtmosphere(map, weather);
  const w = cam.width;
  const h = cam.height;

  // Horizon vertical offset in pixels given camera pitch
  const horizonY = cam.halfH + Math.tan(cam.pitch) * cam.focal;
  const diag = Math.hypot(w, h) * 1.25;

  ctx.save();
  ctx.translate(cam.halfW, horizonY);
  ctx.rotate(cam.roll);

  // Sky gradient above horizon + atmospheric ground haze below horizon
  const skyGrad = ctx.createLinearGradient(0, -diag * 0.75, 0, diag * 0.45);
  skyGrad.addColorStop(0.0, rgbString(atmo.zenith));
  skyGrad.addColorStop(0.38, rgbString(atmo.mid));
  skyGrad.addColorStop(0.62, rgbString(atmo.horizon));
  skyGrad.addColorStop(0.64, rgbString(atmo.fogColor));
  skyGrad.addColorStop(1.0, rgbString(mixRgb(atmo.fogColor, atmo.ambientBottom, 0.35)));

  ctx.fillStyle = skyGrad;
  ctx.fillRect(-diag, -diag, diag * 2, diag * 2);

  // Subtle golden horizon atmospheric band
  const bandGrad = ctx.createLinearGradient(0, -140, 0, 80);
  bandGrad.addColorStop(0, 'rgba(255,255,255,0)');
  bandGrad.addColorStop(0.58, rgbString(mixRgb(atmo.horizon, atmo.sunColor, 0.25), 0.32));
  bandGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(-diag, -140, diag * 2, 220);

  // Night stars (Neon Coast)
  if (atmo.night) {
    ctx.fillStyle = 'rgba(226, 240, 255, 0.85)';
    for (let i = 0; i < 95; i++) {
      const sx = (hash2D(i, 17, map.seed) - 0.5) * diag * 1.6;
      const sy = -30 - hash2D(i, 43, map.seed) * diag * 0.58;
      const sz = 1 + hash2D(i, 89, map.seed) * 1.7;
      const twinkle = 0.55 + 0.45 * Math.sin(time * 2.1 + i * 1.7);
      ctx.globalAlpha = twinkle * 0.85;
      ctx.fillRect(sx, sy, sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  // Shimmering polar aurora ribbons (Arctic Fjords)
  if (atmo.aurora) {
    ctx.save();
    for (let b = 0; b < 3; b++) {
      ctx.beginPath();
      const baseY = -170 - b * 58;
      ctx.moveTo(-diag * 0.7, baseY);
      for (let x = -diag * 0.7; x <= diag * 0.7; x += 65) {
        const wave = Math.sin(x * 0.0055 + time * 0.35 + b * 1.6) * 34 + Math.cos(x * 0.0028 - b) * 22;
        ctx.lineTo(x, baseY + wave);
      }
      const ag = ctx.createLinearGradient(0, baseY - 45, 0, baseY + 65);
      ag.addColorStop(0, 'rgba(45, 212, 191, 0)');
      ag.addColorStop(0.45, b === 1 ? 'rgba(52, 211, 153, 0.24)' : 'rgba(56, 189, 248, 0.20)');
      ag.addColorStop(1, 'rgba(167, 139, 250, 0)');
      ctx.strokeStyle = ag;
      ctx.lineWidth = 42 - b * 8;
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();

  // Sun / Moon projected in 3D world direction
  const sunWorld = {
    x: cam.x + atmo.sunDir.x * 9000,
    y: cam.y + atmo.sunDir.y * 9000,
    z: cam.z + atmo.sunDir.z * 9000,
  };
  const sunCam = worldToCamera(sunWorld.x, sunWorld.y, sunWorld.z, cam);
  if (sunCam.z > 20) {
    const sp = projectCamPoint(sunCam, cam);
    const radius = atmo.night ? 26 : 34;
    const haloRadius = atmo.night ? 120 : 210;

    const halo = ctx.createRadialGradient(sp.x, sp.y, radius * 0.2, sp.x, sp.y, haloRadius);
    halo.addColorStop(0, rgbString(atmo.sunColor, 0.95));
    halo.addColorStop(0.22, rgbString(atmo.sunColor, 0.42));
    halo.addColorStop(0.58, rgbString(atmo.sunColor, 0.12));
    halo.addColorStop(1, rgbString(atmo.sunColor, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgbString(mixRgb(atmo.sunColor, [255, 255, 255], 0.65), 0.95);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3D Projected Volumetric-Style Cumulus Cloud Deck
  renderClouds(ctx, cam, map, weather, atmo, time);

  return atmo;
}

function renderClouds(ctx, cam, map, weather, atmo, time) {
  const count = Math.round(clamp(atmo.cloudDensity * 22, 6, 32));
  const cell = 1100;
  const cxIdx = Math.floor(cam.x / cell);
  const czIdx = Math.floor(cam.z / cell);
  const driftX = time * (weather.windX * 0.9 + 3);
  const driftZ = time * (weather.windZ * 0.9 + 2);

  const puffs = [];
  for (let gx = cxIdx - 3; gx <= cxIdx + 3; gx++) {
    for (let gz = czIdx - 3; gz <= czIdx + 4; gz++) {
      const h1 = hash2D(gx, gz, map.seed + 701);
      if (h1 > clamp(atmo.cloudDensity * 0.88, 0.25, 0.92)) continue;
      const wx = gx * cell + hash2D(gx, gz, map.seed + 719) * cell + (driftX % cell);
      const wz = gz * cell + hash2D(gx, gz, map.seed + 733) * cell + (driftZ % cell);
      const wy = 660 + hash2D(gx, gz, map.seed + 757) * 260;

      const cPt = worldToCamera(wx, wy, wz, cam);
      if (cPt.z < 260 || cPt.z > 6500) continue;
      const p = projectCamPoint(cPt, cam);
      if (p.x < -280 || p.x > cam.width + 280 || p.y < -180 || p.y > cam.height + 80) continue;

      const size = (120 + hash2D(gx, gz, map.seed + 787) * 140) * p.scale;
      if (size < 8) continue;
      puffs.push({ x: p.x, y: p.y, z: cPt.z, size, seed: h1 });
    }
  }

  puffs.sort((a, b) => b.z - a.z);
  const limit = Math.min(puffs.length, count + 12);

  const topCol = atmo.night
    ? mixRgb([68, 86, 132], atmo.horizon, 0.35)
    : mixRgb([252, 253, 255], atmo.sunColor, 0.22);
  const botCol = atmo.night
    ? [28, 38, 68]
    : mixRgb([164, 182, 206], atmo.fogColor, 0.45);

  for (let i = 0; i < limit; i++) {
    const cl = puffs[i];
    const fogAlpha = Math.exp(-cl.z * atmo.fogDensity * 0.48);
    const alpha = clamp(fogAlpha * (weather.id === 'storm-gusts' ? 0.78 : 0.66), 0.12, 0.82);

    ctx.save();
    ctx.translate(cl.x, cl.y);

    // Underside shadow lobe
    ctx.fillStyle = rgbString(botCol, alpha * 0.75);
    drawCloudLobe(ctx, 0, cl.size * 0.14, cl.size * 1.15, cl.size * 0.36);

    // Sunlit upper puffs
    ctx.fillStyle = rgbString(topCol, alpha);
    drawCloudLobe(ctx, -cl.size * 0.44, 0, cl.size * 0.52, cl.size * 0.32);
    drawCloudLobe(ctx, cl.size * 0.42, cl.size * 0.03, cl.size * 0.48, cl.size * 0.3);
    drawCloudLobe(ctx, 0, -cl.size * 0.12, cl.size * 0.68, cl.size * 0.42);
    ctx.restore();
  }
}

function drawCloudLobe(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(2, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Renders atmospheric weather effects in foreground (rain streaks, wind lines, fog veil).
 */
export function renderWeatherOverlay(ctx, cam, weather, flight, time) {
  const w = cam.width;
  const h = cam.height;

  if (weather.precipitation === 'rain') {
    ctx.save();
    ctx.strokeStyle = 'rgba(204, 224, 245, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    const slant = weather.windX * 1.8 - flight.roll * 40;
    for (let i = 0; i < 85; i++) {
      const px = ((hash2D(i, 11, 901) * w + time * 420 * (0.4 + (i % 5) * 0.12)) % (w + 120)) - 60;
      const py = ((hash2D(i, 29, 901) * h + time * 980 * (0.6 + (i % 4) * 0.14)) % (h + 80)) - 40;
      ctx.moveTo(px, py);
      ctx.lineTo(px + slant * 0.45, py + 26);
    }
    ctx.stroke();
    ctx.restore();
  } else if (weather.precipitation === 'mist') {
    const mistGrad = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.88);
    mistGrad.addColorStop(0, 'rgba(202, 218, 232, 0.04)');
    mistGrad.addColorStop(0.55, 'rgba(202, 218, 232, 0.16)');
    mistGrad.addColorStop(1, 'rgba(202, 218, 232, 0.08)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, 0, w, h);
  } else if (weather.precipitation === 'wind') {
    ctx.save();
    ctx.strokeStyle = 'rgba(240, 248, 255, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const px = ((hash2D(i, 5, 411) * w + time * 640) % (w + 160)) - 80;
      const py = hash2D(i, 19, 411) * h * 0.72 + 40;
      ctx.moveTo(px, py);
      ctx.lineTo(px + 64, py + 6);
    }
    ctx.stroke();
    ctx.restore();
  }
}
