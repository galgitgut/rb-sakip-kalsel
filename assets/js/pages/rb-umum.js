// PETA Banua (Pemetaan Isu dan Tantangan Aktual Banua; sebelumnya "RB Umum"): isian manual per indikator RB General yang diampu.
// Alur: Indikator > Isu Strategis/Bottleneck > Rencana Aksi (tiap isu minimal satu rencana aksi)
//       > Indikator Output (satuan, target TW I–IV, jumlah anggaran).
// Koleksi: isu { id, indikatorId, pdId, teks, urut, dibuat }
//          rbUmum { id, isuId, indikatorId, pdId, urut, rencanaAksi, outputs:[{ indikator, satuan, target[4], anggaran }] }
import * as db from '../data/store.js';
import { esc, fmtNum, fmtRp, parseNum, openDialog, toast, today } from '../util.js';
import { pageHead } from './shared.js';
import { pdNama } from '../calc.js';

let filterPd = ''; // admin: saring per PD
const sum = (a) => a.reduce((x, y) => x + (Number(y) || 0), 0);

function indikatorSaya(user) {
  if (user.role === 'admin') return db.where('indikator', (i) => i.jenis === 'general');
  const ids = new Set(db.where('akses', (a) => a.pdId === user.pdId).map((a) => a.indikatorId));
  return db.where('indikator', (i) => i.jenis === 'general' && ids.has(i.id));
}
const isuOf = (indId, pdId) => db.where('isu', (x) => x.indikatorId === indId && (!pdId || x.pdId === pdId)).sort((a, b) => a.urut - b.urut);
const raOf = (isuId) => db.where('rbUmum', (r) => r.isuId === isuId).sort((a, b) => a.urut - b.urut);
const bolehIsiTarget = (user, indId) => user.role === 'admin' || db.where('akses', (a) => a.pdId === user.pdId && a.indikatorId === indId && a.isiTarget).length > 0;

// ---------- tampilan halaman ----------
export function render(el, ctx) {
  const { user } = ctx;
  const admin = user.role === 'admin';
  const pdId = admin ? filterPd : user.pdId;
  const inds = indikatorSaya(user);

  if (!inds.length) {
    el.innerHTML = `${pageHead('', 'PETA Banua', '<span class="peta-sub">Pemetaan Isu dan Tantangan Aktual Banua</span>')}<div class="note info">Akun ini belum mengampu indikator RB General. Hubungi admin.</div>`;
    return;
  }
  const semuaIsu = inds.flatMap((i) => isuOf(i.id, pdId));
  const tanpaRa = semuaIsu.filter((x) => !raOf(x.id).length).length;
  const pdList = [...new Set(db.all('isu').map((x) => x.pdId))];

  el.innerHTML = `
  ${pageHead('', 'PETA Banua', '<span class="peta-sub">Pemetaan Isu dan Tantangan Aktual Banua</span><br>' + (admin ? 'Isian manual PD pengampu: isu strategis/bottleneck per indikator dan rencana aksinya. Halaman ini hanya baca untuk admin.'
      : 'Isian manual untuk indikator yang Anda ampu. Tuliskan isu strategis/bottleneck, lalu susun rencana aksi untuk <b>setiap</b> isu.'),
    admin ? '' : '<button class="btn" id="btn-isu">+ Tambah Isu</button>')}
  <div class="inline" style="justify-content:space-between">
    <span class="small muted">${inds.length} indikator · ${semuaIsu.length} isu · ${semuaIsu.length - tanpaRa} isu sudah punya rencana aksi${tanpaRa ? ` · <b class="t-low">${tanpaRa} isu belum punya rencana aksi</b>` : ''}</span>
    ${admin ? `<label class="field" style="flex-direction:row;align-items:center;gap:8px">Perangkat daerah<select id="f-pd"><option value="">Semua PD</option>${db.all('pd').filter((p) => pdList.includes(p.id)).map((p) => `<option value="${p.id}" ${p.id === filterPd ? 'selected' : ''}>${esc(p.singkatan)}</option>`).join('')}</select></label>` : ''}
  </div>
  ${inds.map((i) => indikatorCard(i, pdId, admin)).join('')}`;

  el.querySelector('#f-pd')?.addEventListener('change', (e) => { filterPd = e.target.value; ctx.rerender(); });
  el.querySelector('#btn-isu')?.addEventListener('click', () => isuDialog(ctx, inds));
  el.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, id } = b.dataset;
    if (act === 'isu-baru') isuDialog(ctx, inds, id);
    if (act === 'isu-ubah') ubahIsuDialog(ctx, db.get('isu', id));
    if (act === 'isu-hapus') hapusIsu(ctx, db.get('isu', id));
    if (act === 'ra') raDialog(ctx, db.get('isu', id));
  };
}

