import { app } from '../app.js';
import { W, H, text, rr, MenuBG } from '../util.js';

function loadVideo(url) {
  app.videoCache = app.videoCache || new Map();
  if (app.videoCache.has(url)) return Promise.resolve(app.videoCache.get(url));
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.loop = false; v.crossOrigin = 'anonymous';
    let done = false;
    const fin = (ok) => { if (done) return; done = true; if (ok) app.videoCache.set(url, v); resolve(ok ? v : null); };
    v.addEventListener('loadeddata', () => fin(true), { once: true });
    v.addEventListener('error', () => fin(false), { once: true });
    setTimeout(() => fin(v.readyState >= 2), 9000); // jangan tahan game kalau video lambat
    v.src = url;
    v.load();
  });
}

export class LoadingScreen {
  async enter(p) {
    this.bg = this.bg || new MenuBG();
    this.p = p; this.t = 0; this.prog = 0; this.err = null; this.stage = 'Memuat lagu…';
    this.token = (this.token || 0) + 1;
    const token = this.token;
    const song = p.song;
    try {
      app.audio.init(); app.audio.resume();
      app.audio.menuMusic(false);
      const [buffer, chart, video] = await Promise.all([
        app.audio.loadBuffer(song.audio, (v) => { this.prog = Math.max(this.prog, v * 0.85); }),
        fetch(song.chart).then((r) => { if (!r.ok) throw new Error('Chart tidak ditemukan: ' + song.chart); return r.json(); }),
        song.video && app.settings.bgVideo ? loadVideo(song.video) : Promise.resolve(null),
      ]);
      if (token !== this.token) return;
      this.prog = 1; this.stage = 'Siap!';
      setTimeout(() => { if (token === this.token) app.go('game', { song, diff: p.diff, chart, buffer, video }); }, 250);
    } catch (e) {
      console.error(e);
      this.err = e.message || String(e);
    }
  }
  leave() { this.token++; }
  update(dt) { this.t += dt; this.bg.update(dt); }
  keydown(e) { if (this.err && (e.code === 'Escape' || e.code === 'Enter')) app.go('freeplay'); }
  pointerdown() { if (this.err) app.go('freeplay'); }
  draw(ctx) {
    this.bg.draw(ctx, 0);
    const s = this.p.song;
    text(ctx, s.title, W / 2, 250, { size: 80, align: 'center', color: s.colors.a, shadow: s.colors.a, strokeW: 10 });
    if (this.err) {
      text(ctx, 'Gagal memuat', W / 2, 360, { size: 40, align: 'center', color: '#ff8080' });
      text(ctx, this.err.slice(0, 90), W / 2, 410, { size: 22, align: 'center', strokeW: 3 });
      text(ctx, 'Tekan ENTER / ketuk untuk kembali', W / 2, 480, { size: 24, align: 'center', alpha: 0.8 });
      return;
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; rr(ctx, 340, 380, 600, 26, 13); ctx.fill();
    const g = ctx.createLinearGradient(340, 0, 940, 0); g.addColorStop(0, s.colors.a); g.addColorStop(1, s.colors.b);
    ctx.fillStyle = g; rr(ctx, 340, 380, Math.max(26, 600 * this.prog), 26, 13); ctx.fill();
    const dots = '.'.repeat(1 + Math.floor(this.t * 3) % 3);
    text(ctx, this.stage.replace('…', '') + dots, W / 2, 440, { size: 28, align: 'center', alpha: 0.85 });
  }
}
