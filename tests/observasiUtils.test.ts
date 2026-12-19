import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  OBSERVASI_HASIL_OPTIONS,
  compareObservasiDesc,
  compareObservasiLogsAsc,
  compareObservasiLogsDesc,
  findActiveObservasiForPatient,
  formatObservasiDuration,
  formatObservasiResepSummary,
  formatVitalSummary,
  getObservasiStatusLabel,
  hasObservasiLogContent,
  hasVitalSigns,
  normalizeObservasiHasil,
  normalizeObservasiJam,
  normalizeObservasiResepItems,
  parseVitalNumber,
  sanitizeObservasiResepItems,
} from '../src/lib/observasiUtils';
import { buildMedicineDailyRows, buildMedicineSummaryRows } from '../src/lib/medicineReportUtils';
import { DataStore } from '../src/lib/storage';
import type { CalculatedKunjungan, MasterObatItem, ObservasiItem, ObservasiLogItem } from '../src/types';

describe('observasiUtils - Helper Klinis Pasien Observasi', () => {
  it('memvalidasi dan menormalkan angka tanda vital (suhu, nadi, RR, SpO2)', () => {
    assert.equal(parseVitalNumber('37,6', { min: 30, max: 45, integer: false }), 37.6);
    assert.equal(parseVitalNumber('38.25', { min: 30, max: 45, integer: false }), 38.3);
    assert.equal(parseVitalNumber('19', { min: 30, max: 45, integer: false }), undefined);
    assert.equal(parseVitalNumber('84', { min: 20, max: 260, integer: true }), 84);
    assert.equal(parseVitalNumber('98', { min: 40, max: 100, integer: true }), 98);
    assert.equal(parseVitalNumber('', { min: 40, max: 100, integer: true }), undefined);
  });

  it('mendeteksi kelengkapan tanda vital atau catatan pemantauan', () => {
    assert.equal(hasVitalSigns({}), false);
    assert.equal(hasVitalSigns({ tekanan_darah: '120/80' }), true);
    assert.equal(hasVitalSigns({ suhu: 37.2 }), true);

    assert.equal(hasObservasiLogContent({}), false);
    assert.equal(hasObservasiLogContent({ keluhan: '  Pusing berkurang  ' }), true);
    assert.equal(hasObservasiLogContent({ perkembangan: 'Kompres hangat' }), true);
    assert.equal(hasObservasiLogContent({ spo2: 98 }), true);
  });

  it('memformat ringkasan TTV, status akhir, dan durasi observasi dengan presisi', () => {
    const summary = formatVitalSummary({
      tekanan_darah: '120/80',
      suhu: 37.8,
      nadi: 86,
      pernapasan: 20,
      spo2: 98,
    });
    assert.equal(summary, 'TD 120/80 mmHg · S 37,8°C · N 86x/mnt · RR 20x/mnt · SpO₂ 98%');

    assert.equal(getObservasiStatusLabel({ status: 'aktif' }), 'Aktif Dipantau');
    assert.equal(
      getObservasiStatusLabel({ status: 'selesai', hasil_akhir: 'Membaik' }),
      'Selesai · Membaik'
    );
    assert.equal(
      getObservasiStatusLabel({ status: 'selesai', hasil_akhir: 'Rujuk' }),
      'Selesai · Rujuk'
    );

    assert.equal(
      formatObservasiDuration({
        status: 'selesai',
        tanggal_mulai: '08/12/2026',
        jam_mulai: '08:00',
        tanggal_selesai: '08/12/2026',
        jam_selesai: '10:30',
      }),
      '2 jam 30 mnt'
    );

    assert.equal(
      formatObservasiDuration({
        status: 'selesai',
        tanggal_mulai: '08/12/2026',
        jam_mulai: '08:00',
        tanggal_selesai: '09/12/2026',
        jam_selesai: '11:00',
      }),
      '1 hr 3 jam'
    );
  });

  it('mengurutkan log pemantauan dan sesi observasi secara kronologis dengan aktif di atas', () => {
    const l1: ObservasiLogItem = {
      id: 'l1',
      observasi_id: 'o1',
      tanggal: '08/12/2026',
      jam: '08:00',
      dibuat_pada: '2026-12-08T00:00:00Z',
    };
    const l2: ObservasiLogItem = {
      id: 'l2',
      observasi_id: 'o1',
      tanggal: '08/12/2026',
      jam: '14:15',
      dibuat_pada: '2026-12-08T06:15:00Z',
    };
    assert.deepEqual([l1, l2].sort(compareObservasiLogsDesc).map((l) => l.id), ['l2', 'l1']);
    assert.deepEqual([l2, l1].sort(compareObservasiLogsAsc).map((l) => l.id), ['l1', 'l2']);

    const obsDoneNew: ObservasiItem = {
      id: 'o-done',
      nama: 'Pasien Selesai',
      tanggal_mulai: '09/12/2026',
      jam_mulai: '09:00',
      alasan_observasi: 'Demam',
      status: 'selesai',
      hasil_akhir: 'Membaik',
      dibuat_pada: '2026-12-09T01:00:00Z',
    };
    const obsActiveOld: ObservasiItem = {
      id: 'o-act',
      nama: 'Pasien Aktif',
      tanggal_mulai: '07/12/2026',
      jam_mulai: '08:00',
      alasan_observasi: 'Nyeri dada',
      status: 'aktif',
      dibuat_pada: '2026-12-07T00:00:00Z',
    };
    assert.deepEqual(
      [obsDoneNew, obsActiveOld].sort(compareObservasiDesc).map((o) => o.id),
      ['o-act', 'o-done']
    );
  });

  it('mendeteksi duplikasi sesi observasi aktif dan menormalkan hasil akhir / jam', () => {
    const list: ObservasiItem[] = [
      {
        id: 'obs-1',
        wbp_id: 'wbp-1',
        nama: 'Ahmad Fauzi',
        nik: '5205010101900001',
        tanggal_mulai: '08/12/2026',
        jam_mulai: '09:00',
        alasan_observasi: 'Demam tinggi',
        status: 'aktif',
        dibuat_pada: '2026-12-08T01:00:00Z',
      },
    ];
    assert.equal(findActiveObservasiForPatient(list, { wbpId: 'wbp-1' })?.id, 'obs-1');
    assert.equal(findActiveObservasiForPatient(list, { nik: ' 5205010101900001 ' })?.id, 'obs-1');
    assert.equal(findActiveObservasiForPatient(list, { nama: 'ahmad fauzi' })?.id, 'obs-1');
    assert.equal(findActiveObservasiForPatient(list, { nama: 'Orang Lain' }), undefined);

    assert.deepEqual(OBSERVASI_HASIL_OPTIONS, ['Membaik', 'Rawat Jalan', 'Rujuk']);
    assert.equal(normalizeObservasiHasil('rawat_jalan'), 'Rawat Jalan');
    assert.equal(normalizeObservasiHasil('Dirujuk'), 'Rujuk');
    assert.equal(normalizeObservasiHasil('tidak-jelas'), undefined);
    assert.equal(normalizeObservasiJam('9.30 WITA'), '09:30');
  });
});

