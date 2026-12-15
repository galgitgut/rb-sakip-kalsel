// Beranda dari arsip Renaksi RB 2026 (data sungguhan, format lama).
// Rumus (per baris output, s.d. triwulan yang dipilih):
// - Kelengkapan pelaporan = sel TW bertarget yang sudah ada realisasi target ÷ semua sel TW bertarget.
// - Capaian output = realisasi ÷ target, maks. 100%. Satuan persen dianggap kumulatif (TW terakhir), selain itu dijumlah.
// - Serapan = realisasi anggaran TW I s.d. TW terpilih ÷ jumlah anggaran.
import * as db from './data/store.js';
import { esc, fmtRp } from './util.js';
import { pbar, pct, TW_LABEL } from './ringkasan.js';
import { numOf, capaianInd } from './pages/renaksi-2026.js';

const persen = (r) => /%|persen/i.test(String(r.satuan || ''));

function rowMetric(r, tw) {
  let exp = 0, rep = 0, sumT = 0, sumR = 0, lastT = null, lastR = null;
  for (let i = 0; i < tw; i++) {
    const t = numOf(r.target[i]);
    const x = r.realisasi[i] || {};
    const rv = numOf(x.target);
    if (t !== null && t !== 0) {
      exp++;
      if (x.target !== null && x.target !== undefined) rep++;
      sumT += t; sumR += rv || 0; lastT = t; lastR = rv;
    }
  }
  let cap = null;
  if (exp) cap = persen(r) ? (lastT ? Math.min(100, ((lastR || 0) / lastT) * 100) : null) : sumT ? Math.min(100, (sumR / sumT) * 100) : null;
  let realAng = 0;
  for (let i = 0; i < tw; i++) { const a = numOf(r.realisasi[i]?.anggaran); if (a !== null && typeof r.realisasi[i].anggaran === 'number') realAng += a; }
  return { exp, rep, cap, ang: typeof r.anggaran === 'number' ? r.anggaran : 0, realAng };
}

export function metrics26(rows, tw) {
  const ms = rows.map((r) => rowMetric(r, tw));
  const exp = ms.reduce((a, m) => a + m.exp, 0);
  const rep = ms.reduce((a, m) => a + m.rep, 0);
  const caps = ms.map((m) => m.cap).filter((v) => v !== null);
  const ang = ms.reduce((a, m) => a + m.ang, 0);
  const realAng = ms.reduce((a, m) => a + m.realAng, 0);
  return { n: rows.length, kelengkapan: exp ? (rep / exp) * 100 : null, capaian: caps.length ? caps.reduce((a, b) => a + b, 0) / caps.length : null, anggaran: ang, realisasi: realAng, serapan: ang ? (realAng / ang) * 100 : null };
}
// satu triwulan saja (untuk tren)
function metricsTw26(rows, i) {
  let exp = 0, rep = 0, ang = 0; const caps = [];
  for (const r of rows) {
    const t = numOf(r.target[i]); const x = r.realisasi[i] || {};
    if (t !== null && t !== 0) { exp++; if (x.target !== null && x.target !== undefined) rep++; const rv = numOf(x.target); caps.push(Math.min(100, ((rv || 0) / t) * 100)); }
    if (typeof x.anggaran === 'number') ang += x.anggaran;
  }
  return { exp, rep, kelengkapan: exp ? (rep / exp) * 100 : null, capaian: caps.length ? caps.reduce((a, b) => a + b, 0) / caps.length : null, realisasi: ang };
}

const HEAD = '<tr><th style="text-align:left">%L%</th><th>Jumlah output</th><th>Kelengkapan</th><th>Capaian output</th><th>Anggaran</th><th>Realisasi</th><th>Serapan</th></tr>';
const mRow = (label, m, extra = '') => `<tr><td>${label}${extra}</td><td class="n">${m.n}</td><td>${pbar(m.kelengkapan)}</td><td>${pbar(m.capaian)}</td><td class="n">${fmtRp(m.anggaran)}</td><td class="n">${fmtRp(m.realisasi)}</td><td class="n">${pct(m.serapan)}</td></tr>`;

export const TABS26 = [['ringkasan', 'Ringkasan'], ['indikator', 'Per Indikator'], ['tema', 'Per Tema'], ['perhatian', 'Perlu Perhatian']];

