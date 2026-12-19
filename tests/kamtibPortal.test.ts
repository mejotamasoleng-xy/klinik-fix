import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoomMoveSourceLabel,
  determineBlokFromKamar,
  formatRoomDuration,
  formatRoomLocation,
  formatWitaLogTimestamp,
  getDaysInRoom,
  hasKamar11Warning,
  hasKamar7SentenceWarning,
  isWbpArchived,
  normalizeRoomText,
  resolveBlokValue,
} from '../src/lib/kamtibRoomUtils';
import {
  createSessionToken,
  hashPasswordScrypt,
  verifyPasswordScrypt,
  verifySessionToken,
} from '../src/middleware/auth';
import { store } from '../src/lib/storage';
import type { KunjunganItem, WbpItem } from '../src/types';

describe('Portal Kamtib — Utilitas Kamar & Blok', () => {
  it('menormalisasi teks kamar ke huruf kapital seragam dan membatasi panjang', () => {
    assert.equal(normalizeRoomText('  Kamar   10  '), 'KAMAR 10');
    assert.equal(normalizeRoomText('tamping'), 'TAMPING');
    assert.equal(normalizeRoomText('Tamping'), 'TAMPING');
    assert.equal(normalizeRoomText('lansia'), 'LANSIA');
    assert.equal(normalizeRoomText('maximum'), 'MAXIMUM');
    assert.equal(normalizeRoomText('maksimum'), 'MAXIMUM');
    assert.equal(normalizeRoomText('max'), 'MAXIMUM');
    assert.equal(normalizeRoomText('07'), '7');
    assert.equal(normalizeRoomText('-'), '');
    assert.equal(normalizeRoomText(null), '');
    assert.equal(normalizeRoomText('A'.repeat(80)).length, 60);
  });

  it('menentukan blok secara akurat dari nomor atau label kamar', () => {
    assert.equal(determineBlokFromKamar('1'), 'Blok Bawah');
    assert.equal(determineBlokFromKamar('7'), 'Blok Bawah');
    assert.equal(determineBlokFromKamar('LANSIA'), 'Blok Bawah');
    assert.equal(determineBlokFromKamar('Maximum'), 'Blok Bawah');
    assert.equal(determineBlokFromKamar('8'), 'Blok Atas');
    assert.equal(determineBlokFromKamar('14'), 'Blok Atas');
    assert.equal(determineBlokFromKamar('TAMPING'), 'Blok Atas');
    assert.equal(determineBlokFromKamar('-'), '');
    assert.equal(determineBlokFromKamar(''), '');
    assert.equal(determineBlokFromKamar('Ruang Khusus'), '');
  });

  it('memakai blok eksplisit bila ada, dan fallback ke deteksi otomatis dari kamar', () => {
    assert.equal(resolveBlokValue('Blok Khusus', '3'), 'Blok Khusus');
    assert.equal(resolveBlokValue('', '10'), 'Blok Atas');
    assert.equal(resolveBlokValue('   ', 'LANSIA'), 'Blok Bawah');
  });

  it('memformat timestamp WITA, label sumber perpindahan, dan lokasi kamar', () => {
    const sampleDate = new Date('2026-06-15T01:05:00.000Z'); // 09:05 WITA (UTC+8)
    const formatted = formatWitaLogTimestamp(sampleDate);
    assert.equal(formatted.tanggal, '15/06/2026');
    assert.equal(formatted.jam, '09:05');
    assert.equal(formatted.waktu, sampleDate.toISOString());

    assert.equal(buildRoomMoveSourceLabel('manual'), 'Pindah Manual');
    assert.equal(buildRoomMoveSourceLabel('massal'), 'Pindah Massal');
    assert.equal(buildRoomMoveSourceLabel('sidb'), 'Update SIDB');
    assert.equal(buildRoomMoveSourceLabel('klinik'), 'Klinik');
    assert.equal(buildRoomMoveSourceLabel('lain'), 'lain');

    assert.equal(formatRoomLocation('Blok Atas', '10'), 'Blok Atas · Kamar 10');
    assert.equal(formatRoomLocation('', '3'), 'Kamar 3');
    assert.equal(formatRoomLocation('Blok Bawah', ''), 'Blok Bawah');
    assert.equal(formatRoomLocation('', ''), 'Belum berkamar');
  });
});

