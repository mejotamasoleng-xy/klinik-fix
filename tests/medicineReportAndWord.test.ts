import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import {
  formatKemasanDenganTotal,
  formatKeluarObatLabel,
  buildMedicineSummaryRows,
  buildMedicineDailyRows,
} from '../src/lib/medicineReportUtils';
import { buildWordReportBlob } from '../src/lib/wordReport';
import type { CalculatedKunjungan, MasterObatItem, ResepObatItem } from '../src/types';

function makeVisit(id: string, tanggal: string, nama = 'Pasien Uji'): CalculatedKunjungan {
  return {
    id,
    tanggal,
    wbp_id: `wbp-${id}`,
    nama,
    keluhan1: 'Demam',
    penyakit1: 'Observasi Febris',
    status_wbp: 'Aktif',
    batch_bpjs: 'Juli',
    is_duplicate: false,
    is_frequent: false,
    dibuat_pada: '2026-10-01T08:00:00Z',
  };
}

describe('medicineReportUtils - Format Kemasan & Agregasi Laporan Obat', () => {
  it('memformat jumlah ke kotak/strip/satuan disertai total dalam kurung secara akurat', () => {
    assert.equal(
      formatKemasanDenganTotal(521, 100, 'tablet', 10),
      '5 kotak 2 strip 1 tablet (521 tablet)'
    );
    assert.equal(
      formatKemasanDenganTotal(520, 100, 'tablet', 10),
      '5 kotak 2 strip (520 tablet)'
    );
    assert.equal(
      formatKemasanDenganTotal(20, 100, 'tablet', 10),
      '2 strip (20 tablet)'
    );
    assert.equal(formatKemasanDenganTotal(5, 100, 'tablet', 10), '5 tablet');
    assert.equal(formatKemasanDenganTotal(0, 100, 'tablet', 10), '0 tablet');
    assert.equal(formatKemasanDenganTotal(-3, 100, 'tablet', 10), '-3 tablet');

    assert.equal(
      formatKeluarObatLabel({
        totalKeluar: 15,
        isiPerKotak: 1,
        satuan: 'tetes',
        isiPerStrip: 0,
      }),
      '15 tetes (Pemakaian Klinik)'
    );
    assert.equal(
      formatKeluarObatLabel({
        totalKeluar: 0,
        isiPerKotak: 1,
        satuan: 'oles',
        isiPerStrip: 0,
      }),
      '0 oles'
    );
  });

  it('menyertakan semua obat aktif (termasuk 0 keluar) & obat non-aktif yang keluar pada periode serta mendukung sorting', () => {
    const masterObatList: MasterObatItem[] = [
      {
        id: 'ob-1',
        nama: 'Paracetamol',
        kekuatan: '500 mg',
        satuan_terkecil: 'tablet',
        isi_per_kotak: 100,
        isi_per_strip: 10,
        stok_saat_ini: 521,
        stok_minimum: 50,
        aktif: true,
      },
      {
        id: 'ob-2',
        nama: 'Amoxicillin',
        kekuatan: '500 mg',
        satuan_terkecil: 'kapsul',
        isi_per_kotak: 100,
        isi_per_strip: 10,
        stok_saat_ini: 12,
        stok_minimum: 20,
        aktif: true,
      },
      {
        id: 'ob-3',
        nama: 'Vitamin C',
        kekuatan: '50 mg',
        satuan_terkecil: 'tablet',
        isi_per_kotak: 100,
        isi_per_strip: 10,
        stok_saat_ini: 0,
        stok_minimum: 10,
        aktif: true,
      },
      {
        id: 'ob-4',
        nama: 'Obat Lama Terpakai',
        kekuatan: '10 mg',
        satuan_terkecil: 'tablet',
        isi_per_kotak: 100,
        isi_per_strip: 10,
        stok_saat_ini: 5,
        stok_minimum: 10,
        aktif: false,
      },
      {
        id: 'ob-5',
        nama: 'Obat Nonaktif Kosong',
        kekuatan: '5 mg',
        satuan_terkecil: 'tablet',
        isi_per_kotak: 100,
        isi_per_strip: 10,
        stok_saat_ini: 30,
        stok_minimum: 10,
        aktif: false,
      },
    ];

    const v1 = makeVisit('k-1', '10/10/2026');
    const v2 = makeVisit('k-2', '12/10/2026');
    const visitMap = new Map<string, CalculatedKunjungan>([
      [v1.id, v1],
      [v2.id, v2],
    ]);

    const resepEntries: ResepObatItem[] = [
      { id: 'r-1', kunjungan_id: 'k-1', obat_id: 'ob-1', jumlah_diberikan: 520 },
      { id: 'r-2', kunjungan_id: 'k-2', obat_id: 'ob-4', jumlah_diberikan: 10 },
      { id: 'r-3', kunjungan_id: 'k-outside', obat_id: 'ob-5', jumlah_diberikan: 5 },
    ];

    const byName = buildMedicineSummaryRows({
      masterObatList,
      resepEntries,
      visitMap,
      sortBy: 'name_asc',
    });

    assert.equal(byName.length, 4);
    assert.deepEqual(
      byName.map((r) => r.obatId),
      ['ob-2', 'ob-4', 'ob-1', 'ob-3']
    );

    const pct = byName.find((r) => r.obatId === 'ob-1')!;
    assert.equal(pct.totalKeluarLabel, '5 kotak 2 strip (520 tablet)');
    assert.equal(pct.sisaStokLabel, '5 kotak 2 strip 1 tablet (521 tablet)');
    assert.equal(pct.isLowStock, false);

    const amox = byName.find((r) => r.obatId === 'ob-2')!;
    assert.equal(amox.totalKeluar, 0);
    assert.equal(amox.totalKeluarLabel, '0 kapsul');
    assert.equal(amox.sisaStokLabel, '1 strip 2 kapsul (12 kapsul)');
    assert.equal(amox.isLowStock, true);
    assert.equal(amox.isOutOfStock, false);

    const vitC = byName.find((r) => r.obatId === 'ob-3')!;
    assert.equal(vitC.sisaStokLabel, '0 tablet');
    assert.equal(vitC.isOutOfStock, true);
    assert.equal(vitC.isLowStock, true);

    const byTotalDesc = buildMedicineSummaryRows({
      masterObatList,
      resepEntries,
      visitMap,
      sortBy: 'total_desc',
    });
    assert.deepEqual(
      byTotalDesc.map((r) => r.obatId),
      ['ob-1', 'ob-4', 'ob-2', 'ob-3']
    );

    const byStokAsc = buildMedicineSummaryRows({
      masterObatList,
      resepEntries,
      visitMap,
      sortBy: 'stok_asc',
    });
    assert.deepEqual(
      byStokAsc.map((r) => r.obatId),
      ['ob-3', 'ob-4', 'ob-2', 'ob-1']
    );
  });

  it('mengagregasi rincian harian per tanggal dan obat dengan sisa stok terkini', () => {
    const masterObatList: MasterObatItem[] = [
      {
        id: 'ob-1',
        nama: 'Paracetamol',
        kekuatan: '500 mg',
        satuan_terkecil: 'tablet',
        isi_per_kotak: 100,
        isi_per_strip: 10,
        stok_saat_ini: 250,
        stok_minimum: 20,
        aktif: true,
      },
      {
        id: 'ob-2',
        nama: 'Betadine',
        kekuatan: '30 ml',
        satuan_terkecil: 'botol',
        isi_per_kotak: 1,
        isi_per_strip: 0,
        stok_saat_ini: 8,
        stok_minimum: 5,
        aktif: true,
      },
    ];

    const v1 = makeVisit('k-1', '15/10/2026');
    const v2 = makeVisit('k-2', '15/10/2026');
    const v3 = makeVisit('k-3', '10/10/2026');
    const visitMap = new Map<string, CalculatedKunjungan>([
      [v1.id, v1],
      [v2.id, v2],
      [v3.id, v3],
    ]);

    const resepEntries: ResepObatItem[] = [
      { id: 'r-1', kunjungan_id: 'k-1', obat_id: 'ob-1', jumlah_diberikan: 15 },
      { id: 'r-2', kunjungan_id: 'k-2', obat_id: 'ob-1', jumlah_diberikan: 10 },
      {
        id: 'r-3',
        kunjungan_id: 'k-3',
        obat_id: 'ob-2',
        jumlah_diberikan: 5,
        satuan_pemberian: 'tetes',
      },
    ];

    const daily = buildMedicineDailyRows({
      masterObatList,
      resepEntries,
      visitMap,
    });

    assert.equal(daily.length, 2);
    assert.equal(daily[0].tanggal, '10/10/2026');
    assert.equal(daily[0].totalKeluarLabel, '5 tetes (Pemakaian Klinik)');
    assert.equal(daily[0].sisaStokLabel, '8 kotak (8 botol)');

    assert.equal(daily[1].tanggal, '15/10/2026');
    assert.equal(daily[1].totalKeluar, 25);
    assert.equal(daily[1].totalKeluarLabel, '2 strip 5 tablet (25 tablet)');
    assert.equal(daily[1].sisaStokLabel, '2 kotak 5 strip (250 tablet)');
  });

  it('menggabungkan salep satuan tube + oles klinik serta entri duplikat nama+kekuatan menjadi 1 baris di Ringkasan, namun tetap pisah per satuan di Rincian Harian', () => {
    const masterObatList: MasterObatItem[] = [
      {
        id: 'salep-1',
        nama: 'Hydrocortisone Salep',
        kekuatan: '2,5%',
        satuan_terkecil: 'tube',
        isi_per_kotak: 24,
        isi_per_strip: 0,
        stok_saat_ini: 10,
        stok_minimum: 3,
        mode_pemakaian: 'oles',
        aktif: true,
      },
      {
        id: 'salep-1-old',
        nama: 'hydrocortisone   salep ',
        kekuatan: ' 2,5% ',
        satuan_terkecil: 'tube',
        isi_per_kotak: 24,
        isi_per_strip: 0,
        stok_saat_ini: 5,
        stok_minimum: 3,
        mode_pemakaian: 'standar',
        aktif: false,
      },
      {
        id: 'salep-2-a',
        nama: 'Mikonazol Krim',
        kekuatan: '2%',
        satuan_terkecil: 'tube',
        isi_per_kotak: 10,
        isi_per_strip: 0,
        stok_saat_ini: 4,
        stok_minimum: 2,
        aktif: true,
      },
      {
        id: 'salep-2-b',
        nama: 'Mikonazol Krim',
        kekuatan: '2%',
        satuan_terkecil: 'tube',
        isi_per_kotak: 10,
        isi_per_strip: 0,
        stok_saat_ini: 3,
        stok_minimum: 2,
        aktif: true,
      },
    ];

    const v1 = makeVisit('k-1', '15/10/2026');
    const v2 = makeVisit('k-2', '15/10/2026');
    const v3 = makeVisit('k-3', '16/10/2026');
    const visitMap = new Map<string, CalculatedKunjungan>([
      [v1.id, v1],
      [v2.id, v2],
      [v3.id, v3],
    ]);

    const resepEntries: ResepObatItem[] = [
      {
        id: 'r-1',
        kunjungan_id: 'k-1',
        obat_id: 'salep-1-old',
        jumlah_diberikan: 1,
        satuan_pemberian: 'tube',
      },
      {
        id: 'r-2',
        kunjungan_id: 'k-2',
        obat_id: 'salep-1',
        jumlah_diberikan: 3,
        satuan_pemberian: 'Oles',
      },
      {
        id: 'r-3',
        kunjungan_id: 'k-3',
        obat_id: 'salep-2-b',
        jumlah_diberikan: 2,
      },
    ];

    const summary = buildMedicineSummaryRows({
      masterObatList,
      resepEntries,
      visitMap,
    });

    // Hanya boleh ada 2 baris: Hydrocortisone Salep 2,5% dan Mikonazol Krim 2%
    assert.equal(summary.length, 2);

    const hydro = summary.find((r) => r.obatId === 'salep-1')!;
    assert.equal(hydro.totalKeluar, 4);
    assert.equal(hydro.totalKeluarLabel, '1 tube + 3 oles (Pemakaian Klinik)');
    assert.equal(hydro.sisaStok, 10);
    assert.equal(hydro.sisaStokLabel, '10 tube');

    const miko = summary.find((r) => r.obatId === 'salep-2-a')!;
    assert.equal(miko.totalKeluar, 2);
    assert.equal(miko.totalKeluarLabel, '2 tube');
    assert.equal(miko.sisaStok, 7);

    // Filter memilih ID aktif tetap menjaring resep dari ID lama yg nama+kekuatannya sama
    const filteredSummary = buildMedicineSummaryRows({
      masterObatList,
      resepEntries,
      visitMap,
      selectedObatIds: ['salep-1'],
    });
    assert.equal(filteredSummary.length, 1);
    assert.equal(filteredSummary[0].totalKeluarLabel, '1 tube + 3 oles (Pemakaian Klinik)');

    // Rincian Harian tetap memisahkan baris per satuan (tube vs oles) pada tanggal yang sama
    const daily = buildMedicineDailyRows({
      masterObatList,
      resepEntries,
      visitMap,
    });
    assert.equal(daily.length, 3);
    assert.equal(daily[0].tanggal, '15/10/2026');
    assert.equal(daily[0].totalKeluarLabel, '3 oles (Pemakaian Klinik)');
    assert.equal(daily[1].tanggal, '15/10/2026');
    assert.equal(daily[1].totalKeluarLabel, '1 tube');
    assert.equal(daily[2].tanggal, '16/10/2026');
    assert.equal(daily[2].totalKeluarLabel, '2 tube');
  });
});

