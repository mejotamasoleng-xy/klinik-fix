import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DataStore, determineBlokByKamar, normalizeDateIndo } from '../src/lib/storage';
import {
  analyzeWbpRowMatch,
  computeWbpSelectiveMergePlan,
  detectWbpFileColumns,
  WbpImportFieldKey,
} from '../src/lib/wbpSelectiveImport';
import { WbpItem } from '../src/types';

function makeExistingWbp(overrides: Partial<WbpItem> = {}): WbpItem {
  return {
    id: 'wbp-1',
    no: 1,
    nik: '5205010101900001',
    no_reg_instansi: 'BI.001/2025',
    nama: 'Ahmad Fauzi',
    jenis_kelamin: 'Laki-laki',
    tempat_lahir: 'Dompu',
    tanggal_lahir: '01/01/1990',
    alamat: 'Jalan Soekarno Hatta Desa Kareke Dompu',
    jenis_kejahatan: 'Pencurian',
    kategori: 'Narapidana',
    blok: 'Cendrawasih',
    kamar: 'C2',
    kamar_sidb: 'C2',
    status_data: 'Aktif',
    batch_bpjs: 'Oktober',
    ...overrides,
  };
}

describe('Impor WBP Selektif (Kolom, Pencocokan NIK/Nama/Alamat & Konflik)', () => {
  it('mendeteksi variasi header kolom file Excel/CSV secara otomatis', () => {
    const headers = ['Nama Lengkap', 'No KTP', 'Alamat Asal', 'Kamar Hunian', 'Batch BPJS'];
    const rows = [
      {
        'Nama Lengkap': 'Budi',
        'No KTP': '5205010101900002',
        'Alamat Asal': 'Desa Bali Dompu',
        'Kamar Hunian': 'A1',
        'Batch BPJS': 'November',
      },
    ];
    const detected = detectWbpFileColumns(headers, rows);
    assert.equal(detected.nama.headerName, 'Nama Lengkap');
    assert.equal(detected.nik.headerName, 'No KTP');
    assert.equal(detected.alamat.headerName, 'Alamat Asal');
    assert.equal(detected.kamar.headerName, 'Kamar Hunian');
    assert.equal(detected.batch_bpjs.headerName, 'Batch BPJS');
    assert.equal(detected.pekerjaan.headerName, null);
  });

  it('mengklasifikasikan kecocokan pasti, perlu tinjauan (koreksi NIK/Nama atau beda alamat), dan WBP baru', () => {
    const existingList: WbpItem[] = [
      makeExistingWbp({
        id: 'wbp-ahmad',
        nik: '5205010101900001',
        nama: 'Ahmad Fauzi',
        alamat: 'Jalan Soekarno Hatta Desa Kareke Dompu',
      }),
      makeExistingWbp({
        id: 'wbp-budi',
        no: 2,
        nik: '5205010202920002',
        no_reg_instansi: 'BI.002/2025',
        nama: 'Budi Santoso',
        alamat: 'Desa Wawonduru Kecamatan Woja Dompu',
      }),
    ];

    const headers = ['NIK', 'Nama', 'Alamat'];
    const rows = [
      // 0: Cocok pasti NIK & Nama
      { NIK: '5205010101900001', Nama: 'Ahmad Fauzi', Alamat: 'Desa Kareke Dompu' },
      // 1: Koreksi NIK (NIK di file baru, Nama & Alamat cocok) -> review
      { NIK: '5205010202929999', Nama: 'Budi Santoso', Alamat: 'Desa Wawonduru Woja Dompu' },
      // 2: Nama sama, tetapi Alamat bertolak belakang -> review
      { NIK: '', Nama: 'Ahmad Fauzi', Alamat: 'Kecamatan Kempo Sumbawa Barat' },
      // 3: WBP Baru
      { NIK: '5205010909950009', Nama: 'Zulkifli Rahman', Alamat: 'Desa Rasabou Huu' },
    ];
    const detected = detectWbpFileColumns(headers, rows);

    const r0 = analyzeWbpRowMatch(0, rows[0], detected, existingList);
    assert.equal(r0.status, 'exact');
    assert.equal(r0.suggestedWbp?.id, 'wbp-ahmad');

    const r1 = analyzeWbpRowMatch(1, rows[1], detected, existingList);
    assert.equal(r1.status, 'review');
    assert.equal(r1.suggestedWbp?.id, 'wbp-budi');
    assert.match(r1.reason, /NIK berbeda/);

    const r2 = analyzeWbpRowMatch(2, rows[2], detected, existingList);
    assert.equal(r2.status, 'review');
    assert.equal(r2.suggestedWbp?.id, 'wbp-ahmad');
    assert.match(r2.reason, /Alamat berbeda/);

    const r3 = analyzeWbpRowMatch(3, rows[3], detected, existingList);
    assert.equal(r3.status, 'new');
    assert.equal(r3.suggestedWbp, null);
  });

  it('mengisi kolom kosong secara otomatis, menahan konflik jika tidak dicentang, dan menjaga ID WBP serta WBP lain', async () => {
    const existingWbp = makeExistingWbp({
      id: 'wbp-preserve-id',
      no: 5,
      nik: '5205010101900001',
      nama: 'Ahmad Fauzi',
      alamat: 'Alamat Lama Akurat',
      pekerjaan: '', // kosong -> harus terisi otomatis
      kamar: 'C2',
      blok: 'Cendrawasih',
      batch_bpjs: 'Oktober', // sudah ada di aplikasi -> jangan tertimpa jika tidak dicentang
    });
    const otherUntouched = makeExistingWbp({
      id: 'wbp-other',
      no: 6,
      nik: '5205019999990006',
      nama: 'Pasien Lain Tidak Di File',
    });

    const headers = ['NIK', 'Nama', 'Alamat', 'Pekerjaan', 'Kamar', 'Batch BPJS'];
    const rows = [
      {
        NIK: '5205010101900001',
        Nama: 'Ahmad Fauzi',
        Alamat: 'Alamat Baru Dari File',
        Pekerjaan: 'Petani',
        Kamar: 'A1',
        'Batch BPJS': 'Belum masuk batch',
      },
      {
        NIK: '5205010808940008',
        Nama: 'Rizky Pratama',
        Alamat: 'Desa Matua Woja',
        Pekerjaan: 'Nelayan',
        Kamar: '10',
        'Batch BPJS': 'November',
      },
    ];
    const detected = detectWbpFileColumns(headers, rows);
    const analyses = rows.map((r, i) =>
      analyzeWbpRowMatch(i, r, detected, [existingWbp, otherUntouched])
    );

    // User memilih semua kolom kecuali Batch BPJS, dan hanya mencentang konflik Kamar (bukan Alamat)
    const selectedColumns = new Set<WbpImportFieldKey>([
      'nik',
      'nama',
      'alamat',
      'pekerjaan',
      'kamar',
    ]);
    const overwriteDecisions: Record<string, boolean> = {
      '0::kamar': true, // Kamar disetujui timpa ke A1 -> Blok otomatis jadi Blok Bawah
      // 0::alamat dibiarkan false -> Alamat Lama Akurat tetap dipertahankan
    };

    const plan = computeWbpSelectiveMergePlan({
      rows,
      analyses,
      detected,
      selectedColumns,
      existingList: [existingWbp, otherUntouched],
      rowOverrides: {},
      overwriteDecisions,
      determineBlokFn: determineBlokByKamar,
      normalizeDateFn: normalizeDateIndo,
    });

    assert.equal(plan.newItems.length, 1);
    assert.equal(plan.updatedItems.length, 1);
    assert.equal(plan.autoFills.length, 1);
    assert.equal(plan.autoFills[0].field, 'pekerjaan');
    assert.equal(plan.conflicts.length, 2); // alamat & kamar (batch_bpjs tidak dipilih jadi tidak masuk konflik)
    assert.equal(plan.selectedOverwriteCount, 1);

    const updated = plan.updatedItems[0];
    assert.equal(updated.id, 'wbp-preserve-id');
    assert.equal(updated.no, 5);
    assert.equal(updated.pekerjaan, 'Petani'); // auto-fill kosong
    assert.equal(updated.alamat, 'Alamat Lama Akurat'); // konflik ditahan
    assert.equal(updated.kamar, 'A1'); // konflik dicentang
    assert.equal(updated.blok, 'Blok Bawah'); // blok ikut diperbarui otomatis
    assert.equal(updated.batch_bpjs, 'Oktober'); // kolom tidak dipilih tetap utuh

    // WBP baru tidak mewarisi Batch BPJS karena kolom batch_bpjs tidak dipilih -> fallback aman
    assert.equal(plan.newItems[0].nama, 'Rizky Pratama');
    assert.equal(plan.newItems[0].batch_bpjs, 'Belum masuk batch');
    assert.equal(plan.newItems[0].blok, 'Blok Atas');

    // Uji eksekusi di DataStore: WBP yang tidak ada di file tetap utuh
    const ds = new DataStore();
    await ds.bulkImportWbp([existingWbp, otherUntouched], true);
    await ds.bulkImportWbpSelective({
      newItems: plan.newItems,
      updatedItems: plan.updatedItems,
    });

    const finalList = ds.getWbpList();
    assert.equal(finalList.length, 3);
    assert.ok(finalList.some((w) => w.id === 'wbp-other' && w.nama === 'Pasien Lain Tidak Di File'));
    const reloadedUpdated = finalList.find((w) => w.id === 'wbp-preserve-id')!;
    assert.equal(reloadedUpdated.pekerjaan, 'Petani');
    assert.equal(reloadedUpdated.alamat, 'Alamat Lama Akurat');
    assert.equal(reloadedUpdated.kamar, 'A1');
  });
});
