import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { DataStore, normalizeDateIndo, parseDate, parseIsoDateBounds } from '../src/lib/storage';
import {
  buildComprehensiveBackupWorkbook,
  parseComprehensiveExcelWorkbook,
} from '../src/lib/excelExport';

describe('Audit Logika End-to-End, Arsip Mutasi & Roundtrip Backup JSON/Excel', () => {
  it('updateKunjungan tidak mewarisi NIK lama saat WBP dilepas ke pasien manual, dan menjaga relasi saat ubah keluhan', async () => {
    const ds = new DataStore();
    await ds.bulkImportWbp(
      [
        {
          id: 'wbp-test-1',
          no: 1,
          nik: '5205010101900001',
          no_reg_instansi: 'BI-001',
          nama: 'Ahmad Dompu',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '01/01/1990',
          alamat: 'Dompu',
          pekerjaan: 'Petani',
          jenis_kejahatan: 'Pidana Umum',
          kategori: 'Narapidana',
          lama_pidana: '2 Tahun',
          tanggal_masuk: '01/01/2025',
          tgl_ekspirasi: '01/01/2027',
          blok: 'Blok A',
          kamar: 'A1',
          kamar_sidb: 'A1',
          status_data: 'Aktif',
          batch_bpjs: 'Belum masuk batch',
          status_skrining: '',
          kendala_bpjs: '',
          dasar_pbi: '',
        },
      ],
      true
    );

    const created = ds.addKunjungan({
      tanggal: '10/12/2026',
      jam_kunjungan: '09:15',
      wbp_id: 'wbp-test-1',
      nama: 'Ahmad Dompu',
      nik: '5205010101900001',
      kamar: 'A1',
      keluhan1: 'Batuk',
      keluhan2: '',
      keluhan3: '',
      terapi: 'Ambroxol',
    });
    assert.equal(created.wbp_id, 'wbp-test-1');
    assert.equal(created.nik, '5205010101900001');

    // Partial update: ubah keluhan saja -> wbp_id & nik tetap terjaga
    const partialUpdated = ds.updateKunjungan(created.id, { keluhan1: 'Demam' });
    assert.ok(partialUpdated);
    assert.equal(partialUpdated.wbp_id, 'wbp-test-1');
    assert.equal(partialUpdated.nik, '5205010101900001');

    // Unlink ke pasien manual tanpa menyebut NIK -> wbp_id & nik harus kosong, tidak re-link
    const manualUpdated = ds.updateKunjungan(created.id, {
      wbp_id: '',
      nama: 'Tamu Manual Klinik',
    });
    assert.ok(manualUpdated);
    assert.equal(manualUpdated.wbp_id, '');
    assert.equal(manualUpdated.nik, '');
    assert.equal(manualUpdated.nama, 'Tamu Manual Klinik');
  });

  it('hydrateArchiveYearCache menyimpan mutasi stok arsip tahunan dan getStokMutasiListForYears menggabungkan tanpa duplikasi', async () => {
    const ds = new DataStore();
    await ds.bulkImportMasterObat(
      [
        {
          nama: 'Paracetamol',
          kekuatan: '500mg',
          satuan_terkecil: 'tablet',
          isi_per_kotak: 100,
          isi_per_strip: 10,
          stok_saat_ini: 200,
          stok_minimum: 20,
          aktif: true,
          dibuat_pada: '2026-01-01T00:00:00.000Z',
        },
      ],
      true
    );
    const obatArsipId = ds.getMasterObatList()[0].id;

    ds.hydrateArchiveYearCache(
      2025,
      [],
      [],
      [
        {
          id: 'mut-2025-1',
          obat_id: obatArsipId,
          tipe: 'opname',
          jumlah_perubahan: -5,
          saldo_sebelum: 105,
          saldo_sesudah: 100,
          tanggal: '2025-12-20',
          keterangan: 'Opname tutup tahun 2025',
          arsip: true,
          arsip_tahun: 2025,
          dibuat_pada: '2025-12-20T08:00:00.000Z',
        },
      ]
    );

    const list2025 = ds.getStokMutasiListForYears([2025]);
    const archivedItem = list2025.find((m) => m.id === 'mut-2025-1');
    assert.ok(archivedItem);
    assert.equal(archivedItem.tanggal, '20/12/2025');
    assert.equal(archivedItem.obat_nama, 'Paracetamol 500mg');
    assert.equal(archivedItem.satuan_terkecil, 'tablet');
    assert.equal(list2025.filter((m) => m.id === 'mut-2025-1').length, 1);

    const bounds = parseIsoDateBounds('2025-12-20', '2025-12-20');
    const parsedTanggal = parseDate(archivedItem.tanggal);
    assert.ok(parsedTanggal && bounds.startMs !== null && bounds.endMs !== null);
    assert.ok(parsedTanggal.getTime() >= bounds.startMs && parsedTanggal.getTime() <= bounds.endMs);
  });

  it('siklus penuh Input Harian + Resep + Observasi + Soft Delete + Restore memotong dan memulihkan stok secara konsisten', async () => {
    const ds = new DataStore();
    await ds.bulkImportMasterObat(
      [
        {
          nama: 'Amoxicillin',
          kekuatan: '500mg',
          satuan_terkecil: 'kapsul',
          isi_per_kotak: 100,
          isi_per_strip: 10,
          stok_saat_ini: 50,
          stok_minimum: 10,
          aktif: true,
          dibuat_pada: '2026-01-01T00:00:00.000Z',
        },
        {
          nama: 'Dexamethasone Injeksi',
          kekuatan: '5mg/ml 2ml',
          satuan_terkecil: 'vial',
          isi_per_kotak: 10,
          isi_per_strip: 0,
          isi_per_vial_ml: 2,
          mode_pemakaian: 'suntik',
          stok_saat_ini: 5,
          stok_minimum: 1,
          aktif: true,
          dibuat_pada: '2026-01-01T00:00:00.000Z',
        },
      ],
      true
    );
    const obatCycleId = ds.getMasterObatList().find((o) => o.nama === 'Amoxicillin')!.id;
    const obatCycleVialId = ds.getMasterObatList().find((o) => o.nama === 'Dexamethasone Injeksi')!.id;

    const visit = ds.addKunjungan({
      tanggal: '10/12/2026',
      jam_kunjungan: '10:00',
      wbp_id: '',
      nama: 'Budi Observasi',
      nik: '',
      kamar: 'B2',
      keluhan1: 'Demam',
      keluhan2: '',
      keluhan3: '',
      terapi: 'Amoxicillin + Injeksi',
    });

    ds.saveResepForKunjungan(visit.id, [
      {
        id: 'rsp-1',
        kunjungan_id: visit.id,
        obat_id: obatCycleId,
        jumlah_per_minum: 1,
        frekuensi_per_hari: 3,
        lama_hari: 3,
        jumlah_diberikan: 9,
        satuan_pemberian: 'kapsul',
        potong_stok: true,
        aturan_pakai: '3x1 sesudah makan',
      },
    ]);

    const { observasi } = ds.startObservasi(
      {
        kunjungan_id: visit.id,
        nama: 'Budi Observasi',
        kamar: 'B2',
        tanggal_mulai: '10/12/2026',
        jam_mulai: '10:05',
        alasan_observasi: 'Demam tinggi 39C',
        diagnosa_awal: 'Febris',
      },
      {
        tekanan_darah: '120/80',
        suhu: 39.2,
        nadi: 104,
        pernapasan: 22,
        spo2: 98,
        resep_items: [
          {
            id: 'obs-rsp-1',
            kunjungan_id: '',
            obat_id: obatCycleVialId,
            jumlah_diberikan: 1,
            satuan_pemberian: 'ml',
            potong_stok: true,
            aturan_pakai: '1 ml IM',
          },
        ],
      }
    );

    assert.equal(ds.getMasterObatList().find((o) => o.id === obatCycleId)?.stok_saat_ini, 41);
    assert.equal(ds.getMasterObatList().find((o) => o.id === obatCycleVialId)?.stok_saat_ini, 4.5);

    // Soft delete kunjungan -> memulihkan resep kunjungan DAN stok obat log observasi terkait
    assert.equal(ds.softDeleteKunjungan(visit.id), true);
    assert.equal(ds.getMasterObatList().find((o) => o.id === obatCycleId)?.stok_saat_ini, 50);
    assert.equal(ds.getMasterObatList().find((o) => o.id === obatCycleVialId)?.stok_saat_ini, 5);
    assert.equal(ds.getObservasiById(observasi.id), undefined);

    // Restore kunjungan -> memotong ulang resep kunjungan DAN stok observasi terkait
    assert.equal(ds.restoreKunjungan(visit.id), true);
    assert.equal(ds.getMasterObatList().find((o) => o.id === obatCycleId)?.stok_saat_ini, 41);
    assert.equal(ds.getMasterObatList().find((o) => o.id === obatCycleVialId)?.stok_saat_ini, 4.5);
    assert.ok(ds.getObservasiById(observasi.id));
  });

  it('roundtrip Backup JSON dan Backup Excel (.xlsx 13 sheet) menjaga seluruh entitas, vial, observasi & pengaturan', async () => {
    const sourceStore = new DataStore();
    await sourceStore.bulkImportWbp(
      [
        {
          id: 'wbp-bkp-1',
          no: 1,
          nik: '5205020202920002',
          no_reg_instansi: 'BI-123',
          nama: 'Pasien Backup',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '02/02/1992',
          alamat: 'Desa Wawonduru',
          pekerjaan: 'Wiraswasta',
          jenis_kejahatan: 'Narkotika',
          kategori: 'Narapidana',
          lama_pidana: '4 Tahun',
          tanggal_masuk: '05/01/2025',
          tgl_ekspirasi: '05/01/2029',
          blok: 'Blok C',
          kamar: 'C3',
          kamar_sidb: 'C3',
          status_data: 'Aktif',
          batch_bpjs: 'Batch 1',
          status_skrining: 'Sudah',
          kendala_bpjs: '',
          dasar_pbi: 'SK',
        },
      ],
      true
    );
    await sourceStore.bulkImportMasterObat(
      [
        {
          nama: 'Lidocaine Injeksi',
          kekuatan: '2% 2ml',
          satuan_terkecil: 'vial',
          isi_per_kotak: 10,
          isi_per_strip: 0,
          isi_per_vial_ml: 2,
          mode_pemakaian: 'suntik',
          stok_saat_ini: 12.5,
          stok_minimum: 2,
          aktif: true,
          dibuat_pada: '2026-01-01T00:00:00.000Z',
        },
      ],
      true
    );
    const obatBkpId = sourceStore.getMasterObatList()[0].id;

    await sourceStore.bulkImportKunjungan([], true);
    const kActive = sourceStore.addKunjungan({
      tanggal: '10/12/2026',
      jam_kunjungan: '08:30',
      wbp_id: 'wbp-bkp-1',
      nama: 'Pasien Backup',
      nik: '5205020202920002',
      kamar: 'C3',
      keluhan1: 'Luka robek',
      keluhan2: '',
      keluhan3: '',
      terapi: 'Hecting + Lidocaine',
    });
    sourceStore.saveResepForKunjungan(kActive.id, [
      {
        id: 'rsp-bkp-1',
        kunjungan_id: kActive.id,
        obat_id: obatBkpId,
        jumlah_diberikan: 1,
        satuan_pemberian: 'ml',
        potong_stok: true,
        aturan_pakai: '1 ml infiltrasi',
      },
    ]);

    sourceStore.startObservasi(
      {
        wbp_id: 'wbp-bkp-1',
        kunjungan_id: kActive.id,
        nama: 'Pasien Backup',
        nik: '5205020202920002',
        kamar: 'C3',
        tanggal_mulai: '10/12/2026',
        jam_mulai: '08:40',
        alasan_observasi: 'Pantau perdarahan',
        diagnosa_awal: 'Vulnus Laceratum',
      },
      {
        tekanan_darah: '110/70',
        suhu: 36.8,
        nadi: 82,
        pernapasan: 18,
        spo2: 99,
        keluhan: 'Nyeri berkurang',
        perkembangan: 'Luka bersih',
      }
    );

    await sourceStore.catatStokMasuk({
      obat_id: obatBkpId,
      jumlah: 5,
      satuan_mode: 'satuan',
      tanggal: '10/12/2026',
      keterangan: 'Penerimaan gudang',
    });

    // 1) JSON export -> import roundtrip
    const jsonText = sourceStore.exportFullBackup();
    const jsonParsed = JSON.parse(jsonText);

    const restoredFromJson = new DataStore();
    assert.equal(await restoredFromJson.importFullBackupAsync(jsonText), true);
    assert.equal(restoredFromJson.getWbpList().length, 1);
    assert.equal(restoredFromJson.getWbpList()[0].batch_bpjs, 'Batch 1');
    assert.equal(restoredFromJson.getRawKunjungan().length, 1);
    assert.equal(restoredFromJson.getRawKunjungan()[0].jam_kunjungan, '08:30');
    assert.equal(restoredFromJson.getMasterObatList()[0].stok_saat_ini, 17); // 12.5 - 0.5 + 5
    assert.equal(restoredFromJson.getObservasiList(false).length, 1);
    assert.equal(restoredFromJson.getAllObservasiLogs().length, 1);
    assert.equal(restoredFromJson.getStokMutasiList().length, 1);

    // 2) Excel (.xlsx) build -> write buffer -> read workbook -> parse -> import roundtrip
    const wb = buildComprehensiveBackupWorkbook(jsonParsed);
    assert.ok(wb.SheetNames.includes('RINGKASAN_BACKUP'));
    assert.ok(wb.SheetNames.includes('DATA_WBP'));
    assert.ok(wb.SheetNames.includes('INPUT_HARIAN'));
    assert.ok(wb.SheetNames.includes('OBSERVASI_PASIEN'));
    assert.ok(wb.SheetNames.includes('CATATAN_OBSERVASI'));
    assert.ok(wb.SheetNames.includes('MUTASI_STOK'));

    const xlsxBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const rereadWb = XLSX.read(xlsxBuffer, { type: 'buffer', cellDates: false, raw: false });
    const parsedFromExcel = parseComprehensiveExcelWorkbook(rereadWb);

    const restoredFromExcel = new DataStore();
    assert.equal(await restoredFromExcel.importFullBackupAsync(JSON.stringify(parsedFromExcel)), true);
    assert.equal(restoredFromExcel.getWbpList()[0].nama, 'Pasien Backup');
    assert.equal(normalizeDateIndo(restoredFromExcel.getWbpList()[0].tanggal_lahir), '02/02/1992');
    assert.equal(restoredFromExcel.getWbpList()[0].blok, 'Blok Bawah');
    assert.equal(restoredFromExcel.getRawKunjungan()[0].jam_kunjungan, '08:30');
    assert.equal(restoredFromExcel.getMasterObatList()[0].stok_saat_ini, 17);
    assert.equal(restoredFromExcel.getResepObatList()[0].satuan_pemberian, 'ml');
    assert.equal(restoredFromExcel.getObservasiList(false)[0].status, 'aktif');
    assert.equal(restoredFromExcel.getAllObservasiLogs()[0].suhu, 36.8);
    assert.equal(restoredFromExcel.getAllObservasiLogs()[0].spo2, 99);
    assert.equal(restoredFromExcel.getStokMutasiList()[0].tipe, 'masuk');
  });
});
