import { clamp, headingDegrees } from '../engine/math3d.js';

/**
 * Renders the bottom illuminated avionics cockpit dashboard:
 * 5 backlit round gauges (Airspeed, Artificial Horizon, Altimeter, Heading Compass, Engine/VSI),
 * crisp digital telemetry strip, and glowing warning annunciator lamps.
 * Also draws optional windshield pillars when in cockpit camera mode.
 */
export function renderCockpitDashboard(ctx, width, height, flight, aircraft, missionRunner, camMode) {
  ctx.save();

  // Optional cockpit canopy struts in first-person cockpit camera
  if (camMode === 'cockpit') {
    ctx.strokeStyle = 'rgba(15, 23, 38, 0.92)';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.72);
    ctx.lineTo(width * 0.14, 0);
    ctx.moveTo(width, height * 0.72);
    ctx.lineTo(width * 0.86, 0);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, height * 0.72);
    ctx.lineTo(width * 0.14 + 10, 0);
    ctx.moveTo(width - 10, height * 0.72);
    ctx.lineTo(width * 0.86 - 10, 0);
    ctx.stroke();
  }

  // Dashboard dimensions with safe bottom/side margins
  const panelH = clamp(Math.round(height * 0.195), 132, 168);
  const panelW = Math.min(width - 32, 1080);
  const panelX = (width - panelW) * 0.5;
  const panelY = height - panelH - 12;

  // Brushed dark metal cockpit console with curved glare shield
  const panelGrad = ctx.createLinearGradient(0, panelY, 0, panelY + panelH);
  panelGrad.addColorStop(0, 'rgba(18, 28, 44, 0.94)');
  panelGrad.addColorStop(0.14, 'rgba(12, 20, 34, 0.96)');
  panelGrad.addColorStop(1, 'rgba(7, 12, 22, 0.98)');

  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.roundRect(panelX, panelY, panelW, panelH, [24, 24, 14, 14]);
  ctx.fill();

  // Illuminated cyan/gold top bezel rim
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle instrument panel glow line
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(panelX + 26, panelY + 8);
  ctx.lineTo(panelX + panelW - 26, panelY + 8);
  ctx.stroke();

  // Compute bearing to active waypoint for the heading bug
  const wp = missionRunner?.getWaypoint();
  let targetBearingDeg = null;
  if (wp) {
    targetBearingDeg = headingDegrees(Math.atan2(wp.x - flight.x, wp.z - flight.z));
  }

  // 5 lit round gauges evenly spaced across the center console
  const gaugeR = clamp(Math.round(panelH * 0.35), 42, 56);
  const gaugeY = panelY + panelH * 0.52;
  const gaugeAreaW = panelW * 0.72;
  const gaugeStartX = panelX + panelW * 0.14;
  const stepX = gaugeAreaW / 4;

  // 1. Airspeed Indicator
  drawAirspeedGauge(ctx, gaugeStartX, gaugeY, gaugeR, flight, aircraft);
  // 2. Attitude / Artificial Horizon
  drawAttitudeGauge(ctx, gaugeStartX + stepX, gaugeY, gaugeR + 4, flight);
  // 3. Altimeter
  drawAltimeterGauge(ctx, gaugeStartX + stepX * 2, gaugeY, gaugeR, flight);
  // 4. Heading Compass + Next-Ring Bug
  drawHeadingGauge(ctx, gaugeStartX + stepX * 3, gaugeY, gaugeR, flight, targetBearingDeg);
  // 5. Engine Throttle / Vertical Speed Gauge
  drawEngineVsiGauge(ctx, gaugeStartX + stepX * 4, gaugeY, gaugeR, flight, aircraft);

  // Left Wing Side-Strip: Aircraft badge + Throttle Vertical Bar
  drawThrottleColumn(ctx, panelX + 18, panelY + 22, panelW * 0.085, panelH - 36, flight, aircraft);

  // Right Wing Side-Strip: Lit Annunciator Warning Lamps
  drawAnnunciatorPanel(
    ctx,
    panelX + panelW - Math.max(98, panelW * 0.105) - 14,
    panelY + 20,
    Math.max(98, panelW * 0.105),
    panelH - 32,
    flight
  );

  ctx.restore();
}

function drawGaugeShell(ctx, cx, cy, r, label) {
  // Outer recessed metallic bezel
  const bezel = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.2, cx, cy, r + 5);
  bezel.addColorStop(0, '#334155');
  bezel.addColorStop(0.75, '#0f172a');
  bezel.addColorStop(1, '#020617');
  ctx.fillStyle = bezel;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.fill();

  // Inner backlit glass dial face
  const face = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
  face.addColorStop(0, '#132238');
  face.addColorStop(1, '#07101f');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Top bezel label
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy - r * 0.52);
}

