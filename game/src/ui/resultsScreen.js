import { ATLAS_STATS } from '../data/atlasStats.js';
import { formatTimer } from '../render/hudRenderer.js';

/**
 * Post-Flight Results Debrief Screen rendered cleanly over the live/frozen 3D flying scene.
 * Shows stars, medal award, full score breakdown, and quick navigation actions.
 */
export class ResultsScreen {
  constructor(container, callbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  render(result) {
    const starIcons = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
    const titleText = result.success
      ? result.landed
        ? 'TOUCHDOWN COMPLETE'
        : 'COURSE COMPLETE'
      : 'FLIGHT TERMINATED';

    const medalClass = (result.medal || 'NONE').toLowerCase();
    const featsHtml =
      result.newFeats && result.newFeats.length > 0
        ? `<div class="results-feats">
            <span class="feats-label">FEATS EARNED (${result.totalFeatsUnlocked ?? result.newFeats.length}/${result.totalFeatsAvailable ?? ATLAS_STATS.feats}):</span>
            ${result.newFeats.map((f) => `<span class="feat-chip">★ ${f.name}</span>`).join('')}
          </div>`
        : '';

    this.container.innerHTML = `
      <div class="results-overlay">
        <div class="results-card ${result.success ? 'success' : 'failure'}">
          <div class="results-head">
            <div>
              <div class="results-kicker">${result.mapName.toUpperCase()} · ${(result.contractName || result.missionCategory).toUpperCase()} CONTRACT</div>
              <h2 class="results-title">${titleText}</h2>
              <div class="results-mission">${result.missionTitle} · ${result.aircraftName} · ${result.weatherName}</div>
            </div>
            <div class="results-award">
              <div class="results-stars">${starIcons}</div>
              <div class="medal-badge medal-${medalClass}">${result.success ? `${result.medal} MEDAL` : 'NO MEDAL'}</div>
            </div>
          </div>

          ${!result.success && result.failReason ? `<div class="crash-reason">${result.failReason}</div>` : ''}

          <div class="score-table">
            <div class="score-row">
              <span>Rings Cleared (${result.ringsCleared} / ${result.totalRings})</span>
              <span class="mono">+${result.ringScore.toLocaleString()}</span>
            </div>
            <div class="score-row">
              <span>Center-Ring Precision (${result.perfectRings} Bullseyes)</span>
              <span class="mono">+${result.precisionScore.toLocaleString()}</span>
            </div>
            <div class="score-row">
              <span>Contract Bonus (${result.contractName || result.missionCategory})</span>
              <span class="mono">+${(result.contractBonus || 0).toLocaleString()}</span>
            </div>
            <div class="score-row">
              <span>Aircraft Trait (${result.traitName || 'Standard Airframe'})</span>
              <span class="mono">+${(result.traitBonus || 0).toLocaleString()}</span>
            </div>
            <div class="score-row">
              <span>Flight Time (${formatTimer(result.elapsed)}${result.penaltySeconds ? ` incl. +${result.penaltySeconds}s chkpt` : ''} · Scaled Gold ${result.goldTime}s / Par ${result.parTime}s · ${result.speedClass || 'STD'} ×${(result.parScaleFactor || 1).toFixed(2)})${result.landingBonus ? ' + Touchdown' : ''}</span>
              <span class="mono">+${(result.timeBonus + (result.landingBonus || 0)).toLocaleString()}</span>
            </div>
            <div class="score-row">
              <span>Weather Multiplier (${result.weatherName})</span>
              <span class="mono">× ${result.weatherMultiplier.toFixed(2)}</span>
            </div>
            <div class="score-row total-row">
              <span>TOTAL MISSION SCORE</span>
              <span class="mono total-score">${result.totalScore.toLocaleString()}</span>
            </div>
          </div>

          ${featsHtml}

          <div class="results-actions">
            ${!result.success ? `<button class="btn-launch" id="btn-checkpoint-retry">CHECKPOINT RETRY [B] (+5s)</button>` : `<button class="btn-launch" id="btn-next-mission">NEXT MISSION ▶</button>`}
            <button class="btn-secondary" id="btn-retry-mission">FLY AGAIN [R]</button>
            <button class="btn-secondary" id="btn-results-logbook">LOGBOOK</button>
            <button class="btn-secondary" id="btn-results-menu">ATLAS MENU</button>
          </div>
        </div>
      </div>
    `;

    this.container.querySelector('#btn-next-mission')?.addEventListener('click', () => {
      this.callbacks.onNextMission?.();
    });
    this.container.querySelector('#btn-checkpoint-retry')?.addEventListener('click', () => {
      this.callbacks.onCheckpointRetry?.();
    });
    this.container.querySelector('#btn-retry-mission')?.addEventListener('click', () => {
      this.callbacks.onRetry?.();
    });
    this.container.querySelector('#btn-results-logbook')?.addEventListener('click', () => {
      this.callbacks.onOpenLogbook?.();
    });
    this.container.querySelector('#btn-results-menu')?.addEventListener('click', () => {
      this.callbacks.onReturnMenu?.();
    });
  }
}
