import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DataStore, determineBlokByKamar } from '../src/lib/storage';
import type { CalculatedKunjungan, KunjunganItem } from '../src/types';

function createCleanStore() {
  const ds = new DataStore();
  // Reset kunjungan list cleanly via bulkImportKunjungan([], true) without calling window APIs
  return ds;
}

describe('Rumus Klinis & Pemetaan ICD-10', () => {
  it('memetakan keluhan terdaftar secara tepat (case-insensitive & trimmed)', async () => {
    const ds = createCleanStore();
    await ds.bulkImportPenyakit(
      [
        { kategori: 'Pernapasan', penyakit: 'ISPA', jenis: 'Menular', urutan: 1 },
        { kategori: 'Kulit', penyakit: 'Dermatitis', jenis: 'Tidak Menular', urutan: 2 },
      ],
      true
    );
    await ds.bulkImportReferensi(
      [
        {
          keluhan: 'Batuk Pilek',
          masuk_penyakit: 'ISPA',
          kode_icd10: 'J06.9',
          nama_icd10: 'Acute upper respiratory infection, unspecified',
          jenis: 'Menular',
        },
        {
          keluhan: 'Gatal-gatal',
          masuk_penyakit: 'Dermatitis',
          kode_icd10: 'L30.9',
          nama_icd10: 'Dermatitis, unspecified',
          jenis: 'Tidak Menular',
        },
      ],
      true
    );

    const exact = ds.resolveComplaint('Batuk Pilek');
    assert.equal(exact.penyakit, 'ISPA');
    assert.equal(exact.icd10, 'J06.9');
    assert.equal(exact.jenis, 'Menular');

    const normalized = ds.resolveComplaint('  batuk pilek  ');
    assert.equal(normalized.penyakit, 'ISPA');
    assert.equal(normalized.icd10, 'J06.9');

    const unknown = ds.resolveComplaint('Keluhan Aneh Tidak Terdaftar');
    assert.equal(unknown.penyakit, 'CEK REFERENSI');
    assert.equal(unknown.icd10, 'CEK REFERENSI');

    const empty = ds.resolveComplaint('   ');
    assert.equal(empty.penyakit, '');
  });

  it('menyinkronkan perubahan jenis penyakit ke referensi dan hasil kalkulasi kunjungan', async () => {
    const ds = createCleanStore();
    await ds.bulkImportPenyakit(
      [{ id: 'pen-1', kategori: 'Kulit', penyakit: 'Scabies', jenis: 'Tidak Menular', urutan: 1 } as any],
      true
    );
    await ds.bulkImportReferensi(
      [
        {
          keluhan: 'Kudis / Gatal Malam',
          masuk_penyakit: 'Scabies',
          kode_icd10: 'B86',
          nama_icd10: 'Scabies',
          jenis: 'Tidak Menular',
        },
      ],
      true
    );

    // Ubah klasifikasi Scabies menjadi Menular
    ds.updatePenyakit('pen-1', { jenis: 'Menular' });
    const resolved = ds.resolveComplaint('Kudis / Gatal Malam');
    assert.equal(resolved.jenis, 'Menular');
  });

  it('menghitung pasien unik (deduplikasi NIK, wbp_id, nama) & metrik penyakit dengan akurat', async () => {
    const ds = createCleanStore();
    await ds.bulkImportPenyakit(
      [
        { kategori: 'Pernapasan', penyakit: 'ISPA', jenis: 'Menular', urutan: 1 },
        { kategori: 'Pencernaan', penyakit: 'Gastritis', jenis: 'Tidak Menular', urutan: 2 },
      ],
      true
    );
    await ds.bulkImportReferensi(
      [
        {
          keluhan: 'Batuk',
          masuk_penyakit: 'ISPA',
          kode_icd10: 'J06.9',
          nama_icd10: 'Acute URI',
          jenis: 'Menular',
        },
        {
          keluhan: 'Pilek',
          masuk_penyakit: 'ISPA',
          kode_icd10: 'J00',
          nama_icd10: 'Nasopharyngitis',
          jenis: 'Menular',
        },
        {
          keluhan: 'Nyeri Lambung',
          masuk_penyakit: 'Gastritis',
          kode_icd10: 'K29.7',
          nama_icd10: 'Gastritis',
          jenis: 'Tidak Menular',
        },
      ],
      true
    );

    await ds.bulkImportWbp(
      [
        {
          id: 'wbp-1',
          no: 1,
          nik: '5205010101900001',
          no_reg_instansi: 'REG-001',
          nama: 'Ahmad Fauzi',
          jenis_kelamin: 'Laki-laki',
          tempat_lahir: 'Dompu',
          tanggal_lahir: '01/01/1990',
          alamat: 'Dompu',
          jenis_kejahatan: 'Pidana Umum',
          kategori: 'Narapidana',
          blok: 'Blok Bawah',
          kamar: '3',
          kamar_sidb: '3',
          status_data: 'Aktif',
          batch_bpjs: 'Juli',
        },
      ],
      true
    );

    const visits: KunjunganItem[] = [
      // Pasien 1 (wbp-1) datang 2x dengan keluhan menular & tidak menular
      {
        id: 'k-1',
        tanggal: '01/10/2026',
        wbp_id: 'wbp-1',
        nama: 'Ahmad Fauzi',
        nik: '5205010101900001',
        keluhan1: 'Batuk',
        keluhan2: 'Pilek', // sama-sama memetakan ke ISPA -> tidak boleh dihitung 2x di casesByDisease
        keluhan3: 'Nyeri Lambung',
        kamar: '3',
        dibuat_pada: '2026-10-01T08:00:00Z',
      },
      {
        id: 'k-2',
        tanggal: '05/10/2026',
        wbp_id: 'wbp-1',
        nama: 'Ahmad Fauzi',
        keluhan1: 'Nyeri Lambung',
        kamar: '3',
        dibuat_pada: '2026-10-05T08:00:00Z',
      },
      // Pasien 2 belum terdaftar di direktori WBP (hanya NIK/nama) dengan keluhan tidak terdaftar
      {
        id: 'k-3',
        tanggal: '06/10/2026',
        wbp_id: '',
        nama: 'Budi Santoso',
        nik: '5205010202910002',
        keluhan1: 'Keluhan Asing',
        kamar: 'Tamping 1',
        dibuat_pada: '2026-10-06T08:00:00Z',
      },
      // Pasien 2 datang lagi tanpa NIK (hanya nama case-berbeda) -> kunci berbeda jika NIK tidak dikirim,
      // sedangkan kalau NIK sama harus terdeduplikasi
      {
        id: 'k-4',
        tanggal: '07/10/2026',
        wbp_id: '',
        nama: 'budi santoso',
        nik: ' 5205010202910002 ',
        keluhan1: 'Batuk',
        kamar: 'Tamping 1',
        dibuat_pada: '2026-10-07T08:00:00Z',
      },
    ];

    await ds.bulkImportKunjungan(visits, true);
    const calculated = ds.getCalculatedKunjungan(false);
    assert.equal(calculated.length, 4);

    // CEK REFERENSI terdeteksi pada k-3
    const k3 = calculated.find((c) => c.id === 'k-3')!;
    assert.equal(k3.penyakit1, 'CEK REFERENSI');
    assert.equal(k3.status_wbp, 'TIDAK DITEMUKAN');

    const metrics = ds.calculateMetrics(calculated);
    assert.equal(metrics.totalKunjungan, 4);
    assert.equal(metrics.pasienUnikCount, 2); // Ahmad Fauzi (wbp-1) & Budi Santoso (nik:5205010202910002)
    assert.equal(metrics.kunjunganPerPasien, 2);
    assert.equal(metrics.unregisteredCount, 2); // k-3 and k-4

    // ISPA muncul di k-1 (Batuk+Pilek => 1 kasus) dan k-4 (Batuk => 1 kasus) => 2 kasus, 2 pasien unik
    assert.equal(metrics.casesByDisease['ISPA'], 2);
    assert.equal(metrics.patientsByDisease['ISPA'].size, 2);
    // Gastritis muncul di k-1 dan k-2 => 2 kasus, 1 pasien unik (wbp-1)
    assert.equal(metrics.casesByDisease['Gastritis'], 2);
    assert.equal(metrics.patientsByDisease['Gastritis'].size, 1);
    // CEK REFERENSI tidak masuk casesByDisease
    assert.equal(metrics.casesByDisease['CEK REFERENSI'], undefined);

    // Kasus Menular: k-1 & k-4 => 2 kunjungan menular, 2 pasien unik menular
    assert.equal(metrics.totalKasusMenular, 2);
    assert.equal(metrics.pasienUnikMenular, 2);
    // Total diagnosa: k-1 (3: Batuk, Pilek, Nyeri Lambung) + k-2 (1) + k-3 (0, CEK REFERENSI diabaikan) + k-4 (1) = 5
    assert.equal(metrics.totalDiagnosa, 5);
    assert.equal(metrics.totalDiagnosaMenular, 3);
    assert.equal(metrics.totalDiagnosaTidakMenular, 2);
  });

  it('memprioritaskan kunci kanonik pasien: wbp.id > wbp_id > nik > nama', () => {
    const ds = createCleanStore();
    assert.equal(
      ds.getCanonicalPatientKey({ wbp: { id: 'wbp-99' }, wbp_id: 'wbp-1', nik: '123', nama: 'Adi' }),
      'wbp-99'
    );
    assert.equal(ds.getCanonicalPatientKey({ wbp_id: ' wbp-1 ', nik: '123', nama: 'Adi' }), 'wbp-1');
    assert.equal(ds.getCanonicalPatientKey({ nik: ' 5205ABC ', nama: 'Adi' }), 'nik:5205abc');
    assert.equal(ds.getCanonicalPatientKey({ nama: '  Ahmad Yani  ' }), 'name:ahmad yani');
    assert.equal(ds.getCanonicalPatientKey({}), '');
  });

  it('mendeteksi duplikat tanggal yang sama dan pasien sering berobat', async () => {
    const ds = createCleanStore();
    ds.updatePengaturan({ batas_sering_berobat_kali: 3, periode_sering_hari: 7 });

    const visits: KunjunganItem[] = [
      { id: 'v-1', tanggal: '01/10/2026', wbp_id: 'w1', nama: 'Pasien A', keluhan1: 'Batuk', dibuat_pada: '2026-10-01' },
      { id: 'v-2', tanggal: '01/10/2026', wbp_id: 'w1', nama: 'Pasien A', keluhan1: 'Batuk', dibuat_pada: '2026-10-01' },
      { id: 'v-3', tanggal: '04/10/2026', wbp_id: 'w1', nama: 'Pasien A', keluhan1: 'Batuk', dibuat_pada: '2026-10-04' },
    ];
    await ds.bulkImportKunjungan(visits, true);

    const calc = ds.getCalculatedKunjungan(false);
    const v1 = calc.find((v) => v.id === 'v-1')!;
    const v2 = calc.find((v) => v.id === 'v-2')!;
    const v3 = calc.find((v) => v.id === 'v-3')!;

    assert.equal(v1.is_duplicate, true);
    assert.equal(v2.is_duplicate, true);
    assert.equal(v3.is_duplicate, false);
    assert.equal(v3.frequent_count, 3);
    assert.equal(v3.is_frequent, true);
  });

  it('mengklasifikasikan blok kamar Lapas secara konsisten', () => {
    assert.equal(determineBlokByKamar('Tamping 1'), 'Blok Atas');
    assert.equal(determineBlokByKamar('Kamar Tamping Dapur'), 'Blok Atas');
    assert.equal(determineBlokByKamar('8'), 'Blok Atas');
    assert.equal(determineBlokByKamar('Kamar 14'), 'Blok Atas');

    assert.equal(determineBlokByKamar('1'), 'Blok Bawah');
    assert.equal(determineBlokByKamar('Kamar 7'), 'Blok Bawah');
    assert.equal(determineBlokByKamar('Lansia'), 'Blok Bawah');
    assert.equal(determineBlokByKamar('Maximum Security'), 'Blok Bawah');

    assert.equal(determineBlokByKamar(''), '');
    assert.equal(determineBlokByKamar('-'), '');
    assert.equal(determineBlokByKamar('kosong'), '');
    assert.equal(determineBlokByKamar('15'), '');
  });

  it('mengembalikan metrik nol secara aman untuk daftar kunjungan kosong', () => {
    const ds = createCleanStore();
    const empty: CalculatedKunjungan[] = [];
    const metrics = ds.calculateMetrics(empty);
    assert.equal(metrics.totalKunjungan, 0);
    assert.equal(metrics.pasienUnikCount, 0);
    assert.equal(metrics.kunjunganPerPasien, 0);
    assert.equal(metrics.totalKasusMenular, 0);
  });
});