function drawAirspeedGauge(ctx, cx, cy, r, flight, aircraft) {
  drawGaugeShell(ctx, cx, cy, r, 'AIRSPEED');
  const maxSpd = Math.max(240, Math.ceil(aircraft.flight.maxSpeed / 20) * 20 + 20);
  const startA = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;

  // Colored aviation speed arcs (red stall, green normal, amber caution)
  const stallFrac = clamp(aircraft.flight.stallSpeed / maxSpd, 0.08, 0.5);
  const maxFrac = clamp(aircraft.flight.maxSpeed / maxSpd, 0.65, 0.95);
  drawArc(ctx, cx, cy, r - 6, startA, startA + sweep * stallFrac, '#ef4444', 4);
  drawArc(ctx, cx, cy, r - 6, startA + sweep * stallFrac, startA + sweep * (maxFrac - 0.12), '#22c55e', 4);
  drawArc(ctx, cx, cy, r - 6, startA + sweep * (maxFrac - 0.12), startA + sweep * maxFrac, '#f59e0b', 4);

  // Tick marks
  for (let i = 0; i <= 10; i++) {
    const a = startA + (i / 10) * sweep;
    const inner = i % 2 === 0 ? r - 14 : r - 10;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = i % 2 === 0 ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }

  // Glowing needle
  const frac = clamp(flight.speed / maxSpd, 0, 1);
  const ang = startA + frac * sweep;
  drawNeedle(ctx, cx, cy, ang, r - 11, '#fbbf24');

  // Digital readout inset
  drawDigitalInset(ctx, cx, cy + r * 0.44, `${flight.speedKts}`, 'KTS', '#fef08a');
}

function drawAttitudeGauge(ctx, cx, cy, r, flight) {
  drawGaugeShell(ctx, cx, cy, r, '');

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  ctx.clip();

  ctx.translate(cx, cy);
  ctx.rotate(flight.roll);
  const pitchPx = clamp(flight.pitch * r * 1.35, -r * 0.85, r * 0.85);

  // Sky half (illuminated aviation blue)
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(-r * 1.6, -r * 1.8 + pitchPx, r * 3.2, r * 1.8);

  // Ground half (warm terracotta brown)
  ctx.fillStyle = '#7c3f1d';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.8);

  // Crisp white artificial horizon line & pitch ladder ticks
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();

  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)';
  for (const offset of [-18, -9, 9, 18]) {
    const w = Math.abs(offset) === 18 ? 16 : 9;
    ctx.beginPath();
    ctx.moveTo(-w, pitchPx + offset);
    ctx.lineTo(w, pitchPx + offset);
    ctx.stroke();
  }
  ctx.restore();

  // Fixed yellow aircraft reference bars in center
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.46, cy);
  ctx.lineTo(cx - r * 0.14, cy);
  ctx.lineTo(cx - r * 0.14, cy + 5);
  ctx.moveTo(cx + r * 0.46, cy);
  ctx.lineTo(cx + r * 0.14, cy);
  ctx.lineTo(cx + r * 0.14, cy + 5);
  ctx.stroke();

  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Rim ring
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.stroke();
}

function drawAltimeterGauge(ctx, cx, cy, r, flight) {
  drawGaugeShell(ctx, cx, cy, r, 'ALTITUDE');
  const alt = flight.altitudeFt;

  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * 0.5 + (i / 10) * Math.PI * 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 11), cy + Math.sin(a) * (r - 11));
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }

  // 1000-ft short hand + 100-ft long hand
  const a1000 = -Math.PI * 0.5 + ((alt % 10000) / 10000) * Math.PI * 2;
  const a100 = -Math.PI * 0.5 + ((alt % 1000) / 1000) * Math.PI * 2;
  drawNeedle(ctx, cx, cy, a1000, r * 0.52, '#38bdf8', 3.4);
  drawNeedle(ctx, cx, cy, a100, r - 10, '#f8fafc', 2.2);

  drawDigitalInset(ctx, cx, cy + r * 0.44, `${alt}`, 'FT', '#7dd3fc');
}

function drawHeadingGauge(ctx, cx, cy, r, flight, targetBearingDeg) {
  drawGaugeShell(ctx, cx, cy, r, '');

  ctx.save();
  ctx.translate(cx, cy);
  const hdgRad = (flight.headingDeg * Math.PI) / 180;
  ctx.rotate(-hdgRad);

  // Rotating compass ticks
  for (let deg = 0; deg < 360; deg += 30) {
    const a = ((deg - 90) * Math.PI) / 180;
    const major = deg % 90 === 0;
    ctx.strokeStyle = major ? '#38bdf8' : '#64748b';
    ctx.lineWidth = major ? 2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (r - (major ? 12 : 8)), Math.sin(a) * (r - (major ? 12 : 8)));
    ctx.lineTo(Math.cos(a) * (r - 3), Math.sin(a) * (r - 3));
    ctx.stroke();
  }

  // Cardinal letters
  const cardinals = [
    ['N', 0, '#f87171'],
    ['E', 90, '#e2e8f0'],
    ['S', 180, '#e2e8f0'],
    ['W', 270, '#e2e8f0'],
  ];
  ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [ch, deg, col] of cardinals) {
    const a = ((deg - 90) * Math.PI) / 180;
    ctx.fillStyle = col;
    ctx.fillText(ch, Math.cos(a) * (r - 19), Math.sin(a) * (r - 19));
  }

  // Orange next-ring bearing bug on compass rim
  if (targetBearingDeg !== null) {
    const ba = ((targetBearingDeg - 90) * Math.PI) / 180;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(Math.cos(ba) * (r - 6), Math.sin(ba) * (r - 6), 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Fixed lubber triangle at top & mini airplane icon
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r + 2);
  ctx.lineTo(cx - 5, cy - r + 10);
  ctx.lineTo(cx + 5, cy - r + 10);
  ctx.closePath();
  ctx.fill();

  const hdgStr = String(flight.headingDeg).padStart(3, '0') + '°';
  drawDigitalInset(ctx, cx, cy + r * 0.42, hdgStr, 'HDG', '#a7f3d0');
}

