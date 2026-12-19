import { getAircraftById } from './data/aircraft.js';
import { getMapById } from './data/maps/index.js';
import { getMissionById, getNextMission } from './data/missions/index.js';
import { getWeatherById } from './data/weather.js';
import { FlightAudio } from './engine/audio.js';
import { FlightCamera } from './engine/camera.js';
import { PilotCareer } from './engine/career.js';
import { createFlightState, stepFlightPhysics } from './engine/flightPhysics.js';
import { FlightInput } from './engine/input.js';
import { MissionRunner } from './engine/missionRunner.js';
import { TerrainField } from './engine/terrainField.js';
import { renderFlightScene } from './render/sceneRenderer.js';
import { buildShotScene, getRequestedShot } from './shots.js';
import { LogbookScreen } from './ui/logbookScreen.js';
import { MenuScreen } from './ui/menuScreen.js';
import { renderHelpOverlay, renderPauseOverlay } from './ui/overlays.js';
import { ResultsScreen } from './ui/resultsScreen.js';

/**
 * Atlas of Wings Application Bootstrap & Main Loop.
 * Manages state transitions (menu, playing, paused, help, results, logbook),
 * deterministic screenshot scenes (?shot=cover|course|menu|results),
 * canvas resizing, input bindings, WebAudio lifecycle, and 60fps simulation.
 */
class AtlasOfWingsApp {
  constructor() {
    this.canvas = document.getElementById('flight-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.uiRoot = document.getElementById('ui-root');

    this.career = new PilotCareer();
    this.audio = new FlightAudio();
    this.camera = new FlightCamera();

    this.mode = 'menu'; // 'menu' | 'playing' | 'paused' | 'results' | 'logbook'
    this.helpOpen = false;
    this.previousModeBeforeLogbook = 'menu';
    this.frozenShot = null;
    this.lastFrameTime = 0;
    this.clock = 0;

    // Active flight session references
    this.map = null;
    this.mission = null;
    this.aircraft = null;
    this.weather = null;
    this.terrain = null;
    this.flight = null;
    this.missionRunner = null;
    this.lastResult = null;

    this.menuScreen = new MenuScreen(this.uiRoot, {
      onSelectionChange: (sel) => this.loadBackdropForSelection(sel),
      onLaunch: (sel) => {
        this.audio.unlock();
        this.startMission(sel.missionId, sel.aircraftId, sel.weatherId);
      },
      onOpenLogbook: () => this.openLogbook('menu'),
      onOpenHelp: () => this.toggleHelp(true),
    });

    this.logbookScreen = new LogbookScreen(this.uiRoot, {
      onClose: () => this.closeLogbook(),
    });

    this.resultsScreen = new ResultsScreen(this.uiRoot, {
      onNextMission: () => {
        const next = getNextMission(this.mission.id);
        this.menuScreen.setSelection({
          mapId: next.mapId,
          missionId: next.id,
          aircraftId: next.recommendedAircraft,
          weatherId: next.defaultWeather,
        });
        this.startMission(next.id, next.recommendedAircraft, next.defaultWeather);
      },
      onRetry: () => this.startMission(this.mission.id, this.aircraft.id, this.weather.id),
      onCheckpointRetry: () => this.retryFromCheckpoint(),
      onOpenLogbook: () => this.openLogbook('results'),
      onReturnMenu: () => this.openMenu(),
    });

    this.input = new FlightInput(this.canvas, {
      onToggleCamera: () => {
        if (this.mode === 'playing') this.camera.toggleMode();
      },
      onTogglePause: () => {
        if (this.helpOpen) {
          this.toggleHelp(false);
        } else if (this.mode === 'playing') {
          this.pauseFlight();
        } else if (this.mode === 'paused') {
          this.resumeFlight();
        }
      },
      onToggleHelp: () => this.toggleHelp(),
      onRestart: () => {
        if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'results') {
          this.startMission(this.mission.id, this.aircraft.id, this.weather.id);
        }
      },
      onCheckpointRetry: () => {
        if (this.mode === 'playing' || this.mode === 'paused' || (this.mode === 'results' && !this.lastResult?.success)) {
          this.retryFromCheckpoint();
        }
      },
      onUserGesture: () => this.audio.unlock(),
    });

    window.addEventListener('resize', () => this.resizeCanvas());
    this.resizeCanvas();

    // Check deterministic screenshot scene mode (?shot=cover|course|menu|results)
    const requestedShot = getRequestedShot();
    if (requestedShot) {
      this.enterShotMode(requestedShot);
    } else {
      this.openMenu();
      requestAnimationFrame((ts) => this.loop(ts));
    }
  }

  resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 800;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = w;
    this.viewH = h;

    if (this.frozenShot) {
      this.renderFrozenShot();
    }
  }

  enterShotMode(shotName) {
    const scene = buildShotScene(shotName);
    this.frozenShot = scene;
    this.map = scene.map;
    this.mission = scene.mission;
    this.aircraft = scene.aircraft;
    this.weather = scene.weather;
    this.terrain = scene.terrain;
    this.flight = scene.flight;
    this.missionRunner = scene.missionRunner;
    this.camera = scene.camera;
    this.clock = scene.time;
    this.mode = scene.mode;

    if (shotName === 'menu') {
      this.career.seedShowcaseProgress();
      this.menuScreen.setSelection({
        mapId: 'alpine-lakes',
        missionId: 'alpine-lake-circuit',
        aircraftId: 'jet',
        weatherId: 'clear',
      });
      this.menuScreen.render(this.career, 0.35);
    } else if (shotName === 'results') {
      this.lastResult = scene.shotResult;
      this.resultsScreen.render(scene.shotResult);
    } else {
      this.uiRoot.innerHTML = '';
    }

    this.renderFrozenShot();
  }

  renderFrozenShot() {
    if (!this.frozenShot) return;
    renderFlightScene(
      this.ctx,
      this.viewW,
      this.viewH,
      {
        camera: this.camera,
        flight: this.flight,
        terrain: this.terrain,
        missionRunner: this.missionRunner,
        map: this.map,
        aircraft: this.aircraft,
        weather: this.weather,
        time: this.clock,
      },
      this.frozenShot.renderOptions
    );
  }

  loadBackdropForSelection(sel) {
    this.map = getMapById(sel.mapId);
    this.mission = getMissionById(sel.missionId);
    this.aircraft = getAircraftById(sel.aircraftId);
    this.weather = getWeatherById(sel.weatherId);
    this.terrain = new TerrainField(this.map);
    this.missionRunner = new MissionRunner(this.mission, this.map, this.aircraft, this.weather, this.terrain);
    this.flight = createFlightState(this.mission, this.aircraft);
    this.flight.y = Math.max(this.flight.y, this.terrain.getSurfaceHeight(this.flight.x, this.flight.z) + 110);
    this.flight.roll = 0.14;
    this.camera.mode = 'chase';
    this.camera.snapToFlight(this.flight);
  }

  openMenu() {
    this.mode = 'menu';
    this.helpOpen = false;
    this.audio.silenceFlightLoop();
    const sel = this.menuScreen.getSelection();
    this.loadBackdropForSelection(sel);
    this.menuScreen.render(this.career, this.clock);
  }

  startMission(missionId, aircraftId, weatherId) {
    this.mission = getMissionById(missionId);
    this.map = getMapById(this.mission.mapId);
    this.aircraft = getAircraftById(aircraftId || this.mission.recommendedAircraft);
    this.weather = getWeatherById(weatherId || this.mission.defaultWeather);
    this.terrain = new TerrainField(this.map);
    this.missionRunner = new MissionRunner(this.mission, this.map, this.aircraft, this.weather, this.terrain);
    this.flight = createFlightState(this.mission, this.aircraft);

    // Ensure safe starting altitude above local surface
    const minStartY = this.terrain.getSurfaceHeight(this.flight.x, this.flight.z) + 55;
    if (this.flight.y < minStartY) this.flight.y = minStartY;

    this.camera.mode = 'chase';
    this.camera.snapToFlight(this.flight);
    this.lastResult = null;
    this.helpOpen = false;
    this.mode = 'playing';
    this.uiRoot.innerHTML = '';
    this.audio.unlock();
  }

  pauseFlight() {
    this.mode = 'paused';
    this.audio.silenceFlightLoop();
    this.showPauseUI();
  }

  showPauseUI() {
    renderPauseOverlay(
      this.uiRoot,
      {
        onResume: () => this.resumeFlight(),
        onCheckpointRetry: () => this.retryFromCheckpoint(),
        onRestart: () => this.startMission(this.mission.id, this.aircraft.id, this.weather.id),
        onHelp: () => this.toggleHelp(true),
        onToggleMute: () => {
          this.audio.toggleMute();
          this.showPauseUI();
        },
        onMenu: () => this.openMenu(),
      },
      this.audio.muted
    );
  }

  retryFromCheckpoint() {
    if (!this.missionRunner || !this.flight) return;
    if (this.missionRunner.retryCheckpoint(this.flight)) {
      this.camera.snapToFlight(this.flight);
      this.lastResult = null;
      this.helpOpen = false;
      this.mode = 'playing';
      this.uiRoot.innerHTML = '';
      this.audio.unlock();
    }
  }

  resumeFlight() {
    this.mode = 'playing';
    this.helpOpen = false;
    this.uiRoot.innerHTML = '';
    this.audio.unlock();
  }

  toggleHelp(forceState) {
    const next = forceState !== undefined ? forceState : !this.helpOpen;
    this.helpOpen = next;
    if (this.helpOpen) {
      if (this.mode === 'playing') {
        this.mode = 'paused';
        this.audio.silenceFlightLoop();
      }
      renderHelpOverlay(this.uiRoot, {
        onClose: () => this.toggleHelp(false),
      });
    } else if (this.mode === 'menu') {
      this.menuScreen.render(this.career, this.clock);
    } else if (this.mode === 'paused') {
      this.showPauseUI();
    } else if (this.mode === 'results' && this.lastResult) {
      this.resultsScreen.render(this.lastResult);
    } else {
      this.uiRoot.innerHTML = '';
    }
  }

  openLogbook(returnTo) {
    this.previousModeBeforeLogbook = returnTo || 'menu';
    this.mode = 'logbook';
    this.logbookScreen.render(this.career);
  }

  closeLogbook() {
    if (this.previousModeBeforeLogbook === 'results' && this.lastResult) {
      this.mode = 'results';
      this.resultsScreen.render(this.lastResult);
    } else {
      this.openMenu();
    }
  }

  loop(timestamp) {
    const dt = this.lastFrameTime ? Math.min((timestamp - this.lastFrameTime) / 1000, 0.05) : 0.016;
    this.lastFrameTime = timestamp;
    this.clock += dt;

    if (this.mode === 'playing') {
      const controls = this.input.sample();
      stepFlightPhysics(this.flight, controls, this.aircraft, this.weather, this.terrain, dt);
      this.camera.update(this.flight, dt);
      this.audio.updateFlight(this.flight, this.aircraft, this.weather);

      const finishedResult = this.missionRunner.update(this.flight, dt, this.audio);
      if (finishedResult) {
        this.lastResult = finishedResult;
        this.career.recordMissionResult(finishedResult);
        this.mode = 'results';
        this.audio.silenceFlightLoop();
        this.resultsScreen.render(finishedResult);
      }
    } else if (this.mode === 'menu') {
      // Gentle scenic camera drift over selected map & rotating aircraft preview
      this.flight.yaw = (this.mission.start.heading || 0) + Math.sin(this.clock * 0.14) * 0.12;
      this.flight.roll = Math.cos(this.clock * 0.25) * 0.12;
      this.flight.propPhase += dt * 36;
      this.camera.update(this.flight, dt * 0.5);
      if (!this.helpOpen) {
        this.menuScreen.renderPreview(this.clock);
      }
    }

    renderFlightScene(
      this.ctx,
      this.viewW,
      this.viewH,
      {
        camera: this.camera,
        flight: this.flight,
        terrain: this.terrain,
        missionRunner: this.missionRunner,
        map: this.map,
        aircraft: this.aircraft,
        weather: this.weather,
        time: this.clock,
      },
      {
        backdropOnly: this.mode === 'menu' || this.mode === 'logbook',
        showCoverBanner: false,
      }
    );

    requestAnimationFrame((ts) => this.loop(ts));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new AtlasOfWingsApp();
});
