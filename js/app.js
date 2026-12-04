// Singleton aplikasi: dipakai semua layar (hindari import melingkar).
import { AudioEngine } from './audio.js';
import { settings } from './settings.js';

export const app = {
  canvas: null,
  ctx: null,
  settings,
  audio: new AudioEngine(settings),
  songs: [],
  screens: {},
  current: null,
  isTouch: false,
  fps: 0,
  _fade: { a: 0, state: 'idle', next: null, params: null },

  /** Pindah layar dengan transisi fade. */
  go(name, params, instant = false) {
    const f = this._fade;
    if (instant || !this.current) { this._swap(name, params); return; }
    if (f.state === 'out') return;
    f.state = 'out'; f.next = name; f.params = params;
  },
  _swap(name, params) {
    if (this.current && this.current.leave) this.current.leave();
    this.current = this.screens[name];
    this.currentName = name;
    if (this.current.enter) this.current.enter(params || {});
  },
  updateFade(dt) {
    const f = this._fade;
    if (f.state === 'out') {
      f.a = Math.min(1, f.a + dt / 0.16);
      if (f.a >= 1) { this._swap(f.next, f.params); f.state = 'in'; }
    } else if (f.state === 'in') {
      f.a = Math.max(0, f.a - dt / 0.2);
      if (f.a <= 0) f.state = 'idle';
    }
  },
};
