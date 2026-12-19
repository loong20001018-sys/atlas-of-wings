import {
  clamp,
  clipPolygonNear,
  mixRgb,
  projectCamPoint,
  rgbString,
  smoothstep,
  worldToCamera,
} from '../engine/math3d.js';

/**
 * 3D Projected Heightfield Terrain, Water, Runway & Landmark Renderer.
 * Uses a two-tier world-snapped LOD grid (distant mountain range + detailed near mesh)
 * with directional sun lighting, slope/altitude biome shading, water specular reflections,
 * atmospheric distance fog, runway markings, summit pads, and regional 3D landmarks.
 */
export function renderTerrain(ctx, cam, terrain, atmo, time) {
  const map = terrain.map;
  const polys = [];

  // Outer horizon mountain tier (step 220m, radius 4600m) for grand sweeping peaks
  collectGridPolys(polys, cam, terrain, atmo, time, 220, 21, 1300);

  // Inner high-detail terrain tier (step 60m, radius 1500m) for crisp lakes, cliffs & valleys
  collectGridPolys(polys, cam, terrain, atmo, time, 60, 25, 0);

  // Back-to-front painter's sort
  polys.sort((a, b) => b.depth - a.depth);

  // Draw shaded terrain quads
  ctx.lineJoin = 'round';
  for (let i = 0; i < polys.length; i++) {
    const p = polys[i];
    const pts = p.pts;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let j = 1; j < pts.length; j++) {
      ctx.lineTo(pts[j].x, pts[j].y);
    }
    ctx.closePath();
    ctx.fillStyle = p.color;
    ctx.fill();
    // Subtle same-color stroke seals subpixel seams between adjacent heightfield quads
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  // Draw 3D Runway directly onto its flattened lakeside/plateau pad
  renderRunway(ctx, cam, terrain, atmo, time);

  // Draw Summit Landing Pad if visible
  if (map.summitPad) {
    renderSummitPad(ctx, cam, terrain, atmo, time);
  }

  // Draw Regional 3D Landmarks (hangars, ATC towers, piers, neon skyline towers, icebergs)
  renderLandmarks(ctx, cam, terrain, atmo, time);
}

