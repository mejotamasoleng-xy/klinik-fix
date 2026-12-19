/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { ResepObatItem } from '../types/index.ts';

// Mandatory users table per cloudsql-setup skill
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// Master Warga Binaan Pemasyarakatan (DATA_WBP - 30 Kolom Lengkap)
export const wbp = pgTable('wbp', {
  id: text('id').primaryKey(),
  no: integer('no'),
  nik: text('nik'),
  noRegInstansi: text('no_reg_instansi'),
  nama: text('nama').notNull(),
  jenisKelamin: text('jenis_kelamin').default('Laki-laki'),
  tempatLahir: text('tempat_lahir'),
  tanggalLahir: text('tanggal_lahir'),
  alamat: text('alamat'),
  namaAyah: text('nama_ayah'),
  namaIbu: text('nama_ibu'),
  pekerjaan: text('pekerjaan'),
  jenisKejahatan: text('jenis_kejahatan'),
  kategori: text('kategori').default('Narapidana'),
  lamaPidana: text('lama_pidana'),
  tanggalMasuk: text('tanggal_masuk'),
  tglEkspirasi: text('tgl_ekspirasi'),
  blok: text('blok').default(''),
  kamar: text('kamar').default(''),
  kamarSidb: text('kamar_sidb').default(''),
  lokasiSel: text('lokasi_sel'),
  tglSuratPenahanan: text('tgl_surat_penahanan'),
  nomorSuratPenahanan: text('nomor_surat_penahanan'),
  statusData: text('status_data').default('Aktif'),
  batchBpjs: text('batch_bpjs').default('Belum masuk batch'),
  statusSkrining: text('status_skrining'),
  kendalaBpjs: text('kendala_bpjs'),
  dasarPbi: text('dasar_pbi'),
  catatanPenggabungan: text('catatan_penggabungan'),
  perluDicek: boolean('perlu_dicek').default(false),
  statusArsip: text('status_arsip').notNull().default('aktif'), // 'aktif' | 'arsip'
  alasanArsip: text('alasan_arsip').default(''), // 'Bebas' | 'Pindah' | ''
  tanggalArsip: text('tanggal_arsip').default(''), // dd/mm/yyyy
  catatanArsip: text('catatan_arsip').default(''),
  kamarSejak: text('kamar_sejak').default(''), // ISO timestamp, empty for legacy rows
  catatanKamar11: text('catatan_kamar_11').default(''),
  catatanKamar11Pada: text('catatan_kamar_11_pada').default(''),
  catatanKamar11Oleh: text('catatan_kamar_11_oleh').default(''),
  sumberUpdate: text('sumber_update'),
  terakhirDiperbarui: text('terakhir_diperbarui'),
  dibuatPada: text('dibuat_pada'),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_wbp_status_arsip_kamar').on(t.statusArsip, t.kamar),
  index('idx_wbp_nik').on(t.nik),
]);

// Catatan Kunjungan Rawat Jalan Harian (INPUT_HARIAN)
export const kunjungan = pgTable('kunjungan', {
  id: text('id').primaryKey(),
  tanggal: text('tanggal').notNull(), // dd/mm/yyyy
  jamKunjungan: text('jam_kunjungan'), // HH:mm WITA
  wbpId: text('wbp_id').references(() => wbp.id, { onDelete: 'set null' }),
  nama: text('nama').notNull(),
  nik: text('nik'),
  kamar: text('kamar').default(''),
  keluhan1: text('keluhan1'),
  keluhan2: text('keluhan2'),
  keluhan3: text('keluhan3'),
  penyakit1: text('penyakit1'),
  jenis1: text('jenis1'),
  penyakit2: text('penyakit2'),
  jenis2: text('jenis2'),
  penyakit3: text('penyakit3'),
  jenis3: text('jenis3'),
  terapi: text('terapi'),
  dokterPemeriksa: text('dokter_pemeriksa'),
  perawat: text('perawat'),
  catatan: text('catatan'),
  dihapus: boolean('dihapus').default(false),
  arsip: boolean('arsip').default(false),
  arsipTahun: integer('arsip_tahun'),
  dibuatPada: text('dibuat_pada'),
  diubahPada: text('diubah_pada'),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_kunjungan_arsip_created_at').on(t.arsip, t.createdAt),
  index('idx_kunjungan_wbp_id').on(t.wbpId),
  index('idx_kunjungan_tanggal').on(t.tanggal),
]);

// Master 88+ Penyakit dalam 14 Kategori (DAFTAR_PENYAKIT)
export const daftarPenyakit = pgTable('daftar_penyakit', {
  id: text('id').primaryKey(),
  kategori: text('kategori').notNull(),
  penyakit: text('penyakit').notNull(),
  jenis: text('jenis').notNull(), // Menular / Tidak Menular
  urutan: integer('urutan').notNull(),
});

