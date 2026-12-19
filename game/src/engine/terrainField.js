import { clamp, fbm2D, lerp, mixRgb, ridgedNoise2D, smoothstep } from './math3d.js';

/**
 * Procedural deterministic terrain heightfield, surface normal evaluator,
 * runway pad flattener, summit plateau carver, and altitude/slope biome shader.
 */
export class TerrainField {
  constructor(mapConfig) {
    this.map = mapConfig;
    this.profile = mapConfig.terrainProfile;
    this.waterLevel = mapConfig.waterLevel;
    this.runway = mapConfig.runway;
    this.summitPad = mapConfig.summitPad;

    const h = this.runway.heading || 0;
    this.rwSin = Math.sin(h);
    this.rwCos = Math.cos(h);
  }

  /** Evaluates natural unflattened terrain height at world (x, z). */
  sampleRawHeight(x, z) {
    const p = this.profile;
    const seed = this.map.seed;
    const fx = x * p.frequency;
    const fz = z * p.frequency;

    const baseN = fbm2D(fx, fz, seed, 4);
    const ridgeN = ridgedNoise2D(fx * 1.15, fz * 1.15, seed + 51, 4);
    const detailN = fbm2D(fx * 3.1, fz * 3.1, seed + 193, 2);

    if (p.kind === 'alpine') {
      // Wide central glacial lake valley flanked by soaring jagged alpine peaks
      const meander = Math.sin(z * 0.0011) * 140 + Math.cos(z * 0.00055) * 90;
      const dx = x - (p.valleyCenterX + meander);
      const valleyMask = smoothstep(130, p.valleyWidth + 280, Math.abs(dx));

      // Keep a scenic open lake basin around z in [0, 1300] and towering mountain amphitheater beyond
      const northWall = smoothstep(1450, 2900, z) * 185;
      const mountain = (ridgeN * p.ridgeStrength + baseN * (1 - p.ridgeStrength)) * p.amplitude;
      const foothills = baseN * 42 + detailN * 18;
      const lakeCarve = (1 - valleyMask) * p.valleyDepth;

      return p.baseHeight + mountain * (0.28 + 0.92 * valleyMask) + foothills + northWall - lakeCarve;
    }

    if (p.kind === 'canyon') {
      // Winding deep river gorge sliced through stratified terraced red mesas
      const riverX = Math.sin(z * p.canyonWaveFreq) * p.canyonWaveAmp;
      const distFromRiver = Math.abs(x - riverX);
      const canyonMask = smoothstep(p.canyonWidth * 0.42, p.canyonWidth * 1.25, distFromRiver);

      const rawPlateau = baseN * 0.65 + ridgeN * 0.35;
      const steps = p.terraceSteps || 5;
      const terraced = (Math.floor(rawPlateau * steps) + smoothstep(0.25, 0.75, (rawPlateau * steps) % 1)) / steps;

      const plateauHeight = p.baseHeight + terraced * p.amplitude + detailN * 14;
      const gorgeFloor = this.waterLevel - 10 + baseN * 24;
      return lerp(gorgeFloor, plateauHeight, canyonMask);
    }

    if (p.kind === 'archipelago') {
      // Tropical volcanic islands rising out of turquoise coral seas
      const islandNoise = fbm2D(x * p.islandScale, z * p.islandScale, seed + 77, 3);
      const islandMask = smoothstep(0.42, 0.72, islandNoise);
      const peak = (ridgeN * 0.65 + baseN * 0.35) * p.amplitude * islandMask;
      const shoal = smoothstep(0.32, 0.48, islandNoise) * 36;
      return p.baseHeight + shoal + peak + detailN * 12 * islandMask;
    }

    if (p.kind === 'coast') {
      // Western harbor bay transitioning sharply to eastern coastal hills & mountain backdrop
      const shoreCurve = p.coastLineX + Math.sin(z * 0.0014) * 95;
      const landMask = smoothstep(shoreCurve - 110, shoreCurve + 190, x);
      const hills = (ridgeN * 0.6 + baseN * 0.4) * p.amplitude * landMask;
      const harborDepth = (1 - landMask) * 28;
      return p.baseHeight + hills + detailN * 16 * landMask - harborDepth;
    }

    if (p.kind === 'caldera') {
      // Ring-shaped obsidian crater encircling a glowing molten magma basin
      const dx = x - p.calderaCenterX;
      const dz = z - p.calderaCenterZ;
      const dist = Math.hypot(dx, dz);
      const rimFactor = Math.exp(-Math.pow((dist - p.calderaRadius) / 300, 2));
      const innerBowl = smoothstep(p.calderaRadius * 0.35, p.calderaRadius * 0.85, dist);
      const outerMountains = smoothstep(p.calderaRadius * 0.8, p.calderaRadius * 1.9, dist);

      const crags = (ridgeN * p.ridgeStrength + baseN * (1 - p.ridgeStrength)) * p.amplitude;
      const basinFloor = this.waterLevel - 14 + detailN * 18;
      const rimElevation = p.baseHeight + rimFactor * 225 + crags * (0.45 + 0.55 * outerMountains);
      return lerp(basinFloor, rimElevation, clamp(innerBowl + rimFactor * 0.7, 0, 1));
    }

    if (p.kind === 'fjord') {
      // Deep narrow winding polar fjord walled by steep glacial cliffs
      const fjordCenter = Math.sin(z * 0.0013) * 190;
      const dist = Math.abs(x - fjordCenter);
      const wallMask = smoothstep(p.fjordWidth * 0.38, p.fjordWidth * 1.05, dist);
      const peaks = (ridgeN * p.ridgeStrength + baseN * (1 - p.ridgeStrength)) * p.amplitude;
      const seaFloor = this.waterLevel - p.fjordDepth + detailN * 12;
      return lerp(seaFloor, p.baseHeight + 65 + peaks, wallMask);
    }

    return p.baseHeight + baseN * p.amplitude;
  }

