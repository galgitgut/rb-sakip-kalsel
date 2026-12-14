// Menu atas untuk pengguna yang sudah login — dipakai di Beranda (index.html) dan aplikasi (app.html).
import { esc, openDialog, toast } from './util.js';
import { APP } from './config.js';
import { logout, changeMyPassword, MIN_PW } from './auth.js';
import { getTahun, setTahun, TAHUN_PILIHAN } from './tahun.js';

// tahun: menu hanya tampil pada tahun itu (tanpa tahun = semua tahun)
export const NAV = [
  { key: 'renaksi-2026', label: 'Renaksi 2026', roles: ['admin', 'pd'], tahun: 2026 },
  { key: 'rb-general', label: 'Renaksi General', roles: ['admin', 'pd'], tahun: 2027 },
  { key: 'rb-tematik', label: 'Renaksi Tematik', roles: ['admin', 'pd'], tahun: 2027 },
  { key: 'rb-umum', label: 'PETA Banua', roles: ['admin', 'pd'], tahun: 2027 },
  { key: 'realisasi', label: 'Realisasi RB', roles: ['admin', 'pd'], tahun: 2027 },
  { key: 'admin', label: 'Admin', roles: ['admin'] },
];

export const LOGO = '<img class="mark" src="assets/img/logo-rb-192.png" width="52" height="52" alt="Logo Reformasi Birokrasi Provinsi Kalimantan Selatan">';

// Halaman publik (tanpa login), tampil paling kiri di menu.
export const PUBLIC_PAGES = [['beranda', 'index.html', 'Beranda'], ['rb-pemda', 'rb-pemda.html', 'RB Pemda Kalsel']];

// active: 'beranda', 'rb-pemda', atau salah satu key NAV
const brand = () => `<a class="logo" href="index.html">${LOGO}<span class="brand"><b>${esc(APP.nama)}</b><span>${esc(APP.tagline)}</span></span></a>`;
const link = ([k, href, l], active) => `<a href="${href}" ${active === k ? 'aria-current="page"' : ''}>${l}</a>`;

// Akun PD: "RB Pemda Kalsel" dipisah dari deretan menu, menjadi tombol sendiri di paling kanan.
// Admin: tetap di deretan menu.
export function topbarHtml(user, active) {
  const th = getTahun();
  const items = NAV.filter((n) => n.roles.includes(user.role) && (!n.tahun || n.tahun === th));
  const pisah = user.role !== 'admin';
  const pub = pisah ? PUBLIC_PAGES.filter(([k]) => k !== 'rb-pemda') : PUBLIC_PAGES;
  const pemda = PUBLIC_PAGES.find(([k]) => k === 'rb-pemda');
  return `<header class="topbar"><div class="in">
    ${brand()}
    <div class="yearsw" role="group" aria-label="Tahun">${TAHUN_PILIHAN.map((t) => `<button type="button" data-tahun="${t}" aria-pressed="${t === th}">${t}</button>`).join('')}</div>
    <nav class="topnav" aria-label="Menu utama">
      ${pub.map((p) => link(p, active)).join('')}
      ${items.map((n) => `<a href="app.html#/${n.key}" ${n.key === active ? 'aria-current="page"' : ''}>${esc(n.label)}</a>`).join('')}
    </nav>
    ${pisah ? `<nav class="topnav solo" aria-label="RB Pemda Kalsel">${link(pemda, active)}</nav>` : ''}
    <div class="userbox"><span title="Masuk sebagai ${esc(user.role === 'admin' ? user.nama : `${user.username} · ${user.nama}`)}"><span class="muted">Masuk sebagai</span><b>${esc(user.role === 'admin' ? user.nama : user.singkatan || user.username)}</b></span>
      <button type="button" class="btn secondary small" data-act="pw">Ganti password</button>
      <button type="button" class="btn secondary small" data-act="logout">Keluar</button></div>
  </div></header>`;
}

export function publicHeaderHtml(active = 'beranda') {
  return `<header class="pub-head"><div class="wrap">
    ${brand()}
    <nav class="topnav" aria-label="Menu utama">${PUBLIC_PAGES.map((p) => link(p, active)).join('')}</nav>
    <a class="btn" href="app.html">Masuk</a>
  </div></header>`;
}

export function passwordDialog({ wajib = false, onDone } = {}) {
  openDialog(`<form method="dialog" class="dlg">
    <h2>${wajib ? 'Buat password baru' : 'Ganti password'}</h2>
    ${wajib ? '<p class="note info small" style="margin:0">Akun Anda memakai password dari admin. Buat password baru sebelum melanjutkan.</p>' : ''}
    <label class="field">Password saat ini<input type="password" name="lama" autocomplete="current-password" required></label>
    <label class="field">Password baru<input type="password" name="baru" autocomplete="new-password" minlength="${MIN_PW}" required><span class="hint">Minimal ${MIN_PW} karakter.</span></label>
    <label class="field">Ulangi password baru<input type="password" name="ulang" autocomplete="new-password" required></label>
    <div class="inline" style="justify-content:flex-end">${wajib ? '' : '<button class="btn secondary" value="batal" formnovalidate>Batal</button>'}<button class="btn" value="simpan">Simpan password</button></div>
  </form>`, async (fd) => {
    if (fd.get('baru') !== fd.get('ulang')) throw new Error('Ulangan password baru tidak sama.');
    await changeMyPassword(fd.get('lama'), fd.get('baru'));
    toast('Password berhasil diganti');
    onDone?.();
  }, { wajib });
}

export function bindTopbar(root, { onLogout, onPassword } = {}) {
  root.querySelector('[data-act="logout"]')?.addEventListener('click', () => { logout(); onLogout?.(); });
  root.querySelector('[data-act="pw"]')?.addEventListener('click', () => passwordDialog({ onDone: onPassword }));
  // Ganti tahun: di aplikasi kembali ke halaman awal tahun itu; di halaman lain cukup muat ulang.
  root.querySelectorAll('[data-tahun]').forEach((b) => b.addEventListener('click', () => {
    const t = Number(b.dataset.tahun);
    if (t === getTahun()) return;
    setTahun(t);
    if (/app\.html$/.test(location.pathname)) location.hash = '';
    location.reload();
  }));
}
