# Halaman RB Pemda Kalsel (publik)

`rb-pemda.html`: kumpulan LHE dan LKE Reformasi Birokrasi Pemerintah Provinsi dan 13 Kabupaten/Kota se-Kalimantan Selatan. Tidak perlu login.

Sub menu:
- **LHE** (publik): pilih pemda → daftar file LHE per tahun (2017 s.d. tahun terbaru).
- **LKE** (publik): pilih pemda → tahun → tabel No s.d. Capaian Index + baris Indeks RB. Tombol unduh file PDF/Excel LKE bila ada.
- **Perbandingan LKE** (publik): pilih pemda → skor per tahun berjejer, RB General lalu RB Tematik, baris Indeks RB.
- **Upload File** (hanya admin):
  - LHE: pemda + tahun 2017–2027 + file **PDF** (file selain PDF ditolak; dicek ekstensi dan isi file).
  - LKE: pemda + tahun 2023–2027 + **dua file berisi sama**: PDF dan Excel .xlsx. Excel dibaca otomatis (judul kolom No, Komponen, Sub Komponen, Indikator Penilaian, Bobot, Target Baik, Skor, Skor Index, Capaian Index) dan ditampilkan pratinjaunya.
  - Perjanjian Kinerja (PK): tabel 27 indikator RB General Provinsi per tahun (2023–2027). Tiap baris: upload PK (PDF) atau saklar **Belum Diperjanjikan** (nonaktif bila PK sudah diisi). Jabatan penandatangan PIHAK PERTAMA dibaca otomatis dari PDF (`assets/js/pdf-text.js`, hanya PDF berbasis teks) dan bisa diedit. Semua perubahan disimpan sekaligus dengan **Simpan semua**.
- **Status Indikator RB** (hanya yang login): per tahun, status tiap indikator: "Diperjanjikan oleh <jabatan>" (tautan ke PDF), "Belum Diperjanjikan", atau "Belum ada data".
  - File untuk pemda + tahun yang sama menimpa data lama setelah konfirmasi.

**Prototipe:** file unggahan disimpan di IndexedDB browser yang mengunggah (`assets/js/data/berkas.js`), belum dibagi ke pengguna lain. Pada versi final, ganti fungsi di `berkas.js` dengan penyimpanan server.

Pilihan tersimpan di alamat halaman, misalnya `rb-pemda.html#tab=lke&pemda=prov-kalsel&tahun=2025`.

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
