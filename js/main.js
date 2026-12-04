import { app } from './app.js';
import { W, H, FONT } from './util.js';
import { settings, saveSettings } from './settings.js';
import { TitleScreen } from './screens/title.js';
import { MainMenu } from './screens/menu.js';
import { FreeplayScreen } from './screens/freeplay.js';
import { OptionsScreen } from './screens/options.js';
import { CalibrateScreen } from './screens/calibrate.js';
import { LoadingScreen } from './screens/loading.js';
import { GameScreen } from './screens/game.js';
import { ResultsScreen } from './screens/results.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
app.canvas = canvas;
app.ctx = ctx;
app.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

app.screens = {
  title: new TitleScreen(),
  menu: new MainMenu(),
  freeplay: new FreeplayScreen(),
  options: new OptionsScreen(),
  calibrate: new CalibrateScreen(),
  loading: new LoadingScreen(),
  game: new GameScreen(),
  results: new ResultsScreen(),
};

// ---------- ukuran kanvas (letterbox 16:9) ----------
let scale = 1;
function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const k = Math.min(vw / W, vh / H);
  const cw = Math.floor(W * k), ch = Math.floor(H * k);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = cw + 'px';
  canvas.style.height = ch + 'px';
  canvas.width = Math.floor(cw * dpr);
  canvas.height = Math.floor(ch * dpr);
  scale = canvas.width / W;
}
window.addEventListener('resize', resize);
resize();

function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
}

// ---------- input ----------
const BLOCK = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Tab', 'Backspace']);
window.addEventListener('keydown', (e) => {
  if (BLOCK.has(e.code) || (e.code.startsWith('Key') && !e.ctrlKey && !e.metaKey)) e.preventDefault();
  if (e.repeat && !(app.current && app.current.allowRepeat)) return;
  app.current && app.current.keydown && app.current.keydown(e);
});
window.addEventListener('keyup', (e) => app.current && app.current.keyup && app.current.keyup(e));
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* */ }
  const [x, y] = toLogical(e);
  app.current && app.current.pointerdown && app.current.pointerdown(x, y, e);
});
canvas.addEventListener('pointermove', (e) => {
  const [x, y] = toLogical(e);
  app.current && app.current.pointermove && app.current.pointermove(x, y, e);
});
const up = (e) => { const [x, y] = toLogical(e); app.current && app.current.pointerup && app.current.pointerup(x, y, e); };
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); app.current && app.current.wheel && app.current.wheel(Math.sign(e.deltaY)); }, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('blur', () => app.current && app.current.blur && app.current.blur());
document.addEventListener('visibilitychange', () => { if (document.hidden && app.current && app.current.blur) app.current.blur(); });
window.addEventListener('beforeunload', saveSettings);

// ---------- loop ----------
let last = performance.now(), fpsAcc = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) { app.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }

  app.updateFade(dt);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (app.current) {
    app.current.update && app.current.update(dt);
    app.current.draw && app.current.draw(ctx);
  }
  if (app._fade.a > 0) {
    ctx.globalAlpha = app._fade.a; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }
  if (settings.showFps) {
    ctx.font = `16px ${FONT}`; ctx.fillStyle = '#9f9'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(app.fps + ' FPS', W - 10, 8);
  }
  requestAnimationFrame(frame);
}

// ---------- boot ----------
async function boot() {
  try {
    const r = await fetch('assets/songs.json');
    app.songs = (await r.json()).songs;
  } catch (err) {
    app.bootError = 'Tidak bisa memuat assets/songs.json. Jalankan lewat web server (GitHub Pages / "python -m http.server"), bukan klik dua kali file index.html.';
    console.error(err);
  }
  try { await document.fonts.load(`24px "Lilita One"`); } catch { /* font fallback */ }
  app.go('title', {}, true);
  requestAnimationFrame(frame);
  document.getElementById('boot')?.remove();
}
boot();
window.__app = app; // memudahkan debug/tes