function collectGridPolys(polys, cam, terrain, atmo, time, step, halfCells, minInnerDist) {
  const map = terrain.map;
  const wl = terrain.waterLevel;
  const ws = map.waterStyle;
  const sun = atmo.sunDir;

  const baseX = Math.floor(cam.x / step) * step;
  const baseZ = Math.floor(cam.z / step) * step;
  const size = halfCells * 2 + 1;

  // Sample vertex grid once (cached per frame)
  const vx = new Float32Array(size * size);
  const vy = new Float32Array(size * size);
  const vz = new Float32Array(size * size);
  const vh = new Float32Array(size * size); // raw height (for water depth)
  const cx = new Float32Array(size * size);
  const cy = new Float32Array(size * size);
  const cz = new Float32Array(size * size);

  for (let gz = 0; gz < size; gz++) {
    const worldZ = baseZ + (gz - halfCells) * step;
    for (let gx = 0; gx < size; gx++) {
      const worldX = baseX + (gx - halfCells) * step;
      const idx = gz * size + gx;
      const rawH = terrain.getHeight(worldX, worldZ);
      const surfY = rawH < wl ? wl : rawH;

      vx[idx] = worldX;
      vy[idx] = surfY;
      vz[idx] = worldZ;
      vh[idx] = rawH;

      const c = worldToCamera(worldX, surfY, worldZ, cam);
      cx[idx] = c.x;
      cy[idx] = c.y;
      cz[idx] = c.z;
    }
  }

  const maxVisibleZ = minInnerDist > 0 ? 5200 : 2100;
  const cullSlopeX = (cam.halfW / cam.focal) * 1.32;

  for (let gz = 0; gz < size - 1; gz++) {
    for (let gx = 0; gx < size - 1; gx++) {
      const i00 = gz * size + gx;
      const i10 = i00 + 1;
      const i01 = i00 + size;
      const i11 = i01 + 1;

      const z00 = cz[i00];
      const z10 = cz[i10];
      const z01 = cz[i01];
      const z11 = cz[i11];

      // Frustum near/far reject
      const maxZ = Math.max(z00, z10, z01, z11);
      if (maxZ < 8) continue;
      const avgZ = (z00 + z10 + z01 + z11) * 0.25;
      if (avgZ > maxVisibleZ) continue;

      // Skip inner region when building outer LOD tier
      const midX = (vx[i00] + vx[i11]) * 0.5;
      const midZ = (vz[i00] + vz[i11]) * 0.5;
      if (minInnerDist > 0) {
        if (Math.abs(midX - cam.x) < minInnerDist && Math.abs(midZ - cam.z) < minInnerDist) {
          continue;
        }
      }

      // Horizontal frustum reject
      const avgCamX = (cx[i00] + cx[i10] + cx[i01] + cx[i11]) * 0.25;
      if (Math.abs(avgCamX) > Math.max(maxZ, 80) * cullSlopeX + step * 1.4) continue;

      // Clip quad against near plane
      const camQuad = [
        { x: cx[i00], y: cy[i00], z: z00 },
        { x: cx[i10], y: cy[i10], z: z10 },
        { x: cx[i11], y: cy[i11], z: z11 },
        { x: cx[i01], y: cy[i01], z: z01 },
      ];
      const clipped = z00 >= 8 && z10 >= 8 && z01 >= 8 && z11 >= 8 ? camQuad : clipPolygonNear(camQuad, 8);
      if (clipped.length < 3) continue;

      const screenPts = new Array(clipped.length);
      let minSx = 1e9;
      let maxSx = -1e9;
      let minSy = 1e9;
      let maxSy = -1e9;
      for (let k = 0; k < clipped.length; k++) {
        const sp = projectCamPoint(clipped[k], cam);
        screenPts[k] = sp;
        if (sp.x < minSx) minSx = sp.x;
        if (sp.x > maxSx) maxSx = sp.x;
        if (sp.y < minSy) minSy = sp.y;
        if (sp.y > maxSy) maxSy = sp.y;
      }

      if (maxSx < -40 || minSx > cam.width + 40 || maxSy < -40 || minSy > cam.height + 40) continue;

      // Determine whether quad is water or land
      const rawAvg = (vh[i00] + vh[i10] + vh[i01] + vh[i11]) * 0.25;
      const isWater = vh[i00] <= wl + 0.2 && vh[i10] <= wl + 0.2 && vh[i01] <= wl + 0.2 && vh[i11] <= wl + 0.2;

      let litRgb;
      const dist = Math.hypot(midX - cam.x, midZ - cam.z);

      if (isWater) {
        const depthT = smoothstep(wl - 34, wl, rawAvg);
        let baseW = mixRgb(ws.deep, ws.shallow, depthT);

        // Subtle animated wave shimmer + sun specular reflection path
        const wave = Math.sin(midX * 0.032 + time * 1.8) * Math.cos(midZ * 0.028 - time * 1.4);
        if (ws.emissive) {
          // Glowing volcanic magma veins
          const pulse = 0.5 + 0.5 * Math.sin(midX * 0.018 + midZ * 0.022 + time * 2.2);
          litRgb = mixRgb(ws.deep, ws.foam, pulse * 0.58 + depthT * 0.35);
        } else {
          // View-to-sun specular glitter across water surface
          const vxCam = midX - cam.x;
          const vyCam = wl - cam.y;
          const vzCam = midZ - cam.z;
          const vLen = Math.hypot(vxCam, vyCam, vzCam) || 1;
          const rx = vxCam / vLen;
          const ry = -vyCam / vLen;
          const rz = vzCam / vLen;
          const specDot = clamp(rx * sun.x + ry * sun.y + rz * sun.z, 0, 1);
          const spec = Math.pow(specDot, 14) * 0.72 * atmo.sunIntensity;

          // Shoreline foam accent when very shallow
          if (rawAvg > wl - 4.5) {
            baseW = mixRgb(baseW, ws.foam, smoothstep(wl - 4.5, wl, rawAvg) * 0.52);
          }

          litRgb = [
            baseW[0] * (0.88 + wave * 0.05) + ws.specular[0] * spec,
            baseW[1] * (0.9 + wave * 0.05) + ws.specular[1] * spec,
            baseW[2] * (0.94 + wave * 0.04) + ws.specular[2] * spec,
          ];
        }
      } else {
        // Compute surface normal from the 4 quad corners
        const dhx = ((vy[i10] - vy[i00]) + (vy[i11] - vy[i01])) * 0.5;
        const dhz = ((vy[i01] - vy[i00]) + (vy[i11] - vy[i10])) * 0.5;
        const nx = -dhx;
        const ny = step;
        const nz = -dhz;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        const nX = nx / nLen;
        const nY = ny / nLen;
        const nZ = nz / nLen;

        const avgY = (vy[i00] + vy[i10] + vy[i01] + vy[i11]) * 0.25;
        const biome = terrain.getBiomeColor(midX, midZ, avgY, nY);

        // Directional sunlight + hemisphere sky/ground ambient bounce
        const ndl = clamp(nX * sun.x + nY * sun.y + nZ * sun.z, 0, 1);
        const hemi = mixRgb(atmo.ambientBottom, atmo.ambientTop, clamp(nY * 0.5 + 0.5, 0, 1));
        const sunScale = (atmo.night ? 0.42 : 0.92) * atmo.sunIntensity;

        litRgb = [
          (biome[0] * (hemi[0] / 255 * 0.58 + (atmo.sunColor[0] / 255) * ndl * sunScale)),
          (biome[1] * (hemi[1] / 255 * 0.58 + (atmo.sunColor[1] / 255) * ndl * sunScale)),
          (biome[2] * (hemi[2] / 255 * 0.58 + (atmo.sunColor[2] / 255) * ndl * sunScale)),
        ];

        // Subtle warm glow on volcanic slopes near magma level
        if (ws.emissive && avgY < wl + 48) {
          const lavaGlow = (1 - smoothstep(wl, wl + 48, avgY)) * 0.35;
          litRgb = mixRgb(litRgb, [255, 110, 30], lavaGlow);
        }
      }

      // Exponential atmospheric distance fog for crisp aerial perspective
      const fogT = 1 - Math.exp(-dist * atmo.fogDensity);
      const finalRgb = mixRgb(litRgb, atmo.fogColor, clamp(fogT, 0, 0.92));

      polys.push({
        pts: screenPts,
        depth: avgZ + (minInnerDist > 0 ? 12 : 0),
        color: rgbString(finalRgb),
      });
    }
  }
}

