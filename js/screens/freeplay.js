import { app } from '../app.js';
import { W, H, text, rr, drawArrow, LANES, DIFFS, MenuBG, fmtTime, clamp, lerp } from '../util.js';
import { getScore, saveSettings } from '../settings.js';

const S = () => app.settings;

export class FreeplayScreen {
  enter() {
    this.bg = this.bg || new MenuBG();
    this.t = 0;
    this.sel = clamp(S().lastSong | 0, 0, Math.max(0, app.songs.length - 1));
    this.diff = Math.max(0, DIFFS.findIndex((d) => d.id === S().lastDiff));
    this.scroll = this.sel;
    this.hits = [];
    this.meta = this.meta || {};
    this.imgs = this.imgs || {};
    app.audio.menuMusic(true);
    for (const s of app.songs) {
      if (!this.imgs[s.id]) { const im = new Image(); im.src = s.cover; this.imgs[s.id] = im; }
      if (!this.meta[s.id]) {
        this.meta[s.id] = null;
        fetch(s.chart).then((r) => r.json()).then((c) => { this.meta[s.id] = c; }).catch(() => { this.meta[s.id] = false; });
      }
    }
  }
  get song() { return app.songs[this.sel]; }
  update(dt) { this.t += dt; this.bg.update(dt); this.scroll = lerp(this.scroll, this.sel, Math.min(1, dt * 12)); }

  changeSong(d) {
    if (!app.songs.length) return;
    this.sel = (this.sel + d + app.songs.length) % app.songs.length;
    S().lastSong = this.sel; saveSettings(); app.audio.sfx('scroll');
  }
  changeDiff(d) {
    this.diff = (this.diff + d + DIFFS.length) % DIFFS.length;
    S().lastDiff = DIFFS[this.diff].id; saveSettings(); app.audio.sfx('scroll');
  }
  speed(d) { S().scrollSpeed = clamp(Math.round((S().scrollSpeed + d * 0.1) * 10) / 10, 1.0, 5.0); saveSettings(); app.audio.sfx('scroll'); }
  rate(d) { S().songRate = clamp(Math.round((S().songRate + d * 0.05) * 100) / 100, 0.5, 1.5); saveSettings(); app.audio.sfx('scroll'); }
  toggleScroll() { S().downscroll = !S().downscroll; saveSettings(); app.audio.sfx('scroll'); }
  play() {
    if (!this.song) return;
    app.audio.sfx('confirm');
    app.go('loading', { song: this.song, diff: DIFFS[this.diff].id });
  }

  keydown(e) {
    switch (e.code) {
      case 'ArrowUp': case 'KeyW': this.changeSong(-1); break;
      case 'ArrowDown': case 'KeyS': this.changeSong(1); break;
      case 'ArrowLeft': case 'KeyA': this.changeDiff(-1); break;
      case 'ArrowRight': case 'KeyD': this.changeDiff(1); break;
      case 'KeyQ': this.speed(-1); break;
      case 'KeyE': this.speed(1); break;
      case 'KeyZ': this.rate(-1); break;
      case 'KeyX': this.rate(1); break;
      case 'Tab': this.toggleScroll(); break;
      case 'Enter': case 'Space': this.play(); break;
      case 'Escape': case 'Backspace': app.audio.sfx('cancel'); app.go('menu'); break;
      default: break;
    }
  }
  wheel(d) { this.changeSong(d); }
  pointerdown(x, y) {
    for (const h of this.hits) if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { h.fn(); return; }
  }

  chip(ctx, x, y, w, h, label, fn, on = false, color = '#ff6fb5') {
    this.hits.push({ x, y, w, h, fn });
    ctx.fillStyle = on ? color : 'rgba(255,255,255,0.12)';
    rr(ctx, x, y, w, h, h / 2); ctx.fill();
    text(ctx, label, x + w / 2, y + h / 2 + 1, { size: 22, align: 'center', strokeW: 3 });
  }

  draw(ctx) {
    this.hits = [];
    const pulse = Math.pow(1 - ((this.t * 96 / 60) % 1), 3);
    this.bg.draw(ctx, pulse);
    const song = this.song;
    if (!song) { text(ctx, 'Belum ada lagu di assets/songs.json', W / 2, H / 2, { size: 36, align: 'center' }); return; }
    const col = song.colors;

    // ---- daftar lagu (kiri) ----
    text(ctx, 'FREEPLAY', 50, 56, { size: 52, color: '#ff6fb5', strokeW: 7 });
    app.songs.forEach((s, i) => {
      const off = i - this.scroll;
      const y = 290 + off * 118;
      if (y < 90 || y > 700) return;
      const act = clamp(1 - Math.abs(off), 0, 1);
      const x = 50 + act * 26;
      const w = 560, h = 100;
      this.hits.push({ x: 40, y: y - h / 2, w: 600, h, fn: () => { if (this.sel === i) this.play(); else { this.sel = i; S().lastSong = i; saveSettings(); app.audio.sfx('scroll'); } } });
      ctx.save();
      ctx.globalAlpha = 0.45 + 0.55 * act;
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, act > 0.5 ? s.colors.a : 'rgba(255,255,255,0.12)'); g.addColorStop(1, act > 0.5 ? s.colors.b : 'rgba(255,255,255,0.05)');
      ctx.fillStyle = g; rr(ctx, x, y - h / 2, w, h, 20); ctx.fill();
      const im = this.imgs[s.id];
      ctx.save(); rr(ctx, x + 10, y - 40, 80, 80, 14); ctx.clip();
      if (im && im.complete && im.naturalWidth) { const m = Math.min(im.naturalWidth, im.naturalHeight); ctx.drawImage(im, (im.naturalWidth - m) / 2, (im.naturalHeight - m) / 2, m, m, x + 10, y - 40, 80, 80); }
      ctx.restore();
      text(ctx, s.title, x + 108, y - 12, { size: 44, strokeW: 6 });
      text(ctx, s.artist || '', x + 110, y + 26, { size: 20, alpha: 0.85, strokeW: 3 });
      ctx.restore();
    });

