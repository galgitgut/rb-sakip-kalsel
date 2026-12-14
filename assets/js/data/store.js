// Lapisan data. SEMUA akses data aplikasi lewat file ini.
// Saat pindah ke Firebase atau ke API pengembang, cukup ganti adapter di bawah,
// halaman-halaman lain tidak perlu diubah.
//
// Koleksi: pd, indikator, akses, subkegiatan, tag, permasalahan, infografis, imporLog, eksporStatus, pengguna, isu, rbUmum
// Bentuk tiap koleksi dijelaskan di docs/MODEL-DATA.md
import { DATA_MODE } from '../config.js';

const KEY = 'rbsakip:v5'; // naikkan versi bila bentuk data berubah
const COLLECTIONS = ['pd', 'indikator', 'akses', 'subkegiatan', 'tag', 'permasalahan', 'infografis', 'imporLog', 'eksporStatus', 'pengguna', 'isu', 'rbUmum'];
let cache = null;

// ---------- adapter lokal (localStorage) ----------
const localAdapter = {
  async load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { /* mode privat */ }
    if (raw) {
      try { return JSON.parse(raw); } catch (e) { /* data rusak → muat ulang seed */ }
    }
    return await loadSeed();
  },
  async persist(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      throw new Error('Penyimpanan browser penuh atau tidak diizinkan. Kecilkan gambar infografis atau reset data.');
    }
  },
  async clear() {
    try { localStorage.removeItem(KEY); } catch (e) { /* abaikan */ }
  },
};

async function loadSeed() {
  const url = new URL('../../data/seed.json', import.meta.url);
  const res = await fetch(url);
  if (!res.ok) throw new Error('Gagal memuat data awal (seed.json).');
  return res.json();
}

function adapter() {
  if (DATA_MODE === 'firebase') {
    // Tahap 2: lihat docs/PANDUAN-FIREBASE.md dan assets/js/data/firebase-adapter.js
    throw new Error('Mode Firebase belum diaktifkan pada prototipe ini.');
  }
  return localAdapter;
}

// ---------- API publik ----------
export async function init() {
  if (cache) return cache;
  cache = await adapter().load();
  for (const c of COLLECTIONS) if (!Array.isArray(cache[c])) cache[c] = [];
  return cache;
}

export const meta = () => cache.meta || {};
export const extra = (key) => cache[key];
export const all = (col) => cache[col];
export const get = (col, id) => cache[col].find((d) => d.id === id) || null;
export const where = (col, fn) => cache[col].filter(fn);

export async function save(col, doc) {
  if (!doc.id) doc.id = newId(col);
  const list = cache[col];
  const i = list.findIndex((d) => d.id === doc.id);
  if (i >= 0) list[i] = { ...list[i], ...doc }; else list.push(doc);
  await adapter().persist(cache);
  return doc;
}

export async function saveMany(col, docs) {
  for (const doc of docs) {
    if (!doc.id) doc.id = newId(col);
    const list = cache[col];
    const i = list.findIndex((d) => d.id === doc.id);
    if (i >= 0) list[i] = { ...list[i], ...doc }; else list.push(doc);
  }
  await adapter().persist(cache);
}

export async function remove(col, id) {
  cache[col] = cache[col].filter((d) => d.id !== id);
  await adapter().persist(cache);
}

export async function replaceAll(col, docs) {
  cache[col] = docs;
  await adapter().persist(cache);
}

export async function reset() {
  await adapter().clear();
  cache = null;
  return init();
}

export function exportAll() {
  return JSON.parse(JSON.stringify(cache));
}

export function newId(col) {
  return `${col.slice(0, 3)}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// File data statis di assets/data/ (dibangun dengan skrip di tools/).
const refCache = {};
async function refData(name) {
  if (refCache[name]) return refCache[name];
  const res = await fetch(new URL(`../../data/${name}.json`, import.meta.url));
  if (!res.ok) throw new Error(`Gagal memuat ${name}.json`);
  refCache[name] = await res.json();
  return refCache[name];
}
// LHE & LKE RB Pemda Kalsel (halaman publik)
export const rbPemda = () => refData('rb-pemda');
// Catatan & rekomendasi LHE per indikator (popup Input Rencana Aksi RB Umum)
export const pengingatLhe = () => refData('pengingat-lhe');

// Isi ulang data contoh rencana aksi (tag General, permasalahan & RA Tematik, isu & RA RB Umum).
// Data yang sudah ada pada koleksi tersebut DIGANTI seluruhnya.
export async function isiUlangContoh() {
  const c = await refData('contoh-renaksi');
  for (const col of ['tag', 'permasalahan', 'isu', 'rbUmum']) cache[col] = JSON.parse(JSON.stringify(c[col] || []));
  await adapter().persist(cache);
}
export async function kosongkanRenaksi() {
  for (const col of ['tag', 'permasalahan', 'isu', 'rbUmum']) cache[col] = [];
  await adapter().persist(cache);
}

// ---------- Arsip Renaksi 2026 (format lama) ----------
// Dimuat dari assets/data/renaksi-2026.json saat pertama dibutuhkan, lalu disimpan bersama data lain
// sehingga hasil edit admin tetap ada. Koleksi: ra26Ind, ra26G, ra26Tema, ra26T, ra26RI.
const ARSIP26 = { ra26Ind: 'indikator', ra26G: 'general', ra26Tema: 'tema', ra26T: 'tematik', ra26RI: 'realisasiIndikator' };
export async function ensure2026({ reset = false } = {}) {
  await init();
  if (!reset && Array.isArray(cache.ra26G) && cache.ra26G.length) return;
  const d = await refData('renaksi-2026');
  for (const [col, k] of Object.entries(ARSIP26)) cache[col] = JSON.parse(JSON.stringify(d[k] || []));
  cache.ra26Sumber = d.sumber;
  await adapter().persist(cache);
}
