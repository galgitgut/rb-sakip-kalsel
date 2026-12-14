// Arsip Rencana Aksi RB 2026 (format lama, dari file Excel Renaksi & Realisasi TW IV).
// Sub menu: general | tematik | indikator. Semua pengguna yang login bisa melihat; hanya admin yang mengubah.
// Koleksi: ra26Ind (indikator General), ra26G (baris output General), ra26Tema, ra26T (baris Tematik), ra26RI (realisasi indikator).
import * as db from '../data/store.js';
import { esc, fmtNum, fmtRp, fmtDate, parseNum, openDialog, toast } from '../util.js';
import { pageHead } from './shared.js';
import { writeXlsx, downloadBlob } from '../xlsx-lite.js';

const TW = ['I', 'II', 'III', 'IV'];
const st = { ind: '', koor: '', q: '', real: true, tema: '' };

// ---------- nilai: angka tetap angka, teks tetap teks ----------
export function numOf(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  const m = String(v).trim().match(/^-?\d[\d.]*(,\d+)?/);
  return m ? parseNum(m[0]) : null;
}
const show = (v) => (v === null || v === undefined || v === '' ? '<span class="muted">–</span>'
  : typeof v === 'number' ? fmtNum(v, 4) : `<span class="pre">${esc(v)}</span>`);
const showRp = (v) => (v === null || v === undefined || v === '' ? '<span class="muted">–</span>' : typeof v === 'number' ? fmtRp(v) : `<span class="pre">${esc(v)}</span>`);
const inVal = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v));
function toVal(s) {
  const t = String(s ?? '').trim();
  if (!t) return null;
  if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$/.test(t) || /^-?\d+(,\d+)?$/.test(t)) return parseNum(t);
  return t;
}
const stamp = (user) => ({ diubahOleh: user.nama || user.username, diubahPada: new Date().toISOString() });
const diubah = (r) => (r.diubahPada ? `<div class="xs muted">Diubah ${esc(r.diubahOleh)} · ${fmtDate(r.diubahPada)}</div>` : '');

// Realisasi total = jumlah realisasi TW I–IV. Baris yang target totalnya kumulatif di Excel
// (Total = target TW terakhir, mis. 25/50/75/100 → 100) memakai realisasi triwulan terakhir yang terisi.
export function kumulatif(r) {
  const t = r.target.map(numOf).filter((v) => v !== null);
  const tot = numOf(r.total);
  if (!t.length || tot === null) return false;
  const sum = t.reduce((a, b) => a + b, 0);
  return Math.abs(sum - tot) > 1e-9 && (Math.abs(t[t.length - 1] - tot) < 1e-9 || Math.abs(Math.max(...t) - tot) < 1e-9);
}
export function realTotal(realisasi, kum) {
  const tv = realisasi.map((x) => numOf(x.target));
  const av = realisasi.map((x) => (typeof x.anggaran === 'number' ? x.anggaran : numOf(x.anggaran)));
  const isi = tv.filter((v) => v !== null);
  return {
    target: !isi.length ? null : kum ? [...tv].reverse().find((v) => v !== null) : isi.reduce((a, b) => a + b, 0),
    anggaran: av.some((v) => v !== null) ? av.reduce((a, b) => a + (b || 0), 0) : null,
  };
}
function totalCell(r) {
  const kum = kumulatif(r);
  const x = realTotal(r.realisasi, kum);
  const tt = numOf(r.total);
  const tone = x.target === null || tt === null || tt === 0 ? '' : x.target >= tt ? 'ok' : 'kurang';
  if (x.target === null && x.anggaran === null) return '<td class="rz tot"><span class="muted">–</span></td>';
  return `<td class="rz tot ${tone}"><b>${x.target === null ? '–' : fmtNum(x.target, 4)}</b>${kum ? '<span class="xs muted"> (kumulatif)</span>' : ''}
    ${x.anggaran !== null ? `<div class="xs">${fmtRp(x.anggaran)}</div>` : ''}</td>`;
}

