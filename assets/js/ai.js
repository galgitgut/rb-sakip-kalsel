// Analisis AI (OpenAI) untuk data capaian RB.
// PROTOTIPE: API key diketik admin dan hanya tersimpan di browser admin (localStorage).
// Versi final: panggilan OpenAI wajib lewat perantara di server, key tidak boleh ada di browser.
//
// Prinsip: angka dihitung aplikasi; AI hanya menafsirkan dan memberi rekomendasi.
import { esc } from './util.js';

const KEY_SET = 'rbsakip:ai';
const KEY_HASIL = 'rbsakip:ai-hasil';

export const DEFAULT = { key: '', model: 'gpt-5-mini', hargaIn: 0.25, hargaOut: 2, predikat: [] };

export function getSetting() {
  try { return { ...DEFAULT, ...(JSON.parse(localStorage.getItem(KEY_SET)) || {}) }; } catch { return { ...DEFAULT }; }
}
export function setSetting(s) { localStorage.setItem(KEY_SET, JSON.stringify(s)); }
export const siap = () => !!getSetting().key;

// ---------- hasil tersimpan (disiapkan untuk "slot laporan" bagi user nanti) ----------
function semuaHasil() { try { return JSON.parse(localStorage.getItem(KEY_HASIL)) || {}; } catch { return {}; } }
export const hasilKey = (jenis, pemda, tahun) => `${jenis}:${pemda}:${tahun}`;
export const getHasil = (k) => semuaHasil()[k] || null;
export function simpanHasil(k, h) { const a = semuaHasil(); a[k] = h; localStorage.setItem(KEY_HASIL, JSON.stringify(a)); }
export function hapusHasil(k) { const a = semuaHasil(); delete a[k]; localStorage.setItem(KEY_HASIL, JSON.stringify(a)); }

// ---------- panggilan OpenAI ----------
const SISTEM = `Anda analis Reformasi Birokrasi (RB) pemerintah daerah di Indonesia yang memahami Lembar Kerja Evaluasi (LKE) RB KemenPANRB.
Aturan:
- Gunakan HANYA angka dan teks dari data yang diberikan. Jangan menghitung ulang atau mengarang angka; kutip angka yang sudah tersedia.
- Bila data tidak cukup untuk menyimpulkan, katakan terus terang.
- Tulis dalam Bahasa Indonesia baku yang ringkas, untuk pimpinan dan tim RB.
- Format Markdown: judul ##, poin -, tabel Markdown bila diminta. Tanpa basa-basi pembuka/penutup.
- Rekomendasi harus konkret dan bisa ditindaklanjuti perangkat daerah.`;

export async function tanyaAI(instruksi, data) {
  const s = getSetting();
  if (!s.key) throw new Error('API key OpenAI belum diisi. Buka Admin → Pengaturan AI.');
  const body = {
    model: s.model || DEFAULT.model,
    messages: [{ role: 'system', content: SISTEM }, { role: 'user', content: `${instruksi}\n\nDATA (JSON):\n${JSON.stringify(data)}` }],
  };
  // model penalaran (gpt-5, o-series) diminta berpikir singkat agar hemat token; bila tidak didukung, ulangi tanpa
  const nalar = /^(gpt-5|o\d)/i.test(body.model);
  let res = await kirim(s.key, nalar ? { ...body, reasoning_effort: 'low' } : body);
  if (!res.ok && nalar) {
    const t = await res.clone().text();
    if (/reasoning_effort/i.test(t)) res = await kirim(s.key, body);
  }
  if (!res.ok) {
    let msg = `OpenAI menolak permintaan (HTTP ${res.status}).`;
    try { const j = await res.json(); if (j.error?.message) msg += ` ${j.error.message}`; } catch { /* abaikan */ }
    if (res.status === 401) msg = 'API key tidak valid atau sudah dicabut. Periksa di Admin → Pengaturan AI.';
    if (res.status === 429) msg += ' (kuota/saldo habis atau terlalu sering)';
    throw new Error(msg);
  }
  const j = await res.json();
  const text = j.choices?.[0]?.message?.content || '';
  if (!text.trim()) throw new Error('AI tidak mengembalikan jawaban. Coba lagi atau ganti model.');
  const usage = j.usage || {};
  const biaya = ((usage.prompt_tokens || 0) * s.hargaIn + (usage.completion_tokens || 0) * s.hargaOut) / 1e6;
  return { text, model: j.model || body.model, usage, biaya };
}
function kirim(key, body) {
  return fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body),
  });
}

// ---------- Markdown sederhana → HTML (judul, poin, tabel, tebal/miring) ----------
export function mdToHtml(md) {
  const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const lines = md.replace(/\r/g, '').split('\n');
  let out = ''; let list = null;
  const tutup = () => { if (list) { out += `</${list}>`; list = null; } };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) {
      tutup();
      const row = (x) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = row(l); i += 2; const body = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(row(lines[i++]));
      i--;
      out += `<div class="table-scroll" style="max-height:none"><table class="grid"><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      continue;
    }
    let m;
    if ((m = l.match(/^(#{1,4})\s+(.*)/))) { tutup(); const n = Math.min(4, m[1].length + 1); out += `<h${n}>${inline(m[2])}</h${n}>`; continue; }
    if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { tutup(); out += '<ul>'; list = 'ul'; } out += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { tutup(); out += '<ol>'; list = 'ol'; } out += `<li>${inline(m[1])}</li>`; continue; }
    tutup();
    if (l.trim()) out += `<p>${inline(l)}</p>`;
  }
  tutup();
  return out;
}

// Unduh hasil sebagai dokumen Word (.doc berbasis HTML; terbuka di Microsoft Word/LibreOffice)
export function unduhDoc(judul, html, meta) {
  const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(judul)}</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.4}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4pt;vertical-align:top}th{background:#E8F1EC}h2{font-size:14pt;color:#0E5C46}h3{font-size:12pt}</style></head>
<body><h1 style="font-size:16pt">${esc(judul)}</h1><p style="color:#555">${esc(meta)}</p>${html}
<p style="color:#777;font-size:9pt">Hasil analisis AI sebagai bahan diskusi, bukan penilaian resmi.</p></body></html>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', doc], { type: 'application/msword' }));
  a.download = `${judul.replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_')}.doc`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
