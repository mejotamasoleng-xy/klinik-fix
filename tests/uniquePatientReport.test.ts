import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import {
  UNIQUE_PATIENT_REPORT_HEADERS,
  UNIQUE_PATIENT_COLUMN_WIDTHS_MM,
  UNIQUE_PATIENT_CENTER_COLS,
  UNIQUE_PATIENT_NOWRAP_COLS,
  formatVisitClinicalDetail,
  formatPatientClinicalCellText,
  buildUniquePatientReportRows,
  buildUniquePatientExcelSheetRows,
} from '../src/lib/uniquePatientReport';
import { buildWordReportBlob } from '../src/lib/wordReport';
import type { CalculatedKunjungan, ResepObatItem, WbpItem } from '../src/types';

function makeVisit(overrides: Partial<CalculatedKunjungan>): CalculatedKunjungan {
  return {
    id: 'k-1',
    tanggal: '01/10/2026',
    wbp_id: 'wbp-1',
    nama: 'Ahmad Fauzi',
    nik: '5205010101900001',
    kamar: 'A-1',
    keluhan1: 'Demam',
    penyakit1: 'ISPA',
    icd10_1: 'J06.9',
    status_wbp: 'Aktif',
    batch_bpjs: 'Juli',
    is_duplicate: false,
    is_frequent: false,
    dibuat_pada: '2026-10-01T08:00:00Z',
    ...overrides,
  };
}

function makeWbp(overrides: Partial<WbpItem> = {}): WbpItem {
  return {
    id: 'wbp-1',
    no: 1,
    nik: '5205010101900001',
    no_reg_instansi: 'REG-2026-0042',
    nama: 'Ahmad Fauzi',
    jenis_kelamin: 'Laki-laki',
    tempat_lahir: 'Dompu',
    tanggal_lahir: '01/01/1990',
    alamat: 'Jl. Melati No. 12, Dompu',
    jenis_kejahatan: 'Pidana Umum',
    kategori: 'Narapidana',
    blok: 'Anggrek',
    kamar: 'A-2',
    kamar_sidb: 'A-2',
    status_data: 'Aktif',
    batch_bpjs: 'Juli',
    ...overrides,
  };
}

