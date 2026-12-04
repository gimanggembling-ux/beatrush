import { app } from '../app.js';
import { W, H, text, drawArrow, LANES, MenuBG, ease } from '../util.js';

export class TitleScreen {
  enter() {
    this.bg = this.bg || new MenuBG();
    this.t = 0;
    this.started = false;
    app.audio.menuMusic(false);
  }
  start() {
    if (this.started) return;
    if (app.bootError) return;
    this.started = true;
    app.audio.init();
    app.audio.resume();
    app.audio.sfx('confirm');
    app.go('menu');
  }
  update(dt) { this.t += dt; this.bg.update(dt); }
  keydown(e) { if (e.code === 'Enter' || e.code === 'Space') this.start(); }
  pointerdown() { this.start(); }
  draw(ctx) {
    const beat = (this.t * 96 / 60) % 1;
    const pulse = Math.pow(1 - beat, 3);
    this.bg.draw(ctx, pulse);

    ctx.save();
    ctx.translate(W / 2, 250);
    ctx.scale(1 + pulse * 0.05, 1 + pulse * 0.05);
    ctx.rotate(Math.sin(this.t * 1.2) * 0.02);
    text(ctx, 'BEAT', -150, -20, { size: 170, align: 'center', color: '#ff6fb5', strokeW: 14, shadow: '#ff4fa3' });
    text(ctx, 'RUSH', 150, 70, { size: 170, align: 'center', color: '#58d8ff', strokeW: 14, shadow: '#18d8ff' });
    ctx.restore();

    // panah dekorasi
    for (let i = 0; i < 4; i++) {
      const x = W / 2 + (i - 1.5) * 120;
      const bob = Math.sin(this.t * 3 + i * 0.9) * 8;
      drawArrow(ctx, i, x, 480 + bob, 86, { fill: LANES[i].color, fill2: LANES[i].dark, shine: true, glow: LANES[i].color, glowSize: 20 });
    }

    if (app.bootError) {
      text(ctx, 'Gagal memuat game', W / 2, 590, { size: 34, align: 'center', color: '#ff8080' });
      const words = app.bootError.split(' '); let line = '', y = 632;
      for (const w of words) { if ((line + w).length > 70) { text(ctx, line, W / 2, y, { size: 22, align: 'center', strokeW: 3 }); line = ''; y += 28; } line += w + ' '; }
      text(ctx, line, W / 2, y, { size: 22, align: 'center', strokeW: 3 });
    } else {
      const a = 0.6 + 0.4 * Math.sin(this.t * 4);
      text(ctx, app.isTouch ? 'KETUK LAYAR UNTUK MULAI' : 'TEKAN ENTER ATAU KLIK UNTUK MULAI', W / 2, 610, { size: 34, align: 'center', alpha: a });
    }
    text(ctx, 'Rhythm game buatan sendiri · 4 lane · Freeplay', W / 2, 676, { size: 20, align: 'center', alpha: 0.6, strokeW: 3 });
  }
}
