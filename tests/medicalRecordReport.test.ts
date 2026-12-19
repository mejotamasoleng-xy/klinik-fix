import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import {
  buildMedicalRecordReportOptions,
  filterObservasiByPeriod,
  filterVisitsByPeriod,
  resolveMedicalRecordPeriodBounds,
  summarizeMedicalRecordDiagnoses,
} from '../src/lib/medicalRecordReport';
import { buildWordReportBlob } from '../src/lib/wordReport';
import type {
  CalculatedKunjungan,
  MasterObatItem,
  ObservasiItem,
  ObservasiLogItem,
  ResepObatItem,
  WbpItem,
} from '../src/types';

const sampleWbp: WbpItem = {
  id: 'wbp-mr-1',
  no: 1,
  nik: '5205010101900001',
  no_reg_instansi: 'BI-100/2026',
  nama: 'Ahmad Dompu',
  jenis_kelamin: 'Laki-laki',
  tempat_lahir: 'Dompu',
  tanggal_lahir: '01/01/1990',
  alamat: 'Kelurahan Bali, Dompu',
  pekerjaan: 'Petani',
  jenis_kejahatan: 'Pidana Umum',
  kategori: 'Narapidana',
  lama_pidana: '2 Tahun',
  tanggal_masuk: '01/01/2025',
  tgl_ekspirasi: '01/01/2027',
  blok: 'Blok Atas',
  kamar: 'A1',
  kamar_sidb: 'A1',
  status_data: 'Aktif',
  batch_bpjs: 'Juli 2026',
  status_skrining: 'Sudah',
  kendala_bpjs: '',
  dasar_pbi: 'SK',
};

const sampleVisits: CalculatedKunjungan[] = [
  {
    id: 'k-dec',
    tanggal: '12/12/2026',
    jam_kunjungan: '09:15',
    wbp_id: 'wbp-mr-1',
    nama: 'Ahmad Dompu',
    nik: '5205010101900001',
    kamar: 'A1',
    keluhan1: 'Batuk berdahak',
    penyakit1: 'ISPA',
    icd10_1: 'J06.9',
    jenis1: 'Menular',
    keluhan2: '',
    penyakit2: '',
    icd10_2: '',
    keluhan3: '',
    penyakit3: '',
    icd10_3: '',
    terapi: 'Ambroxol 3x1',
    status_wbp: 'Aktif',
    batch_bpjs: 'Juli 2026',
    is_duplicate: false,
    is_frequent: false,
    dibuat_pada: '2026-12-12T01:15:00.000Z',
  },
  {
    id: 'k-nov',
    tanggal: '18/11/2026',
    jam_kunjungan: '10:30',
    wbp_id: 'wbp-mr-1',
    nama: 'Ahmad Dompu',
    nik: '5205010101900001',
    kamar: 'A1',
    keluhan1: 'Nyeri ulu hati',
    penyakit1: 'GERD',
    icd10_1: 'K21.9',
    jenis1: 'Tidak Menular',
    keluhan2: '',
    penyakit2: '',
    icd10_2: '',
    keluhan3: '',
    penyakit3: '',
    icd10_3: '',
    terapi: 'Antasida 3x1',
    status_wbp: 'Aktif',
    batch_bpjs: 'Juli 2026',
    is_duplicate: false,
    is_frequent: false,
    dibuat_pada: '2026-11-18T02:30:00.000Z',
  },
  {
    id: 'k-oct',
    tanggal: '05/10/2026',
    jam_kunjungan: '08:00',
    wbp_id: 'wbp-mr-1',
    nama: 'Ahmad Dompu',
    nik: '5205010101900001',
    kamar: 'A1',
    keluhan1: 'Demam',
    penyakit1: 'FLU',
    icd10_1: 'J11',
    jenis1: 'Menular',
    keluhan2: '',
    penyakit2: '',
    icd10_2: '',
    keluhan3: '',
    penyakit3: '',
    icd10_3: '',
    terapi: 'Paracetamol',
    status_wbp: 'Aktif',
    batch_bpjs: 'Juli 2026',
    is_duplicate: false,
    is_frequent: false,
    dibuat_pada: '2026-10-05T00:00:00.000Z',
  },
];

