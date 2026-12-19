import { clamp } from './math3d.js';

/**
 * Unified keyboard + mouse yoke input manager.
 * Keyboard: Arrows or WASD for pitch/roll, Shift/Ctrl (or R/F, +/-) for throttle,
 * Q/E for rudder yaw, C for camera toggle, P/Esc for pause, H for help, M for mouse yoke.
 */
export class FlightInput {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.keys = new Set();
    this.mouseYokeEnabled = false;
    this.mouseActive = false;
    this.mouseNormX = 0;
    this.mouseNormY = 0;
    this.mouseDragging = false;

    this._onKeyDown = (e) => this.handleKeyDown(e);
    this._onKeyUp = (e) => this.handleKeyUp(e);
    this._onMouseMove = (e) => this.handleMouseMove(e);
    this._onMouseDown = (e) => this.handleMouseDown(e);
    this._onMouseUp = () => { this.mouseDragging = false; };
    this._onWheel = (e) => this.handleWheel(e);
    this._onBlur = () => { this.keys.clear(); this.mouseDragging = false; };
    this._wheelThrottle = 0;

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
      window.addEventListener('mouseup', this._onMouseUp);
    }
    if (canvas) {
      canvas.addEventListener('mousemove', this._onMouseMove);
      canvas.addEventListener('mousedown', this._onMouseDown);
      canvas.addEventListener('wheel', this._onWheel, { passive: true });
    }
  }

  handleKeyDown(e) {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);

    if (e.repeat) return;
    if (code === 'KeyC') this.callbacks.onToggleCamera?.();
    if (code === 'KeyP' || code === 'Escape') this.callbacks.onTogglePause?.();
    if (code === 'KeyH') this.callbacks.onToggleHelp?.();
    if (code === 'KeyR') this.callbacks.onRestart?.();
    if (code === 'KeyB') this.callbacks.onCheckpointRetry?.();
    if (code === 'KeyM') {
      this.mouseYokeEnabled = !this.mouseYokeEnabled;
      this.callbacks.onMouseToggle?.(this.mouseYokeEnabled);
    }
  }

  handleKeyUp(e) {
    this.keys.delete(e.code);
  }

  handleMouseDown(e) {
    if (e.button === 0) {
      this.mouseDragging = true;
      this.mouseActive = true;
      this.updateMouseCoords(e);
      this.callbacks.onUserGesture?.();
    }
  }

  handleMouseMove(e) {
    this.mouseActive = true;
    this.updateMouseCoords(e);
  }

  handleWheel(e) {
    this._wheelThrottle += e.deltaY < 0 ? 0.14 : -0.14;
  }

  updateMouseCoords(e) {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    // Deadzone around center so cursor resting gently doesn't drift
    this.mouseNormX = Math.abs(nx) < 0.06 ? 0 : clamp(nx, -1, 1);
    this.mouseNormY = Math.abs(ny) < 0.06 ? 0 : clamp(ny, -1, 1);
  }

  /** Returns normalized flight control axes for the current frame. */
  sample() {
    let roll = 0;
    let pitch = 0;
    let yaw = 0;
    let throttleDelta = 0;

    // Roll: A/D or Left/Right arrows
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) roll -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) roll += 1;

    // Pitch: Down/S pulls nose UP (stick back), Up/W pitches nose DOWN (stick forward)
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) pitch += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) pitch -= 1;

    // Rudder yaw: Q/E
    if (this.keys.has('KeyQ')) yaw -= 1;
    if (this.keys.has('KeyE')) yaw += 1;

    // Throttle: Shift / Equal / Space up, Control / Minus / KeyX down
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Equal')) {
      throttleDelta += 1;
    }
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('Minus') || this.keys.has('KeyX')) {
      throttleDelta -= 1;
    }

    if (Math.abs(this._wheelThrottle) > 0.001) {
      throttleDelta += clamp(this._wheelThrottle * 4, -1.5, 1.5);
      this._wheelThrottle = 0;
    }

    // Mouse steering active when toggled (M) or while dragging on canvas
    if ((this.mouseYokeEnabled || this.mouseDragging) && this.mouseActive) {
      if (roll === 0) roll = clamp(this.mouseNormX * 1.15, -1, 1);
      if (pitch === 0) pitch = clamp(this.mouseNormY * 1.05, -1, 1);
    }

    return {
      roll: clamp(roll, -1, 1),
      pitch: clamp(pitch, -1, 1),
      yaw: clamp(yaw, -1, 1),
      throttleDelta: clamp(throttleDelta, -1.5, 1.5),
      mouseSteering: this.mouseYokeEnabled || this.mouseDragging,
      mouseX: this.mouseNormX,
      mouseY: this.mouseNormY,
    };
  }
}
