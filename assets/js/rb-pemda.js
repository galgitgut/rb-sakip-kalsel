// Halaman publik "RB Pemda Kalsel": LHE, LKE, dan perbandingan skor RB per pemerintah daerah se-Kalimantan Selatan.
import * as db from './data/store.js';
import { APP } from './config.js';
import { esc, fmtNum, fmtDate, toast } from './util.js';
import { currentUser } from './auth.js';
import { topbarHtml, publicHeaderHtml, bindTopbar } from './nav.js';
import { writeXlsx, downloadBlob, readXlsx } from './xlsx-lite.js';
import * as berkas from './data/berkas.js';
import { jabatanPihakPertama } from './pdf-text.js';
import * as ai from './ai.js';
import { realTotal, kumulatif, numOf } from './pages/renaksi-2026.js';

const hdr = document.getElementById('hdr');
const root = document.getElementById('rbp');
const TAHUN_LHE_AWAL = 2017;

const TAHUN_LKE_AWAL = 2023;
const TAHUN_AKHIR = APP.tahun + 1; // pilihan tahun unggah s.d. 2027
const MAX_MB = 20;
// [key, label, akses]  akses: (kosong)=publik, 'login'=semua yang masuk, 'admin'=admin saja
const TABS = [['lhe', 'LHE'], ['lke', 'LKE'], ['banding', 'Perbandingan LKE'], ['status', 'Status Indikator RB', 'login'], ['upload', 'Upload File', 'admin']];
const PK_PEMDA = 'prov-kalsel'; // sementara: 27 indikator RB General Provinsi
const PK_TAHUN = Array.from({ length: TAHUN_AKHIR - 2023 + 1 }, (_, i) => TAHUN_AKHIR - i);
let pkTahun = APP.tahun;
const pend = new Map(); // perubahan PK yang belum disimpan: indikatorId -> { file, nama, jabatan, belum, hapus, baca }
const KOLOM = { bobot: 'Bobot', target: 'Target Baik', skor: 'Skor', skorIndex: 'Skor Index', capaian: 'Capaian Index' };
const NILAI = [['skor', 'Skor'], ['skorIndex', 'Skor Index'], ['capaian', 'Capaian Index']];

let D = null; // isi rb-pemda.json + file unggahan (berkas.js)
let UP = []; // file unggahan di browser ini
const st = { tab: 'lhe', pemda: '', tahun: '', nilai: 'skor' };
const isAdmin = () => currentUser()?.role === 'admin';

function renderHeader() {
  const user = currentUser();
  hdr.innerHTML = user ? topbarHtml(user, 'rb-pemda') : publicHeaderHtml('rb-pemda');
  if (user) bindTopbar(hdr, { onLogout: () => { renderHeader(); render(); } });
}

// ---------- status di alamat (bisa dibagikan) ----------
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  for (const k of Object.keys(st)) if (p.get(k)) st[k] = p.get(k);
}
function writeHash() {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(st)) if (v && !(k === 'nilai' && v === 'skor') && !(k === 'tahun' && st.tab !== 'lke')) p.set(k, v);
  history.replaceState(null, '', `#${p}`);
}

// ---------- bantu ----------
const nm = (id) => D.pemda.find((p) => p.id === id)?.nama || id;
// Data bawaan (rb-pemda.json) digabung dengan unggahan; unggahan menimpa tahun yang sama.
const upOf = (jenis, pemda, tahun) => UP.find((u) => u.key === berkas.keyOf(jenis, pemda, tahun));
function lkeOf(pemda) {
  const up = UP.filter((u) => u.jenis === 'lke-xlsx' && u.pemda === pemda && u.lke).map((u) => ({ pemda, tahun: u.tahun, ...u.lke, unggahan: true }));
  const base = D.lke.filter((l) => l.pemda === pemda && !up.some((u) => u.tahun === l.tahun));
  return [...base, ...up].sort((a, b) => a.tahun - b.tahun);
}
function lheOf(pemda) {
  const up = UP.filter((u) => u.jenis === 'lhe' && u.pemda === pemda).map((u) => ({ pemda, tahun: u.tahun, file: u.url, nama: u.nama, tanggalUnggah: u.diunggah, unggahan: true }));
  return [...D.lhe.filter((l) => l.pemda === pemda && !up.some((u) => u.tahun === l.tahun)), ...up];
}
// Kunci perbandingan (sama dengan tools/build_rb_pemda.py)
const ALIAS = {
  'tingkat maturitas sistem pengendalian intern pemerintah spip': 'tingkat maturitas spip',
  'tingkat keberhasilan pembangunan zona integritas': 'tingkat keberhasilan pembangunan zi',
  'nilai sitem akuntabilitas kinerja instansi pemerintah sakip': 'nilai sakip',
  'tingkat implementasi kebijakan arsitektur sistem pemerintahan berbasis elektronik spbe': 'tingkat implementasi kebijakan arsitektur spbe',
  'tingkat capaian sistem kerja untuk penyderhanaan birokrasi': 'tingkat capaian sistem kerja untuk penyederhanaan birokrasi',
  'tindak lanjut rekomendasi bpk': 'tindak lanjut rekomendasi',
};
function kunci(komponen, indikator) {
  let k = indikator.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  k = ALIAS[k] || k;
  return `${/tematik/i.test(komponen) ? 'T' : 'G'}:${k}`;
}
// Indeks RB = jumlah Skor Index + Koefisien (nilai tambah KemenPANRB di luar tabel LKE)
const nilaiRb = (l) => l.baris.reduce((a, r) => a + (Number(r.skorIndex) || 0), 0) + (Number(l.koefisien) || 0);
const indeksOf = (pemda, tahun) => D.indeks.find((x) => x.pemda === pemda && x.tahun === Number(tahun));
const fmtV = (k, v) => (v === null || v === undefined ? '' : k === 'capaian' ? `${fmtNum(v, 2)}%` : fmtNum(v, 2));
const sum = (a) => a.reduce((x, y) => x + (Number(y) || 0), 0);

// Gabungkan sel Komponen / Sub Komponen yang berurutan sama (rowspan), seperti tampilan LKE.
function spans(rows, key) {
  const out = new Array(rows.length).fill(0);
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && rows[j][key] === rows[i][key] && (key !== 'subkomponen' || rows[j].komponen === rows[i].komponen)) j++;
    out[i] = j - i; i = j;
  }
  return out;
}
const spanCell = (n, text, cls = '') => (n ? `<td rowspan="${n}" class="${cls}">${esc(text)}</td>` : '');

// ---------- tampilan: daftar LHE ----------
function viewLhe() {
  const files = lheOf(st.pemda);
  const akhir = Math.max(APP.tahun - 1, ...files.map((f) => f.tahun), ...lkeOf(st.pemda).map((l) => l.tahun));
  const tahun = [];
  for (let t = akhir; t >= TAHUN_LHE_AWAL; t--) tahun.push(t);
  const ada = files.length;
  return `<section class="card" aria-labelledby="h-lhe">
    <div class="row-between"><h2 id="h-lhe">Laporan Hasil Evaluasi RB · ${esc(nm(st.pemda))}</h2>
      <span class="small muted">${ada} dari ${tahun.length} tahun tersedia</span></div>
    <ul class="file-list">${tahun.map((t) => {
      const f = files.find((x) => x.tahun === t);
      const ix = indeksOf(st.pemda, t);
      if (!f) return `<li class="off"><span class="yr">${t}</span><span class="grow muted">Belum ada file LHE</span>${ix ? `<span class="small muted">Indeks RB ${fmtNum(ix.indeks)} (${esc(ix.predikat)})</span>` : ''}</li>`;
      return `<li><span class="yr">${t}</span>
        <span class="grow"><b>LHE Reformasi Birokrasi Tahun ${t}</b><span class="xs muted">${[f.nomor && `Nomor ${esc(f.nomor)}`, f.tanggal && fmtDate(f.tanggal), f.unggahan && `Diunggah ${fmtDate(f.tanggalUnggah)} · tersimpan di browser ini`].filter(Boolean).join(' · ')}</span></span>
        ${ix ? `<span class="small">Indeks RB <b>${fmtNum(ix.indeks)}</b> · ${esc(ix.predikat)}</span>` : ''}
        <a class="btn small outline" href="${esc(f.file)}" target="_blank" rel="noopener">Buka PDF</a></li>`;
    }).join('')}</ul>
  </section>`;
}

