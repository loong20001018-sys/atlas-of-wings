import { FEATS } from '../data/feats.js';
import { MAPS } from '../data/maps/index.js';
import { MISSIONS } from '../data/missions/index.js';

const RANKS = [
  { minStars: 0, title: 'Cadet Aviator', insignia: 'I' },
  { minStars: 6, title: 'Regional Pilot', insignia: 'II' },
  { minStars: 16, title: 'Canyon Specialist', insignia: 'III' },
  { minStars: 30, title: 'Wing Commander', insignia: 'IV' },
  { minStars: 48, title: 'Atlas Captain', insignia: 'V' },
  { minStars: 64, title: 'Grand Sky Ace', insignia: 'VI' },
];

/**
 * In-memory pilot career progression, mission stars/medals, and flight logbook.
 * Tracks best scores, fastest times, ring counts, flight hours, and regional mastery.
 */
export class PilotCareer {
  constructor() {
    this.records = new Map();
    this.unlockedFeats = new Set();
    this.logEntries = [];
    this.totalFlightSeconds = 0;
    this.totalRingsCleared = 0;
    this.totalLandings = 0;
    this.flightsCompleted = 0;
    this.seedInitialHistory();
  }

  /** Pre-populates clean initial flight atlas structure (starts fresh at 0 stars). */
  seedInitialHistory() {
    this.records.clear();
    this.unlockedFeats.clear();
    this.logEntries = [];
  }

  /** Seeds rich demo progress for deterministic screenshot scenes without mutating normal runs. */
  seedShowcaseProgress() {
    this.records.set('alpine-lake-circuit', {
      stars: 3, medal: 'GOLD', bestScore: 14850, bestTime: 44.6, aircraftId: 'trainer', weatherId: 'clear',
    });
    this.records.set('alpine-ridge-thermal', {
      stars: 2, medal: 'SILVER', bestScore: 11200, bestTime: 61.4, aircraftId: 'glider', weatherId: 'golden-dusk',
    });
    this.records.set('desert-redrock-gorge', {
      stars: 3, medal: 'GOLD', bestScore: 16400, bestTime: 41.2, aircraftId: 'racer', weatherId: 'clear',
    });
    this.records.set('emerald-coral-hop', {
      stars: 2, medal: 'SILVER', bestScore: 10950, bestTime: 58.1, aircraftId: 'seaplane', weatherId: 'clear',
    });
    this.records.set('neon-midnight-approach', {
      stars: 3, medal: 'GOLD', bestScore: 13600, bestTime: 47.9, aircraftId: 'trainer', weatherId: 'clear',
    });
    ['first-wings', 'bullseye-ace', 'gold-standard', 'alpine-pioneer', 'canyon-carver', 'midnight-sentinel'].forEach((id) =>
      this.unlockedFeats.add(id)
    );
    this.totalFlightSeconds = 253.2;
    this.totalRingsCleared = 34;
    this.totalLandings = 2;
    this.flightsCompleted = 5;
  }

  recordMissionResult(result) {
    this.totalFlightSeconds += result.elapsed || 0;
    this.totalRingsCleared += result.ringsCleared || 0;

    if (result.success) {
      this.flightsCompleted += 1;
      if (result.landed) this.totalLandings += 1;

      const prev = this.records.get(result.missionId);
      const merged = {
        stars: Math.max(prev?.stars || 0, result.stars),
        medal: this.higherMedal(prev?.medal, result.medal),
        bestScore: Math.max(prev?.bestScore || 0, result.totalScore),
        bestTime: prev ? Math.min(prev.bestTime, result.elapsed) : result.elapsed,
        aircraftId: result.aircraftId,
        weatherId: result.weatherId,
      };
      this.records.set(result.missionId, merged);
    }

    // Evaluate all 18 Pilot Feats against this sortie + career state
    const newlyUnlocked = [];
    for (const feat of FEATS) {
      if (!this.unlockedFeats.has(feat.id) && feat.check(result, this)) {
        this.unlockedFeats.add(feat.id);
        newlyUnlocked.push(feat);
      }
    }
    result.newFeats = newlyUnlocked;
    result.totalFeatsUnlocked = this.unlockedFeats.size;
    result.totalFeatsAvailable = FEATS.length;

    this.logEntries.unshift({
      missionId: result.missionId,
      missionTitle: result.missionTitle,
      mapName: result.mapName,
      aircraftName: result.aircraftName,
      weatherName: result.weatherName,
      success: result.success,
      stars: result.stars,
      medal: result.medal,
      score: result.totalScore,
      elapsed: result.elapsed,
    });
    if (this.logEntries.length > 32) this.logEntries.pop();
  }

  higherMedal(a, b) {
    const order = { NONE: 0, BRONZE: 1, SILVER: 2, GOLD: 3, ACE: 4 };
    return (order[b] || 0) >= (order[a] || 0) ? b : a;
  }

  getMissionRecord(missionId) {
    return this.records.get(missionId) || null;
  }

  getTotalStars() {
    let total = 0;
    for (const rec of this.records.values()) total += rec.stars || 0;
    return total;
  }

  getMaxStars() {
    return MISSIONS.length * 3;
  }

  getMedalCounts() {
    const counts = { ACE: 0, GOLD: 0, SILVER: 0, BRONZE: 0 };
    for (const rec of this.records.values()) {
      if (counts[rec.medal] !== undefined) counts[rec.medal] += 1;
    }
    return counts;
  }

  getRank() {
    const stars = this.getTotalStars();
    let current = RANKS[0];
    for (const r of RANKS) {
      if (stars >= r.minStars) current = r;
    }
    return current;
  }

  getUnlockedFeatCount() {
    return this.unlockedFeats.size;
  }

  getTotalFeatCount() {
    return FEATS.length;
  }

  getFeatStatuses() {
    return FEATS.map((f) => ({
      ...f,
      unlocked: this.unlockedFeats.has(f.id),
    }));
  }

  getMapMastery() {
    return MAPS.map((m) => {
      const mapMissions = MISSIONS.filter((ms) => ms.mapId === m.id);
      let stars = 0;
      let completed = 0;
      for (const ms of mapMissions) {
        const rec = this.records.get(ms.id);
        if (rec) {
          stars += rec.stars;
          if (rec.stars > 0) completed += 1;
        }
      }
      return {
        mapId: m.id,
        mapName: m.name,
        completed,
        totalMissions: mapMissions.length,
        stars,
        maxStars: mapMissions.length * 3,
      };
    });
  }
}
