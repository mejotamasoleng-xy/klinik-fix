import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  combineVialAndMlToBase,
  convertResepQtyToBaseStock,
  formatDecimalId,
  formatVialDanMl,
  isSuntikVialConfig,
  isVialSuntikCandidate,
  parseVialMlFromStrength,
  resolveEffectiveVialMl,
  splitBaseVialToParts,
} from '../src/lib/pharmacyVialUtils';
import {
  buildMedicineDailyRows,
  buildMedicineSummaryRows,
} from '../src/lib/medicineReportUtils';
import { DataStore } from '../src/lib/storage';
import type { CalculatedKunjungan, MasterObatItem, ResepObatItem } from '../src/types';

function makeVisit(id: string, tanggal: string, nama = 'Pasien Uji'): CalculatedKunjungan {
  return {
    id,
    tanggal,
    wbp_id: `wbp-${id}`,
    nama,
    keluhan1: 'Infeksi',
    penyakit1: 'Abscess',
    status_wbp: 'Aktif',
    batch_bpjs: 'Juli',
    is_duplicate: false,
    is_frequent: false,
    dibuat_pada: '2026-10-01T08:00:00Z',
  };
}

describe('pharmacyVialUtils - Konversi Vial & Sisa ml', () => {
  it('mengonversi dosis suntik ml maupun vial utuh ke pengurangan stok dasar secara presisi', () => {
    assert.equal(
      convertResepQtyToBaseStock({
        jumlahDiberikan: 1.5,
        satuanPemberian: 'ml',
        potongStok: true,
        isiPerVialMl: 10,
        satuanTerkecil: 'vial',
      }),
      0.15
    );

    assert.equal(
      convertResepQtyToBaseStock({
        jumlahDiberikan: 1,
        satuanPemberian: 'ml',
        potongStok: true,
        isiPerVialMl: 3,
        satuanTerkecil: 'vial',
      }),
      0.333333
    );

    assert.equal(
      convertResepQtyToBaseStock({
        jumlahDiberikan: 2,
        satuanPemberian: 'vial',
        potongStok: true,
        isiPerVialMl: 10,
        satuanTerkecil: 'vial',
      }),
      2
    );

    assert.equal(
      convertResepQtyToBaseStock({
        jumlahDiberikan: 3,
        satuanPemberian: 'tetes',
        potongStok: false,
        isiPerVialMl: 10,
        satuanTerkecil: 'vial',
      }),
      0
    );
  });

  it('memformat saldo stok menjadi "X vial Y ml" termasuk saat pembagian berulang 1/3 ml', () => {
    assert.equal(formatVialDanMl(2.8, 10, 'vial'), '2 vial 8 ml');
    assert.equal(formatVialDanMl(0.8, 10, 'vial'), '8 ml');
    assert.equal(formatVialDanMl(3, 10, 'vial'), '3 vial');
    assert.equal(formatVialDanMl(0, 10, 'vial'), '0 vial');
    assert.equal(
      formatVialDanMl(2.8, 10, 'vial', { includeBracketTotalMl: true }),
      '2 vial 8 ml (28 ml)'
    );
    assert.equal(
      formatVialDanMl(12.5, 10, 'vial', {
        includeKotak: true,
        isiPerKotak: 10,
        includeBracketTotalMl: true,
      }),
      '1 kotak 2 vial 5 ml (125 ml)'
    );

    // Simulasi suntik 1 ml berulang kali dari 1 vial berisi 3 ml
    let stok = 1;
    const step = convertResepQtyToBaseStock({
      jumlahDiberikan: 1,
      satuanPemberian: 'ml',
      potongStok: true,
      isiPerVialMl: 3,
      satuanTerkecil: 'vial',
    });
    stok = Number((stok - step).toFixed(6)); // 0.666667
    assert.equal(formatVialDanMl(stok, 3, 'vial'), '2 ml');
    stok = Number((stok - step).toFixed(6)); // 0.333334
    assert.equal(formatVialDanMl(stok, 3, 'vial'), '1 ml');
    stok = Number((stok - step).toFixed(6)); // 0.000001
    assert.equal(formatVialDanMl(stok, 3, 'vial'), '0 vial');
  });

  it('menggabungkan dan memecah input fisik vial utuh + sisa ml untuk stock opname', () => {
    const base = combineVialAndMlToBase(2, 8, 10);
    assert.equal(base, 2.8);
    assert.deepEqual(splitBaseVialToParts(base, 10), { wholeVial: 2, remMl: 8 });
    assert.deepEqual(splitBaseVialToParts(0.666667, 3), { wholeVial: 0, remMl: 2 });
    assert.equal(formatDecimalId(1.5, 2), '1,5');
    assert.equal(
      isSuntikVialConfig({
        mode_pemakaian: 'suntik',
        isi_per_vial_ml: 10,
        satuan_terkecil: 'vial',
      }),
      true
    );
  });
});

