import { app } from '../app.js';
import { W, H, text, rr, drawArrow, LANES, DIFFS, Particles, clamp, lerp, ease, fmtTime } from '../util.js';
import { settings, saveSettings, saveScore } from '../settings.js';
import { drawChar, drawIcon } from '../chars.js';

const WIN = { sick: 0.045, good: 0.09, bad: 0.125, awful: 0.16 };
const MISS_AFTER = 0.17;
const JUDGE = {
  sick: { label: 'SICK!!', color: '#58f0ff', score: 350, acc: 1, hp: 2.0 },
  good: { label: 'GOOD', color: '#7dff7d', score: 200, acc: 0.75, hp: 1.0 },
  bad: { label: 'BAD', color: '#ffb347', score: 100, acc: 0.5, hp: -1.5 },
  awful: { label: 'AWFUL', color: '#ff6b6b', score: 50, acc: 0.25, hp: -3.0 },
  miss: { label: 'MISS', color: '#ff3b3b', score: -10, acc: 0, hp: -5.0 },
};
export const rankFromAcc = (a) => (a >= 98 ? 'S+' : a >= 95 ? 'S' : a >= 90 ? 'A' : a >= 80 ? 'B' : a >= 70 ? 'C' : 'D');

export class GameScreen {
  constructor() { this.allowRepeat = false; this.particles = new Particles(); }

  // ------------------------------------------------------------------ setup
  enter(p) {
    this.song = p.song; this.diff = p.diff; this.chart = p.chart; this.buffer = p.buffer; this.video = p.video;
    this.diffInfo = DIFFS.find((d) => d.id === p.diff);
    this.cover = new Image(); this.cover.src = p.song.cover;
    this.cover.onload = () => this.buildBlur();
    this.deaths = 0;
    this.keyLane = new Map();
    this.ptr = new Map();
    this.restart();
  }
  leave() {
    app.audio.stopSong();
    if (this.video) { try { this.video.pause(); } catch { /* */ } }
  }

  layout() {
    const s = settings;
    this.down = s.downscroll;
    this.strumY = this.down ? H - 100 : 100;
    this.dir = this.down ? -1 : 1;
    this.pps = s.scrollSpeed * 450;
    this.mid = s.middleScroll;
    this.pBase = this.mid ? W / 2 : 1030;
    this.oBase = 250;
    this.SP = 112; this.NS = 98;
  }
  laneX(side, l) { return (side === 'p' ? this.pBase : this.oBase) + (l - 1.5) * this.SP; }

