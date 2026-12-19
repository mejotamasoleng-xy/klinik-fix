/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildKamtibBackupSheets,
  normalizeParsedKamtibBackup,
} from '../src/lib/kamtibBackupUtils.ts';
import {
  buildComprehensiveBackupWorkbook,
  parseComprehensiveExcelWorkbook,
} from '../src/lib/excelExport.ts';

describe('Kamtib full backup & restore utils', () => {
  it('builds sheets and parses payload losslessly while normalizing lama_pidana and kamar', () => {
    const sample = {
      version: 'kamtib-1.0',
      portal: 'kamtib' as const,
      app_name: 'Keamanan dan Ketertiban Lapas Kelas IIB Dompu',
      exported_at: '2026-12-19T00:00:00.000Z',
      wbp: [
        {
          id: 'wbp-1',
          no: 1,
          nik: '5205010101900001',
          no_reg_instansi: 'BI.01/2026',
          nama: 'BUDI SANTOSO',
          jenis_kelamin: 'Laki-laki' as const,
          tempat_lahir: 'Dompu',
          tanggal_lahir: '01/01/1990',
          alamat: 'Dompu',
          pekerjaan: 'Swasta',
          jenis_kejahatan: 'Pencurian',
          kategori: 'Narapidana',
          lama_pidana: '2 tahun 6 bulan',
          tanggal_masuk: '01/02/2026',
          tgl_ekspirasi: '01/08/2028',
          blok: 'Blok Atas',
          kamar: 'kamar 11',
          kamar_sidb: '11',
          lokasi_sel: '',
          status_data: 'Aktif',
          perlu_dicek: false,
          status_arsip: 'aktif' as const,
          alasan_arsip: '' as const,
          tanggal_arsip: '',
          catatan_arsip: '',
          kamar_sejak: '2026-12-01T00:00:00.000Z',
          catatan_kamar_11: 'Menunggu assesmen',
          catatan_kamar_11_pada: '15/12/2026 09:00',
          catatan_kamar_11_oleh: 'kamtib',
          sumber_update: 'SIDB Kamtib',
          terakhir_diperbarui: '2026-12-15T01:00:00.000Z',
          dibuat_pada: '2026-12-01T00:00:00.000Z',
        },
        {
          id: 'wbp-2',
          no: 2,
          nik: '5205010101900002',
          no_reg_instansi: '',
          nama: 'ANDI WIJAYA',
          jenis_kelamin: 'Laki-laki' as const,
          tempat_lahir: '',
          tanggal_lahir: '',
          alamat: '',
          pekerjaan: '',
          jenis_kejahatan: '',
          kategori: 'Narapidana',
          lama_pidana: '0 Thn 0 Bln',
          tanggal_masuk: '',
          tgl_ekspirasi: '',
          blok: 'Blok Bawah',
          kamar: '5',
          kamar_sidb: '5',
          lokasi_sel: '',
          status_data: 'Aktif',
          perlu_dicek: false,
          status_arsip: 'arsip' as const,
          alasan_arsip: 'Bebas' as const,
          tanggal_arsip: '10/12/2026',
          catatan_arsip: 'SK Bebas',
          kamar_sejak: '',
          sumber_update: '',
          terakhir_diperbarui: '',
          dibuat_pada: '',
        },
      ],
      riwayat_pindah_kamar: [
        {
          id: 'rmv-1',
          wbp_id: 'wbp-1',
          nama_wbp: 'BUDI SANTOSO',
          nik: '5205010101900001',
          blok_lama: 'Blok Bawah',
          kamar_lama: '7',
          blok_baru: 'Blok Atas',
          kamar_baru: '11',
          sumber: 'manual' as const,
          catatan: 'Pindah sementara',
          petugas: 'kamtib',
          tanggal: '01/12/2026',
          jam: '08:00',
          waktu: '2026-12-01T00:00:00.000Z',
        },
      ],
      pelanggaran_wbp: [
        {
          id: 'pel-1',
          wbp_id: 'wbp-1',
          nama_wbp: 'BUDI SANTOSO',
          nik: '5205010101900001',
          tanggal: '12/12/2026',
          keterangan: 'Terlambat apel pagi',
          petugas: 'kamtib',
          dibuat_pada: '2026-12-12T01:00:00.000Z',
          diubah_pada: '',
        },
      ],
      sidb_history: [
        {
          id: 'sidb-1',
          tanggal: '2026-12-01T00:00:00.000Z',
          nama_file: 'SIDB.xlsx',
          total_baris: 500,
          wbp_baru: 5,
          wbp_diperbarui: 495,
          wbp_ditandai_cek: 0,
        },
      ],
    };

    const sheets = buildKamtibBackupSheets(sample);
    assert.equal(sheets.wbpRows.length, 2);
    assert.equal(sheets.wbpRows[0]['Lama Pidana'], '2 Thn 6 Bln');
    assert.equal(sheets.wbpRows[1]['Lama Pidana'], '');
    assert.equal(sheets.wbpRows[0]['Kamar'], 'KAMAR 11');
    assert.equal(sheets.wbpRows[0]['Catatan Kamar 11'], 'Menunggu assesmen');
    assert.equal(sheets.violationRows.length, 1);
    assert.equal(sheets.roomLogRows.length, 1);
    assert.equal(sheets.sidbRows.length, 1);

    const parsed = normalizeParsedKamtibBackup(sample);
    assert.equal(parsed.summary.wbpTotal, 2);
    assert.equal(parsed.summary.wbpAktif, 1);
    assert.equal(parsed.summary.wbpArsip, 1);
    assert.equal(parsed.summary.roomLogs, 1);
    assert.equal(parsed.summary.violations, 1);
    assert.equal(parsed.summary.sidbHistory, 1);
    assert.equal(parsed.payload.wbp[0].lama_pidana, '2 Thn 6 Bln');
    assert.equal(parsed.payload.wbp[1].lama_pidana, '');
  });

  it('rejects non-Kamtib JSON cleanly', () => {
    assert.throws(() => normalizeParsedKamtibBackup({ foo: 'bar' }));
    assert.throws(() => normalizeParsedKamtibBackup(null));
  });
});