// Sel realisasi satu triwulan: realisasi target (warna bila dibanding target TW), anggaran, tautan bukti.
function realCell(target, r) {
  const rt = numOf(r.target); const tt = numOf(target);
  const tone = rt === null || tt === null || tt === 0 ? '' : rt >= tt ? 'ok' : 'kurang';
  const isi = r.target !== null || r.anggaran !== null || r.link;
  if (!isi) return '<td class="rz"><span class="muted">–</span></td>';
  return `<td class="rz ${tone}"><b>${r.target === null ? '–' : typeof r.target === 'number' ? fmtNum(r.target, 4) : esc(r.target)}</b>
    ${r.anggaran !== null ? `<div class="xs">${typeof r.anggaran === 'number' ? fmtRp(r.anggaran) : esc(String(r.anggaran).slice(0, 60))}</div>` : ''}
    ${r.link ? (/^https?:\/\//.test(r.link) ? `<a class="xs" href="${esc(r.link)}" target="_blank" rel="noopener">Bukti dukung</a>` : `<div class="xs muted">${esc(r.link)}</div>`) : ''}</td>`;
}

// rowspan untuk sel yang nilainya sama berturut-turut
function spans(rows, keyFn) {
  const out = new Array(rows.length).fill(0);
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && keyFn(rows[j]) === keyFn(rows[i])) j++;
    out[i] = j - i; i = j;
  }
  return out;
}
// rowspan anggaran mengikuti sel gabungan di Excel (anggaranBaris)
function anggaranSpans(rows) {
  const out = []; let sisa = 0;
  rows.forEach((r, i) => {
    if (r.anggaranBaris > 0) { const n = Math.min(r.anggaranBaris, rows.length - i); out.push(n); sisa = n - 1; }
    else if (sisa > 0) { out.push(-1); sisa--; } else out.push(1);
  });
  return out;
}

// ---------- halaman ----------
export async function render(el, ctx) {
  await db.ensure2026();
  const admin = ctx.user.role === 'admin';
  const head = pageHead('Arsip · Format lama', 'Rencana Aksi RB 2026', '',
    admin ? '<button class="btn small secondary" id="btn-reset26">Muat ulang dari file</button>' : '');
  const body = ctx.sub === 'tematik' ? tematikView(admin) : ctx.sub === 'indikator' ? indikatorView(admin) : generalView(admin);
  el.innerHTML = head + body;
  bind(el, ctx, admin);
}

