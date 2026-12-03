"""Bangun assets/data/rb-pemda.json (halaman publik RB Kab/Kota).

Pakai:
  python3 tools/build_rb_pemda.py lke <pemda_id> <tahun> <file_LKE.pdf>
      -> baca PDF 'Hasil Evaluasi ... - LKE KEMENPANRB' dari Portal RB, simpan baris No s.d. Capaian Index
  python3 tools/build_rb_pemda.py rebuild
      -> hitung ulang kunci perbandingan (setelah mengubah ALIAS di bawah)

File LHE (PDF surat hasil evaluasi) cukup disalin ke assets/lhe/<pemda_id>/LHE_RB_<tahun>.pdf
lalu didaftarkan di bagian "lhe" pada rb-pemda.json (lihat docs/RB-KABKOTA.md).
"""
import sys, json, re, os
sys.path.insert(0, os.path.dirname(__file__))
from parse_lke import parse

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'data', 'rb-pemda.json')

PEMDA = [
    ('prov-kalsel', 'Pemerintah Provinsi Kalimantan Selatan', 'provinsi'),
    ('kota-banjarmasin', 'Kota Banjarmasin', 'kota'),
    ('kota-banjarbaru', 'Kota Banjarbaru', 'kota'),
    ('kab-balangan', 'Kabupaten Balangan', 'kabupaten'),
    ('kab-banjar', 'Kabupaten Banjar', 'kabupaten'),
    ('kab-barito-kuala', 'Kabupaten Barito Kuala', 'kabupaten'),
    ('kab-hss', 'Kabupaten Hulu Sungai Selatan', 'kabupaten'),
    ('kab-hst', 'Kabupaten Hulu Sungai Tengah', 'kabupaten'),
    ('kab-hsu', 'Kabupaten Hulu Sungai Utara', 'kabupaten'),
    ('kab-kotabaru', 'Kabupaten Kotabaru', 'kabupaten'),
    ('kab-tabalong', 'Kabupaten Tabalong', 'kabupaten'),
    ('kab-tanah-bumbu', 'Kabupaten Tanah Bumbu', 'kabupaten'),
    ('kab-tanah-laut', 'Kabupaten Tanah Laut', 'kabupaten'),
    ('kab-tapin', 'Kabupaten Tapin', 'kabupaten'),
]

# Nama indikator yang jelas sama tetapi ditulis berbeda antartahun -> satu baris di Perbandingan.
# Indikator yang konsepnya berubah SENGAJA tidak digabung (dibahas lagi nanti).
ALIAS = {
    'tingkat maturitas sistem pengendalian intern pemerintah spip': 'tingkat maturitas spip',
    'tingkat keberhasilan pembangunan zona integritas': 'tingkat keberhasilan pembangunan zi',
    'nilai sitem akuntabilitas kinerja instansi pemerintah sakip': 'nilai sakip',
    'tingkat implementasi kebijakan arsitektur sistem pemerintahan berbasis elektronik spbe': 'tingkat implementasi kebijakan arsitektur spbe',
    'tingkat capaian sistem kerja untuk penyderhanaan birokrasi': 'tingkat capaian sistem kerja untuk penyederhanaan birokrasi',
    'tindak lanjut rekomendasi bpk': 'tindak lanjut rekomendasi',
}


# Koreksi nilai yang sudah diperbarui KemenPANRB setelah PDF LKE diunduh.
# (pemda, tahun, no) -> nilai baru. Dipakai ulang setiap kali file dibangun.
KOREKSI = {
    ('prov-kalsel', 2025, 31): {'skor': 1.33, 'skorIndex': 1.33, 'capaian': 44.33},  # Pengentasan Kemiskinan (Capaian Dampak)
}


def kunci(komponen, indikator):
    k = re.sub(r'[^a-z0-9 ]', ' ', indikator.lower())
    k = re.sub(r'\s+', ' ', k).strip()
    k = ALIAS.get(k, k)
    return f"{'T' if 'Tematik' in komponen else 'G'}:{k}"


def load():
    if os.path.exists(OUT):
        with open(OUT, encoding='utf-8') as f:
            return json.load(f)
    return {'pemda': [], 'lhe': [], 'indeks': [], 'lke': []}


def save(d):
    d['pemda'] = [{'id': i, 'nama': n, 'jenis': j} for i, n, j in PEMDA]
    for l in d['lke']:
        for r in l['baris']:
            r['kunci'] = kunci(r['komponen'], r['indikator'])
            r.update(KOREKSI.get((l['pemda'], l['tahun'], r['no']), {}))
    d['lke'].sort(key=lambda l: (l['pemda'], l['tahun']))
    d['lhe'].sort(key=lambda l: (l['pemda'], -l['tahun']))
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    print('ditulis', os.path.relpath(OUT), '·', len(d['lke']), 'LKE ·', len(d['lhe']), 'LHE')


if __name__ == '__main__':
    d = load()
    if sys.argv[1] == 'lke':
        pemda, tahun, pdf = sys.argv[2], int(sys.argv[3]), sys.argv[4]
        baris = parse(pdf)
        kolom = [k for k in ('bobot', 'target', 'skor', 'skorIndex', 'capaian') if any(r[k] is not None for r in baris)]
        d['lke'] = [l for l in d['lke'] if not (l['pemda'] == pemda and l['tahun'] == tahun)]
        d['lke'].append({'pemda': pemda, 'tahun': tahun, 'kolom': kolom, 'baris': baris})
    save(d)