  buildBlur() {
    const im = this.cover;
    if (!im.naturalWidth) return;
    const c = document.createElement('canvas'); c.width = 48; c.height = 27;
    const x = c.getContext('2d');
    const k = Math.max(48 / im.naturalWidth, 27 / im.naturalHeight);
    x.drawImage(im, (48 - im.naturalWidth * k) / 2, (27 - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k);
    this.bgBlur = c;
  }

  restart() {
    this.layout();
    const a = app.audio;
    const mk = (arr) => arr.map(([t, lane, len]) => ({ t: t / 1000, lane, len: len / 1000, state: 0, holding: false, done: false, dropped: false }));
    this.notes = mk(this.chart.difficulties[this.diff] || []);
    this.opp = mk(this.chart.opponent || []);
    this.byLane = [[], [], [], []];
    this.notes.forEach((n) => this.byLane[n.lane].push(n));
    this.ptrs = [0, 0, 0, 0];
    this.oppIdx = 0;
    this.stats = { score: 0, combo: 0, maxCombo: 0, sick: 0, good: 0, bad: 0, awful: 0, miss: 0, judged: 0, accSum: 0, hits: [], holdDrops: 0, holdDone: 0 };
    this.totalNotes = this.notes.length;
    this.health = 50;
    this.laneDown = [false, false, false, false];
    this.strum = Array.from({ length: 4 }, () => ({ press: false, confirm: 0 }));
    this.oppStrum = Array.from({ length: 4 }, () => ({ confirm: 0 }));
    this.pose = { p: -1, pt: 0, o: -1, ot: 0 };
    this.pop = null; this.hitbar = [];
    this.zoom = 0; this.bop = 0; this.lastBeat = -99; this.iconBop = 0;
    this.particles.list = [];
    this.menuSel = 0;
    this.state = 'play';
    this.finishing = false;
    this.rate = settings.songRate;
    this.beat = clamp(60 / (this.chart.bpm || 120), 0.4, 0.7);
    this.lead = this.beat * 4;
    this.tickDone = new Set();
    this.countAnim = null;
    this.songTime = -this.lead * this.rate;
    this.cheat = settings.botplay || settings.practice || this.rate !== 1;
    a.updateVolumes();
    a.startSong(this.buffer, this.rate, this.lead);
    if (this.video) { try { this.video.pause(); this.video.currentTime = 0; this.video.playbackRate = clamp(this.rate, 0.25, 4); } catch { /* */ } this.videoOn = false; }
    this.t = 0;
  }

  // ------------------------------------------------------------------ input
  laneOfKey(code) {
    const k = settings.keys;
    for (let l = 0; l < 4; l++) if (k[l][0] === code || k[l][1] === code) return l;
    return -1;
  }
  keydown(e) {
    if (this.state === 'play') {
      if (e.code === 'Escape' || e.code === 'KeyP') { this.pause(); return; }
      const l = this.laneOfKey(e.code);
      if (l >= 0 && !this.keyLane.has(e.code)) {
        this.keyLane.set(e.code, l);
        this.press(l, e.timeStamp > 1e9 || e.timeStamp <= 0 ? performance.now() : e.timeStamp);
      }
      return;
    }
    if (this.state === 'paused') return this.pauseKey(e);
    if (this.state === 'dead') {
      if (e.code === 'Enter' || e.code === 'Space') { app.audio.sfx('confirm'); this.restart(); }
      else if (e.code === 'Escape') { app.audio.sfx('cancel'); app.go('freeplay'); }
      return;
    }
    if (this.state === 'resume' && e.code === 'Escape') this.pause(true);
  }
  keyup(e) {
    const l = this.keyLane.get(e.code);
    if (l !== undefined) { this.keyLane.delete(e.code); this.release(l); }
  }
  blur() { if (this.state === 'play' || this.state === 'resume') this.pause(); }

  pointerdown(x, y, e) {
    if (this.state === 'play') {
      if (x > W - 110 && y < 90) { this.pause(); return; }
      const l = clamp(Math.floor((x / W) * 4), 0, 3);
      this.ptr.set(e.pointerId, l);
      this.press(l, performance.now());
      return;
    }
    if (this.state === 'paused') {
      const i = this.menuHit(x, y);
      if (i >= 0) { this.menuSel = i; this.pauseActivate(); }
    } else if (this.state === 'dead') {
      if (y > 430 && y < 520) { if (x < W / 2) { this.restart(); } else app.go('freeplay'); }
    }
  }
  pointerup(x, y, e) {
    const l = this.ptr.get(e.pointerId);
    if (l !== undefined) { this.ptr.delete(e.pointerId); this.release(l); }
  }
  menuHit(x, y) {
    for (let i = 0; i < 4; i++) { const cy = 300 + i * 80; if (x > 390 && x < 890 && y > cy - 32 && y < cy + 32) return i; }
    return -1;
  }

  press(lane, perf) {
    this.laneDown[lane] = true;
    this.strum[lane].press = true;
    if (settings.botplay) return;
    const a = app.audio;
    const t = a.timeAt(perf) - settings.offset / 1000;
    const list = this.byLane[lane];
    let i = this.ptrs[lane];
    while (i < list.length && list[i].state !== 0) i++;
    this.ptrs[lane] = i;
    let hit = null;
    for (; i < list.length; i++) {
      const n = list[i];
      if (n.state !== 0) continue;
      const d = t - n.t;
      if (d < -WIN.awful) break;
      if (Math.abs(d) <= WIN.awful) { hit = n; break; }
    }
    if (hit) this.hitNote(hit, t - hit.t);
    else if (!settings.ghostTap) this.missPenalty(lane, true);
  }
  release(lane) { this.laneDown[lane] = false; this.strum[lane].press = false; }

  // ------------------------------------------------------------------ penilaian
  judge(ms) {
    const d = Math.abs(ms);
    return d <= WIN.sick ? 'sick' : d <= WIN.good ? 'good' : d <= WIN.bad ? 'bad' : 'awful';
  }
  hitNote(n, d, auto = false) {
    const jn = auto ? 'sick' : this.judge(d);
    const J = JUDGE[jn];
    n.state = 1;
    const st = this.stats;
    st[jn]++; st.judged++; st.accSum += J.acc; st.score += J.score;
    st.combo++; st.maxCombo = Math.max(st.maxCombo, st.combo);
    this.health = clamp(this.health + J.hp, 0, 100);
    if (!auto) st.hits.push(d * 1000);
    this.strum[n.lane].confirm = 0.14;
    this.pose.p = n.lane; this.pose.pt = 1;
    if (settings.hitsound) app.audio.sfx('hit');
    if (n.len > 0) n.holding = true;
    this.pop = { jn, t: 0, ms: auto ? 0 : d * 1000, combo: st.combo };
    if (!auto) this.hitbar.push({ d: d * 1000, jn, life: 1.4 });
    if (jn === 'sick' && settings.splashes) this.particles.burst(this.laneX('p', n.lane), this.strumY, LANES[n.lane].color);
    else if (settings.splashes && jn === 'good') this.particles.burst(this.laneX('p', n.lane), this.strumY, '#ffffff', 6, 220);
  }
  missNote(n) {
    n.state = 2;
    const st = this.stats;
    st.miss++; st.judged++; st.combo = 0; st.score += JUDGE.miss.score;
    this.health = clamp(this.health + JUDGE.miss.hp, 0, 100);
    this.pose.p = 'miss'; this.pose.pt = 1;
    app.audio.sfx('miss');
    this.pop = { jn: 'miss', t: 0, ms: 0, combo: 0 };
  }
  missPenalty(lane) {
    this.stats.combo = 0; this.stats.score -= 10;
    this.health = clamp(this.health - 2.5, 0, 100);
    this.pose.p = 'miss'; this.pose.pt = 1; app.audio.sfx('miss');
  }
  get acc() { return this.stats.judged ? (this.stats.accSum / this.stats.judged) * 100 : 100; }

  // ------------------------------------------------------------------ pause
  pause(silent) {
    if (this.state !== 'play' && this.state !== 'resume') return;
    app.audio.pauseSong();
    if (this.video) { try { this.video.pause(); } catch { /* */ } }
    this.state = 'paused'; this.menuSel = 0;
    this.keyLane.clear(); this.laneDown.fill(false); this.strum.forEach((s) => { s.press = false; });
    if (!silent) app.audio.sfx('cancel');
  }
  pauseItems() { return ['RESUME', 'RESTART', 'SPEED', 'EXIT TO MENU']; }
  pauseKey(e) {
    const n = 4;
    if (e.code === 'ArrowUp' || e.code === 'KeyW') { this.menuSel = (this.menuSel + n - 1) % n; app.audio.sfx('scroll'); }
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') { this.menuSel = (this.menuSel + 1) % n; app.audio.sfx('scroll'); }
    else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && this.menuSel === 2) this.changeSpeed(e.code === 'ArrowRight' ? 1 : -1);
    else if (e.code === 'Enter' || e.code === 'Space') this.pauseActivate();
    else if (e.code === 'Escape') this.resume();
  }
  changeSpeed(d) {
    settings.scrollSpeed = clamp(Math.round((settings.scrollSpeed + d * 0.1) * 10) / 10, 1, 5);
    this.pps = settings.scrollSpeed * 450; saveSettings(); app.audio.sfx('scroll');
  }
  pauseActivate() {
    app.audio.sfx('confirm');
    if (this.menuSel === 0) this.resume();
    else if (this.menuSel === 1) this.restart();
    else if (this.menuSel === 3) app.go('freeplay');
  }
  resume() {
    this.state = 'resume';
    this.rTicks = new Set();
    app.audio.resumeSong(2.4);
    this.resumeLeft = 2.4;
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    this.t += dt;
    const a = app.audio;
    this.particles.update(dt);
    this.zoom = Math.max(0, this.zoom - dt * 2.2);
    this.bop = Math.max(0, this.bop - dt * 4);
    this.iconBop = Math.max(0, this.iconBop - dt * 5);
    this.pose.pt = Math.max(0, this.pose.pt - dt * 3.2); this.pose.ot = Math.max(0, this.pose.ot - dt * 3.2);
    if (this.pop) this.pop.t += dt;
    for (const h of this.hitbar) h.life -= dt;
    this.hitbar = this.hitbar.filter((h) => h.life > 0);
    for (const s of this.strum) s.confirm = Math.max(0, s.confirm - dt);
    for (const s of this.oppStrum) s.confirm = Math.max(0, s.confirm - dt);

    if (this.state === 'paused') return;
    if (this.state === 'dead') { this.deadT += dt; return; }

    const now = a.time();
    this.songTime = now;

    if (this.state === 'resume') {
      this.resumeLeft -= dt;
      const k = Math.ceil(this.resumeLeft / 0.8);
      if (k >= 1 && k <= 3 && !this.rTicks.has(k)) { this.rTicks.add(k); a.sfx('count' + k); }
      if (this.resumeLeft <= 0) { this.state = 'play'; if (this.video && this.videoOn) { try { this.video.play(); } catch { /* */ } } }
      return;
    }

    // hitungan mundur
    for (let k = 0; k < 4; k++) {
      const tt = -(3 - k) * this.beat * this.rate;
      if (now >= tt && !this.tickDone.has('c' + k)) { this.tickDone.add('c' + k); a.sfx(k < 3 ? 'count' + (3 - k) : 'countGo'); this.countAnim = { k, t: 0 }; }
    }
    if (this.countAnim) this.countAnim.t += dt;

    // video latar
    if (this.video && settings.bgVideo) {
      if (now >= 0 && !this.videoOn) { this.videoOn = true; try { this.video.currentTime = Math.max(0, now); this.video.play(); } catch { /* */ } }
      if (this.videoOn && Math.abs(this.video.currentTime - now) > 0.35 && !this.video.seeking) { try { this.video.currentTime = Math.max(0, now); } catch { /* */ } }
    }

    // beat
    const bl = (60 / (this.chart.bpm || 120)) * (this.chart.bpm < 100 ? 0.5 : 1);
    const bi = Math.floor((now * 1000 - (this.chart.firstBeat || 0)) / (bl * 1000));
    if (bi !== this.lastBeat && now > -0.5) {
      this.lastBeat = bi; this.bop = 1; this.iconBop = 1;
      if (bi % 4 === 0 && settings.camBop) this.zoom = 1;
    }

    // lawan (auto)
    while (this.oppIdx < this.opp.length && this.opp[this.oppIdx].t <= now) {
      const n = this.opp[this.oppIdx++];
      n.state = 1; n.holding = n.len > 0;
      this.oppStrum[n.lane].confirm = Math.max(0.14, n.len);
      this.pose.o = n.lane; this.pose.ot = 1;
    }

    // botplay
    if (settings.botplay) {
      for (const n of this.notes) {
        if (n.state === 0 && n.t <= now) { this.hitNote(n, 0, true); this.strum[n.lane].press = n.len > 0; }
        if (n.t > now + 0.05) break;
      }
      for (const n of this.notes) if (n.holding && now >= n.t + n.len) this.strum[n.lane].press = false;
    }

    // miss
    for (let l = 0; l < 4; l++) {
      const list = this.byLane[l];
      let i = this.ptrs[l];
      while (i < list.length && list[i].state !== 0) i++;
      this.ptrs[l] = i;
      for (; i < list.length; i++) {
        const n = list[i];
        if (n.state !== 0) continue;
        if (n.t < now - settings.offset / 1000 - MISS_AFTER) this.missNote(n);
        else break;
      }
    }

    // hold
    for (const n of this.notes) {
      if (!n.holding) continue;
      const pressed = settings.botplay || this.laneDown[n.lane];
      const end = n.t + n.len;
      if (now >= end - 0.06) {
        n.holding = false; n.done = true; this.stats.holdDone++;
        this.stats.score += 100; this.health = clamp(this.health + 2, 0, 100);
        this.strum[n.lane].confirm = 0.12;
        if (settings.splashes) this.particles.burst(this.laneX('p', n.lane), this.strumY, LANES[n.lane].color, 8, 260);
      } else if (!pressed && now < end - 0.12) {
        n.holding = false; n.dropped = true; this.stats.holdDrops++;
        this.stats.combo = 0; this.health = clamp(this.health - 3, 0, 100);
        this.pose.p = 'miss'; this.pose.pt = 1; app.audio.sfx('miss');
      } else {
        this.stats.score += dt * 120;
        this.health = clamp(this.health + dt * 3, 0, 100);
        this.strum[n.lane].confirm = 0.05;
      }
    }

    // kalah
    if (this.health <= 0 && !settings.practice && !settings.botplay) { this.die(); return; }
    if (settings.practice && this.health < 1) this.health = 1;

    // selesai
    if (!this.finishing && (a.ended || now > this.buffer.duration + 0.4)) this.finish();
  }