export async function beranda26Html(tab, tw) {
  await db.ensure2026();
  const inds = db.all('ra26Ind');
  const G = db.all('ra26G');
  const T = db.all('ra26T');
  const temas = db.all('ra26Tema');
  const namaTema = [...new Set(temas.map((t) => t.tema))];
  const rowsTema = (nama) => T.filter((r) => temas.find((t) => t.id === r.temaId)?.tema === nama);
  const perInd = inds.map((i) => ({ i, m: metrics26(G.filter((r) => r.indikatorId === i.id), tw), ri: db.get('ra26RI', i.id) }));

  if (tab === 'indikator') {
    return `<section class="card"><h2>Per indikator RB General 2026</h2><div class="table-wrap"><table class="grid" style="min-width:1100px">
      <thead><tr><th>No</th><th style="text-align:left">Indikator</th><th>Koordinator</th><th>Output</th><th>Kelengkapan</th><th>Capaian output</th><th>Serapan</th><th>Realisasi indikator</th></tr></thead>
      <tbody>${perInd.map(({ i, m, ri }) => { const c = capaianInd(i, ri); return `<tr><td class="c">${i.no}</td><td>${esc(i.nama)}</td><td class="small">${esc(i.koordinator || '–')}</td><td class="n">${m.n}</td>
        <td>${pbar(m.kelengkapan)}</td><td>${pbar(m.capaian)}</td><td class="n">${pct(m.serapan)}</td>
        <td class="n">${ri?.realisasi != null ? `<b>${esc(ri.realisasi)}</b> <span class="xs muted">target ${esc(i.target ?? '–')}${c !== null ? ` · ${pct(c)}` : ''}</span>` : '<span class="xs muted">belum rilis</span>'}</td></tr>`; }).join('')}</tbody></table></div></section>`;
  }
  if (tab === 'tema') {
    return `<section class="card"><h2>Per tema RB Tematik 2026</h2><div class="table-wrap"><table class="grid" style="min-width:900px"><thead>${HEAD.replace('%L%', 'Tema')}</thead>
      <tbody>${namaTema.map((n) => mRow(esc(n), metrics26(rowsTema(n), tw), temas.filter((t) => t.tema === n && t.pd).length ? `<div class="xs muted">${temas.filter((t) => t.tema === n).map((t) => t.pd || '').filter(Boolean).join(', ')}</div>` : '')).join('')}</tbody></table></div></section>`;
  }
  if (tab === 'perhatian') {
    const low = perInd.filter((x) => x.m.capaian !== null).sort((a, b) => a.m.capaian - b.m.capaian).slice(0, 10);
    const belum = perInd.filter((x) => (x.m.kelengkapan ?? 100) < 100).sort((a, b) => a.m.kelengkapan - b.m.kelengkapan);
    return `<div class="dash-grid">
      <section class="card span-6 soft-yellow"><h2>Capaian output terendah</h2><span class="small muted">Indikator RB General, s.d. TW ${TW_LABEL[tw - 1]}</span>
        ${low.map(({ i, m }) => `<div class="inline between" style="flex-wrap:nowrap;gap:16px"><span class="small" style="min-width:0">${i.no}. ${esc(i.nama)}</span>${pbar(m.capaian)}</div>`).join('')}</section>
      <section class="card span-6"><h2>Pelaporan belum lengkap</h2><span class="small muted">Ada output bertarget yang belum diisi realisasinya</span>
        ${belum.length ? belum.map(({ i, m }) => `<div class="inline between" style="flex-wrap:nowrap;gap:16px"><span class="small" style="min-width:0">${i.no}. ${esc(i.nama)}</span>${pbar(m.kelengkapan)}</div>`).join('') : '<p class="small muted">Semua output bertarget sudah dilaporkan.</p>'}</section></div>`;
  }

  const mg = metrics26(G, tw); const mt = metrics26(T, tw); const all = metrics26([...G, ...T], tw);
  const riIsi = inds.filter((i) => db.get('ra26RI', i.id)?.realisasi != null).length;
  const twm = [0, 1, 2, 3].map((i) => metricsTw26([...G, ...T], i));
  const stat = (label, val, sub, cls = '') => `<div class="card span-4 stat26 ${cls}"><span class="muted">${label}</span><span class="big">${val}</span><span class="small muted">${sub}</span></div>`;
  const card = (title, sub, m) => `<section class="card span-6"><div class="stack" style="gap:2px"><h2>${title}</h2><span class="small muted">${sub}</span></div>
    <div class="kv"><div><span>Jumlah output</span><b>${m.n}</b></div><div><span>Kelengkapan pelaporan</span>${pbar(m.kelengkapan)}</div><div><span>Capaian output</span>${pbar(m.capaian)}</div>
    <div><span>Anggaran</span><b>${fmtRp(m.anggaran)}</b></div><div><span>Realisasi anggaran</span><b>${fmtRp(m.realisasi)}</b></div><div><span>Serapan</span><b>${pct(m.serapan)}</b></div></div></section>`;
  return `<div class="dash-grid">
    <div class="span-12 dash-title"><h2>Rencana Aksi RB 2026</h2><span class="small muted">Pemerintah Provinsi Kalimantan Selatan · data realisasi sampai Triwulan ${TW_LABEL[tw - 1]}</span></div>
    ${stat('Capaian output RB General', pct(mg.capaian), `${mg.n} output`)}
    ${stat('Capaian output RB Tematik', pct(mt.capaian), `${mt.n} output`)}
    ${stat('Capaian output rata-rata', pct(all.capaian), `${all.n} output General & Tematik`, 'hl')}
    ${stat('Serapan anggaran RB General', pct(mg.serapan), `${fmtRp(mg.realisasi)} dari ${fmtRp(mg.anggaran)}`, 'soft-green')}
    ${stat('Serapan anggaran RB Tematik', pct(mt.serapan), `${fmtRp(mt.realisasi)} dari ${fmtRp(mt.anggaran)}`, 'soft-green')}
    ${stat('Serapan anggaran rata-rata', pct(all.serapan), `gabungan: ${fmtRp(all.realisasi)} dari ${fmtRp(all.anggaran)}`, 'hl')}
    <section class="card span-7"><div class="inline between"><h2>Output yang sudah dilaporkan per triwulan</h2><span class="small muted">sel bertarget yang terisi realisasinya</span></div>
      <div class="twbars" role="img" aria-label="${twm.map((m, k) => `Triwulan ${TW_LABEL[k]} ${pct(m.kelengkapan)}`).join(', ')}">
        ${twm.map((m, k) => `<div><b class="num">${pct(m.kelengkapan)}</b><i style="height:${Math.max(4, (m.kelengkapan || 0) * 1.5)}px;background:${k < tw ? 'var(--primary)' : 'var(--primary-tint)'}"></i><span class="muted">TW ${TW_LABEL[k]}</span></div>`).join('')}</div></section>
    <section class="card span-5 soft-yellow"><h2>Realisasi indikator 2026</h2><span class="big" style="font-size:34px">${riIsi} / ${inds.length}</span>
      <span class="small muted">indikator RB General sudah ada nilai realisasinya. Nilai diisi setelah hasil resmi rilis.</span>
      <button type="button" class="btn secondary small no-print" data-goto="indikator" style="align-self:flex-start">Lihat per indikator</button></section>
    ${card('RB General', `${inds.length} indikator`, mg)}
    ${card('RB Tematik', `${namaTema.length} tema · ${temas.length} lembar rencana aksi`, mt)}
    <section class="card span-12"><div class="stack" style="gap:2px"><h2>Tren per triwulan</h2><span class="small muted">Setiap triwulan dihitung sendiri-sendiri.</span></div>
      <div class="table-wrap"><table class="grid" style="min-width:760px"><thead><tr><th style="text-align:left">Triwulan</th><th>Sel bertarget terlapor</th><th>Capaian output</th><th>Realisasi anggaran</th></tr></thead>
      <tbody>${twm.map((m, k) => `<tr><td>Triwulan ${TW_LABEL[k]}</td><td class="n">${m.rep} / ${m.exp} (${pct(m.kelengkapan, 0)})</td><td>${pbar(m.capaian)}</td><td class="n">${fmtRp(m.realisasi)}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="card span-12"><h2>Per sub komponen (RB General)</h2><div class="table-wrap"><table class="grid" style="min-width:900px"><thead>${HEAD.replace('%L%', 'Sub komponen')}</thead>
      <tbody>${[...new Set(inds.map((i) => i.subkomponen))].map((k) => mRow(esc(k), metrics26(G.filter((r) => inds.find((i) => i.id === r.indikatorId)?.subkomponen === k), tw))).join('')}</tbody></table></div></section>
    <section class="card span-12"><h2>Per tema (RB Tematik)</h2><div class="table-wrap"><table class="grid" style="min-width:900px"><thead>${HEAD.replace('%L%', 'Tema')}</thead>
      <tbody>${namaTema.map((n) => mRow(esc(n), metrics26(rowsTema(n), tw))).join('')}</tbody></table></div></section>
    <p class="xs muted span-12" style="margin:0">Capaian output = realisasi ÷ target per baris output (maks. 100%); target bersatuan persen dihitung kumulatif. Baris dengan target berupa teks tidak ikut dihitung.</p>
  </div>`;
}