describe('wordReport - Pembuatan Dokumen Word (.docx) Resmi', () => {
  it('menghasilkan arsip DOCX valid dengan Kop Surat, logo opsional, tabel w:tblHeader, XML escape, dan tanda tangan', async () => {
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const blobWithLogo = await buildWordReportBlob(
      {
        title: 'LAPORAN PENGELUARAN & STOK OBAT',
        subtitle: 'Klinik Pratama Lapas Kelas IIB Dompu',
        periode: 'Periode: Oktober 2026',
        orientation: 'portrait',
        tables: [
          {
            headers: ['No', 'Nama Obat', 'Total Keluar', 'Sisa Stok'],
            rows: [
              ['1', 'Amoxicillin & Clavulanate <500mg>', '1 kotak (100 tablet)', '2 kotak (200 tablet)'],
            ],
            alignCenterCols: [0],
            alignRightCols: [2, 3],
          },
        ],
        notes: ['Seluruh item aktif tercatat.'],
        signature: {
          showLeft: true,
          leftTitle: 'Mengetahui,',
          leftRole: 'Kepala Lapas',
          leftName: 'Pejabat Penguji',
          leftNip: 'NIP. 198001012005011001',
          rightDate: 'Dompu, 31 Oktober 2026',
          rightRole: 'Penanggung Jawab Klinik',
          rightName: 'dr. Uji Klinik',
          rightNip: 'NIP. 199002022015031002',
        },
      },
      fakePng
    );

    assert.ok(blobWithLogo.size > 0);
    const buf = new Uint8Array(await blobWithLogo.arrayBuffer());
    const zip = new PizZip(buf);

    assert.ok(zip.file('[Content_Types].xml'));
    assert.ok(zip.file('_rels/.rels'));
    assert.ok(zip.file('word/_rels/document.xml.rels'));
    assert.ok(zip.file('word/styles.xml'));
    assert.ok(zip.file('word/document.xml'));
    assert.ok(zip.file('word/media/emblem.png'));

    const docXml = zip.file('word/document.xml')!.asText();
    assert.match(docXml, /KEMENTERIAN IMIGRASI DAN PEMASYARAKATAN RI/);
    assert.match(docXml, /LEMBAGA PEMASYARAKATAN KELAS IIB DOMPU/);
    assert.match(docXml, /<w:tblHeader\/>/);
    assert.match(docXml, /Amoxicillin &amp; Clavulanate &lt;500mg&gt;/);
    assert.match(docXml, /dr\. Uji Klinik/);
    assert.match(docXml, /Pejabat Penguji/);

    const relsXml = zip.file('word/_rels/document.xml.rels')!.asText();
    assert.match(relsXml, /media\/emblem\.png/);

    // Pastikan mode tanpa logo tetap menghasilkan DOCX valid tanpa referensi rId2
    const blobWithoutLogo = await buildWordReportBlob(
      {
        title: 'LAPORAN TEST',
        tables: [{ headers: ['No', 'Item'], rows: [] }],
      },
      null
    );
    const zipNoLogo = new PizZip(new Uint8Array(await blobWithoutLogo.arrayBuffer()));
    assert.equal(zipNoLogo.file('word/media/emblem.png'), null);
    const docXmlNoLogo = zipNoLogo.file('word/document.xml')!.asText();
    assert.match(docXmlNoLogo, /Tidak ada data untuk periode ini\./);
    assert.doesNotMatch(docXmlNoLogo, /r:embed="rId2"/);
  });
});
