"""Ubah PDF 'Hasil Evaluasi ... - LKE KEMENPANRB' (unduhan Portal RB) menjadi JSON.
Hanya kolom No s.d. Capaian Index (Catatan, Rekomendasi, Sanggah/Tim Penilai diabaikan).

Pakai: python3 tools/parse_lke.py <file.pdf>  -> JSON ke stdout

Cara kerja: tabel di PDF Portal RB memakai latar belang (baris ganjil abu-abu).
Batas kolom diambil dari kotak judul tabel, batas baris dari kotak abu-abu
dan celah di antaranya. Baris yang terpotong ke halaman berikutnya digabung.
"""
import sys, json, re
import pdfplumber

LABEL = {
    'No.': 'no', 'Komponen': 'komponen', 'Sub Komponen': 'subkomponen',
    'Indikator Penilaian': 'indikator', 'Bobot': 'bobot', 'Target Baik': 'target',
    'Skor': 'skor', 'Skor Index': 'skorIndex', 'Capaian Index': 'capaian',
    'Catatan': 'catatan', 'Rekomendasi': 'rekomendasi',
}
NUM = ('bobot', 'target', 'skor', 'skorIndex', 'capaian')


def is_header(r):
    c = r.get('non_stroking_color') or (1,)
    return isinstance(c, (list, tuple)) and len(c) >= 3 and c[0] < 0.5


def page_layout(pg):
    rects = [r for r in pg.rects if r.get('fill')]
    hdr = sorted([r for r in rects if is_header(r)], key=lambda r: r['x0'])
    body = [r for r in rects if not is_header(r)]
    return hdr, body


def num(s):
    s = (s or '').replace('%', '').replace(' ', '')
    if not s:
        return None
    if ',' in s and '.' not in s:
        s = s.replace(',', '.')
    try:
        return round(float(s), 4)
    except ValueError:
        return None


def parse(path, catatan=False):
    rows = []
    cols = None  # list of (key, x0, x1)
    with pdfplumber.open(path) as pdf:
        for pg in pdf.pages:
            hdr, body = page_layout(pg)
            words = pg.extract_words()
            if hdr:
                hb = max(r['bottom'] for r in hdr)
                cols = []
                for r in hdr:
                    t = ' '.join(w['text'] for w in words
                                 if w['x0'] >= r['x0'] - 1 and w['x1'] <= r['x1'] + 1
                                 and w['top'] >= r['top'] - 1 and w['bottom'] <= r['bottom'] + 1)
                    cols.append((LABEL.get(t.strip()), r['x0'], r['x1']))
            else:
                hb = 30
            # pita baris: kotak abu-abu + celah di antaranya
            tops = sorted({(round(r['top'], 1), round(r['bottom'], 1)) for r in body})
            bands, y = [], hb
            for t, b in tops:
                if t - y > 4:
                    bands.append((y, t))
                bands.append((t, b))
                y = b
            bands.append((y, pg.height))
            for t, b in bands:
                ws = [w for w in words if w['top'] >= t - 1 and w['bottom'] <= b + 1 and w['top'] >= hb - 1]
                if not ws:
                    continue
                cells = {}
                for w in sorted(ws, key=lambda w: (round(w['top']), w['x0'])):
                    xc = (w['x0'] + w['x1']) / 2
                    k = next((c[0] for c in cols if c[1] <= xc < c[2]), None)
                    if k:
                        cells.setdefault(k, []).append(w['text'])
                if not cells:
                    continue
                no = ' '.join(cells.get('no', []))
                if re.fullmatch(r'\d+', no):
                    rows.append({'no': int(no)})
                    for k, v in cells.items():
                        if k != 'no':
                            rows[-1][k] = ' '.join(v)
                elif rows:  # lanjutan baris dari halaman sebelumnya
                    for k, v in cells.items():
                        if k != 'no':
                            rows[-1][k] = (rows[-1].get(k, '') + ' ' + ' '.join(v)).strip()
    out = []
    for r in rows:
        d = {'no': r['no']}
        for k in ('komponen', 'subkomponen', 'indikator') + (('catatan', 'rekomendasi') if catatan else ()):
            d[k] = re.sub(r'\s+', ' ', r.get(k, '')).strip()
        for k in NUM:
            d[k] = num(r.get(k)) if k in r or any(c[0] == k for c in cols) else None
        out.append(d)
    return out


if __name__ == '__main__':
    print(json.dumps(parse(sys.argv[1]), ensure_ascii=False, indent=1))
