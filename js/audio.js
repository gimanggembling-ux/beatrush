// Mesin audio: Web Audio API untuk timing presisi, SFX sintetis, dan musik menu generatif.
export class AudioEngine {
  constructor(settings) {
    this.s = settings;
    this.ctx = null;
    this.buffers = new Map();
    // state lagu
    this.src = null;
    this.buf = null;
    this.rate = 1;
    this.pos0 = 0;
    this.ctxStart = 0;
    this.paused = true;
    this.ended = false;
    this._menuTimer = null;
    this._menuOn = false;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.songGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.menuGain = this.ctx.createGain();
    this.songGain.connect(this.master);
    this.sfxGain.connect(this.master);
    this.menuGain.connect(this.master);
    this.master.connect(this.ctx.destination);
    this.updateVolumes();
  }

  resume() { if (this.ctx && this.ctx.state !== 'running') return this.ctx.resume(); }

  updateVolumes() {
    if (!this.ctx) return;
    this.songGain.gain.value = this.s.musicVol;
    this.sfxGain.gain.value = this.s.sfxVol;
    this.menuGain.gain.value = this.s.musicVol * 0.35;
  }

  // ---------- Loading ----------
  async loadBuffer(url, onProgress) {
    if (this.buffers.has(url)) return this.buffers.get(url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Gagal memuat ${url} (${res.status})`);
    const total = +res.headers.get('content-length') || 0;
    let data;
    if (res.body && total && onProgress) {
      const reader = res.body.getReader();
      const chunks = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); got += value.length;
        onProgress(Math.min(1, got / total));
      }
      data = new Uint8Array(got);
      let o = 0;
      for (const c of chunks) { data.set(c, o); o += c.length; }
      data = data.buffer;
    } else {
      data = await res.arrayBuffer();
    }
    const buffer = await new Promise((ok, err) => this.ctx.decodeAudioData(data, ok, err));
    onProgress && onProgress(1);
    this.buffers.set(url, buffer);
    return buffer;
  }

  // ---------- Jam lagu ----------
  _ts() {
    const ts = this.ctx.getOutputTimestamp ? this.ctx.getOutputTimestamp() : null;
    return ts && ts.contextTime > 0 && ts.performanceTime > 0 ? ts : null;
  }

  /** Waktu lagu (detik) yang SEDANG TERDENGAR pada waktu performance.now() tertentu. */
  timeAt(perf) {
    if (this.paused || !this.ctx) return this.pos0;
    const ts = this._ts();
    let ctxT;
    if (ts) ctxT = ts.contextTime + (perf - ts.performanceTime) / 1000;
    else ctxT = this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0) + (perf - performance.now()) / 1000;
    return this.pos0 + (ctxT - this.ctxStart) * this.rate;
  }
  time() { return this.timeAt(performance.now()); }

  /** Waktu konteks audio (detik) yang sedang terdengar pada performance.now() tertentu. */
  ctxTimeAt(perf) {
    const ts = this._ts();
    if (ts) return ts.contextTime + (perf - ts.performanceTime) / 1000;
    return this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0) + (perf - performance.now()) / 1000;
  }

  /** Mulai lagu; `lead` = detik hitung mundur nyata sebelum lagu (waktu lagu mulai negatif). */
  startSong(buffer, rate, lead) {
    this.stopSong();
    this.buf = buffer;
    this.rate = rate;
    this.ended = false;
    this._begin(-lead * rate, 0);
  }

  /** pos0 = posisi lagu saat ini; audioFrom = posisi lagu tempat audio mulai diputar. */
  _begin(pos0, audioFrom) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.buf;
    src.playbackRate.value = this.rate;
    src.connect(this.songGain);
    this.ctxStart = ctx.currentTime + 0.06;
    this.pos0 = pos0;
    const when = this.ctxStart + Math.max(0, audioFrom - pos0) / this.rate;
    src.start(when, Math.max(0, audioFrom));
    src.onended = () => { if (this.src === src && !this.paused) this.ended = true; };
    this.src = src;
    this.paused = false;
  }

  pauseSong() {
    if (this.paused || !this.src) return;
    this.pos0 = this.time();
    this.paused = true;
    try { this.src.onended = null; this.src.stop(); } catch { /* sudah berhenti */ }
    this.src.disconnect();
  }

  resumeSong(lead = 0) {
    if (!this.paused || !this.buf) return;
    this._begin(this.pos0 - lead * this.rate, this.pos0);
  }

  stopSong() {
    if (this.src) {
      try { this.src.onended = null; this.src.stop(); } catch { /* */ }
      this.src.disconnect();
    }
    this.src = null; this.paused = true; this.ended = false;
  }

  // ---------- SFX sintetis ----------
  tone(freq, dur, type = 'square', vol = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfxGain);
    o.start(t); o.stop(t + dur + 0.02);
  }

  noise(dur, vol = 0.2, cutoff = 800, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxGain);
    s.start(t);
  }

  sfx(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'scroll': this.tone(720, 0.05, 'square', 0.08); break;
      case 'confirm': this.tone(523, 0.09, 'triangle', 0.22); this.tone(784, 0.16, 'triangle', 0.22, null, 0.07); break;
      case 'cancel': this.tone(420, 0.12, 'triangle', 0.2, 260); break;
      case 'hit': this.tone(1800, 0.035, 'sine', 0.22); this.noise(0.02, 0.12, 6000); break;
      case 'miss': this.noise(0.2, 0.28, 400); this.tone(150, 0.2, 'sawtooth', 0.12, 60); break;
      case 'count3': this.tone(392, 0.16, 'triangle', 0.3); break;
      case 'count2': this.tone(440, 0.16, 'triangle', 0.3); break;
      case 'count1': this.tone(523, 0.16, 'triangle', 0.3); break;
      case 'countGo': this.tone(784, 0.35, 'triangle', 0.35); break;
      case 'fail': this.tone(300, 1.0, 'sawtooth', 0.22, 50); this.noise(0.6, 0.2, 500); break;
      case 'rank': this.tone(659, 0.15, 'triangle', 0.25); this.tone(880, 0.15, 'triangle', 0.25, null, 0.12); this.tone(1318, 0.4, 'triangle', 0.25, null, 0.24); break;
      case 'tick': this.tone(1200, 0.04, 'square', 0.25); break;
      default: break;
    }
  }

  // ---------- Musik menu generatif (tanpa file) ----------
  menuMusic(on) {
    if (!this.ctx) return;
    if (on && !this.s.menuMusic) on = false;
    if (on === this._menuOn) return;
    this._menuOn = on;
    clearInterval(this._menuTimer);
    if (!on) {
      this.menuGain.gain.cancelScheduledValues(0);
      this.menuGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      return;
    }
    this.menuGain.gain.setTargetAtTime(this.s.musicVol * 0.35, this.ctx.currentTime, 0.2);
    const bpm = 96, step = 60 / bpm / 2;
    const chords = [
      [220.0, 261.63, 329.63], // Am
      [174.61, 220.0, 261.63], // F
      [261.63, 329.63, 392.0], // C
      [196.0, 246.94, 293.66], // G
    ];
    let next = this.ctx.currentTime + 0.1, n = 0;
    const play = (f, t, d, type, v) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(this.menuGain);
      o.start(t); o.stop(t + d + 0.05);
    };
    this._menuTimer = setInterval(() => {
      while (next < this.ctx.currentTime + 0.25) {
        const bar = Math.floor(n / 8) % 4, st = n % 8, ch = chords[bar];
        if (st === 0) { ch.forEach((f) => play(f / 2, next, step * 8, 'triangle', 0.10)); play(ch[0] / 4, next, step * 4, 'sine', 0.3); }
        const arp = [0, 1, 2, 1, 2, 1, 2, 1][st];
        play(ch[arp] * 2, next, step * 1.6, 'triangle', 0.14);
        if (st % 2 === 0) { // kick lembut
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.frequency.setValueAtTime(120, next); o.frequency.exponentialRampToValueAtTime(40, next + 0.12);
          g.gain.setValueAtTime(st === 0 || st === 4 ? 0.5 : 0.0001, next);
          g.gain.exponentialRampToValueAtTime(0.0001, next + 0.16);
          o.connect(g); g.connect(this.menuGain); o.start(next); o.stop(next + 0.2);
        }
        next += step; n++;
      }
    }, 40);
  }
}
