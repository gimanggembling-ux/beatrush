#!/usr/bin/env python3
"""
Generator chart otomatis untuk Rhythm Rush.

Membaca file audio (wav/mp3 -> butuh ffmpeg untuk mp3), mendeteksi onset (ketukan/hentakan)
dengan spectral flux per-band, memperkirakan BPM, lalu membuat chart Easy / Medium / Hard
+ chart lawan (opponent) dalam format JSON yang dibaca game.

Pemakaian:
    python tools/generate_chart.py assets/songs/jane.mp3 assets/charts/jane.json
    python tools/generate_chart.py lagu.mp3 out.json --seed 7

Dependensi: numpy, scipy, ffmpeg (di PATH).
Chart bisa kamu edit manual di JSON-nya kalau mau (format: [waktu_ms, lane, panjang_hold_ms]).
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import find_peaks
from scipy.ndimage import uniform_filter1d, median_filter

SR = 22050
N_FFT = 1024
HOP = 256


def load_audio(path):
    tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    tmp.close()
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-vn", "-ac", "1", "-ar", str(SR), tmp.name],
        check=True,
    )
    sr, y = wavfile.read(tmp.name)
    os.unlink(tmp.name)
    return y.astype(np.float32) / 32768.0


def stft_mag(y):
    pad = N_FFT // 2
    yp = np.pad(y, (pad, pad), mode="reflect")
    n_frames = 1 + (len(yp) - N_FFT) // HOP
    win = np.hanning(N_FFT).astype(np.float32)
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(n_frames)[:, None]
    frames = yp[idx] * win
    return np.abs(np.fft.rfft(frames, axis=1)).astype(np.float32)


def band_flux(mag):
    freqs = np.fft.rfftfreq(N_FFT, 1.0 / SR)
    edges = {"low": (30, 220), "mid": (220, 2200), "high": (2200, 9000)}
    out = {}
    logm = np.log1p(30.0 * mag)
    diff = np.maximum(0, logm[1:] - logm[:-1])
    diff = np.vstack([np.zeros((1, diff.shape[1])), diff])
    for name, (lo, hi) in edges.items():
        sel = (freqs >= lo) & (freqs < hi)
        out[name] = diff[:, sel].mean(axis=1)
    return out


def normalize(env):
    env = env - median_filter(env, size=43, mode="nearest")
    env = np.maximum(env, 0)
    scale = np.percentile(env, 98) or 1.0
    return env / scale


def estimate_tempo(env):
    fps = SR / HOP
    e = env - env.mean()
    ac = np.correlate(e, e, mode="full")[len(e) - 1:]
    ac /= ac[0] + 1e-9
    best, best_score = 120.0, -1
    for bpm in np.arange(70, 181, 0.5):
        lag = fps * 60.0 / bpm
        l0 = int(round(lag))
        if l0 < 2 or l0 * 4 >= len(ac):
            continue
        # skor = autokorelasi di lag, 2x lag, 4x lag (kelipatan beat) -> lebih stabil
        s = ac[l0] + 0.5 * ac[2 * l0] + 0.25 * ac[4 * l0]
        # prior ringan ke 90-150 BPM
        s *= 1.0 - 0.15 * abs(np.log2(bpm / 120.0))
        if s > best_score:
            best, best_score = bpm, s
    # fine-tune dengan pencarian phase terbaik
    return float(best)


def best_phase(env, bpm):
    fps = SR / HOP
    period = fps * 60.0 / bpm
    best, best_s = 0.0, -1
    for ph in np.arange(0, period, 0.5):
        pts = np.arange(ph, len(env) - 1, period).astype(int)
        s = env[pts].sum()
        if s > best_s:
            best, best_s = ph, s
    return best / fps  # detik


def rms_env(y):
    fr = 1 + (len(y) - N_FFT) // HOP
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(fr)[:, None]
    r = np.sqrt((y[idx] ** 2).mean(axis=1))
    return uniform_filter1d(r, 6)


def pick_onsets(total, bands):
    fps = SR / HOP
    peaks, props = find_peaks(total, height=0.18, distance=int(0.06 * fps))
    res = []
    for p in peaks:
        lo = bands["low"][p]
        mi = bands["mid"][p]
        hi = bands["high"][p]
        s = lo + mi + hi + 1e-9
        res.append(
            dict(t=p / fps, s=float(total[p]), low=float(lo / s), mid=float(mi / s), high=float(hi / s), idx=int(p))
        )
    return res


def select(onsets, keep_frac, min_gap):
    """Ambil onset terkuat (keep_frac) lalu buang yang terlalu rapat (min_gap detik)."""
    if not onsets:
        return []
    strengths = np.array([o["s"] for o in onsets])
    thr = np.quantile(strengths, 1.0 - keep_frac)
    cand = [o for o in onsets if o["s"] >= thr]
    cand.sort(key=lambda o: o["t"])
    out = []
    for o in cand:
        if out and o["t"] - out[-1]["t"] < min_gap:
            if o["s"] > out[-1]["s"] * 1.6:  # yang jauh lebih kuat menggantikan
                out[-1] = o
            continue
        out.append(o)
    return out


def assign_lanes(notes, rng, difficulty):
    """Lane 0..3 = kiri, bawah, atas, kanan. Band rendah -> kiri/bawah, tinggi -> atas/kanan."""
    lanes = []
    prev = -1
    prev2 = -1
    for i, o in enumerate(notes):
        w = np.array([0.25, 0.25, 0.25, 0.25])
        w[:2] += 0.5 * o["low"]
        w[2:] += 0.5 * o["high"]
        w[1] += 0.2 * o["mid"]
        w[2] += 0.2 * o["mid"]
        if prev >= 0:
            w[prev] *= 0.35 if difficulty == "hard" else 0.12
            # dorong gerak "mengalir" ke lane tetangga
            for d in (-1, 1):
                if 0 <= prev + d < 4:
                    w[prev + d] *= 1.5
        if prev2 >= 0 and prev2 != prev:
            w[prev2] *= 0.8
        w = w / w.sum()
        lane = int(rng.choice(4, p=w))
        lanes.append(lane)
        prev2, prev = prev, lane
    return lanes


def build_chart(onsets, rms, difficulty, bpm, rng):
    eff = bpm
    while eff < 100:  # lagu lambat: pakai kelipatan 2x supaya Hard tetap padat
        eff *= 2
    beat = 60.0 / eff
    cfg = {
        "easy": dict(keep=0.30, gap=max(0.42, beat * 0.9), hold_gap=1.0, hold_ratio=0.62, jumps=0.0, hold_max=0.12),
        "medium": dict(keep=0.55, gap=max(0.24, beat * 0.5), hold_gap=0.75, hold_ratio=0.55, jumps=0.03, hold_max=0.16),
        "hard": dict(keep=0.85, gap=max(0.135, beat * 0.25), hold_gap=0.45, hold_ratio=0.45, jumps=0.09, hold_max=0.20),
    }[difficulty]
    notes = select(onsets, cfg["keep"], cfg["gap"])
    lanes = assign_lanes(notes, rng, difficulty)
    fps = SR / HOP
    out = []
    holds = 0
    for i, (o, ln) in enumerate(zip(notes, lanes)):
        t = o["t"]
        nxt = notes[i + 1]["t"] if i + 1 < len(notes) else t + 3.0
        gap = nxt - t
        length = 0
        if gap >= cfg["hold_gap"] and rng.random() < {"easy": 0.3, "medium": 0.45, "hard": 0.6}[difficulty]:
            a = int((t + 0.12) * fps)
            b = int((nxt - 0.12) * fps)
            if b > a + 2:
                ratio = rms[a:b].mean() / (rms[int(t * fps): int(t * fps) + 6].max() + 1e-9)
                if ratio > cfg["hold_ratio"]:
                    length = int(min(gap - 0.14, 2.4) * 1000)
                    holds += 1
        out.append([int(round(t * 1000)), ln, length])
        # jump (dua note sekaligus) untuk onset yang sangat kuat
        if cfg["jumps"] > 0 and length == 0 and o["s"] > 1.4 and rng.random() < cfg["jumps"] * 6:
            other = (ln + int(rng.integers(1, 4))) % 4
            out.append([int(round(t * 1000)), other, 0])
    out.sort(key=lambda n: (n[0], n[1]))
    return out


def build_opponent(onsets, player_times, rng):
    notes = select(onsets, 0.45, 0.36)
    pt = np.array(player_times) if player_times else np.array([])
    res = []
    prev = -1
    for o in notes:
        if len(pt) and np.min(np.abs(pt - o["t"])) < 0.05:
            pass  # boleh bareng pemain, bagus untuk feel "duet"
        lane = int(rng.integers(0, 4))
        if lane == prev:
            lane = (lane + 1) % 4
        prev = lane
        res.append([int(round(o["t"] * 1000)), lane, 0])
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("out")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--bpm", type=float, default=None, help="paksa BPM jika deteksi meleset")
    args = ap.parse_args()

    rng = np.random.default_rng(args.seed)
    y = load_audio(args.audio)
    dur = len(y) / SR
    mag = stft_mag(y)
    bands = {k: normalize(v) for k, v in band_flux(mag).items()}
    total = normalize(bands["low"] * 0.9 + bands["mid"] * 1.0 + bands["high"] * 0.8)
    bpm = args.bpm or estimate_tempo(total)
    phase = best_phase(total, bpm)
    rms = rms_env(y)
    onsets = pick_onsets(total, bands)
    print(f"durasi {dur:.1f}s | BPM ~{bpm:.1f} | phase {phase*1000:.0f}ms | onset {len(onsets)}")

    chart = {"bpm": round(bpm, 2), "firstBeat": int(phase * 1000), "duration": int(dur * 1000), "difficulties": {}}
    for d in ("easy", "medium", "hard"):
        notes = build_chart(onsets, rms, d, bpm, np.random.default_rng(args.seed + len(d)))
        chart["difficulties"][d] = notes
        holds = sum(1 for n in notes if n[2] > 0)
        print(f"  {d:6s}: {len(notes):4d} note ({len(notes)/dur:.2f}/s), hold {holds}")
    med = chart["difficulties"]["medium"]
    chart["opponent"] = build_opponent(onsets, [n[0] / 1000 for n in med], np.random.default_rng(args.seed + 99))
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w") as f:
        json.dump(chart, f, separators=(",", ":"))
    print("ditulis:", args.out)


if __name__ == "__main__":
    sys.exit(main())
