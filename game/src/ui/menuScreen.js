import { AIRCRAFT, getAircraftById } from '../data/aircraft.js';
import { ATLAS_STATS } from '../data/atlasStats.js';
import { getContractById } from '../data/contracts.js';
import { MAPS } from '../data/maps/index.js';
import { getMissionsForMap, MISSIONS } from '../data/missions/index.js';
import { WEATHERS } from '../data/weather.js';
import { renderAircraftPreview } from '../render/aircraftRenderer.js';

/**
 * Atlas of Wings Main Menu / Mission & Hangar Select UI Controller.
 * Prominently showcases: 6 MAPS - 24 MISSIONS - 8 AIRCRAFT - 5 WEATHERS,
 * interactive map cards, mission cards, weather presets, and an 8-aircraft
 * hangar with live 3D preview and high-contrast stat bars.
 */
export class MenuScreen {
  constructor(container, callbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.selectedMapId = MAPS[0].id;
    this.selectedMissionId = MISSIONS[0].id;
    this.selectedAircraftId = AIRCRAFT[0].id;
    this.selectedWeatherId = WEATHERS[0].id;
    this.previewCanvas = null;
    this.previewCtx = null;
  }

  setSelection({ mapId, missionId, aircraftId, weatherId }) {
    if (mapId) this.selectedMapId = mapId;
    if (missionId) this.selectedMissionId = missionId;
    if (aircraftId) this.selectedAircraftId = aircraftId;
    if (weatherId) this.selectedWeatherId = weatherId;
  }

  getSelection() {
    return {
      mapId: this.selectedMapId,
      missionId: this.selectedMissionId,
      aircraftId: this.selectedAircraftId,
      weatherId: this.selectedWeatherId,
    };
  }

