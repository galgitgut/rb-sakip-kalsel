// Konfigurasi aplikasi.
// DATA_MODE:
//   'local'    → data disimpan di browser (localStorage). Untuk prototipe tahap 1.
//   'firebase' → data disimpan di Firestore. Isi FIREBASE_CONFIG lalu ganti mode (tahap 2).
export const DATA_MODE = 'local';

export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

// SEMENTARA untuk uji coba: password DITANGGUHKAN. Login cukup dengan username terdaftar.
// Skema password (hash, salt, kunci 5x salah, wajib ganti) tetap tersimpan dan aktif lagi bila diubah ke false.
export const PASSWORD_DITANGGUHKAN = true;

export const APP = {
  nama: 'KaRamBa RB',
  tagline: 'Kanal Aplikasi RB Kalsel',
  instansi: 'Pemerintah Provinsi Kalimantan Selatan',
  pengelola: 'Biro Organisasi Sekretariat Daerah Provinsi Kalimantan Selatan',
  tahun: 2026,
  // Triwulan berjalan untuk perhitungan capaian (1–4).
  triwulanBerjalan: 3,
};
