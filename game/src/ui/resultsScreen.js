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

    this.container.innerHTML = `
      <div class="results-overlay">
        <div class="results-card ${result.success ? 'success' : 'failure'}">
          <div class="results-head">
            <div>
              <div class="results-kicker">${result.mapName.toUpperCase()} · ${result.missionCategory.toUpperCase()}</div>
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
              <span>Flight Time (${formatTimer(result.elapsed)} · Gold ${result.goldTime}s)</span>
              <span class="mono">+${result.timeBonus.toLocaleString()}</span>
            </div>
            <div class="score-row">
              <span>Touchdown / Landing Bonus</span>
              <span class="mono">+${result.landingBonus.toLocaleString()}</span>
            </div>
            <div class="score-row">
              <span>Weather Difficulty Multiplier (${result.weatherName})</span>
              <span class="mono">× ${result.weatherMultiplier.toFixed(2)}</span>
            </div>
            <div class="score-row total-row">
              <span>TOTAL MISSION SCORE</span>
              <span class="mono total-score">${result.totalScore.toLocaleString()}</span>
            </div>
          </div>

          <div class="results-actions">
            <button class="btn-launch" id="btn-next-mission">NEXT MISSION ▶</button>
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
