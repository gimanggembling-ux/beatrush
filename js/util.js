// Utilitas umum: ukuran logis, easing, teks, bentuk panah.
export const W = 1280;
export const H = 720;
export const FONT = '"Lilita One","Trebuchet MS","Segoe UI",Verdana,sans-serif';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = {
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
};

export const LANES = [
  { name: 'Kiri', color: '#c24bff', dark: '#4a1a66', rot: 0 },
  { name: 'Bawah', color: '#18d8ff', dark: '#0b4a5c', rot: -Math.PI / 2 },
  { name: 'Atas', color: '#3dff6b', dark: '#146628', rot: Math.PI / 2 },
  { name: 'Kanan', color: '#ff4b5c', dark: '#661a22', rot: Math.PI },
];

export const DIFFS = [
  { id: 'easy', label: 'EASY', color: '#4dff7c' },
  { id: 'medium', label: 'MEDIUM', color: '#ffd84d' },
  { id: 'hard', label: 'HARD', color: '#ff4d5e' },
];

export function fmtTime(s) {
  s = Math.max(0, Math.floor(s));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

export function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Teks dengan outline gaya game. o: size,color,align,base,stroke,strokeW,alpha,weight,shadow */
export function text(ctx, str, x, y, o = {}) {
  const size = o.size || 28;
  ctx.save();
  ctx.font = `${o.weight || ''} ${size}px ${FONT}`;
  ctx.textAlign = o.align || 'left';
  ctx.textBaseline = o.base || 'middle';
  ctx.globalAlpha = (o.alpha ?? 1) * ctx.globalAlpha;
  ctx.lineJoin = 'round';
  if (o.shadow) { ctx.shadowColor = o.shadow; ctx.shadowBlur = 14; }
  const sw = o.strokeW ?? Math.max(2, size / 8);
  if (o.stroke !== null) {
    ctx.strokeStyle = o.stroke || '#000';
    ctx.lineWidth = sw;
    ctx.strokeText(str, x, y);
  }
  ctx.shadowBlur = 0;
  ctx.fillStyle = o.color || '#fff';
  ctx.fillText(str, x, y);
  ctx.restore();
}

export function measure(ctx, str, size) {
  ctx.save();
  ctx.font = `${size}px ${FONT}`;
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}

// Panah menghadap kiri pada kotak [-1,1]; dirotasi sesuai lane.
const ARROW = [[-1, 0], [-0.08, -0.96], [-0.08, -0.45], [0.95, -0.45], [0.95, 0.45], [-0.08, 0.45], [-0.08, 0.96]];
export function arrowPath(ctx, lane, cx, cy, size) {
  const s = size / 2;
  const a = LANES[lane].rot, c = Math.cos(a), si = Math.sin(a);
  ctx.beginPath();
  ARROW.forEach(([px, py], i) => {
    const x = cx + (px * c - py * si) * s;
    const y = cy + (px * si + py * c) * s;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.closePath();
}

export function drawArrow(ctx, lane, cx, cy, size, o = {}) {
  ctx.save();
  ctx.globalAlpha *= o.alpha ?? 1;
  ctx.lineJoin = 'round';
  arrowPath(ctx, lane, cx, cy, size);
  if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = o.glowSize || 24; }
  if (o.fill) {
    const g = ctx.createLinearGradient(cx, cy - size / 2, cx, cy + size / 2);
    g.addColorStop(0, o.fill);
    g.addColorStop(1, o.fill2 || o.fill);
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  ctx.lineWidth = o.lineW || Math.max(3, size / 14);
  ctx.strokeStyle = o.stroke || '#fff';
  ctx.stroke();
  if (o.shine) {
    ctx.globalAlpha *= 0.25;
    ctx.fillStyle = '#fff';
    arrowPath(ctx, lane, cx - size * 0.04, cy - size * 0.07, size * 0.7);
    ctx.fill();
  }
  ctx.restore();
}

export class Particles {
  constructor() { this.list = []; }
  burst(x, y, color, n = 14, speed = 380) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.65);
      this.list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45 + Math.random() * 0.25, max: 0.7, color, size: 3 + Math.random() * 5, ring: false });
    }
    this.list.push({ x, y, vx: 0, vy: 0, life: 0.3, max: 0.3, color, size: 30, ring: true });
  }
  update(dt) {
    for (const p of this.list) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92;
    }
    this.list = this.list.filter((p) => p.life > 0);
  }
  draw(ctx) {
    for (const p of this.list) {
      const t = clamp(p.life / p.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = t;
      if (p.ring) {
        ctx.strokeStyle = p.color; ctx.lineWidth = 5 * t;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size + (1 - t) * 60, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * t, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
}

/** Latar animasi untuk menu (gradasi + lingkaran melayang) */
export class MenuBG {
  constructor(a = '#ff4fa3', b = '#5b2bff') {
    this.a = a; this.b = b; this.t = 0;
    this.orbs = Array.from({ length: 22 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 20 + Math.random() * 90, s: 8 + Math.random() * 30, p: Math.random() * 6 }));
  }
  update(dt) { this.t += dt; }
  draw(ctx, pulse = 0) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0e0720'); g.addColorStop(1, '#1b0b3a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const o of this.orbs) {
      const y = (o.y - this.t * o.s + H * 2) % (H + 200) - 100;
      const x = o.x + Math.sin(this.t * 0.4 + o.p) * 30;
      ctx.globalAlpha = 0.10 + 0.05 * Math.sin(this.t + o.p) + pulse * 0.05;
      ctx.fillStyle = o.r % 2 > 1 ? this.a : this.b;
      ctx.beginPath(); ctx.arc(x, y, o.r * (1 + pulse * 0.08), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.9);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }
}
