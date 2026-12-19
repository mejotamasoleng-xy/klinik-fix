import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import {
  BATCH_BELUM_MASUK,
  BATCH_TIDAK_MASUK,
  formatBatchNameWithYear,
  getBatchBadgeColor,
  isSystemBatchName,
  normalizeBatchBpjsName,
  normalizeBatchConfigs,
} from '../src/lib/batchBpjsUtils';
import {
  buildObservasiPatientReportOptions,
  buildObservasiRekapReportOptions,
  formatObservasiTtvCell,
} from '../src/lib/observasiReport';
import { buildWordReportBlob } from '../src/lib/wordReport';
import { DataStore } from '../src/lib/storage';
import type { MasterObatItem, ObservasiItem, ObservasiLogItem } from '../src/types';

describe('batchBpjsUtils - Dukungan Tahun & Migrasi Otomatis 2026', () => {
  it('memigrasikan nama bulan Juli-Desember lama ke format Bulan 2026 dan menjaga batch sistem tetap tanpa tahun', () => {
    assert.equal(normalizeBatchBpjsName('Juli'), 'Juli 2026');
    assert.equal(normalizeBatchBpjsName('agustus'), 'Agustus 2026');
    assert.equal(normalizeBatchBpjsName('September'), 'September 2026');
    assert.equal(normalizeBatchBpjsName('Oktober'), 'Oktober 2026');
    assert.equal(normalizeBatchBpjsName('November'), 'November 2026');
    assert.equal(normalizeBatchBpjsName('Desember'), 'Desember 2026');
    assert.equal(normalizeBatchBpjsName('Desember 2027'), 'Desember 2027');
    assert.equal(normalizeBatchBpjsName('Januari 2027'), 'Januari 2027');

    assert.equal(normalizeBatchBpjsName(BATCH_BELUM_MASUK), BATCH_BELUM_MASUK);
    assert.equal(normalizeBatchBpjsName(BATCH_TIDAK_MASUK), BATCH_TIDAK_MASUK);
    assert.equal(isSystemBatchName('Belum masuk batch'), true);
    assert.equal(isSystemBatchName('Tidak masuk batch'), true);
    assert.equal(isSystemBatchName('Juli 2026'), false);
  });

  it('memformat nama batch dengan tahun tanpa menggandakan tahun dan menormalisasi daftar konfigurasi batch', () => {
    assert.equal(formatBatchNameWithYear('Januari', 2027), 'Januari 2027');
    assert.equal(formatBatchNameWithYear('Januari 2026', 2027), 'Januari 2026');
    assert.equal(formatBatchNameWithYear('Batch Khusus', 2026), 'Batch Khusus 2026');
    assert.equal(formatBatchNameWithYear('Belum masuk batch', 2027), 'Belum masuk batch');

    const normalized = normalizeBatchConfigs([
      { nama: 'Juli', warna: '#E0E7FF' },
      { nama: 'Juli 2026', warna: '#DBEAFE' },
      { nama: 'Agustus', warna: '#DCFCE7' },
      { nama: 'Belum masuk batch', warna: '#F1F5F9' },
    ]);

    assert.deepEqual(normalized, [
      { nama: 'Juli 2026', warna: '#E0E7FF' },
      { nama: 'Agustus 2026', warna: '#DCFCE7' },
      { nama: 'Belum masuk batch', warna: '#F1F5F9' },
      {
        nama: 'Tidak masuk batch',
        warna: '#FFFFFF',
        keterangan: 'WBP tanpa pengalihan faskes / bermasalah',
      },
    ]);

    assert.equal(getBatchBadgeColor('Juli', normalized), '#E0E7FF');
    assert.equal(getBatchBadgeColor('Agustus 2026', normalized), '#DCFCE7');
  });

  it('DataStore menormalkan batch Juli-Desember otomatis pada WBP, pengaturan, dan backup', async () => {
    const ds = new DataStore();
    await ds.bulkImportWbp(
      [
        {
          id: 'wbp-b1',
          no: 1,
          nik: '5205010101900011',
          no_reg_instansi: 'REG-11',
          nama: 'Dedi Kurniawan',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '01/01/1990',
          alamat: 'Dompu',
          jenis_kejahatan: 'Pidana',
          kategori: 'Narapidana',
          blok: 'Blok A',
          kamar: 'A1',
          kamar_sidb: 'A1',
          status_data: 'Aktif',
          batch_bpjs: 'September',
        },
      ],
      true
    );

    assert.equal(ds.getWbpList()[0].batch_bpjs, 'September 2026');

    ds.updatePengaturan({
      batches: [
        { nama: 'Belum masuk batch', warna: '#F1F5F9' },
        { nama: 'Oktober', warna: '#FEF9C3' },
        { nama: 'Desember', warna: '#FCE7F3' },
      ],
    });
    assert.deepEqual(
      ds.getPengaturan().batches.map((b) => b.nama),
      ['Belum masuk batch', 'Oktober 2026', 'Desember 2026', 'Tidak masuk batch']
    );
  });
});

