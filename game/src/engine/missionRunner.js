import { getAircraftById } from '../data/aircraft.js';
import { getContractById } from '../data/contracts.js';
import { getWeatherById } from '../data/weather.js';
import { resetFlightToCheckpoint } from './flightPhysics.js';
import { clamp } from './math3d.js';

export const CHECKPOINT_PENALTY_SEC = 5.0;

/**
 * Computes balanced Par and Gold target times scaled by selected aircraft speed class
 * (relative to the mission's recommended aircraft) and weather preset difficulty.
 * Formula: scale = clamp((ac.parTimeFactor / recAc.parTimeFactor) * (wx.parTimeFactor / defWx.parTimeFactor), 0.72, 1.45)
 */
export function computeScaledMissionTimes(mission, aircraft, weather) {
  const recAircraft = getAircraftById(mission.recommendedAircraft);
  const defWeather = getWeatherById(mission.defaultWeather);
  const acRatio = (aircraft.parTimeFactor || 1.0) / (recAircraft.parTimeFactor || 1.0);
  const wxRatio = (weather.parTimeFactor || 1.0) / (defWeather.parTimeFactor || 1.0);
  const scale = clamp(acRatio * wxRatio, 0.72, 1.45);
  const basePar = mission.parTime || 70;
  const baseGold = mission.goldTime || 50;
  return {
    baseParTime: basePar,
    baseGoldTime: baseGold,
    parTime: Math.round(basePar * scale),
    goldTime: Math.round(baseGold * scale),
    scaleFactor: Number(scale.toFixed(2)),
  };
}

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
    this.traitScore = 0;
    this.contract = getContractById(mission.contractKind);
    this.scaledTimes = computeScaledMissionTimes(mission, aircraft, weather);
    this.checkpointRetries = 0;
    this.penaltySeconds = 0;
    this.missedRingPrompt = false;
    this._closestActiveRingDist = Infinity;
    this.finished = false;
    this.result = null;
    this.lastEventText = '';
    this.lastEventTimer = 0;

    // Initial checkpoint at mission start
    this.lastCheckpoint = {
      x: mission.start.x,
      y: Math.max(mission.start.y, terrain.getSurfaceHeight(mission.start.x, mission.start.z) + 55),
      z: mission.start.z,
      heading: mission.start.heading || 0,
      speed: mission.start.speed || aircraft.flight.cruiseSpeed,
      ringIndex: 0,
    };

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

        const traitFx = this.aircraft.trait?.effects || {};
        const isPerfect = dist <= ring.radius * 0.48;
        const basePts = 1000;
        const rawPrec = isPerfect ? 500 : Math.round((1 - clamp(dist / captureRadius, 0, 1)) * 300);
        const precPts = Math.round(rawPrec * (traitFx.precisionBonusMult || 1));
        const streakPts = traitFx.ringStreakBonus || 0;
        if (traitFx.ringSpeedBoostKts) {
          flight.boostTimer = 3.5;
        }
        this.ringScore += basePts;
        this.precisionScore += precPts;
        this.traitScore += streakPts;
        if (isPerfect) this.perfectRings += 1;

        // Save last cleared ring as instant-recovery checkpoint
        this.lastCheckpoint = {
          x: ring.x,
          y: ring.y,
          z: ring.z,
          heading: ring.heading,
          speed: Math.max(flight.speed, this.aircraft.flight.cruiseSpeed),
          ringIndex: this.activeRingIndex,
        };
        this._closestActiveRingDist = Infinity;
        this.missedRingPrompt = false;

        this.lastEventText = isPerfect
          ? `BULLSEYE RING ${ring.index + 1}! +${basePts + precPts + streakPts}`
          : `RING ${ring.index + 1} CLEARED +${basePts + precPts + streakPts}`;
        this.lastEventTimer = 2.1;
        audio?.playRingChime(isPerfect);

        // Complete ring-course mission immediately after last ring if no landing required
        if (this.activeRingIndex >= this.rings.length && !this.mission.requireLanding) {
          this.finished = true;
          this.result = this.buildResult(true, false, '', flight);
          audio?.playLandingSuccess();
          return this.result;
        }
      } else {
        // Detect missed ring: aircraft came close (<160m) and then passed behind it moving away
        if (dist < this._closestActiveRingDist) {
          this._closestActiveRingDist = dist;
        }
        const fwdX = Math.sin(flight.yaw);
        const fwdZ = Math.cos(flight.yaw);
        const toRingDot = (ring.x - flight.x) * fwdX + (ring.z - flight.z) * fwdZ;
        if (this._closestActiveRingDist < 165 && toRingDot < -35 && dist > this._closestActiveRingDist + 28) {
          this.missedRingPrompt = true;
        } else if (toRingDot > 20) {
          this.missedRingPrompt = false;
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
        this.result = this.buildResult(true, true, '', flight);
        audio?.playLandingSuccess();
        return this.result;
      }
    }

    // Check crash failure
    if (flight.crashed) {
      this.finished = true;
      this.result = this.buildResult(false, false, flight.crashReason, flight);
      audio?.playCrash();
      return this.result;
    }

    return null;
  }

  /**
   * One-key checkpoint retry ([B]): restores aircraft to the last cleared ring
   * (or start pose) with a +5.0s time penalty, allowing recovery from crash/stall/missed ring.
   */
  retryCheckpoint(flight) {
    if (!this.lastCheckpoint) return false;
    resetFlightToCheckpoint(flight, this.lastCheckpoint, this.aircraft, this.terrain);
    this.elapsed += CHECKPOINT_PENALTY_SEC;
    this.penaltySeconds += CHECKPOINT_PENALTY_SEC;
    this.checkpointRetries += 1;
    this.finished = false;
    this.result = null;
    this.missedRingPrompt = false;
    this._closestActiveRingDist = Infinity;
    this.lastEventText = `CHECKPOINT #${this.lastCheckpoint.ringIndex} RESTORED (+${CHECKPOINT_PENALTY_SEC.toFixed(0)}s)`;
    this.lastEventTimer = 2.2;
    return true;
  }

  /** Returns compact live contract status badge text & accent color for the HUD. */
  getContractStatus(flight) {
    const cid = this.contract.id;
    const paceDelta = this.elapsed - this.scaledTimes.goldTime;
    if (cid === 'photo-recon') {
      return { label: `${this.contract.badge} · ${this.perfectRings} BULLSEYES`, color: this.contract.color };
    }
    if (cid === 'speed-sprint') {
      const rem = Math.max(0, this.scaledTimes.goldTime - this.elapsed);
      return {
        label: paceDelta <= 0 ? `${this.contract.badge} · GOLD -${rem.toFixed(1)}s` : `${this.contract.badge} · PAR ${this.scaledTimes.parTime}s`,
        color: this.contract.color,
      };
    }
    if (cid === 'storm-runner') {
      const survived = flight?.shearEventsSurvived || 0;
      return { label: `${this.contract.badge} · ${survived} SHEAR`, color: this.contract.color };
    }
    if (cid === 'cargo-haul') {
      const intact = (flight?.overGCount || 0) === 0 ? '100% INTACT' : 'SHIFTED';
      return { label: `${this.contract.badge} · ${intact}`, color: this.contract.color };
    }
    if (cid === 'precision-landing') {
      const phase = this.activeRingIndex >= this.rings.length ? 'FINAL ALIGN' : `GATE ${this.activeRingIndex + 1}/${this.rings.length}`;
      return { label: `${this.contract.badge} · ${phase}`, color: this.contract.color };
    }
    return { label: `${this.contract.badge} · IFR OK`, color: this.contract.color };
  }

  buildResult(success, landed, failReason, flight = null) {
    const par = this.scaledTimes.parTime;
    const gold = this.scaledTimes.goldTime;
    const trait = this.aircraft.trait;
    const traitFx = trait?.effects || {};
    const timeBonus = success ? Math.max(0, Math.round((par - this.elapsed) * 65 + 1200)) : 0;
    const landingBonus = success && landed ? 2500 : 0;

    // Evaluate Contract-Specific Bonus
    let contractBonus = 0;
    if (success) {
      const baseC = this.contract.baseBonus || 1200;
      const cid = this.contract.id;
      if (cid === 'precision-landing' && landed) contractBonus = baseC;
      else if (cid === 'storm-runner') contractBonus = Math.round(baseC * (1 + (flight?.shearEventsSurvived || 0) * 0.25));
      else if (cid === 'night-owl') contractBonus = baseC;
      else if (cid === 'cargo-haul') contractBonus = (flight?.overGCount || 0) === 0 ? baseC : Math.round(baseC * 0.5);
      else if (cid === 'photo-recon') contractBonus = Math.round(baseC * (0.6 + Math.min(this.perfectRings, 4) * 0.15));
      else if (cid === 'speed-sprint') contractBonus = this.elapsed <= par ? baseC : Math.round(baseC * 0.5);
      else contractBonus = Math.round(baseC * 0.75);
    }

    // Evaluate Aircraft Special Trait Bonus
    let traitBonus = this.traitScore;
    if (success) {
      if (traitFx.landingScoreBonus && landed) traitBonus += traitFx.landingScoreBonus;
      if (traitFx.waterSkimBonus && (flight?.waterSkimSeconds || 0) >= 2) traitBonus += traitFx.waterSkimBonus;
      if (traitFx.cargoIntegrityBonus && (flight?.overGCount || 0) === 0) traitBonus += traitFx.cargoIntegrityBonus;
      if (traitFx.cleanFlightBonusPct && (flight?.stallCount || 0) === 0) {
        traitBonus += Math.round((this.ringScore + this.precisionScore) * traitFx.cleanFlightBonusPct);
      }
      if (traitFx.gliderScoreBonusPct) {
        traitBonus += Math.round((this.ringScore + timeBonus) * traitFx.gliderScoreBonusPct);
      }
      if (traitFx.speedBonusPct && this.elapsed <= par) {
        traitBonus += Math.round((this.ringScore + timeBonus) * traitFx.speedBonusPct);
      }
    }

    const rawSubtotal = this.ringScore + this.precisionScore + timeBonus + landingBonus + contractBonus + traitBonus;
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
      missionType: this.mission.type,
      contractKind: this.contract.id,
      contractName: this.contract.name,
      contractBonus,
      mapId: this.map.id,
      mapName: this.map.name,
      aircraftId: this.aircraft.id,
      aircraftName: this.aircraft.name,
      traitName: trait?.name || 'Standard Airframe',
      traitBonus,
      weatherId: this.weather.id,
      weatherName: this.weather.name,
      elapsed: this.elapsed,
      parTime: par,
      goldTime: gold,
      baseParTime: this.scaledTimes.baseParTime,
      baseGoldTime: this.scaledTimes.baseGoldTime,
      parScaleFactor: this.scaledTimes.scaleFactor,
      speedClass: this.aircraft.speedClass || 'STANDARD',
      checkpointRetries: this.checkpointRetries,
      penaltySeconds: this.penaltySeconds,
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
      peakSpeedKts: flight?.peakSpeedKts || 0,
      stallCount: flight?.stallCount || 0,
      overGCount: flight?.overGCount || 0,
      shearEventsSurvived: flight?.shearEventsSurvived || 0,
      newFeats: [],
    };
  }
}
