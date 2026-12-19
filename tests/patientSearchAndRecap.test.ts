import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getIndexedWbpList,
  matchesPreparedTextQuery,
  normalizeSearchText,
  prepareSearchQuery,
  searchWbpList,
} from '../src/lib/patientSearch';
import { buildMonthlyRecapTsv, formatRecapCellValue } from '../src/lib/monthlyRecapUtils';
import { WbpItem } from '../src/types';

function makeWbp(id: string, nama: string, overrides: Partial<WbpItem> = {}): WbpItem {
  return {
    id,
    no: 1,
    nik: '5205010101900001',
    no_reg_instansi: 'BI.001/2025',
    nama,
    jenis_kelamin: 'Laki-laki',
    tempat_lahir: 'Dompu',
    tanggal_lahir: '01/01/1990',
    alamat: 'Dompu',
    jenis_kejahatan: 'Pidana Umum',
    kategori: 'Narapidana',
    blok: 'Blok Bawah',
    kamar: '1',
    kamar_sidb: '1',
    status_data: 'Aktif',
    batch_bpjs: 'Belum masuk batch',
    ...overrides,
  };
}

describe('Monthly Recap zero suppression', () => {
  it('replaces 0 and undefined values with empty strings while keeping positive numbers', () => {
    assert.equal(formatRecapCellValue(0), '');
    assert.equal(formatRecapCellValue(undefined), '');
    assert.equal(formatRecapCellValue(null), '');
    assert.equal(formatRecapCellValue(1), 1);
    assert.equal(formatRecapCellValue(14), 14);
  });

  it('builds TSV output with blank cells instead of 0 for copy-paste to Google Sheets/Excel', () => {
    const tsv = buildMonthlyRecapTsv({
      includeCategories: false,
      headerNamaPasien: 'NAMA PASIEN - NOVEMBER 2026',
      categories: [
        { kategori: 'PERNAPASAN', penyakit: [{ nama: 'FLU' }, { nama: 'ISPA' }] },
        { kategori: 'PENCERNAAN', penyakit: [{ nama: 'MAAG' }] },
      ],
      diseases: [{ penyakit: 'FLU' }, { penyakit: 'ISPA' }, { penyakit: 'MAAG' }],
      patients: [
        { nama: 'AHMAD FAUZI', counts: { FLU: 1 }, totalSemuaKasus: 1 },
        { nama: 'BUDI SANTOSO', counts: {}, totalSemuaKasus: 0 },
      ],
      totalsKasusPerPenyakit: { FLU: 1, ISPA: 0, MAAG: 0 },
      pasienUnikPerPenyakit: { FLU: 1, ISPA: 0, MAAG: 0 },
      grandTotalSemuaKasus: 1,
      totalUniquePatientsMonth: 2,
    });

    const lines = tsv.split('\r\n');
    assert.equal(lines[0], 'NO\tNAMA PASIEN - NOVEMBER 2026\tFLU\tISPA\tMAAG\tTOTAL');
    assert.equal(lines[1], '1\tAHMAD FAUZI\t1\t\t\t1');
    assert.equal(lines[2], '2\tBUDI SANTOSO\t\t\t\t');
    assert.equal(lines[3], '\tTOTAL KASUS\t1\t\t\t1');
    assert.equal(lines[4], '\tPASIEN UNIK\t1\t\t\t2');
  });
});

describe('Patient search accuracy, ranking, and optimization', () => {
  it('ranks exact and prefix matches before mid-word matches even when target sits late in list', () => {
    const filler = Array.from({ length: 20 }, (_, idx) =>
      makeWbp(`w-hadi-${idx}`, `SUPRIADI BIN HASAN ${idx + 1}`, {
        nik: `520501010190${String(idx).padStart(4, '0')}`,
      })
    );
    const list: WbpItem[] = [
      ...filler,
      makeWbp('w-adi-1', 'MUHAMMAD ADI', { nik: '5205010101909001' }),
      makeWbp('w-adi-2', 'ADI SAPUTRA', { nik: '5205010101909002' }),
      makeWbp('w-adi-3', 'ADI', { nik: '5205010101909003' }),
    ];

    const top6 = searchWbpList(list, 'adi', { limit: 6 });
    assert.equal(top6[0].id, 'w-adi-3');
    assert.equal(top6[1].id, 'w-adi-2');
    assert.equal(top6[2].id, 'w-adi-1');
  });

  it('handles punctuation, apostrophes, extra spaces, and non-contiguous multi-word names', () => {
    const list: WbpItem[] = [
      makeWbp('w-1', "AHMAD SYAFI'I"),
      makeWbp('w-2', 'M.   FAUZI   AL-QADRI'),
      makeWbp('w-3', 'MUHAMMAD RIZKI BIN HAMZAH'),
      makeWbp('w-4', 'SULAIMAN', { nik: '5205011204887766', no_reg_instansi: 'BI.123/2025', kamar: '7' }),
    ];

    assert.equal(searchWbpList(list, 'syafii', { limit: 3 })[0]?.id, 'w-1');
    assert.equal(searchWbpList(list, 'm fauzi', { limit: 3 })[0]?.id, 'w-2');
    assert.equal(searchWbpList(list, 'alqadri', { limit: 3 })[0]?.id, 'w-2');
    assert.equal(searchWbpList(list, 'muh hamzah', { limit: 3 })[0]?.id, 'w-3');
    assert.equal(searchWbpList(list, 'hamzah rizki', { limit: 3 })[0]?.id, 'w-3');
    assert.equal(searchWbpList(list, '7766', { limit: 3 })[0]?.id, 'w-4');
    assert.equal(searchWbpList(list, 'bi123', { limit: 3 })[0]?.id, 'w-4');
  });

  it('rescues common Indonesian spelling variants and minor typos without polluting exact matches', () => {
    const list: WbpItem[] = [
      makeWbp('w-1', 'MUHAMMAD YUSUF'),
      makeWbp('w-2', 'AHMAD FAUZI'),
    ];

    assert.equal(searchWbpList(list, 'muhamad yusup', { limit: 3 })[0]?.id, 'w-1');
    assert.equal(searchWbpList(list, 'ahmat fauzi', { limit: 3 })[0]?.id, 'w-2');
    assert.equal(searchWbpList(list, 'ahmd', { limit: 3 })[0]?.id, 'w-2');
  });

  it('reuses WeakMap index cache across repeated queries on the same WBP array', () => {
    const list: WbpItem[] = Array.from({ length: 1200 }, (_, i) =>
      makeWbp(`wbp-${i}`, `PASIEN CONTOH ${i} DOMPU`, {
        nik: `520501010190${String(i).padStart(4, '0')}`,
      })
    );

    const idx1 = getIndexedWbpList(list);
    const idx2 = getIndexedWbpList(list);
    assert.equal(idx1, idx2);

    const results = searchWbpList(list, 'contoh 1199', { limit: 5 });
    assert.equal(results[0]?.id, 'wbp-1199');
  });

  it('matches multi-token text queries cleanly for visit & recap tables', () => {
    const haystack = normalizeSearchText('M. FAUZI BIN HAMZAH · BI.12/2025 · Scabies · Blok Atas Kamar 3');
    assert.equal(matchesPreparedTextQuery(haystack, prepareSearchQuery('fauzi scabies')), true);
    assert.equal(matchesPreparedTextQuery(haystack, prepareSearchQuery('fauzi kamar 3')), true);
    assert.equal(matchesPreparedTextQuery(haystack, prepareSearchQuery('fauzi malaria')), false);
  });
});