describe('Klinik comprehensive Excel backup & backward compatibility', () => {
  it('round-trips archive fields, kamar_sejak, catatan_kamar_11, lama_pidana, and RIWAYAT_PINDAH_KAMAR', () => {
    const wb = buildComprehensiveBackupWorkbook({
      version: '2.2',
      exported_at: '2026-12-19T00:00:00.000Z',
      wbp: [
        {
          id: 'w-1',
          no: 1,
          nik: '5205010101900099',
          nama: 'CITRA TEST',
          jenis_kelamin: 'Perempuan',
          lama_pidana: '3 tahun 4 bulan',
          blok: 'Blok Atas',
          kamar: '11',
          kamar_sidb: '11',
          batch_bpjs: 'Batch 1',
          status_arsip: 'arsip',
          alasan_arsip: 'Pindah',
          tanggal_arsip: '18/12/2026',
          catatan_arsip: 'Pindah Lapas',
          kamar_sejak: '2026-12-01T00:00:00.000Z',
          catatan_kamar_11: 'Observasi penempatan',
          catatan_kamar_11_pada: '10/12/2026 08:00',
          catatan_kamar_11_oleh: 'kamtib',
        } as any,
      ],
      kunjungan: [],
      referensi: [],
      penyakit: [],
      pengaturan: { batches: [] },
      sidb_history: [],
      audit_logs: [],
      riwayat_pindah_kamar: [
        {
          id: 'log-1',
          wbp_id: 'w-1',
          nama_wbp: 'CITRA TEST',
          nik: '5205010101900099',
          blok_lama: 'Blok Bawah',
          kamar_lama: '1',
          blok_baru: 'Blok Atas',
          kamar_baru: '11',
          sumber: 'manual',
          catatan: 'Tes pindah',
          petugas: 'kamtib',
          tanggal: '01/12/2026',
          jam: '10:00',
          waktu: '2026-12-01T02:00:00.000Z',
        },
      ],
    });

    assert.ok(wb.Sheets['RIWAYAT_PINDAH_KAMAR'], 'RIWAYAT_PINDAH_KAMAR sheet must exist');
    const parsed = parseComprehensiveExcelWorkbook(wb);
    assert.equal(parsed.wbp.length, 1);
    assert.equal(parsed.wbp[0].lama_pidana, '3 Thn 4 Bln');
    assert.equal(parsed.wbp[0].status_arsip, 'arsip');
    assert.equal(parsed.wbp[0].alasan_arsip, 'Pindah');
    assert.equal(parsed.wbp[0].catatan_arsip, 'Pindah Lapas');
    assert.equal(parsed.wbp[0].catatan_kamar_11, 'Observasi penempatan');
    assert.equal(parsed.riwayat_pindah_kamar.length, 1);
    assert.equal(parsed.riwayat_pindah_kamar[0].wbp_id, 'w-1');
  });

  it('remains backward compatible with old v2.1 Excel backups lacking archive/k11/room log sheets', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { Bagian: 'Versi Cadangan', Keterangan: '2.1', Jumlah_Data: '' },
      ]),
      'RINGKASAN_BACKUP'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        {
          No: 1,
          ID: 'old-1',
          Nama: 'LEGACY WBP',
          'Lama Pidana': '1 tahun 0 bulan',
          Kamar: '3',
        },
      ]),
      'DATA_WBP'
    );

    const parsed = parseComprehensiveExcelWorkbook(wb);
    assert.equal(parsed.wbp.length, 1);
    assert.equal(parsed.wbp[0].lama_pidana, '1 Thn');
    assert.equal(parsed.wbp[0].status_arsip, 'aktif');
    assert.equal(parsed.wbp[0].catatan_kamar_11, undefined);
    assert.equal(parsed.riwayat_pindah_kamar, undefined);
  });
});

