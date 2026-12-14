"""Arsip Rencana Aksi RB 2026 (format lama) -> assets/data/renaksi-2026.json

Pakai:
  python3 tools/build_renaksi_2026.py <Renaksi_RB_2026.xlsx> <Realisasi_TW_IV_Renaksi_RB_2026.xlsx>

- Renaksi: sheet General (25 indikator) + sheet Tematik (satu sheet per tema/PD).
- Realisasi: sheet yang sama + kolom Realisasi Target / Realisasi Anggaran / Link Bukti Dukung per triwulan.
- Sel gabungan (merge) diisi ke semua baris di bawahnya, kecuali Jumlah Anggaran (disimpan sekali + jumlah baris).
- Nilai disimpan apa adanya: angka tetap angka, teks (mis. "97,5%", "300 Juta") tetap teks.
"""
import sys, json, re, os
import openpyxl

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'data', 'renaksi-2026.json')


def clean(v):
    if v is None:
        return None
    if isinstance(v, float):
        return int(v) if v.is_integer() else round(v, 6)
    if isinstance(v, str):
        s = re.sub(r'[ \t]+\n', '\n', v).strip()
        s = re.sub(r'\n\s*\n+', '\n', s)
        return s if s not in ('', '-') else None
    return v


def rupiah(v):
    """'Rp6.000.000' / '18.295.000,00' / ' 67.805.000' -> angka; selain itu teks apa adanya."""
    v = clean(v)
    if v is None or isinstance(v, (int, float)):
        return v
    s = re.sub(r'^Rp\.?', '', v.replace(' ', '')).rstrip('-').rstrip(',')
    if re.fullmatch(r'\d{1,3}(,\d{3})+(\.\d+)?', s):  # format 999,621,000.00
        return float(s.replace(',', ''))
    if re.fullmatch(r'\d{1,3}(\.\d{3})+(,\d+)?', s):
        return float(s.replace('.', '').replace(',', '.'))
    if re.fullmatch(r'\d+(,\d+)?', s):
        return float(s.replace(',', '.'))
    return v


class Sheet:
    """Akses sel dengan sel gabungan sudah diisi."""
    def __init__(self, ws, keep_top=()):
        self.ws = ws
        self.val = {}
        self.span = {}
        for rng in ws.merged_cells.ranges:
            top = ws.cell(rng.min_row, rng.min_col).value
            for r in range(rng.min_row, rng.max_row + 1):
                for c in range(rng.min_col, rng.max_col + 1):
                    if c in keep_top and r != rng.min_row:
                        self.val[(r, c)] = None
                    else:
                        self.val[(r, c)] = top
            for c in range(rng.min_col, rng.max_col + 1):
                if c in keep_top:
                    self.span[(rng.min_row, c)] = rng.max_row - rng.min_row + 1

    def __call__(self, r, c):
        if (r, c) in self.val:
            return self.val[(r, c)]
        return self.ws.cell(r, c).value


def header(ws):
    """Cari baris judul ('No') dan petakan nama kolom (gabungan baris 1 & 2 judul)."""
    for r in range(1, 15):
        if any(str(ws.cell(r, c).value or '').strip() == 'No' for c in range(1, 6)):
            cols = {}
            last1 = ''
            for c in range(1, ws.max_column + 1):
                h1 = str(ws.cell(r, c).value or '').strip()
                h2 = str(ws.cell(r + 1, c).value or '').strip()
                if h1:
                    last1 = h1
                key = (last1.split('\n')[0].strip(), h2)
                cols.setdefault(key, c)
            return r, cols
    raise ValueError(f'judul tabel tidak ditemukan di sheet {ws.title}')


def col(cols, h1, h2=''):
    for (a, b), c in cols.items():
        if a.lower().startswith(h1.lower()) and b.lower().startswith(h2.lower()):
            return c
    return None


def realisasi_cols(cols):
    out = []
    for k in ('I', 'II', 'III', 'IV'):
        out.append((col(cols, f'Triwulan {k}', 'Realisasi Target'), col(cols, f'Triwulan {k}', 'Realisasi Anggaran'), col(cols, f'Triwulan {k}', 'Link')))
    return out


