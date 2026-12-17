# KaRamBa RB · Kanal Aplikasi RB Kalsel (prototipe)

Prototipe aplikasi Reformasi Birokrasi (RB) Pemerintah Provinsi Kalimantan Selatan yang terintegrasi dengan data kinerja SAKIP (Sinergi).

**Konsep inti:** rencana aksi RB General dan RB Tematik tidak diketik ulang. Rencana aksi disusun dengan **men-tag sub kegiatan** PD pengampu yang sudah ada di Sinergi. Target triwulan, anggaran, dan realisasinya ikut tertarik dari Sinergi. Hasilnya bisa diekspor langsung ke **template KemenPANRB**.

> Prototipe tahap 1: data tersimpan di browser masing-masing pengguna, data Sinergi masih dummy. Login sudah memakai username + password yang disiapkan admin, tetapi pemeriksaannya masih di browser (tahap 2 pindah ke server).

## Halaman

| Halaman | Akses | Fungsi |
|---|---|---|
| `index.html` — Beranda publik | Semua orang | Filter "data realisasi sampai triwulan", tab Ringkasan / Per Koordinator / Per Indikator / Perlu Perhatian, unduh PDF, tren per triwulan, per sub komponen & per tema, infografis & galeri |
| `rb-pemda.html` — RB Pemda Kalsel | Semua orang | LHE (file PDF), tabel LKE per tahun, dan perbandingan skor antartahun untuk Provinsi + 13 Kab/Kota. Lihat `docs/RB-KABKOTA.md` |
| `app.html#/rb-general/tabel` | Admin & PD | Tabel Rencana Aksi General per indikator: Target/Baseline, Rencana Aksi, Output, Target TW, Jumlah Anggaran, Sub Kegiatan, Koordinator (filter, unduh .xlsx) |
| `app.html#/rb-general/tagging` | PD pengampu | Tag sub kegiatan (bisa pilih banyak sekaligus); anggaran pagu penuh atau manual |
| `app.html#/rb-tematik/tabel` | Admin & PD | Tabel Rencana Aksi Tematik: tema → indikator roadmap → permasalahan → rencana aksi |
| `app.html#/rb-tematik/isian` | PD pengampu | Isian permasalahan, indikator permasalahan, rencana aksi + fokus intervensi |
| `app.html#/realisasi/general` · `/tematik` | Admin & PD | Rencana aksi + realisasi output & anggaran per triwulan (hanya baca, unduh .xlsx) |
| `app.html#/admin/…` | Admin | Satu halaman dengan tab: Verifikasi, Pengguna, Master Indikator, Hak Akses & Pembagian, Ekspor KemenPANRB, Infografis Beranda, Impor Sinergi & Data |

Setelah login, Beranda memakai menu yang sama dengan aplikasi (tanpa tombol Masuk).

## Login & akun

- Admin membuat akun di **Admin → Pengguna**: satuan, atau sekaligus untuk semua PD pengampu yang belum punya akun. Password acak ditampilkan **sekali** (bisa disalin/diunduh .xlsx).
- Admin bisa reset password, menonaktifkan/mengaktifkan akun, dan membuka akun yang terkunci.
- Akun baru / hasil reset wajib mengganti password saat login pertama. Setiap pengguna bisa **Ganti password** dari menu atas.
- Password disimpan sebagai hash PBKDF2-SHA256 + salt. 5 kali salah → akun terkunci 10 menit. Reset password / nonaktif mengeluarkan semua sesi akun itu.
- **Sementara (uji coba): password ditangguhkan.** Login cukup dengan username terdaftar. Skema password tetap tersimpan; aktifkan lagi dengan `PASSWORD_DITANGGUHKAN = false` di `assets/js/config.js`.
- Username akun PD = kode PD (mis. `diskominfo`, `biro-org`). Password awal dibagikan admin (tidak dicantumkan di repositori) dan wajib diganti saat login pertama.
- Peran: **Admin** (verifikator, kelola pengguna & data) dan **PD** (termasuk Biro Organisasi sebagai pengampu indikator).
- Data rencana aksi awal kosong. Contoh bisa dimuat ulang di **Admin → Impor Sinergi & Data → Isi ulang data contoh** (sumber: `assets/data/contoh-renaksi.json`).

## Renaksi 2026 (arsip format lama)

Pilihan tahun **2026 | 2027** di menu atas. Tahun 2026 menampilkan menu **Renaksi 2026** (Renaksi General, Renaksi Tematik, Realisasi Indikator) dari file Renaksi RB 2026 (revisi Sept) dan Realisasi TW IV; admin bisa memperbaiki isian. Beranda publik menampilkan data 2026. Tahun 2027 menampilkan skema baru.
Data dibangun dengan `python3 tools/build_renaksi_2026.py <Renaksi.xlsx> <Realisasi.xlsx>` → `assets/data/renaksi-2026.json`.

