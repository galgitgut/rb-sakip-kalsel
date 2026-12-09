// Pembaca teks PDF ringan (tanpa pustaka luar) untuk mengambil jabatan penandatangan Perjanjian Kinerja.
// Bekerja untuk PDF berbasis teks (hasil "Save as PDF" dari Word/Excel). PDF hasil scan tidak bisa dibaca:
// jabatan lalu diketik manual oleh admin.

const latin1 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return s; };

// Inflate yang tahan sampah di akhir stream: kumpulkan potongan yang sudah keluar walau akhirnya galat.
async function inflate(u8) {
  const ds = new DecompressionStream('deflate');
  const w = ds.writable.getWriter();
  w.write(u8).catch(() => {}); w.close().catch(() => {});
  const r = ds.readable.getReader();
  const parts = [];
  try { for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); } } catch { /* sampah di akhir stream */ }
  const n = parts.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// Ambil string dari operator Tj / TJ / ' / ". Setiap operator posisi (Td, TD, Tm, T*, ET) menjadi pemisah baris.
function textOps(content) {
  const out = [];
  let line = '';
  const re = /\((?:\\.|[^\\)])*\)|\[[^\]]*\]|<[0-9A-Fa-f\s]*>|\b(Tj|TJ|Td|TD|Tm|T\*|ET|')\b/g;
  let buf = [];
  let m;
  const unesc = (s) => s.slice(1, -1).replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c) => ({ n: '\n', r: '', t: ' ', b: '', f: '', '(': '(', ')': ')', '\\': '\\' }[c] ?? String.fromCharCode(parseInt(c, 8))));
  while ((m = re.exec(content))) {
    const t = m[0];
    if (t[0] === '(') buf.push(unesc(t));
    else if (t[0] === '[') buf.push((t.match(/\((?:\\.|[^\\)])*\)/g) || []).map(unesc).join(''));
    else if (t === 'Tj' || t === 'TJ' || t === "'") { line += buf.join(''); buf = []; }
    else if (t === 'Td' || t === 'TD' || t === 'Tm' || t === 'T*' || t === 'ET') { if (line.trim()) out.push(line.trim()); line = ''; buf = []; }
  }
  if (line.trim()) out.push(line.trim());
  return out;
}

export async function pdfLines(file) {
  const raw = new Uint8Array(await file.arrayBuffer());
  const s = latin1(raw);
  const lines = [];
  const re = /<<([\s\S]*?)>>\s*stream\r?\n/g;
  let m;
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length;
    const end = s.indexOf('endstream', start);
    if (end < 0) break;
    let data = raw.subarray(start, end);
    try {
      if (/\/FlateDecode/.test(m[1])) data = await inflate(data);
      else if (/\/Filter/.test(m[1])) continue;
      const txt = latin1(data);
      if (/\b(Tj|TJ)\b/.test(txt)) lines.push(...textOps(txt));
    } catch { /* stream lain (gambar/font) dilewati */ }
    re.lastIndex = end;
  }
  return lines;
}

// Jabatan PIHAK PERTAMA: baris pertama setelah "Jabatan" (dengan atau tanpa ":" di baris yang sama).
export async function jabatanPihakPertama(file) {
  try {
    const lines = await pdfLines(file);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].replace(/\s+/g, ' ');
      const mm = l.match(/^Jabatan\s*:?\s*(.*)$/i);
      if (!mm) continue;
      let v = mm[1].replace(/^:\s*/, '').trim();
      let j = i + 1;
      while (!v && j < lines.length && j < i + 4) { v = lines[j].replace(/^:\s*/, '').trim(); j++; }
      if (v && !/^(nama|selanjutnya)/i.test(v)) return v.replace(/\s+/g, ' ');
    }
  } catch { /* tidak terbaca */ }
  return '';
}
