/**
 * Pause Menu and Flight Controls / Help Overlay UI.
 */
export function renderPauseOverlay(container, callbacks, muted) {
  container.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card pause-card">
        <h2>FLIGHT PAUSED</h2>
        <p class="modal-sub">Resume flight, adjust audio, or return to the World Atlas.</p>
        <div class="pause-actions">
          <button class="btn-launch" id="btn-resume">RESUME FLIGHT [P]</button>
          <button class="btn-secondary" id="btn-pause-checkpoint">RETRY LAST RING CHECKPOINT [B] (+5s)</button>
          <button class="btn-secondary" id="btn-pause-restart">RESTART MISSION [R]</button>
          <button class="btn-secondary" id="btn-pause-help">CONTROLS & HELP [H]</button>
          <button class="btn-secondary" id="btn-pause-mute">${muted ? 'UNMUTE AUDIO' : 'MUTE AUDIO'}</button>
          <button class="btn-secondary" id="btn-pause-menu">RETURN TO ATLAS MENU</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-resume')?.addEventListener('click', () => callbacks.onResume?.());
  container.querySelector('#btn-pause-checkpoint')?.addEventListener('click', () => callbacks.onCheckpointRetry?.());
  container.querySelector('#btn-pause-restart')?.addEventListener('click', () => callbacks.onRestart?.());
  container.querySelector('#btn-pause-help')?.addEventListener('click', () => callbacks.onHelp?.());
  container.querySelector('#btn-pause-mute')?.addEventListener('click', () => callbacks.onToggleMute?.());
  container.querySelector('#btn-pause-menu')?.addEventListener('click', () => callbacks.onMenu?.());
}

export function renderHelpOverlay(container, callbacks) {
  container.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card help-card">
        <div class="modal-header">
          <div>
            <h2>FLIGHT CONTROLS & PILOT BRIEFING</h2>
            <div class="modal-sub">Keyboard + Mouse Yoke Steering · 6 Maps · 24 Missions · 8 Aircraft · 5 Weathers</div>
          </div>
          <button class="btn-launch" id="btn-close-help">CLOSE [H]</button>
        </div>

        <div class="help-grid">
          <div class="help-section">
            <h3>PRIMARY FLIGHT CONTROLS</h3>
            <div class="key-row"><kbd>← / →</kbd> or <kbd>A / D</kbd><span>Roll Left / Right (Bank to Turn)</span></div>
            <div class="key-row"><kbd>↓ / ↑</kbd> or <kbd>S / W</kbd><span>Pitch Nose Up (Pull) / Nose Down (Push)</span></div>
            <div class="key-row"><kbd>Shift / Ctrl</kbd> or <kbd>Wheel</kbd><span>Increase / Decrease Engine Throttle</span></div>
            <div class="key-row"><kbd>Q / E</kbd><span>Rudder Yaw Left / Right (Crosswind Crab)</span></div>
            <div class="key-row"><kbd>Mouse Drag</kbd> or <kbd>M</kbd><span>Mouse Yoke Steering (Hold Click or Toggle M)</span></div>
          </div>

          <div class="help-section">
            <h3>AVIONICS & VIEWS</h3>
            <div class="key-row"><kbd>C</kbd><span>Toggle Chase View / Cockpit View</span></div>
            <div class="key-row"><kbd>P</kbd> or <kbd>Esc</kbd><span>Pause Flight</span></div>
            <div class="key-row"><kbd>B</kbd><span>Checkpoint Retry — Return to Last Ring (+5s)</span></div>
            <div class="key-row"><kbd>R</kbd><span>Instant Mission Restart</span></div>
            <div class="key-row"><kbd>H</kbd><span>Open / Close Flight Controls Help</span></div>
          </div>
        </div>

        <div class="help-tips">
          <strong>LANDING & WEATHER TIPS:</strong>
          Keep airspeed above the red stall arc on the Airspeed Gauge. For Runway & Summit Landings,
          fly through all approach rings, reduce throttle below 30%, level your wings, and touch down smoothly.
          Only the <strong>Albatross W-8 Seaplane</strong> can land safely on water.
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-close-help')?.addEventListener('click', () => callbacks.onClose?.());
}
