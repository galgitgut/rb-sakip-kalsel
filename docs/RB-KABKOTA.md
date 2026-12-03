# Halaman RB Pemda Kalsel (publik)

`rb-pemda.html`: kumpulan LHE dan LKE Reformasi Birokrasi Pemerintah Provinsi dan 13 Kabupaten/Kota se-Kalimantan Selatan. Tidak perlu login.

Alur pilihan: **Pemerintah daerah → Jenis data**
- **LHE RB**: daftar file LHE per tahun (2017 s.d. tahun terbaru). Tahun tanpa file tampil "Belum ada file LHE".
- **Data LKE → Tahun**: tabel No, Komponen, Sub Komponen, Indikator Penilaian, Bobot, Target Baik, Skor, Skor Index, Capaian Index. Catatan, rekomendasi, dan sanggah tidak dimuat. Kolom yang tidak ada di LKE tahun itu (mis. Target Baik & Capaian Index di 2023) tidak ditampilkan.
- **Perbandingan data**: skor per tahun berjejer (bisa diganti Skor Index / Capaian Index). Tahun baru otomatis muncul di kolom paling kanan.

Pilihan tersimpan di alamat halaman, misalnya `rb-pemda.html#pemda=prov-kalsel&data=lke&tahun=2025`, sehingga tautannya bisa dibagikan.

## Data
Semua data ada di `assets/data/rb-pemda.json`:
- `pemda`: daftar 14 pemerintah daerah (id dipakai di bawah).
- `lhe`: `{ pemda, tahun, file, nomor, tanggal }`, file PDF disimpan di `assets/lhe/<pemda>/LHE_RB_<tahun>.pdf`.
- `indeks`: Indeks RB resmi dari surat LHE `{ pemda, tahun, general, tematik, indeks, predikat, sumber }`.
- `lke`: hasil baca PDF LKE `{ pemda, tahun, kolom, baris[] }`.

## Menambah LKE baru
1. Unduh PDF "Hasil Evaluasi … - LKE KEMENPANRB" dari Portal RB.
2. Jalankan: `python3 tools/build_rb_pemda.py lke <pemda_id> <tahun> <file.pdf>` (butuh `pip install pdfplumber`).
3. Periksa hasilnya di halaman, lalu kirim (commit) `rb-pemda.json`.

## Menambah LHE baru
1. Salin PDF ke `assets/lhe/<pemda_id>/LHE_RB_<tahun>.pdf`.
2. Tambahkan satu baris di bagian `lhe` (dan `indeks` bila ingin menampilkan Indeks RB resmi) pada `rb-pemda.json`.

## Penggabungan indikator di Perbandingan
Indikator digabung lewat `kunci` (nama indikator yang dinormalkan). Nama yang jelas sama tetapi ditulis berbeda diatur di `ALIAS` pada `tools/build_rb_pemda.py`, lalu jalankan `python3 tools/build_rb_pemda.py rebuild`. Indikator yang konsepnya berubah (mis. Tematik 2023 vs 2024) sengaja belum digabung.

Catatan: repositori publik berarti file LHE yang diunggah bisa diunduh siapa saja.