def read_real(S, r, rc):
    res = []
    for ct, ca, cl in rc:
        res.append({
            'target': clean(S(r, ct)) if ct else None,
            'anggaran': rupiah(S(r, ca)) if ca else None,
            'link': clean(S(r, cl)) if cl else None,
        })
    return res


# ---------------- General ----------------
def general(wb_ra, wb_re):
    ws = next(w for w in wb_ra.worksheets if w.title.lower().startswith('general'))
    hr, cols = header(ws)
    c = {k: col(cols, *v) for k, v in {
        'no': ('No',), 'komponen': ('Komponen',), 'sub': ('Sub Komponen',), 'ind': ('Indikator',),
        'target': ('Target 2026',), 'baseline': ('Baseline',), 'catatan': ('Catatan',), 'rekom': ('Rekomendasi',),
        'ra': ('Rencana Aksi',), 'out': ('Output', 'Indikator'), 'sat': ('Output', 'Sat'),
        'tw1': ('Target', 'TW. I'), 'tw2': ('Target', 'TW. II'), 'tw3': ('Target', 'TW. III'), 'tw4': ('Target', 'TW. IV'), 'tot': ('Target', 'Total'),
        'ang': ('Jumlah Anggaran',), 'koor': ('Koordinator',)}.items()}
    S = Sheet(ws, keep_top=(c['ang'],))
    indikator, rows = [], []
    cur = None
    for r in range(hr + 3, ws.max_row + 1):
        no = clean(S(r, c['no']))
        if isinstance(no, (int, float)) and (cur is None or no != cur['no']):
            cur = {'id': f'I26-{int(no):02d}', 'no': int(no), 'komponen': clean(S(r, c['komponen'])), 'subkomponen': clean(S(r, c['sub'])),
                   'nama': clean(S(r, c['ind'])), 'target': clean(S(r, c['target'])), 'baseline': clean(S(r, c['baseline'])),
                   'catatan': clean(S(r, c['catatan'])), 'rekomendasi': clean(S(r, c['rekom'])), 'koordinator': clean(S(r, c['koor']))}
            indikator.append(cur)
        out = clean(S(r, c['out']))
        if cur is None or (not out and not clean(S(r, c['ra']))):
            continue
        rows.append({
            'id': f'G26-{len(rows) + 1:03d}', 'indikatorId': cur['id'], 'urut': len(rows) + 1,
            'rencanaAksi': clean(S(r, c['ra'])), 'output': out, 'satuan': clean(S(r, c['sat'])),
            'target': [clean(S(r, c[k])) for k in ('tw1', 'tw2', 'tw3', 'tw4')], 'total': clean(S(r, c['tot'])),
            'anggaran': rupiah(S(r, c['ang'])), 'anggaranBaris': S.span.get((r, c['ang']), 1) if S(r, c['ang']) is not None else 0,
            'koordinator': clean(S(r, c['koor'])) or cur['koordinator'],
            'realisasi': [{'target': None, 'anggaran': None, 'link': None} for _ in range(4)],
        })
    # realisasi: dicocokkan berurutan per indikator
    wr = next(w for w in wb_re.worksheets if w.title.lower().startswith('general'))
    hr2, cols2 = header(wr)
    S2 = Sheet(wr)
    cn, co, cra = col(cols2, 'No'), col(cols2, 'Output', 'Indikator'), col(cols2, 'Rencana Aksi')
    rc = realisasi_cols(cols2)
    real, curno = [], None
    for r in range(hr2 + 3, wr.max_row + 1):
        no = clean(S2(r, cn))
        if isinstance(no, (int, float)):
            curno = int(no)
        if curno and (clean(S2(r, co)) or clean(S2(r, cra))):
            real.append({'no': curno, 'ra': clean(S2(r, cra)), 'out': clean(S2(r, co)), 'rr': read_real(S2, r, rc)})
    beda, tak = [], []
    for ind in indikator:
        mine = [x for x in rows if x['indikatorId'] == ind['id']]
        theirs = [x for x in real if x['no'] == ind['no']]
        pakai = set()
        pasangan = {}
        if len(mine) == len(theirs):
            pasangan = {i: i for i in range(len(mine))}
        else:  # cocokkan teks output, lalu teks rencana aksi, lalu urutan sisa
            for i, m in enumerate(mine):
                j = next((j for j, t in enumerate(theirs) if j not in pakai and m['output'] and norm(t['out']) == norm(m['output'])), None)
                if j is None:
                    j = next((j for j, t in enumerate(theirs) if j not in pakai and not m['output'] and norm(t['ra']) == norm(m['rencanaAksi'])), None)
                if j is not None:
                    pakai.add(j); pasangan[i] = j
            sisa = [j for j in range(len(theirs)) if j not in pakai]
            for i in range(len(mine)):
                if i not in pasangan and sisa:
                    pasangan[i] = sisa.pop(0)
        for i, j in pasangan.items():
            m, t = mine[i], theirs[j]
            m['realisasi'] = t['rr']
            if t['out'] and t['out'] != m['output']:
                beda.append((m['id'], m['output'], t['out']))
                m['outputRenaksiSept'] = m['output']
                m['output'] = t['out']  # versi file realisasi lebih baru
        if len(mine) != len(theirs):
            tak.append((ind['no'], len(mine), len(theirs)))
    for t in tak:
        print('  indikator %s: renaksi %s baris, realisasi %s baris' % t)
    return indikator, rows, beda


