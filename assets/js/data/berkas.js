// Penyimpanan file unggahan halaman RB Pemda Kalsel (LHE, LKE, Perjanjian Kinerja).
// PROTOTIPE: file disimpan di IndexedDB browser yang mengunggah saja (belum dibagi ke pengguna lain).
// Versi final: ganti fungsi-fungsi di file ini dengan pemanggilan server/penyimpanan pengembang.
//
// Bentuk data: { key: '<jenis>:<pemda>:<tahun>', jenis: 'lhe'|'lke-pdf'|'lke-xlsx'|'pk', pemda, tahun,
//               nama, ukuran, tipe, blob, diunggah, oleh, lke?: { kolom, baris } }
const DB = 'rbsakip-berkas';
const STORE = 'berkas';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) { rej(new Error('Browser ini tidak mendukung penyimpanan file.')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
function tx(mode, fn) {
  return open().then((d) => new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  }));
}

export const keyOf = (jenis, pemda, tahun) => `${jenis}:${pemda}:${tahun}`;
export async function semua() {
  try { return await tx('readonly', (s) => s.getAll()); } catch { return []; }
}
export const simpan = (doc) => tx('readwrite', (s) => s.put(doc));
export const hapus = (key) => tx('readwrite', (s) => s.delete(key));
