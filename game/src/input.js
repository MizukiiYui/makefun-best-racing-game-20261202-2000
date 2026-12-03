// Keyboard + mouse input: held keys for driving, edge-triggered presses
// for menu actions, and click positions for the canvas buttons.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressedQueue = [];
    this.clickQueue = [];
    this.onKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.pressedQueue.push(e.key);
      this.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    };
    this.onKeyUp = (e) => {
      this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    };
    this.onClick = (e) => {
      const r = canvas.getBoundingClientRect();
      this.clickQueue.push({ x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) });
    };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('click', this.onClick);
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  /** Drain edge-triggered key presses since the last call. */
  takePressed() {
    const q = this.pressedQueue;
    this.pressedQueue = [];
    return q;
  }

  takeClicks() {
    const q = this.clickQueue;
    this.clickQueue = [];
    return q;
  }

  /** Driving input from held keys: throttle/brake 0..1, steer -1..1. */
  drive() {
    const throttle = this.down('ArrowUp', 'w') ? 1 : 0;
    const brake = this.down('ArrowDown', 's') ? 1 : 0;
    const steer = (this.down('ArrowLeft', 'a') ? -1 : 0) + (this.down('ArrowRight', 'd') ? 1 : 0);
    return { throttle, brake, steer };
  }
}