describe('medicineReportUtils - Laporan Obat Vial & Suntik ml', () => {
  it('menggabungkan pemakaian ml dan vial utuh pada Ringkasan per Obat serta menampilkan sisa stok format vial + ml', () => {
    const masterObatList: MasterObatItem[] = [
      {
        id: 'inj-1',
        nama: 'Ceftriaxone Injeksi',
        kekuatan: '1 g',
        satuan_terkecil: 'vial',
        isi_per_kotak: 1,
        isi_per_strip: 0,
        isi_per_vial_ml: 10,
        mode_pemakaian: 'suntik',
        stok_saat_ini: 2.8,
        stok_minimum: 2,
        aktif: true,
      },
    ];

    const v1 = makeVisit('k-1', '10/10/2026');
    const v2 = makeVisit('k-2', '10/10/2026');
    const v3 = makeVisit('k-3', '11/10/2026');
    const visitMap = new Map<string, CalculatedKunjungan>([
      [v1.id, v1],
      [v2.id, v2],
      [v3.id, v3],
    ]);

    const resepEntries: ResepObatItem[] = [
      {
        id: 'r-1',
        kunjungan_id: 'k-1',
        obat_id: 'inj-1',
        jumlah_diberikan: 1.5,
        satuan_pemberian: 'ml',
      },
      {
        id: 'r-2',
        kunjungan_id: 'k-2',
        obat_id: 'inj-1',
        jumlah_diberikan: 2,
        satuan_pemberian: 'ml',
      },
      {
        id: 'r-3',
        kunjungan_id: 'k-3',
        obat_id: 'inj-1',
        jumlah_diberikan: 1,
        satuan_pemberian: 'vial',
      },
    ];

    const summary = buildMedicineSummaryRows({
      masterObatList,
      resepEntries,
      visitMap,
    });

    assert.equal(summary.length, 1);
    assert.equal(summary[0].totalKeluar, 1.35);
    assert.equal(summary[0].totalKeluarLabel, '1 vial 3,5 ml (13,5 ml)');
    assert.equal(summary[0].sisaStok, 2.8);
    assert.equal(summary[0].sisaStokLabel, '2 vial 8 ml (28 ml)');

    const daily = buildMedicineDailyRows({
      masterObatList,
      resepEntries,
      visitMap,
    });

    assert.equal(daily.length, 2);
    assert.equal(daily[0].tanggal, '10/10/2026');
    assert.equal(daily[0].satuan, 'ml');
    assert.equal(daily[0].totalKeluar, 3.5);
    assert.equal(daily[0].totalKeluarLabel, '3,5 ml');
    assert.equal(daily[0].sisaStokLabel, '2 vial 8 ml (28 ml)');

    assert.equal(daily[1].tanggal, '11/10/2026');
    assert.equal(daily[1].satuan, 'vial');
    assert.equal(daily[1].totalKeluar, 1);
    assert.equal(daily[1].totalKeluarLabel, '1 vial (10 ml)');
  });
});