// ---------- tampilan: tabel LKE satu tahun ----------
function viewLke() {
  const list = lkeOf(st.pemda);
  const l = list.find((x) => String(x.tahun) === String(st.tahun));
  if (!l) return '<p class="empty">Pilih tahun LKE.</p>';
  const cols = l.kolom;
  const rows = l.baris;
  const sk = spans(rows, 'komponen');
  const ss = spans(rows, 'subkomponen');
  const kompo = [...new Set(rows.map((r) => r.komponen))];
  const ix = indeksOf(st.pemda, l.tahun);
  const tiles = kompo.map((k) => {
    const rs = rows.filter((r) => r.komponen === k);
    return `<div class="lke-tile"><span class="xs muted">${esc(k)} · jumlah skor index</span><b>${fmtNum(sum(rs.map((r) => r.skorIndex)))}</b><span class="xs muted">dari bobot ${fmtNum(sum(rs.map((r) => r.bobot)))}</span></div>`;
  }).join('');
  return `<section class="card" aria-labelledby="h-lke">
    <div class="row-between"><h2 id="h-lke">LKE RB ${l.tahun} · ${esc(nm(st.pemda))}</h2>
      <span class="inline" style="gap:8px">${['lke-pdf', 'lke-xlsx'].map((j) => upOf(j, st.pemda, l.tahun)).filter(Boolean).map((u) => `<a class="btn small secondary" href="${u.url}" download="${esc(u.nama)}">File ${u.jenis === 'lke-pdf' ? 'PDF' : 'Excel'}</a>`).join('')}
      <button type="button" class="btn small outline" id="btn-xlsx">Unduh tabel (.xlsx)</button></span></div>
    ${l.unggahan ? '<p class="xs muted" style="margin:0">Data dari file unggahan (tersimpan di browser ini).</p>' : ''}
    <div class="lke-tiles">${tiles}${ix ? `<div class="lke-tile hl"><span class="xs">Indeks RB resmi (${esc(ix.sumber)})</span><b>${fmtNum(ix.indeks)}</b><span class="xs">Predikat ${esc(ix.predikat)} · General ${fmtNum(ix.general)} · Tematik ${fmtNum(ix.tematik)}</span></div>` : ''}</div>
    <p class="xs muted" style="margin:0">Indeks RB = jumlah Skor Index + Koefisien. Koefisien adalah nilai tambah dari KemenPANRB di luar tabel LKE (sumber dan cara hitungnya belum diketahui).</p>
    <div class="table-scroll"><table class="grid lke" style="min-width:${640 + cols.length * 90}px">
      <thead><tr><th>No.</th><th>Komponen</th><th>Sub Komponen</th><th style="min-width:280px">Indikator Penilaian</th>${cols.map((c) => `<th>${KOLOM[c]}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td class="c">${r.no}</td>${spanCell(sk[i], r.komponen, 'grp')}${spanCell(ss[i], r.subkomponen, 'grp')}<td>${esc(r.indikator)}</td>
        ${cols.map((c) => `<td class="n">${fmtV(c, r[c])}</td>`).join('')}</tr>`).join('')}
        ${[['Jumlah Skor Index', sum(rows.map((r) => r.skorIndex)), 'subtot'], ['Koefisien (nilai tambah)', l.koefisien ?? null, 'koef'], [`Indeks RB ${l.tahun}`, nilaiRb(l), 'indeks']].map(([lab, v, cls]) => `<tr class="${cls}"><td colspan="${4 + cols.indexOf('skorIndex')}">${lab}</td><td class="n">${v === null ? '–' : fmtNum(v)}</td>${cols.slice(cols.indexOf('skorIndex') + 1).map(() => '<td></td>').join('')}</tr>`).join('')}</tbody>
    </table></div>
  </section>`;
}

// ---------- tampilan: perbandingan antartahun ----------
// Baris digabung lewat "kunci" (nama indikator yang dinormalkan). Urutan mengikuti LKE terbaru;
// indikator yang hanya ada di tahun lama disisipkan setelah indikator sebelumnya di tahun itu.
function bandingData() {
  const list = lkeOf(st.pemda);
  const years = list.map((l) => l.tahun);
  const order = [];
  const map = new Map();
  for (const l of [...list].reverse()) {
    let pos = -1;
    for (const r of l.baris) {
      let e = map.get(r.kunci);
      if (!e) {
        e = { kunci: r.kunci, komponen: r.komponen, subkomponen: r.subkomponen, indikator: r.indikator, bobot: {}, v: {} };
        map.set(r.kunci, e);
        order.splice(pos + 1, 0, e);
      }
      pos = order.indexOf(e);
      e.bobot[l.tahun] = r.bobot;
      e.v[l.tahun] = { skor: r.skor, skorIndex: r.skorIndex, capaian: r.capaian };
    }
  }
  const urut = (e) => (e.komponen.includes('Tematik') ? 1 : 0);
  const rows = order.map((e, i) => [e, i]).sort((a, b) => urut(a[0]) - urut(b[0]) || a[1] - b[1]).map((x) => x[0]);
  const subtotal = Object.fromEntries(years.map((y) => [y, sum(rows.map((e) => e.v[y]?.skorIndex))]));
  const koef = Object.fromEntries(list.map((l) => [l.tahun, l.koefisien ?? null]));
  const indeks = Object.fromEntries(years.map((y) => [y, subtotal[y] + (koef[y] || 0)]));
  return { years, rows, indeks, subtotal, koef };
}