function indikatorCard(i, pdId, admin) {
  const isu = isuOf(i.id, pdId);
  const th = db.meta().tahun;
  return `<section class="card ra-block" aria-labelledby="h-${i.id}">
    <div class="row-between"><div class="stack" style="gap:4px">
      <span class="xs muted">${esc(i.kelompok)}</span>
      <h3 id="h-${i.id}">${i.no}. ${esc(i.nama)}</h3>
      <div class="ra-meta small"><b>Target ${th}:</b> ${i.target === null ? '–' : fmtNum(i.target)}<span class="sep">|</span><b>Baseline (${th - 1}):</b> ${i.baseline === null ? '–' : fmtNum(i.baseline)}<span class="sep">|</span>Pengampu: ${i.pengampu.map(pdNama).join(', ') || '–'}</div></div>
      ${admin ? '' : `<button class="btn small outline" data-act="isu-baru" data-id="${i.id}">+ Tambah Isu</button>`}</div>
    ${isu.length ? isu.map((x, n) => isuBlock(x, n + 1, admin)).join('') : '<p class="small muted" style="margin:0">Belum ada isu strategis/bottleneck.</p>'}
  </section>`;
}

function isuBlock(x, n, admin) {
  const ras = raOf(x.id);
  const total = sum(ras.flatMap((r) => r.outputs.map((o) => o.anggaran)));
  return `<div class="isu">
    <div class="isu-head"><span class="isu-n">Isu ${n}</span><p>${esc(x.teks)}</p>
      ${admin ? `<span class="xs muted">${esc(pdNama(x.pdId))}</span>` : `<span class="inline" style="gap:4px;flex-wrap:nowrap"><button class="btn small secondary" data-act="isu-ubah" data-id="${x.id}">Ubah</button><button class="btn small secondary" data-act="isu-hapus" data-id="${x.id}">Hapus</button></span>`}</div>
    ${ras.length ? `<div class="table-scroll" style="max-height:none"><table class="grid ra" style="min-width:980px">
      <thead><tr><th rowspan="2" style="min-width:260px">Rencana Aksi</th><th colspan="2">Output</th><th colspan="5">Target</th><th rowspan="2">Jumlah Anggaran</th></tr>
      <tr><th style="min-width:200px">Indikator</th><th>Sat.</th><th>TW I</th><th>TW II</th><th>TW III</th><th>TW IV</th><th>Total</th></tr></thead>
      <tbody>${ras.map((r, k) => r.outputs.map((o, j) => `<tr>
        ${j === 0 ? `<td class="ra-txt" rowspan="${r.outputs.length}"><span class="xs muted">Rencana Aksi ${n}.${k + 1}</span><br>${esc(r.rencanaAksi)}</td>` : ''}
        <td>${esc(o.indikator)}</td><td>${esc(o.satuan)}</td>${o.target.map((v) => `<td class="n">${fmtNum(v)}</td>`).join('')}<td class="n"><b>${fmtNum(sum(o.target))}</b></td><td class="n">${fmtRp(o.anggaran)}</td></tr>`).join('')).join('')}
        <tr class="sum"><td colspan="7"></td><td class="n">Total</td><td class="n">${fmtRp(total)}</td></tr></tbody></table></div>`
      : '<p class="note warn small" style="margin:0">Isu ini belum punya rencana aksi.</p>'}
    ${admin ? '' : `<div><button class="btn small" data-act="ra" data-id="${x.id}">${ras.length ? 'Ubah Rencana Aksi' : 'Input Rencana Aksi'}</button></div>`}
  </div>`;
}

