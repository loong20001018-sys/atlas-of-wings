import { buildBasis, clamp, projectCamPoint, worldToCamera } from '../engine/math3d.js';

/**
 * Detailed 3D-Projected Multi-Part Aircraft Renderer.
 * Renders all 8 distinct aircraft silhouettes (trainer, bush plane, seaplane,
 * glider, stunt biplane, jet, cargo hauler, racer) with shaded fuselage, wings,
 * tailplane, canopy glass reflection, special gear/floats/struts/twin-props,
 * spinning propeller blur or glowing jet afterburner plumes, and nav lights.
 */
export function renderAircraft(ctx, cam, flight, aircraft, time) {
  if (cam.mode === 'cockpit') return;

  const basis = buildBasis(flight.yaw, flight.pitch, flight.roll);
  const scale = 1.42; // generous scale so aircraft silhouette reads boldly at thumbnail size

  const toWorld = (lx, ly, lz) => ({
    x: flight.x + (basis.right.x * lx + basis.up.x * ly + basis.forward.x * lz) * scale,
    y: flight.y + (basis.right.y * lx + basis.up.y * ly + basis.forward.y * lz) * scale,
    z: flight.z + (basis.right.z * lx + basis.up.z * ly + basis.forward.z * lz) * scale,
  });

  const proj = (lx, ly, lz) => {
    const w = toWorld(lx, ly, lz);
    const c = worldToCamera(w.x, w.y, w.z, cam);
    if (c.z < 1.5) return null;
    return projectCamPoint(c, cam);
  };

  renderAircraftGeometry(ctx, proj, aircraft, flight, time);
}

/**
 * Renders a crisp interactive 3D preview of any aircraft inside the Hangar UI canvas.
 */
