// Karakter & ikon sederhana (digambar dengan kanvas, orisinal) — pose mengikuti arah note.
import { clamp } from './util.js';

const LOOK = {
  player: { body: '#ff6fb5', body2: '#b02a78', skin: '#ffd9b8', accent: '#58d8ff', legs: '#2a1d5a' },
  opp: { body: '#6fa8ff', body2: '#2a4aa8', skin: '#cfe0ff', accent: '#ffd84d', legs: '#1d2a5a' },
};

/**
 * pose: -1 = idle, 0..3 = lane (kiri,bawah,atas,kanan), 'miss'
 * poseT: sisa waktu pose (0..1), bop: 0..1 denyut beat
 */
export function drawChar(ctx, kind, x, footY, scale, pose, poseT, bop, t, colors) {
  const L = { ...LOOK[kind] };
  if (colors) { L.body = colors.a; L.body2 = colors.b; }
  const miss = pose === 'miss';
  const sing = typeof pose === 'number' && pose >= 0 && poseT > 0;
  ctx.save();
  ctx.translate(x, footY);
  ctx.scale(scale, scale);

  // bayangan
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 4, 62, 12, 0, 0, 7); ctx.fill();

  let lean = 0, squash = 1 - 0.05 * bop, jump = 0;
  const sway = Math.sin(t * 3 + (kind === 'opp' ? 1 : 0)) * 4;
  // posisi tangan (absolut, relatif titik kaki)
  let hL = [-54 + sway, -98], hR = [54 + sway, -98];
  if (sing) {
    const k = clamp(poseT, 0, 1);
    if (pose === 0) { lean = -14 * k; hL = [-104, -150]; hR = [34, -104]; }
    if (pose === 1) { squash = 0.84; hL = [-64, -70]; hR = [64, -70]; }
    if (pose === 2) { jump = 22 * k; hL = [-60, -250]; hR = [60, -250]; }
    if (pose === 3) { lean = 14 * k; hR = [104, -150]; hL = [-34, -104]; }
  }
  if (miss) { lean = -10; hL = [-52, -88]; hR = [52, -88]; squash = 0.92; }

  ctx.translate(0, -jump);
  ctx.rotate((lean * Math.PI) / 180);
  ctx.scale(1, squash);

  // kaki
  ctx.fillStyle = L.legs;
  ctx.fillRect(-26, -64, 20, 64); ctx.fillRect(6, -64, 20, 64);
  ctx.fillStyle = '#111'; ctx.fillRect(-30, -8, 26, 10); ctx.fillRect(4, -8, 26, 10);
  // badan
  const g = ctx.createLinearGradient(0, -170, 0, -60);
  g.addColorStop(0, miss ? '#8a8a99' : L.body); g.addColorStop(1, miss ? '#55556a' : L.body2);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(-40, -170, 80, 112, 22); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 4; ctx.stroke();
  // lengan
  ctx.lineCap = 'round'; ctx.lineWidth = 17;
  for (const [sx, h] of [[-36, hL], [36, hR]]) {
    ctx.strokeStyle = miss ? '#707080' : L.body2;
    ctx.beginPath(); ctx.moveTo(sx, -148); ctx.lineTo(h[0], h[1]); ctx.stroke();
    ctx.fillStyle = L.skin; ctx.beginPath(); ctx.arc(h[0], h[1], 11, 0, 7); ctx.fill();
  }
  // kepala
  ctx.fillStyle = L.skin;
  ctx.beginPath(); ctx.arc(0, -205, 42, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 4; ctx.stroke();
  // aksesori
  if (kind === 'player') {
    ctx.strokeStyle = L.accent; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(0, -210, 46, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.fillStyle = L.accent; ctx.beginPath(); ctx.roundRect(-54, -214, 14, 30, 6); ctx.fill(); ctx.beginPath(); ctx.roundRect(40, -214, 14, 30, 6); ctx.fill();
  } else {
    ctx.fillStyle = L.accent;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 15 - 9, -240); ctx.lineTo(i * 15, -276 + Math.abs(i) * 8); ctx.lineTo(i * 15 + 9, -240); ctx.fill(); }
  }
  // wajah
  ctx.fillStyle = '#1a1a2e';
  if (miss) {
    ctx.strokeStyle = '#1a1a2e'; ctx.lineWidth = 4;
    for (const ex of [-15, 15]) { ctx.beginPath(); ctx.moveTo(ex - 6, -216); ctx.lineTo(ex + 6, -204); ctx.moveTo(ex + 6, -216); ctx.lineTo(ex - 6, -204); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(0, -184, 8, Math.PI, 0); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(-15, -210, 5.5, 0, 7); ctx.arc(15, -210, 5.5, 0, 7); ctx.fill();
    if (sing) { ctx.beginPath(); ctx.ellipse(0, -188, 11, 14 * clamp(poseT + 0.3, 0.3, 1), 0, 0, 7); ctx.fill(); }
    else { ctx.strokeStyle = '#1a1a2e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, -192, 12, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
  }
  ctx.restore();
}

/** Ikon wajah untuk health bar. state: 'normal' | 'happy' | 'sad' */
export function drawIcon(ctx, kind, cx, cy, size, state, colors, flip) {
  const L = LOOK[kind];
  ctx.save();
  ctx.translate(cx, cy);
  if (flip) ctx.scale(-1, 1);
  const r = size / 2;
  ctx.fillStyle = colors ? colors.a : L.body;
  ctx.strokeStyle = '#000'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = L.skin;
  ctx.beginPath(); ctx.arc(0, 2, r * 0.78, 0, 7); ctx.fill();
  ctx.fillStyle = '#1a1a2e'; ctx.strokeStyle = '#1a1a2e'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  const ey = -r * 0.12;
  if (state === 'sad') {
    for (const ex of [-r * 0.3, r * 0.3]) { ctx.beginPath(); ctx.moveTo(ex - 5, ey - 4); ctx.lineTo(ex + 5, ey + 6); ctx.moveTo(ex + 5, ey - 4); ctx.lineTo(ex - 5, ey + 6); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(0, r * 0.55, r * 0.22, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(-r * 0.3, ey, 4.5, 0, 7); ctx.arc(r * 0.3, ey, 4.5, 0, 7); ctx.fill();
    ctx.beginPath();
    if (state === 'happy') ctx.arc(0, r * 0.18, r * 0.3, 0.1 * Math.PI, 0.9 * Math.PI); else { ctx.moveTo(-r * 0.2, r * 0.42); ctx.lineTo(r * 0.2, r * 0.42); }
    ctx.stroke();
  }
  ctx.restore();
}
