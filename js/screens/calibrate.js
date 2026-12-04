import { app } from '../app.js';
import { W, H, text, rr, MenuBG, clamp } from '../util.js';
import { settings, saveSettings } from '../settings.js';

const BPM = 100, SPB = 60 / BPM;

export class CalibrateScreen {
  enter() {
    this.bg = this.bg || new MenuBG();
    this.t = 0; this.taps = []; this.start = null; this.nextBeat = 0; this.beatIndex = 0; this.flash = 0;
    app.audio.menuMusic(false);
    this.start = app.audio.ctx.currentTime + 0.5;
    this.nextBeat = this.start;
    this.beatLog = [];
  }
  leave() { }
  schedule() {
    const a = app.audio, now = a.ctx.currentTime;
    while (this.nextBeat < now + 0.4) {
      a.tone(this.beatIndex % 4 === 0 ? 1320 : 880, 0.06, 'square', 0.3, null, this.nextBeat - now);
      this.beatLog.push(this.nextBeat);
      this.beatIndex++; this.nextBeat += SPB;
    }
  }
  update(dt) { this.t += dt; this.bg.update(dt); this.schedule(); this.flash = Math.max(0, this.flash - dt * 4); }
  get mean() { return this.taps.length ? this.taps.reduce((a, b) => a + b, 0) / this.taps.length : 0; }
  tap(perf) {
    const ct = app.audio.ctxTimeAt(perf);
    const k = Math.round((ct - this.start) / SPB);
    if (k < 1) return;
    const d = (ct - (this.start + k * SPB)) * 1000;
    if (Math.abs(d) > 250) return;
    this.taps.push(d); if (this.taps.length > 24) this.taps.shift();
    this.flash = 1; app.audio.sfx('hit');
  }
  keydown(e) {
    if (e.code === 'Escape') { app.audio.sfx('cancel'); app.go('options'); return; }
    if (e.code === 'KeyR') { this.taps = []; return; }
    if (e.code === 'Enter' && this.taps.length >= 8) {
      settings.offset = clamp(Math.round(this.mean / 5) * 5, -300, 300); saveSettings(); app.audio.sfx('rank'); app.go('options'); return;
    }
    this.tap(e.timeStamp > 1e9 ? performance.now() : e.timeStamp);
  }
  pointerdown(x, y, e) {
    if (y > 600 && this.taps.length >= 8 && x > 440 && x < 840) { settings.offset = clamp(Math.round(this.mean / 5) * 5, -300, 300); saveSettings(); app.audio.sfx('rank'); app.go('options'); return; }
    if (y < 60 && x < 200) { app.go('options'); return; }
    this.tap(performance.now());
  }
  draw(ctx) {
    this.bg.draw(ctx, 0);
    text(ctx, 'KALIBRASI OFFSET', W / 2, 80, { size: 60, align: 'center', color: '#ff6fb5', strokeW: 8 });
    text(ctx, 'Tekan tombol apa saja (SPACE / lane) tepat mengikuti bunyi metronom.', W / 2, 150, { size: 26, align: 'center', strokeW: 3 });
    const beatPhase = ((app.audio.ctx.currentTime - this.start) / SPB);
    const ph = beatPhase - Math.floor(beatPhase);
    const r = 70 + Math.pow(1 - ph, 3) * 40;
    ctx.fillStyle = `rgba(255,111,181,${0.25 + this.flash * 0.5})`;
    ctx.beginPath(); ctx.arc(W / 2, 330, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(W / 2, 330, 70, 0, 7); ctx.stroke();
    const n = this.taps.length;
    text(ctx, `Tap: ${n}  (minimal 8)`, W / 2, 470, { size: 30, align: 'center', strokeW: 4 });
    if (n) {
      const m = this.mean;
      text(ctx, `Rata-rata: ${m > 0 ? '+' : ''}${m.toFixed(0)} ms  ${m > 8 ? '(kamu cenderung telat)' : m < -8 ? '(kamu cenderung cepat)' : '(bagus!)'}`, W / 2, 520, { size: 30, align: 'center', color: '#ffe066', strokeW: 4 });
      // titik sebaran
      this.taps.forEach((d, i) => { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(W / 2 + clamp(d, -250, 250) * 1.2, 570, 6, 0, 7); ctx.fill(); });
      ctx.fillStyle = '#35e08a'; ctx.fillRect(W / 2 - 1, 555, 2, 30);
    }
    if (n >= 8) {
      ctx.fillStyle = '#ff4fa3'; rr(ctx, 440, 610, 400, 54, 27); ctx.fill();
      text(ctx, `ENTER: terapkan offset ${clamp(Math.round(this.mean / 5) * 5, -300, 300)} ms`, W / 2, 637, { size: 26, align: 'center', strokeW: 3 });
    }
    text(ctx, 'R reset · ESC batal', W - 30, 690, { size: 20, align: 'right', alpha: 0.7, strokeW: 3 });
  }
}