const sampleObservasi: ObservasiItem[] = [
  {
    id: 'obs-nov',
    wbp_id: 'wbp-mr-1',
    kunjungan_id: 'k-nov',
    nama: 'Ahmad Dompu',
    nik: '5205010101900001',
    kamar: 'A1',
    tanggal_mulai: '18/11/2026',
    jam_mulai: '10:40',
    alasan_observasi: 'Nyeri ulu hati berat',
    diagnosa_awal: 'GERD',
    status: 'selesai',
    tanggal_selesai: '19/11/2026',
    jam_selesai: '08:00',
    hasil_akhir: 'Membaik',
    dibuat_pada: '2026-11-18T02:40:00.000Z',
    diubah_pada: '2026-11-19T00:00:00.000Z',
  },
  {
    id: 'obs-dec',
    wbp_id: 'wbp-mr-1',
    kunjungan_id: 'k-dec',
    nama: 'Ahmad Dompu',
    nik: '5205010101900001',
    kamar: 'A1',
    tanggal_mulai: '12/12/2026',
    jam_mulai: '09:30',
    alasan_observasi: 'Sesak ringan & batuk',
    diagnosa_awal: 'ISPA',
    status: 'aktif',
    dibuat_pada: '2026-12-12T01:30:00.000Z',
    diubah_pada: '2026-12-12T01:30:00.000Z',
  },
];

const sampleLogs: ObservasiLogItem[] = [
  {
    id: 'log-nov-1',
    observasi_id: 'obs-nov',
    tanggal: '18/11/2026',
    jam: '11:00',
    tekanan_darah: '120/80',
    suhu: 36.7,
    keluhan: 'Mual berkurang',
    petugas: 'Perawat Budi',
    dibuat_pada: '2026-11-18T03:00:00.000Z',
  },
  {
    id: 'log-dec-1',
    observasi_id: 'obs-dec',
    tanggal: '12/12/2026',
    jam: '10:00',
    tekanan_darah: '110/70',
    suhu: 37.8,
    spo2: 97,
    keluhan: 'Batuk',
    petugas: 'Perawat Siti',
    dibuat_pada: '2026-12-12T02:00:00.000Z',
  },
];