  die() {
    this.state = 'dead'; this.deadT = 0; this.deaths++;
    app.audio.stopSong();
    if (this.video) { try { this.video.pause(); } catch { /* */ } }
    app.audio.sfx('fail');
    this.pose.p = 'miss'; this.pose.pt = 1;
  }

  finish() {
    this.finishing = true;
    const st = this.stats, acc = this.acc;
    const rank = rankFromAcc(acc);
    let tag = 'CLEAR';
    if (st.miss === 0 && st.holdDrops === 0) tag = st.good + st.bad + st.awful === 0 ? 'SFC' : 'FC';
    const rec = { score: Math.round(st.score), acc, rank, combo: st.maxCombo };
    let isBest = false, saved = false;
    if (!this.cheat) { isBest = saveScore(this.song.id, this.diff, rec); saved = true; }
    app.audio.stopSong();
    app.go('results', { song: this.song, diff: this.diff, diffInfo: this.diffInfo, stats: st, acc, rank, tag, isBest, saved, cheat: this.cheat, total: this.totalNotes, chart: this.chart, buffer: this.buffer, video: this.video });
  }

  // ------------------------------------------------------------------ draw
  posY(t, now) { return this.strumY + this.dir * (t - now) * this.pps; }

  draw(ctx) {
    const now = this.state === 'paused' ? app.audio.pos0 : this.songTime;
    const col = this.song.colors;
    const bg = this.song.colors;
    // ---------- latar ----------
    ctx.save();
    const camZ = 1 + this.zoom * 0.025;
    ctx.translate(W / 2, H / 2); ctx.scale(camZ, camZ); ctx.translate(-W / 2, -H / 2);
    this.drawBackground(ctx, now);
    // karakter
    const bopP = this.bop * this.bop;
    const px = this.mid ? 1100 : 760, ox = this.mid ? 180 : 530, fy = 650;
    drawChar(ctx, 'opp', ox, fy, 1.0, this.pose.o, this.pose.ot, bopP, this.t, { a: col.b, b: '#241a5a' });
    drawChar(ctx, 'player', px, fy, 1.0, this.state === 'dead' ? 'miss' : this.pose.p, this.pose.pt, bopP, this.t, { a: col.a, b: '#6a1f55' });
    ctx.restore();

    // ---------- HUD ----------
    ctx.save();
    const hz = 1 + this.zoom * 0.012;
    ctx.translate(W / 2, H / 2); ctx.scale(hz, hz); ctx.translate(-W / 2, -H / 2);
    this.drawLanes(ctx, now);
    this.drawHud(ctx, now);
    ctx.restore();

    if (app.isTouch && this.state === 'play') this.drawTouch(ctx);

    if (this.state === 'play' && this.countAnim && this.countAnim.t < 0.9) {
      const c = this.countAnim, k = c.k;
      const label = ['3', '2', '1', 'GO!'][k];
      const s = ease.outBack(clamp(c.t / 0.25, 0, 1));
      ctx.save(); ctx.globalAlpha = 1 - clamp((c.t - 0.5) / 0.4, 0, 1);
      ctx.translate(W / 2, 330); ctx.scale(s, s);
      text(ctx, label, 0, 0, { size: 170, align: 'center', color: k === 3 ? '#7dff7d' : '#ffe066', strokeW: 16, shadow: '#000' });
      ctx.restore();
    }
    if (this.state === 'resume') {
      const k = Math.ceil(this.resumeLeft / 0.8);
      if (k >= 1 && k <= 3) text(ctx, String(k), W / 2, 330, { size: 170, align: 'center', color: '#ffe066', strokeW: 16 });
      else text(ctx, 'SIAP…', W / 2, 330, { size: 90, align: 'center', color: '#ffe066', strokeW: 12 });
    }
    if (this.state === 'paused') this.drawPause(ctx);
    if (this.state === 'dead') this.drawDead(ctx);
  }

