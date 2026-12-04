import { app } from '../app.js';
import { W, H, text, rr, drawArrow, LANES, MenuBG, ease, clamp, lerp } from '../util.js';

export class MainMenu {
  constructor() {
    this.items = [
      { label: 'START', sub: 'Freeplay — pilih lagu & tingkat kesulitan', go: 'freeplay' },
      { label: 'OPTIONS', sub: 'Downscroll, kecepatan, tombol, audio, dll.', go: 'options' },
      { label: 'QUIT', sub: 'Keluar dari game', quit: true },
    ];
    this.rects = [];
  }
  enter() {
    this.bg = this.bg || new MenuBG();
    this.sel = 0; this.t = 0; this.mode = 'menu'; this.dialogSel = 1;
    this.anim = this.items.map(() => 0);
    app.audio.menuMusic(true);
  }
  update(dt) {
    this.t += dt; this.bg.update(dt);
    this.items.forEach((_, i) => { this.anim[i] = lerp(this.anim[i], i === this.sel ? 1 : 0, Math.min(1, dt * 14)); });
  }
  move(d) {
    this.sel = (this.sel + d + this.items.length) % this.items.length;
    app.audio.sfx('scroll');
  }
  activate() {
    const it = this.items[this.sel];
    app.audio.sfx('confirm');
    if (it.quit) { this.mode = 'confirm'; this.dialogSel = 1; return; }
    app.go(it.go);
  }
  keydown(e) {
    if (this.mode === 'bye') { this.mode = 'menu'; app.go('title'); return; }
    if (this.mode === 'confirm') {
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') { this.dialogSel ^= 1; app.audio.sfx('scroll'); }
      else if (e.code === 'Enter' || e.code === 'Space') this.confirmDialog();
      else if (e.code === 'Escape') { this.mode = 'menu'; app.audio.sfx('cancel'); }
      return;
    }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') this.move(-1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') this.move(1);
    else if (e.code === 'Enter' || e.code === 'Space') this.activate();
    else if (e.code === 'Escape' || e.code === 'Backspace') { app.audio.sfx('cancel'); app.go('title'); }
  }
  confirmDialog() {
    if (this.dialogSel === 0) {
      this.mode = 'bye'; app.audio.menuMusic(false); app.audio.sfx('cancel');
      try { window.close(); } catch { /* browser tidak mengizinkan */ }
    } else { this.mode = 'menu'; app.audio.sfx('cancel'); }
  }
  pointermove(x, y) {
    if (this.mode === 'confirm') { const h = this.dialogHit(x, y); if (h !== -1 && h !== this.dialogSel) { this.dialogSel = h; app.audio.sfx('scroll'); } return; }
    if (this.mode !== 'menu') return;
    const i = this.rects.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    if (i !== -1 && i !== this.sel) { this.sel = i; app.audio.sfx('scroll'); }
  }
  dialogHit(x, y) {
    if (y < 390 || y > 450) return -1;
    if (x > 400 && x < 620) return 0;
    if (x > 660 && x < 880) return 1;
    return -1;
  }
  pointerdown(x, y) {
    if (this.mode === 'bye') { this.mode = 'menu'; app.go('title'); return; }
    if (this.mode === 'confirm') { const h = this.dialogHit(x, y); if (h !== -1) { this.dialogSel = h; this.confirmDialog(); } return; }
    this.pointermove(x, y);
    if (this.rects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) this.activate();
  }
  draw(ctx) {
    const pulse = Math.pow(1 - ((this.t * 96 / 60) % 1), 3);
    this.bg.draw(ctx, pulse);
    if (this.mode === 'bye') {
      ctx.fillStyle = '#05030c'; ctx.fillRect(0, 0, W, H);
      text(ctx, 'Terima kasih sudah bermain!', W / 2, 320, { size: 56, align: 'center', color: '#ff6fb5' });
      text(ctx, 'Kamu bisa menutup tab ini. (Tekan tombol apa saja untuk kembali)', W / 2, 400, { size: 26, align: 'center', alpha: 0.8 });
      return;
    }
    text(ctx, 'BEAT RUSH', 70, 80, { size: 64, color: '#ff6fb5', shadow: '#ff4fa3', strokeW: 8 });
    this.rects = [];
    this.items.forEach((it, i) => {
      const a = this.anim[i];
      const y = 250 + i * 115;
      const x = 90 + a * 40;
      const w = 520, h = 92;
      this.rects.push({ x: 60, y: y - h / 2, w: 640, h });
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.65 * a;
      ctx.fillStyle = a > 0.5 ? 'rgba(255,111,181,0.22)' : 'rgba(255,255,255,0.05)';
      rr(ctx, x - 30, y - h / 2, w + 60, h, 22); ctx.fill();
      ctx.restore();
      text(ctx, it.label, x, y - 8, { size: 62 + a * 8, color: a > 0.5 ? '#fff' : '#cbb8ff', strokeW: 8 });
      if (a > 0.3) text(ctx, it.sub, x + 4, y + 32, { size: 20, alpha: a * 0.9, strokeW: 3, color: '#ffd1ea' });
      if (a > 0.5) drawArrow(ctx, 3, x - 52, y - 6, 34 + pulse * 6, { fill: '#ff6fb5', fill2: '#b02a78', glow: '#ff4fa3' });
    });

    // panah besar di kanan
    for (let i = 0; i < 4; i++) {
      const bx = 840 + (i % 2) * 190, by = 240 + Math.floor(i / 2) * 190;
      const lane = [2, 3, 0, 1][i];
      const s = 150 + pulse * 20 * (i === this.sel % 4 ? 1 : 0.4);
      drawArrow(ctx, lane, bx, by + Math.sin(this.t * 2 + i) * 6, s, { fill: LANES[lane].color, fill2: LANES[lane].dark, shine: true, glow: LANES[lane].color, glowSize: 26, alpha: 0.95 });
    }
    text(ctx, app.isTouch ? 'Ketuk pilihan' : '↑ ↓ pilih · ENTER konfirmasi · ESC kembali', W / 2, 686, { size: 22, align: 'center', alpha: 0.7, strokeW: 3 });

    if (this.mode === 'confirm') {
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#1b0f3a'; rr(ctx, 340, 250, 600, 240, 26); ctx.fill();
      ctx.strokeStyle = '#ff6fb5'; ctx.lineWidth = 4; ctx.stroke();
      text(ctx, 'Keluar dari game?', W / 2, 320, { size: 44, align: 'center' });
      ['YA', 'TIDAK'].forEach((l, i) => {
        const x = i === 0 ? 400 : 660;
        const on = this.dialogSel === i;
        ctx.fillStyle = on ? '#ff6fb5' : 'rgba(255,255,255,0.1)';
        rr(ctx, x, 390, 220, 60, 16); ctx.fill();
        text(ctx, l, x + 110, 420, { size: 34, align: 'center', color: on ? '#fff' : '#cbb8ff' });
      });
    }
  }
}
