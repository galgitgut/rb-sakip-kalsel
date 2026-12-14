// Tahun yang sedang dilihat di aplikasi: 2026 = arsip Renaksi format lama, 2027 = skema baru.
export const TAHUN_PILIHAN = [2026, 2027];
const KEY = 'rbsakip:tahun';
export function getTahun() {
  try { const t = Number(localStorage.getItem(KEY)); if (TAHUN_PILIHAN.includes(t)) return t; } catch { /* abaikan */ }
  return 2026;
}
export function setTahun(t) { try { localStorage.setItem(KEY, String(t)); } catch { /* abaikan */ } }