## Analisis AI (OpenAI) — khusus admin

- **Admin → Pengaturan AI**: API key OpenAI (prototipe: hanya tersimpan di browser admin), model, harga per 1 juta token (perkiraan biaya), batas predikat Indeks RB.
- **RB Pemda Kalsel → LKE**: *Analisis LKE dengan AI* (potensi nilai hilang, sub komponen terlemah, jarak ke predikat berikutnya). Khusus Provinsi tahun 2025: *Kesesuaian Rencana Aksi 2026* (Renaksi 2026 + realisasi vs skor, catatan & rekomendasi LKE 2025).
- **RB Pemda Kalsel → Perbandingan LKE**: *Analisis tren dengan AI* (tren per indikator, perubahan instrumen/bobot, pendorong naik-turun Indeks RB, proyeksi).
- Angka dihitung aplikasi (`assets/js/rb-pemda.js`), AI hanya menafsirkan (`assets/js/ai.js`). Hasil terakhir disimpan per jenis/pemda/tahun, siap dijadikan **slot Laporan** untuk user (rencana).

**Rencana lanjutan (menunggu data lengkap):**
- No. 11: catatan & rekomendasi LHE → isu PETA Banua dan draf Rencana Aksi 2027 per indikator (setelah PETA Banua 2027 terisi).
- No. 12: benchmark Provinsi vs kab/kota (setelah LKE kab/kota diunggah).
- Versi final: panggilan OpenAI lewat perantara server (key tidak di browser).

## PETA Banua (Pemetaan Isu dan Tantangan Aktual Banua)

Isian manual per indikator RB General yang diampu: **Indikator → Isu Strategis/Bottleneck → Rencana Aksi → Indikator Output** (satuan, target TW I–IV, jumlah anggaran). Setiap isu minimal punya satu rencana aksi. Popup Input Rencana Aksi menampilkan catatan & rekomendasi LHE 2025 (`assets/data/pengingat-lhe.json`, dibangun dengan `python3 tools/build_rb_pemda.py pengingat <LKE.pdf> 2025`).

## Sumber data awal

- **Asli:** 27 indikator RB General & pengampunya; 6 tema & 7 indikator roadmap RB Tematik; 39 permasalahan dan 40 rencana aksi Tematik (dari template RB Tematik 2026, termasuk ID portal).
- **Dummy:** sub kegiatan RB General, realisasi, tag RB General, dan format impor Sinergi.
- Hilirisasi sementara hanya Bappeda dan Dinas Perindustrian (baris Disbunnak & BKD tidak dimuat).

Data awal dibuat dengan `tools/build_seed.py` → `assets/data/seed.json`.

## Struktur

```
index.html, app.html        halaman
assets/css/style.css        tampilan
assets/js/config.js         pengaturan (mode data, tahun, triwulan berjalan)
assets/js/data/store.js     SATU-SATUNYA pintu akses data (ganti adapter di sini)
assets/js/auth.js           login, hash password, sesi, kelola akun
assets/js/nav.js            menu atas (dipakai Beranda & aplikasi)
assets/js/calc.js           rumus capaian, kelengkapan pelaporan, serapan
assets/js/ringkasan.js      isi Beranda (ringkasan, per koordinator, per indikator, perlu perhatian)
assets/js/excel.js          ekspor template KemenPANRB & impor
assets/js/xlsx-lite.js      penulis/pembaca .xlsx ringan (di atas JSZip)
assets/js/pages/*.js        halaman aplikasi
assets/data/seed.json       data awal
assets/vendor/jszip.min.js  JSZip 3.10.1 (MIT)
docs/                       panduan & model data
```

Tanpa proses build: cukup file statis. Bisa dihosting di GitHub Pages, Firebase Hosting, atau server mana pun.

## Menjalankan di komputer sendiri

```bash
python3 -m http.server 8000
# buka http://localhost:8000
```

(Harus lewat server lokal, bukan dobel-klik file, karena memakai modul JavaScript.)

## Dokumen

- [docs/PANDUAN-DEPLOY.md](docs/PANDUAN-DEPLOY.md) — langkah menayangkan prototipe di GitHub Pages
- [docs/MODEL-DATA.md](docs/MODEL-DATA.md) — model data & aturan perhitungan, untuk pengembang 2027
- [docs/PANDUAN-FIREBASE.md](docs/PANDUAN-FIREBASE.md) — rencana tahap 2 (login & database bersama)
