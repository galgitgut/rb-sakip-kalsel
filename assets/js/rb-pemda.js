// Halaman publik "RB Pemda Kalsel": LHE, LKE, dan perbandingan skor RB per pemerintah daerah se-Kalimantan Selatan.
import * as db from './data/store.js';
import { APP } from './config.js';
import { esc, fmtNum, fmtDate, toast } from './util.js';
import { currentUser } from './auth.js';
import { topbarHtml, publicHeaderHtml, bindTopbar } from './nav.js';
import { writeXlsx, downloadBlob } from './xlsx-lite.js';

const hdr = document.getElementById('hdr');
const root = document.getElementById('rbp');
const TAHUN_LHE_AWAL = 2017;

const JENIS = [['lhe', 'LHE RB (file laporan)'], ['lke', 'Data LKE'], ['banding', 'Perbandingan data']];
const KOLOM = { bobot: 'Bobot', target: 'Target Baik', skor: 'Skor', skorIndex: 'Skor Index', capaian: 'Capaian Index' };
const NILAI = [['skor', 'Skor'], ['skorIndex', 'Skor Index'], ['capaian', 'Capaian Index']];

let D = null; // isi rb-pemda.json
const st = { pemda: '', data: '', tahun: '', nilai: 'skor' };

function renderHeader() {
  const user = currentUser();
  hdr.innerHTML = user ? topbarHtml(user, 'rb-pemda') : publicHeaderHtml('rb-pemda');
  if (user) bindTopbar(hdr, { onLogout: renderHeader });
}

// ---------- status di alamat (bisa dibagikan) ----------
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  for (const k of Object.keys(st)) if (p.get(k)) st[k] = p.get(k);
}
function writeHash() {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(st)) if (v && !(k === 'nilai' && v === 'skor')) p.set(k, v);
  history.replaceState(null, '', `#${p}`);
}

// ---------- bantu ----------
const nm = (id) => D.pemda.find((p) => p.id === id)?.nama || id;
const lkeOf = (pemda) => D.lke.filter((l) => l.pemda === pemda).sort((a, b) => a.tahun - b.tahun);
const lheOf = (pemda) => D.lhe.filter((l) => l.pemda === pemda);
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
        <span class="grow"><b>LHE Reformasi Birokrasi Tahun ${t}</b><span class="xs muted">${[f.nomor && `Nomor ${esc(f.nomor)}`, f.tanggal && fmtDate(f.tanggal)].filter(Boolean).join(' · ')}</span></span>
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
      <button type="button" class="btn small outline" id="btn-xlsx">Unduh tabel (.xlsx)</button></div>
    <div class="lke-tiles">${tiles}${ix ? `<div class="lke-tile hl"><span class="xs">Indeks RB resmi (${esc(ix.sumber)})</span><b>${fmtNum(ix.indeks)}</b><span class="xs">Predikat ${esc(ix.predikat)} · General ${fmtNum(ix.general)} · Tematik ${fmtNum(ix.tematik)}</span></div>` : ''}</div>
    ${ix ? '<p class="xs muted" style="margin:0">Jumlah dari tabel LKE bisa berbeda dengan Indeks RB resmi karena penyesuaian bobot oleh KemenPANRB.</p>' : ''}
    <div class="table-scroll"><table class="grid lke" style="min-width:${640 + cols.length * 90}px">
      <thead><tr><th>No.</th><th>Komponen</th><th>Sub Komponen</th><th style="min-width:280px">Indikator Penilaian</th>${cols.map((c) => `<th>${KOLOM[c]}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td class="c">${r.no}</td>${spanCell(sk[i], r.komponen, 'grp')}${spanCell(ss[i], r.subkomponen, 'grp')}<td>${esc(r.indikator)}</td>
        ${cols.map((c) => `<td class="n">${fmtV(c, r[c])}</td>`).join('')}</tr>`).join('')}
        <tr class="indeks"><td colspan="${4 + cols.indexOf('skorIndex')}">Indeks RB ${l.tahun} (jumlah Skor Index)</td><td class="n">${fmtNum(sum(rows.map((r) => r.skorIndex)))}</td>${cols.slice(cols.indexOf('skorIndex') + 1).map(() => '<td></td>').join('')}</tr></tbody>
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
  const indeks = Object.fromEntries(years.map((y) => [y, sum(rows.map((e) => e.v[y]?.skorIndex))]));
  return { years, rows, indeks };
}