// ---------- General ----------
function generalView(admin) {
  const inds = db.all('ra26Ind');
  const koors = [...new Set(inds.map((i) => i.koordinator).filter(Boolean))];
  const q = st.q.trim().toLowerCase();
  const list = inds.filter((i) => (!st.ind || i.id === st.ind) && (!st.koor || i.koordinator === st.koor)).map((i) => ({ i, rows: db.where('ra26G', (r) => r.indikatorId === i.id).sort((a, b) => a.urut - b.urut) }))
    .filter(({ i, rows }) => !q || [i.nama, ...rows.flatMap((r) => [r.rencanaAksi, r.output])].some((t) => String(t || '').toLowerCase().includes(q)));
  const nRows = list.reduce((a, x) => a + x.rows.length, 0);
  const total = list.reduce((a, x) => a + x.rows.reduce((s, r) => s + (typeof r.anggaran === 'number' ? r.anggaran : 0), 0), 0);
  return `<section class="card pad-s"><div class="filters">
      <label class="field wide">Indikator<select id="f-ind"><option value="">Semua indikator (${inds.length})</option>${inds.map((i) => `<option value="${i.id}" ${i.id === st.ind ? 'selected' : ''}>${i.no}. ${esc(i.nama)}</option>`).join('')}</select></label>
      <label class="field">Koordinator<select id="f-koor"><option value="">Semua koordinator</option>${koors.map((k) => `<option ${k === st.koor ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
      <label class="field">Cari<input id="f-q" type="search" value="${esc(st.q)}" placeholder="Indikator, rencana aksi, output…"></label>
      <label class="check"><input type="checkbox" id="f-real" ${st.real ? 'checked' : ''}> Tampilkan realisasi TW I–IV</label>
      <button class="btn small outline" id="btn-xlsx">Unduh .xlsx</button>
    </div></section>
    <p class="small muted" style="margin:0">${list.length} indikator · ${nRows} baris output · total anggaran ${fmtRp(total)}</p>
    ${list.length ? list.map(({ i, rows }) => generalBlock(i, rows, admin)).join('') : '<p class="empty">Tidak ada yang cocok dengan filter.</p>'}`;
}

function generalBlock(i, rows, admin) {
  const raSp = spans(rows, (r) => r.rencanaAksi || '');
  const agSp = anggaranSpans(rows);
  const nReal = st.real ? 4 : 0;
  return `<section class="card ra-block" aria-labelledby="h-${i.id}">
    <div class="row-between"><div class="stack" style="gap:4px">
      <span class="xs muted">${esc(i.komponen || '')} · ${esc(i.subkomponen || '')}</span>
      <h3 id="h-${i.id}">${i.no}. ${esc(i.nama)}</h3>
      <div class="ra-meta small"><b>Target 2026:</b> ${show(i.target)}<span class="sep">|</span><b>Baseline (2025):</b> ${show(i.baseline)}<span class="sep">|</span>Koordinator: ${esc(i.koordinator || '–')}</div>
      ${diubah(i)}</div>
      ${admin ? `<button class="btn small secondary" data-ubah-ind="${i.id}">Ubah indikator</button>` : ''}</div>
    ${i.catatan || i.rekomendasi ? `<details class="lhe"><summary>Catatan & Rekomendasi LHE 2025</summary><div class="ping-grid">
      <div><b class="small">Catatan</b><div class="ping-box">${esc(i.catatan || '–')}</div></div>
      <div><b class="small">Rekomendasi</b><div class="ping-box">${esc(i.rekomendasi || '–')}</div></div></div></details>` : ''}
    <div class="table-scroll" style="max-height:none"><table class="grid ra a26" style="min-width:${1100 + (nReal ? 5 * 150 : 0)}px">
      <thead><tr><th rowspan="2" style="min-width:240px">Rencana Aksi</th><th colspan="2">Output</th><th colspan="5">Target</th><th rowspan="2">Jumlah Anggaran</th>
        ${st.real ? `<th colspan="5" class="rz-h">Realisasi (target · anggaran · bukti)</th>` : ''}${admin ? '<th rowspan="2"></th>' : ''}</tr>
      <tr><th style="min-width:200px">Indikator</th><th>Sat.</th>${TW.map((t) => `<th>TW ${t}</th>`).join('')}<th>Total</th>${st.real ? TW.map((t) => `<th class="rz-h">TW ${t}</th>`).join('') + '<th class="rz-h">Total</th>' : ''}</tr></thead>
      <tbody>${rows.map((r, k) => `<tr>
        ${raSp[k] ? `<td class="ra-txt" rowspan="${raSp[k]}">${show(r.rencanaAksi)}</td>` : ''}
        <td>${show(r.output)}${r.outputRenaksiSept ? `<div class="xs muted" title="Teks di file Renaksi Sept: ${esc(r.outputRenaksiSept)}">teks dari file realisasi</div>` : ''}${diubah(r)}</td><td>${show(r.satuan)}</td>
        ${r.target.map((v) => `<td class="n">${show(v)}</td>`).join('')}<td class="n"><b>${show(r.total)}</b></td>
        ${agSp[k] === -1 ? '' : `<td class="n" ${agSp[k] > 1 ? `rowspan="${agSp[k]}"` : ''}>${showRp(r.anggaran)}</td>`}
        ${st.real ? r.realisasi.map((x, t) => realCell(r.target[t], x)).join('') + totalCell(r) : ''}
        ${admin ? `<td><button class="btn small secondary" data-ubah="G:${r.id}">Ubah</button></td>` : ''}</tr>`).join('')}</tbody></table></div>
  </section>`;
}

// ---------- Tematik ----------
function tematikView(admin) {
  const temas = db.all('ra26Tema');
  if (!temas.some((t) => t.id === st.tema)) st.tema = temas[0]?.id || '';
  const t = temas.find((x) => x.id === st.tema);
  const rows = db.where('ra26T', (r) => r.temaId === st.tema).sort((a, b) => a.urut - b.urut);
  const gKey = (r) => [r.aspek, r.permasalahan, r.sasaran, r.indikator, r.targetIndikator].join('|');
  const gSp = spans(rows, gKey);
  const raSp = spans(rows, (r) => gKey(r) + '|' + (r.rencanaAksi || ''));
  const kSp = spans(rows, (r) => `${r.koordinator}|${r.pelaksana}`);
  const agSp = anggaranSpans(rows);
  const total = rows.reduce((s, r) => s + (typeof r.anggaran === 'number' ? r.anggaran : 0), 0);
  return `<section class="card pad-s"><div class="inline" role="group" aria-label="Tema" style="gap:8px">
      ${temas.map((x) => `<button type="button" class="chip" data-tema="${x.id}" aria-pressed="${x.id === st.tema}">${esc(x.tema)}${x.pd ? ` (${esc(x.pd)})` : ''}</button>`).join('')}</div>
      <div class="inline" style="justify-content:space-between;margin-top:12px"><label class="check"><input type="checkbox" id="f-real" ${st.real ? 'checked' : ''}> Tampilkan realisasi TW I–IV</label>
      <button class="btn small outline" id="btn-xlsx">Unduh .xlsx</button></div></section>
    <section class="card" aria-labelledby="h-tema"><div class="stack" style="gap:2px"><span class="eyebrow">RB Tematik 2026</span><h2 id="h-tema">${esc(t?.tema || '')}${t?.pd ? ` · ${esc(t.pd)}` : ''}</h2>
      <span class="small muted">${rows.length} baris rencana aksi · total anggaran ${fmtRp(total)}</span></div>
    <div class="table-scroll" style="max-height:none"><table class="grid ra a26 tem" style="min-width:${2100 + (st.real ? 750 : 0)}px">
      <thead><tr><th rowspan="2">Aspek</th><th rowspan="2" style="min-width:260px">Permasalahan</th><th rowspan="2" style="min-width:200px">Sasaran</th><th rowspan="2" style="min-width:200px">Indikator</th><th rowspan="2">Target</th>
        <th rowspan="2" style="min-width:240px">Rencana Aksi</th><th colspan="2">Output</th><th colspan="5">Target</th><th rowspan="2" style="min-width:160px">Jenis kegiatan aksi</th><th rowspan="2">Jumlah Anggaran</th><th rowspan="2" style="min-width:180px">Koordinator</th><th rowspan="2">Pelaksana</th>
        ${st.real ? '<th colspan="5" class="rz-h">Realisasi (target · anggaran · bukti)</th>' : ''}${admin ? '<th rowspan="2"></th>' : ''}</tr>
      <tr><th style="min-width:200px">Indikator</th><th>Sat</th>${TW.map((x) => `<th>TW ${x}</th>`).join('')}<th>Total</th>${st.real ? TW.map((x) => `<th class="rz-h">TW ${x}</th>`).join('') + '<th class="rz-h">Total</th>' : ''}</tr></thead>
      <tbody>${rows.map((r, k) => `<tr>
        ${gSp[k] ? ['aspek', 'permasalahan', 'sasaran', 'indikator', 'targetIndikator'].map((f) => `<td class="grp-t" rowspan="${gSp[k]}">${show(r[f])}</td>`).join('') : ''}
        ${raSp[k] ? `<td class="ra-txt" rowspan="${raSp[k]}">${show(r.rencanaAksi)}</td>` : ''}
        <td>${show(r.output)}${diubah(r)}</td><td>${show(r.satuan)}</td>${r.target.map((v) => `<td class="n">${show(v)}</td>`).join('')}<td class="n"><b>${show(r.total)}</b></td>
        <td class="small">${show(r.jenisKegiatan)}</td>
        ${agSp[k] === -1 ? '' : `<td class="n" ${agSp[k] > 1 ? `rowspan="${agSp[k]}"` : ''}>${showRp(r.anggaran)}</td>`}
        ${kSp[k] ? `<td class="small" rowspan="${kSp[k]}">${show(r.koordinator)}</td><td class="small" rowspan="${kSp[k]}">${show(r.pelaksana)}</td>` : ''}
        ${st.real ? r.realisasi.map((x, i) => realCell(r.target[i], x)).join('') + totalCell(r) : ''}
        ${admin ? `<td><button class="btn small secondary" data-ubah="T:${r.id}">Ubah</button></td>` : ''}</tr>`).join('')}</tbody></table></div>
    </section>`;
}

// ---------- Realisasi indikator (General) ----------
export function capaianInd(i, ri) {
  const t = numOf(i.target); const r = numOf(ri?.realisasi);
  return t && r !== null ? (r / t) * 100 : null;
}
function indikatorView(admin) {
  const inds = db.all('ra26Ind');
  const ri = (id) => db.get('ra26RI', id) || { id, indikatorId: id };
  const terisi = inds.filter((i) => ri(i.id).realisasi !== null && ri(i.id).realisasi !== undefined).length;
  return `<div class="note info small" style="margin:0">Realisasi indikator RB General 2026 diisi setelah nilai resmi tiap indikator rilis. Capaian = realisasi ÷ target × 100 (hanya untuk nilai berupa angka). ${terisi} dari ${inds.length} indikator sudah terisi.</div>
    <section class="card"><div class="table-scroll" style="max-height:none"><table class="grid" style="min-width:1200px">
      <thead><tr><th style="width:44px">No</th><th style="min-width:260px">Indikator</th><th>Koordinator</th><th>Target 2026</th><th>Baseline (2025)</th><th>Realisasi 2026</th><th>Capaian</th><th>Sumber</th><th>Tanggal rilis</th><th>Dokumen</th>${admin ? '<th></th>' : ''}</tr></thead>
      <tbody>${inds.map((i) => {
        const x = ri(i.id); const c = capaianInd(i, x);
        return `<tr><td class="c">${i.no}</td><td>${esc(i.nama)}${x.catatan ? `<div class="xs muted">${esc(x.catatan)}</div>` : ''}${diubah(x)}</td><td class="small">${esc(i.koordinator || '–')}</td>
          <td class="n">${show(i.target)}</td><td class="n">${show(i.baseline)}</td><td class="n"><b>${show(x.realisasi)}</b></td>
          <td class="n">${c === null ? '<span class="muted">–</span>' : `<span class="${c >= 100 ? 't-good' : c >= 85 ? '' : 't-low'}">${fmtNum(c, 1)}%</span>`}</td>
          <td class="small">${esc(x.sumber || '–')}</td><td class="small">${x.tanggal ? fmtDate(x.tanggal) : '–'}</td>
          <td>${x.link ? `<a class="small" href="${esc(x.link)}" target="_blank" rel="noopener">Buka</a>` : '<span class="muted">–</span>'}</td>
          ${admin ? `<td><button class="btn small secondary" data-ubah-ri="${i.id}">Ubah</button></td>` : ''}</tr>`;
      }).join('')}</tbody></table></div></section>`;
}

// ---------- popup ubah ----------
const fld = (name, label, v, { area = false, rows = 2 } = {}) => area
  ? `<label class="field">${label}<textarea name="${name}" rows="${rows}">${esc(inVal(v))}</textarea></label>`
  : `<label class="field">${label}<input name="${name}" value="${esc(inVal(v))}"></label>`;

function realFields(r) {
  const x = realTotal(r.realisasi, kumulatif(r));
  return `<fieldset class="tw-real"><legend>Realisasi</legend><div class="tw-grid">
    ${TW.map((t, i) => `<div class="tw-col"><b class="small">TW ${t}</b>
      ${fld(`rt${i}`, 'Realisasi target', r.realisasi[i].target)}${fld(`ra${i}`, 'Realisasi anggaran', r.realisasi[i].anggaran)}${fld(`rl${i}`, 'Link bukti dukung', r.realisasi[i].link)}</div>`).join('')}
    <div class="tw-col tw-tot"><b class="small">Total (otomatis)</b>
      <label class="field">Realisasi target${kumulatif(r) ? ' <span class="xs muted">(kumulatif)</span>' : ''}<input name="tot-t" readonly tabindex="-1" value="${x.target === null ? '' : esc(fmtNum(x.target, 4))}"></label>
      <label class="field">Realisasi anggaran<input name="tot-a" readonly tabindex="-1" value="${x.anggaran === null ? '' : esc(fmtRp(x.anggaran))}"></label>
      <p class="xs muted" style="margin:0">Dihitung dari TW I–IV, ikut berubah saat diisi.</p></div>
  </div></fieldset>`;
}
// perbarui kolom Total di popup setiap kali realisasi triwulan diketik
function bindTotal(dlg, r) {
  const kum = kumulatif(r);
  dlg.addEventListener('input', (e) => {
    if (!/^(rt|ra)\d$/.test(e.target.name)) return;
    const fd = new FormData(dlg.querySelector('form'));
    const x = realTotal(readReal(fd), kum);
    dlg.querySelector('[name=tot-t]').value = x.target === null ? '' : fmtNum(x.target, 4);
    dlg.querySelector('[name=tot-a]').value = x.anggaran === null ? '' : fmtRp(x.anggaran);
  });
}
function readReal(fd) {
  return TW.map((_, i) => ({ target: toVal(fd.get(`rt${i}`)), anggaran: toVal(String(fd.get(`ra${i}`) || '').replace(/^Rp\.?\s*/i, '')), link: toVal(fd.get(`rl${i}`)) }));
}

function ubahBaris(ctx, kind, id) {
  const col = kind === 'G' ? 'ra26G' : 'ra26T';
  const r = db.get(col, id);
  const tem = kind === 'T';
  const dlg = openDialog(`<form method="dialog" class="dlg" novalidate>
    <div class="dlg-head"><span class="eyebrow">Renaksi 2026 · ${tem ? 'Tematik' : 'General'}</span><h2>Ubah rencana aksi & realisasi</h2></div>
    <div class="dlg-body stack" style="gap:14px">
      ${tem ? `<div class="out-grid1 half">${fld('aspek', 'Aspek', r.aspek)}${fld('targetIndikator', 'Target indikator', r.targetIndikator)}</div>
        ${fld('permasalahan', 'Permasalahan', r.permasalahan, { area: true, rows: 3 })}
        <div class="out-grid1 half">${fld('sasaran', 'Sasaran', r.sasaran, { area: true })}${fld('indikator', 'Indikator', r.indikator, { area: true })}</div>` : ''}
      ${fld('rencanaAksi', 'Rencana Aksi', r.rencanaAksi, { area: true, rows: 3 })}
      <div class="out-grid1">${fld('output', 'Indikator Output', r.output, { area: true })}${fld('satuan', 'Satuan', r.satuan)}</div>
      <div class="out-grid2">${TW.map((t, i) => fld(`tw${i}`, `Target TW ${t}`, r.target[i])).join('')}${fld('total', 'Total', r.total)}</div>
      ${r.anggaranBaris > 0 ? fld('anggaran', `Jumlah Anggaran${r.anggaranBaris > 1 ? ` (untuk ${r.anggaranBaris} baris output)` : ''}`, r.anggaran) : '<p class="xs muted" style="margin:0">Jumlah anggaran baris ini tercatat di baris pertama rencana aksinya.</p>'}
      ${tem ? `${fld('jenisKegiatan', 'Jenis kegiatan aksi', r.jenisKegiatan, { area: true })}<div class="out-grid1 half">${fld('koordinator', 'Koordinator', r.koordinator, { area: true })}${fld('pelaksana', 'Pelaksana', r.pelaksana, { area: true })}</div>`
        : fld('koordinator', 'Koordinator', r.koordinator)}
      ${realFields(r)}
    </div>
    <div class="dlg-foot"><button class="btn" value="simpan">Simpan</button><button class="btn secondary" value="batal" formnovalidate>Tutup</button></div>
  </form>`, async (fd) => {
    const upd = { ...r, rencanaAksi: toVal(fd.get('rencanaAksi')), output: toVal(fd.get('output')), satuan: toVal(fd.get('satuan')),
      target: TW.map((_, i) => toVal(fd.get(`tw${i}`))), total: toVal(fd.get('total')), koordinator: toVal(fd.get('koordinator')),
      realisasi: readReal(fd), ...stamp(ctx.user) };
    if (r.anggaranBaris > 0) upd.anggaran = toVal(String(fd.get('anggaran') || '').replace(/^Rp\.?\s*/i, ''));
    if (tem) for (const f of ['aspek', 'permasalahan', 'sasaran', 'indikator', 'targetIndikator', 'jenisKegiatan', 'pelaksana']) upd[f] = toVal(fd.get(f));
    await db.save(col, upd);
    toast('Perubahan disimpan'); ctx.rerender();
  });
  dlg.classList.add('wide');
  bindTotal(dlg, r);
}

function ubahIndikator(ctx, id) {
  const i = db.get('ra26Ind', id);
  const dlg = openDialog(`<form method="dialog" class="dlg" novalidate>
    <div class="dlg-head"><span class="eyebrow">Renaksi 2026 · General</span><h2>Ubah indikator ${i.no}</h2></div>
    <div class="dlg-body stack" style="gap:14px">
      ${fld('nama', 'Indikator', i.nama)}
      <div class="out-grid1 half">${fld('target', 'Target 2026', i.target)}${fld('baseline', 'Baseline (2025)', i.baseline)}</div>
      ${fld('koordinator', 'Koordinator', i.koordinator)}
      ${fld('catatan', 'Catatan (LHE 2025)', i.catatan, { area: true, rows: 4 })}
      ${fld('rekomendasi', 'Rekomendasi (LHE 2025)', i.rekomendasi, { area: true, rows: 4 })}
    </div>
    <div class="dlg-foot"><button class="btn" value="simpan">Simpan</button><button class="btn secondary" value="batal" formnovalidate>Tutup</button></div>
  </form>`, async (fd) => {
    await db.save('ra26Ind', { ...i, nama: toVal(fd.get('nama')) || i.nama, target: toVal(fd.get('target')), baseline: toVal(fd.get('baseline')),
      koordinator: toVal(fd.get('koordinator')), catatan: toVal(fd.get('catatan')), rekomendasi: toVal(fd.get('rekomendasi')), ...stamp(ctx.user) });
    toast('Indikator diperbarui'); ctx.rerender();
  });
  dlg.classList.add('wide');
}

function ubahRealisasiInd(ctx, id) {
  const i = db.get('ra26Ind', id);
  const x = db.get('ra26RI', id) || { id, indikatorId: id };
  openDialog(`<form method="dialog" class="dlg" novalidate>
    <div class="dlg-head"><span class="eyebrow">Realisasi Indikator 2026</span><h2>${i.no}. ${esc(i.nama)}</h2></div>
    <div class="dlg-body stack" style="gap:14px">
      <p class="small muted" style="margin:0">Target 2026: <b>${show(i.target)}</b> · Baseline (2025): <b>${show(i.baseline)}</b></p>
      <div class="out-grid1 half">${fld('realisasi', 'Realisasi 2026', x.realisasi)}<label class="field">Tanggal rilis<input type="date" name="tanggal" value="${esc(x.tanggal || '')}"></label></div>
      ${fld('sumber', 'Sumber (mis. LHE RB 2026, Kemendagri, BPK)', x.sumber)}
      ${fld('link', 'Link dokumen', x.link)}
      ${fld('catatan', 'Catatan', x.catatan, { area: true })}
    </div>
    <div class="dlg-foot"><button class="btn" value="simpan">Simpan</button><button class="btn secondary" value="batal" formnovalidate>Tutup</button></div>
  </form>`, async (fd) => {
    await db.save('ra26RI', { ...x, realisasi: toVal(fd.get('realisasi')), tanggal: fd.get('tanggal') || null, sumber: toVal(fd.get('sumber')), link: toVal(fd.get('link')), catatan: toVal(fd.get('catatan')), ...stamp(ctx.user) });
    toast('Realisasi indikator disimpan'); ctx.rerender();
  });
}

// ---------- unduh ----------
const cell = (v) => (v === undefined ? null : v);
async function unduh(sub) {
  const realHead = [...TW.flatMap((t) => [`Realisasi Target TW ${t}`, `Realisasi Anggaran TW ${t}`, `Link Bukti TW ${t}`]), 'Realisasi Target Total', 'Realisasi Anggaran Total'];
  const realRow = (r) => { const x = realTotal(r.realisasi, kumulatif(r)); return [...r.realisasi.flatMap((y) => [cell(y.target), cell(y.anggaran), cell(y.link)]), x.target, x.anggaran]; };
  if (sub === 'tematik') {
    const head = ['Tema', 'PD', 'Aspek', 'Permasalahan', 'Sasaran', 'Indikator', 'Target', 'Rencana Aksi', 'Output', 'Sat', 'TW I', 'TW II', 'TW III', 'TW IV', 'Total', 'Jenis kegiatan aksi', 'Jumlah Anggaran', 'Koordinator', 'Pelaksana', ...realHead];
    const rows = [head];
    for (const t of db.all('ra26Tema')) for (const r of db.where('ra26T', (x) => x.temaId === t.id).sort((a, b) => a.urut - b.urut)) {
      rows.push([t.tema, t.pd, r.aspek, r.permasalahan, r.sasaran, r.indikator, r.targetIndikator, r.rencanaAksi, r.output, r.satuan, ...r.target, r.total, r.jenisKegiatan, r.anggaran, r.koordinator, r.pelaksana, ...realRow(r)].map(cell));
    }
    downloadBlob(await writeXlsx([{ name: 'Tematik 2026', rows, boldRows: 1 }]), 'Renaksi_RB_Tematik_2026.xlsx');
  } else {
    const head = ['No', 'Komponen', 'Sub Komponen', 'Indikator', 'Target 2026', 'Baseline (2025)', 'Rencana Aksi', 'Output', 'Sat.', 'TW I', 'TW II', 'TW III', 'TW IV', 'Total', 'Jumlah Anggaran', 'Koordinator', ...realHead];
    const rows = [head];
    for (const i of db.all('ra26Ind')) for (const r of db.where('ra26G', (x) => x.indikatorId === i.id).sort((a, b) => a.urut - b.urut)) {
      rows.push([i.no, i.komponen, i.subkomponen, i.nama, i.target, i.baseline, r.rencanaAksi, r.output, r.satuan, ...r.target, r.total, r.anggaran, r.koordinator, ...realRow(r)].map(cell));
    }
    downloadBlob(await writeXlsx([{ name: 'General 2026', rows, boldRows: 1 }]), 'Renaksi_RB_General_2026.xlsx');
  }
}

// ---------- event ----------
function bind(el, ctx, admin) {
  const re = () => ctx.rerender();
  el.querySelector('#f-ind')?.addEventListener('change', (e) => { st.ind = e.target.value; re(); });
  el.querySelector('#f-koor')?.addEventListener('change', (e) => { st.koor = e.target.value; re(); });
  let t; el.querySelector('#f-q')?.addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value; re(); setTimeout(() => { const q = document.getElementById('f-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 0); }, 300); });
  el.querySelector('#f-real')?.addEventListener('change', (e) => { st.real = e.target.checked; re(); });
  el.querySelectorAll('[data-tema]').forEach((b) => b.addEventListener('click', () => { st.tema = b.dataset.tema; re(); }));
  el.querySelector('#btn-xlsx')?.addEventListener('click', async () => { try { await unduh(ctx.sub); } catch (e) { toast(e.message); } });
  el.querySelector('#btn-reset26')?.addEventListener('click', async () => {
    if (!confirm('Muat ulang data Renaksi 2026 dari file Excel asli? Semua perbaikan manual pada arsip 2026 akan hilang.')) return;
    await db.ensure2026({ reset: true }); toast('Data 2026 dimuat ulang dari file'); re();
  });
  if (!admin) return;
  el.onclick = (e) => {
    const b = e.target.closest('[data-ubah],[data-ubah-ind],[data-ubah-ri]');
    if (!b) return;
    if (b.dataset.ubah) { const [k, id] = b.dataset.ubah.split(':'); ubahBaris(ctx, k, id); }
    if (b.dataset.ubahInd) ubahIndikator(ctx, b.dataset.ubahInd);
    if (b.dataset.ubahRi) ubahRealisasiInd(ctx, b.dataset.ubahRi);
  };
}