describe('DataStore Observasi Pasien Lifecycle', () => {
  it('mengelola alur mulai observasi, cegah duplikat, log berkala, selesai, dan ekspor/impor backup', async () => {
    const ds = new DataStore();
    await ds.bulkImportWbp(
      [
        {
          id: 'wbp-obs-1',
          no: 1,
          nik: '5205010909950001',
          no_reg_instansi: 'REG-99',
          nama: 'Rahmat Hidayat',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '09/09/1995',
          alamat: 'Dompu',
          jenis_kejahatan: 'Pidana',
          kategori: 'Narapidana',
          blok: 'Blok Atas',
          kamar: '8',
          kamar_sidb: '8',
          status_data: 'Aktif',
          batch_bpjs: 'Juli',
        },
      ],
      true
    );

    const started = ds.startObservasi(
      {
        wbp_id: 'wbp-obs-1',
        nama: 'Rahmat Hidayat',
        nik: '5205010909950001',
        kamar: '8',
        tanggal_mulai: '08/12/2026',
        jam_mulai: '09:15',
        alasan_observasi: 'Demam tinggi 39,2°C',
        diagnosa_awal: 'Observasi Febris',
      },
      {
        tekanan_darah: '110/70',
        suhu: '39,2',
        nadi: 102,
        pernapasan: 22,
        spo2: 97,
        keluhan: 'Menggigil',
        perkembangan: 'Pasang infus & kompres hangat',
      }
    );

    assert.equal(started.observasi.status, 'aktif');
    assert.equal(started.initialLog?.suhu, 39.2);
    assert.equal(ds.getActiveObservasiCount(), 1);

    // Mencegah duplikasi sesi aktif untuk pasien yang sama
    assert.throws(() => {
      ds.startObservasi({
        wbp_id: 'wbp-obs-1',
        nama: 'Rahmat Hidayat',
        alasan_observasi: 'Duplikat',
      });
    }, /sedang aktif dipantau/i);

    // Menolak log kosong tanpa TTV / keluhan / perkembangan
    assert.throws(() => {
      ds.addObservasiLog(started.observasi.id, { tanggal: '08/12/2026', jam: '11:00' });
    }, /Isi minimal Tanda Vital/i);

    // Tambah dan ubah pemantauan berkala
    const secondLog = ds.addObservasiLog(started.observasi.id, {
      tanggal: '08/12/2026',
      jam: '12:00',
      tekanan_darah: '120/80',
      suhu: 37.4,
      nadi: 86,
      pernapasan: 20,
      spo2: 98,
      keluhan: 'Pusing berkurang',
      perkembangan: 'Suhu mulai turun',
    });
    ds.updateObservasiLog(secondLog.id, { suhu: 37.1, perkembangan: 'Kondisi stabil' });

    const logs = ds.getObservasiLogsByObservasiId(started.observasi.id);
    assert.equal(logs.length, 2);
    assert.equal(logs[0].suhu, 37.1);
    assert.equal(logs[0].perkembangan, 'Kondisi stabil');

    // Tutup observasi dengan hasil akhir Membaik
    const finished = ds.finishObservasi(started.observasi.id, {
      hasil_akhir: 'Membaik',
      catatan_akhir: 'Bebas demam, kembali ke Blok Atas Kamar 8',
      tanggal_selesai: '08/12/2026',
      jam_selesai: '16:30',
    });
    assert.equal(finished.status, 'selesai');
    assert.equal(finished.hasil_akhir, 'Membaik');
    assert.equal(ds.getActiveObservasiCount(), 0);

    // Pasien boleh diobservasi ulang pada episode baru setelah selesai
    const newEpisode = ds.startObservasi({
      wbp_id: 'wbp-obs-1',
      nama: 'Rahmat Hidayat',
      tanggal_mulai: '10/12/2026',
      jam_mulai: '08:00',
      alasan_observasi: 'Kontrol ulang tekanan darah',
    });
    assert.equal(ds.getActiveObservasiCount(), 1);
    assert.equal(ds.getObservasiByPatient('wbp-obs-1').length, 2);

    // Backup export & restore memuat data observasi lengkap
    const backupJson = ds.exportFullBackup();
    const restoredDs = new DataStore();
    const ok = await restoredDs.importFullBackupAsync(backupJson);
    assert.equal(ok, true);
    assert.equal(restoredDs.getObservasiList(false).length, 2);
    assert.equal(restoredDs.getAllObservasiLogs().length, 2);

    // Hapus log & sesi observasi membersihkan entri terkait
    ds.deleteObservasiLog(secondLog.id);
    assert.equal(ds.getObservasiLogsByObservasiId(started.observasi.id).length, 1);
    ds.deleteObservasi(newEpisode.observasi.id);
    assert.equal(ds.getActiveObservasiCount(), 0);
  });

  it('menormalkan multi-obat, mode oles/tetes, vial ml, dan fallback log lama secara konsisten', () => {
    const obatMap = new Map<string, MasterObatItem>([
      [
        'ob-pct',
        {
          id: 'ob-pct',
          nama: 'Paracetamol',
          kekuatan: '500 mg',
          satuan_terkecil: 'tablet',
          isi_per_kotak: 100,
          isi_per_strip: 10,
          stok_saat_ini: 100,
          stok_minimum: 10,
          aktif: true,
        },
      ],
      [
        'ob-salep',
        {
          id: 'ob-salep',
          nama: 'Hydrocortisone Salep',
          kekuatan: '2,5%',
          satuan_terkecil: 'tube',
          isi_per_kotak: 24,
          isi_per_strip: 0,
          stok_saat_ini: 5,
          stok_minimum: 2,
          mode_pemakaian: 'oles',
          aktif: true,
        },
      ],
      [
        'ob-vial',
        {
          id: 'ob-vial',
          nama: 'Dexamethasone Injeksi',
          kekuatan: '5 mg/ml (4 ml)',
          satuan_terkecil: 'vial',
          isi_per_kotak: 10,
          isi_per_strip: 0,
          isi_per_vial_ml: 4,
          stok_saat_ini: 10,
          stok_minimum: 2,
          mode_pemakaian: 'suntik',
          aktif: true,
        },
      ],
    ]);

    const normalizedMulti = sanitizeObservasiResepItems(
      [
        {
          obat_id: 'ob-pct',
          jumlah_diberikan: 10,
          satuan_pemberian: 'tablet',
          aturan_pakai: '3x1 tablet',
        },
        {
          obat_id: 'ob-salep',
          jumlah_diberikan: 2,
          satuan_pemberian: 'oles',
          potong_stok: false,
          aturan_pakai: '2x oles',
        },
        {
          obat_id: 'ob-vial',
          jumlah_diberikan: 1.5,
          satuan_pemberian: 'ml',
          aturan_pakai: 'IM',
        },
      ],
      { id: 'log-1' },
      obatMap
    );

    assert.equal(normalizedMulti.length, 3);
    assert.equal(normalizedMulti[0].potong_stok, true);
    assert.equal(normalizedMulti[1].potong_stok, false);
    assert.equal(normalizedMulti[2].satuan_pemberian, 'ml');

    const summaryMulti = formatObservasiResepSummary(normalizedMulti, obatMap);
    assert.equal(
      summaryMulti,
      'Paracetamol 500 mg (10 tablet, 3x1 tablet); Hydrocortisone Salep 2,5% (2 oles, 2x oles); Dexamethasone Injeksi 5 mg/ml (4 ml) (1,5 ml, IM)'
    );

    // Fallback dari kolom legacy log tunggal
    const legacyNormalized = normalizeObservasiResepItems(
      {
        id: 'log-legacy',
        obat_id: 'ob-salep',
        jumlah_obat: 3,
        satuan_obat: 'tetes',
        aturan_obat: 'Tiap 6 jam',
      },
      obatMap
    );
    assert.equal(legacyNormalized.length, 1);
    assert.equal(legacyNormalized[0].potong_stok, false);
    assert.equal(legacyNormalized[0].satuan_pemberian, 'tetes');
    assert.equal(
      hasObservasiLogContent({
        resep_items: [
          {
            id: 'r1',
            kunjungan_id: 'l1',
            obat_id: 'ob-pct',
            jumlah_diberikan: 2,
          },
        ],
      }),
      true
    );
  });

  it('menyinkronkan cascade hapus/pulihkan Input Harian ke Observasi, stok Master Obat, dan Laporan Obat', async () => {
    const ds = new DataStore();
    await ds.bulkImportWbp(
      [
        {
          id: 'wbp-casc-1',
          no: 1,
          nik: '5205011111900001',
          no_reg_instansi: 'REG-C1',
          nama: 'Budi Santoso',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '11/11/1990',
          alamat: 'Dompu',
          jenis_kejahatan: 'Pidana',
          kategori: 'Narapidana',
          blok: 'Blok A',
          kamar: '3',
          kamar_sidb: '3',
          status_data: 'Aktif',
          batch_bpjs: 'Juli',
        },
      ],
      true
    );

    const pct = ds.saveMasterObat({
      nama: 'Paracetamol Uji',
      kekuatan: '500 mg',
      satuan_terkecil: 'tablet',
      isi_per_kotak: 100,
      isi_per_strip: 10,
      stok_saat_ini: 100,
      stok_minimum: 10,
      aktif: true,
    }).data;

    const salep = ds.saveMasterObat({
      nama: 'Gentamicin Salep Uji',
      kekuatan: '0,1%',
      satuan_terkecil: 'tube',
      isi_per_kotak: 10,
      isi_per_strip: 0,
      stok_saat_ini: 10,
      stok_minimum: 2,
      mode_pemakaian: 'oles',
      aktif: true,
    }).data;

    const vial = ds.saveMasterObat({
      nama: 'Lidocaine Injeksi Uji',
      kekuatan: '2% (4 ml)',
      satuan_terkecil: 'vial',
      isi_per_kotak: 10,
      isi_per_strip: 0,
      isi_per_vial_ml: 4,
      stok_saat_ini: 10,
      stok_minimum: 2,
      mode_pemakaian: 'suntik',
      aktif: true,
    }).data;

    // 1. Kunjungan Input Harian menggunakan 6 Paracetamol
    const visit = ds.addKunjungan({
      wbp_id: 'wbp-casc-1',
      nama: 'Budi Santoso',
      nik: '5205011111900001',
      kamar: '3',
      tanggal: '09/12/2026',
      jam_kunjungan: '08:00',
      keluhan1: 'Demam',
      terapi: 'Paracetamol Uji 500 mg',
    });
    ds.saveResepForKunjungan(visit.id, [
      {
        id: 'rk-1',
        kunjungan_id: visit.id,
        obat_id: pct.id,
        jumlah_diberikan: 6,
        satuan_pemberian: 'tablet',
        potong_stok: true,
        aturan_pakai: '3x1 tablet',
      },
    ]);
    assert.equal(ds.getMasterObatById(pct.id)?.stok_saat_ini, 94);

    // 2. Mulai observasi terhubung kunjungan + log awal (4 Paracetamol) & log lanjutan (2 ml Vial = 0.5 vial + 2 oles Salep)
    const started = ds.startObservasi(
      {
        wbp_id: 'wbp-casc-1',
        kunjungan_id: visit.id,
        nama: 'Budi Santoso',
        nik: '5205011111900001',
        kamar: '3',
        tanggal_mulai: '09/12/2026',
        jam_mulai: '08:15',
        alasan_observasi: 'Demam tinggi & luka',
      },
      {
        tekanan_darah: '110/70',
        suhu: 38.9,
        resep_items: [
          {
            id: 'ro-1',
            kunjungan_id: '',
            obat_id: pct.id,
            jumlah_diberikan: 4,
            satuan_pemberian: 'tablet',
            potong_stok: true,
            aturan_pakai: 'K/P demam',
          },
        ],
      }
    );

    ds.addObservasiLog(started.observasi.id, {
      tanggal: '09/12/2026',
      jam: '10:00',
      perkembangan: 'Perawatan luka & injeksi',
      resep_items: [
        {
          id: 'ro-2',
          kunjungan_id: '',
          obat_id: vial.id,
          jumlah_diberikan: 2,
          satuan_pemberian: 'ml',
          potong_stok: true,
          aturan_pakai: 'Infiltrasi lokal',
        },
        {
          id: 'ro-3',
          kunjungan_id: '',
          obat_id: salep.id,
          jumlah_diberikan: 2,
          satuan_pemberian: 'oles',
          potong_stok: false,
          aturan_pakai: 'Oles luka',
        },
      ],
    });

    // Verifikasi pemotongan stok awal: Paracetamol 100 - 6 - 4 = 90; Vial 10 - 0.5 = 9.5; Salep tetap 10 (oles klinik)
    assert.equal(ds.getMasterObatById(pct.id)?.stok_saat_ini, 90);
    assert.equal(ds.getMasterObatById(vial.id)?.stok_saat_ini, 9.5);
    assert.equal(ds.getMasterObatById(salep.id)?.stok_saat_ini, 10);

    // Laporan Obat menggabungkan Input Harian (6 tablet) + Observasi (4 tablet + 2 ml + 2 oles)
    const obsReportBeforeDelete = ds.getObservasiMedicineReportData([2026]);
    assert.equal(obsReportBeforeDelete.resepEntries.length, 3);
    const mergedVisits = [
      ...ds.getCalculatedKunjunganForYears([2026], false),
      ...obsReportBeforeDelete.syntheticVisits,
    ];
    const mergedVisitMap = new Map<string, CalculatedKunjungan>(mergedVisits.map((v) => [v.id, v]));
    const mergedResep = [...ds.getResepObatListForYears([2026]), ...obsReportBeforeDelete.resepEntries];
    const summaryRows = buildMedicineSummaryRows({
      masterObatList: ds.getMasterObatList(),
      resepEntries: mergedResep,
      visitMap: mergedVisitMap,
    });
    const pctRow = summaryRows.find((r) => r.obatId === pct.id)!;
    const salepRow = summaryRows.find((r) => r.obatId === salep.id)!;
    assert.equal(pctRow.totalKeluar, 10);
    assert.equal(pctRow.totalKeluarLabel, '1 strip (10 tablet)');
    assert.equal(salepRow.totalKeluarLabel, '2 oles (Pemakaian Klinik)');

    const dailyRows = buildMedicineDailyRows({
      masterObatList: ds.getMasterObatList(),
      resepEntries: mergedResep,
      visitMap: mergedVisitMap,
    });
    assert.equal(dailyRows.find((r) => r.obatId === pct.id)?.totalKeluar, 10);

    // 3. Soft delete kunjungan di Input Harian -> Observasi ikut terhapus, stok kembali penuh, hilang dari laporan
    assert.equal(ds.softDeleteKunjungan(visit.id), true);
    assert.equal(ds.getObservasiByKunjunganId(visit.id, false), undefined);
    assert.equal(ds.getObservasiByKunjunganId(visit.id, true)?.dihapus, true);
    assert.equal(ds.getActiveObservasiCount(), 0);
    assert.equal(ds.getMasterObatById(pct.id)?.stok_saat_ini, 100);
    assert.equal(ds.getMasterObatById(vial.id)?.stok_saat_ini, 10);
    assert.equal(ds.getObservasiMedicineReportData([2026]).resepEntries.length, 0);

    // 4. Restore kunjungan -> Observasi ikut pulih, stok terpotong lagi, kembali muncul di laporan
    assert.equal(ds.restoreKunjungan(visit.id), true);
    assert.equal(ds.getObservasiByKunjunganId(visit.id, false)?.id, started.observasi.id);
    assert.equal(ds.getActiveObservasiCount(), 1);
    assert.equal(ds.getMasterObatById(pct.id)?.stok_saat_ini, 90);
    assert.equal(ds.getMasterObatById(vial.id)?.stok_saat_ini, 9.5);
    assert.equal(ds.getObservasiMedicineReportData([2026]).resepEntries.length, 3);

    // 5. Soft delete lalu permanent delete tidak menggandakan pengembalian stok (tidak double restore)
    assert.equal(ds.softDeleteKunjungan(visit.id), true);
    assert.equal(ds.getMasterObatById(pct.id)?.stok_saat_ini, 100);
    assert.equal(ds.getMasterObatById(vial.id)?.stok_saat_ini, 10);
    assert.equal(ds.permanentDeleteKunjungan(visit.id), true);
    assert.equal(ds.getObservasiByKunjunganId(visit.id, true), undefined);
    assert.equal(ds.getAllObservasiLogs().length, 0);
    assert.equal(ds.getMasterObatById(pct.id)?.stok_saat_ini, 100);
    assert.equal(ds.getMasterObatById(vial.id)?.stok_saat_ini, 10);

    // 6. Permanent delete langsung dari kunjungan aktif mengembalikan stok & menghapus observasi
    const visit2 = ds.addKunjungan({
      wbp_id: 'wbp-casc-1',
      nama: 'Budi Santoso',
      nik: '5205011111900001',
      kamar: '3',
      tanggal: '10/12/2026',
      jam_kunjungan: '09:00',
      keluhan1: 'Demam',
    });
    ds.saveResepForKunjungan(visit2.id, [
      {
        id: 'rk-2',
        kunjungan_id: visit2.id,
        obat_id: pct.id,
        jumlah_diberikan: 5,
        satuan_pemberian: 'tablet',
        potong_stok: true,
      },
    ]);
    ds.startObservasi(
      {
        wbp_id: 'wbp-casc-1',
        kunjungan_id: visit2.id,
        nama: 'Budi Santoso',
        tanggal_mulai: '10/12/2026',
        jam_mulai: '09:15',
        alasan_observasi: 'Pantau demam',
      },
      {
        resep_items: [
          {
            id: 'ro-4',
            kunjungan_id: '',
            obat_id: pct.id,
            jumlah_diberikan: 3,
            satuan_pemberian: 'tablet',
            potong_stok: true,
          },
        ],
      }
    );
    assert.equal(ds.getMasterObatById(pct.id)?.stok_saat_ini, 92);
    assert.equal(ds.permanentDeleteKunjungan(visit2.id), true);
    assert.equal(ds.getObservasiList(true).length, 0);
    assert.equal(ds.getAllObservasiLogs().length, 0);
    assert.equal(ds.getMasterObatById(pct.id)?.stok_saat_ini, 100);
  });
});
