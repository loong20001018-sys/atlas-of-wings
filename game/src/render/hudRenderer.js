import { ATLAS_STATS } from '../data/atlasStats.js';
import { evaluateWeatherForecast } from '../data/weather.js';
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
  const centerW = clamp(w * 0.45, 410, 580);
  const centerX = (w - centerW) * 0.5;
  const centerY = 16;
  const centerH = 84;

  ctx.fillStyle = 'rgba(8, 16, 30, 0.84)';
  ctx.beginPath();
  ctx.roundRect(centerX, centerY, centerW, centerH, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.58)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Row 1: Mission title & weather tag
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 15px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${map.name.toUpperCase()} · ${missionRunner.mission.title}`, centerX + 14, centerY + 19);

  // Weather badge pill
  ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.beginPath();
  ctx.roundRect(centerX + centerW - 114, centerY + 8, 102, 22, 6);
  ctx.fill();
  ctx.fillStyle = '#bae6fd';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(weather.badge, centerX + centerW - 63, centerY + 19);

  // Row 2: RINGS / TIMER (with scaled Par) / SCORE
  const totalScore = missionRunner.ringScore + missionRunner.precisionScore + (missionRunner.traitScore || 0);
  const ringLabel =
    missionRunner.activeRingIndex >= missionRunner.rings.length && missionRunner.mission.requireLanding
      ? `LAND ${missionRunner.getLandingGoal()?.label || 'RUNWAY'}`
      : `RINGS ${missionRunner.ringsCleared} / ${missionRunner.rings.length}`;

  ctx.font = '800 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fbbf24';
  ctx.fillText(ringLabel, centerX + 14, centerY + 44);

  const scaledPar = missionRunner.scaledTimes?.parTime || missionRunner.mission.parTime;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`${formatTimer(missionRunner.elapsed)} / PAR ${scaledPar}s`, centerX + centerW * 0.52, centerY + 44);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#34d399';
  ctx.fillText(`SCORE ${totalScore.toLocaleString()}`, centerX + centerW - 14, centerY + 44);

  // Row 3: Live Contract Status Badge + Checkpoint Retry indicator
  const cStatus = missionRunner.getContractStatus
    ? missionRunner.getContractStatus(flight)
    : { label: 'ATLAS CONTRACT', color: '#38bdf8' };
  ctx.fillStyle = 'rgba(15, 29, 52, 0.92)';
  ctx.beginPath();
  ctx.roundRect(centerX + 12, centerY + 57, centerW * 0.58, 20, 5);
  ctx.fill();
  ctx.strokeStyle = cStatus.color;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.fillStyle = cStatus.color;
  ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`● ${cStatus.label}`, centerX + 20, centerY + 67);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  const chkText =
    missionRunner.checkpointRetries > 0
      ? `[B] CHKPT (${missionRunner.checkpointRetries}× +${missionRunner.penaltySeconds}s)`
      : '[B] CHKPT RETRY (+5s)';
  ctx.fillText(chkText, centerX + centerW - 14, centerY + 67);

  // --- 3. COVER SHOT BANNER (Tasteful aviation badge, unobstructed center) ---
  if (options.showCoverBanner) {
    const bw = 500;
    const bh = 64;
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
    ctx.font = '800 11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(
      `${ATLAS_STATS.maps} MAPS · ${ATLAS_STATS.missions} MISSIONS · ${ATLAS_STATS.ringGates} RINGS · ${ATLAS_STATS.aircraft} AIRCRAFT · ${ATLAS_STATS.feats} FEATS`,
      w * 0.5,
      by + 47
    );
  }

  // --- 4. NEXT-RING GUIDANCE (Bearing Arrow + Distance + Bearing + Altitude Delta) ---
  const wp = missionRunner.getWaypoint();
  if (wp) {
    renderNextRingArrow(ctx, cam, flight, wp, options.showCoverBanner ? 186 : 114);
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

  // --- 6. CRITICAL WARNING BANNERS (STALL / TERRAIN / MISSED RING) ---
  if (flight.stallWarning || flight.terrainWarning || missionRunner.missedRingPrompt) {
    const isMissedOnly = !flight.stallWarning && !flight.terrainWarning && missionRunner.missedRingPrompt;
    const warnText = flight.terrainWarning
      ? 'PULL UP — TERRAIN ALERT  [B] CHKPT'
      : flight.stallWarning
        ? 'STALL WARNING — ADD THROTTLE  [B] CHKPT'
        : 'RING MISSED — PRESS [B] CHECKPOINT (+5s)';
    const wy = h - 208;
    ctx.fillStyle = isMissedOnly ? 'rgba(180, 83, 9, 0.9)' : 'rgba(220, 38, 38, 0.88)';
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - 215, wy - 18, 430, 36, 8);
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 15px ui-monospace, SFMono-Regular, Menlo, monospace';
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
  let nextLeftY = boxY + boxH + 8;
  if (!options.hideHints) {
    ctx.fillStyle = 'rgba(8, 16, 30, 0.68)';
    ctx.beginPath();
    ctx.roundRect(boxX, nextLeftY, boxW, 24, 6);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('[C] CAM  [B] CHKPT  [H] HELP  [P] PAUSE', boxX + boxW * 0.5, nextLeftY + 12);
    nextLeftY += 32;
  }

  // --- 9. WEATHER FORECAST & WIND-SHEAR WARNING PANEL ---
  const forecast = flight.weatherForecast || evaluateWeatherForecast(weather, flight.time || 0);
  renderWeatherForecastBox(ctx, boxX, nextLeftY, boxW, forecast, flight, aircraft);

  ctx.restore();
}

function renderWeatherForecastBox(ctx, x, y, w, forecast, flight, aircraft) {
  const h = 68;
  const isActive = forecast.status === 'ACTIVE';
  const isIncoming = forecast.status === 'INCOMING';
  const borderColor = isActive
    ? 'rgba(249, 115, 22, 0.92)'
    : isIncoming
      ? 'rgba(251, 191, 36, 0.85)'
      : 'rgba(56, 189, 248, 0.5)';

  ctx.fillStyle = isActive ? 'rgba(67, 20, 7, 0.86)' : 'rgba(8, 16, 30, 0.82)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = isActive ? 2 : 1.5;
  ctx.stroke();

  // Header status + countdown
  const headerText = isActive
    ? `WIND SHEAR ACTIVE (${forecast.countdownSec}s)`
    : isIncoming
      ? `WX SHEAR IN T-${forecast.countdownSec}s`
      : `WX FORECAST · T-${forecast.countdownSec}s`;

  ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isActive ? '#fdba74' : isIncoming ? '#fde047' : '#7dd3fc';
  ctx.fillText(headerText, x + 12, y + 16);

  // Incoming front label + gust strength & direction
  const dirStr = String(forecast.shearDirDeg).padStart(3, '0') + '°';
  ctx.font = '800 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`${forecast.nextLabel.slice(0, 14)} ${dirStr} +${forecast.gustKts}KT`, x + 12, y + 36);

  // Aircraft trait mitigation / active boost readout
  const resistPct = Math.round((aircraft.trait?.effects?.shearResistance || 0) * 100);
  const traitLine =
    flight.boostTimer > 0
      ? `TRAIT: GATE BOOST +18KT`
      : `${aircraft.trait?.badge || 'STD'} · SHEAR -${resistPct}%`;
  ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = flight.boostTimer > 0 ? '#fde047' : '#6ee7b7';
  ctx.fillText(traitLine, x + 12, y + 54);

  // Mini directional wind-shear vector compass arrow on right side of card
  const ax = x + w - 24;
  const ay = y + h * 0.5;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.stroke();

  const relRad = ((forecast.shearDirDeg - flight.headingDeg) * Math.PI) / 180;
  ctx.rotate(relRad);
  ctx.fillStyle = isActive ? '#fb923c' : isIncoming ? '#fbbf24' : '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function renderNextRingArrow(ctx, cam, flight, wp, topSafeY) {
  const dx = wp.x - flight.x;
  const dz = wp.z - flight.z;
  const dy = wp.y - flight.y;
  const dist = Math.round(Math.hypot(dx, dy, dz));
  const bearingRad = Math.atan2(dx, dz);
  const bearingDeg = Math.round(headingDegrees(bearingRad)) % 360;
  const relYaw = wrapAngle(bearingRad - flight.yaw);
  const altDeltaFt = Math.round(dy * 3.28084);
  const altTag =
    Math.abs(altDeltaFt) <= 15
      ? 'ALT LEVEL'
      : altDeltaFt > 0
        ? `▲ +${altDeltaFt}FT`
        : `▼ ${altDeltaFt}FT`;
  const altColor = Math.abs(altDeltaFt) <= 15 ? '#6ee7b7' : altDeltaFt > 0 ? '#7dd3fc' : '#fdba74';

  // Always show crisp thumbnail-readable next-ring guidance pill at top-center
  const pillW = 356;
  const pillH = 30;
  const px = cam.halfW - pillW * 0.5;
  const py = topSafeY;

  ctx.save();
  ctx.fillStyle = 'rgba(8, 16, 30, 0.84)';
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 8);
  ctx.fill();
  ctx.strokeStyle = wp.kind === 'landing' ? 'rgba(52, 211, 153, 0.82)' : 'rgba(251, 191, 36, 0.82)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Rotating directional bearing arrow on left side of guidance bar
  ctx.save();
  ctx.translate(px + 20, py + pillH * 0.5);
  ctx.rotate(clamp(relYaw, -Math.PI, Math.PI));
  ctx.fillStyle = wp.kind === 'landing' ? '#34d399' : '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(7.5, 6.5);
  ctx.lineTo(0, 2.5);
  ctx.lineTo(-7.5, 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const brgStr = String(bearingDeg).padStart(3, '0') + '°';
  ctx.font = '800 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = wp.kind === 'landing' ? '#a7f3d0' : '#fef08a';
  ctx.fillText(`${wp.label} · ${dist}m · BRG ${brgStr}`, px + 38, py + pillH * 0.5 + 0.5);

  ctx.textAlign = 'right';
  ctx.fillStyle = altColor;
  ctx.fillText(altTag, px + pillW - 12, py + pillH * 0.5 + 0.5);

  // If waypoint is off-screen, also project a subtle screen-edge pointer cue
  const c = worldToCamera(wp.x, wp.y, wp.z, cam);
  if (c.z <= 20) {
    ctx.restore();
    return;
  }
  const sp = projectCamPoint(c, cam);
  if (sp.x < cam.width * 0.12 || sp.x > cam.width * 0.88) {
    const edgeX = sp.x < cam.halfW ? 44 : cam.width - 44;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(edgeX, cam.halfH, 7, 0, Math.PI * 2);
    ctx.fill();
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
