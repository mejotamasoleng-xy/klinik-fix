import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DataStore,
  calculateUsia,
  dateToInputFormat,
  getEkspirasiStatus,
  inputFormatToDate,
  normalizeDateIndo,
  parseDate,
} from '../src/lib/storage';
import { terbilang } from '../src/lib/laporan/terbilang';
import {
  buildRehabTableXml,
  escapeXml,
  formatIndonesianDate,
  normalizeCounselors,
  normalizeParticipants,
  parseNonNegativeInt,
  validateReportInputs,
} from '../src/lib/laporan/docxGenerator';
import type { RehabTableTemplate, ReportFormsMap } from '../src/lib/laporan/types';

function makeDefaultForms(): ReportFormsMap {
  return {
    fasum: {
      tanggal: '2026-10-09',
      lokasi: 'Masjid At-Taubah',
      objek: 'Pemeriksaan Kebersihan Lingkungan',
      daftar_petugas: 'dr. Andi, Perawat Budi',
    },
    satker: {
      tanggal: '2026-10-09',
      lokasi: 'Lapas Kelas IIB Dompu',
      daftar_petugas: 'dr. Andi',
    },
    sumbangan: {
      tanggal: '2026-10-09',
      jumlah_paket: '25',
      daftar_petugas: 'dr. Andi',
    },
    ckg: {
      tanggal: '2026-10-09',
      jumlah_peserta: '33',
      nama_perawat: 'Budi Santoso, A.Md.Kep',
    },
    rehab: {
      tanggal: '2026-10-09',
      jumlah_ringan: '2',
      jumlah_sedang: '1',
      peserta_text: 'Ahmad\nBudi\nCandra',
      konselor_text: 'Konselor Satu',
    },
  };
}