describe('Portal Kamtib — Password Hash Scrypt & Isolasi Role Token', () => {
  before(() => {
    process.env.SESSION_SECRET = 'test-kamtib-klinik-dompu-secret-key-2026';
  });

  it('membuat hash scrypt unik dengan salt dan memverifikasi sandi dengan benar', async () => {
    const plain = 'SandiKamtibUji#2026';
    const hash1 = await hashPasswordScrypt(plain);
    const hash2 = await hashPasswordScrypt(plain);

    assert.ok(hash1.startsWith('scrypt$'));
    assert.notEqual(hash1, hash2);

    assert.equal(await verifyPasswordScrypt(plain, hash1), true);
    assert.equal(await verifyPasswordScrypt('salah-sandi', hash1), false);
    assert.equal(await verifyPasswordScrypt(plain, hash1.slice(0, -1) + (hash1.endsWith('0') ? '1' : '0')), false);
    assert.equal(await verifyPasswordScrypt(plain, 'invalid-format'), false);
  });

  it('menyimpan dan memverifikasi klaim role kamtib dan klinik pada token sesi', async () => {
    const kamtibTok = await createSessionToken('kamtib', 60_000, 'kamtib');
    const klinikTok = await createSessionToken('klinik', 60_000, 'klinik');

    const verifiedKamtib = await verifySessionToken(kamtibTok.token);
    const verifiedKlinik = await verifySessionToken(klinikTok.token);

    assert.equal(verifiedKamtib?.role, 'kamtib');
    assert.equal(verifiedKamtib?.sub, 'kamtib');
    assert.equal(verifiedKlinik?.role, 'klinik');
    assert.equal(verifiedKlinik?.sub, 'klinik');

    // Mengubah payload role menjadi klinik tanpa tanda tangan ulang harus ditolak
    const [, sig] = kamtibTok.token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: 'kamtib', role: 'klinik', iat: Date.now(), exp: Date.now() + 60_000 })
    ).toString('base64url');
    assert.equal(await verifySessionToken(`${forgedPayload}.${sig}`), null);
  });
});

