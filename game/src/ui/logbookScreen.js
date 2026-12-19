import { formatTimer } from '../render/hudRenderer.js';

/**
 * Pilot Logbook Screen: displays career rank, total stars & medals,
 * total flight time, rings cleared, regional mastery across all 6 maps,
 * and recent sortie log entries stored in-memory.
 */
export class LogbookScreen {
  constructor(container, callbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  render(career) {
    const rank = career.getRank();
    const stars = career.getTotalStars();
    const maxStars = career.getMaxStars();
    const medals = career.getMedalCounts();
    const mastery = career.getMapMastery();

    const masteryHtml = mastery
      .map((m) => {
        const pct = Math.round((m.stars / m.maxStars) * 100);
        return `
          <div class="mastery-row">
            <div class="mastery-head">
              <span>${m.mapName}</span>
              <span>${m.completed}/${m.totalMissions} Missions · ★ ${m.stars}/${m.maxStars}</span>
            </div>
            <div class="stat-track">
              <div class="stat-fill" style="width:${pct}%;background:#fbbf24"></div>
            </div>
          </div>
        `;
      })
      .join('');

    const logsHtml =
      career.logEntries.length === 0
        ? `<div class="log-empty">No flights logged yet. Launch any mission from the Atlas to record your sorties!</div>`
        : career.logEntries
            .slice(0, 8)
            .map(
              (entry) => `
          <div class="log-entry ${entry.success ? 'ok' : 'fail'}">
            <span class="log-mission">${entry.missionTitle}</span>
            <span class="log-meta">${entry.mapName} · ${entry.aircraftName} · ${entry.weatherName}</span>
            <span class="log-score">${entry.success ? `${entry.medal} · ${entry.score.toLocaleString()}` : 'CRASHED'} (${formatTimer(entry.elapsed)})</span>
          </div>
        `
            )
            .join('');

    this.container.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card logbook-card">
          <div class="modal-header">
            <div>
              <h2>PILOT LOGBOOK</h2>
              <div class="modal-sub">RANK ${rank.insignia} · ${rank.title.toUpperCase()}</div>
            </div>
            <button class="btn-secondary" id="btn-close-logbook">BACK TO ATLAS</button>
          </div>

          <div class="logbook-kpis">
            <div class="kpi-box">
              <div class="kpi-label">ATLAS STARS</div>
              <div class="kpi-val gold">★ ${stars} / ${maxStars}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">MEDALS</div>
              <div class="kpi-val cyan">ACE ${medals.ACE} · G ${medals.GOLD} · S ${medals.SILVER} · B ${medals.BRONZE}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">RINGS CLEARED</div>
              <div class="kpi-val green">${career.totalRingsCleared}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">FLIGHT TIME</div>
              <div class="kpi-val">${formatTimer(career.totalFlightSeconds)}</div>
            </div>
          </div>

          <div class="logbook-cols">
            <div class="logbook-col">
              <h3>REGIONAL MASTERY (6 MAPS)</h3>
              <div class="mastery-list">${masteryHtml}</div>
            </div>
            <div class="logbook-col">
              <h3>RECENT FLIGHT SORTIES</h3>
              <div class="log-list">${logsHtml}</div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.container.querySelector('#btn-close-logbook')?.addEventListener('click', () => {
      this.callbacks.onClose?.();
    });
  }
}