describe('DataStore - Siklus Stok Vial Suntik per ml (Masuk, Resep, Edit, Hapus, Pulihkan)', () => {
  it('memvalidasi isi_per_vial_ml saat mode suntik serta memotong & memulihkan stok vial secara akurat', async () => {
    const ds = new DataStore();
    await ds.bulkImportMasterObat([], true);

    assert.throws(() => {
      ds.saveMasterObat({
        nama: 'Lidocaine',
        kekuatan: '2%',
        satuan_terkecil: 'vial',
        isi_per_kotak: 10,
        isi_per_strip: 0,
        isi_per_vial_ml: 0,
        mode_pemakaian: 'suntik',
        aktif: true,
      });
    }, /volume per 1 vial/i);

    const { data: cef } = ds.saveMasterObat({
      nama: 'Ceftriaxone',
      kekuatan: '1 g',
      satuan_terkecil: 'vial',
      isi_per_kotak: 1,
      isi_per_strip: 0,
      isi_per_vial_ml: 10,
      mode_pemakaian: 'suntik',
      stok_saat_ini: 0,
      stok_minimum: 1,
      aktif: true,
    });

    await ds.catatStokMasuk({
      obat_id: cef.id,
      jumlah: 3,
      satuan_mode: 'satuan',
      tanggal: '10/10/2026',
    });
    assert.equal(ds.getMasterObatById(cef.id)?.stok_saat_ini, 3);

    await ds.catatStokMasuk({
      obat_id: cef.id,
      jumlah: 5,
      satuan_mode: 'ml',
      tanggal: '10/10/2026',
    });
    assert.equal(ds.getMasterObatById(cef.id)?.stok_saat_ini, 3.5);

    await ds.bulkImportKunjungan(
      [
        {
          id: 'k-suntik-1',
          tanggal: '10/10/2026',
          wbp_id: 'w-1',
          nama: 'Pasien Suntik',
          keluhan1: 'Luka',
          dibuat_pada: '2026-10-10T08:00:00Z',
        },
        {
          id: 'k-suntik-2',
          tanggal: '11/10/2026',
          wbp_id: 'w-1',
          nama: 'Pasien Suntik',
          keluhan1: 'Kontrol Luka',
          dibuat_pada: '2026-10-11T08:00:00Z',
        },
      ],
      true
    );

    // Suntik 1,5 ml -> stok 3.5 - 0.15 = 3.35 vial (3 vial 3,5 ml)
    ds.saveResepForKunjungan('k-suntik-1', [
      {
        id: 'res-suntik-1',
        kunjungan_id: 'k-suntik-1',
        obat_id: cef.id,
        jumlah_per_minum: 1,
        frekuensi_per_hari: 1,
        lama_hari: 1,
        jumlah_diberikan: 1.5,
        satuan_pemberian: 'ml',
        potong_stok: true,
      },
    ]);
    assert.equal(ds.getMasterObatById(cef.id)?.stok_saat_ini, 3.35);

    // Edit dosis menjadi 2 ml -> stok harus jadi 3.3 vial (3 vial 3 ml)
    ds.saveResepForKunjungan('k-suntik-1', [
      {
        id: 'res-suntik-1',
        kunjungan_id: 'k-suntik-1',
        obat_id: cef.id,
        jumlah_per_minum: 1,
        frekuensi_per_hari: 1,
        lama_hari: 1,
        jumlah_diberikan: 2,
        satuan_pemberian: 'ml',
        potong_stok: true,
      },
    ]);
    assert.equal(ds.getMasterObatById(cef.id)?.stok_saat_ini, 3.3);

    // Hapus kunjungan -> stok kembali ke 3.5 vial
    assert.equal(ds.softDeleteKunjungan('k-suntik-1'), true);
    assert.equal(ds.getMasterObatById(cef.id)?.stok_saat_ini, 3.5);

    // Pulihkan kunjungan -> stok terpotong lagi ke 3.3 vial
    assert.equal(ds.restoreKunjungan('k-suntik-1'), true);
    assert.equal(ds.getMasterObatById(cef.id)?.stok_saat_ini, 3.3);

    // Kunjungan 2 pakai 1 vial utuh -> stok menjadi 2.3 vial (2 vial 3 ml)
    ds.saveResepForKunjungan('k-suntik-2', [
      {
        id: 'res-suntik-2',
        kunjungan_id: 'k-suntik-2',
        obat_id: cef.id,
        jumlah_per_minum: 1,
        frekuensi_per_hari: 1,
        lama_hari: 1,
        jumlah_diberikan: 1,
        satuan_pemberian: 'vial',
        potong_stok: true,
      },
    ]);
    assert.equal(ds.getMasterObatById(cef.id)?.stok_saat_ini, 2.3);
    assert.equal(
      formatVialDanMl(ds.getMasterObatById(cef.id)!.stok_saat_ini!, 10, 'vial'),
      '2 vial 3 ml'
    );
  });

  it('otomatis mendeteksi semua obat vial non-infus, mengekstrak ml dari kekuatan, dan menyimpan isi vial sekali dari Input Harian', async () => {
    assert.equal(parseVialMlFromStrength('500 mg / 10 ml'), 10);
    assert.equal(parseVialMlFromStrength('150 mg / 15 ml'), 15);
    assert.equal(parseVialMlFromStrength('2,5 ml'), 2.5);
    assert.equal(parseVialMlFromStrength('10 mg/ml'), 0);

    // Semua vial non-infus otomatis menjadi kandidat suntik ml meski masih mode_pemakaian = 'standar'
    assert.equal(
      isVialSuntikCandidate({
        nama: 'Metamizole sodium',
        kekuatan: '500 mg / 10 ml',
        satuan_terkecil: 'vial',
        mode_pemakaian: 'standar',
      }),
      true
    );
    assert.equal(
      resolveEffectiveVialMl({
        nama: 'Metamizole sodium',
        kekuatan: '500 mg / 10 ml',
        satuan_terkecil: 'vial',
        isi_per_vial_ml: 0,
      }),
      10
    );

    // Cairan infus bersatuan vial tetap dikecualikan dari suntik ml
    assert.equal(
      isVialSuntikCandidate({
        nama: 'Paracetamol Infus',
        kekuatan: '100 ml',
        satuan_terkecil: 'vial',
        mode_pemakaian: 'standar',
      }),
      false
    );

    const ds = new DataStore();
    await ds.bulkImportMasterObat(
      [
        {
          nama: 'Sidiadryl',
          kekuatan: '150 mg / 15 ml',
          satuan_terkecil: 'vial',
          isi_per_kotak: 10,
          isi_per_strip: 0,
          isi_per_vial_ml: 0,
          mode_pemakaian: 'standar',
          stok_saat_ini: 11,
          aktif: true,
        },
        {
          nama: 'Obat Vial Tanpa Ml',
          kekuatan: '1 g',
          satuan_terkecil: 'vial',
          isi_per_kotak: 1,
          isi_per_strip: 0,
          isi_per_vial_ml: 0,
          mode_pemakaian: 'standar',
          stok_saat_ini: 5,
          aktif: true,
        },
      ],
      true
    );

    const allObat = ds.getMasterObatList(false);
    const sidiadryl = allObat.find((o) => o.nama === 'Sidiadryl')!;
    assert.equal(sidiadryl.mode_pemakaian, 'suntik');
    assert.equal(sidiadryl.isi_per_vial_ml, 15);

    const unknownVial = allObat.find((o) => o.nama === 'Obat Vial Tanpa Ml')!;
    assert.equal(unknownVial.mode_pemakaian, 'suntik');
    assert.equal(unknownVial.isi_per_vial_ml, 0);

    // Simulasi input satu kali kapasitas ml dari popup Input Harian
    const updatedUnknown = ds.updateObatVialConfig(unknownVial.id, 5);
    assert.equal(updatedUnknown.isi_per_vial_ml, 5);
    assert.equal(updatedUnknown.mode_pemakaian, 'suntik');
    assert.equal(ds.getMasterObatById(unknownVial.id)?.isi_per_vial_ml, 5);
  });
});
