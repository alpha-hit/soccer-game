// Golden Boot Derby — keyboard input with edge detection. The game polls
// held keys every frame and asks "was this just pressed?" for actions, so a
// tap of Space shoots exactly once.

const KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  shoot: ['Space'],
  pass: ['KeyX'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  pause: ['KeyP', 'Escape'],
  mute: ['KeyM'],
  restart: ['KeyR'],
  confirm: ['Enter', 'Space'],
  diffUp: ['ArrowUp', 'KeyW'],
  diffDown: ['ArrowDown', 'KeyS'],
};

export class Input {
  constructor() {
    this.held = new Set();
    this.pressed = new Set();
    this.anyKey = false;
    this.onKeyDown = (e) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
      this.anyKey = true;
    };
    this.onKeyUp = (e) => this.held.delete(e.code);
    this.onBlur = () => { this.held.clear(); };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  is(action) {
    return KEYS[action].some((code) => this.held.has(code));
  }

  wasPressed(action) {
    return KEYS[action].some((code) => this.pressed.has(code));
  }

  axis() {
    const x = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0);
    const y = (this.is('down') ? 1 : 0) - (this.is('up') ? 1 : 0);
    const len = Math.hypot(x, y) || 1;
    return { x: x / len, y: y / len, active: x !== 0 || y !== 0 };
  }

  endFrame() {
    this.pressed.clear();
    this.anyKey = false;
  }

  destroy() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