  drawBackground(ctx, now) {
    const col = this.song.colors;
    const v = this.video;
    if (v && settings.bgVideo && v.readyState >= 2 && v.videoWidth) {
      const k = Math.max(W / v.videoWidth, H / v.videoHeight);
      const w = v.videoWidth * k, h = v.videoHeight * k;
      ctx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, col.bg); g.addColorStop(1, '#000');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      if (this.bgBlur) { ctx.save(); ctx.globalAlpha = 0.55; ctx.imageSmoothingEnabled = true; ctx.drawImage(this.bgBlur, -40, -40, W + 80, H + 80); ctx.restore(); }
      // partikel melayang
      for (let i = 0; i < 26; i++) {
        const sp = 18 + (i * 37) % 40, x = ((i * 197) % W) + Math.sin(this.t * 0.5 + i) * 30;
        const y = H - ((this.t * sp + i * 91) % (H + 80)) + 40, r = 6 + (i * 13) % 26;
        ctx.globalAlpha = 0.08 + 0.05 * Math.sin(this.t + i) + this.bop * 0.05;
        ctx.fillStyle = i % 2 ? col.a : col.b; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // redup + kilatan beat
    ctx.fillStyle = `rgba(0,0,0,${settings.bgDim})`; ctx.fillRect(-40, -40, W + 80, H + 80);
    if (this.bop > 0) { ctx.globalAlpha = this.bop * this.bop * 0.07; ctx.fillStyle = col.a; ctx.fillRect(-40, -40, W + 80, H + 80); ctx.globalAlpha = 1; }
    // lantai
    const f = ctx.createLinearGradient(0, 600, 0, H);
    f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,0.65)');
    ctx.fillStyle = f; ctx.fillRect(-40, 600, W + 80, H - 560);
  }