  /** Evaluates final terrain height including flattened runway apron and summit pad. */
  getHeight(x, z) {
    let h = this.sampleRawHeight(x, z);

    // Flatten runway pad smoothly so aircraft can take off & land cleanly
    const rdx = x - this.runway.x;
    const rdz = z - this.runway.z;
    const along = rdx * this.rwSin + rdz * this.rwCos;
    const across = rdx * this.rwCos - rdz * this.rwSin;

    const halfLen = this.runway.length * 0.5 + 48;
    const halfWid = this.runway.width * 0.5 + 54;
    const ex = Math.max(0, Math.abs(across) - halfWid);
    const ez = Math.max(0, Math.abs(along) - halfLen);
    const rwDist = Math.hypot(ex, ez);

    if (rwDist < 175) {
      const blend = 1 - smoothstep(0, 175, rwDist);
      h = lerp(h, this.runway.elevation, blend);
    }

    // Flatten summit landing plateau if present
    if (this.summitPad) {
      const sd = Math.hypot(x - this.summitPad.x, z - this.summitPad.z);
      if (sd < this.summitPad.radius + 140) {
        const targetSummit = this.getSummitElevation();
        const blend = 1 - smoothstep(this.summitPad.radius * 0.75, this.summitPad.radius + 140, sd);
        h = lerp(h, targetSummit, blend);
      }
    }

    return h;
  }

  /** Returns surface elevation (max of terrain height and water level). */
  getSurfaceHeight(x, z) {
    return Math.max(this.getHeight(x, z), this.waterLevel);
  }

  /** Computes the stable summit pad elevation once per map. */
  getSummitElevation() {
    if (this._summitElev === undefined && this.summitPad) {
      const raw = this.sampleRawHeight(this.summitPad.x, this.summitPad.z);
      this._summitElev = Math.max(raw + 18, this.waterLevel + 115);
    }
    return this._summitElev || this.waterLevel + 120;
  }

  /** Computes normalized surface normal via central finite differences. */
  getNormal(x, z, eps = 16) {
    const hL = this.getHeight(x - eps, z);
    const hR = this.getHeight(x + eps, z);
    const hD = this.getHeight(x, z - eps);
    const hU = this.getHeight(x, z + eps);
    const nx = hL - hR;
    const ny = 2 * eps;
    const nz = hD - hU;
    const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
    return { x: nx * inv, y: ny * inv, z: nz * inv };
  }

  /** Returns local runway coordinates (along, across) for landing/rendering checks. */
  worldToRunway(x, z) {
    const dx = x - this.runway.x;
    const dz = z - this.runway.z;
    return {
      along: dx * this.rwSin + dz * this.rwCos,
      across: dx * this.rwCos - dz * this.rwSin,
    };
  }

  /** Checks whether (x, z) is on the active runway surface. */
  isOnRunway(x, z, margin = 12) {
    const local = this.worldToRunway(x, z);
    return (
      Math.abs(local.along) <= this.runway.length * 0.5 + margin &&
      Math.abs(local.across) <= this.runway.width * 0.5 + margin
    );
  }

  /** Checks whether (x, z) is on the summit landing pad. */
  isOnSummitPad(x, z) {
    if (!this.summitPad) return false;
    return Math.hypot(x - this.summitPad.x, z - this.summitPad.z) <= this.summitPad.radius + 14;
  }

  /**
   * Computes rich altitude + slope biome base color (RGB 0..255)
   * before directional sun shading and atmospheric fog are applied.
   */
  getBiomeColor(x, z, height, normalY) {
    const pal = this.map.palette;
    const p = this.profile;
    const wl = this.waterLevel;
    const slope = 1 - clamp(normalY, 0, 1);

    // Shoreline / beach / ash transition
    if (height < wl + 10) {
      const t = smoothstep(wl, wl + 10, height);
      return mixRgb(pal.sand, pal.low, t);
    }

    // Canyon stratified sandstone bands
    if (p.kind === 'canyon') {
      const band = Math.sin(height * 0.19) * 0.5 + 0.5;
      let col = mixRgb(pal.low, pal.mid, band);
      if (height > p.baseHeight + 85) {
        col = mixRgb(col, pal.peak, smoothstep(p.baseHeight + 85, p.baseHeight + 170, height));
      }
      if (slope > 0.22) {
        col = mixRgb(col, pal.cliff, smoothstep(0.22, 0.52, slope));
      }
      return col;
    }

    // Standard altitude biome progression: low -> mid forest -> alpine rock -> snow peak
    let col = pal.low;
    const altAboveWater = height - wl;
    if (altAboveWater < 58) {
      col = mixRgb(pal.low, pal.mid, smoothstep(10, 58, altAboveWater));
    } else if (height < p.snowLine) {
      col = mixRgb(pal.mid, pal.rock, smoothstep(wl + 58, p.snowLine, height));
    } else {
      col = mixRgb(pal.rock, pal.peak, smoothstep(p.snowLine - 18, p.snowLine + 36, height));
    }

    // Steep slopes expose rugged granite/basalt cliff faces
    if (slope > 0.24) {
      const rockMix = smoothstep(0.24, 0.56, slope);
      col = mixRgb(col, pal.cliff, rockMix * (height > p.snowLine + 40 ? 0.55 : 0.85));
    }

    // Subtle spatial color variation for natural texture
    const tint = (fbm2D(x * 0.0025, z * 0.0025, this.map.seed + 311, 2) - 0.5) * 18;
    return [col[0] + tint, col[1] + tint * 0.9, col[2] + tint * 0.8];
  }
}
