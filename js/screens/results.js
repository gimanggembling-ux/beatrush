import { app } from '../app.js';
import { W, H, text, rr, MenuBG, clamp, ease } from '../util.js';

const RANK_COL = { 'S+': '#ffe066', S: '#ffd84d', A: '#7dff7d', B: '#58d8ff', C: '#ffb347', D: '#ff6b6b' };
const ROWS = [['sick', 'SICK', '#58f0ff'], ['good', 'GOOD', '#7dff7d'], ['bad', 'BAD', '#ffb347'], ['awful', 'AWFUL', '#ff6b6b'], ['miss', 'MISS', '#ff3b3b']];

export class ResultsScreen {
  enter(p) {
    this.bg = this.bg || new MenuBG();
    this.p = p; this.t = 0; this.sel = 0;
    app.audio.menuMusic(false);
    setTimeout(() => app.audio.sfx('rank'), 450);
    const hits = p.stats.hits;
    this.mean = hits.length ? hits.reduce((a, b) => a + b, 0) / hits.length : 0;
    this.bins = new Array(17).fill(0);
    for (const h of hits) this.bins[clamp(Math.round(h / 10), -8, 8) + 8]++;
  }
  retry() { const p = this.p; app.audio.sfx('confirm'); app.go('game', { song: p.song, diff: p.diff, chart: p.chart, buffer: p.buffer, video: p.video }); }
  back() { app.audio.sfx('cancel'); app.go('freeplay'); }
  keydown(e) {
    if (this.t < 0.5) return;
    if (e.code === 'Enter' || e.code === 'Space') this.retry();
    else if (e.code === 'Escape' || e.code === 'Backspace') this.back();
  }
  pointerdown(x, y) { if (this.t < 0.5) return; if (y > 600) { if (x < W / 2) this.retry(); else this.back(); } }
  update(dt) { this.t += dt; this.bg.update(dt); }
  draw(ctx) {
    const p = this.p, st = p.stats;
    this.bg.draw(ctx, 0);
    ctx.fillStyle = 'rgba(8,4,20,0.6)'; rr(ctx, 60, 50, W - 120, 610, 28); ctx.fill();
    text(ctx, p.song.title.toUpperCase(), 100, 100, { size: 56, strokeW: 8, color: p.song.colors.a });
    text(ctx, p.diffInfo.label, 104, 150, { size: 32, color: p.diffInfo.color, strokeW: 5 });
    if (p.isBest) text(ctx, '★ REKOR BARU! ★', 104, 196, { size: 30, color: '#ffe066', strokeW: 5, alpha: 0.7 + 0.3 * Math.sin(this.t * 6) });
    else if (p.cheat) text(ctx, 'Skor tidak disimpan (botplay / practice / rate ≠ 1x)', 104, 196, { size: 20, color: '#ffb3b3', strokeW: 3 });

    // rank
    const k = ease.outBack(clamp((this.t - 0.3) / 0.5, 0, 1));
    ctx.save(); ctx.translate(310, 360); ctx.scale(k, k); ctx.rotate((1 - k) * -0.4);
    text(ctx, p.rank, 0, 0, { size: 220, align: 'center', color: RANK_COL[p.rank], strokeW: 18, shadow: RANK_COL[p.rank] });
    ctx.restore();
    if (this.t > 0.7) text(ctx, p.tag, 310, 490, { size: 48, align: 'center', color: p.tag === 'CLEAR' ? '#fff' : '#ffe066', strokeW: 7 });

    // angka
    const x0 = 560;
    text(ctx, 'SKOR', x0, 120, { size: 24, alpha: 0.7, strokeW: 3 });
    text(ctx, Math.round(st.score).toLocaleString('id-ID'), x0, 168, { size: 66, strokeW: 8 });
    text(ctx, `Akurasi  ${p.acc.toFixed(2)}%`, x0, 232, { size: 34, strokeW: 5, color: '#ffe3f2' });
    text(ctx, `Combo maks  ${st.maxCombo}`, x0, 276, { size: 30, strokeW: 4 });
    text(ctx, `Hold selesai ${st.holdDone}  ·  jatuh ${st.holdDrops}`, x0, 316, { size: 22, strokeW: 3, alpha: 0.8 });
    ROWS.forEach(([key, label, color], i) => {
      const y = 372 + i * 40;
      text(ctx, label, x0, y, { size: 26, color, strokeW: 4 });
      text(ctx, String(st[key]), x0 + 160, y, { size: 26, align: 'right', strokeW: 4 });
      const mx = Math.max(1, p.total);
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; rr(ctx, x0 + 180, y - 8, 140, 16, 8); ctx.fill();
      ctx.fillStyle = color; rr(ctx, x0 + 180, y - 8, Math.max(st[key] ? 8 : 0, 140 * (st[key] / mx) * ease.outCubic(clamp(this.t - 0.4, 0, 1))), 16, 8); ctx.fill();
    });

    // histogram ketepatan
    const hx = 900, hy = 150, hw = 310, hh = 200;
    text(ctx, 'KETEPATAN TAP', hx + hw / 2, 120, { size: 24, align: 'center', alpha: 0.8, strokeW: 3 });
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; rr(ctx, hx, hy, hw, hh, 14); ctx.fill();
    const mx = Math.max(1, ...this.bins), bw = hw / 17;
    this.bins.forEach((v, i) => {
      const h = (v / mx) * (hh - 30) * ease.outCubic(clamp(this.t - 0.5, 0, 1));
      const ms = Math.abs((i - 8) * 10);
      ctx.fillStyle = ms <= 45 ? '#58f0ff' : ms <= 90 ? '#7dff7d' : '#ffb347';
      ctx.fillRect(hx + i * bw + 2, hy + hh - 10 - h, bw - 4, h);
    });
    ctx.fillStyle = '#fff'; ctx.fillRect(hx + hw / 2 - 1, hy, 2, hh);
    text(ctx, 'CEPAT', hx + 8, hy + hh + 24, { size: 18, alpha: 0.7, strokeW: 3 });
    text(ctx, 'TELAT', hx + hw - 8, hy + hh + 24, { size: 18, align: 'right', alpha: 0.7, strokeW: 3 });
    const m = this.mean;
    text(ctx, st.hits.length ? `Rata-rata ${m > 0 ? '+' : ''}${m.toFixed(0)} ms` : '—', hx + hw / 2, hy + hh + 60, { size: 26, align: 'center', strokeW: 4, color: '#ffe066' });
    if (st.hits.length > 20 && Math.abs(m) > 15) text(ctx, m > 0 ? 'Cenderung TELAT → naikkan Audio offset' : 'Cenderung CEPAT → turunkan Audio offset', hx + hw / 2, hy + hh + 96, { size: 19, align: 'center', strokeW: 3, alpha: 0.85 });

    ['ULANGI (ENTER)', 'KEMBALI (ESC)'].forEach((l, i) => {
      const x = W / 2 + (i ? 190 : -190);
      ctx.fillStyle = i ? 'rgba(255,255,255,0.14)' : '#ff4fa3'; rr(ctx, x - 170, 590, 340, 56, 18); ctx.fill();
      text(ctx, l, x, 619, { size: 28, align: 'center', strokeW: 4 });
    });
  }
}