  drawStrum(ctx, x, y, lane, st, isPlayer) {
    const ns = this.NS;
    const L = LANES[lane];
    if (st.confirm > 0) {
      const k = clamp(st.confirm / 0.14, 0, 1);
      drawArrow(ctx, lane, x, y, ns * (1.05 + 0.08 * k), { fill: L.color, fill2: L.dark, glow: L.color, glowSize: 30, shine: true, stroke: '#fff' });
    } else if (isPlayer && st.press) {
      drawArrow(ctx, lane, x, y, ns * 0.92, { fill: L.dark, fill2: '#000', stroke: L.color, alpha: 0.95 });
    } else {
      drawArrow(ctx, lane, x, y, ns, { fill: 'rgba(0,0,0,0.35)', stroke: 'rgba(255,255,255,0.55)', alpha: 0.9 });
    }
  }

  drawNote(ctx, n, side, now) {
    const x = this.laneX(side, n.lane), L = LANES[n.lane];
    const y = this.posY(n.t, now);
    const off = this.NS * 1.4;
    const yEnd = n.len > 0 ? this.posY(n.t + n.len, now) : y;
    const lo = Math.min(y, yEnd), hi = Math.max(y, yEnd);
    if (hi < -off || lo > H + off) return;
    const dead = n.state === 2 || n.dropped;
    if (n.len > 0) {
      const a = n.state === 1 ? this.posY(Math.max(n.t, now), now) : y;
      const top = Math.min(a, yEnd), bot = Math.max(a, yEnd);
      if (bot - top > 2 && (n.state !== 1 || n.holding)) {
        const bw = 38;
        ctx.save();
        ctx.globalAlpha = dead ? 0.3 : n.holding ? 1 : 0.85;
        const g = ctx.createLinearGradient(x - bw / 2, 0, x + bw / 2, 0);
        g.addColorStop(0, dead ? '#555' : L.dark); g.addColorStop(0.5, dead ? '#888' : L.color); g.addColorStop(1, dead ? '#555' : L.dark);
        ctx.fillStyle = g;
        if (n.holding) { ctx.shadowColor = L.color; ctx.shadowBlur = 18; }
        rr(ctx, x - bw / 2, top, bw, bot - top, 16); ctx.fill();
        ctx.shadowBlur = 0; ctx.lineWidth = 3; ctx.strokeStyle = dead ? '#777' : '#fff'; ctx.globalAlpha *= 0.7; ctx.stroke();
        ctx.restore();
      }
    }
    if (n.state === 1) return;
    drawArrow(ctx, n.lane, x, y, this.NS, {
      fill: dead ? '#666' : L.color, fill2: dead ? '#333' : L.dark, shine: !dead, alpha: dead ? 0.4 : 1, stroke: dead ? '#999' : '#fff',
    });
  }