function viewBanding() {
  const { years, rows, indeks, subtotal, koef } = bandingData();
  if (!years.length) return '<p class="empty">Belum ada data LKE.</p>';
  const k = st.nilai;
  const last = years[years.length - 1];
  const prev = years[years.length - 2];
  const sk = spans(rows, 'komponen');
  const ss = spans(rows, 'subkomponen');
  const bobotOf = (e) => e.bobot[last] ?? e.bobot[[...years].reverse().find((y) => e.bobot[y] != null)];
  const bobotBeda = (e) => new Set(Object.values(e.bobot).filter((x) => x != null)).size > 1;
  return `<section class="card" aria-labelledby="h-band">
    <div class="row-between"><h2 id="h-band">Perbandingan ${esc(NILAI.find((n) => n[0] === k)[1])} ${years[0]}–${last} · ${esc(nm(st.pemda))}</h2>
      <button type="button" class="btn small outline" id="btn-xlsx">Unduh tabel (.xlsx)</button></div>
    <p class="note info small" style="margin:0">Indikator LKE berubah antartahun. Nama yang jelas sama digabung dalam satu baris (mis. "Nilai SAKIP"); indikator lain ditampilkan apa adanya. Sel kosong berarti indikator itu tidak dinilai pada tahun tersebut. Bobot mengikuti LKE terbaru; tanda * berarti bobot berbeda antartahun.</p>
    <div class="table-scroll"><table class="grid lke" style="min-width:${720 + years.length * 90}px">
      <thead><tr><th>No.</th><th>Komponen</th><th>Sub Komponen</th><th style="min-width:280px">Indikator Penilaian</th><th>Bobot</th>${years.map((y) => `<th>${esc(NILAI.find((n) => n[0] === k)[1])} ${y}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((e, i) => {
        const a = e.v[last]?.[k];
        const b = prev ? e.v[prev]?.[k] : null;
        const arrow = a != null && b != null && a !== b ? `<span class="delta ${a > b ? 'up' : 'down'}" title="Dibanding ${prev}: ${a > b ? 'naik' : 'turun'} ${fmtNum(Math.abs(a - b))}">${a > b ? '▲' : '▼'}</span>` : '';
        return `<tr><td class="c">${i + 1}</td>${spanCell(sk[i], e.komponen, 'grp')}${spanCell(ss[i], e.subkomponen, 'grp')}<td>${esc(e.indikator)}</td>
          <td class="n" ${bobotBeda(e) ? `title="${years.filter((y) => e.bobot[y] != null).map((y) => `${y}: ${fmtNum(e.bobot[y])}`).join(' · ')}"` : ''}>${fmtNum(bobotOf(e))}${bobotBeda(e) ? '*' : ''}</td>
          ${years.map((y) => `<td class="n ${e.v[y] ? '' : 'nodata'}">${fmtV(k, e.v[y]?.[k])}${y === last ? arrow : ''}</td>`).join('')}</tr>`;
      }).join('')}
        <tr class="subtot"><td colspan="5">Jumlah Skor Index</td>${years.map((y) => `<td class="n">${fmtNum(subtotal[y])}</td>`).join('')}</tr>
        <tr class="koef"><td colspan="5">Koefisien (nilai tambah)</td>${years.map((y) => `<td class="n">${koef[y] == null ? '–' : fmtNum(koef[y])}</td>`).join('')}</tr>
        <tr class="indeks"><td colspan="5">Indeks RB (Skor Index + Koefisien)</td>${years.map((y) => `<td class="n">${fmtNum(indeks[y])}</td>`).join('')}</tr></tbody>
    </table></div>
  </section>`;
}

// ---------- unduh ----------
async function unduh() {
  const nama = nm(st.pemda);
  if (st.tab === 'lke') {
    const l = lkeOf(st.pemda).find((x) => String(x.tahun) === String(st.tahun));
    const head = ['No', 'Komponen', 'Sub Komponen', 'Indikator Penilaian', ...l.kolom.map((c) => KOLOM[c])];
    const rows = [head, ...l.baris.map((r) => [r.no, r.komponen, r.subkomponen, r.indikator, ...l.kolom.map((c) => r[c])])];
    const at = (v) => l.kolom.map((c) => (c === 'skorIndex' ? (v === null ? null : Math.round(v * 100) / 100) : null));
    rows.push([null, null, null, 'Jumlah Skor Index', ...at(sum(l.baris.map((r) => r.skorIndex)))]);
    rows.push([null, null, null, 'Koefisien (nilai tambah)', ...at(l.koefisien ?? null)]);
    rows.push([null, null, null, `Indeks RB ${l.tahun}`, ...at(nilaiRb(l))]);
    downloadBlob(await writeXlsx([{ name: `LKE ${l.tahun}`, rows, boldRows: 1, cols: [5, 12, 34, 55, ...l.kolom.map(() => 12)] }]), `LKE_RB_${l.tahun}_${nama.replace(/\s+/g, '_')}.xlsx`);
  } else {
    const { years, rows: rs, indeks, subtotal, koef } = bandingData();
    const lbl = NILAI.find((n) => n[0] === st.nilai)[1];
    const head = ['No', 'Komponen', 'Sub Komponen', 'Indikator Penilaian', ...years.map((y) => `Bobot ${y}`), ...years.map((y) => `${lbl} ${y}`)];
    const rows = [head, ...rs.map((e, i) => [i + 1, e.komponen, e.subkomponen, e.indikator, ...years.map((y) => e.bobot[y] ?? null), ...years.map((y) => e.v[y]?.[st.nilai] ?? null)]),
      [null, null, null, 'Jumlah Skor Index', ...years.map(() => null), ...years.map((y) => Math.round(subtotal[y] * 100) / 100)],
      [null, null, null, 'Koefisien (nilai tambah)', ...years.map(() => null), ...years.map((y) => koef[y] ?? null)],
      [null, null, null, 'Indeks RB (Skor Index + Koefisien)', ...years.map(() => null), ...years.map((y) => Math.round(indeks[y] * 100) / 100)]];
    downloadBlob(await writeXlsx([{ name: 'Perbandingan', rows, boldRows: 1, cols: [5, 12, 34, 55, ...years.map(() => 10), ...years.map(() => 12)] }]), `Perbandingan_LKE_RB_${nama.replace(/\s+/g, '_')}.xlsx`);
  }
}

// ---------- unggah file (admin) ----------
const fmtUkuran = (b) => (b >= 1048576 ? `${fmtNum(b / 1048576, 1)} MB` : `${fmtNum(Math.max(1, Math.round(b / 1024)))} KB`);
const ext = (f) => (f.name.split('.').pop() || '').toLowerCase();
async function magic(f, n) { return new Uint8Array(await f.slice(0, n).arrayBuffer()); }

async function cekPdf(f) {
  if (!f) throw new Error('Pilih file PDF.');
  const m = await magic(f, 5);
  if (ext(f) !== 'pdf' || String.fromCharCode(...m) !== '%PDF-') throw new Error(`"${f.name}" ditolak: hanya file PDF yang diterima.`);
  if (f.size > MAX_MB * 1048576) throw new Error(`"${f.name}" terlalu besar (maks ${MAX_MB} MB).`);
}
async function cekXlsx(f) {
  if (!f) throw new Error('Pilih file Excel.');
  if (ext(f) === 'xls') throw new Error(`"${f.name}" berformat .xls lama. Buka di Excel lalu simpan ulang sebagai .xlsx.`);
  const m = await magic(f, 2);
  if (ext(f) !== 'xlsx' || m[0] !== 0x50 || m[1] !== 0x4b) throw new Error(`"${f.name}" ditolak: hanya file Excel (.xlsx) yang diterima.`);
  if (f.size > MAX_MB * 1048576) throw new Error(`"${f.name}" terlalu besar (maks ${MAX_MB} MB).`);
}

// Baca tabel LKE dari Excel: cari baris judul (No, Komponen, Sub Komponen, Indikator Penilaian, Bobot,
// Target Baik, Skor, Skor Index, Capaian Index). Kolom Catatan/Rekomendasi/Sanggah diabaikan.
function parseLkeRows(rows) {
  const norm = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  const hi = rows.findIndex((r) => r && r.some((c) => norm(c).startsWith('indikator')) && r.some((c) => norm(c) === 'skor'));
  if (hi < 0) throw new Error('Judul kolom LKE tidak ditemukan. Pastikan ada kolom "Indikator Penilaian" dan "Skor".');
  const col = {};
  rows[hi].forEach((c, i) => {
    const h = norm(c);
    if (/^no\.?$/.test(h)) col.no = i;
    else if (h === 'komponen') col.komponen = i;
    else if (h === 'sub komponen') col.subkomponen = i;
    else if (h.startsWith('indikator')) col.indikator = i;
    else if (h === 'bobot') col.bobot = i;
    else if (h.startsWith('target')) col.target = i;
    else if (h === 'skor') col.skor = i;
    else if (h === 'skor index' || h === 'skor indeks') col.skorIndex = i;
    else if (h.startsWith('capaian')) col.capaian = i;
  });
  if (col.no === undefined || col.indikator === undefined) throw new Error('Kolom "No" atau "Indikator Penilaian" tidak ditemukan.');
  const num = (v) => {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return v;
    const s = String(v).replace('%', '').replace(/\s/g, '');
    const n = Number(s.includes(',') && !s.includes('.') ? s.replace(',', '.') : s);
    return Number.isFinite(n) ? n : null;
  };
  const baris = [];
  let kom = '', sub = '';
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue;
    const no = num(r[col.no]);
    if (!Number.isInteger(no)) continue;
    kom = String(r[col.komponen] ?? '').trim() || kom;
    sub = String(r[col.subkomponen] ?? '').trim() || sub;
    const d = { no, komponen: kom, subkomponen: sub, indikator: String(r[col.indikator] ?? '').replace(/\s+/g, ' ').trim() };
    for (const k of Object.keys(KOLOM)) d[k] = col[k] === undefined ? null : num(r[col[k]]);
    d.kunci = kunci(d.komponen, d.indikator);
    baris.push(d);
  }
  if (!baris.length) throw new Error('Tidak ada baris indikator yang terbaca.');
  // Capaian Index berbentuk pecahan (0,98) diubah ke persen (98)
  const cap = baris.map((b) => b.capaian).filter((v) => v !== null);
  if (cap.length && cap.every((v) => v <= 1.0001)) baris.forEach((b) => { if (b.capaian !== null) b.capaian = Math.round(b.capaian * 10000) / 100; });
  const kolom = Object.keys(KOLOM).filter((k) => baris.some((b) => b[k] !== null));
  return { kolom, baris };
}

const pemdaSelect = (name, val = '') => `<select name="${name}" id="${name}" required><option value="">Pilih provinsi / kabupaten / kota…</option>
  ${['provinsi', 'kota', 'kabupaten'].map((j) => `<optgroup label="${j[0].toUpperCase() + j.slice(1)}">${D.pemda.filter((p) => p.jenis === j).map((p) => `<option value="${p.id}" ${p.id === val ? 'selected' : ''}>${esc(p.nama)}</option>`).join('')}</optgroup>`).join('')}</select>`;
const tahunSelect = (name, dari, sampai) => `<select name="${name}" required><option value="">Pilih tahun…</option>${Array.from({ length: sampai - dari + 1 }, (_, i) => sampai - i).map((t) => `<option>${t}</option>`).join('')}</select>`;
const JENIS_LABEL = { lhe: 'LHE', 'lke-pdf': 'LKE (PDF)', 'lke-xlsx': 'LKE (Excel)', pk: 'Perjanjian Kinerja' };

function viewUpload() {
  const list = UP.filter((u) => u.jenis !== 'pk').sort((a, b) => (b.diunggah || '').localeCompare(a.diunggah || ''));
  return `
  <p class="note info small" style="margin:0">Prototipe: file yang diunggah tersimpan di browser ini saja dan langsung tampil di sub menu LHE, LKE, dan Perbandingan LKE. Pada versi final, file disimpan di server sehingga terlihat semua orang.</p>
  <div class="up-grid">
  <section class="card" aria-labelledby="h-up-lhe"><h2 id="h-up-lhe">Upload LHE</h2>
    <p class="small muted" style="margin:0">Laporan Hasil Evaluasi RB dari Kementerian PANRB. <b>Format PDF saja</b> (maks ${MAX_MB} MB); file selain PDF ditolak.</p>
    <form id="f-lhe" class="stack" style="gap:12px" novalidate>
      <label class="field">Pemerintah daerah${pemdaSelect('lhe-pemda', st.pemda)}</label>
      <label class="field">Tahun LHE${tahunSelect('tahun', TAHUN_LHE_AWAL, TAHUN_AKHIR)}</label>
      <label class="field">File LHE (.pdf)<input type="file" name="pdf" accept=".pdf,application/pdf"></label>
      <p class="xs t-low" data-msg hidden></p>
      <div><button class="btn">Unggah LHE</button></div>
    </form></section>
  <section class="card" aria-labelledby="h-up-lke"><h2 id="h-up-lke">Upload LKE</h2>
    <p class="small muted" style="margin:0">Lembar Kerja Evaluasi dari Portal RB, <b>dua file berisi sama</b>: PDF (dokumen) dan Excel .xlsx (dibaca untuk tabel LKE & perbandingan).</p>
    <form id="f-lke" class="stack" style="gap:12px" novalidate>
      <label class="field">Pemerintah daerah${pemdaSelect('lke-pemda', st.pemda)}</label>
      <label class="field">Tahun LKE${tahunSelect('tahun', TAHUN_LKE_AWAL, TAHUN_AKHIR)}</label>
      <label class="field">File LKE (.pdf)<input type="file" name="pdf" accept=".pdf,application/pdf"></label>
      <label class="field">Koefisien (nilai tambah, opsional)<input name="koefisien" inputmode="decimal" placeholder="Mis. 1,54"></label>
      <label class="field">File LKE (.xlsx)<input type="file" name="xlsx" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
      <p class="xs muted" data-preview hidden></p>
      <p class="xs t-low" data-msg hidden></p>
      <div><button class="btn">Unggah LKE</button></div>
    </form></section>
  </div>
  ${viewPkUpload()}
  <section class="card" aria-labelledby="h-up-list"><h2 id="h-up-list">File LHE & LKE yang sudah diunggah (browser ini)</h2>
    ${list.length ? `<div class="table-scroll" style="max-height:none"><table class="grid"><thead><tr><th>Jenis</th><th>Pemerintah daerah</th><th>Tahun</th><th>Nama file</th><th>Ukuran</th><th>Diunggah</th><th></th></tr></thead>
      <tbody>${list.map((u) => `<tr><td>${JENIS_LABEL[u.jenis]}</td><td>${esc(nm(u.pemda))}</td><td class="c">${u.tahun}</td><td><a href="${u.url}" download="${esc(u.nama)}">${esc(u.nama)}</a>${u.lke ? `<div class="xs muted">${u.lke.baris.length} indikator terbaca</div>` : ''}</td><td class="n">${fmtUkuran(u.ukuran)}</td><td>${fmtDate(u.diunggah)}</td>
        <td><button class="btn small secondary" data-hapus="${esc(u.key)}">Hapus</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="small muted" style="margin:0">Belum ada file yang diunggah.</p>'}
  </section>`;
}

async function muatUnggahan() {
  for (const u of UP) if (u.url) URL.revokeObjectURL(u.url);
  UP = (await berkas.semua()).map((u) => ({ ...u, url: u.blob ? URL.createObjectURL(u.blob) : null }));
}

function docOf(jenis, pemda, tahun, f, extra = {}) {
  return { key: berkas.keyOf(jenis, pemda, tahun), jenis, pemda, tahun, nama: f.name, ukuran: f.size, tipe: f.type, blob: f, diunggah: new Date().toISOString(), oleh: currentUser()?.username || '', ...extra };
}

function bindUpload() {
  const msg = (form, t) => { const m = form.querySelector('[data-msg]'); m.textContent = t || ''; m.hidden = !t; };
  const fLhe = root.querySelector('#f-lhe');
  fLhe.addEventListener('change', async (e) => {
    if (e.target.name !== 'pdf' || !e.target.files[0]) return;
    try { await cekPdf(e.target.files[0]); msg(fLhe, ''); } catch (err) { msg(fLhe, err.message); e.target.value = ''; }
  });
  fLhe.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(fLhe);
    const pemda = fd.get('lhe-pemda'); const tahun = Number(fd.get('tahun')); const f = fLhe.pdf.files[0];
    try {
      if (!pemda || !tahun) throw new Error('Pilih pemerintah daerah dan tahun.');
      await cekPdf(f);
      if (lheOf(pemda).some((x) => x.tahun === tahun) && !confirm(`LHE ${tahun} ${nm(pemda)} sudah ada. Ganti dengan file ini?`)) return;
      await berkas.simpan(docOf('lhe', pemda, tahun, f));
      await muatUnggahan();
      toast(`LHE ${tahun} ${nm(pemda)} diunggah`);
      Object.assign(st, { pemda }); render();
    } catch (err) { msg(fLhe, err.message); }
  });

  const fLke = root.querySelector('#f-lke');
  let parsed = null;
  fLke.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const pv = fLke.querySelector('[data-preview]');
    try {
      if (e.target.name === 'pdf') await cekPdf(f);
      if (e.target.name === 'xlsx') {
        parsed = null; pv.hidden = true;
        await cekXlsx(f);
        parsed = parseLkeRows(await readXlsx(await f.arrayBuffer()));
        pv.textContent = `Terbaca ${parsed.baris.length} indikator · kolom: ${parsed.kolom.map((k) => KOLOM[k]).join(', ')} · jumlah Skor Index ${fmtNum(sum(parsed.baris.map((b) => b.skorIndex)))}`;
        pv.hidden = false;
      }
      msg(fLke, '');
    } catch (err) { msg(fLke, err.message); e.target.value = ''; if (e.target.name === 'xlsx') parsed = null; }
  });
  fLke.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(fLke);
    const pemda = fd.get('lke-pemda'); const tahun = Number(fd.get('tahun'));
    const pdf = fLke.pdf.files[0]; const xlsx = fLke.xlsx.files[0];
    try {
      if (!pemda || !tahun) throw new Error('Pilih pemerintah daerah dan tahun.');
      await cekPdf(pdf);
      await cekXlsx(xlsx);
      if (!parsed) parsed = parseLkeRows(await readXlsx(await xlsx.arrayBuffer()));
      if (lkeOf(pemda).some((x) => x.tahun === tahun) && !confirm(`LKE ${tahun} ${nm(pemda)} sudah ada. Ganti dengan file ini?`)) return;
      await berkas.simpan(docOf('lke-pdf', pemda, tahun, pdf));
      const kf = String(fd.get('koefisien') || '').trim();
      await berkas.simpan(docOf('lke-xlsx', pemda, tahun, xlsx, { lke: { ...parsed, koefisien: kf ? Number(kf.replace(',', '.')) : null } }));
      await muatUnggahan();
      toast(`LKE ${tahun} ${nm(pemda)} diunggah (${parsed.baris.length} indikator)`);
      Object.assign(st, { pemda }); render();
    } catch (err) { msg(fLke, err.message); }
  });

  root.querySelectorAll('[data-hapus]').forEach((b) => b.addEventListener('click', async () => {
    const u = UP.find((x) => x.key === b.dataset.hapus);
    if (!confirm(`Hapus ${JENIS_LABEL[u.jenis]} ${u.tahun} ${nm(u.pemda)} dari browser ini?`)) return;
    await berkas.hapus(u.key);
    if (u.jenis === 'lke-xlsx' || u.jenis === 'lke-pdf') await berkas.hapus(berkas.keyOf(u.jenis === 'lke-xlsx' ? 'lke-pdf' : 'lke-xlsx', u.pemda, u.tahun));
    await muatUnggahan(); toast('File dihapus'); render();
  }));
}

// ---------- Perjanjian Kinerja indikator RB General ----------
const indikatorRb = () => db.where('indikator', (i) => i.jenis === 'general').sort((a, b) => a.no - b.no);
const pkKey = (tahun, indId) => berkas.keyOf('pk', PK_PEMDA, `${tahun}:${indId}`);
const pkSaved = (tahun, indId) => UP.find((u) => u.key === pkKey(tahun, indId));

// Keadaan akhir satu baris = tersimpan + perubahan yang belum disimpan
function pkState(indId) {
  const sv = pkSaved(pkTahun, indId);
  const p = pend.get(indId) || {};
  const fileBaru = p.file || null;
  const fileLama = !p.hapus && sv?.status === 'pk' ? sv : null;
  const adaFile = !!(fileBaru || fileLama);
  return {
    sv, p, fileBaru, fileLama, adaFile,
    jabatan: p.jabatan ?? (fileBaru ? '' : sv?.jabatan || ''),
    belum: adaFile ? false : (p.belum ?? sv?.status === 'belum'),
  };
}

function pkRow(i) {
  const x = pkState(i.id);
  const fileInfo = x.fileBaru
    ? `<div class="pk-file new"><b>Siap diunggah:</b> ${esc(x.p.nama)} <button type="button" class="link-danger" data-pk="batal">Batal</button></div>`
    : x.fileLama ? `<div class="pk-file"><a href="${x.fileLama.url}" target="_blank" rel="noopener">${esc(x.fileLama.nama)}</a> <button type="button" class="link-danger" data-pk="hapus">Hapus PK</button></div>`
      : x.p.hapus ? '<div class="pk-file del">PK akan dihapus saat disimpan <button type="button" class="link-danger" data-pk="batal">Batal</button></div>' : '';
  return `<tr data-ind="${i.id}" class="${pend.has(i.id) ? 'dirty' : ''}"><td class="c">${i.no}</td><td>${esc(i.nama)}</td>
    <td><div class="pk-cell">
      ${fileInfo}
      <input type="file" accept=".pdf,application/pdf" aria-label="Upload PK indikator ${i.no}" data-pk="file">
      ${x.adaFile ? `<label class="field xs">Jabatan penandatangan (PIHAK PERTAMA)${x.p.baca ? ' · <span class="muted">membaca PDF…</span>' : ''}<input data-pk="jabatan" value="${esc(x.jabatan)}" placeholder="Mis. KEPALA DINAS …"></label>` : ''}
      <p class="xs t-low" data-msg hidden></p></div></td>
    <td class="c"><button type="button" class="switch" data-pk="belum" aria-pressed="${x.belum}" ${x.adaFile ? 'disabled title="Nonaktif karena PK sudah diisi"' : ''}><span class="knob" aria-hidden="true"></span>Belum Diperjanjikan</button></td></tr>`;
}

function viewPkUpload() {
  const inds = indikatorRb();
  return `<section class="card" aria-labelledby="h-pk" id="pk-card">
    <div class="row-between"><div class="stack" style="gap:2px"><h2 id="h-pk">Perjanjian Kinerja Indikator RB General</h2>
      <span class="small muted">${esc(nm(PK_PEMDA))} · ${inds.length} indikator. Unggah PK (PDF) per indikator, atau tandai "Belum Diperjanjikan". Tidak ada yang tersimpan sebelum <b>Simpan semua</b> diklik.</span></div>
      <label class="field" style="min-width:140px">Tahun PK<select id="sel-pk">${PK_TAHUN.map((t) => `<option ${t === pkTahun ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
    <div class="table-scroll" style="max-height:none"><table class="grid pk"><thead><tr><th style="width:48px">No</th><th>Indikator RB General</th><th style="width:38%">Upload PK (PDF)</th><th style="width:190px"></th></tr></thead>
      <tbody id="pk-body">${inds.map(pkRow).join('')}</tbody></table></div>
    <div class="savebar"><span class="small" id="pk-count"></span><button type="button" class="btn" id="pk-save">Simpan semua</button></div>
  </section>`;
}

function pkCount() {
  const el = root.querySelector('#pk-count');
  if (!el) return;
  el.innerHTML = pend.size ? `<b>${pend.size} perubahan belum disimpan</b>` : '<span class="muted">Tidak ada perubahan</span>';
  root.querySelector('#pk-save').disabled = !pend.size;
}
function pkRedraw(indId) {
  const tr = root.querySelector(`#pk-body tr[data-ind="${indId}"]`);
  // rapikan: hapus perubahan yang sama dengan keadaan tersimpan
  const p = pend.get(indId);
  if (p && !p.file && !p.hapus && p.jabatan === undefined && (p.belum ?? false) === (pkSaved(pkTahun, indId)?.status === 'belum')) pend.delete(indId);
  tr.outerHTML = pkRow(db.get('indikator', indId));
  pkCount();
}

function bindPk() {
  const body = root.querySelector('#pk-body');
  if (!body) return;
  pkCount();
  const upd = (id, ch) => pend.set(id, { ...(pend.get(id) || {}), ...ch });
  root.querySelector('#sel-pk').addEventListener('change', (e) => {
    if (pend.size && !confirm(`Ada ${pend.size} perubahan PK ${pkTahun} yang belum disimpan. Buang dan pindah tahun?`)) { e.target.value = pkTahun; return; }
    pend.clear(); pkTahun = Number(e.target.value); render();
  });
  body.addEventListener('change', async (e) => {
    if (e.target.dataset.pk !== 'file') return;
    const tr = e.target.closest('tr'); const id = tr.dataset.ind; const f = e.target.files[0];
    if (!f) return;
    try { await cekPdf(f); } catch (err) { const m = tr.querySelector('[data-msg]'); m.textContent = err.message; m.hidden = false; e.target.value = ''; return; }
    upd(id, { file: f, nama: f.name, hapus: false, belum: false, jabatan: '', baca: true });
    pkRedraw(id);
    const jab = await jabatanPihakPertama(f);
    const cur = pend.get(id);
    if (cur?.file === f) {
      cur.baca = false;
      if (!cur.jabatan) cur.jabatan = jab;
      pkRedraw(id);
      if (!jab) { const m = root.querySelector(`#pk-body tr[data-ind="${id}"] [data-msg]`); m.textContent = 'Jabatan tidak terbaca dari PDF (mungkin hasil scan). Ketik jabatan penandatangan.'; m.hidden = false; }
    }
  });
  body.addEventListener('input', (e) => {
    if (e.target.dataset.pk !== 'jabatan') return;
    const tr = e.target.closest('tr'); upd(tr.dataset.ind, { jabatan: e.target.value }); tr.classList.add('dirty'); pkCount();
  });
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pk]');
    if (!b || b.disabled) return;
    const id = b.closest('tr').dataset.ind;
    const x = pkState(id);
    if (b.dataset.pk === 'belum') upd(id, { belum: !x.belum });
    if (b.dataset.pk === 'hapus') upd(id, { hapus: true, file: null, jabatan: undefined });
    if (b.dataset.pk === 'batal') pend.delete(id);
    pkRedraw(id);
  });
  root.querySelector('#pk-save').addEventListener('click', async () => {
    const salah = [];
    for (const [id] of pend) { const x = pkState(id); if (x.adaFile && !x.jabatan.trim()) salah.push(db.get('indikator', id).no); }
    if (salah.length) { toast(`Isi jabatan penandatangan untuk indikator nomor ${salah.join(', ')}.`); return; }
    const n = pend.size;
    for (const [id] of pend) {
      const x = pkState(id);
      const key = pkKey(pkTahun, id);
      const base = { key, jenis: 'pk', pemda: PK_PEMDA, tahun: pkTahun, indikatorId: id, diunggah: new Date().toISOString(), oleh: currentUser()?.username || '' };
      if (x.fileBaru) await berkas.simpan({ ...base, status: 'pk', jabatan: x.jabatan.trim(), nama: x.fileBaru.name, ukuran: x.fileBaru.size, tipe: x.fileBaru.type, blob: x.fileBaru });
      else if (x.fileLama) await berkas.simpan({ ...x.fileLama, url: undefined, jabatan: x.jabatan.trim() });
      else if (x.belum) await berkas.simpan({ ...base, status: 'belum', blob: null });
      else await berkas.hapus(key);
    }
    pend.clear();
    await muatUnggahan();
    toast(`${n} perubahan PK ${pkTahun} disimpan`);
    render();
  });
}

