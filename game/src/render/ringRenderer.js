import { clamp, projectCamPoint, worldToCamera } from '../engine/math3d.js';

/**
 * Renders glowing 3D checkpoint hoops in world space and landing approach beacons.
 * Supports split depth rendering (far rings behind aircraft, near rings in front)
 * so the aircraft cleanly flies THROUGH each 3D ring.
 */
export function renderRings(ctx, cam, missionRunner, time, minDepth = 0, maxDepth = 99999) {
  const rings = missionRunner.rings;
  const activeIdx = missionRunner.activeRingIndex;

  const visible = [];
  for (let i = activeIdx; i < rings.length; i++) {
    const r = rings[i];
    if (r.cleared) continue;
    const c = worldToCamera(r.x, r.y, r.z, cam);
    if (c.z < Math.max(10, minDepth) || c.z > maxDepth || c.z > 4200) continue;
    visible.push({ ring: r, isActive: i === activeIdx, depth: c.z });
  }

  visible.sort((a, b) => b.depth - a.depth);

  for (const item of visible) {
    drawSingleRing(ctx, cam, item.ring, item.isActive, item.depth, time);
  }

  // Draw glowing green landing glide-slope frame when all rings are cleared on landing missions
  if (activeIdx >= rings.length && missionRunner.mission.requireLanding) {
    const goal = missionRunner.getLandingGoal();
    if (goal) {
      const c = worldToCamera(goal.x, goal.y + 18, goal.z, cam);
      if (c.z >= Math.max(14, minDepth) && c.z <= maxDepth && c.z < 3600) {
        drawLandingBeacon(ctx, cam, goal, c, time);
      }
    }
  }
}

function drawSingleRing(ctx, cam, ring, isActive, depth, time) {
  const segments = 28;
  const cosH = Math.cos(ring.heading || 0);
  const sinH = Math.sin(ring.heading || 0);
  // Ring plane horizontal tangent perpendicular to course heading
  const rx = cosH;
  const rz = -sinH;

  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const ca = Math.cos(a) * ring.radius;
    const sa = Math.sin(a) * ring.radius;
    const wx = ring.x + rx * ca;
    const wy = ring.y + sa;
    const wz = ring.z + rz * ca;
    const cp = worldToCamera(wx, wy, wz, cam);
    if (cp.z < 8) return;
    pts.push(projectCamPoint(cp, cam));
  }

  const centerCam = worldToCamera(ring.x, ring.y, ring.z, cam);
  const centerScreen = projectCamPoint(centerCam, cam);
  const screenRadius = ring.radius * centerScreen.scale;
  if (screenRadius < 3) return;

  const pulse = 0.84 + 0.16 * Math.sin(time * 4.5 + ring.index);
  const outerLine = clamp(screenRadius * 0.16, 4, 22);
  const coreLine = clamp(screenRadius * 0.085, 2, 11);

  ctx.save();

  // Translucent luminous inner portal sheen for active next ring
  if (isActive) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    const grad = ctx.createRadialGradient(
      centerScreen.x,
      centerScreen.y,
      screenRadius * 0.55,
      centerScreen.x,
      centerScreen.y,
      screenRadius * 1.1
    );
    grad.addColorStop(0, 'rgba(255, 214, 72, 0.02)');
    grad.addColorStop(0.75, 'rgba(255, 196, 46, 0.13)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.28)');
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Outer atmospheric neon glow stroke
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.strokeStyle = isActive
    ? `rgba(251, 191, 36, ${(0.42 * pulse).toFixed(2)})`
    : 'rgba(56, 189, 248, 0.28)';
  ctx.lineWidth = outerLine * 1.65;
  ctx.stroke();

  // Main metallic hoop rim
  ctx.strokeStyle = isActive ? '#fbbf24' : '#38bdf8';
  ctx.lineWidth = outerLine * 0.72;
  ctx.stroke();

  // Bright hot specular core highlight
  ctx.strokeStyle = isActive ? '#fef9c3' : '#e0f2fe';
  ctx.lineWidth = coreLine * 0.6;
  ctx.stroke();

  // Animated target ticks + distance tag on the active next ring
  if (isActive) {
    const tickLen = clamp(screenRadius * 0.22, 6, 18);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = clamp(coreLine * 0.45, 2, 4);
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2 + time * 0.65;
      const x1 = centerScreen.x + Math.cos(ang) * (screenRadius + tickLen * 0.35);
      const y1 = centerScreen.y + Math.sin(ang) * (screenRadius + tickLen * 0.35);
      const x2 = centerScreen.x + Math.cos(ang) * (screenRadius + tickLen * 1.15);
      const y2 = centerScreen.y + Math.sin(ang) * (screenRadius + tickLen * 1.15);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Floating distance pill above ring
    const distMeters = Math.round(depth);
    const labelY = centerScreen.y - screenRadius - 18;
    if (labelY > 54 && labelY < cam.height - 170) {
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      const txt = `GATE ${ring.index + 1} · ${distMeters}m`;
      const tw = ctx.measureText(txt).width + 14;
      ctx.fillStyle = 'rgba(12, 20, 36, 0.78)';
      ctx.beginPath();
      ctx.roundRect(centerScreen.x - tw * 0.5, labelY - 12, tw, 20, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, centerScreen.x, labelY - 2);
    }
  }

  ctx.restore();
}

function drawLandingBeacon(ctx, cam, goal, centerCam, time) {
  const sp = projectCamPoint(centerCam, cam);
  const pulse = 0.7 + 0.3 * Math.sin(time * 5);
  const boxR = clamp(55 * sp.scale, 16, 72);

  ctx.save();
  ctx.strokeStyle = `rgba(52, 211, 153, ${pulse.toFixed(2)})`;
  ctx.lineWidth = 3.5;
  ctx.strokeRect(sp.x - boxR, sp.y - boxR * 0.65, boxR * 2, boxR * 1.3);

  ctx.fillStyle = 'rgba(6, 24, 20, 0.82)';
  ctx.beginPath();
  ctx.roundRect(sp.x - 74, sp.y - boxR * 0.65 - 28, 148, 22, 6);
  ctx.fill();
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = '#a7f3d0';
  ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`LAND ${goal.label}`, sp.x, sp.y - boxR * 0.65 - 17);
  ctx.restore();
}