// ---------- popup: tambah isu ----------
const isuRow = (n, v = '') => `<div class="isu-row"><label class="field">Isu ${n}<textarea name="isu" rows="3" placeholder="Tuliskan isu strategis atau bottleneck…">${esc(v)}</textarea></label>
  <button type="button" class="btn small secondary" data-x="hapus" aria-label="Hapus isian ${n}">Hapus</button></div>`;

function isuDialog(ctx, inds, indId) {
  const dlg = openDialog(`<form method="dialog" class="dlg">
    <div class="dlg-head"><span class="eyebrow">PETA Banua</span><h2>Isu Strategis/Bottleneck pada indikator</h2></div>
    <div class="dlg-body stack" style="gap:14px">
      <label class="field">Indikator<select name="indikator" required>${inds.map((i) => `<option value="${i.id}" ${i.id === indId ? 'selected' : ''}>${i.no}. ${esc(i.nama)}</option>`).join('')}</select></label>
      <div id="isu-list" class="stack" style="gap:12px">${isuRow(1)}</div>
      <div><button type="button" class="btn small outline" data-x="tambah">+ Tambah isian</button></div>
    </div>
    <div class="dlg-foot"><button class="btn" value="simpan">Simpan</button><button class="btn secondary" value="batal" formnovalidate>Tutup</button></div>
  </form>`, async (fd) => {
    const teks = fd.getAll('isu').map((t) => t.trim()).filter(Boolean);
    if (!teks.length) throw new Error('Tuliskan minimal satu isu.');
    const ind = fd.get('indikator');
    let urut = Math.max(0, ...isuOf(ind, ctx.user.pdId).map((x) => x.urut));
    await db.saveMany('isu', teks.map((t) => ({ id: db.newId('isu'), indikatorId: ind, pdId: ctx.user.pdId, teks: t, urut: ++urut, dibuat: today() })));
    toast(`${teks.length} isu disimpan`);
    ctx.rerender();
  });
  dlg.classList.add('wide');
  const list = dlg.querySelector('#isu-list');
  const renumber = () => list.querySelectorAll('.isu-row').forEach((r, i) => {
    r.querySelector('label').firstChild.textContent = `Isu ${i + 1}`;
    r.querySelector('[data-x="hapus"]').hidden = list.children.length === 1;
  });
  renumber();
  dlg.addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'tambah') { list.insertAdjacentHTML('beforeend', isuRow(list.children.length + 1)); renumber(); list.lastElementChild.querySelector('textarea').focus(); }
    if (x === 'hapus') { e.target.closest('.isu-row').remove(); renumber(); }
  });
}

function ubahIsuDialog(ctx, isu) {
  openDialog(`<form method="dialog" class="dlg">
    <h2>Ubah isu</h2>
    <label class="field">Isu strategis/bottleneck<textarea name="teks" rows="4" required>${esc(isu.teks)}</textarea></label>
    <div class="inline" style="justify-content:flex-end"><button class="btn secondary" value="batal" formnovalidate>Batal</button><button class="btn" value="simpan">Simpan</button></div>
  </form>`, async (fd) => {
    await db.save('isu', { ...isu, teks: fd.get('teks').trim() });
    toast('Isu diperbarui'); ctx.rerender();
  });
}

async function hapusIsu(ctx, isu) {
  const n = raOf(isu.id).length;
  if (!confirm(`Hapus isu ini${n ? ` beserta ${n} rencana aksinya` : ''}?`)) return;
  for (const r of raOf(isu.id)) await db.remove('rbUmum', r.id);
  await db.remove('isu', isu.id);
  toast('Isu dihapus'); ctx.rerender();
}