// ---------- Status Indikator RB (hanya untuk yang login) ----------
function viewStatus() {
  const inds = indikatorRb();
  const rows = inds.map((i) => ({ i, sv: pkSaved(pkTahun, i.id) }));
  const nPk = rows.filter((r) => r.sv?.status === 'pk').length;
  const nBelum = rows.filter((r) => r.sv?.status === 'belum').length;
  return `<section class="card" aria-labelledby="h-st">
    <div class="row-between"><div class="stack" style="gap:2px"><h2 id="h-st">Status Indikator RB General ${pkTahun}</h2><span class="small muted">${esc(nm(PK_PEMDA))}</span></div>
      <label class="field" style="min-width:140px">Tahun PK<select id="sel-pk-st">${PK_TAHUN.map((t) => `<option ${t === pkTahun ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
    <div class="lke-tiles">
      <div class="lke-tile"><span class="xs muted">Diperjanjikan</span><b class="t-good">${nPk}</b></div>
      <div class="lke-tile"><span class="xs muted">Belum Diperjanjikan</span><b class="t-low">${nBelum}</b></div>
      <div class="lke-tile"><span class="xs muted">Belum ada data</span><b class="muted">${inds.length - nPk - nBelum}</b></div></div>
    <div class="table-scroll" style="max-height:none"><table class="grid"><thead><tr><th style="width:48px">No</th><th>Indikator RB General</th><th style="width:40%">Status</th></tr></thead>
      <tbody>${rows.map(({ i, sv }) => `<tr><td class="c">${i.no}</td><td>${esc(i.nama)}</td><td>${
        sv?.status === 'pk' ? `<span class="st st-ok">Diperjanjikan oleh <b>${esc(sv.jabatan)}</b></span> <a class="xs" href="${sv.url}" target="_blank" rel="noopener">Lihat PK</a>`
        : sv?.status === 'belum' ? '<span class="st st-no">Belum Diperjanjikan</span>'
          : '<span class="muted small">Belum ada data</span>'}</td></tr>`).join('')}</tbody></table></div>
    <p class="xs muted" style="margin:0">Prototipe: status dibaca dari unggahan di browser ini.</p>
  </section>`;
}

// ---------- Analisis AI (admin) ----------
// Angka dihitung di sini; AI hanya menafsirkan. Hasil terakhir disimpan per jenis/pemda/tahun
// (disiapkan untuk "slot laporan" yang kelak bisa dilihat user).
const r2 = (v) => (v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v * 100) / 100);
const potong = (t, n = 400) => (t && t.length > n ? `${t.slice(0, n)}…` : t || null);
const normNama = (t) => String(t || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');
let aiJalan = null; // key analisis yang sedang berjalan

async function catatanLke(pemda, tahun) {
  if (pemda !== PK_PEMDA) return {};
  try {
    const p = await db.pengingatLhe();
    if (p.tahun !== Number(tahun)) return {};
    return Object.fromEntries(Object.values(p.items).map((x) => [x.no, x]));
  } catch { return {}; }
}
function jarakPredikat(nilai) {
  const pr = ai.getSetting().predikat;
  if (!pr.length) return null;
  const naik = [...pr].sort((a, b) => a.min - b.min).find((x) => x.min > nilai);
  const kini = [...pr].sort((a, b) => b.min - a.min).find((x) => nilai >= x.min);
  return { batasPredikat: pr, predikatSaatIni: kini?.p || null, predikatBerikutnya: naik?.p || null, nilaiMinimalBerikutnya: naik?.min ?? null, kurangPoin: naik ? r2(naik.min - nilai) : 0 };
}

async function dataLke(l) {
  const cat = await catatanLke(st.pemda, l.tahun);
  const rows = l.baris.map((r) => ({ no: r.no, komponen: r.komponen, subkomponen: r.subkomponen, indikator: r.indikator, bobot: r.bobot, skorIndex: r.skorIndex, capaianIndexPersen: r.capaian,
    potensiNilaiHilang: r.bobot != null && r.skorIndex != null ? r2(r.bobot - r.skorIndex) : null, catatanEvaluator: potong(cat[r.no]?.catatan), rekomendasiEvaluator: potong(cat[r.no]?.rekomendasi) }));
  const sub = {};
  for (const r of rows) {
    const k = `${r.komponen} › ${r.subkomponen}`;
    sub[k] = sub[k] || { subkomponen: k, bobot: 0, skorIndex: 0 };
    sub[k].bobot += r.bobot || 0; sub[k].skorIndex += r.skorIndex || 0;
  }
  const subs = Object.values(sub).map((x) => ({ ...x, bobot: r2(x.bobot), skorIndex: r2(x.skorIndex), persenTercapai: x.bobot ? r2((x.skorIndex / x.bobot) * 100) : null, potensiNilaiHilang: r2(x.bobot - x.skorIndex) }));
  const ix = indeksOf(st.pemda, l.tahun);
  const nilai = nilaiRb(l);
  return {
    pemda: nm(st.pemda), tahun: l.tahun,
    ringkasan: { jumlahSkorIndex: r2(sum(rows.map((r) => r.skorIndex))), koefisien: l.koefisien ?? null, indeksRB: r2(nilai), predikatResmiLHE: ix?.predikat || null },
    jarakKePredikat: jarakPredikat(nilai),
    subKomponen: subs.sort((a, b) => (a.persenTercapai ?? 999) - (b.persenTercapai ?? 999)),
    prioritasPotensiNilaiHilang: rows.filter((r) => r.potensiNilaiHilang > 0).sort((a, b) => b.potensiNilaiHilang - a.potensiNilaiHilang).slice(0, 12).map((r) => r.no),
    indikator: rows,
  };
}

function dataBanding() {
  const { years, rows, indeks, subtotal, koef } = bandingData();
  const last = years[years.length - 1]; const prev = years[years.length - 2];
  const tren = (vals) => {
    const v = vals.filter((x) => x !== null);
    if (v.length < 2) return 'data kurang';
    const d = v.slice(1).map((x, i) => x - v[i]);
    if (d.every((x) => x > 0)) return 'naik konsisten';
    if (d.every((x) => x < 0)) return 'turun konsisten';
    if (d.every((x) => x === 0)) return 'stabil';
    return 'naik-turun';
  };
  const ind = rows.map((e) => {
    const si = years.map((y) => e.v[y]?.skorIndex ?? null);
    const bob = years.map((y) => e.bobot[y] ?? null);
    const ada = years.map((y) => !!e.v[y]);
    return { komponen: e.komponen, subkomponen: e.subkomponen, indikator: e.indikator,
      skorIndexPerTahun: Object.fromEntries(years.map((y, i) => [y, si[i]])), skorPerTahun: Object.fromEntries(years.map((y) => [y, e.v[y]?.skor ?? null])),
      bobotPerTahun: Object.fromEntries(years.map((y, i) => [y, bob[i]])), tren: tren(si),
      perubahanTerakhir: prev && si[years.length - 1] !== null && si[years.length - 2] !== null ? r2(si[years.length - 1] - si[years.length - 2]) : null,
      status: !ada[years.length - 1] ? `tidak dinilai lagi di ${last}` : ada.slice(0, -1).every((x) => !x) && years.length > 1 ? `baru di ${last}` : (new Set(bob.filter((x) => x !== null)).size > 1 ? 'bobot berubah' : 'tetap') };
  });
  const kontribusi = {};
  for (const x of ind) if (x.perubahanTerakhir !== null) { const k = `${x.komponen} › ${x.subkomponen}`; kontribusi[k] = r2((kontribusi[k] || 0) + x.perubahanTerakhir); }
  const iv = years.map((y) => indeks[y]);
  const rata = iv.length > 1 ? (iv[iv.length - 1] - iv[0]) / (iv.length - 1) : null;
  return {
    pemda: nm(st.pemda), tahun: years,
    indeksRB: Object.fromEntries(years.map((y) => [y, { jumlahSkorIndex: r2(subtotal[y]), koefisien: koef[y] ?? null, indeksRB: r2(indeks[y]) }])),
    perubahanIndeksTerakhir: prev ? { dari: prev, ke: last, selisih: r2(indeks[last] - indeks[prev]) } : null,
    kontribusiPerubahanPerSubKomponen: kontribusi,
    proyeksiNaif: rata === null ? null : {
      tahun: last + 1,
      bilaKenaikanRataRataBerlanjut: r2(iv[iv.length - 1] + rata),
      bilaKenaikanTahunTerakhirBerlanjut: iv.length > 1 ? r2(2 * iv[iv.length - 1] - iv[iv.length - 2]) : null,
      catatan: 'gambaran kasar; kenaikan besar di awal periode biasanya melambat, jadi angka kedua umumnya lebih realistis',
    },
    jarakKePredikatSaatIni: jarakPredikat(indeks[last]),
    indikator: ind,
  };
}

async function dataRenaksi() {
  await db.ensure2026();
  const l25 = lkeOf(PK_PEMDA).find((x) => x.tahun === 2025);
  const cat = await catatanLke(PK_PEMDA, 2025);
  const lkeRows = (l25?.baris || []).filter((r) => r.komponen === 'RB General');
  const cari = (nama) => lkeRows.find((r) => normNama(r.indikator) === normNama(nama)) || lkeRows.find((r) => normNama(r.indikator).startsWith(normNama(nama)) || normNama(nama).startsWith(normNama(r.indikator)));
  return {
    keterangan: 'Rencana aksi RB General 2026 (disusun setelah evaluasi 2025) dibandingkan dengan hasil LKE 2025 per indikator.',
    indikator: db.all('ra26Ind').map((i) => {
      const lk = cari(i.nama);
      const rows = db.where('ra26G', (r) => r.indikatorId === i.id).sort((a, b) => a.urut - b.urut);
      const ra = [];
      for (const r of rows) {
        const key = r.rencanaAksi || '(tanpa rencana aksi)';
        let g = ra.find((x) => x.rencanaAksi === key);
        if (!g) { g = { rencanaAksi: potong(key, 300), anggaran: 0, output: [] }; ra.push(g); }
        if (typeof r.anggaran === 'number') g.anggaran += r.anggaran;
        const t = realTotal(r.realisasi, kumulatif(r));
        g.output.push({ output: potong(r.output, 200), satuan: r.satuan, targetTotal: r.total, realisasiTotal: t.target, realisasiAnggaran: t.anggaran });
      }
      return { no: i.no, indikator: i.nama, target2026: i.target, baseline2025: i.baseline, koordinator: i.koordinator,
        lke2025: lk ? { bobot: lk.bobot, skorIndex: lk.skorIndex, capaianIndexPersen: lk.capaian, catatanEvaluator: potong(cat[lk.no]?.catatan, 500), rekomendasiEvaluator: potong(cat[lk.no]?.rekomendasi, 500) } : 'tidak ditemukan di LKE 2025',
        rencanaAksi: ra };
    }),
  };
}

const AI_JENIS = {
  lke: { judul: (t) => `Analisis LKE ${t}`, tombol: 'Analisis LKE dengan AI',
    instruksi: (t) => `Analisis LKE RB tahun ${t} berikut. Susun:
## Ringkasan eksekutif (3–5 poin)
## Indikator prioritas: potensi nilai yang hilang (tabel: No | Indikator | Bobot | Skor Index | Potensi hilang | Penyebab utama | Langkah perbaikan; maksimal 10 baris, urut potensi terbesar; manfaatkan catatan/rekomendasi evaluator bila ada)
## Sub komponen terlemah (urut dari persen tercapai terendah, beri penjelasan)
## Jarak ke predikat berikutnya (pakai data jarakKePredikat; jika null tulis "batas predikat belum diisi admin")
## Rekomendasi utama (5 poin, konkret)` },
  banding: { judul: () => 'Analisis tren LKE', tombol: 'Analisis tren dengan AI',
    instruksi: () => `Analisis perbandingan LKE RB antartahun berikut. Susun:
## Ringkasan eksekutif (3–5 poin)
## Tren per indikator (tabel indikator yang turun konsisten dan yang naik konsisten; lalu yang naik-turun dengan perubahan terakhir terbesar)
## Perubahan instrumen LKE (indikator baru/tidak dinilai lagi, bobot berubah) dan dampaknya; bedakan penurunan karena instrumen vs karena kinerja
## Pendorong naik-turun Indeks RB (pakai kontribusiPerubahanPerSubKomponen dan perubahanTerakhir per indikator)
## Proyeksi tahun berikutnya (pakai proyeksiNaif; jelaskan keterbatasannya dan syarat agar tercapai)
## Rekomendasi utama (5 poin)` },
  renaksi: { judul: () => 'Kesesuaian Rencana Aksi 2026 dengan LKE 2025', tombol: 'Kesesuaian Rencana Aksi 2026',
    instruksi: () => `Nilai kesesuaian rencana aksi RB General 2026 dengan indikatornya, memakai hasil LKE 2025 (skor, catatan, rekomendasi evaluator) dan realisasi output/anggaran 2026.
Untuk setiap indikator nilai: (a) relevansi rencana aksi terhadap hal yang diukur indikator, (b) apakah indikator output mengukur hasil atau sekadar kegiatan, (c) cakupan unsur penilaian indikator, (d) tindak lanjut catatan/rekomendasi evaluator, (e) kewajaran anggaran dan realisasi.
Susun:
## Ringkasan (jumlah indikator Sesuai / Sebagian / Kurang sesuai, dan 3–5 temuan utama)
## Penilaian per indikator (tabel: No | Indikator | Skor LKE 2025 | Kesesuaian (Sesuai/Sebagian/Kurang sesuai) | Alasan singkat | Saran perbaikan rencana aksi)
## Pola umum kelemahan rencana aksi
## Masukan untuk penyusunan Rencana Aksi 2027 (5–7 poin)
Ini penilaian analitis sebagai bahan diskusi, bukan penilaian resmi.` },
};

function aiPanel(jenis, tahun) {
  if (!isAdmin()) return '';
  const J = AI_JENIS[jenis];
  const k = ai.hasilKey(jenis, st.pemda, tahun);
  const h = ai.getHasil(k);
  const jalan = aiJalan === k;
  return `<section class="card ai-card" aria-labelledby="h-ai-${jenis}">
    <div class="row-between"><div class="stack" style="gap:2px"><span class="eyebrow">Khusus admin · AI</span><h2 id="h-ai-${jenis}">${esc(J.judul(tahun))}</h2>
      ${h ? `<span class="xs muted">${fmtDate(h.waktu)} ${new Date(h.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} · ${esc(h.model)} · oleh ${esc(h.oleh)} · ${fmtNum(h.usage?.total_tokens || 0, 0)} token (± $${fmtNum(h.biaya, 4)})</span>` : ''}</div>
      <span class="inline" style="gap:8px">${h ? `<button type="button" class="btn small secondary" data-ai-salin="${jenis}">Salin</button><button type="button" class="btn small secondary" data-ai-unduh="${jenis}">Unduh .doc</button>` : ''}
      <button type="button" class="btn small" data-ai="${jenis}" ${jalan ? 'disabled' : ''}>${jalan ? 'Menganalisis…' : h ? 'Analisis ulang' : J.tombol}</button></span></div>
    ${!ai.siap() ? '<p class="note warn small" style="margin:0">API key OpenAI belum diisi. Buka <a href="app.html#/admin/ai">Admin → Pengaturan AI</a>.</p>' : ''}
    ${jalan ? '<p class="small muted" style="margin:0">Menunggu jawaban AI, biasanya 20–90 detik…</p>' : ''}
    ${h ? `<div class="ai-out">${ai.mdToHtml(h.text)}</div><p class="xs muted" style="margin:0">Hasil analisis AI sebagai bahan diskusi, bukan penilaian resmi. Angka berasal dari data aplikasi.</p>` : !jalan ? '<p class="small muted" style="margin:0">Belum ada hasil analisis.</p>' : ''}
  </section>`;
}

async function jalankanAI(jenis) {
  const tahun = jenis === 'lke' ? Number(st.tahun) : jenis === 'renaksi' ? 2025 : 'semua';
  const k = ai.hasilKey(jenis, st.pemda, tahun);
  if (aiJalan) return;
  aiJalan = k; render();
  try {
    const l = lkeOf(st.pemda).find((x) => String(x.tahun) === String(st.tahun));
    const data = jenis === 'lke' ? await dataLke(l) : jenis === 'banding' ? dataBanding() : await dataRenaksi();
    const r = await ai.tanyaAI(AI_JENIS[jenis].instruksi(tahun), data);
    ai.simpanHasil(k, { ...r, waktu: new Date().toISOString(), oleh: currentUser()?.nama || 'admin', judul: `${AI_JENIS[jenis].judul(tahun)} · ${nm(st.pemda)}` });
    toast('Analisis AI selesai');
  } catch (e) { toast(e.message); }
  aiJalan = null; render();
}

function bindAI() {
  root.querySelectorAll('[data-ai]').forEach((b) => b.addEventListener('click', () => jalankanAI(b.dataset.ai)));
  const ambil = (jenis) => ai.getHasil(ai.hasilKey(jenis, st.pemda, jenis === 'lke' ? Number(st.tahun) : jenis === 'renaksi' ? 2025 : 'semua'));
  root.querySelectorAll('[data-ai-salin]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(ambil(b.dataset.aiSalin).text); toast('Teks analisis disalin'); } catch { toast('Gagal menyalin'); }
  }));
  root.querySelectorAll('[data-ai-unduh]').forEach((b) => b.addEventListener('click', () => {
    const h = ambil(b.dataset.aiUnduh);
    ai.unduhDoc(h.judul, ai.mdToHtml(h.text), `${fmtDate(h.waktu)} · model ${h.model} · KaRamBa RB`);
  }));
}