  drawLanes(ctx, now) {
    // lajur gelap di belakang lane
    const sides = this.mid ? ['p'] : ['o', 'p'];
    for (const s of sides) {
      const x0 = this.laneX(s, 0) - this.SP / 2, w = this.SP * 4;
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(x0, 0, w, H);
    }
    // strums
    for (let l = 0; l < 4; l++) {
      if (!this.mid) this.drawStrum(ctx, this.laneX('o', l), this.strumY, l, this.oppStrum[l], false);
      this.drawStrum(ctx, this.laneX('p', l), this.strumY, l, this.strum[l], true);
    }
    // note lawan (disembunyikan saat middlescroll)
    if (!this.mid) {
      for (const n of this.opp) {
        if (n.t - now > 3.5) break;
        if (n.state === 1 && (n.len === 0 || now > n.t + n.len)) continue;
        this.drawOppNote(ctx, n, now);
      }
    }
    // note pemain
    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      if (n.t - now > 3.5) continue;
      if (n.state === 2 && now - n.t > 1.2) continue;
      if (n.state === 1 && !n.holding && !n.len) continue;
      if (n.state === 1 && !n.holding && n.len && n.done) continue;
      this.drawNote(ctx, n, 'p', now);
    }
    this.particles.draw(ctx);
  }

  drawOppNote(ctx, n, now) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    this.drawNote(ctx, n, 'o', now);
    ctx.restore();
  }

  drawHud(ctx, now) {
    const s = settings, st = this.stats, col = this.song.colors;
    const barY = this.down ? 70 : 650;
    const barX = 340, barW = 600, barH = 20;
    // health bar
    ctx.fillStyle = '#000'; rr(ctx, barX - 6, barY - 6, barW + 12, barH + 12, 14); ctx.fill();
    ctx.fillStyle = col.b; rr(ctx, barX, barY, barW, barH, 10); ctx.fill();
    const split = barX + barW * (1 - this.health / 100);
    ctx.save(); rr(ctx, barX, barY, barW, barH, 10); ctx.clip();
    ctx.fillStyle = col.a; ctx.fillRect(split, barY, barX + barW - split, barH);
    ctx.restore();
    const ib = 1 + this.iconBop * 0.2;
    const hp = this.health;
    ctx.save(); ctx.translate(split - 30, barY + barH / 2); ctx.scale(ib, ib);
    drawIcon(ctx, 'opp', 0, 0, 64, hp > 80 ? 'sad' : 'normal', { a: col.b }, false); ctx.restore();
    ctx.save(); ctx.translate(split + 30, barY + barH / 2); ctx.scale(ib, ib);
    drawIcon(ctx, 'player', 0, 0, 64, hp < 20 ? 'sad' : hp > 80 ? 'happy' : 'normal', { a: col.a }, true); ctx.restore();

    // skor
    const ty = barY + (this.down ? 52 : 46);
    const txt = `Skor: ${Math.round(st.score).toLocaleString('id-ID')}   •   Miss: ${st.miss}   •   Akurasi: ${this.acc.toFixed(1)}% [${rankFromAcc(this.acc)}]`;
    text(ctx, txt, W / 2, ty, { size: 22, align: 'center', strokeW: 4 });
    const tags = [];
    if (s.botplay) tags.push('BOTPLAY'); if (s.practice) tags.push('PRACTICE'); if (this.rate !== 1) tags.push(this.rate.toFixed(2) + 'x');
    if (tags.length) text(ctx, tags.join(' · '), W / 2, this.down ? barY + 90 : barY - 40, { size: 22, align: 'center', color: '#ffe066', strokeW: 4 });

    // time bar + judul
    const tbY = this.down ? H - 26 : 26;
    const dur = this.buffer.duration, prog = clamp(now / dur, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; rr(ctx, 500, tbY - 8, 280, 16, 8); ctx.fill();
    ctx.fillStyle = this.diffInfo.color; rr(ctx, 500, tbY - 8, Math.max(8, 280 * prog), 16, 8); ctx.fill();
    text(ctx, `${this.song.title} · ${this.diffInfo.label}`, W / 2, tbY + (this.down ? -26 : 28), { size: 20, align: 'center', strokeW: 4, alpha: 0.9 });
    text(ctx, `${fmtTime(Math.max(0, now))} / ${fmtTime(dur)}`, 490, tbY, { size: 16, align: 'right', strokeW: 3, alpha: 0.8 });

    // popup judgment + combo
    const p = this.pop;
    if (p && p.t < 0.9) {
      const J = JUDGE[p.jn];
      const k = ease.outBack(clamp(p.t / 0.2, 0, 1)), fade = 1 - clamp((p.t - 0.5) / 0.4, 0, 1);
      ctx.save(); ctx.globalAlpha = fade; ctx.translate(W / 2, 185); ctx.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k);
      text(ctx, J.label, 0, 0, { size: 62, align: 'center', color: J.color, strokeW: 9, shadow: J.color });
      if (p.jn !== 'miss' && p.ms) text(ctx, (p.ms > 0 ? '+' : '') + p.ms.toFixed(0) + ' ms', 0, 46, { size: 20, align: 'center', strokeW: 3, alpha: 0.85, color: p.ms > 0 ? '#ffb3b3' : '#b3d4ff' });
      ctx.restore();
      if (p.combo >= 5 && p.jn !== 'miss') {
        ctx.save(); ctx.globalAlpha = fade; text(ctx, `${p.combo} COMBO`, W / 2, 268, { size: 40 + Math.min(20, p.combo / 10), align: 'center', color: '#fff', strokeW: 7 }); ctx.restore();
      }
    }

    // hit error bar
    const hbY = this.down ? 165 : 566, hbW = 240;
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; rr(ctx, W / 2 - hbW / 2, hbY - 4, hbW, 8, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(W / 2 - 1, hbY - 12, 2, 24);
    for (const h of this.hitbar) {
      ctx.globalAlpha = clamp(h.life, 0, 1);
      ctx.fillStyle = JUDGE[h.jn].color;
      ctx.fillRect(W / 2 + clamp(h.d / 160, -1, 1) * (hbW / 2) - 2, hbY - 11, 4, 22);
    }
    ctx.globalAlpha = 1;
  }

  drawTouch(ctx) {
    ctx.save(); ctx.globalAlpha = 0.14;
    for (let i = 1; i < 4; i++) { ctx.fillStyle = '#fff'; ctx.fillRect((W / 4) * i - 1, 0, 2, H); }
    ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.6; ctx.fillStyle = '#000'; rr(ctx, W - 100, 14, 80, 56, 14); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(W - 76, 28, 10, 28); ctx.fillRect(W - 54, 28, 10, 28); ctx.restore();
  }

  drawPause(ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, W, H);
    text(ctx, 'PAUSED', W / 2, 130, { size: 90, align: 'center', color: '#ff6fb5', strokeW: 12 });
    text(ctx, `${this.song.title} — ${this.diffInfo.label}`, W / 2, 205, { size: 32, align: 'center', color: this.diffInfo.color, strokeW: 5 });
    text(ctx, `Percobaan gagal: ${this.deaths}`, W / 2, 242, { size: 20, align: 'center', alpha: 0.7, strokeW: 3 });
    this.pauseItems().forEach((it, i) => {
      const y = 300 + i * 80, on = i === this.menuSel;
      ctx.fillStyle = on ? 'rgba(255,111,181,0.35)' : 'rgba(255,255,255,0.07)'; rr(ctx, 390, y - 32, 500, 64, 18); ctx.fill();
      if (on) { ctx.strokeStyle = '#ff6fb5'; ctx.lineWidth = 3; ctx.stroke(); }
      const label = it === 'SPEED' ? `◀  SPEED  ${settings.scrollSpeed.toFixed(1)}  ▶` : it;
      text(ctx, label, W / 2, y + 1, { size: 38, align: 'center', color: on ? '#fff' : '#cbb8ff', strokeW: 6 });
    });
    text(ctx, '↑↓ pilih · ENTER · ESC lanjut', W / 2, 690, { size: 20, align: 'center', alpha: 0.7, strokeW: 3 });
  }

  drawDead(ctx) {
    const k = clamp(this.deadT / 0.8, 0, 1);
    ctx.fillStyle = `rgba(40,0,0,${0.75 * k})`; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalAlpha = k; ctx.translate(W / 2, 260 + (1 - k) * -40);
    text(ctx, 'GAME OVER', 0, 0, { size: 120, align: 'center', color: '#ff5050', strokeW: 14, shadow: '#f00' });
    ctx.restore();
    if (this.deadT > 0.8) {
      ['COBA LAGI  (ENTER)', 'KELUAR  (ESC)'].forEach((l, i) => {
        const x = W / 2 + (i ? 240 : -240);
        ctx.fillStyle = i ? 'rgba(255,255,255,0.12)' : '#ff4fa3'; rr(ctx, x - 200, 430, 400, 80, 20); ctx.fill();
        text(ctx, l, x, 471, { size: 32, align: 'center', strokeW: 5 });
      });
      text(ctx, `Akurasi ${this.acc.toFixed(1)}%  ·  Combo maks ${this.stats.maxCombo}`, W / 2, 360, { size: 28, align: 'center', strokeW: 4, alpha: 0.9 });
    }
  }
}