describe('observasiReport - Laporan Portrait IMIPAS, 1-Kolom TTV & Word (.docx)', () => {
  const obatMap = new Map<string, MasterObatItem>([
    [
      'ob-1',
      {
        id: 'ob-1',
        nama: 'Paracetamol',
        kekuatan: '500 mg',
        satuan_terkecil: 'tablet',
        isi_per_kotak: 100,
        isi_per_strip: 10,
        stok_saat_ini: 50,
        stok_minimum: 10,
        aktif: true,
      },
    ],
  ]);

  const sampleObs: ObservasiItem = {
    id: 'obs-rpt-1',
    wbp_id: 'wbp-1',
    nama: 'Samsul Bahri',
    nik: '5205010101920001',
    kamar: 'A-04',
    tanggal_mulai: '10/12/2026',
    jam_mulai: '08:00',
    alasan_observasi: 'Demam tinggi & lemas',
    diagnosa_awal: 'Febris',
    petugas_mulai: 'dr. Rina',
    status: 'aktif',
    dibuat_pada: '2026-12-10T00:00:00Z',
  };

  const sampleLogs: ObservasiLogItem[] = [
    {
      id: 'log-1',
      observasi_id: 'obs-rpt-1',
      tanggal: '10/12/2026',
      jam: '08:15',
      tekanan_darah: '110/70',
      suhu: 38.7,
      nadi: 98,
      pernapasan: 22,
      spo2: 97,
      keluhan: 'Menggigil',
      perkembangan: 'Kompres hangat & pantau per 2 jam',
      resep_items: [
        {
          id: 'r-1',
          kunjungan_id: 'log-1',
          obat_id: 'ob-1',
          jumlah_diberikan: 2,
          satuan_pemberian: 'tablet',
          aturan_pakai: 'K/P demam',
          potong_stok: true,
        },
      ],
      petugas: 'Perawat Budi',
      dibuat_pada: '2026-12-10T00:15:00Z',
    },
  ];

  it('menggabungkan TD, Suhu, Nadi, RR, SpO2 menjadi 1 sel TTV multi-baris yang ringkas', () => {
    const ttv = formatObservasiTtvCell(sampleLogs[0]);
    assert.equal(ttv, 'TD: 110/70 mmHg\nS: 38,7°C · N: 98 x/mnt\nRR: 22 x/mnt · SpO₂: 97%');
    assert.equal(formatObservasiTtvCell(null), '—');
  });

  it('menyusun konfigurasi laporan pasien & rekap Portrait dengan 1 kolom TTV, lebar A4 presisi, dan editor tanda tangan IMIPAS', async () => {
    const patientOpts = buildObservasiPatientReportOptions({
      obs: sampleObs,
      logs: sampleLogs,
      masterObatMap: obatMap,
      dokterDefault: 'dr. Rina',
      klinikName: 'Klinik Pratama Lapas Kelas IIB Dompu',
    });

    assert.equal(patientOpts.orientation, 'portrait');
    assert.deepEqual(patientOpts.tables[0].headers, [
      'No',
      'Waktu (WITA)',
      'TTV',
      'Keluhan & Perkembangan',
      'Pemakaian Obat',
      'Petugas',
    ]);
    const widthSum = Object.values(patientOpts.tables[0].columnWidths || {}).reduce(
      (a, b) => a + b,
      0
    );
    assert.equal(widthSum, 182);
    assert.equal(patientOpts.signature?.showLeft, true);
    assert.equal(patientOpts.signature?.rightName, 'dr. Rina');
    assert.match(String(patientOpts.tables[0].rows[0][2]), /TD: 110\/70 mmHg/);

    const rekapOpts = buildObservasiRekapReportOptions({
      items: [sampleObs],
      allLogs: sampleLogs,
      filterLabel: 'Sedang Dipantau',
      masterObatMap: obatMap,
      dokterDefault: 'dr. Rina',
    });
    assert.equal(rekapOpts.orientation, 'portrait');
    assert.deepEqual(rekapOpts.tables[0].headers, [
      'No',
      'Pasien & Kamar',
      'Status & Durasi',
      'TTV Terakhir',
      'Alasan / Diagnosa',
      'Hasil & Obat',
    ]);
    const rekapWidthSum = Object.values(rekapOpts.tables[0].columnWidths || {}).reduce(
      (a, b) => a + b,
      0
    );
    assert.equal(rekapWidthSum, 182);

    // Pastikan dokumen Word (.docx) valid terbentuk dengan Kop IMIPAS dan sel TTV gabungan
    const docxBlob = await buildWordReportBlob(patientOpts);
    const ab = await docxBlob.arrayBuffer();
    const zip = new PizZip(new Uint8Array(ab));
    const docXml = zip.file('word/document.xml')?.asText() || '';
    assert.match(docXml, /KEMENTERIAN IMIGRASI DAN PEMASYARAKATAN/i);
    assert.match(docXml, /LEMBAR PEMANTAUAN OBSERVASI PASIEN/);
    assert.match(docXml, /TD: 110\/70 mmHg/);
    assert.match(docXml, /Paracetamol 500 mg/);
  });
});

