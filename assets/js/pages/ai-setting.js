// Admin → Pengaturan AI: API key OpenAI (disimpan di browser ini saja), model, harga per 1 juta token, batas predikat.
import { esc, toast, fmtNum } from '../util.js';
import { pageHead } from './shared.js';
import { getSetting, setSetting, tanyaAI, DEFAULT } from '../ai.js';

const predRow = (p = {}) => `<div class="pred-row"><input name="pp" placeholder="Predikat, mis. A" value="${esc(p.p || '')}" aria-label="Predikat"><input name="pmin" inputmode="decimal" placeholder="Nilai minimal" value="${p.min ?? ''}" aria-label="Nilai minimal"><button type="button" class="btn small secondary" data-x="hapus">Hapus</button></div>`;

export function render(el, ctx) {
  const s = getSetting();
  el.innerHTML = `
  ${pageHead('Admin', 'Pengaturan AI', 'Analisis AI di RB Pemda Kalsel (sub menu LKE dan Perbandingan LKE) memakai API OpenAI milik Anda.')}
  <div class="note warn small" style="margin:0"><b>Prototipe:</b> API key hanya tersimpan di browser ini dan tidak dikirim ke GitHub. Jangan simpan key di komputer bersama. Versi final wajib memakai perantara di server.</div>
  <form id="f-ai" class="stack" style="gap:20px" novalidate>
    <section class="card"><h2>Koneksi OpenAI</h2>
      <label class="field">API key<span class="inline" style="gap:8px;flex-wrap:nowrap"><input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="sk-…" value="${esc(s.key)}" style="flex:1 1 auto">
        <button type="button" class="btn small secondary" id="btn-lihat">Lihat</button></span></label>
      <label class="field">Model<input name="model" value="${esc(s.model)}" placeholder="${DEFAULT.model}"></label>
      <p class="xs muted" style="margin:-8px 0 0">Isi dengan nama model yang tersedia di akun OpenAI Anda. Model "mini" paling hemat untuk analisis seperti ini.</p>
      <div class="out-grid1 half">
        <label class="field">Harga input (USD per 1 juta token)<input name="hargaIn" inputmode="decimal" value="${s.hargaIn}"></label>
        <label class="field">Harga output (USD per 1 juta token)<input name="hargaOut" inputmode="decimal" value="${s.hargaOut}"></label></div>
      <p class="xs muted" style="margin:-8px 0 0">Dipakai untuk memperkirakan biaya tiap analisis. Samakan dengan harga model di halaman harga OpenAI.</p>
      <div class="inline" style="gap:8px"><button type="button" class="btn secondary" id="btn-uji">Uji koneksi</button><span class="small" id="uji-msg"></span></div>
    </section>
    <section class="card"><h2>Batas predikat Indeks RB</h2>
      <p class="small muted" style="margin:0">Untuk analisis "jarak ke predikat berikutnya". Isi sesuai ketentuan KemenPANRB yang berlaku; bila kosong, bagian itu dilewati AI.</p>
      <div id="pred-list" class="stack" style="gap:8px">${(s.predikat.length ? s.predikat : [{}]).map(predRow).join('')}</div>
      <div><button type="button" class="btn small outline" id="btn-pred">+ Tambah predikat</button></div>
    </section>
    <div class="inline" style="gap:8px"><button class="btn">Simpan pengaturan</button><button type="button" class="btn secondary" id="btn-hapus-key">Hapus API key dari browser ini</button></div>
  </form>`;

  const f = el.querySelector('#f-ai');
  const baca = () => {
    const fd = new FormData(f);
    const pp = fd.getAll('pp'); const pm = fd.getAll('pmin');
    const num = (v, d) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) && String(v).trim() !== '' ? n : d; };
    return { key: String(fd.get('key') || '').trim(), model: String(fd.get('model') || '').trim() || DEFAULT.model,
      hargaIn: num(fd.get('hargaIn'), DEFAULT.hargaIn), hargaOut: num(fd.get('hargaOut'), DEFAULT.hargaOut),
      predikat: pp.map((p, i) => ({ p: p.trim(), min: num(pm[i], null) })).filter((x) => x.p && x.min !== null).sort((a, b) => b.min - a.min) };
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); setSetting(baca()); toast('Pengaturan AI disimpan di browser ini'); ctx.rerender(); });
  el.querySelector('#btn-lihat').addEventListener('click', (e) => { const i = f.key; i.type = i.type === 'password' ? 'text' : 'password'; e.target.textContent = i.type === 'password' ? 'Lihat' : 'Sembunyikan'; });
  el.querySelector('#btn-pred').addEventListener('click', () => el.querySelector('#pred-list').insertAdjacentHTML('beforeend', predRow()));
  el.querySelector('#pred-list').addEventListener('click', (e) => { if (e.target.dataset.x === 'hapus') e.target.closest('.pred-row').remove(); });
  el.querySelector('#btn-hapus-key').addEventListener('click', () => {
    if (!confirm('Hapus API key dari browser ini?')) return;
    setSetting({ ...getSetting(), key: '' }); toast('API key dihapus'); ctx.rerender();
  });
  el.querySelector('#btn-uji').addEventListener('click', async (e) => {
    const msg = el.querySelector('#uji-msg');
    setSetting(baca());
    e.target.disabled = true; msg.textContent = 'Menghubungi OpenAI…'; msg.className = 'small muted';
    try {
      const r = await tanyaAI('Balas persis dengan satu kalimat: "Koneksi berhasil."', {});
      msg.textContent = `✓ ${r.text.trim().slice(0, 80)} · model ${r.model} · ${r.usage.total_tokens || 0} token (± $${fmtNum(r.biaya, 5)})`;
      msg.className = 'small t-good';
    } catch (err) { msg.textContent = err.message; msg.className = 'small t-low'; }
    e.target.disabled = false;
  });
}