// ---------- popup: input rencana aksi untuk satu isu ----------
const outBlock = (o = {}) => `<div class="out-block">
  <div class="row-between"><b class="out-title">Indikator Output</b><button type="button" class="link-danger" data-x="hapus-out">Hapus output</button></div>
  <div class="out-grid1">
    <label class="field">Indikator Output<input name="o-ind" value="${esc(o.indikator || '')}"></label>
    <label class="field">Satuan<input name="o-sat" value="${esc(o.satuan || '')}"></label></div>
  <div class="out-grid2">
    ${[0, 1, 2, 3].map((k) => `<label class="field">TW ${['I', 'II', 'III', 'IV'][k]}<input name="o-tw" inputmode="decimal" value="${o.target ? esc(fmtNum(o.target[k], 4)) : ''}"></label>`).join('')}
    <label class="field">Total<input name="o-tot" readonly tabindex="-1" value="${o.target ? esc(fmtNum(sum(o.target), 4)) : '0'}"></label></div>
  <label class="field"><span>Jumlah Anggaran <span class="req">*</span></span><input name="o-ang" inputmode="numeric" placeholder="Contoh: Rp 25.000.000" value="${o.anggaran ? `Rp ${Math.round(o.anggaran).toLocaleString('id-ID')}` : ''}"></label>
</div>`;

const raBlock = (r = {}) => `<div class="ra-form">
  <div class="row-between"><b class="ra-title">Rencana Aksi</b><button type="button" class="link-danger" data-x="hapus-ra">Hapus Rencana Aksi</button></div>
  <label class="field">Rencana Aksi<textarea name="ra" rows="3">${esc(r.rencanaAksi || '')}</textarea></label>
  <div class="outs stack" style="gap:12px">${(r.outputs?.length ? r.outputs : [{}]).map(outBlock).join('')}</div>
  <div><button type="button" class="btn small outline" data-x="tambah-out">+ Tambah Indikator Output</button></div>
</div>`;