describe('Integrasi Klinik–Kamtib — Presedensi Kamar Aktif & Riwayat Kunjungan Lama', () => {
  it('menampilkan kamar terbaru dari Kamtib pada data WBP tanpa mengubah kamar kunjungan lama', () => {
    const anyStore = store as unknown as {
      wbpList: WbpItem[];
      kunjunganList: KunjunganItem[];
      version: number;
      cachedWbpList: WbpItem[] | null;
      cachedWbpVersion: number;
    };

    const origWbp = anyStore.wbpList;
    const origKunj = anyStore.kunjunganList;
    const origVer = anyStore.version;

    try {
      const oldVisit: KunjunganItem = {
        id: 'k-test-1',
        wbp_id: 'w-test-1',
        tanggal: '10/01/2026',
        jam_kunjungan: '09:00',
        nama: 'WBP UJI KAMAR',
        nik: '5205010101900001',
        kamar: '2',
        keluhan1: 'Batuk',
        penyakit1: 'ISPA',
        terapi: 'Obat',
        dihapus: false,
        dibuat_pada: '2026-01-10T01:00:00.000Z',
        diubah_pada: '2026-01-10T01:00:00.000Z',
      };

      const kamtibMovedWbp: WbpItem = {
        id: 'w-test-1',
        no: 1,
        no_reg_instansi: 'REG-001',
        nama: 'WBP UJI KAMAR',
        nik: '5205010101900001',
        jenis_kelamin: 'Laki-laki',
        tempat_lahir: 'Dompu',
        tanggal_lahir: '01/01/1990',
        alamat: 'Dompu',
        jenis_kejahatan: 'Pidana Umum',
        kategori: 'Narapidana',
        status_data: 'Aktif',
        batch_bpjs: 'Belum masuk batch',
        kamar: '11',
        kamar_sidb: '11',
        blok: 'Blok Atas',
        sumber_update: 'Kamtib',
        terakhir_diperbarui: '2026-06-01T02:00:00.000Z',
      };

      anyStore.wbpList = [kamtibMovedWbp];
      anyStore.kunjunganList = [oldVisit];
      anyStore.cachedWbpList = null;
      anyStore.cachedWbpVersion = -1;
      anyStore.version = origVer + 1;

      const resolved = store.getWbpList().find((w) => w.id === 'w-test-1');
      assert.equal(resolved?.kamar, '11');
      assert.equal(resolved?.blok, 'Blok Atas');

      // Riwayat kunjungan lama tetap menyimpan kamar saat berobat ('2')
      assert.equal(anyStore.kunjunganList[0].kamar, '2');
    } finally {
      anyStore.wbpList = origWbp;
      anyStore.kunjunganList = origKunj;
      anyStore.cachedWbpList = null;
      anyStore.cachedWbpVersion = -1;
      anyStore.version = origVer + 2;
    }
  });

  it('mengecualikan WBP arsip bebas/pindah dari total aktif namun mempertahankan riwayat rekam medis', () => {
    const anyStore = store as unknown as {
      wbpList: WbpItem[];
      kunjunganList: KunjunganItem[];
      version: number;
      cachedAllWbpList: WbpItem[] | null;
      cachedWbpList: WbpItem[] | null;
      cachedWbpVersion: number;
    };

    const origWbp = anyStore.wbpList;
    const origKunj = anyStore.kunjunganList;
    const origVer = anyStore.version;

    try {
      const base: WbpItem = {
        id: 'w-aktif-1',
        no: 1,
        no_reg_instansi: 'REG-A',
        nama: 'WBP AKTIF',
        nik: '5205010101900010',
        jenis_kelamin: 'Laki-laki',
        tempat_lahir: 'Dompu',
        tanggal_lahir: '01/01/1990',
        alamat: 'Dompu',
        jenis_kejahatan: 'Pidana Umum',
        kategori: 'Narapidana',
        status_data: 'Aktif',
        batch_bpjs: 'Belum masuk batch',
        kamar: 'tamping',
        kamar_sidb: 'tamping',
        blok: 'Blok Atas',
        status_arsip: 'aktif',
      };
      const archived: WbpItem = {
        ...base,
        id: 'w-arsip-1',
        no: 2,
        no_reg_instansi: 'REG-B',
        nama: 'WBP BEBAS',
        nik: '5205010101900011',
        kamar: 'maksimum',
        kamar_sidb: 'maksimum',
        blok: 'Blok Bawah',
        status_arsip: 'arsip',
        alasan_arsip: 'Bebas',
        tanggal_arsip: '15/06/2026',
        catatan_arsip: 'Bebas murni',
      };
      const historicalVisit: KunjunganItem = {
        id: 'k-hist-1',
        wbp_id: 'w-arsip-1',
        tanggal: '01/05/2026',
        jam_kunjungan: '08:30',
        nama: 'WBP BEBAS',
        nik: '5205010101900011',
        kamar: 'MAXIMUM',
        keluhan1: 'Demam',
        penyakit1: 'Febris',
        terapi: 'Paracetamol',
        dihapus: false,
        dibuat_pada: '2026-05-01T00:30:00.000Z',
        diubah_pada: '2026-05-01T00:30:00.000Z',
      };

      anyStore.wbpList = [base, archived];
      anyStore.kunjunganList = [historicalVisit];
      anyStore.cachedAllWbpList = null;
      anyStore.cachedWbpList = null;
      anyStore.cachedWbpVersion = -1;
      anyStore.version = origVer + 1;

      const activeList = store.getWbpList();
      assert.equal(activeList.length, 1);
      assert.equal(activeList[0].id, 'w-aktif-1');
      assert.equal(activeList[0].kamar, 'TAMPING');

      // Pencarian by ID dan rekam medis tetap menemukan WBP arsip
      const foundArchived = store.getWbpById('w-arsip-1');
      assert.equal(foundArchived?.nama, 'WBP BEBAS');
      assert.equal(foundArchived?.kamar, 'MAXIMUM');

      const record = store.getPatientMedicalRecord('w-arsip-1');
      assert.equal(record.patient?.id, 'w-arsip-1');
      assert.equal(record.allVisits.length, 1);
    } finally {
      anyStore.wbpList = origWbp;
      anyStore.kunjunganList = origKunj;
      anyStore.cachedAllWbpList = null;
      anyStore.cachedWbpList = null;
      anyStore.cachedWbpVersion = -1;
      anyStore.version = origVer + 2;
    }
  });
});