describe('Klinik settings, DailyInput room lock, SIDB & cascade integrity', () => {
  it('updatePenyakit cascades rename and jenis changes to referensiList', async () => {
    const { DataStore } = await import('../src/lib/storage.ts');
    const ds = new DataStore();
    ds.addPenyakit({ kategori: 'UMUM', penyakit: 'ISPA Lama', jenis: 'Tidak Menular', urutan: 1 });
    const p = ds.getPenyakit().find((x) => x.penyakit === 'ISPA Lama');
    assert.ok(p);

    ds.addReferensi({
      keluhan: 'Batuk kering',
      masuk_penyakit: 'ISPA Lama',
      catatan: '',
      kode_icd10: 'J06.9',
      nama_icd10: 'Acute upper respiratory infection',
      jenis: 'Tidak Menular',
    });

    ds.updatePenyakit(p.id, { penyakit: 'ISPA Akut', jenis: 'Menular' });
    const updatedRef = ds.getReferensi().find((r) => r.keluhan === 'Batuk kering');
    assert.ok(updatedRef);
    assert.equal(updatedRef.masuk_penyakit, 'ISPA Akut');
    assert.equal(updatedRef.jenis, 'Menular');
  });

  it('addKunjungan and updateKunjungan do not mutate master WBP kamar or blok', async () => {
    const { DataStore } = await import('../src/lib/storage.ts');
    const ds = new DataStore();
    await ds.bulkImportWbp(
      [
        {
          id: 'wbp-lock-1',
          no: 1,
          nik: '5205010101900111',
          no_reg_instansi: 'BI-111',
          nama: 'Pasien Tetap',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '01/01/1990',
          alamat: 'Dompu',
          pekerjaan: 'Swasta',
          jenis_kejahatan: 'Pidana Umum',
          kategori: 'Narapidana',
          lama_pidana: '1 Thn',
          tanggal_masuk: '01/01/2026',
          tgl_ekspirasi: '01/01/2027',
          blok: 'Blok Bawah',
          kamar: '3',
          kamar_sidb: '3',
          status_data: 'Aktif',
          batch_bpjs: 'Belum masuk batch',
          status_skrining: '',
          kendala_bpjs: '',
          dasar_pbi: '',
          sumber_update: 'SIDB',
          terakhir_diperbarui: '2099-01-01T00:00:00.000Z',
        },
      ],
      true
    );

    const k = ds.addKunjungan({
      tanggal: '19/12/2026',
      wbp_id: 'wbp-lock-1',
      nama: 'Pasien Tetap',
      kamar: '14',
      keluhan1: 'Pusing',
      keluhan2: '',
      keluhan3: '',
      terapi: 'Paracetamol',
    });

    assert.equal(ds.getWbpById('wbp-lock-1')?.kamar, '3');
    assert.equal(ds.getWbpById('wbp-lock-1')?.blok, 'Blok Bawah');
    assert.equal((ds as any).wbpList.find((w: any) => w.id === 'wbp-lock-1')?.kamar, '3');

    ds.updateKunjungan(k.id, { kamar: 'TAMPING', keluhan1: 'Demam' });
    assert.equal(ds.getWbpById('wbp-lock-1')?.kamar, '3');
    assert.equal(ds.getWbpById('wbp-lock-1')?.blok, 'Blok Bawah');
    assert.equal((ds as any).wbpList.find((w: any) => w.id === 'wbp-lock-1')?.kamar, '3');
  });

  it('applySidbUpdates offline assigns new WBP to Kamar 11, combines lama_pidana, and archives missing active WBP', async () => {
    const { DataStore } = await import('../src/lib/storage.ts');
    const ds = new DataStore();
    await ds.bulkImportWbp(
      [
        {
          id: 'wbp-stay-1',
          no: 1,
          nik: '5205010101900222',
          no_reg_instansi: 'BI-222',
          nama: 'WBP Bertahan',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '01/01/1990',
          alamat: 'Dompu',
          pekerjaan: 'Petani',
          jenis_kejahatan: 'Pidana Umum',
          kategori: 'Narapidana',
          lama_pidana: '2 Thn',
          tanggal_masuk: '01/01/2026',
          tgl_ekspirasi: '01/01/2028',
          blok: 'Blok Bawah',
          kamar: '4',
          kamar_sidb: '4',
          status_data: 'Aktif',
          batch_bpjs: 'Batch 1',
          status_skrining: '',
          kendala_bpjs: '',
          dasar_pbi: '',
        },
        {
          id: 'wbp-miss-1',
          no: 2,
          nik: '5205010101900333',
          no_reg_instansi: 'BI-333',
          nama: 'WBP Bebas',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '01/01/1991',
          alamat: 'Dompu',
          pekerjaan: 'Nelayan',
          jenis_kejahatan: 'Pidana Umum',
          kategori: 'Narapidana',
          lama_pidana: '1 Thn',
          tanggal_masuk: '01/01/2025',
          tgl_ekspirasi: '01/01/2026',
          blok: 'Blok Atas',
          kamar: '9',
          kamar_sidb: '9',
          status_data: 'Aktif',
          batch_bpjs: 'Belum masuk batch',
          status_skrining: '',
          kendala_bpjs: '',
          dasar_pbi: '',
        },
      ],
      true
    );

    const stayWbp = ds.getWbpById('wbp-stay-1')!;
    const res = await ds.applySidbUpdates({
      newWbp: [
        {
          ...stayWbp,
          id: 'wbp-new-11',
          nama: 'WBP Baru SIDB',
          nik: '5205010101900444',
          kamar: '5',
          kamar_sidb: '5',
          blok: 'Blok Bawah',
          lama_pidana: '3 tahun 6 bulan',
        },
      ],
      updatedWbp: [{ ...stayWbp, lama_pidana: '2 tahun 3 bulan' }],
      missingIds: ['wbp-miss-1'],
      history: {
        tanggal: '2026-12-19T00:00:00.000Z',
        nama_file: 'SIDB_Klinik_Test.xlsx',
        total_baris: 2,
        wbp_baru: 1,
        wbp_diperbarui: 1,
        wbp_ditandai_cek: 1,
      },
    });

    assert.equal(res.added, 1);
    assert.equal(res.updated, 1);
    assert.equal(res.archived, 1);

    const created = ds.getWbpById('wbp-new-11');
    assert.ok(created);
    assert.equal(created.kamar, '11');
    assert.equal(created.blok, 'Blok Atas');
    assert.equal(created.lama_pidana, '3 Thn 6 Bln');

    const missing = ds.getWbpById('wbp-miss-1');
    assert.ok(missing, 'Missing WBP must be archived, not deleted');
    assert.equal(missing.status_arsip, 'arsip');
    assert.equal(missing.alasan_arsip, 'Bebas');
    assert.equal(ds.getWbpList().some((w) => w.id === 'wbp-miss-1'), false);
  });

  it('bulkImportMasterObat with replaceAll=true clears stokMutasiList', async () => {
    const { DataStore } = await import('../src/lib/storage.ts');
    const ds = new DataStore();
    await ds.bulkImportMasterObat(
      [
        {
          nama: 'Obat Lama',
          kekuatan: '500mg',
          satuan_terkecil: 'tablet',
          isi_per_kotak: 100,
          isi_per_strip: 10,
          stok_saat_ini: 50,
          stok_minimum: 10,
          aktif: true,
        },
      ],
      true
    );
    const oldObat = ds.getMasterObatList()[0];
    await ds.catatStokMasuk({
      obat_id: oldObat.id,
      jumlah: 25,
      satuan_mode: 'satuan',
      tanggal: '19/12/2026',
      keterangan: 'Uji mutasi',
    });
    assert.ok(ds.getStokMutasiList().length > 0);

    await ds.bulkImportMasterObat(
      [
        {
          nama: 'Obat Baru',
          kekuatan: '250mg',
          satuan_terkecil: 'kapsul',
          isi_per_kotak: 50,
          isi_per_strip: 10,
          stok_saat_ini: 100,
          stok_minimum: 5,
          aktif: true,
        },
      ],
      true
    );

    assert.equal(ds.getMasterObatList().length, 1);
    assert.equal(ds.getMasterObatList()[0].nama, 'Obat Baru');
    assert.equal(ds.getStokMutasiList().length, 0);
  });
});

