import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import {
  compareVisitsAsc,
  compareVisitsDesc,
  formatBracketedVisitHeader,
  formatJamWita,
  formatJamWitaOrDash,
  formatVisitDateTimeLabel,
  getWitaTimeHHmm,
  normalizeJamKunjungan,
} from '../src/lib/visitTimeUtils';
import {
  UNIQUE_PATIENT_CENTER_COLS,
  UNIQUE_PATIENT_COLUMN_WIDTHS_MM,
  UNIQUE_PATIENT_NOWRAP_COLS,
  UNIQUE_PATIENT_REPORT_HEADERS,
  buildUniquePatientReportRows,
} from '../src/lib/uniquePatientReport';
import { buildWordReportBlob } from '../src/lib/wordReport';
import type { CalculatedKunjungan, WbpItem } from '../src/types';

function makeVisit(overrides: Partial<CalculatedKunjungan>): CalculatedKunjungan {
  return {
    id: 'k-1',
    tanggal: '08/12/2026',
    wbp_id: 'wbp-1',
    nama: 'Budi Santoso',
    nik: '5205010101900001',
    kamar: 'A-1',
    keluhan1: 'Demam',
    penyakit1: 'ISPA',
    icd10_1: 'J06.9',
    status_wbp: 'Aktif',
    batch_bpjs: 'Juli',
    is_duplicate: false,
    is_frequent: false,
    dibuat_pada: '2026-12-08T01:42:00.000Z',
    ...overrides,
  };
}

function makeWbp(): WbpItem {
  return {
    id: 'wbp-1',
    no: 1,
    nik: '5205010101900001',
    no_reg_instansi: 'REG-2026-0001',
    nama: 'Budi Santoso',
    jenis_kelamin: 'Laki-laki',
    tempat_lahir: 'Dompu',
    tanggal_lahir: '01/01/1990',
    alamat: 'Dompu',
    jenis_kejahatan: 'Pidana Umum',
    kategori: 'Narapidana',
    blok: 'Anggrek',
    kamar: 'A-1',
    kamar_sidb: 'A-1',
    status_data: 'Aktif',
    batch_bpjs: 'Juli',
  };
}

describe('visitTimeUtils - Otomatis Jam Berkunjung WITA & Pemformatan Laporan', () => {
  it('mengonversi Date UTC ke jam WITA (UTC+8) dalam format 24 jam HH:mm', () => {
    const sampleUtc = new Date('2026-12-08T01:42:00.000Z');
    assert.equal(getWitaTimeHHmm(sampleUtc), '09:42');

    const nearMidnightUtc = new Date('2026-12-08T16:05:00.000Z');
    assert.equal(getWitaTimeHHmm(nearMidnightUtc), '00:05');
  });

  it('menormalkan beragam format jam dan menolak input tidak valid tanpa fabrikasi', () => {
    assert.equal(normalizeJamKunjungan('9:5'), '');
    assert.equal(normalizeJamKunjungan('9:05'), '09:05');
    assert.equal(normalizeJamKunjungan('14.30 WITA'), '14:30');
    assert.equal(normalizeJamKunjungan('08:15:44'), '08:15');
    assert.equal(normalizeJamKunjungan('25:10'), '');
    assert.equal(normalizeJamKunjungan('-'), '');
    assert.equal(normalizeJamKunjungan(undefined), '');
  });

  it('memformat jam WITA dengan fallback "-" untuk kunjungan historis tanpa jam', () => {
    assert.equal(formatJamWita('09:42'), '09:42 WITA');
    assert.equal(formatJamWita(''), '');
    assert.equal(formatJamWitaOrDash('09:42'), '09:42 WITA');
    assert.equal(formatJamWitaOrDash(undefined), '-');

    assert.equal(formatVisitDateTimeLabel('08/12/2026', '09:42'), '08/12/2026 · 09:42 WITA');
    assert.equal(formatVisitDateTimeLabel('08/12/2026', undefined), '08/12/2026');
    assert.equal(formatBracketedVisitHeader('08/12/2026', '09:42'), '[08/12/2026 · 09:42 WITA]');
    assert.equal(formatBracketedVisitHeader('08/12/2026', undefined), '[08/12/2026]');
  });

  it('mengurutkan multi-kunjungan pada tanggal yang sama secara kronologis', () => {
    const pagi = makeVisit({ id: 'pagi', tanggal: '08/12/2026', jam_kunjungan: '08:15' });
    const siang = makeVisit({ id: 'siang', tanggal: '08/12/2026', jam_kunjungan: '13:40' });
    const kemarin = makeVisit({ id: 'kemarin', tanggal: '07/12/2026', jam_kunjungan: '16:00' });

    const desc = [pagi, kemarin, siang].sort(compareVisitsDesc);
    assert.deepEqual(
      desc.map((v) => v.id),
      ['siang', 'pagi', 'kemarin']
    );

    const asc = [siang, pagi, kemarin].sort(compareVisitsAsc);
    assert.deepEqual(
      asc.map((v) => v.id),
      ['kemarin', 'pagi', 'siang']
    );
  });

  it('memformat [tanggal · HH:mm WITA] pada Pasien Unik & menyorotinya di ekspor Word (.docx)', async () => {
    const visits = [
      makeVisit({
        id: 'k-sore',
        tanggal: '08/12/2026',
        jam_kunjungan: '15:20',
        keluhan1: 'Kontrol luka',
        penyakit1: 'Vulnus Laceratum',
      }),
      makeVisit({
        id: 'k-pagi',
        tanggal: '08/12/2026',
        jam_kunjungan: '08:10',
        keluhan1: 'Demam',
        penyakit1: 'ISPA',
      }),
    ];

    const rows = buildUniquePatientReportRows({
      visits,
      resepByKunjunganMap: new Map(),
      resolveWbpForVisit: () => makeWbp(),
      getCanonicalPatientKey: (v) => v.wbp_id,
    });

    assert.equal(rows.length, 1);
    assert.deepEqual(
      rows[0].visitDetails.map((d) => d.jamKunjungan),
      ['08:10', '15:20']
    );
    assert.match(rows[0].clinicalHistoryText, /^\[08\/12\/2026 · 08:10 WITA\]/m);
    assert.match(rows[0].clinicalHistoryText, /^\[08\/12\/2026 · 15:20 WITA\]/m);

    const blob = await buildWordReportBlob(
      {
        title: 'DAFTAR PASIEN UNIK KUNJUNGAN KLINIK',
        orientation: 'landscape',
        tables: [
          {
            headers: UNIQUE_PATIENT_REPORT_HEADERS,
            rows: [
              [
                1,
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
    assert.match(docXml, /<w:color w:val="0F766E"\/>[\s\S]*?>08\/12\/2026 · 08:10 WITA<\/w:t>/);
    assert.match(docXml, /<w:color w:val="0F766E"\/>[\s\S]*?>08\/12\/2026 · 15:20 WITA<\/w:t>/);
  });
});