async function raDialog(ctx, isu) {
  const ind = db.get('indikator', isu.indikatorId);
  const th = db.meta().tahun;
  let ping = null;
  try { ping = (await db.pengingatLhe()) || null; } catch { /* file pengingat tidak wajib */ }
  const p = ping?.items?.[ind.id];
  const nIsu = isuOf(ind.id, isu.pdId).findIndex((x) => x.id === isu.id) + 1;
  const ras = raOf(isu.id);
  const bolehTarget = bolehIsiTarget(ctx.user, ind.id);

  const dlg = openDialog(`<form method="dialog" class="dlg" novalidate>
    <div class="dlg-head"><span class="eyebrow">PETA Banua · RB General</span><h2>Input Rencana Aksi</h2></div>
    <div class="dlg-body stack" style="gap:16px">
      <div class="ra-info"><b>No:</b> ${ind.no}<br><b>Komponen:</b> RB General<br><b>Sub Komponen:</b> ${esc(ind.kelompok)}<br><b>Indikator:</b> ${esc(ind.nama)}<br><b>Isu ${nIsu}:</b> ${esc(isu.teks)}</div>
      ${p ? `<div class="ra-ping"><b class="ping-title">📌 Pengingat dari hasil evaluasi (LHE ${ping.tahun})</b>
        <div class="ping-grid"><div><b class="small">Catatan (LHE ${ping.tahun})</b><div class="ping-box">${esc(p.catatan || '–')}</div></div>
        <div><b class="small">Rekomendasi (LHE ${ping.tahun})</b><div class="ping-box">${esc(p.rekomendasi || '–')}</div></div></div></div>` : ''}
      <div class="out-grid1 half">
        <label class="field">Target ${th}<input name="target" inputmode="decimal" value="${esc(fmtNum(ind.target, 4))}" ${bolehTarget ? '' : 'readonly'}></label>
        <label class="field">Baseline (${th - 1})<input name="baseline" inputmode="decimal" value="${esc(fmtNum(ind.baseline, 4))}" ${bolehTarget ? '' : 'readonly'}></label>
      </div>
      ${bolehTarget ? '' : '<p class="xs muted" style="margin:-8px 0 0">Target dan baseline diatur admin untuk indikator ini.</p>'}
      <div id="ra-list" class="stack" style="gap:16px">${(ras.length ? ras : [{}]).map(raBlock).join('')}</div>
      <div><button type="button" class="btn small outline" data-x="tambah-ra">+ Tambah Rencana Aksi</button></div>
    </div>
    <div class="dlg-foot"><button class="btn" value="simpan">Simpan</button><button class="btn secondary" value="batal" formnovalidate>Tutup</button></div>
  </form>`, async (fd, form) => {
    const blocks = [...form.querySelectorAll('.ra-form')];
    const data = blocks.map((b, i) => ({
      rencanaAksi: b.querySelector('[name=ra]').value.trim(),
      outputs: [...b.querySelectorAll('.out-block')].map((o) => ({
        indikator: o.querySelector('[name=o-ind]').value.trim(),
        satuan: o.querySelector('[name=o-sat]').value.trim(),
        target: [...o.querySelectorAll('[name=o-tw]')].map((x) => parseNum(x.value) ?? 0),
        anggaran: parseNum(o.querySelector('[name=o-ang]').value.replace(/[^\d,.]/g, '')),
      })),
      urut: i + 1,
    }));
    if (!data.length) throw new Error('Setiap isu minimal punya satu rencana aksi.');
    data.forEach((r, i) => {
      if (!r.rencanaAksi) throw new Error(`Rencana Aksi ${i + 1} belum diisi.`);
      r.outputs.forEach((o, j) => {
        if (!o.indikator) throw new Error(`Indikator Output ${i + 1}.${j + 1} belum diisi.`);
        if (o.anggaran === null) throw new Error(`Jumlah anggaran Indikator Output ${i + 1}.${j + 1} wajib diisi.`);
      });
    });
    if (bolehTarget) await db.save('indikator', { ...ind, target: parseNum(fd.get('target')), baseline: parseNum(fd.get('baseline')) });
    for (const r of ras) await db.remove('rbUmum', r.id);
    await db.saveMany('rbUmum', data.map((r) => ({ id: db.newId('rbUmum'), isuId: isu.id, indikatorId: ind.id, pdId: isu.pdId, ...r })));
    toast('Rencana aksi disimpan');
    ctx.rerender();
  });
  dlg.classList.add('wide');
  const list = dlg.querySelector('#ra-list');
  const renumber = () => {
    const rs = [...list.querySelectorAll('.ra-form')];
    rs.forEach((r, i) => {
      r.querySelector('.ra-title').textContent = `Rencana Aksi ${nIsu}.${i + 1}`;
      r.querySelector('[data-x="hapus-ra"]').hidden = rs.length === 1;
      const os = [...r.querySelectorAll('.out-block')];
      os.forEach((o, j) => {
        o.querySelector('.out-title').textContent = `Indikator Output ${i + 1}.${j + 1}`;
        o.querySelector('[data-x="hapus-out"]').hidden = os.length === 1;
      });
    });
  };
  renumber();
  dlg.addEventListener('input', (e) => {
    if (e.target.name !== 'o-tw') return;
    const o = e.target.closest('.out-block');
    o.querySelector('[name=o-tot]').value = fmtNum(sum([...o.querySelectorAll('[name=o-tw]')].map((x) => parseNum(x.value) ?? 0)), 4);
  });
  dlg.addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (!x) return;
    if (x === 'tambah-ra') { list.insertAdjacentHTML('beforeend', raBlock()); list.lastElementChild.querySelector('textarea').focus(); }
    if (x === 'hapus-ra' && confirm('Hapus rencana aksi ini?')) e.target.closest('.ra-form').remove();
    if (x === 'tambah-out') { const outs = e.target.closest('.ra-form').querySelector('.outs'); outs.insertAdjacentHTML('beforeend', outBlock()); outs.lastElementChild.querySelector('input').focus(); }
    if (x === 'hapus-out') e.target.closest('.out-block').remove();
    renumber();
  });
}