describe('v2.3 unified full-system backup & restore', () => {
  it('creates a 16-sheet Excel workbook and round-trips BATCH_BPJS, PELANGGARAN_WBP, observasi dihapus, and kamtib_signature_defaults', () => {
    const wb = buildComprehensiveBackupWorkbook({
      version: '2.3',
      exported_at: '2026-12-19T08:00:00.000Z',
      wbp: [
        {
          id: 'wbp-v23-1',
          no: 1,
          nik: '5205010101900555',
          nama: 'DEDI TEST',
          jenis_kelamin: 'Laki-laki',
          blok: 'Blok Atas',
          kamar: '11',
          kamar_sidb: '11',
          batch_bpjs: 'Batch 1',
        } as any,
      ],
      kunjungan: [],
      referensi: [],
      penyakit: [],
      master_obat: [],
      resep_obat: [],
      stok_obat_mutasi: [],
      observasi: [
        {
          id: 'obs-akt-1',
          wbp_id: 'wbp-v23-1',
          nama: 'DEDI TEST',
          kamar: '11',
          status: 'aktif',
          dihapus: false,
        },
        {
          id: 'obs-del-1',
          wbp_id: 'wbp-v23-1',
          nama: 'DEDI TEST',
          kamar: '11',
          status: 'selesai',
          dihapus: true,
        },
      ],
      observasi_logs: [],
      pengaturan: {
        batches: [
          { nama: 'Batch 1', warna: 'teal', keterangan: 'Prioritas 2026' },
          { nama: 'Batch 2', warna: 'amber', keterangan: 'Gelombang lanjutan' },
        ],
      },
      sidb_history: [],
      audit_logs: [],
      riwayat_pindah_kamar: [],
      pelanggaran_wbp: [
        {
          id: 'pel-v23-1',
          wbp_id: 'wbp-v23-1',
          nama_wbp: 'DEDI TEST',
          nik: '5205010101900555',
          tanggal: '19/12/2026',
          keterangan: 'Tidak hadir apel malam',
          petugas: 'kamtib',
          dibuat_pada: '2026-12-19T12:00:00.000Z',
          diubah_pada: '',
        },
      ],
      preferences: {
        theme: 'dark',
        signature_defaults: { kota: 'Dompu', pejabat: 'Kepala Klinik' },
        kamtib_signature_defaults: { kota: 'Dompu', pejabat: 'Kepala KPLP' },
        laporan_fields: { judul: 'Laporan Bulanan' },
      },
    });

    assert.equal(wb.SheetNames.length, 16, `Expected 16 sheets, got ${wb.SheetNames.length}: ${wb.SheetNames.join(', ')}`);
    assert.ok(wb.Sheets['BATCH_BPJS'], 'BATCH_BPJS sheet must exist');
    assert.ok(wb.Sheets['PELANGGARAN_WBP'], 'PELANGGARAN_WBP sheet must exist');
    assert.ok(wb.Sheets['RIWAYAT_PINDAH_KAMAR'], 'RIWAYAT_PINDAH_KAMAR sheet must exist');

    const parsed = parseComprehensiveExcelWorkbook(wb);
    const customBatch1 = parsed.pengaturan.batches.find((b: any) => b.nama === 'Batch 1');
    const customBatch2 = parsed.pengaturan.batches.find((b: any) => b.nama === 'Batch 2');
    assert.ok(customBatch1, 'Batch 1 must survive round-trip');
    assert.ok(customBatch2, 'Batch 2 must survive round-trip');
    assert.equal(customBatch1.warna, 'teal');
    assert.equal(customBatch1.keterangan, 'Prioritas 2026');
    assert.equal(customBatch2.warna, 'amber');
    assert.equal(parsed.pelanggaran_wbp.length, 1);
    assert.equal(parsed.pelanggaran_wbp[0].keterangan, 'Tidak hadir apel malam');
    assert.equal(parsed.observasi.length, 2);
    assert.equal(parsed.observasi.filter((o: any) => o.dihapus).length, 1);
    assert.deepEqual(parsed.preferences.kamtib_signature_defaults, { kota: 'Dompu', pejabat: 'Kepala KPLP' });
    assert.deepEqual(parsed.preferences.signature_defaults, { kota: 'Dompu', pejabat: 'Kepala Klinik' });
  });

  it('chunks and reassembles JSON settings exceeding 30,000 chars without truncation in Excel', () => {
    const largeValue = 'X'.repeat(65000);
    const largeLaporanFields = {
      judul: 'Laporan Panjang',
      catatan_panjang: largeValue,
    };

    const wb = buildComprehensiveBackupWorkbook({
      version: '2.3',
      exported_at: '2026-12-19T08:00:00.000Z',
      wbp: [],
      kunjungan: [],
      referensi: [],
      penyakit: [],
      pengaturan: { batches: [] },
      sidb_history: [],
      audit_logs: [],
      preferences: {
        theme: 'light',
        laporan_fields: largeLaporanFields,
      },
    });

    const settingsRows = XLSX.utils.sheet_to_json<any>(wb.Sheets['PENGATURAN_SISTEM'], { defval: '' });
    assert.ok(
      settingsRows.some((r) => r.Kunci === 'laporan_fields_json__parts'),
      'Expected chunk metadata row for laporan_fields_json'
    );
    const part1 = settingsRows.find((r) => r.Kunci === 'laporan_fields_json__part_1');
    assert.ok(part1 && String(part1.Nilai).length <= 30000);

    const parsed = parseComprehensiveExcelWorkbook(wb);
    assert.deepEqual(parsed.preferences.laporan_fields, largeLaporanFields);
    assert.equal(parsed.preferences.laporan_fields.catatan_panjang.length, 65000);
  });

  it('keeps backward compatibility when v2.2 Excel lacks BATCH_BPJS, PELANGGARAN_WBP, and kamtib_signature_defaults', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([{ Bagian: 'Versi Cadangan', Keterangan: '2.2', Jumlah_Data: '' }]),
      'RINGKASAN_BACKUP'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([{ No: 1, ID: 'legacy-w', Nama: 'WBP LAMA' }]),
      'DATA_WBP'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { Kunci: 'batch_1', Nilai: 'Batch Lama (#3B82F6)' },
      ]),
      'PENGATURAN_SISTEM'
    );

    const parsed = parseComprehensiveExcelWorkbook(wb);
    assert.equal(parsed.pelanggaran_wbp, undefined);
    assert.equal(parsed.preferences?.kamtib_signature_defaults, undefined);
    assert.ok(parsed.pengaturan.batches.some((b: any) => b.nama === 'Batch Lama' && b.warna === '#3B82F6'));
  });

  it('normalizeParsedKamtibBackup preserves preferences.kamtib_signature_defaults and flags summary', () => {
    const parsed = normalizeParsedKamtibBackup({
      version: 'kamtib-1.0',
      portal: 'kamtib',
      wbp: [],
      riwayat_pindah_kamar: [],
      pelanggaran_wbp: [],
      sidb_history: [],
      preferences: {
        kamtib_signature_defaults: {
          kota: 'Dompu',
          pejabat_nama: 'Petugas Kamtib',
        },
      },
    });

    assert.equal(parsed.summary.hasSignatureDefaults, true);
    assert.deepEqual(parsed.payload.preferences?.kamtib_signature_defaults, {
      kota: 'Dompu',
      pejabat_nama: 'Petugas Kamtib',
    });
  });
});