export function renderAircraftPreview(ctx, width, height, aircraft, time) {
  ctx.clearRect(0, 0, width, height);

  // Subtle hangar blueprint grid backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#0d1b32');
  bg.addColorStop(1, '#162c4d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 1;
  for (let x = 20; x < width; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 20; y < height; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Orbiting 3/4 isometric-perspective camera for hangar showcase
  const yaw = 0.56 + Math.sin(time * 0.65) * 0.22;
  const pitch = 0.16;
  const roll = -0.18 + Math.cos(time * 0.65) * 0.08;
  const basis = buildBasis(yaw, pitch, roll);
  const focal = Math.min(width, height) * 2.15;
  const camDist = 20;

  const proj = (lx, ly, lz) => {
    const wx = basis.right.x * lx + basis.up.x * ly + basis.forward.x * lz;
    const wy = basis.right.y * lx + basis.up.y * ly + basis.forward.y * lz;
    const wz = basis.right.z * lx + basis.up.z * ly + basis.forward.z * lz;
    const cz = camDist - wz;
    const inv = focal / cz;
    return {
      x: width * 0.5 + wx * inv,
      y: height * 0.53 - wy * inv,
      z: cz,
      scale: inv,
    };
  };

  const mockFlight = {
    throttle: 0.72,
    propPhase: time * 35,
    aileronInput: 0,
    speed: aircraft.flight.cruiseSpeed,
  };

  renderAircraftGeometry(ctx, proj, aircraft, mockFlight, time);
}

function renderAircraftGeometry(ctx, proj, aircraft, flight, time) {
  const shape = aircraft.shape;
  const liv = aircraft.livery;
  const polys = [];

  const addPoly = (localPts, fill, stroke = 'rgba(15, 23, 42, 0.52)', lineWidth = 1.15) => {
    const screen = [];
    let zSum = 0;
    for (let i = 0; i < localPts.length; i++) {
      const p = proj(localPts[i][0], localPts[i][1], localPts[i][2]);
      if (!p) return;
      screen.push(p);
      zSum += p.z;
    }
    polys.push({
      pts: screen,
      depth: zSum / screen.length,
      fill,
      stroke,
      lineWidth,
    });
  };

  // Wing span & chord dimensions tailored per airframe
  const wingSpec = {
    trainer: { span: 5.5, rootZ: 0.9, tipZ: 0.45, chord: 1.5, y: -0.05, dihedral: 0.25 },
    bush: { span: 6.0, rootZ: 1.0, tipZ: 0.7, chord: 1.65, y: 0.68, dihedral: 0.12 },
    seaplane: { span: 6.2, rootZ: 1.0, tipZ: 0.55, chord: 1.6, y: 0.66, dihedral: 0.14 },
    glider: { span: 8.6, rootZ: 0.7, tipZ: 0.15, chord: 0.92, y: 0.12, dihedral: 0.55 },
    biplane: { span: 4.9, rootZ: 1.05, tipZ: 0.8, chord: 1.25, y: -0.22, dihedral: 0.15 },
    jet: { span: 4.7, rootZ: 1.35, tipZ: -1.75, chord: 2.9, y: -0.05, dihedral: -0.1 },
    cargo: { span: 7.4, rootZ: 1.25, tipZ: 0.65, chord: 1.95, y: 0.72, dihedral: 0.08 },
    racer: { span: 4.6, rootZ: 1.1, tipZ: 0.55, chord: 1.4, y: -0.16, dihedral: 0.24 },
  }[shape] || { span: 5.5, rootZ: 0.9, tipZ: 0.45, chord: 1.5, y: 0, dihedral: 0.2 };

  const fuseLen = shape === 'cargo' ? 4.8 : shape === 'jet' ? 5.1 : 4.2;
  const fuseW = shape === 'cargo' ? 0.72 : shape === 'glider' ? 0.34 : 0.48;
  const fuseH = shape === 'cargo' ? 0.76 : shape === 'glider' ? 0.36 : 0.52;

  // --- Fuselage shaded facets (top, left, right, bottom, nose cone, tail taper) ---
  // Top deck
  addPoly(
    [
      [-fuseW * 0.75, fuseH, 1.55],
      [fuseW * 0.75, fuseH, 1.55],
      [fuseW * 0.24, fuseH * 0.58, -fuseLen],
      [-fuseW * 0.24, fuseH * 0.58, -fuseLen],
    ],
    liv.fuselage
  );
  // Left & right fuselage sides with livery stripe
  for (const s of [-1, 1]) {
    addPoly(
      [
        [s * fuseW * 0.75, fuseH, 1.55],
        [s * fuseW, 0, 1.85],
        [s * fuseW * 0.28, -fuseH * 0.35, -fuseLen],
        [s * fuseW * 0.24, fuseH * 0.58, -fuseLen],
      ],
      s > 0 ? shadeHex(liv.fuselage, -10) : shadeHex(liv.fuselage, -22)
    );
    // Racing / accent fuselage stripe
    addPoly(
      [
        [s * (fuseW + 0.02), 0.16, 1.65],
        [s * (fuseW + 0.02), -0.06, 1.65],
        [s * (fuseW * 0.3), -0.08, -fuseLen + 0.4],
        [s * (fuseW * 0.3), 0.12, -fuseLen + 0.4],
      ],
      liv.accent,
      null
    );
  }
  // Underside belly
  addPoly(
    [
      [-fuseW, 0, 1.85],
      [fuseW, 0, 1.85],
      [fuseW * 0.28, -fuseH * 0.35, -fuseLen],
      [-fuseW * 0.28, -fuseH * 0.35, -fuseLen],
    ],
    shadeHex(liv.fuselage, -36)
  );
  // Sculpted nose cowling
  const noseTipZ = shape === 'jet' ? 3.5 : 2.65;
  addPoly(
    [
      [-fuseW * 0.75, fuseH, 1.55],
      [fuseW * 0.75, fuseH, 1.55],
      [0, 0.08, noseTipZ],
    ],
    liv.accent
  );
  addPoly(
    [
      [-fuseW, 0, 1.85],
      [fuseW, 0, 1.85],
      [0, 0.08, noseTipZ],
    ],
    liv.trim
  );

  // --- Cockpit Canopy Glass ---
  addPoly(
    [
      [-fuseW * 0.56, fuseH * 0.92, 1.25],
      [fuseW * 0.56, fuseH * 0.92, 1.25],
      [fuseW * 0.42, fuseH * 1.62, 0.25],
      [-fuseW * 0.42, fuseH * 1.62, 0.25],
    ],
    liv.canopy,
    'rgba(255,255,255,0.65)',
    1.1
  );
  addPoly(
    [
      [-fuseW * 0.42, fuseH * 1.62, 0.25],
      [fuseW * 0.42, fuseH * 1.62, 0.25],
      [fuseW * 0.28, fuseH * 0.85, -1.05],
      [-fuseW * 0.28, fuseH * 0.85, -1.05],
    ],
    shadeHex(liv.canopy, -28),
    'rgba(15,23,42,0.55)',
    1
  );

  // --- Main Wings (Left & Right) + Livery Wingtips ---
  for (const s of [-1, 1]) {
    const aileronDeflect = s * (flight.aileronInput || 0) * 0.16;
    const tipY = wingSpec.y + wingSpec.dihedral;
    const rootBack = wingSpec.rootZ - wingSpec.chord;
    const tipBack = wingSpec.tipZ - wingSpec.chord * (shape === 'jet' ? 0.42 : 0.68);

    addPoly(
      [
        [s * fuseW * 0.65, wingSpec.y, wingSpec.rootZ],
        [s * wingSpec.span, tipY, wingSpec.tipZ],
        [s * wingSpec.span, tipY + aileronDeflect, tipBack],
        [s * fuseW * 0.65, wingSpec.y, rootBack],
      ],
      s > 0 ? liv.wing : shadeHex(liv.wing, -10)
    );

    // High-contrast wingtip accent stripe
    const tipStart = wingSpec.span * 0.78;
    const midY = wingSpec.y + wingSpec.dihedral * 0.78;
    const midLead = wingSpec.rootZ + (wingSpec.tipZ - wingSpec.rootZ) * 0.78;
    const midTrail = rootBack + (tipBack - rootBack) * 0.78;
    addPoly(
      [
        [s * tipStart, midY + 0.03, midLead],
        [s * wingSpec.span, tipY + 0.03, wingSpec.tipZ],
        [s * wingSpec.span, tipY + 0.03 + aileronDeflect, tipBack],
        [s * tipStart, midY + 0.03, midTrail],
      ],
      liv.accent,
      null
    );

    // Biplane Upper Wing + Struts
    if (shape === 'biplane') {
      const upY = 0.96;
      addPoly(
        [
          [s * 0.15, upY, wingSpec.rootZ + 0.2],
          [s * (wingSpec.span * 1.04), upY + 0.12, wingSpec.tipZ + 0.12],
          [s * (wingSpec.span * 1.04), upY + 0.12, tipBack + 0.12],
          [s * 0.15, upY, rootBack + 0.2],
        ],
        liv.wing
      );
      addPoly(
        [
          [s * 3.1, wingSpec.y, 0.6],
          [s * 3.22, wingSpec.y, 0.6],
          [s * 3.22, upY + 0.05, 0.7],
          [s * 3.1, upY + 0.05, 0.7],
        ],
        liv.trim,
        null
      );
    }

    // Seaplane Twin Pontoons
    if (shape === 'seaplane') {
      addPoly(
        [
          [s * 1.55, -1.15, 2.2],
          [s * 1.98, -1.15, 2.2],
          [s * 1.92, -1.25, -1.55],
          [s * 1.55, -1.25, -1.55],
        ],
        '#f8fafc',
        '#0369a1',
        1.2
      );
      addPoly(
        [
          [s * 1.72, -1.15, 0.65],
          [s * 1.84, -1.15, 0.65],
          [s * 0.72, -0.1, 0.65],
          [s * 0.6, -0.1, 0.65],
        ],
        '#334155',
        null
      );
    }

    // Bush Plane Oversized Tundra Tires & High-Wing Struts
    if (shape === 'bush') {
      addPoly(
        [
          [s * 0.45, -0.1, 0.55],
          [s * 2.55, wingSpec.y, 0.55],
          [s * 2.55, wingSpec.y, 0.4],
          [s * 0.45, -0.1, 0.4],
        ],
        '#1f2937',
        null
      );
      addPoly(
        [
          [s * 0.85, -1.15, 1.05],
          [s * 1.25, -1.15, 1.05],
          [s * 1.25, -0.65, 0.65],
          [s * 0.85, -0.65, 0.65],
        ],
        '#111827'
      );
    }

    // Cargo Hauler Wing-Mounted Twin Nacelles
    if (shape === 'cargo') {
      addPoly(
        [
          [s * 2.25, wingSpec.y + 0.15, 1.85],
          [s * 2.75, wingSpec.y + 0.15, 1.85],
          [s * 2.75, wingSpec.y - 0.35, 0.2],
          [s * 2.25, wingSpec.y - 0.35, 0.2],
        ],
        liv.trim
      );
    }
  }

  // --- Horizontal & Vertical Tailplane ---
  const tailSpan = shape === 'cargo' ? 2.5 : shape === 'jet' ? 2.1 : 1.95;
  const tailY = shape === 'glider' ? 1.55 : 0.28;
  for (const s of [-1, 1]) {
    addPoly(
      [
        [s * 0.18, tailY, -fuseLen + 1.0],
        [s * tailSpan, tailY + 0.08, -fuseLen + 0.35],
        [s * tailSpan, tailY + 0.08, -fuseLen - 0.32],
        [s * 0.18, tailY, -fuseLen - 0.25],
      ],
      liv.wing
    );
  }

  // Vertical Stabilizer(s)
  if (shape === 'jet') {
    for (const s of [-1, 1]) {
      addPoly(
        [
          [s * 0.42, 0.28, -fuseLen + 1.45],
          [s * 0.82, 1.72, -fuseLen + 0.05],
          [s * 0.82, 1.72, -fuseLen - 0.55],
          [s * 0.42, 0.22, -fuseLen - 0.35],
        ],
        liv.accent
      );
    }
  } else {
    addPoly(
      [
        [0, 0.25, -fuseLen + 1.35],
        [0, shape === 'cargo' ? 2.15 : 1.75, -fuseLen + 0.12],
        [0, shape === 'cargo' ? 2.15 : 1.75, -fuseLen - 0.45],
        [0, 0.2, -fuseLen - 0.32],
      ],
      liv.accent
    );
  }

  // Sort all airframe polygons back-to-front
  polys.sort((a, b) => b.depth - a.depth);
  for (let i = 0; i < polys.length; i++) {
    const p = polys[i];
    ctx.beginPath();
    ctx.moveTo(p.pts[0].x, p.pts[0].y);
    for (let j = 1; j < p.pts.length; j++) {
      ctx.lineTo(p.pts[j].x, p.pts[j].y);
    }
    ctx.closePath();
    ctx.fillStyle = p.fill;
    ctx.fill();
    if (p.stroke) {
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = p.lineWidth;
      ctx.stroke();
    }
  }

  // --- Engine Visual Effects: Propeller Blur / Twin Props / Jet Afterburner ---
  if (aircraft.engineType === 'jet') {
    drawJetAfterburner(ctx, proj, -0.34, 0.05, -fuseLen - 0.3, flight.throttle, time);
    drawJetAfterburner(ctx, proj, 0.34, 0.05, -fuseLen - 0.3, flight.throttle, time + 0.4);
  } else if (aircraft.engineType === 'twinprop') {
    drawPropBlur(ctx, proj, -2.5, wingSpec.y - 0.05, 1.95, 0.92, flight.propPhase, liv.propTint);
    drawPropBlur(ctx, proj, 2.5, wingSpec.y - 0.05, 1.95, 0.92, flight.propPhase + 1.1, liv.propTint);
  } else if (aircraft.engineType === 'prop') {
    drawPropBlur(ctx, proj, 0, 0.08, noseTipZ + 0.14, 1.12, flight.propPhase, liv.propTint);
  }

  // Wingtip Navigation Lights (Port = Red, Starboard = Green)
  const leftTip = proj(-wingSpec.span, wingSpec.y + wingSpec.dihedral, wingSpec.tipZ);
  const rightTip = proj(wingSpec.span, wingSpec.y + wingSpec.dihedral, wingSpec.tipZ);
  const navPulse = 0.75 + 0.25 * Math.sin(time * 7);
  if (leftTip) drawNavLight(ctx, leftTip.x, leftTip.y, '#ef4444', navPulse);
  if (rightTip) drawNavLight(ctx, rightTip.x, rightTip.y, '#22c55e', navPulse);
}

function drawPropBlur(ctx, proj, lx, ly, lz, radius, phase, tint) {
  const c = proj(lx, ly, lz);
  const edge = proj(lx + radius, ly, lz);
  if (!c || !edge) return;
  const r = clamp(Math.hypot(edge.x - c.x, edge.y - c.y), 6, 48);

  ctx.save();
  ctx.translate(c.x, c.y);

  // Translucent spinning disc
  const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
  grad.addColorStop(0, 'rgba(255,255,255,0.45)');
  grad.addColorStop(0.7, 'rgba(226,232,240,0.22)');
  grad.addColorStop(1, 'rgba(226,232,240,0.02)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Motion-blurred blades
  ctx.rotate(phase);
  ctx.strokeStyle = tint || '#fef08a';
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = Math.max(2.5, r * 0.16);
  ctx.beginPath();
  ctx.moveTo(-r * 0.92, 0);
  ctx.lineTo(r * 0.92, 0);
  ctx.moveTo(0, -r * 0.92);
  ctx.lineTo(0, r * 0.92);
  ctx.stroke();

  // Spinner hub
  ctx.globalAlpha = 0.95;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2.5, r * 0.16), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawJetAfterburner(ctx, proj, lx, ly, lz, throttle, time) {
  const base = proj(lx, ly, lz);
  const tip = proj(lx, ly, lz - (1.2 + throttle * 2.2 + Math.sin(time * 28) * 0.18));
  if (!base || !tip) return;

  const r = clamp(base.scale * 0.28, 4, 16);
  ctx.save();
  // Outer blue-orange plume glow
  const grad = ctx.createLinearGradient(base.x, base.y, tip.x, tip.y);
  grad.addColorStop(0, 'rgba(255, 245, 200, 0.98)');
  grad.addColorStop(0.32, 'rgba(251, 146, 60, 0.85)');
  grad.addColorStop(0.68, 'rgba(56, 189, 248, 0.52)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');

  ctx.strokeStyle = grad;
  ctx.lineCap = 'round';
  ctx.lineWidth = r * 1.4;
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.stroke();

  // Inner bright core
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(base.x, base.y, r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawNavLight(ctx, x, y, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha * 0.45;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function shadeHex(hex, delta) {
  if (!hex || hex[0] !== '#' || hex.length !== 7) return hex;
  const r = clamp(parseInt(hex.slice(1, 3), 16) + delta, 0, 255);
  const g = clamp(parseInt(hex.slice(3, 5), 16) + delta, 0, 255);
  const b = clamp(parseInt(hex.slice(5, 7), 16) + delta, 0, 255);
  return `rgb(${r},${g},${b})`;
}