  render(career, previewTime = 0.6) {
    const mapMissions = getMissionsForMap(this.selectedMapId);
    if (!mapMissions.some((m) => m.id === this.selectedMissionId)) {
      this.selectedMissionId = mapMissions[0].id;
    }

    const activeMission = mapMissions.find((m) => m.id === this.selectedMissionId) || mapMissions[0];
    const activeAircraft = getAircraftById(this.selectedAircraftId);
    const totalStars = career.getTotalStars();
    const maxStars = career.getMaxStars();
    const featsUnlocked = career.getUnlockedFeatCount();
    const featsTotal = career.getTotalFeatCount();
    const rank = career.getRank();

    const mapCardsHtml = MAPS.map((m) => {
      const mList = getMissionsForMap(m.id);
      const mapRings = mList.reduce((sum, ms) => sum + ms.rings.length, 0);
      const siteCount = (m.runway ? 1 : 0) + (m.summitPad ? 1 : 0);
      let mStars = 0;
      for (const ms of mList) mStars += career.getMissionRecord(ms.id)?.stars || 0;
      const isSelected = m.id === this.selectedMapId;
      const swatches = m.palette.swatch
        .map((c) => `<span class="swatch-seg" style="background:${c}"></span>`)
        .join('');
      return `
        <button class="map-card ${isSelected ? 'selected' : ''}" data-map-id="${m.id}">
          <div class="map-swatch">${swatches}</div>
          <div class="map-card-head">
            <span class="map-name">${m.name}</span>
            <span class="map-stars">★ ${mStars}/${mList.length * 3}</span>
          </div>
          <div class="map-meta">${m.region} · ${mapRings} Rings · ${siteCount} Sites</div>
        </button>
      `;
    }).join('');

    const missionCardsHtml = mapMissions
      .map((ms) => {
        const rec = career.getMissionRecord(ms.id);
        const contract = getContractById(ms.contractKind);
        const stars = rec?.stars || 0;
        const starStr = '★'.repeat(stars) + '☆'.repeat(3 - stars);
        const isSelected = ms.id === this.selectedMissionId;
        return `
          <button class="mission-card ${isSelected ? 'selected' : ''}" data-mission-id="${ms.id}">
            <div class="mission-top">
              <span class="mission-num">#${String(ms.number).padStart(2, '0')}</span>
              <span class="mission-title">${ms.title}</span>
              <span class="mission-stars ${stars > 0 ? 'lit' : ''}">${starStr}</span>
            </div>
            <div class="mission-sub">
              <span class="cat-badge" style="color:${contract.color};border-color:${contract.color}44">${contract.badge}</span>
              <span class="par-time">PAR ${ms.parTime}s · ${ms.rings.length} RINGS${ms.requireLanding ? ' + LAND' : ''}</span>
            </div>
          </button>
        `;
      })
      .join('');

    const weatherHtml = WEATHERS.map((w) => {
      const isSelected = w.id === this.selectedWeatherId;
      const gust = w.forecast?.gustKts || 10;
      return `
        <button class="weather-pill ${isSelected ? 'selected' : ''}" data-weather-id="${w.id}" title="${w.description}">
          <span class="w-name">${w.shortName}</span>
          <span class="w-mult">${w.scoreMultiplier.toFixed(2)}x · +${gust}KT</span>
        </button>
      `;
    }).join('');

    const aircraftTabsHtml = AIRCRAFT.map((ac) => {
      const isSelected = ac.id === this.selectedAircraftId;
      return `
        <button class="ac-pill ${isSelected ? 'selected' : ''}" data-aircraft-id="${ac.id}">
          <span class="ac-class">${ac.classLabel}</span>
          <span class="ac-short">${ac.name.split(' ')[0]}</span>
        </button>
      `;
    }).join('');

    const statBar = (label, val, color) => `
      <div class="stat-row">
        <span class="stat-label">${label}</span>
        <div class="stat-track">
          <div class="stat-fill" style="width:${val}%;background:${color}"></div>
        </div>
        <span class="stat-val">${val}</span>
      </div>
    `;

    this.container.innerHTML = `
      <div class="atlas-menu">
        <header class="atlas-header">
          <div class="brand-block">
            <h1 class="atlas-title">ATLAS OF WINGS</h1>
            <div class="content-counts-bar">
              <span>${ATLAS_STATS.maps} MAPS</span><span class="sep">-</span>
              <span>${ATLAS_STATS.missions} MISSIONS</span><span class="sep">-</span>
              <span>${ATLAS_STATS.ringGates} RINGS</span><span class="sep">-</span>
              <span>${ATLAS_STATS.landingSites} SITES</span><span class="sep">-</span>
              <span>${ATLAS_STATS.aircraft} AIRCRAFT</span><span class="sep">-</span>
              <span>${ATLAS_STATS.contracts} CONTRACTS</span><span class="sep">-</span>
              <span>${ATLAS_STATS.weathers} WEATHERS</span><span class="sep">-</span>
              <span>${ATLAS_STATS.feats} FEATS</span>
            </div>
          </div>
          <div class="header-actions">
            <button class="btn-secondary" id="btn-open-logbook">
              LOGBOOK · ★ ${totalStars}/${maxStars} · ${featsUnlocked}/${featsTotal} FEATS
            </button>
            <button class="btn-secondary" id="btn-open-help">CONTROLS</button>
            <button class="btn-launch" id="btn-launch-flight">LAUNCH FLIGHT ▶</button>
          </div>
        </header>

        <div class="atlas-grid">
          <section class="atlas-panel panel-maps">
            <div class="panel-heading">
              <span>WORLD ATLAS</span>
              <span class="panel-count">${ATLAS_STATS.maps} MAPS · ${ATLAS_STATS.landingSites} LANDING SITES</span>
            </div>
            <div class="map-cards-grid">${mapCardsHtml}</div>
          </section>

          <section class="atlas-panel panel-missions">
            <div class="panel-heading">
              <span>MISSIONS · ${MAPS.find((m) => m.id === this.selectedMapId)?.name.toUpperCase()}</span>
              <span class="panel-count">${ATLAS_STATS.missions} MISSIONS · ${ATLAS_STATS.contracts} CONTRACTS</span>
            </div>
            <div class="mission-list">${missionCardsHtml}</div>
            <div class="mission-brief">${activeMission.briefing}</div>

            <div class="panel-heading sub-heading">
              <span>WEATHER & WIND-SHEAR FORECAST</span>
              <span class="panel-count">${ATLAS_STATS.weathers} WEATHERS</span>
            </div>
            <div class="weather-row">${weatherHtml}</div>
          </section>

          <section class="atlas-panel panel-hangar">
            <div class="panel-heading">
              <span>AIRCRAFT HANGAR</span>
              <span class="panel-count">${ATLAS_STATS.aircraft} AIRCRAFT</span>
            </div>
            <div class="aircraft-grid">${aircraftTabsHtml}</div>
            <div class="hangar-showcase">
              <canvas id="hangar-preview-canvas" width="320" height="100"></canvas>
              <div class="ac-detail-head">
                <div>
                  <div class="ac-detail-name">${activeAircraft.name}</div>
                  <div class="ac-detail-role">${activeAircraft.classLabel}${activeAircraft.waterCapable ? ' · Water Landing' : ''}</div>
                </div>
                <span class="engine-tag">${activeAircraft.engineType.toUpperCase()}</span>
              </div>
              <div class="ac-trait-box">
                <span class="trait-badge">${activeAircraft.trait?.badge || 'TRAIT'}</span>
                <span class="trait-desc"><strong>${activeAircraft.trait?.name || ''}:</strong> ${activeAircraft.trait?.description || activeAircraft.tagline}</span>
              </div>
              <div class="stat-bars">
                ${statBar('SPEED', activeAircraft.stats.speed, '#38bdf8')}
                ${statBar('AGILITY', activeAircraft.stats.agility, '#fbbf24')}
                ${statBar('STALL SAFETY', activeAircraft.stats.stallSafety, '#34d399')}
                ${statBar('CLIMB', activeAircraft.stats.climb, '#fb923c')}
              </div>
            </div>
          </section>
        </div>
      </div>
    `;

    this.previewCanvas = this.container.querySelector('#hangar-preview-canvas');
    this.previewCtx = this.previewCanvas ? this.previewCanvas.getContext('2d') : null;
    this.renderPreview(previewTime);
    this.bindEvents(career);
  }