// Master Referensi ICD-10 (REFERENSI_ICD10)
export const referensiIcd10 = pgTable('referensi_icd10', {
  id: text('id').primaryKey(),
  keluhan: text('keluhan').notNull(),
  masukPenyakit: text('masuk_penyakit'),
  kodeIcd10: text('kode_icd10'),
  namaIcd10: text('nama_icd10'),
  jenis: text('jenis').default('Tidak Menular'),
  catatan: text('catatan'),
});

// Pengaturan Aplikasi & Ambang Batas Klinis
export const pengaturanApp = pgTable('pengaturan_app', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
});

// Audit Log Aktivitas Petugas
export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  waktu: text('waktu').notNull(),
  aksi: text('aksi').notNull(),
  rincian: text('rincian').notNull(),
  perangkat: text('perangkat'),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_audit_logs_created_at').on(t.createdAt),
]);

// Riwayat Pembaruan SIDB
export const sidbHistory = pgTable('sidb_history', {
  id: text('id').primaryKey(),
  tanggal: text('tanggal').notNull(),
  namaFile: text('nama_file').notNull(),
  totalBaris: integer('total_baris').default(0),
  wbpBaru: integer('wbp_baru').default(0),
  wbpDiperbarui: integer('wbp_diperbarui').default(0),
  wbpDitandaiCek: integer('wbp_ditandai_cek').default(0),
  createdAt: timestamp('created_at').defaultNow(),
});

