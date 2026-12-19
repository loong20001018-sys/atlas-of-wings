import { clamp, rgbString } from '../engine/math3d.js';

/**
 * Renders the Top-Right Tactical Atlas Minimap:
 * - Local terrain/water elevation shading rotated heading-up
 * - Runway strip & summit pad marker
 * - Remaining ring course route & active highlighted ring
 * - Aircraft icon centered + wind direction vector
 */
export function renderMinimap(ctx, width, flight, terrain, missionRunner, weather) {
  const size = 148;
  const margin = 18;
  const cx = width - margin - size * 0.5;
  const cy = margin + size * 0.5;
  const r = size * 0.5;
  const range = 1450; // meters shown to edge of radar
  const scale = r / range;

  ctx.save();

  // Radar bezel background
  ctx.fillStyle = 'rgba(7, 15, 28, 0.86)';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.68)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Clip inside radar disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
  ctx.clip();

  // Coarse terrain / water radar cells sampled in heading-up orientation
  const cosY = Math.cos(flight.yaw);
  const sinY = Math.sin(flight.yaw);
  const wl = terrain.waterLevel;
  const pal = terrain.map.palette;
  const ws = terrain.map.waterStyle;
  const grid = 15;
  const cellPx = (size / grid) + 1;

  for (let gy = 0; gy < grid; gy++) {
    const sy = -r + (gy + 0.5) * (size / grid);
    const localForward = -sy / scale;
    for (let gx = 0; gx < grid; gx++) {
      const sx = -r + (gx + 0.5) * (size / grid);
      if (sx * sx + sy * sy > (r + 8) * (r + 8)) continue;
      const localRight = sx / scale;
      const wx = flight.x + localForward * sinY + localRight * cosY;
      const wz = flight.z + localForward * cosY - localRight * sinY;
      const h = terrain.getHeight(wx, wz);

      if (h <= wl) {
        ctx.fillStyle = rgbString(ws.emissive ? [168, 48, 20] : [16, 62, 98], 0.82);
      } else if (h > terrain.profile.snowLine) {
        ctx.fillStyle = rgbString(pal.peak, 0.55);
      } else {
        ctx.fillStyle = rgbString(pal.low, 0.52);
      }
      ctx.fillRect(cx + sx - cellPx * 0.5, cy + sy - cellPx * 0.5, cellPx, cellPx);
    }
  }

  // Range rings & crosshairs
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
  ctx.moveTo(cx - r, cy);
  ctx.lineTo(cx + r, cy);
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx, cy + r);
  ctx.stroke();

  const worldToMap = (wx, wz) => {
    const dx = wx - flight.x;
    const dz = wz - flight.z;
    const forward = dx * sinY + dz * cosY;
    const right = dx * cosY - dz * sinY;
    return {
      x: cx + right * scale,
      y: cy - forward * scale,
    };
  };

  // Runway icon on radar
  const rw = terrain.runway;
  const rSin = Math.sin(rw.heading || 0);
  const rCos = Math.cos(rw.heading || 0);
  const hl = rw.length * 0.5;
  const rwA = worldToMap(rw.x - rSin * hl, rw.z - rCos * hl);
  const rwB = worldToMap(rw.x + rSin * hl, rw.z + rCos * hl);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(rwA.x, rwA.y);
  ctx.lineTo(rwB.x, rwB.y);
  ctx.stroke();

  // Course line connecting remaining rings
  const rings = missionRunner.rings;
  const activeIdx = missionRunner.activeRingIndex;
  if (activeIdx < rings.length) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = activeIdx; i < rings.length; i++) {
      const p = worldToMap(rings[i].x, rings[i].z);
      if (i === activeIdx) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    // Ring dots
    for (let i = activeIdx; i < rings.length; i++) {
      const p = worldToMap(rings[i].x, rings[i].z);
      // Clamp active ring marker to radar edge so pilot always knows direction
      let px = p.x;
      let py = p.y;
      const distPx = Math.hypot(px - cx, py - cy);
      if (i === activeIdx && distPx > r - 8) {
        px = cx + ((px - cx) / distPx) * (r - 8);
        py = cy + ((py - cy) / distPx) * (r - 8);
      }
      ctx.fillStyle = i === activeIdx ? '#fbbf24' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(px, py, i === activeIdx ? 5.2 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      if (i === activeIdx) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
    }
  } else if (missionRunner.mission.requireLanding) {
    const goal = missionRunner.getLandingGoal();
    if (goal) {
      const p = worldToMap(goal.x, goal.z);
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(clamp(p.x, cx - r + 8, cx + r - 8), clamp(p.y, cy - r + 8, cy + r - 8), 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Player aircraft triangle centered
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx + 6, cy + 6);
  ctx.lineTo(cx, cy + 3);
  ctx.lineTo(cx - 6, cy + 6);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // North indicator tick around outer rim
  const northA = -Math.PI * 0.5 - flight.yaw;
  const nx = cx + Math.cos(northA) * (r + 1);
  const ny = cy + Math.sin(northA) * (r + 1);
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(nx, ny, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', nx, ny + 0.5);

  // Minimap label + Wind readout below radar
  const windKts = Math.round(Math.hypot(weather.windX, weather.windZ) * 1.4);
  ctx.fillStyle = 'rgba(8, 16, 30, 0.78)';
  ctx.beginPath();
  ctx.roundRect(cx - 62, cy + r + 8, 124, 22, 6);
  ctx.fill();
  ctx.fillStyle = '#bae6fd';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`RADAR · WIND ${windKts}KT`, cx, cy + r + 19);

  ctx.restore();
}