function viewBanding() {
  const { years, rows, indeks } = bandingData();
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
        <tr class="indeks"><td colspan="5">Indeks RB (jumlah Skor Index)</td>${years.map((y) => `<td class="n">${fmtNum(indeks[y])}</td>`).join('')}</tr></tbody>
    </table></div>
  </section>`;
}

// ---------- unduh ----------
async function unduh() {
  const nama = nm(st.pemda);
  if (st.data === 'lke') {
    const l = lkeOf(st.pemda).find((x) => String(x.tahun) === String(st.tahun));
    const head = ['No', 'Komponen', 'Sub Komponen', 'Indikator Penilaian', ...l.kolom.map((c) => KOLOM[c])];
    const rows = [head, ...l.baris.map((r) => [r.no, r.komponen, r.subkomponen, r.indikator, ...l.kolom.map((c) => r[c])])];
    rows.push([null, null, null, `Indeks RB ${l.tahun} (jumlah Skor Index)`, ...l.kolom.map((c) => (c === 'skorIndex' ? Math.round(sum(l.baris.map((r) => r.skorIndex)) * 100) / 100 : null))]);
    downloadBlob(await writeXlsx([{ name: `LKE ${l.tahun}`, rows, boldRows: 1, cols: [5, 12, 34, 55, ...l.kolom.map(() => 12)] }]), `LKE_RB_${l.tahun}_${nama.replace(/\s+/g, '_')}.xlsx`);
  } else {
    const { years, rows: rs, indeks } = bandingData();
    const lbl = NILAI.find((n) => n[0] === st.nilai)[1];
    const head = ['No', 'Komponen', 'Sub Komponen', 'Indikator Penilaian', ...years.map((y) => `Bobot ${y}`), ...years.map((y) => `${lbl} ${y}`)];
    const rows = [head, ...rs.map((e, i) => [i + 1, e.komponen, e.subkomponen, e.indikator, ...years.map((y) => e.bobot[y] ?? null), ...years.map((y) => e.v[y]?.[st.nilai] ?? null)]),
      [null, null, null, 'Indeks RB (jumlah Skor Index)', ...years.map(() => null), ...years.map((y) => Math.round(indeks[y] * 100) / 100)]];
    downloadBlob(await writeXlsx([{ name: 'Perbandingan', rows, boldRows: 1, cols: [5, 12, 34, 55, ...years.map(() => 10), ...years.map(() => 12)] }]), `Perbandingan_LKE_RB_${nama.replace(/\s+/g, '_')}.xlsx`);
  }
}

// ---------- halaman ----------
function render() {
  const lke = st.pemda ? lkeOf(st.pemda) : [];
  if (st.data === 'lke' && lke.length && !lke.some((l) => String(l.tahun) === String(st.tahun))) st.tahun = String(lke[lke.length - 1].tahun);
  writeHash();
  const punya = (id) => lkeOf(id).length || lheOf(id).length;
  const grp = (j) => D.pemda.filter((p) => p.jenis === j);
  const opt = (p) => `<option value="${p.id}" ${p.id === st.pemda ? 'selected' : ''}>${esc(p.nama)}${punya(p.id) ? '' : ' (belum ada data)'}</option>`;

  let body = '';
  if (!st.pemda) body = '<p class="empty">Pilih pemerintah daerah untuk melihat datanya.</p>';
  else if (!st.data) body = '<p class="empty">Pilih jenis data yang ingin ditampilkan.</p>';
  else if (st.data === 'lhe') body = viewLhe();
  else if (!lke.length) body = `<p class="empty">Data LKE ${esc(nm(st.pemda))} belum diunggah.</p>`;
  else body = st.data === 'lke' ? viewLke() : viewBanding();

  root.innerHTML = `
  <main class="wrap pub-main" style="padding-top:28px;gap:24px">
    <section class="card" style="gap:4px"><h1 style="font-size:28px">RB Pemda Kalsel</h1>
      <p class="muted" style="margin:0">Kumpulan Laporan Hasil Evaluasi (LHE) dan Lembar Kerja Evaluasi (LKE) Reformasi Birokrasi dari Kementerian PANRB untuk Pemerintah Provinsi dan Kabupaten/Kota se-Kalimantan Selatan.</p></section>
    <section class="card pad-s" aria-label="Pilihan data"><div class="filters">
      <label class="field wide">Pemerintah daerah<select id="sel-pemda"><option value="">Pilih provinsi / kabupaten / kota…</option>
        <optgroup label="Provinsi">${grp('provinsi').map(opt).join('')}</optgroup>
        <optgroup label="Kota">${grp('kota').map(opt).join('')}</optgroup>
        <optgroup label="Kabupaten">${grp('kabupaten').map(opt).join('')}</optgroup></select></label>
      ${st.pemda ? `<label class="field">Jenis data<select id="sel-data"><option value="">Pilih…</option>${JENIS.map(([k, l]) => `<option value="${k}" ${k === st.data ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${st.pemda && st.data === 'lke' && lke.length ? `<label class="field">Tahun LKE<select id="sel-tahun">${[...lke].reverse().map((l) => `<option ${String(l.tahun) === String(st.tahun) ? 'selected' : ''}>${l.tahun}</option>`).join('')}</select></label>` : ''}
      ${st.pemda && st.data === 'banding' && lke.length ? `<label class="field">Nilai yang dibandingkan<select id="sel-nilai">${NILAI.map(([k, l]) => `<option value="${k}" ${k === st.nilai ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    </div></section>
    <div id="body">${body}</div>
  </main>
  <footer class="pub-foot"><div class="wrap">
    <span><b style="color:#fff">${esc(APP.pengelola)}</b><br>Sumber: Laporan Hasil Evaluasi dan LKE Reformasi Birokrasi, Portal RB Kementerian PANRB.</span>
    <span>Catatan, rekomendasi, dan sanggah evaluator tidak ditampilkan.<br>Untuk dokumen lengkap, lihat file LHE.</span>
  </div></footer>`;

  root.querySelector('#sel-pemda').addEventListener('change', (e) => { st.pemda = e.target.value; render(); });
  root.querySelector('#sel-data')?.addEventListener('change', (e) => { st.data = e.target.value; render(); });
  root.querySelector('#sel-tahun')?.addEventListener('change', (e) => { st.tahun = e.target.value; render(); });
  root.querySelector('#sel-nilai')?.addEventListener('change', (e) => { st.nilai = e.target.value; render(); });
  root.querySelector('#btn-xlsx')?.addEventListener('click', async () => { try { await unduh(); } catch (e) { toast(e.message); } });
}

readHash();
Promise.all([db.init(), db.rbPemda()]).then(([, d]) => {
  D = d;
  renderHeader();
  render();
  // tautan dengan #pemda=… yang dibuka saat halaman sudah terbuka
  window.addEventListener('hashchange', () => { Object.assign(st, { pemda: '', data: '', tahun: '', nilai: 'skor' }); readHash(); render(); });
}).catch((e) => { root.innerHTML = `<p class="empty">${esc(e.message)}</p>`; });
