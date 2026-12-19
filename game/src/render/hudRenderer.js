import { clamp, headingDegrees, projectCamPoint, worldToCamera, wrapAngle } from '../engine/math3d.js';

/**
 * Renders the primary high-contrast Aviation HUD:
 * - Big readable ALT, SPD, HDG telemetry block at safe top-left margin
 * - Top-center mission progress bar (Map, Mission, Rings X/N, Timer, Score, Weather)
 * - Dynamic next-ring / runway directional arrow
 * - Subtle center flight-path vector reticle
 * - Stall / Terrain alert banners and event toasts
 * - Tasteful Cover Title Banner when in ?shot=cover mode (never obstructing plane/ring/HUD)
 */
export function renderHUD(ctx, cam, flight, missionRunner, map, aircraft, weather, options = {}) {
  const w = cam.width;
  const h = cam.height;

  ctx.save();

  // --- 1. BIG READABLE TELEMETRY BLOCK (Top-Left, safe margin 18px) ---
  const boxX = 18;
  const boxY = 16;
  const boxW = 248;
  const boxH = 128;

  ctx.fillStyle = 'rgba(8, 16, 30, 0.82)';
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  const hdgStr = String(flight.headingDeg).padStart(3, '0') + '°';
  const rows = [
    { label: 'ALT', value: `${flight.altitudeFt.toLocaleString()} FT`, color: '#7dd3fc' },
    { label: 'SPD', value: `${flight.speedKts} KTS`, color: '#fde047' },
    { label: 'HDG', value: `${hdgStr} ${compassCardinal(flight.headingDeg)}`, color: '#6ee7b7' },
  ];

  rows.forEach((row, i) => {
    const ry = boxY + 26 + i * 36;
    ctx.font = '800 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(row.label, boxX + 16, ry);

    ctx.font = '800 25px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = row.color;
    ctx.textAlign = 'right';
    ctx.fillText(row.value, boxX + boxW - 16, ry);
  });

  // --- 2. TOP-CENTER MISSION STATUS STRIP ---
  const centerW = clamp(w * 0.44, 380, 560);
  const centerX = (w - centerW) * 0.5;
  const centerY = 16;
  const centerH = 68;

  ctx.fillStyle = 'rgba(8, 16, 30, 0.82)';
  ctx.beginPath();
  ctx.roundRect(centerX, centerY, centerW, centerH, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Mission title & map/weather tag
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 15px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${map.name.toUpperCase()} · ${missionRunner.mission.title}`, centerX + 14, centerY + 21);

  // Weather badge pill
  ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.beginPath();
  ctx.roundRect(centerX + centerW - 114, centerY + 9, 102, 22, 6);
  ctx.fill();
  ctx.fillStyle = '#bae6fd';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(weather.badge, centerX + centerW - 63, centerY + 20);

  // Bottom strip: RINGS / TIMER / SCORE
  const totalScore = missionRunner.ringScore + missionRunner.precisionScore;
  const ringLabel =
    missionRunner.activeRingIndex >= missionRunner.rings.length && missionRunner.mission.requireLanding
      ? `LAND ${missionRunner.getLandingGoal()?.label || 'RUNWAY'}`
      : `RINGS ${missionRunner.ringsCleared} / ${missionRunner.rings.length}`;

  ctx.font = '800 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fbbf24';
  ctx.fillText(ringLabel, centerX + 14, centerY + 48);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(formatTimer(missionRunner.elapsed), centerX + centerW * 0.54, centerY + 48);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#34d399';
  ctx.fillText(`SCORE ${totalScore.toLocaleString()}`, centerX + centerW - 14, centerY + 48);

  // --- 3. COVER SHOT BANNER (Tasteful aviation badge, unobstructed center) ---
  if (options.showCoverBanner) {
    const bw = 420;
    const bh = 62;
    const bx = (w - bw) * 0.5;
    const by = centerY + centerH + 10;

    const grad = ctx.createLinearGradient(bx, by, bx + bw, by);
    grad.addColorStop(0, 'rgba(9, 18, 34, 0.78)');
    grad.addColorStop(0.5, 'rgba(14, 30, 56, 0.88)');
    grad.addColorStop(1, 'rgba(9, 18, 34, 0.78)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();

    ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 28px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ATLAS OF WINGS', w * 0.5, by + 23);

    ctx.fillStyle = '#fde047';
    ctx.font = '800 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('6 MAPS · 24 MISSIONS · 8 AIRCRAFT · 5 WEATHERS', w * 0.5, by + 46);
  }

  // --- 4. NEXT-RING DIRECTIONAL ARROW ---
  const wp = missionRunner.getWaypoint();
  if (wp) {
    renderNextRingArrow(ctx, cam, flight, wp, options.showCoverBanner ? 166 : 102);
  }

  // --- 5. SUBTLE CENTER FLIGHT-PATH RETICLE ---
  if (cam.mode === 'cockpit') {
    const cx = w * 0.5;
    const cy = h * 0.45;
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.moveTo(cx - 22, cy);
    ctx.lineTo(cx - 10, cy);
    ctx.moveTo(cx + 10, cy);
    ctx.lineTo(cx + 22, cy);
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx, cy - 9);
    ctx.stroke();
  }

  // --- 6. CRITICAL WARNING BANNERS (STALL / TERRAIN) ---
  if (flight.stallWarning || flight.terrainWarning) {
    const warnText = flight.terrainWarning ? 'PULL UP — TERRAIN ALERT' : 'STALL WARNING — ADD THROTTLE';
    const wy = h - 210;
    ctx.fillStyle = 'rgba(220, 38, 38, 0.88)';
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - 185, wy - 18, 370, 36, 8);
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 16px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(warnText, w * 0.5, wy);
  }

  // --- 7. RING CLEAR / EVENT CALLOUT TOAST ---
  if (missionRunner.lastEventTimer > 0 && missionRunner.lastEventText) {
    const alpha = clamp(missionRunner.lastEventTimer, 0, 1);
    const ty = h * 0.25;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(6, 28, 22, 0.85)';
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - 155, ty - 16, 310, 32, 8);
    ctx.fill();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#a7f3d0';
    ctx.font = '800 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(missionRunner.lastEventText, w * 0.5, ty);
    ctx.globalAlpha = 1;
  }

  // --- 8. COMPACT CONTROLS HINT (Top-Left below ALT/SPD/HDG) ---
  if (!options.hideHints) {
    ctx.fillStyle = 'rgba(8, 16, 30, 0.68)';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY + boxH + 8, boxW, 24, 6);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('[C] CAM  [M] MOUSE  [H] HELP  [P] PAUSE', boxX + boxW * 0.5, boxY + boxH + 20);
  }

  ctx.restore();
}

function renderNextRingArrow(ctx, cam, flight, wp, topSafeY) {
  const dx = wp.x - flight.x;
  const dz = wp.z - flight.z;
  const dy = wp.y - flight.y;
  const dist = Math.round(Math.hypot(dx, dy, dz));
  const bearing = Math.atan2(dx, dz);
  const relYaw = wrapAngle(bearing - flight.yaw);

  // Check if target is already comfortably centered on screen
  const c = worldToCamera(wp.x, wp.y, wp.z, cam);
  let showEdgeArrow = true;
  if (c.z > 20) {
    const sp = projectCamPoint(c, cam);
    if (sp.x > cam.width * 0.2 && sp.x < cam.width * 0.8 && sp.y > topSafeY && sp.y < cam.height * 0.72) {
      showEdgeArrow = false;
    }
  }

  // Compact top-center guidance chevron showing relative heading & distance to next ring
  const ax = cam.halfW + clamp(Math.sin(relYaw) * 140, -140, 140);
  const ay = topSafeY;

  ctx.save();
  ctx.translate(ax, ay);

  if (showEdgeArrow || Math.abs(relYaw) > 0.14) {
    ctx.save();
    ctx.rotate(clamp(relYaw, -Math.PI * 0.85, Math.PI * 0.85));
    ctx.fillStyle = wp.kind === 'landing' ? '#34d399' : '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(10, 8);
    ctx.lineTo(0, 3);
    ctx.lineTo(-10, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(8, 16, 30, 0.78)';
    ctx.beginPath();
    ctx.roundRect(-58, 12, 116, 18, 5);
    ctx.fill();
    ctx.fillStyle = wp.kind === 'landing' ? '#a7f3d0' : '#fef08a';
    ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${wp.label} · ${dist}m`, 0, 21);
  }
  ctx.restore();
}

function compassCardinal(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(((deg % 360) / 45)) % 8];
}

export function formatTimer(seconds) {
  const s = Math.max(0, seconds);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const tenths = Math.floor((s * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