describe('Portal Kamtib — Lama di Kamar, Peringatan Kamar 11 & Kamar 7, dan Arsip', () => {
  it('menghitung lama tinggal di kamar dan membiarkan data lama tetap kosong', () => {
    const now = Date.parse('2026-06-20T04:00:00.000Z');
    assert.equal(getDaysInRoom('', now), null);
    assert.equal(getDaysInRoom(null, now), null);
    assert.deepEqual(formatRoomDuration('', now), { days: null, label: '-', sinceLabel: '-' });

    assert.equal(getDaysInRoom('2026-06-20T02:00:00.000Z', now), 0);
    assert.equal(formatRoomDuration('2026-06-20T02:00:00.000Z', now).label, 'Hari ini');

    assert.equal(getDaysInRoom('2026-06-06T04:00:00.000Z', now), 14);
    assert.equal(formatRoomDuration('2026-06-06T04:00:00.000Z', now).label, '14 hari');

    assert.equal(getDaysInRoom('2026-05-31T04:00:00.000Z', now), 20);
  });

  it('mendeteksi peringatan Kamar 11 hanya jika aktif dan sudah >= 14 hari', () => {
    const now = Date.parse('2026-06-20T04:00:00.000Z');
    assert.equal(hasKamar11Warning({ kamar: '11', kamar_sejak: '2026-06-07T04:00:00.000Z' }, now), false); // 13 hari
    assert.equal(hasKamar11Warning({ kamar: '11', kamar_sejak: '2026-06-06T04:00:00.000Z' }, now), true); // 14 hari
    assert.equal(hasKamar11Warning({ kamar: '11', kamar_sejak: '' }, now), false); // data lama tanpa tanggal
    assert.equal(hasKamar11Warning({ kamar: '11', kamar_sejak: '2026-05-01T00:00:00.000Z', status_arsip: 'arsip' }, now), false);
    assert.equal(hasKamar11Warning({ kamar: '10', kamar_sejak: '2026-05-01T00:00:00.000Z' }, now), false);
  });

  it('mendeteksi peringatan Kamar 7 jika kategori Narapidana atau lama pidana/ekspirasi terisi', () => {
    assert.equal(hasKamar7SentenceWarning({ kamar: '7', kategori: 'Narapidana', lama_pidana: '0', tgl_ekspirasi: '' }), true);
    assert.equal(hasKamar7SentenceWarning({ kamar: '7', kategori: 'Tahanan', lama_pidana: '2 tahun', tgl_ekspirasi: '' }), true);
    assert.equal(hasKamar7SentenceWarning({ kamar: '7', kategori: 'Tahanan', lama_pidana: '0', tgl_ekspirasi: '12/12/2028' }), true);
    assert.equal(hasKamar7SentenceWarning({ kamar: '7', kategori: 'Tahanan', lama_pidana: '0', tgl_ekspirasi: '' }), false);
    assert.equal(hasKamar7SentenceWarning({ kamar: '7', kategori: 'Tahanan', lama_pidana: '0 bulan', tgl_ekspirasi: '-' }), false);
    assert.equal(hasKamar7SentenceWarning({ kamar: '7', kategori: 'Narapidana', status_arsip: 'arsip' }), false);
    assert.equal(hasKamar7SentenceWarning({ kamar: '8', kategori: 'Narapidana' }), false);
    assert.equal(isWbpArchived({ status_arsip: 'arsip' }), true);
    assert.equal(isWbpArchived({ status_arsip: 'aktif' }), false);
  });
});