// Master Data Obat & Sediaan (MASTER_OBAT)
export const masterObat = pgTable('master_obat', {
  id: text('id').primaryKey(),
  nama: text('nama').notNull(),
  kekuatan: text('kekuatan').notNull(),
  satuanTerkecil: text('satuan_terkecil').notNull(),
  isiPerKotak: integer('isi_per_kotak').notNull(),
  isiPerStrip: integer('isi_per_strip').notNull().default(0),
  isiPerVialMl: doublePrecision('isi_per_vial_ml').notNull().default(0),
  stokSaatIni: doublePrecision('stok_saat_ini').notNull().default(0),
  stokMinimum: doublePrecision('stok_minimum').notNull().default(10),
  modePemakaian: text('mode_pemakaian').notNull().default('standar'),
  aktif: boolean('aktif').default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

// Log Mutasi Stok Obat (STOK_OBAT_MUTASI: stok masuk, stok opname & pemakaian kemasan klinik)
export const stokObatMutasi = pgTable('stok_obat_mutasi', {
  id: text('id').primaryKey(),
  obatId: text('obat_id').notNull(),
  tipe: text('tipe').notNull(), // 'masuk' | 'opname' | 'pakai_klinik'
  jumlahPerubahan: doublePrecision('jumlah_perubahan').notNull(),
  saldoSebelum: doublePrecision('saldo_sebelum').notNull(),
  saldoSesudah: doublePrecision('saldo_sesudah').notNull(),
  tanggal: text('tanggal').notNull(), // dd/mm/yyyy
  keterangan: text('keterangan'),
  arsip: boolean('arsip').default(false),
  arsipTahun: integer('arsip_tahun'),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_stok_mutasi_obat_arsip').on(t.obatId, t.arsip),
]);

// Catatan Pengeluaran & Resep Obat (RESEP_OBAT)
export const resepObat = pgTable('resep_obat', {
  id: text('id').primaryKey(),
  kunjunganId: text('kunjungan_id').notNull(),
  obatId: text('obat_id').notNull(),
  jumlahPerMinum: text('jumlah_per_minum'),
  frekuensiPerHari: integer('frekuensi_per_hari'),
  lamaHari: integer('lama_hari'),
  jumlahDiberikan: doublePrecision('jumlah_diberikan').notNull(),
  satuanPemberian: text('satuan_pemberian'),
  potongStok: boolean('potong_stok').notNull().default(true),
  aturanPakai: text('aturan_pakai'),
  catatan: text('catatan'),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_resep_obat_kunjungan_id').on(t.kunjunganId),
  index('idx_resep_obat_obat_id').on(t.obatId),
]);

// Sesi Observasi Pasien Sakit (Pantau Berkala)
export const observasi = pgTable('observasi', {
  id: text('id').primaryKey(),
  wbpId: text('wbp_id').references(() => wbp.id, { onDelete: 'set null' }),
  kunjunganId: text('kunjungan_id'),
  nama: text('nama').notNull(),
  nik: text('nik'),
  kamar: text('kamar').default(''),
  tanggalMulai: text('tanggal_mulai').notNull(),
  jamMulai: text('jam_mulai').notNull(),
  alasanObservasi: text('alasan_observasi').notNull(),
  diagnosaAwal: text('diagnosa_awal'),
  status: text('status').notNull().default('aktif'),
  hasilAkhir: text('hasil_akhir'),
  catatanAkhir: text('catatan_akhir'),
  tanggalSelesai: text('tanggal_selesai'),
  jamSelesai: text('jam_selesai'),
  petugasMulai: text('petugas_mulai'),
  petugasSelesai: text('petugas_selesai'),
  dihapus: boolean('dihapus').default(false),
  dibuatPada: text('dibuat_pada'),
  diubahPada: text('diubah_pada'),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_observasi_status_dihapus').on(t.status, t.dihapus),
  index('idx_observasi_wbp_id').on(t.wbpId),
]);

// Log Pemantauan Berkala (TTV, Keluhan & Catatan Perkembangan)
export const observasiLogs = pgTable('observasi_logs', {
  id: text('id').primaryKey(),
  observasiId: text('observasi_id')
    .notNull()
    .references(() => observasi.id, { onDelete: 'cascade' }),
  tanggal: text('tanggal').notNull(),
  jam: text('jam').notNull(),
  tekananDarah: text('tekanan_darah'),
  suhu: doublePrecision('suhu'),
  nadi: integer('nadi'),
  pernapasan: integer('pernapasan'),
  spo2: integer('spo2'),
  keluhan: text('keluhan'),
  perkembangan: text('perkembangan'),
  obatId: text('obat_id').references(() => masterObat.id, { onDelete: 'set null' }),
  jumlahObat: doublePrecision('jumlah_obat'),
  satuanObat: text('satuan_obat'),
  aturanObat: text('aturan_obat'),
  resepItems: jsonb('resep_items').$type<ResepObatItem[]>(),
  petugas: text('petugas'),
  dibuatPada: text('dibuat_pada'),
  diubahPada: text('diubah_pada'),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_observasi_logs_observasi_id').on(t.observasiId),
]);

// Drizzle relations
export const wbpRelations = relations(wbp, ({ many }) => ({
  kunjungan: many(kunjungan),
  observasi: many(observasi),
}));

export const kunjunganRelations = relations(kunjungan, ({ one }) => ({
  pasien: one(wbp, {
    fields: [kunjungan.wbpId],
    references: [wbp.id],
  }),
}));

export const observasiRelations = relations(observasi, ({ one, many }) => ({
  pasien: one(wbp, {
    fields: [observasi.wbpId],
    references: [wbp.id],
  }),
  logs: many(observasiLogs),
}));

export const observasiLogsRelations = relations(observasiLogs, ({ one }) => ({
  sesi: one(observasi, {
    fields: [observasiLogs.observasiId],
    references: [observasi.id],
  }),
}));

// Akun Aplikasi Berbasis Peran (Kamtib / future accounts)
export const appUsers = pgTable('app_users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  role: text('role').notNull(), // 'klinik' | 'kamtib'
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(), // scrypt$<salt>$<hash>
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Riwayat Log Perpindahan Kamar WBP
export const riwayatPindahKamar = pgTable('riwayat_pindah_kamar', {
  id: text('id').primaryKey(),
  wbpId: text('wbp_id').references(() => wbp.id, { onDelete: 'set null' }),
  namaWbp: text('nama_wbp').notNull(),
  nik: text('nik').default(''),
  blokLama: text('blok_lama').default(''),
  kamarLama: text('kamar_lama').default(''),
  blokBaru: text('blok_baru').default(''),
  kamarBaru: text('kamar_baru').default(''),
  sumber: text('sumber').notNull(), // 'manual' | 'massal' | 'sidb' | 'klinik'
  catatan: text('catatan').default(''),
  petugas: text('petugas').notNull(),
  tanggal: text('tanggal').notNull(), // dd/mm/yyyy
  jam: text('jam').notNull(), // HH:mm WITA
  waktu: text('waktu').notNull(), // ISO timestamp
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_riwayat_pindah_wbp_id').on(t.wbpId),
  index('idx_riwayat_pindah_waktu').on(t.waktu),
]);

// Catatan Pelanggaran WBP (Khusus Portal Kamtib - Terisolasi dari Klinik)
export const pelanggaranWbp = pgTable('pelanggaran_wbp', {
  id: text('id').primaryKey(),
  wbpId: text('wbp_id').references(() => wbp.id, { onDelete: 'set null' }),
  namaWbp: text('nama_wbp').notNull(),
  nik: text('nik').default(''),
  tanggal: text('tanggal').notNull(), // dd/mm/yyyy
  keterangan: text('keterangan').notNull(),
  petugas: text('petugas').notNull(),
  dibuatPada: text('dibuat_pada').notNull(),
  diubahPada: text('diubah_pada').default(''),
  createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_pelanggaran_wbp_id').on(t.wbpId),
  index('idx_pelanggaran_dibuat_pada').on(t.dibuatPada),
]);