    // ---- panel info (kanan) ----
    const px = 680, py = 90, pw = 570, ph = 560;
    ctx.fillStyle = 'rgba(10,5,25,0.72)'; rr(ctx, px, py, pw, ph, 28); ctx.fill();
    ctx.strokeStyle = col.a; ctx.lineWidth = 3; ctx.stroke();
    const im = this.imgs[song.id];
    ctx.save(); rr(ctx, px + 24, py + 24, 200, 200, 22); ctx.clip();
    ctx.fillStyle = col.bg; ctx.fillRect(px + 24, py + 24, 200, 200);
    if (im && im.complete && im.naturalWidth) { const m = Math.min(im.naturalWidth, im.naturalHeight); ctx.drawImage(im, (im.naturalWidth - m) / 2, (im.naturalHeight - m) / 2, m, m, px + 24, py + 24, 200, 200); }
    ctx.restore();
    text(ctx, song.title, px + 250, py + 62, { size: 54, strokeW: 7, color: '#fff' });
    text(ctx, song.artist || '', px + 252, py + 106, { size: 22, alpha: 0.85, strokeW: 3 });
    const m = this.meta[song.id];
    const d = DIFFS[this.diff];
    const notes = m && m.difficulties[d.id];
    if (m) {
      text(ctx, `BPM ≈ ${Math.round(m.bpm)}   ·   ${fmtTime(m.duration / 1000)}`, px + 252, py + 150, { size: 24, strokeW: 3 });
      text(ctx, song.video ? '🎬 Video latar' : '🖼 Cover latar', px + 252, py + 186, { size: 20, alpha: 0.8, strokeW: 3 });
    } else text(ctx, m === false ? 'Chart tidak ditemukan' : 'Memuat info…', px + 252, py + 150, { size: 22, alpha: 0.7 });

    // pemilih kesulitan
    const dy = py + 270;
    this.hits.push({ x: px + 30, y: dy - 34, w: 70, h: 68, fn: () => this.changeDiff(-1) });
    this.hits.push({ x: px + pw - 100, y: dy - 34, w: 70, h: 68, fn: () => this.changeDiff(1) });
    drawArrow(ctx, 0, px + 66, dy, 46, { fill: d.color, fill2: d.color, stroke: '#fff' });
    drawArrow(ctx, 3, px + pw - 66, dy, 46, { fill: d.color, fill2: d.color, stroke: '#fff' });
    text(ctx, d.label, px + pw / 2, dy, { size: 66, align: 'center', color: d.color, strokeW: 9, shadow: d.color });
    if (notes) {
      const nps = notes.length / (m.duration / 1000);
      const stars = clamp(Math.round(nps * 1.1), 1, 5);
      text(ctx, '★'.repeat(stars) + '☆'.repeat(5 - stars), px + pw / 2, dy + 52, { size: 30, align: 'center', color: '#ffe066', strokeW: 4 });
      text(ctx, `${notes.length} note · ${nps.toFixed(1)}/detik · ${notes.filter((n) => n[2] > 0).length} hold`, px + pw / 2, dy + 90, { size: 22, align: 'center', alpha: 0.85, strokeW: 3 });
    }
    const best = getScore(song.id, d.id);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; rr(ctx, px + 30, py + 392, pw - 60, 62, 16); ctx.fill();
    text(ctx, best ? `BEST  ${best.score.toLocaleString('id-ID')}   ·   ${best.acc.toFixed(2)}%   ·   ${best.rank}` : 'BEST  —  belum pernah dimainkan', px + pw / 2, py + 424, { size: 26, align: 'center', strokeW: 4, color: best ? '#ffe066' : '#bba' });

    // chip kontrol: kecepatan, rate, downscroll
    const cy = py + 480;
    text(ctx, 'SPEED', px + 30, cy + 22, { size: 20, alpha: 0.8, strokeW: 3 });
    this.chip(ctx, px + 100, cy, 44, 44, '−', () => this.speed(-1));
    text(ctx, S().scrollSpeed.toFixed(1), px + 173, cy + 23, { size: 30, align: 'center', strokeW: 4 });
    this.chip(ctx, px + 205, cy, 44, 44, '+', () => this.speed(1));
    text(ctx, 'RATE', px + 285, cy + 22, { size: 20, alpha: 0.8, strokeW: 3 });
    this.chip(ctx, px + 345, cy, 44, 44, '−', () => this.rate(-1));
    text(ctx, S().songRate.toFixed(2) + 'x', px + 432, cy + 23, { size: 28, align: 'center', strokeW: 4 });
    this.chip(ctx, px + 478, cy, 44, 44, '+', () => this.rate(1));
    // downscroll toggle
    const by = py + ph + 14;
    this.chip(ctx, 680, by, 220, 44, S().downscroll ? '⬇ DOWNSCROLL' : '⬆ UPSCROLL', () => this.toggleScroll(), S().downscroll, '#3a7bff');
    this.chip(ctx, 1000, by - 6, 250, 56, '▶ MAIN', () => this.play(), true, '#ff4fa3');

    text(ctx, app.isTouch ? '' : '↑↓ lagu · ←→ level · Q/E speed · Z/X rate · TAB scroll · ESC', 40, 690, { size: 18, alpha: 0.7, strokeW: 3 });
  }
}
