import { clamp } from './math3d.js';

/**
 * Mission progression engine: computes terrain-safe 3D ring coordinates,
 * tracks active checkpoint gate passage, precision center bonuses,
 * runway/summit landing goals, timers, and final star/medal scoring.
 */
export class MissionRunner {
  constructor(mission, map, aircraft, weather, terrain) {
    this.mission = mission;
    this.map = map;
    this.aircraft = aircraft;
    this.weather = weather;
    this.terrain = terrain;

    this.elapsed = 0;
    this.activeRingIndex = 0;
    this.ringsCleared = 0;
    this.perfectRings = 0;
    this.ringScore = 0;
    this.precisionScore = 0;
    this.finished = false;
    this.result = null;
    this.lastEventText = '';
    this.lastEventTimer = 0;

    // Resolve each ring's world Y safely above local terrain/water surface
    this.rings = mission.rings.map((r, idx) => {
      const surf = terrain.getSurfaceHeight(r.x, r.z);
      const worldY = Math.max(r.y || 0, surf + (r.agl || 58));
      const next = mission.rings[idx + 1];
      let heading = 0;
      if (next) {
        heading = Math.atan2(next.x - r.x, next.z - r.z);
      } else if (idx > 0) {
        const prev = mission.rings[idx - 1];
        heading = Math.atan2(r.x - prev.x, r.z - prev.z);
      }
      return {
        index: idx,
        x: r.x,
        y: worldY,
        z: r.z,
        radius: r.radius || 42,
        heading,
        cleared: false,
      };
    });
  }

  getActiveRing() {
    return this.rings[this.activeRingIndex] || null;
  }

  getLandingGoal() {
    if (!this.mission.requireLanding) return null;
    if (this.mission.landingTarget === 'summit' && this.map.summitPad) {
      return {
        kind: 'summit',
        x: this.map.summitPad.x,
        y: this.terrain.getSummitElevation() + 8,
        z: this.map.summitPad.z,
        label: this.map.summitPad.label,
      };
    }
    return {
      kind: 'runway',
      x: this.map.runway.x,
      y: this.map.runway.elevation + 8,
      z: this.map.runway.z,
      label: `RWY ${this.map.runway.label}`,
    };
  }

  /** Returns the current 3D navigation waypoint (next ring or landing target). */
  getWaypoint() {
    const ring = this.getActiveRing();
    if (ring) {
      return { x: ring.x, y: ring.y, z: ring.z, label: `RING ${ring.index + 1}/${this.rings.length}`, kind: 'ring' };
    }
    const land = this.getLandingGoal();
    if (land) {
      return { x: land.x, y: land.y, z: land.z, label: `LAND ${land.label}`, kind: 'landing' };
    }
    return null;
  }

  update(flight, dt, audio) {
    if (this.finished) return null;
    this.elapsed += dt;
    if (this.lastEventTimer > 0) this.lastEventTimer = Math.max(0, this.lastEventTimer - dt);

    // Check active ring gate capture
    const ring = this.getActiveRing();
    if (ring) {
      const dx = flight.x - ring.x;
      const dy = flight.y - ring.y;
      const dz = flight.z - ring.z;
      const dist = Math.hypot(dx, dy, dz);
      const captureRadius = ring.radius * 1.18;

      if (dist <= captureRadius) {
        ring.cleared = true;
        this.ringsCleared += 1;
        this.activeRingIndex += 1;

        const isPerfect = dist <= ring.radius * 0.48;
        const basePts = 1000;
        const precPts = isPerfect ? 500 : Math.round((1 - clamp(dist / captureRadius, 0, 1)) * 300);
        this.ringScore += basePts;
        this.precisionScore += precPts;
        if (isPerfect) this.perfectRings += 1;

        this.lastEventText = isPerfect
          ? `BULLSEYE RING ${ring.index + 1}! +${basePts + precPts}`
          : `RING ${ring.index + 1} CLEARED +${basePts + precPts}`;
        this.lastEventTimer = 2.1;
        audio?.playRingChime(isPerfect);

        // Complete ring-course mission immediately after last ring if no landing required
        if (this.activeRingIndex >= this.rings.length && !this.mission.requireLanding) {
          this.finished = true;
          this.result = this.buildResult(true, false, '');
          audio?.playLandingSuccess();
          return this.result;
        }
      }
    }

    // Check successful landing completion
    if (flight.landed) {
      const allRings = this.activeRingIndex >= this.rings.length;
      const goal = this.getLandingGoal();
      const atTarget =
        !goal ||
        (goal.kind === 'runway' && this.terrain.isOnRunway(flight.x, flight.z, 26)) ||
        (goal.kind === 'summit' && this.terrain.isOnSummitPad(flight.x, flight.z));

      if (allRings && atTarget) {
        this.finished = true;
        this.result = this.buildResult(true, true, '');
        audio?.playLandingSuccess();
        return this.result;
      }
    }

    // Check crash failure
    if (flight.crashed) {
      this.finished = true;
      this.result = this.buildResult(false, false, flight.crashReason);
      audio?.playCrash();
      return this.result;
    }

    return null;
  }

  buildResult(success, landed, failReason) {
    const par = this.mission.parTime || 70;
    const gold = this.mission.goldTime || 50;
    const timeBonus = success ? Math.max(0, Math.round((par - this.elapsed) * 65 + 1200)) : 0;
    const landingBonus = success && landed ? 2500 : 0;
    const rawSubtotal = this.ringScore + this.precisionScore + timeBonus + landingBonus;
    const weatherMult = this.weather.scoreMultiplier || 1.0;
    const totalScore = Math.round(rawSubtotal * weatherMult);

    let stars = 0;
    let medal = 'NONE';
    if (success) {
      stars = 1;
      medal = 'BRONZE';
      if (this.elapsed <= par) {
        stars = 2;
        medal = 'SILVER';
      }
      if (this.elapsed <= gold) {
        stars = 3;
        medal = this.weather.scoreMultiplier >= 1.25 ? 'ACE' : 'GOLD';
      }
    }

    return {
      success,
      landed,
      failReason,
      missionId: this.mission.id,
      missionTitle: this.mission.title,
      missionCategory: this.mission.category,
      mapId: this.map.id,
      mapName: this.map.name,
      aircraftId: this.aircraft.id,
      aircraftName: this.aircraft.name,
      weatherId: this.weather.id,
      weatherName: this.weather.name,
      elapsed: this.elapsed,
      parTime: par,
      goldTime: gold,
      ringsCleared: this.ringsCleared,
      totalRings: this.rings.length,
      perfectRings: this.perfectRings,
      ringScore: this.ringScore,
      precisionScore: this.precisionScore,
      timeBonus,
      landingBonus,
      weatherMultiplier: weatherMult,
      totalScore,
      stars,
      medal,
    };
  }
}
