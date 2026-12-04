# 🎵 BEAT RUSH — Rhythm Game (ala FNF)

Game rhythm 4-lane yang jalan langsung di browser (HTML5 Canvas + Web Audio). Tanpa instalasi, tanpa build.

## Fitur
- **Menu**: Start (Freeplay), Options, Quit
- **Freeplay**: pilih lagu, level **Easy / Medium / Hard**, rekor tersimpan
- **Adjust speed**: scroll speed (1.0–5.0) dari Freeplay, Options, atau saat pause; **Song rate** 0.5x–1.5x
- **Downscroll / Upscroll** + **Middlescroll**
- Note panjang (hold), judgment Sick/Good/Bad/Awful/Miss, combo, health bar, hit-error bar
- Lawan (opponent) yang auto-main di sisi kiri, karakter yang bergerak sesuai note
- Video latar (untuk lagu yang punya video), pause + hitungan mundur, game over, layar hasil + histogram ketepatan
- Options: volume, hit sound, **audio offset + kalibrasi**, ganti tombol, ghost tapping, practice mode, botplay, dim latar, FPS
- Mendukung **layar sentuh** (HP/tablet: tap 4 kolom layar)

## Kontrol default
| Lane | Tombol |
|---|---|
| Kiri / Bawah / Atas / Kanan | `D F J K` **atau** `← ↓ ↑ →` |
| Pause | `Esc` |
| Freeplay | `↑↓` lagu · `←→` level · `Q/E` speed · `Z/X` rate · `Tab` downscroll · `Enter` main |

## Jalankan di GitHub Pages
1. Buat repo baru di GitHub, upload **seluruh isi folder ini** (termasuk `assets/`, `js/`, `css/`, `.nojekyll`).
2. Repo → **Settings → Pages** → *Build and deployment* → Source: **Deploy from a branch** → Branch: `main` / `(root)` → Save.
3. Tunggu ±1 menit, buka `https://USERNAME.github.io/NAMA-REPO/`.

Jalankan lokal: `python -m http.server 8000` lalu buka `http://localhost:8000` (tidak bisa dengan klik dua kali `index.html`).

## Menambah lagu
1. Taruh mp3 di `assets/songs/` (opsional: mp4 latar & gambar cover).
2. Buat chart otomatis (butuh Python, numpy, scipy, ffmpeg):
   ```
   python tools/generate_chart.py assets/songs/lagu.mp3 assets/charts/lagu.json
   ```
   Kalau BPM meleset: tambahkan `--bpm 128`. Chart berformat `[waktu_ms, lane, panjang_hold_ms]` dan bisa diedit manual.
3. Daftarkan di `assets/songs.json` (salin contoh yang ada).

## Struktur
```
index.html  css/  js/ (main, audio, game, screens/…)  assets/ (songs, charts, songs.json)  tools/generate_chart.py
```

> Catatan: pastikan kamu punya hak memakai lagu/video yang diunggah, terutama bila repo dibuat publik.