function drawEngineVsiGauge(ctx, cx, cy, r, flight, aircraft) {
  drawGaugeShell(ctx, cx, cy, r, aircraft.engineType === 'glider' ? 'VARIO' : 'RPM / VSI');
  const startA = Math.PI * 0.78;
  const sweep = Math.PI * 1.44;
  drawArc(ctx, cx, cy, r - 6, startA, startA + sweep, '#1e293b', 5);
  drawArc(
    ctx,
    cx,
    cy,
    r - 6,
    startA,
    startA + sweep * clamp(flight.throttle, 0.04, 1),
    flight.throttle > 0.85 ? '#f97316' : '#34d399',
    5
  );

  // VSI needle centered on left
  const vsiNorm = clamp(flight.vsi / 2500, -1, 1);
  const vsiAngle = Math.PI + vsiNorm * (Math.PI * 0.42);
  drawNeedle(ctx, cx, cy, vsiAngle, r - 12, '#38bdf8');

  const thrPct = Math.round(flight.throttle * 100);
  drawDigitalInset(ctx, cx, cy + r * 0.44, `${thrPct}%`, 'THR', '#6ee7b7');
}

function drawThrottleColumn(ctx, x, y, w, h, flight, aircraft) {
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('THROTTLE', x + w * 0.5, y + 14);

  // Illuminated throttle slider track
  const trackX = x + w * 0.5 - 7;
  const trackY = y + 24;
  const trackH = h - 48;
  ctx.fillStyle = '#090f1c';
  ctx.beginPath();
  ctx.roundRect(trackX, trackY, 14, trackH, 6);
  ctx.fill();

  const fillH = Math.max(4, trackH * clamp(flight.throttle, 0, 1));
  const thrGrad = ctx.createLinearGradient(0, trackY + trackH, 0, trackY);
  thrGrad.addColorStop(0, '#0ea5e9');
  thrGrad.addColorStop(0.7, '#22c55e');
  thrGrad.addColorStop(1, '#f97316');
  ctx.fillStyle = thrGrad;
  ctx.beginPath();
  ctx.roundRect(trackX + 2, trackY + trackH - fillH, 10, fillH, 4);
  ctx.fill();

  // Bottom aircraft tag
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(aircraft.classLabel.toUpperCase().slice(0, 10), x + w * 0.5, y + h - 9);
}

function drawAnnunciatorPanel(ctx, x, y, w, h, flight) {
  const lamps = [
    { label: 'STALL', active: flight.stallWarning, onBg: '#dc2626', onText: '#ffffff' },
    { label: 'TERRAIN', active: flight.terrainWarning, onBg: '#ea580c', onText: '#ffffff' },
    { label: flight.shearWarning ? 'SHEAR' : 'X-WIND', active: flight.windWarning || flight.shearWarning, onBg: flight.shearWarning ? '#ea580c' : '#d97706', onText: '#fef9c3' },
    { label: 'OVER-G', active: flight.overGWarning, onBg: '#e11d48', onText: '#ffffff' },
    { label: 'ENG OK', active: !flight.crashed, onBg: '#059669', onText: '#ecfdf5' },
  ];

  const gap = 5;
  const lampH = Math.floor((h - gap * (lamps.length - 1)) / lamps.length);

  ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  lamps.forEach((lamp, idx) => {
    const ly = y + idx * (lampH + gap);
    ctx.fillStyle = lamp.active ? lamp.onBg : 'rgba(15, 23, 42, 0.9)';
    ctx.beginPath();
    ctx.roundRect(x, ly, w, lampH, 5);
    ctx.fill();

    ctx.strokeStyle = lamp.active ? 'rgba(255,255,255,0.6)' : 'rgba(51, 65, 85, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = lamp.active ? lamp.onText : '#475569';
    ctx.fillText(lamp.label, x + w * 0.5, ly + lampH * 0.5 + 0.5);
  });
}

function drawArc(ctx, cx, cy, r, a0, a1, color, lw) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.arc(cx, cy, r, a0, a1);
  ctx.stroke();
}

function drawNeedle(ctx, cx, cy, angle, len, color, width = 2.4) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * 7, cy - Math.sin(angle) * 7);
  ctx.lineTo(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawDigitalInset(ctx, cx, cy, value, unit, color) {
  ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
  ctx.beginPath();
  ctx.roundRect(cx - 26, cy - 10, 52, 20, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = '800 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, cx, cy - 1);

  ctx.fillStyle = '#64748b';
  ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(unit, cx, cy + 16);
}