// ---------- halaman ----------
function render() {
  const tabs = TABS.filter((t) => !t[2] || (t[2] === 'admin' ? isAdmin() : !!currentUser()));
  if (!tabs.some((t) => t[0] === st.tab)) st.tab = 'lhe';
  const lke = st.pemda ? lkeOf(st.pemda) : [];
  if (st.tab === 'lke' && lke.length && !lke.some((l) => String(l.tahun) === String(st.tahun))) st.tahun = String(lke[lke.length - 1].tahun);
  writeHash();
  const punya = (id) => lkeOf(id).length || lheOf(id).length;
  const grp = (j) => D.pemda.filter((p) => p.jenis === j);
  const opt = (p) => `<option value="${p.id}" ${p.id === st.pemda ? 'selected' : ''}>${esc(p.nama)}${punya(p.id) ? '' : ' (belum ada data)'}</option>`;

  let filters = '';
  let body = '';
  if (st.tab === 'upload') body = viewUpload();
  else if (st.tab === 'status') body = viewStatus();
  else {
    filters = `<section class="card pad-s" aria-label="Pilihan data"><div class="filters">
      <label class="field wide">Pemerintah daerah<select id="sel-pemda"><option value="">Pilih provinsi / kabupaten / kota…</option>
        <optgroup label="Provinsi">${grp('provinsi').map(opt).join('')}</optgroup>
        <optgroup label="Kota">${grp('kota').map(opt).join('')}</optgroup>
        <optgroup label="Kabupaten">${grp('kabupaten').map(opt).join('')}</optgroup></select></label>
      ${st.pemda && st.tab === 'lke' && lke.length ? `<label class="field">Tahun LKE<select id="sel-tahun">${[...lke].reverse().map((l) => `<option ${String(l.tahun) === String(st.tahun) ? 'selected' : ''}>${l.tahun}</option>`).join('')}</select></label>` : ''}
      ${st.pemda && st.tab === 'banding' && lke.length ? `<label class="field">Nilai yang dibandingkan<select id="sel-nilai">${NILAI.map(([k, l]) => `<option value="${k}" ${k === st.nilai ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    </div></section>`;
    if (!st.pemda) body = '<p class="empty">Pilih pemerintah daerah untuk melihat datanya.</p>';
    else if (st.tab === 'lhe') body = viewLhe();
    else if (!lke.length) body = `<p class="empty">Data LKE ${esc(nm(st.pemda))} belum diunggah.</p>`;
    else body = st.tab === 'lke'
      ? viewLke() + aiPanel('lke', Number(st.tahun)) + (st.pemda === PK_PEMDA && String(st.tahun) === '2025' ? aiPanel('renaksi', 2025) : '')
      : viewBanding() + aiPanel('banding', 'semua');
  }

  root.innerHTML = `
  <main class="wrap pub-main" style="padding-top:28px;gap:20px">
    <section class="card" style="gap:4px"><h1 style="font-size:28px">RB Pemda Kalsel</h1>
      <p class="muted" style="margin:0">Kumpulan Laporan Hasil Evaluasi (LHE) dan Lembar Kerja Evaluasi (LKE) Reformasi Birokrasi dari Kementerian PANRB untuk Pemerintah Provinsi dan Kabupaten/Kota se-Kalimantan Selatan.</p></section>
    <nav class="subtabs" aria-label="Sub menu RB Pemda Kalsel">${tabs.map(([k, l]) => `<a href="#tab=${k}${st.pemda && k !== 'upload' ? `&pemda=${st.pemda}` : ''}" data-tab="${k}" ${k === st.tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
    ${filters}
    <div id="body" class="stack" style="gap:20px">${body}</div>
  </main>
  <footer class="pub-foot"><div class="wrap">
    <span><b style="color:#fff">${esc(APP.pengelola)}</b><br>Sumber: Laporan Hasil Evaluasi dan LKE Reformasi Birokrasi, Portal RB Kementerian PANRB.</span>
    <span>Catatan, rekomendasi, dan sanggah evaluator tidak ditampilkan.<br>Untuk dokumen lengkap, lihat file LHE.</span>
  </div></footer>`;

  root.querySelectorAll('[data-tab]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); st.tab = a.dataset.tab; render(); }));
  root.querySelector('#sel-pemda')?.addEventListener('change', (e) => { st.pemda = e.target.value; render(); });
  root.querySelector('#sel-tahun')?.addEventListener('change', (e) => { st.tahun = e.target.value; render(); });
  root.querySelector('#sel-nilai')?.addEventListener('change', (e) => { st.nilai = e.target.value; render(); });
  root.querySelector('#btn-xlsx')?.addEventListener('click', async () => { try { await unduh(); } catch (e) { toast(e.message); } });
  if (st.tab === 'upload') { bindUpload(); bindPk(); }
  bindAI();
  root.querySelector('#sel-pk-st')?.addEventListener('change', (e) => { pkTahun = Number(e.target.value); render(); });
}

window.addEventListener('beforeunload', (e) => { if (pend.size) { e.preventDefault(); e.returnValue = ''; } });

readHash();
Promise.all([db.init(), db.rbPemda(), muatUnggahan()]).then(([, d]) => {
  D = d;
  renderHeader();
  render();
  // tautan dengan #tab=…&pemda=… yang dibuka saat halaman sudah terbuka
  window.addEventListener('hashchange', () => { Object.assign(st, { tab: 'lhe', pemda: '', tahun: '', nilai: 'skor' }); readHash(); render(); });
}).catch((e) => { root.innerHTML = `<p class="empty">${esc(e.message)}</p>`; });