# ---------------- Tematik ----------------
def tema_nama(ws):
    for r in range(1, 8):
        for cc in range(1, 5):
            v = str(ws.cell(r, cc).value or '')
            if v.upper().startswith('TEMA:'):
                return re.sub(r'\s+', ' ', v.split(':', 1)[1]).strip().title().replace('Kemisikinan', 'Kemiskinan').replace(' Dan ', ' dan ').replace(' Di ', ' di ')
    return ws.title


def sheet_pd(title):
    m = re.search(r'\(([^)]*)\)?', title)
    if m:
        return {'disbunak': 'Disbunnak', 'disperin': 'Disperin', 'bappeda': 'Bappeda'}.get(m.group(1).strip().lower())
    return None


def norm(s):
    return re.sub(r'[^a-z0-9]', '', str(s or '').lower())[:60]


def tematik(wb_ra, wb_re):
    temas, rows = [], []
    real_sheets = {}
    for wr in wb_re.worksheets:
        if wr.title.lower().startswith('general'):
            continue
        real_sheets[(norm(tema_nama(wr)), norm(sheet_pd(wr.title) or ''))] = wr
    for ws in wb_ra.worksheets:
        if ws.title.lower().startswith('general'):
            continue
        hr, cols = header(ws)
        c = {k: col(cols, *v) for k, v in {
            'no': ('No',), 'aspek': ('Aspek',), 'masalah': ('Permasalahan',), 'sasaran': ('Sasaran',), 'ind': ('Indikator',), 'target': ('Target', ''),
            'ra': ('Rencana Aksi',), 'out': ('Output', 'Indikator'), 'sat': ('Output', 'Sat'),
            'tw1': ('Target', 'TW I'), 'tw2': ('Target', 'TW II'), 'tw3': ('Target', 'TW III'), 'tw4': ('Target', 'TW IV'), 'tot': ('Target', 'TOTAL'),
            'jenis': ('Jenis kegiatan',), 'ang': ('Jumlah Anggaran',), 'koor': ('Unit/Satuan', 'Koordinator'), 'pel': ('Unit/Satuan', 'Pelaksana')}.items()}
        S = Sheet(ws, keep_top=(c['ang'],))
        nama, pd = tema_nama(ws), sheet_pd(ws.title)
        tid = f'T26-{len(temas) + 1:02d}'
        temas.append({'id': tid, 'tema': nama, 'pd': pd, 'sheet': ws.title})
        mine = []
        for r in range(hr + 2, ws.max_row + 1):
            if str(ws.cell(r, 3).value or '').strip().lower().startswith('keterangan'):
                break
            ra, out = clean(S(r, c['ra'])), clean(S(r, c['out']))
            if not ra and not out:
                continue
            mine.append({
                'id': f'{tid}-{len(mine) + 1:02d}', 'temaId': tid, 'urut': len(mine) + 1,
                'aspek': clean(S(r, c['aspek'])), 'permasalahan': clean(S(r, c['masalah'])), 'sasaran': clean(S(r, c['sasaran'])),
                'indikator': clean(S(r, c['ind'])), 'targetIndikator': clean(S(r, c['target'])),
                'rencanaAksi': ra, 'output': out, 'satuan': clean(S(r, c['sat'])),
                'target': [clean(S(r, c[k])) for k in ('tw1', 'tw2', 'tw3', 'tw4')], 'total': clean(S(r, c['tot'])),
                'jenisKegiatan': clean(S(r, c['jenis'])), 'anggaran': rupiah(S(r, c['ang'])),
                'anggaranBaris': S.span.get((r, c['ang']), 1) if S(r, c['ang']) is not None else 0,
                'koordinator': clean(S(r, c['koor'])), 'pelaksana': clean(S(r, c['pel'])),
                'realisasi': [{'target': None, 'anggaran': None, 'link': None} for _ in range(4)],
            })
        # realisasi tema ini
        wr = real_sheets.get((norm(nama), norm(pd or '')))
        if wr is None:
            print('PERINGATAN: sheet realisasi tidak ditemukan untuk', ws.title)
        else:
            hr2, cols2 = header(wr)
            S2 = Sheet(wr)
            cra, co = col(cols2, 'Rencana Aksi'), col(cols2, 'Output', 'Indikator')
            rc = realisasi_cols(cols2)
            rr = []
            for r in range(hr2 + 2, wr.max_row + 1):
                ra, out = clean(S2(r, cra)), clean(S2(r, co))
                if ra or out:
                    rr.append((norm(ra), norm(out), read_real(S2, r, rc)))
            pakai = set()
            for i, row in enumerate(mine):
                k = next((j for j, x in enumerate(rr) if j not in pakai and x[0] == norm(row['rencanaAksi']) and x[1] == norm(row['output'])), None)
                if k is None:
                    k = next((j for j, x in enumerate(rr) if j not in pakai and x[1] == norm(row['output'])), None)
                if k is None and i < len(rr) and i not in pakai and len(rr) == len(mine):
                    k = i
                if k is not None:
                    pakai.add(k)
                    row['realisasi'] = rr[k][2]
            print(f'  {ws.title}: {len(mine)} baris, realisasi cocok {len(pakai)}/{len(rr)}')
        rows += mine
    return temas, rows


if __name__ == '__main__':
    wb_ra = openpyxl.load_workbook(sys.argv[1], data_only=True)
    wb_re = openpyxl.load_workbook(sys.argv[2], data_only=True)
    ind, g, beda = general(wb_ra, wb_re)
    temas, t = tematik(wb_ra, wb_re)
    realInd = [{'id': i['id'], 'indikatorId': i['id'], 'realisasi': None, 'sumber': None, 'tanggal': None, 'link': None, 'catatan': None} for i in ind]
    nama = lambda p: re.sub(r'^[0-9a-f]{8}-', '', os.path.basename(p))
    data = {'tahun': 2026, 'sumber': {'renaksi': nama(sys.argv[1]), 'realisasi': nama(sys.argv[2])},
            'indikator': ind, 'general': g, 'tema': temas, 'tematik': t, 'realisasiIndikator': realInd}
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f'ditulis {os.path.relpath(OUT)} · {len(ind)} indikator, {len(g)} baris General, {len(temas)} tema, {len(t)} baris Tematik')
    for b in beda:
        print('  teks output berbeda (dipakai versi realisasi):', b)