describe('Tanggal WITA, Ekspirasi & Integritas Arsip Tahunan', () => {
  it('menormalkan berbagai format tanggal ke dd/mm/yyyy dan mengonversi format input HTML', () => {
    assert.equal(normalizeDateIndo('2026-10-09'), '09/10/2026');
    assert.equal(normalizeDateIndo('2026-10-09T14:30:00.000Z'), '09/10/2026');
    assert.equal(normalizeDateIndo('5/3/26'), '05/03/2026');
    assert.equal(normalizeDateIndo('09/10/2026'), '09/10/2026');
    assert.equal(normalizeDateIndo(''), '');

    assert.equal(dateToInputFormat('09/10/2026'), '2026-10-09');
    assert.equal(inputFormatToDate('2026-10-09'), '09/10/2026');

    const parsed = parseDate('09/10/2026');
    assert.ok(parsed instanceof Date);
    assert.equal(parsed.getFullYear(), 2026);
    assert.equal(parsed.getMonth(), 9);
    assert.equal(parsed.getDate(), 9);
  });

  it('menghitung usia & status ekspirasi WBP dengan tepat', () => {
    assert.ok(calculateUsia('01/01/1990') >= 35);
    assert.equal(calculateUsia(''), 0);

    assert.equal(getEkspirasiStatus('').hasDate, false);
    assert.equal(getEkspirasiStatus('').label, 'Belum tercatat');

    const expired = getEkspirasiStatus('01/01/2020');
    assert.equal(expired.hasDate, true);
    assert.equal(expired.isExpired, true);
    assert.match(expired.label, /Sudah Ekspirasi/);

    const farFuture = getEkspirasiStatus('01/01/2099');
    assert.equal(farFuture.hasDate, true);
    assert.equal(farFuture.isExpired, false);
    assert.ok(farFuture.monthsRemaining > 12);
    assert.match(farFuture.label, /Sisa \d+ bulan/);
  });

  it('menggabungkan kunjungan aktif dan arsip tahunan tanpa duplikasi serta menjaga status arsip/hapus', async () => {
    const ds = new DataStore();
    await ds.bulkImportKunjungan(
      [
        {
          id: 'k-2026-a',
          tanggal: '12/10/2026',
          wbp_id: 'w-1',
          nama: 'Ahmad',
          keluhan1: 'Batuk',
          dibuat_pada: '2026-10-12T08:00:00Z',
        },
        {
          id: 'k-2026-del',
          tanggal: '13/10/2026',
          wbp_id: 'w-2',
          nama: 'Budi',
          keluhan1: 'Demam',
          dibuat_pada: '2026-10-13T08:00:00Z',
        },
      ],
      true
    );

    // Soft delete lalu pulihkan
    assert.equal(ds.softDeleteKunjungan('k-2026-del'), true);
    assert.equal(ds.getCalculatedKunjungan(false).length, 1);
    assert.equal(ds.getCalculatedKunjungan(true).length, 2);

    // Hydrate cache arsip tahun 2024 (berisi 1 arsip lama dan 1 duplikat id dengan data aktif)
    ds.hydrateArchiveYearCache(
      2024,
      [
        {
          id: 'k-2024-old',
          tanggal: '2024-05-20',
          wbp_id: 'w-1',
          nama: 'Ahmad',
          keluhan1: 'Batuk',
          arsip: true,
          arsip_tahun: 2024,
          dibuat_pada: '2024-05-20T08:00:00Z',
        },
        {
          id: 'k-2026-a', // ID sama dengan data aktif -> tidak boleh terhitung ganda
          tanggal: '12/10/2026',
          wbp_id: 'w-1',
          nama: 'Ahmad',
          keluhan1: 'Batuk',
          dibuat_pada: '2026-10-12T08:00:00Z',
        },
      ],
      []
    );

    assert.equal(ds.isArchiveYearLoaded(2024), true);

    const activeAnd2024 = ds.getCalculatedKunjunganForYears([2024, 2026], false);
    assert.equal(activeAnd2024.length, 2);
    assert.ok(activeAnd2024.some((k) => k.id === 'k-2024-old' && k.tanggal === '20/05/2024'));

    // Rekam medis pasien menggabungkan kunjungan aktif & ekstra arsip tanpa duplikasi
    const archivedOnly = activeAnd2024.filter((k) => k.id === 'k-2024-old');
    const medRecord = ds.getPatientMedicalRecord('Ahmad', [
      ...archivedOnly,
      activeAnd2024.find((k) => k.id === 'k-2026-a')!,
    ]);
    assert.equal(medRecord.totalVisits, 2);

    // Ringkasan tahun aktif/dihapus
    const summaries = ds.getArchiveYearSummaries();
    const sum2026 = summaries.find((s) => s.year === 2026)!;
    assert.equal(sum2026.activeCount, 1);
    assert.equal(sum2026.deletedCount, 1);

    // Pulihkan kunjungan yang dihapus
    assert.equal(ds.restoreKunjungan('k-2026-del'), true);
    assert.equal(ds.getCalculatedKunjungan(false).length, 2);
  });

  it('mengagregasi mutasi stok per tahun, merakit paket arsip tahunan, serta membersihkan data farmasi secara terarah', async () => {
    const ds = new DataStore();
    await ds.bulkImportMasterObat([], true);
    const { data: obat } = ds.saveMasterObat({
      nama: 'Amoxicillin',
      kekuatan: '500 mg',
      satuan_terkecil: 'kapsul',
      isi_per_kotak: 100,
      isi_per_strip: 10,
      stok_saat_ini: 120,
      aktif: true,
    });
    await ds.bulkImportKunjungan(
      [
        {
          id: 'k-2025-1',
          tanggal: '15/06/2025',
          wbp_id: 'w-1',
          nama: 'Pasien 2025',
          keluhan1: 'Batuk',
          dibuat_pada: '2025-06-15T08:00:00Z',
        },
        {
          id: 'k-2026-1',
          tanggal: '10/01/2026',
          wbp_id: 'w-2',
          nama: 'Pasien 2026',
          keluhan1: 'Demam',
          dibuat_pada: '2026-01-10T08:00:00Z',
        },
      ],
      true
    );

    ds.saveResepForKunjungan('k-2025-1', [
      {
        id: 'res-2025-1',
        kunjungan_id: 'k-2025-1',
        obat_id: obat.id,
        jumlah_diberikan: 10,
        potong_stok: false,
      },
    ]);

    await ds.catatStokMasuk({
      obat_id: obat.id,
      jumlah: 50,
      satuan_mode: 'satuan',
      tanggal: '2025-07-01',
      keterangan: 'Dropping 2025',
    });
    await ds.catatStokMasuk({
      obat_id: obat.id,
      jumlah: 30,
      satuan_mode: 'satuan',
      tanggal: '2026-02-01',
      keterangan: 'Dropping 2026',
    });

    const summaries = ds.getArchiveYearSummaries();
    const s2025 = summaries.find((s) => s.year === 2025)!;
    const s2026 = summaries.find((s) => s.year === 2026)!;
    assert.equal(s2025.activeCount, 1);
    assert.equal(s2025.mutasiActiveCount, 1);
    assert.equal(s2026.activeCount, 1);
    assert.equal(s2026.mutasiActiveCount, 1);

    const pkg2025 = await ds.fetchArchiveYearPackage(2025);
    assert.equal(pkg2025.year, 2025);
    assert.equal(pkg2025.kunjungan.length, 1);
    assert.equal(pkg2025.kunjungan[0].id, 'k-2025-1');
    assert.equal(pkg2025.resep_obat.length, 1);
    assert.equal(pkg2025.stok_obat_mutasi.length, 1);
    assert.equal(pkg2025.stok_obat_mutasi[0].keterangan, 'Dropping 2025');

    // Hapus mutasi tanpa nolkan saldo (120 + 50 + 30 = 200)
    await ds.clearStokMutasi(false);
    assert.equal(ds.getStokMutasiList().length, 0);
    assert.equal(ds.getMasterObatList()[0].stok_saat_ini, 200);

    // Hapus mutasi dengan nolkan saldo
    await ds.clearStokMutasi(true);
    assert.equal(ds.getMasterObatList()[0].stok_saat_ini, 0);

    // Hapus semua farmasi -> kunjungan tetap ada
    await ds.clearAllFarmasi();
    assert.equal(ds.getMasterObatList().length, 0);
    assert.equal(ds.getResepObatList().length, 0);
    assert.equal(ds.getStokMutasiList().length, 0);
    assert.equal(ds.getRawKunjungan().length, 2);
  });
});

