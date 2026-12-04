// Pengaturan + penyimpanan lokal (localStorage) dengan fallback aman.
export const DEFAULT_SETTINGS = {
  downscroll: false,
  middleScroll: false,
  scrollSpeed: 2.4,
  songRate: 1.0,
  ghostTap: true,
  botplay: false,
  practice: false,
  musicVol: 0.8,
  sfxVol: 0.7,
  hitsound: true,
  offset: 0,
  bgVideo: true,
  bgDim: 0.55,
  splashes: true,
  camBop: true,
  showFps: false,
  menuMusic: true,
  lastDiff: 'medium',
  lastSong: 0,
  // tiap lane: [tombol utama, tombol alternatif] -> KeyboardEvent.code
  keys: [
    ['KeyD', 'ArrowLeft'],
    ['KeyF', 'ArrowDown'],
    ['KeyJ', 'ArrowUp'],
    ['KeyK', 'ArrowRight'],
  ],
};

const KEY = 'beatrush.settings.v1';
const SCORE_KEY = 'beatrush.scores.v1';

function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
function write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } }

export const settings = (() => {
  const saved = read(KEY) || {};
  const s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  for (const k of Object.keys(s)) if (saved[k] !== undefined && typeof saved[k] === typeof s[k]) s[k] = saved[k];
  if (!Array.isArray(s.keys) || s.keys.length !== 4) s.keys = JSON.parse(JSON.stringify(DEFAULT_SETTINGS.keys));
  return s;
})();

export function saveSettings() { write(KEY, settings); }
export function resetSettings() {
  const keepSong = settings.lastSong;
  Object.assign(settings, JSON.parse(JSON.stringify(DEFAULT_SETTINGS)));
  settings.lastSong = keepSong;
  saveSettings();
}

export function getScore(songId, diff) { return (read(SCORE_KEY) || {})[`${songId}:${diff}`] || null; }
export function saveScore(songId, diff, rec) {
  const all = read(SCORE_KEY) || {};
  const k = `${songId}:${diff}`;
  const old = all[k];
  const isBest = !old || rec.score > old.score;
  if (isBest) { all[k] = rec; write(SCORE_KEY, all); }
  return isBest;
}

export function keyLabel(code) {
  if (!code) return '—';
  const map = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'SPACE', Semicolon: ';', Comma: ',', Period: '.', Slash: '/', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=' };
  if (map[code]) return map[code];
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'NUM ').toUpperCase();
}