describe('DataStore clearAllKunjungan - Pemulihan Stok Obat & Pembersihan Observasi', () => {
  it('mengembalikan seluruh stok obat dari kunjungan maupun pemantauan observasi saat semua kunjungan dihapus', async () => {
    const ds = new DataStore();
    await ds.bulkImportWbp(
      [
        {
          id: 'wbp-clr-1',
          no: 1,
          nik: '5205010101900099',
          no_reg_instansi: 'REG-99',
          nama: 'Hendra Wijaya',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '01/01/1990',
          alamat: 'Dompu',
          jenis_kejahatan: 'Pidana',
          kategori: 'Narapidana',
          blok: 'Blok A',
          kamar: 'A2',
          kamar_sidb: 'A2',
          status_data: 'Aktif',
          batch_bpjs: 'Juli',
        },
      ],
      true
    );

    const obat = ds.saveMasterObat({
      nama: 'Amoxicillin Uji',
      kekuatan: '500 mg',
      satuan_terkecil: 'kaplet',
      isi_per_kotak: 100,
      isi_per_strip: 10,
      stok_saat_ini: 50,
      stok_minimum: 5,
      aktif: true,
    }).data;

    const visit = ds.addKunjungan({
      wbp_id: 'wbp-clr-1',
      nama: 'Hendra Wijaya',
      nik: '5205010101900099',
      kamar: 'A2',
      tanggal: '10/12/2026',
      jam_kunjungan: '09:00',
      keluhan1: 'Batuk',
    });
    ds.saveResepForKunjungan(visit.id, [
      {
        id: 'rk-clr-1',
        kunjungan_id: visit.id,
        obat_id: obat.id,
        jumlah_diberikan: 10,
        satuan_pemberian: 'kaplet',
        potong_stok: true,
      },
    ]);

    ds.startObservasi(
      {
        wbp_id: 'wbp-clr-1',
        kunjungan_id: visit.id,
        nama: 'Hendra Wijaya',
        tanggal_mulai: '10/12/2026',
        jam_mulai: '09:10',
        alasan_observasi: 'Pantau demam',
      },
      {
        resep_items: [
          {
            id: 'ro-clr-1',
            kunjungan_id: '',
            obat_id: obat.id,
            jumlah_diberikan: 5,
            satuan_pemberian: 'kaplet',
            potong_stok: true,
          },
        ],
      }
    );

    assert.equal(ds.getMasterObatById(obat.id)?.stok_saat_ini, 35);

    ds.clearAllKunjungan();
    assert.equal(ds.getMasterObatById(obat.id)?.stok_saat_ini, 50);
    assert.equal(ds.getObservasiList(true).length, 0);
    assert.equal(ds.getAllObservasiLogs().length, 0);
  });
});