describe('Helper Laporan DOCX & Terbilang Indonesia', () => {
  it('mengubah angka bulat >= 0 menjadi kata bilangan bahasa Indonesia yang baku', () => {
    assert.equal(terbilang(0), 'nol');
    assert.equal(terbilang(7), 'tujuh');
    assert.equal(terbilang(11), 'sebelas');
    assert.equal(terbilang(17), 'tujuh belas');
    assert.equal(terbilang(33), 'tiga puluh tiga');
    assert.equal(terbilang(100), 'seratus');
    assert.equal(terbilang(205), 'dua ratus lima');
    assert.equal(terbilang(1000), 'seribu');
    assert.equal(terbilang(1999), 'seribu sembilan ratus sembilan puluh sembilan');
    assert.equal(terbilang(250300), 'dua ratus lima puluh ribu tiga ratus');
    assert.equal(terbilang(1000000), 'satu juta');

    assert.throws(() => terbilang(-1));
    assert.throws(() => terbilang(12.5));
    assert.throws(() => terbilang(Number.NaN));
  });

  it('memformat tanggal laporan Indonesia dan menolak tanggal kalender tidak valid', () => {
    const valid = formatIndonesianDate('2026-10-09');
    assert.deepEqual(valid, {
      tanggal: '09 Oktober 2026',
      hari: 'Jumat',
      bulanUpper: 'OKTOBER',
      tahun: '2026',
    });

    assert.equal(formatIndonesianDate('2025-02-29'), null); // bukan tahun kabisat
    assert.equal(formatIndonesianDate('09-10-2026'), null);
    assert.equal(formatIndonesianDate(''), null);
  });

  it('menormalkan daftar peserta, konselor, angka non-negatif, dan XML escape', () => {
    assert.deepEqual(normalizeParticipants(' ahmad \n\n budi saputra \r\n'), ['AHMAD', 'BUDI SAPUTRA']);
    assert.deepEqual(normalizeCounselors(' dr. Sinta \n  Ns. Raka '), ['dr. Sinta', 'Ns. Raka']);
    assert.equal(parseNonNegativeInt('0'), 0);
    assert.equal(parseNonNegativeInt(' 42 '), 42);
    assert.equal(parseNonNegativeInt('-1'), null);
    assert.equal(parseNonNegativeInt('3.5'), null);
    assert.equal(parseNonNegativeInt('abc'), null);
    assert.equal(escapeXml('A & B <"1"> \'2\''), 'A &amp; B &lt;&quot;1&quot;&gt; &apos;2&apos;');
  });

  it('merakit XML tabel peserta rehabilitasi untuk N=1, N=2, dan N>=3 dengan aman', () => {
    const tpl: RehabTableTemplate = {
      tblOpen: '<tbl>',
      header: '<hdr/>',
      firstRow: '<first nama="{NAMA}">{KONSELOR_PARAGRAPHS}</first>',
      middleRow: '<mid nama="{NAMA}"/>',
      lastRow: '<last nama="{NAMA}"/>',
      konselorParagraph: '<k>{KONSELOR}</k>',
      tblClose: '</tbl>',
    };

    const xml1 = buildRehabTableXml(['A & B'], ['Dr. X'], tpl);
    assert.equal(xml1, '<tbl><hdr/><first nama="A &amp; B"><k>Dr. X</k></first></tbl>');

    const xml2 = buildRehabTableXml(['Satu', 'Dua'], ['K1', 'K2'], tpl);
    assert.equal(xml2, '<tbl><hdr/><first nama="Satu"><k>K1</k><k>K2</k></first><last nama="Dua"/></tbl>');

    const xml4 = buildRehabTableXml(['P1', 'P2', 'P3', 'P4'], ['K1'], tpl);
    assert.equal(
      xml4,
      '<tbl><hdr/><first nama="P1"><k>K1</k></first><mid nama="P2"/><mid nama="P3"/><last nama="P4"/></tbl>'
    );

    assert.throws(() => buildRehabTableXml([], ['K1'], tpl));
    assert.throws(() => buildRehabTableXml(['P1'], [], tpl));
  });

  it('memvalidasi kelengkapan input form laporan & slot foto sebelum generate DOCX', () => {
    const forms = makeDefaultForms();
    const emptyPhotos = { fasum: {}, satker: {}, sumbangan: {}, ckg: {}, rehab: {} };
    const kolase = {
      fasum: { mode: 'auto' as const, photos: [null, null, null, null], readyFile: null, customWatermarkFile: null, previewUrl: null },
      sumbangan: { mode: 'ready' as const, photos: [null, null, null, null], readyFile: null, customWatermarkFile: null, previewUrl: null },
    };

    // Valid form + missing 4 collage photos
    const fasumCheck = validateReportInputs({
      reportKey: 'fasum',
      forms,
      photosByReport: emptyPhotos,
      kolaseByReport: kolase,
      detectedSlots: [],
    });
    assert.equal(fasumCheck.errors.length, 0);
    assert.equal(fasumCheck.missingPhotoSlots.length, 4);

    // Invalid trailing dot on daftar_petugas & invalid rehab count mismatch
    forms.satker.daftar_petugas = 'dr. Andi.';
    const satkerErr = validateReportInputs({
      reportKey: 'satker',
      forms,
      photosByReport: emptyPhotos,
      kolaseByReport: kolase,
      detectedSlots: [{ name: 'FOTO_1', index: 1, cx: 100, cy: 100, aspectRatio: 1, rId: 'rId1', targetPath: 'word/media/image1.jpeg' }],
    });
    assert.ok(satkerErr.errors.some((e) => e.includes('tanda titik')));
    assert.deepEqual(satkerErr.missingPhotoSlots, ['Foto 1']);

    forms.rehab.jumlah_sedang = '3'; // 2 + 3 = 5 != 3 nama peserta
    const rehabErr = validateReportInputs({
      reportKey: 'rehab',
      forms,
      photosByReport: emptyPhotos,
      kolaseByReport: kolase,
      detectedSlots: [],
    });
    assert.ok(rehabErr.errors.some((e) => e.includes('harus sama persis')));
  });
});