describe('medicalRecordReport - Filter Periode & Ekspor F4', () => {
  it('mode default Semua menampilkan seluruh kunjungan, observasi, dan ringkasan diagnosa', () => {
    const resolved = resolveMedicalRecordPeriodBounds({ mode: 'all' });
    assert.equal(resolved.label, 'Periode: Semua Riwayat Kunjungan');

    const visits = filterVisitsByPeriod(sampleVisits, resolved);
    const obs = filterObservasiByPeriod(sampleObservasi, sampleLogs, resolved);
    const diag = summarizeMedicalRecordDiagnoses(visits);

    assert.equal(visits.length, 3);
    assert.equal(obs.length, 2);
    assert.equal(diag.sortedIllnesses.length, 3);
    assert.deepEqual(diag.contagiousIllnesses.sort(), ['FLU', 'ISPA']);
  });

  it('mode Per Bulan menyaring kunjungan, observasi, dan diagnosa khusus bulan terpilih', () => {
    const resolved = resolveMedicalRecordPeriodBounds({
      mode: 'month',
      month: 11,
      year: 2026,
    });
    assert.equal(resolved.label, 'Periode: Bulan November 2026');

    const visits = filterVisitsByPeriod(sampleVisits, resolved);
    const obs = filterObservasiByPeriod(sampleObservasi, sampleLogs, resolved);
    const diag = summarizeMedicalRecordDiagnoses(visits);

    assert.equal(visits.length, 1);
    assert.equal(visits[0].id, 'k-nov');
    assert.equal(obs.length, 1);
    assert.equal(obs[0].observasi.id, 'obs-nov');
    assert.equal(obs[0].logs.length, 1);
    assert.equal(diag.sortedIllnesses.length, 1);
    assert.equal(diag.sortedIllnesses[0].penyakit, 'GERD');
    assert.equal(diag.contagiousIllnesses.length, 0);
  });

  it('mode Rentang Tanggal custom menormalkan tanggal terbalik dan menyaring semua bagian', () => {
    const resolved = resolveMedicalRecordPeriodBounds({
      mode: 'custom',
      startDate: '2026-12-15',
      endDate: '2026-11-01',
    });
    assert.equal(resolved.startIso, '2026-11-01');
    assert.equal(resolved.endIso, '2026-12-15');

    const visits = filterVisitsByPeriod(sampleVisits, resolved);
    const obs = filterObservasiByPeriod(sampleObservasi, sampleLogs, resolved);
    const diag = summarizeMedicalRecordDiagnoses(visits);

    assert.deepEqual(visits.map((v) => v.id), ['k-dec', 'k-nov']);
    assert.equal(obs.length, 2);
    assert.deepEqual(diag.contagiousIllnesses, ['ISPA']);
  });

  it('membangun opsi laporan Rekam Medis berukuran F4 dengan tabel rapi & Word (.docx) F4', async () => {
    const resolved = resolveMedicalRecordPeriodBounds({ mode: 'all' });
    const visits = filterVisitsByPeriod(sampleVisits, resolved);
    const obs = filterObservasiByPeriod(sampleObservasi, sampleLogs, resolved);
    const diag = summarizeMedicalRecordDiagnoses(visits);

    const resepMap = new Map<string, ResepObatItem[]>([
      [
        'k-dec',
        [
          {
            id: 'r-1',
            kunjungan_id: 'k-dec',
            obat_id: 'o-1',
            obat_nama: 'Ambroxol 30mg',
            jumlah_diberikan: 10,
            satuan_pemberian: 'tablet',
            potong_stok: true,
            aturan_pakai: '3x1 sesudah makan',
          },
        ],
      ],
    ]);

    const options = buildMedicalRecordReportOptions({
      wbp: sampleWbp,
      visits,
      observasiEntries: obs,
      diagnosisSummary: diag.sortedIllnesses,
      contagiousIllnesses: diag.contagiousIllnesses,
      resolvedPeriod: resolved,
      getResepByKunjunganId: (id) => resepMap.get(id) || [],
      masterObatMap: new Map<string, MasterObatItem>(),
      dokterDefault: 'dr. Test Dompu',
    });

    assert.equal(options.paperSize, 'f4');
    assert.equal(options.orientation, 'portrait');
    assert.equal(options.signature?.showLeft, true);
    assert.equal(options.tables.length, 3);
    assert.equal(options.tables[0].rows.length, 3);
    assert.ok(String(options.tables[0].rows[0][4]).includes('Ambroxol 30mg (10 tablet, 3x1 sesudah makan)'));

    const docxBlob = await buildWordReportBlob(options, null);
    const zip = new PizZip(new Uint8Array(await docxBlob.arrayBuffer()));
    const documentXml = zip.file('word/document.xml')?.asText() || '';

    assert.ok(documentXml.includes('KEMENTERIAN IMIGRASI DAN PEMASYARAKATAN RI'));
    assert.ok(documentXml.includes('Jl. Achmad Yani Km. 8 Dompu'));
    assert.ok(documentXml.includes('w:w="12190" w:h="18709"'));
    assert.ok(documentXml.includes('Ahmad Dompu'));
    assert.ok(documentXml.includes('Kepala Lembaga Pemasyarakatan Kelas IIB Dompu'));
  });
});
