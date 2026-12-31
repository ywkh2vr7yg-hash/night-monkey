// One set of intentions. Keys, the on-screen stick, drag-to-look and headset
// thumbsticks all write into the same fields, and the game reads only those.

export const hasTouchScreen = () => window.matchMedia('(any-pointer: coarse)').matches;

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'Enter', 'Escape', 'KeyP', 'KeyM', 'KeyR'
]);

const clamp = (value) => Math.max(-1, Math.min(1, value));

export class GameInput {
  constructor({ canvas, onAction, onPause, onToggleMute, onRestart }) {
    this.held = new Set();
    this.look = { x: 0, y: 0 };
    this.stickX = 0;
    this.stickY = 0;
    this.xrForward = 0;
    this.xrStrafe = 0;
    this.dragId = null;
    this.stickId = null;
    this.lastX = 0;
    this.lastY = 0;
    this.touch = hasTouchScreen();

    this.onKeyDown = (event) => {
      if (!GAME_KEYS.has(event.code)) return;
      event.preventDefault();
      if (event.repeat) return;
      this.held.add(event.code);

      if (event.code === 'Space' || event.code === 'Enter') onAction?.();
      else if (event.code === 'Escape' || event.code === 'KeyP') onPause?.();
      else if (event.code === 'KeyM') onToggleMute?.();
      else if (event.code === 'KeyR') onRestart?.();
    };
    this.onKeyUp = (event) => this.held.delete(event.code);
    // A page that loses the keyboard never hears the keyup.
    this.onBlur = () => this.held.clear();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    // Drag anywhere on the canvas to look around — one finger or a mouse.
    this.onPointerDown = (event) => {
      if (this.dragId !== null) return;
      this.dragId = event.pointerId;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {}
    };
    this.onPointerMove = (event) => {
      if (event.pointerId !== this.dragId) return;
      // A mouse moves far fewer pixels for the same turn as a thumb.
      const scale = event.pointerType === 'mouse' ? 0.0032 : 0.0056;
      this.look.x += (event.clientX - this.lastX) * scale;
      this.look.y += (event.clientY - this.lastY) * scale;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    };
    this.onPointerUp = (event) => {
      if (event.pointerId === this.dragId) this.dragId = null;
    };

    this.canvas = canvas;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);

    if (this.touch) this.buildStick();
  }

  buildStick() {
    const hud = document.getElementById('hud');
    const base = document.createElement('div');
    base.className = 'nm-stick';
    const knob = document.createElement('div');
    knob.className = 'nm-stick-knob';
    base.appendChild(knob);
    hud.appendChild(base);

    this.stickEl = base;
    this.stickKnob = knob;

    this.onStickDown = (event) => {
      event.preventDefault();
      this.stickId = event.pointerId;
      try {
        base.setPointerCapture(event.pointerId);
      } catch {}
      this.moveStick(event);
    };
    this.onStickMove = (event) => {
      if (event.pointerId === this.stickId) this.moveStick(event);
    };
    this.onStickUp = (event) => {
      if (event.pointerId !== this.stickId) return;
      this.stickId = null;
      this.stickX = 0;
      this.stickY = 0;
      knob.style.transform = 'translate(0px, 0px)';
    };

    base.addEventListener('pointerdown', this.onStickDown);
    base.addEventListener('pointermove', this.onStickMove);
    base.addEventListener('pointerup', this.onStickUp);
    base.addEventListener('pointercancel', this.onStickUp);
  }

  moveStick(event) {
    const rect = this.stickEl.getBoundingClientRect();
    const max = rect.width * 0.34;
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);
    const distance = Math.hypot(dx, dy);
    if (distance > max) {
      dx = (dx / distance) * max;
      dy = (dy / distance) * max;
    }
    this.stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.stickX = dx / max;
    this.stickY = -dy / max;
  }

  has(...codes) {
    for (const code of codes) if (this.held.has(code)) return true;
    return false;
  }

  get forward() {
    const keys = (this.has('KeyW', 'ArrowUp') ? 1 : 0) - (this.has('KeyS', 'ArrowDown') ? 1 : 0);
    return clamp(keys + (this.touch ? this.stickY : 0) + this.xrForward);
  }

  get strafe() {
    const keys = (this.has('KeyD') ? 1 : 0) - (this.has('KeyA') ? 1 : 0);
    return clamp(keys + (this.touch ? this.stickX : 0) + this.xrStrafe);
  }

  /// Keyboard turning, so the game is playable without a mouse.
  get turn() {
    return (this.has('ArrowRight') ? 1 : 0) - (this.has('ArrowLeft') ? 1 : 0);
  }

  /// Reads the headset's thumbsticks. Called only while a session is running.
  pollXR(renderer) {
    this.xrForward = 0;
    this.xrStrafe = 0;
    const session = renderer.xr.getSession();
    if (!session) return;

    for (const source of session.inputSources) {
      const pad = source.gamepad;
      if (!pad || !pad.axes || pad.axes.length < 4) continue;
      const ax = Number.isFinite(pad.axes[2]) ? pad.axes[2] : 0;
      const ay = Number.isFinite(pad.axes[3]) ? pad.axes[3] : 0;
      if (Math.abs(ax) > 0.15) this.xrStrafe += ax;
      if (Math.abs(ay) > 0.15) this.xrForward += -ay;
    }
    this.xrForward = clamp(this.xrForward);
    this.xrStrafe = clamp(this.xrStrafe);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);

    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);

    this.stickEl?.remove();
  }
}