/** Projects and fills a 3D world-space quad with near-plane clipping. */
function drawWorldQuad(ctx, cam, worldPts, fillStyle, strokeStyle = null, lineWidth = 1) {
  const camPts = worldPts.map((p) => worldToCamera(p[0], p[1], p[2], cam));
  if (camPts.every((p) => p.z < 5)) return false;
  const clipped = clipPolygonNear(camPts, 5);
  if (clipped.length < 3) return false;

  ctx.beginPath();
  for (let i = 0; i < clipped.length; i++) {
    const sp = projectCamPoint(clipped[i], cam);
    if (i === 0) ctx.moveTo(sp.x, sp.y);
    else ctx.lineTo(sp.x, sp.y);
  }
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  return true;
}

/** Helper to transform local runway (across, along) into world (x, y, z). */
function runwayPt(rw, across, along, yOffset = 0.6) {
  const s = Math.sin(rw.heading || 0);
  const c = Math.cos(rw.heading || 0);
  return [
    rw.x + along * s + across * c,
    rw.elevation + yOffset,
    rw.z + along * c - across * s,
  ];
}

function renderRunway(ctx, cam, terrain, atmo, time) {
  const rw = terrain.runway;
  const dist = Math.hypot(rw.x - cam.x, rw.z - cam.z);
  if (dist > 3400) return;

  const hw = rw.width * 0.5;
  const hl = rw.length * 0.5;

  // Gravel/concrete shoulder apron
  drawWorldQuad(
    ctx,
    cam,
    [
      runwayPt(rw, -hw - 6, -hl - 10, 0.35),
      runwayPt(rw, hw + 6, -hl - 10, 0.35),
      runwayPt(rw, hw + 6, hl + 10, 0.35),
      runwayPt(rw, -hw - 6, hl + 10, 0.35),
    ],
    'rgba(148, 158, 168, 0.55)'
  );

  // Main asphalt deck
  const drawn = drawWorldQuad(
    ctx,
    cam,
    [
      runwayPt(rw, -hw, -hl, 0.7),
      runwayPt(rw, hw, -hl, 0.7),
      runwayPt(rw, hw, hl, 0.7),
      runwayPt(rw, -hw, hl, 0.7),
    ],
    rw.surface,
    'rgba(241, 245, 249, 0.85)',
    1.5
  );
  if (!drawn) return;

  // Threshold piano-key bars at both ends
  for (const end of [-1, 1]) {
    const zBase = end * (hl - 22);
    for (let k = -2; k <= 2; k++) {
      const a0 = k * 5.2 - 1.4;
      const a1 = k * 5.2 + 1.4;
      drawWorldQuad(
        ctx,
        cam,
        [
          runwayPt(rw, a0, zBase - 12, 0.9),
          runwayPt(rw, a1, zBase - 12, 0.9),
          runwayPt(rw, a1, zBase + 12, 0.9),
          runwayPt(rw, a0, zBase + 12, 0.9),
        ],
        'rgba(248, 250, 252, 0.92)'
      );
    }
  }

  // Dashed white centerline
  for (let along = -hl + 50; along <= hl - 60; along += 44) {
    drawWorldQuad(
      ctx,
      cam,
      [
        runwayPt(rw, -0.9, along, 0.95),
        runwayPt(rw, 0.9, along, 0.95),
        runwayPt(rw, 0.9, along + 22, 0.95),
        runwayPt(rw, -0.9, along + 22, 0.95),
      ],
      'rgba(248, 250, 252, 0.9)'
    );
  }

  // Lit runway edge lights & approach lead-in beacons
  const pulse = 0.72 + 0.28 * Math.sin(time * 5.5);
  for (let along = -hl; along <= hl; along += 58) {
    for (const side of [-hw - 2, hw + 2]) {
      const wp = runwayPt(rw, side, along, 1.8);
      const cp = worldToCamera(wp[0], wp[1], wp[2], cam);
      if (cp.z < 10 || cp.z > 2400) continue;
      const sp = projectCamPoint(cp, cam);
      const r = clamp((atmo.night ? 3.8 : 2.6) * (600 / cp.z), 1.4, 6.2);
      ctx.fillStyle = rw.lightsColor || '#ffe082';
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function renderSummitPad(ctx, cam, terrain, atmo, time) {
  const pad = terrain.summitPad;
  const dist = Math.hypot(pad.x - cam.x, pad.z - cam.z);
  if (dist > 2800) return;

  const y = terrain.getSummitElevation() + 0.9;
  const r = pad.radius * 0.65;
  drawWorldQuad(
    ctx,
    cam,
    [
      [pad.x - r, y, pad.z - r],
      [pad.x + r, y, pad.z - r],
      [pad.x + r, y, pad.z + r],
      [pad.x - r, y, pad.z + r],
    ],
    'rgba(45, 55, 72, 0.9)',
    '#facc15',
    2.2
  );

  // Corner beacons
  const glow = 0.65 + 0.35 * Math.sin(time * 6);
  const corners = [
    [pad.x - r, y + 2, pad.z - r],
    [pad.x + r, y + 2, pad.z - r],
    [pad.x + r, y + 2, pad.z + r],
    [pad.x - r, y + 2, pad.z + r],
  ];
  ctx.globalAlpha = glow;
  ctx.fillStyle = '#38bdf8';
  for (const c of corners) {
    const cp = worldToCamera(c[0], c[1], c[2], cam);
    if (cp.z < 12) continue;
    const sp = projectCamPoint(cp, cam);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, clamp(1800 / cp.z, 2, 6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function renderLandmarks(ctx, cam, terrain, atmo, time) {
  const landmarks = terrain.map.landmarks || [];
  const items = [];

  for (const lm of landmarks) {
    const baseY = lm.type === 'iceberg' || lm.type === 'pier'
      ? terrain.waterLevel
      : terrain.getHeight(lm.x, lm.z);
    const c = worldToCamera(lm.x, baseY, lm.z, cam);
    if (c.z < 16 || c.z > 2800) continue;
    items.push({ lm, baseY, depth: c.z });
  }

  items.sort((a, b) => b.depth - a.depth);

  for (const { lm, baseY } of items) {
    if (lm.type === 'hangar') {
      drawBox3D(ctx, cam, lm.x, baseY, lm.z, 22, 11, 28, lm.color, '#e2e8f0');
    } else if (lm.type === 'tower') {
      drawBox3D(ctx, cam, lm.x, baseY, lm.z, 8, 26, 8, '#cbd5e1', lm.color);
      // Blinking beacon on top of ATC tower
      const cp = worldToCamera(lm.x, baseY + 29, lm.z, cam);
      if (cp.z > 12) {
        const sp = projectCamPoint(cp, cam);
        ctx.fillStyle = Math.sin(time * 4) > 0 ? '#ef4444' : '#f87171';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, clamp(1600 / cp.z, 2, 6), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (lm.type === 'neonTower') {
      const h = lm.height || 95;
      drawBox3D(ctx, cam, lm.x, baseY, lm.z, 26, h, 26, '#141d38', lm.color);
      // Neon crown glow
      const cp = worldToCamera(lm.x, baseY + h + 3, lm.z, cam);
      if (cp.z > 15) {
        const sp = projectCamPoint(cp, cam);
        ctx.fillStyle = lm.color;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, clamp(2800 / cp.z, 3, 9), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (lm.type === 'pier') {
      drawBox3D(ctx, cam, lm.x, baseY - 1, lm.z, 10, 3, 46, lm.color, '#a37748');
    } else if (lm.type === 'iceberg') {
      const sz = lm.size || 42;
      drawBox3D(ctx, cam, lm.x, baseY - 2, lm.z, sz, sz * 0.45, sz * 0.8, '#d8f0fa', '#f8fdff');
    }
  }
}

function drawBox3D(ctx, cam, x, y, z, w, h, d, wallColor, roofColor) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  // Front/Back/Side faces depending on camera relative side
  const frontZ = cam.z < z ? z - hd : z + hd;
  const sideX = cam.x < x ? x - hw : x + hw;

  drawWorldQuad(
    ctx,
    cam,
    [
      [x - hw, y, frontZ],
      [x + hw, y, frontZ],
      [x + hw, y + h, frontZ],
      [x - hw, y + h, frontZ],
    ],
    wallColor,
    'rgba(15,23,42,0.35)',
    1
  );

  drawWorldQuad(
    ctx,
    cam,
    [
      [sideX, y, z - hd],
      [sideX, y, z + hd],
      [sideX, y + h, z + hd],
      [sideX, y + h, z - hd],
    ],
    wallColor,
    'rgba(15,23,42,0.35)',
    1
  );

  drawWorldQuad(
    ctx,
    cam,
    [
      [x - hw, y + h, z - hd],
      [x + hw, y + h, z - hd],
      [x + hw, y + h, z + hd],
      [x - hw, y + h, z + hd],
    ],
    roofColor
  );
}
