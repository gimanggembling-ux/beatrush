import { app } from '../app.js';
import { W, H, text, rr, MenuBG, clamp, lerp, LANES, drawArrow } from '../util.js';
import { settings, saveSettings, resetSettings, keyLabel } from '../settings.js';

const pct = (v) => Math.round(v * 100) + '%';
const ROWS = [
  { type: 'header', label: 'GAMEPLAY' },
  { type: 'bool', key: 'downscroll', label: 'Downscroll', desc: 'Note turun dari atas ke bawah (strum di bawah layar).' },
  { type: 'bool', key: 'middleScroll', label: 'Middlescroll', desc: 'Lane pemain di tengah layar, lane lawan disembunyikan.' },
  { type: 'num', key: 'scrollSpeed', label: 'Scroll speed', min: 1, max: 5, step: 0.1, fmt: (v) => v.toFixed(1), desc: 'Seberapa cepat note bergerak. Makin tinggi makin cepat.' },
  { type: 'num', key: 'songRate', label: 'Song rate', min: 0.5, max: 1.5, step: 0.05, fmt: (v) => v.toFixed(2) + 'x', desc: 'Kecepatan lagu (latihan lebih lambat / tantangan lebih cepat). Skor tidak disimpan jika bukan 1.00x.' },
  { type: 'bool', key: 'ghostTap', label: 'Ghost tapping', desc: 'Menekan tombol tanpa ada note tidak dihitung miss.' },
  { type: 'bool', key: 'practice', label: 'Practice mode', desc: 'Tidak bisa kalah (health tidak habis). Skor tidak disimpan.' },
  { type: 'bool', key: 'botplay', label: 'Botplay', desc: 'Komputer yang memainkan lagunya. Skor tidak disimpan.' },
  { type: 'header', label: 'AUDIO' },
  { type: 'num', key: 'musicVol', label: 'Volume musik', min: 0, max: 1, step: 0.05, fmt: pct, desc: 'Volume lagu.' },
  { type: 'num', key: 'sfxVol', label: 'Volume efek', min: 0, max: 1, step: 0.05, fmt: pct, desc: 'Volume efek suara (hit sound, miss, hitungan mundur).' },
  { type: 'bool', key: 'hitsound', label: 'Hit sound', desc: 'Bunyi "tik" setiap note kena.' },
  { type: 'bool', key: 'menuMusic', label: 'Musik menu', desc: 'Musik latar di menu.' },
  { type: 'num', key: 'offset', label: 'Audio offset', min: -300, max: 300, step: 5, fmt: (v) => (v > 0 ? '+' : '') + v + ' ms', desc: 'Jika kamu selalu telat menekan → naikkan. Selalu kecepatan → turunkan. Atau pakai Kalibrasi.' },
  { type: 'action', label: 'Kalibrasi offset…', go: 'calibrate', desc: 'Ikuti metronom dan biarkan game mengukur delay perangkatmu.' },
  { type: 'header', label: 'TAMPILAN' },
  { type: 'bool', key: 'bgVideo', label: 'Video latar', desc: 'Putar video latar jika lagunya punya video.' },
  { type: 'num', key: 'bgDim', label: 'Redup latar', min: 0, max: 0.9, step: 0.05, fmt: pct, desc: 'Seberapa gelap latar saat bermain agar note lebih jelas.' },
  { type: 'bool', key: 'splashes', label: 'Efek hit', desc: 'Percikan partikel saat note Sick.' },
  { type: 'bool', key: 'camBop', label: 'Camera bop', desc: 'Layar sedikit berdenyut mengikuti beat.' },
  { type: 'bool', key: 'showFps', label: 'Tampilkan FPS', desc: '' },
  { type: 'header', label: 'KONTROL (Enter untuk ubah tombol)' },
  ...[0, 1, 2, 3].flatMap((l) => [0, 1].map((slot) => ({ type: 'key', lane: l, slot, label: `${LANES[l].name} — ${slot ? 'alternatif' : 'utama'}`, desc: 'Tekan Enter lalu tombol baru. ESC batal, BACKSPACE hapus.' }))),
  { type: 'header', label: '' },
  { type: 'action', label: 'Reset semua ke default', reset: true, desc: 'Mengembalikan semua pengaturan (skor tidak dihapus).' },
  { type: 'action', label: 'Kembali', back: true, desc: '' },
];
const RH = 54, TOP = 130, VIEW_BOTTOM = 650;