describe('uniquePatientReport - Tabel Daftar Pasien Unik 7 Kolom & Riwayat Klinis Kronologis', () => {
  it('memiliki spesifikasi tepat 7 kolom dengan lebar A4 Landscape pas (269mm) dan anti-potong nomor 3+ digit', () => {
    assert.deepEqual(UNIQUE_PATIENT_REPORT_HEADERS, [
      'No',
      'Nama',
      'NIK',
      'No. Registrasi',
      'Tanggal Lahir',
      'Alamat',
      'Keluhan, Diagnosis & Obat',
    ]);

    const totalWidthMm = Object.values(UNIQUE_PATIENT_COLUMN_WIDTHS_MM).reduce((s, w) => s + w, 0);
    assert.equal(totalWidthMm, 269);
    assert.ok(UNIQUE_PATIENT_COLUMN_WIDTHS_MM[0] >= 13);
    assert.deepEqual(UNIQUE_PATIENT_CENTER_COLS, [0, 4]);
    assert.deepEqual(UNIQUE_PATIENT_NOWRAP_COLS, [0, 2, 4]);
  });

  it('mengumpulkan seluruh keluhan1-3, diagnosis1-3 valid (+ICD-10), resep obat lengkap, dan terapi per kunjungan', () => {
    const visit = makeVisit({
      id: 'k-detail',
      tanggal: '14/10/2026',
      keluhan1: 'Batuk berdahak',
      keluhan2: 'Demam tinggi',
      keluhan3: 'Nyeri tenggorokan',
      penyakit1: 'ISPA Akut',
      icd10_1: 'J06.9',
      penyakit2: 'Faringitis',
      icd10_2: 'J02.9',
      penyakit3: 'CEK REFERENSI',
      icd10_3: 'CEK REFERENSI',
      terapi: 'Kompres hangat & istirahat cukup',
    });

    const resep: ResepObatItem[] = [
      {
        id: 'r-1',
        kunjungan_id: 'k-detail',
        obat_id: 'ob-1',
        obat_nama: 'Paracetamol 500 mg',
        jumlah_diberikan: 10,
        satuan_pemberian: 'tablet',
      },
      {
        id: 'r-2',
        kunjungan_id: 'k-detail',
        obat_id: 'ob-2',
        nama_obat: 'Ambroxol 30 mg',
        jumlah_diberikan: 6,
        satuan_terkecil: 'tablet',
      },
    ];

    const detail = formatVisitClinicalDetail(visit, resep);
    assert.equal(detail.tanggal, '14/10/2026');
    assert.equal(detail.keluhanText, 'Batuk berdahak, Demam tinggi, Nyeri tenggorokan');
    assert.equal(detail.diagnosisText, 'ISPA Akut [J06.9], Faringitis [J02.9]');
    assert.equal(
      detail.obatText,
      'Paracetamol 500 mg (10 tablet), Ambroxol 30 mg (6 tablet); Terapi: Kompres hangat & istirahat cukup'
    );

    const formatted = formatPatientClinicalCellText([detail]);
    assert.equal(
      formatted,
      '[14/10/2026]\nKeluhan: Batuk berdahak, Demam tinggi, Nyeri tenggorokan\nDiagnosis: ISPA Akut [J06.9], Faringitis [J02.9]\nObat: Paracetamol 500 mg (10 tablet), Ambroxol 30 mg (6 tablet); Terapi: Kompres hangat & istirahat cukup'
    );
  });

  it('menggabungkan kunjungan pasien unik menjadi 1 baris dan mengurutkan riwayat klinis kronologis dari terlama ke terbaru', () => {
    const wbpMap = new Map<string, WbpItem>([
      ['wbp-1', makeWbp()],
    ]);

    // Input dibuat acak (terbaru dulu, lalu terlama, lalu tengah)
    const visits: CalculatedKunjungan[] = [
      makeVisit({
        id: 'k-late',
        tanggal: '20/10/2026',
        keluhan1: 'Kontrol luka',
        penyakit1: 'Vulnus Laceratum',
        icd10_1: 'T14.1',
        terapi: 'Ganti verban',
      }),
      makeVisit({
        id: 'k-early',
        tanggal: '02/10/2026',
        keluhan1: 'Pusing',
        keluhan2: 'Mual',
        penyakit1: 'Cephalgia',
        icd10_1: 'R51',
      }),
      makeVisit({
        id: 'k-mid',
        tanggal: '11/10/2026',
        keluhan1: 'Gatal kulit',
        penyakit1: 'Dermatitis',
        icd10_1: 'L30.9',
      }),
    ];

    const resepMap = new Map<string, ResepObatItem[]>([
      [
        'k-early',
        [
          {
            id: 'r-early',
            kunjungan_id: 'k-early',
            obat_id: 'ob-1',
            obat_nama: 'Antasida Doen',
            jumlah_diberikan: 5,
            satuan_pemberian: 'tablet',
          },
        ],
      ],
      [
        'k-mid',
        [
          {
            id: 'r-mid',
            kunjungan_id: 'k-mid',
            obat_id: 'ob-2',
            obat_nama: 'Hydrocortisone Salep',
            jumlah_diberikan: 1,
            satuan_pemberian: 'tube',
          },
        ],
      ],
    ]);

    const rows = buildUniquePatientReportRows({
      visits,
      resepByKunjunganMap: resepMap,
      resolveWbpForVisit: (v) => wbpMap.get(v.wbp_id),
      getCanonicalPatientKey: (v) => v.wbp?.id || v.wbp_id,
      sortBy: 'terbanyak',
    });

    assert.equal(rows.length, 1);
    const p = rows[0];
    assert.equal(p.nama, 'Ahmad Fauzi');
    assert.equal(p.nik, '5205010101900001');
    assert.equal(p.noReg, 'REG-2026-0042');
    assert.equal(p.tanggalLahir, '01/01/1990');
    assert.equal(p.alamat, 'Jl. Melati No. 12, Dompu');
    assert.equal(p.kunjunganCount, 3);

    // Urutan wajib kronologis terlama -> terbaru
    assert.deepEqual(
      p.visitDetails.map((d) => d.tanggal),
      ['02/10/2026', '11/10/2026', '20/10/2026']
    );

    const earlyIdx = p.clinicalHistoryText.indexOf('[02/10/2026]');
    const midIdx = p.clinicalHistoryText.indexOf('[11/10/2026]');
    const lateIdx = p.clinicalHistoryText.indexOf('[20/10/2026]');
    assert.ok(earlyIdx >= 0 && midIdx > earlyIdx && lateIdx > midIdx);
    assert.match(p.clinicalHistoryText, /Keluhan: Pusing, Mual/);
    assert.match(p.clinicalHistoryText, /Obat: Hydrocortisone Salep \(1 tube\)/);
    assert.match(p.clinicalHistoryText, /Obat: Ganti verban/);
  });

  it('membangun sheet Excel 7 kolom lengkap termasuk indeks ratusan (100..250)', () => {
    const visits: CalculatedKunjungan[] = Array.from({ length: 250 }, (_, idx) =>
      makeVisit({
        id: `k-${idx + 1}`,
        wbp_id: `wbp-${idx + 1}`,
        nama: `Pasien ${String(idx + 1).padStart(3, '0')}`,
        nik: `520501010190${String(idx + 1).padStart(4, '0')}`,
        tanggal: '05/10/2026',
      })
    );

    const rows = buildUniquePatientReportRows({
      visits,
      resepByKunjunganMap: new Map(),
      resolveWbpForVisit: () => undefined,
      getCanonicalPatientKey: (v) => v.wbp_id,
      sortBy: 'nama',
    });

    const { aoa, colWidths } = buildUniquePatientExcelSheetRows({
      periodeLabel: 'Oktober 2026',
      rows,
      signatureDateText: '31 Oktober 2026',
    });

    assert.equal(colWidths.length, 7);
    assert.ok(colWidths[0].wch >= 7);
    assert.deepEqual(aoa[4], UNIQUE_PATIENT_REPORT_HEADERS);

    // Baris ke-100 & ke-250 harus memiliki nomor urut 100 dan 250 utuh dalam 7 kolom
    const row100 = aoa[4 + 100];
    const row250 = aoa[4 + 250];
    assert.equal(row100.length, 7);
    assert.equal(row100[0], 100);
    assert.equal(row100[1], 'Pasien 100');
    assert.equal(row250[0], 250);
    assert.equal(row250[1], 'Pasien 250');
  });

  it('wordReport menerapkan <w:noWrap/> untuk kolom No/NIK/Tgl Lahir dan highlight tanggal kunjungan [dd/mm/yyyy]', async () => {
    const rows = buildUniquePatientReportRows({
      visits: [
        makeVisit({ id: 'k-1', tanggal: '03/10/2026', keluhan1: 'Batuk', penyakit1: 'ISPA', icd10_1: 'J06.9' }),
        makeVisit({ id: 'k-2', tanggal: '18/10/2026', keluhan1: 'Kontrol', penyakit1: 'Sehat', icd10_1: 'Z00.0' }),
      ],
      resepByKunjunganMap: new Map(),
      resolveWbpForVisit: () => makeWbp({ alamat: 'Dompu', blok: 'A', kamar: '1' }),
      getCanonicalPatientKey: (v) => v.wbp_id,
    });

    const blob = await buildWordReportBlob(
      {
        title: 'DAFTAR PASIEN UNIK KUNJUNGAN KLINIK',
        subtitle: 'Klinik Pratama Lapas Kelas IIB Dompu',
        periode: 'Periode: Oktober 2026',
        orientation: 'landscape',
        tables: [
          {
            headers: UNIQUE_PATIENT_REPORT_HEADERS,
            rows: [
              [
                '125',
                rows[0].nama,
                rows[0].nik,
                rows[0].noReg,
                rows[0].tanggalLahir,
                rows[0].alamat,
                rows[0].clinicalHistoryText,
              ],
            ],
            columnWidths: UNIQUE_PATIENT_COLUMN_WIDTHS_MM,
            alignCenterCols: UNIQUE_PATIENT_CENTER_COLS,
            noWrapCols: UNIQUE_PATIENT_NOWRAP_COLS,
          },
        ],
      },
      null
    );

    const zip = new PizZip(new Uint8Array(await blob.arrayBuffer()));
    const docXml = zip.file('word/document.xml')!.asText();

    assert.match(docXml, /<w:noWrap\/>/);
    assert.match(docXml, />125<\/w:t>/);
    assert.match(docXml, /<w:color w:val="0F766E"\/>[\s\S]*?>03\/10\/2026<\/w:t>/);
    assert.match(docXml, /<w:color w:val="0F766E"\/>[\s\S]*?>18\/10\/2026<\/w:t>/);
  });
});