  renderPreview(time) {
    if (!this.previewCtx || !this.previewCanvas) return;
    const ac = getAircraftById(this.selectedAircraftId);
    renderAircraftPreview(
      this.previewCtx,
      this.previewCanvas.width,
      this.previewCanvas.height,
      ac,
      time
    );
  }

  bindEvents(career) {
    this.container.querySelectorAll('[data-map-id]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedMapId = el.dataset.mapId;
        const firstMission = getMissionsForMap(this.selectedMapId)[0];
        if (firstMission) {
          this.selectedMissionId = firstMission.id;
          this.selectedAircraftId = firstMission.recommendedAircraft;
          this.selectedWeatherId = firstMission.defaultWeather;
        }
        this.callbacks.onSelectionChange?.(this.getSelection());
        this.render(career);
      });
    });

    this.container.querySelectorAll('[data-mission-id]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedMissionId = el.dataset.missionId;
        const ms = MISSIONS.find((m) => m.id === this.selectedMissionId);
        if (ms) {
          this.selectedAircraftId = ms.recommendedAircraft;
          this.selectedWeatherId = ms.defaultWeather;
        }
        this.callbacks.onSelectionChange?.(this.getSelection());
        this.render(career);
      });
    });

    this.container.querySelectorAll('[data-weather-id]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedWeatherId = el.dataset.weatherId;
        this.callbacks.onSelectionChange?.(this.getSelection());
        this.render(career);
      });
    });

    this.container.querySelectorAll('[data-aircraft-id]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedAircraftId = el.dataset.aircraftId;
        this.callbacks.onSelectionChange?.(this.getSelection());
        this.render(career);
      });
    });

    this.container.querySelector('#btn-launch-flight')?.addEventListener('click', () => {
      this.callbacks.onLaunch?.(this.getSelection());
    });

    this.container.querySelector('#btn-open-logbook')?.addEventListener('click', () => {
      this.callbacks.onOpenLogbook?.();
    });

    this.container.querySelector('#btn-open-help')?.addEventListener('click', () => {
      this.callbacks.onOpenHelp?.();
    });
  }
}