export class OptionsScreen {
  constructor() { this.allowRepeat = true; }
  enter() {
    this.bg = this.bg || new MenuBG();
    this.t = 0; this.scroll = 0; this.rebind = false;
    this.sel = ROWS.findIndex((r) => r.type !== 'header');
    this.hits = [];
    app.audio.menuMusic(true);
  }
  leave() { saveSettings(); }
  update(dt) {
    this.t += dt; this.bg.update(dt);
    const y = this.rowY(this.sel);
    let target = this.scroll;
    if (y - this.scroll < TOP + 20) target = y - (TOP + 20);
    if (y - this.scroll > VIEW_BOTTOM - RH) target = y - (VIEW_BOTTOM - RH);
    this.scroll = lerp(this.scroll, Math.max(0, target), Math.min(1, dt * 14));
  }
  rowY(i) { return TOP + i * RH + (ROWS.slice(0, i).filter((r) => r.type === 'header').length * 14); }
  move(d) {
    let i = this.sel;
    do { i = (i + d + ROWS.length) % ROWS.length; } while (ROWS[i].type === 'header');
    this.sel = i; app.audio.sfx('scroll');
  }
  adjust(row, d) {
    if (row.type === 'bool') { settings[row.key] = !settings[row.key]; }
    else if (row.type === 'num') {
      const v = settings[row.key] + d * row.step;
      settings[row.key] = clamp(Math.round(v / row.step) * row.step, row.min, row.max);
      settings[row.key] = +settings[row.key].toFixed(3);
    } else return;
    app.audio.sfx('scroll');
    app.audio.updateVolumes();
    if (row.key === 'menuMusic') { app.audio._menuOn = !settings.menuMusic ? true : false; app.audio.menuMusic(settings.menuMusic); }
    if (row.key === 'sfxVol' || row.key === 'hitsound') app.audio.sfx('hit');
    saveSettings();
  }
  activate(row) {
    if (row.type === 'bool') this.adjust(row, 0);
    else if (row.type === 'key') { this.rebind = true; app.audio.sfx('confirm'); }
    else if (row.type === 'action') {
      app.audio.sfx('confirm');
      if (row.back) app.go('menu');
      else if (row.reset) { resetSettings(); app.audio.updateVolumes(); }
      else if (row.go) app.go(row.go);
    }
  }
  keydown(e) {
    const row = ROWS[this.sel];
    if (this.rebind) {
      if (e.code === 'Escape') { this.rebind = false; app.audio.sfx('cancel'); return; }
      if (e.code === 'Backspace' && row.slot === 1) { settings.keys[row.lane][1] = ''; this.rebind = false; saveSettings(); return; }
      if (['Enter', 'Tab'].includes(e.code) && false) return;
      settings.keys.forEach((pair, l) => pair.forEach((k, s) => { if (k === e.code && !(l === row.lane && s === row.slot)) settings.keys[l][s] = ''; }));
      settings.keys[row.lane][row.slot] = e.code;
      this.rebind = false; saveSettings(); app.audio.sfx('confirm');
      return;
    }
    switch (e.code) {
      case 'ArrowUp': case 'KeyW': this.move(-1); break;
      case 'ArrowDown': case 'KeyS': this.move(1); break;
      case 'ArrowLeft': case 'KeyA': this.adjust(row, -1); break;
      case 'ArrowRight': case 'KeyD': this.adjust(row, 1); break;
      case 'Enter': case 'Space': if (!e.repeat) this.activate(row); break;
      case 'Escape': case 'Backspace': app.audio.sfx('cancel'); app.go('menu'); break;
      default: break;
    }
  }
  wheel(d) { this.move(d); }
  pointerdown(x, y) {
    if (this.rebind) { this.rebind = false; return; }
    for (const h of this.hits) {
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
        this.sel = h.i;
        const row = ROWS[h.i];
        if (h.part === 'dec') this.adjust(row, -1);
        else if (h.part === 'inc') this.adjust(row, 1);
        else if (h.part === 'bar') {
          const f = clamp((x - h.x) / h.w, 0, 1);
          settings[row.key] = +clamp(Math.round((row.min + f * (row.max - row.min)) / row.step) * row.step, row.min, row.max).toFixed(3);
          app.audio.updateVolumes(); saveSettings(); app.audio.sfx('scroll');
        } else this.activate(row);
        return;
      }
    }
  }
  draw(ctx) {
    this.bg.draw(ctx, 0);
    ctx.fillStyle = 'rgba(8,4,20,0.55)'; ctx.fillRect(100, 100, W - 200, 580);
    this.hits = [];
    ctx.save();
    ctx.beginPath(); ctx.rect(0, TOP - 14, W, VIEW_BOTTOM - TOP + 14); ctx.clip();
    ROWS.forEach((row, i) => {
      const y = this.rowY(i) - this.scroll;
      if (y < TOP - 60 || y > VIEW_BOTTOM + 10) return;
      if (row.type === 'header') {
        text(ctx, row.label, 150, y + RH / 2 + 10, { size: 26, color: '#ff6fb5', strokeW: 4 });
        return;
      }
      const on = i === this.sel;
      ctx.fillStyle = on ? 'rgba(255,111,181,0.28)' : 'rgba(255,255,255,0.05)';
      rr(ctx, 130, y + 3, W - 260, RH - 8, 14); ctx.fill();
      if (on) { ctx.strokeStyle = '#ff6fb5'; ctx.lineWidth = 3; ctx.stroke(); }
      this.hits.push({ x: 130, y: y + 3, w: 640, h: RH - 8, i });
      text(ctx, row.label, 160, y + RH / 2 - 1, { size: 28, color: on ? '#fff' : '#d5c8ff', strokeW: 4 });
      const vx = 800, vw = 330, cy = y + RH / 2 - 1;
      if (row.type === 'bool') {
        const v = settings[row.key];
        this.hits.push({ x: vx, y: y + 3, w: vw, h: RH - 8, i });
        ctx.fillStyle = v ? '#35e08a' : 'rgba(255,255,255,0.18)';
        rr(ctx, vx + vw - 96, cy - 17, 96, 34, 17); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(vx + vw - (v ? 17 : 79), cy, 13, 0, 7); ctx.fill();
        text(ctx, v ? 'ON' : 'OFF', vx + vw - 112, cy, { size: 24, align: 'right', strokeW: 3, color: v ? '#8dffbf' : '#aaa' });
      } else if (row.type === 'num') {
        const v = settings[row.key], f = (v - row.min) / (row.max - row.min);
        this.hits.push({ x: vx, y: y + 3, w: 40, h: RH - 8, i, part: 'dec' });
        this.hits.push({ x: vx + vw - 40, y: y + 3, w: 40, h: RH - 8, i, part: 'inc' });
        this.hits.push({ x: vx + 50, y: y + 3, w: vw - 100, h: RH - 8, i, part: 'bar' });
        text(ctx, '◀', vx + 20, cy, { size: 24, align: 'center', strokeW: 3 });
        text(ctx, '▶', vx + vw - 20, cy, { size: 24, align: 'center', strokeW: 3 });
        ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(ctx, vx + 50, cy - 5, vw - 100, 10, 5); ctx.fill();
        ctx.fillStyle = '#ff6fb5'; rr(ctx, vx + 50, cy - 5, Math.max(10, (vw - 100) * f), 10, 5); ctx.fill();
        text(ctx, row.fmt(v), vx + vw / 2, cy - 22 + 2, { size: 20, align: 'center', strokeW: 3, color: '#ffe3f2' });
      } else if (row.type === 'key') {
        const k = settings.keys[row.lane][row.slot];
        const waiting = this.rebind && on;
        ctx.fillStyle = waiting ? '#ffb02e' : 'rgba(255,255,255,0.16)';
        rr(ctx, vx + vw - 190, cy - 20, 190, 40, 12); ctx.fill();
        text(ctx, waiting ? 'Tekan tombol…' : keyLabel(k), vx + vw - 95, cy, { size: 24, align: 'center', strokeW: 3, color: waiting ? '#000' : '#fff', stroke: waiting ? 'rgba(0,0,0,0)' : '#000' });
        drawArrow(ctx, row.lane, vx + 16, cy, 30, { fill: LANES[row.lane].color, fill2: LANES[row.lane].dark });
      }
    });
    ctx.restore();
    text(ctx, 'OPTIONS', 120, 66, { size: 56, color: '#ff6fb5', strokeW: 8 });
    const row = ROWS[this.sel];
    text(ctx, this.rebind ? 'Tekan tombol baru… (ESC batal)' : row.desc || '', W / 2, 694, { size: 21, align: 'center', alpha: 0.9, strokeW: 3, color: '#ffe3f2' });
    if (!app.isTouch) text(ctx, '↑↓ pilih · ←→ ubah · ENTER aksi · ESC kembali', W - 120, 66, { size: 18, align: 'right', alpha: 0.7, strokeW: 3 });
  }
}
