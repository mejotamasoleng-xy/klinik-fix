import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DataStore, formatSetaraKotak } from '../src/lib/storage';

describe('Farmasi: Konversi Kotak/Strip & Validasi Master Obat', () => {
  it('menghitung konversi setara kotak dan strip dengan pembulatan ke bawah (tanpa bulat ke atas)', () => {
    // 1 kotak = 100 tablet, 1 strip = 10 tablet
    assert.equal(formatSetaraKotak(0, 100, 'tablet', 10), '0 tablet');
    assert.equal(formatSetaraKotak(45, 100, 'tablet', 0), '45 tablet');
    assert.equal(formatSetaraKotak(45, 100, 'tablet', 10), '4 strip + 5 tablet');
    assert.equal(formatSetaraKotak(20, 100, 'tablet', 10), '2 strip');
    assert.equal(formatSetaraKotak(100, 100, 'tablet', 10), '1 kotak');
    assert.equal(formatSetaraKotak(135, 100, 'tablet', 10), '1 kotak + 3 strip + 5 tablet');
    assert.equal(formatSetaraKotak(205, 100, 'kapsul', 10), '2 kotak + 5 kapsul');
    assert.equal(formatSetaraKotak(300, 100, 'tablet', 0), '3 kotak');

    // Batas angka tidak valid / negatif / strip = 1
    assert.equal(formatSetaraKotak(-15, 100, 'tablet', 10), '0 tablet');
    assert.equal(formatSetaraKotak(12, 0, 'botol', 0), '12 botol');
    assert.equal(formatSetaraKotak(12, 10, 'tablet', 1), '1 kotak + 2 tablet');
  });

  it('memvalidasi aturan input Master Obat dan menolak duplikasi nama + kekuatan', async () => {
    const ds = new DataStore();
    await ds.bulkImportMasterObat([], true);

    const created = ds.saveMasterObat({
      nama: '  Paracetamol ',
      kekuatan: '500  mg ',
      satuan_terkecil: 'tablet',
      isi_per_kotak: 100,
      isi_per_strip: 10,
      aktif: true,
    });

    assert.equal(created.success, true);
    assert.equal(created.data.nama, 'Paracetamol');
    assert.equal(created.data.kekuatan, '500 mg');

    // Duplikat dengan spasi/huruf kapital berbeda harus ditolak
    assert.throws(() => {
      ds.saveMasterObat({
        nama: 'paracetamol',
        kekuatan: '500 mg',
        satuan_terkecil: 'tablet',
        isi_per_kotak: 100,
        isi_per_strip: 10,
        aktif: true,
      });
    }, /sudah terdaftar/);

    // Kekuatan berbeda diizinkan
    const second = ds.saveMasterObat({
      nama: 'Paracetamol',
      kekuatan: 'Sirup 60 ml',
      satuan_terkecil: 'botol',
      isi_per_kotak: 24,
      isi_per_strip: 0,
      aktif: true,
    });
    assert.equal(second.data.isi_per_strip, 0);

    // Validasi aturan strip dan kotak
    assert.throws(() => {
      ds.saveMasterObat({
        nama: 'Amoxicillin',
        kekuatan: '500 mg',
        satuan_terkecil: 'kapsul',
        isi_per_kotak: 0,
        isi_per_strip: 0,
        aktif: true,
      });
    }, /lebih dari 0/);

    assert.throws(() => {
      ds.saveMasterObat({
        nama: 'Amoxicillin',
        kekuatan: '500 mg',
        satuan_terkecil: 'kapsul',
        isi_per_kotak: 100,
        isi_per_strip: 1,
        aktif: true,
      });
    }, /minimal 2/);

    assert.throws(() => {
      ds.saveMasterObat({
        nama: 'Amoxicillin',
        kekuatan: '500 mg',
        satuan_terkecil: 'kapsul',
        isi_per_kotak: 10,
        isi_per_strip: 10,
        aktif: true,
      });
    }, /lebih kecil dari isi per 1 kotak/);
  });

  it('melindungi Master Obat yang sudah diresepkan dan menggabungkan resep arsip tahunan tanpa duplikasi', async () => {
    const ds = new DataStore();
    await ds.bulkImportMasterObat([], true);
    const { data: obatPct } = ds.saveMasterObat({
      nama: 'Paracetamol',
      kekuatan: '500 mg',
      satuan_terkecil: 'tablet',
      isi_per_kotak: 100,
      isi_per_strip: 10,
      aktif: true,
    });
    const obatId = obatPct.id;
    await ds.bulkImportKunjungan(
      [
        {
          id: 'k-aktif-1',
          tanggal: '10/10/2026',
          wbp_id: 'w-1',
          nama: 'Pasien Uji',
          keluhan1: 'Demam',
          dibuat_pada: '2026-10-10T09:00:00Z',
        },
      ],
      true
    );

    ds.saveResepForKunjungan('k-aktif-1', [
      {
        id: 'res-aktif-1',
        kunjungan_id: 'k-aktif-1',
        obat_id: obatId,
        jumlah_per_minum: 1,
        frekuensi_per_hari: 3,
        lama_hari: 3,
        jumlah_diberikan: 10,
        aturan_pakai: 'Sesudah makan',
      },
    ]);

    assert.equal(ds.isObatUsedInResep(obatId), true);
    assert.equal(ds.getResepCountByObatId(obatId), 1);

    // Tidak boleh dihapus tanpa force
    assert.throws(() => ds.deleteMasterObat(obatId, false), /TIDAK boleh dihapus/);

    // Hydrate arsip tahun 2025 (berisi 1 resep baru & 1 ID duplikat dari aktif untuk menguji dedupe)
    ds.hydrateArchiveYearCache(
      2025,
      [
        {
          id: 'k-arsip-2025',
          tanggal: '2025-11-15',
          wbp_id: 'w-1',
          nama: 'Pasien Uji',
          keluhan1: 'Demam',
          arsip: true,
          arsip_tahun: 2025,
          dibuat_pada: '2025-11-15T09:00:00Z',
        },
      ],
      [
        {
          id: 'res-aktif-1', // sengaja duplikat ID
          kunjungan_id: 'k-aktif-1',
          obat_id: obatId,
          jumlah_diberikan: 99,
        },
        {
          id: 'res-arsip-2025',
          kunjungan_id: 'k-arsip-2025',
          obat_id: obatId,
          jumlah_diberikan: 25,
        },
      ]
    );

    const combined = ds.getResepObatListForYears([2025, 2026]);
    assert.equal(combined.length, 2);
    const totalTablet = combined.reduce((sum, item) => sum + item.jumlah_diberikan, 0);
    assert.equal(totalTablet, 35); // 10 + 25 (ID duplikat diabaikan)

    // Cek enrichment dari Master Obat
    const arsipResep = combined.find((r) => r.id === 'res-arsip-2025')!;
    assert.equal(arsipResep.obat_nama, 'Paracetamol 500 mg');
    assert.equal(arsipResep.isi_per_kotak, 100);
    assert.equal(arsipResep.isi_per_strip, 10);
    assert.equal(formatSetaraKotak(totalTablet, arsipResep.isi_per_kotak!, arsipResep.satuan_terkecil!, arsipResep.isi_per_strip), '3 strip + 5 tablet');
  });
});
