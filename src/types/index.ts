/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type JenisPenyakit = 'Menular' | 'Tidak Menular';

export interface PenyakitItem {
  id: string;
  kategori: string;
  penyakit: string;
  jenis: JenisPenyakit;
  urutan?: number;
}

export interface ReferensiItem {
  id: string;
  keluhan: string;
  masuk_penyakit: string;
  catatan?: string;
  kode_icd10: string;
  nama_icd10: string;
  jenis: JenisPenyakit;
}

export interface WbpItem {
  id: string;
  no: number;
  nik: string;
  no_reg_instansi: string;
  nama: string;
  jenis_kelamin: 'Laki-laki' | 'Perempuan';
  tempat_lahir: string;
  tanggal_lahir: string; // dd/mm/yyyy
  alamat: string;
  nama_ayah?: string;
  nama_ibu?: string;
  pekerjaan?: string;
  jenis_kejahatan: string;
  kategori: 'Narapidana' | 'Tahanan' | string;
  lama_pidana?: string;
  tanggal_masuk?: string; // dd/mm/yyyy
  tgl_ekspirasi?: string; // dd/mm/yyyy
  blok: string;
  kamar: string; // Dynamic latest room (or kamar_sidb if no visits)
  kamar_sidb: string;
  lokasi_sel?: string;
  tgl_surat_penahanan?: string;
  nomor_surat_penahanan?: string;
  status_data: string;
  batch_bpjs: string; // e.g. Juli, Agustus, September, Oktober, November, Belum masuk batch, Tidak masuk batch
  status_skrining?: string;
  kendala_bpjs?: string;
  dasar_pbi?: string;
  catatan_penggabungan?: string;
  perlu_dicek?: boolean; // Flagged when missing from recent SIDB update
  status_arsip?: 'aktif' | 'arsip';
  alasan_arsip?: 'Bebas' | 'Pindah' | '';
  tanggal_arsip?: string; // dd/mm/yyyy
  catatan_arsip?: string;
  kamar_sejak?: string; // ISO timestamp (kosong untuk data lama)
  catatan_kamar_11?: string;
  catatan_kamar_11_pada?: string;
  catatan_kamar_11_oleh?: string;
  sumber_update?: string;
  terakhir_diperbarui?: string;
  dibuat_pada?: string;
}

export interface KunjunganItem {
  id: string;
  tanggal: string; // dd/mm/yyyy
  jam_kunjungan?: string; // HH:mm WITA (otomatis terisi saat Input Harian dibuat)
  wbp_id: string;
  nama: string;
  nik?: string;
  keluhan1: string;
  keluhan2?: string;
  keluhan3?: string;
  penyakit1?: string;
  penyakit2?: string;
  penyakit3?: string;
  jenis1?: JenisPenyakit;
  jenis2?: JenisPenyakit;
  jenis3?: JenisPenyakit;
  kamar?: string;
  terapi?: string;
  dokter_pemeriksa?: string;
  perawat?: string;
  catatan?: string;
  dihapus?: boolean;
  arsip?: boolean;
  arsip_tahun?: number;
  dibuat_pada: string;
  diubah_pada?: string;
}

export interface ArchiveYearSummary {
  year: number;
  activeCount: number;
  archivedCount: number;
  deletedCount: number;
  mutasiActiveCount?: number;
  mutasiArchivedCount?: number;
}

export interface CalculatedKunjungan extends KunjunganItem {
  penyakit1: string;
  penyakit2?: string;
  penyakit3?: string;
  jenis1?: JenisPenyakit;
  jenis2?: JenisPenyakit;
  jenis3?: JenisPenyakit;
  icd10_1?: string;
  icd10_2?: string;
  icd10_3?: string;
  nama_icd10_1?: string;
  nama_icd10_2?: string;
  nama_icd10_3?: string;
  status_wbp: 'Aktif' | 'TIDAK DITEMUKAN';
  batch_bpjs: string;
  is_duplicate: boolean;
  is_frequent: boolean;
  frequent_count?: number;
  frequent_days?: number;
  wbp?: WbpItem;
}

export interface BatchConfig {
  nama: string;
  warna: string; // Hex color e.g. #FFFF99
  keterangan?: string;
}

export interface PengaturanApp {
  batas_sering_berobat_kali: number;
  periode_sering_hari: number;
  batches: BatchConfig[];
  password_hash: string;
  supabase_url?: string;
  supabase_anon_key?: string;
  nama_klinik: string;
  dokter_penanggung_jawab: string;
  perawat_pemeriksa: string;
}

export interface AuditLog {
  id: string;
  waktu: string;
  aksi: string;
  rincian: string;
  perangkat?: string;
}

export interface SidbUpdateHistory {
  id: string;
  tanggal: string;
  nama_file: string;
  total_baris: number;
  wbp_baru: number;
  wbp_diperbarui: number;
  wbp_ditandai_cek: number;
}

export type ModePemakaianObat = 'standar' | 'tetes' | 'oles' | 'suntik';

export interface MasterObatItem {
  id: string;
  nama: string; // e.g. Paracetamol
  kekuatan: string; // e.g. 500 mg, sirup 60 ml, salep 5 g
  satuan_terkecil: string; // tablet, kapsul, botol, tube, ampul, vial, sachet, ml, gram, etc.
  isi_per_kotak: number; // integer > 0
  isi_per_strip?: number; // integer >= 0 (0 = tidak dikemas per strip, misal sirup/tube)
  isi_per_vial_ml?: number; // volume ml per 1 vial/ampul (> 0 untuk mode suntik per ml)
  stok_saat_ini?: number; // saldo stok saat ini dalam satuan_terkecil (mendukung desimal untuk vial parsial)
  stok_minimum?: number; // batas peringatan menipis (>= 0, default 10)
  mode_pemakaian?: ModePemakaianObat; // standar | tetes | oles | suntik
  aktif: boolean;
  dibuat_pada?: string;
  diubah_pada?: string;
}

export interface StokMutasiItem {
  id: string;
  obat_id: string;
  tipe: 'masuk' | 'opname' | 'pakai_klinik';
  jumlah_perubahan: number;
  saldo_sebelum: number;
  saldo_sesudah: number;
  tanggal: string; // dd/mm/yyyy
  keterangan?: string;
  arsip?: boolean;
  arsip_tahun?: number;
  dibuat_pada?: string;
  // enriched helper fields:
  obat_nama?: string;
  satuan_terkecil?: string;
}

export interface ResepObatItem {
  id: string;
  kunjungan_id: string;
  obat_id: string;
  jumlah_per_minum?: number; // e.g. 0.5 (boleh desimal)
  frekuensi_per_hari?: number; // e.g. 3 (untuk 3 x 1)
  lama_hari?: number; // e.g. 5
  jumlah_diberikan: number; // wajib > 0 dalam satuan_terkecil atau satuan_pemberian (boleh desimal untuk ml)
  satuan_pemberian?: string; // misal: tetes / oles / ml; jika kosong gunakan satuan_terkecil
  potong_stok?: boolean; // default true; false untuk pemakaian tetes/oles di klinik
  aturan_pakai?: string; // sesudah makan, sebelum makan, sebelum tidur, bila perlu, dll
  catatan?: string;
  is_manual_edited?: boolean; // penanda jika diubah manual
  is_auto_bundle?: boolean; // penanda UI sementara untuk paket otomatis Cairan Infus
  // enriched helper fields:
  nama_obat?: string;
  obat_nama?: string;
  kekuatan?: string;
  obat_kekuatan?: string;
  satuan_terkecil?: string;
  satuan?: string;
  isi_per_kotak?: number;
  isi_per_strip?: number;
  isi_per_vial_ml?: number;
}

export type ObservasiStatus = 'aktif' | 'selesai';
export type ObservasiHasilAkhir = 'Membaik' | 'Rawat Jalan' | 'Rujuk';

export interface ObservasiLogItem {
  id: string;
  observasi_id: string;
  tanggal: string; // dd/mm/yyyy
  jam: string; // HH:mm WITA
  tekanan_darah?: string;
  suhu?: number;
  nadi?: number;
  pernapasan?: number;
  spo2?: number;
  keluhan?: string;
  perkembangan?: string;
  obat_id?: string;
  jumlah_obat?: number;
  satuan_obat?: string;
  aturan_obat?: string;
  nama_obat?: string;
  kekuatan?: string;
  resep_items?: ResepObatItem[];
  petugas?: string;
  dibuat_pada: string;
  diubah_pada?: string;
}

export interface ObservasiItem {
  id: string;
  wbp_id?: string;
  kunjungan_id?: string;
  nama: string;
  nik?: string;
  kamar?: string;
  tanggal_mulai: string; // dd/mm/yyyy
  jam_mulai: string; // HH:mm WITA
  alasan_observasi: string;
  diagnosa_awal?: string;
  status: ObservasiStatus;
  hasil_akhir?: ObservasiHasilAkhir;
  catatan_akhir?: string;
  tanggal_selesai?: string;
  jam_selesai?: string;
  petugas_mulai?: string;
  petugas_selesai?: string;
  dihapus?: boolean;
  dibuat_pada: string;
  diubah_pada?: string;
}

export type AppRole = 'klinik' | 'kamtib';

export type KamtibRoomMoveSource = 'manual' | 'massal' | 'sidb' | 'klinik';

export interface KamtibWbpItem {
  id: string;
  no: number;
  nik: string;
  no_reg_instansi: string;
  nama: string;
  jenis_kelamin: 'Laki-laki' | 'Perempuan';
  tempat_lahir: string;
  tanggal_lahir: string;
  alamat: string;
  pekerjaan?: string;
  jenis_kejahatan: string;
  kategori: 'Narapidana' | 'Tahanan' | string;
  lama_pidana?: string;
  tanggal_masuk?: string;
  tgl_ekspirasi?: string;
  blok: string;
  kamar: string;
  kamar_sidb: string;
  lokasi_sel?: string;
  status_data: string;
  perlu_dicek?: boolean;
  status_arsip?: 'aktif' | 'arsip';
  alasan_arsip?: 'Bebas' | 'Pindah' | '';
  tanggal_arsip?: string; // dd/mm/yyyy
  catatan_arsip?: string;
  kamar_sejak?: string; // ISO timestamp (kosong untuk data lama)
  catatan_kamar_11?: string;
  catatan_kamar_11_pada?: string;
  catatan_kamar_11_oleh?: string;
  sumber_update?: string;
  terakhir_diperbarui?: string;
  dibuat_pada?: string;
}

export interface RiwayatPindahKamarItem {
  id: string;
  wbp_id?: string | null;
  nama_wbp: string;
  nik?: string;
  blok_lama: string;
  kamar_lama: string;
  blok_baru: string;
  kamar_baru: string;
  sumber: KamtibRoomMoveSource;
  catatan?: string;
  petugas: string;
  tanggal: string; // dd/mm/yyyy
  jam: string; // HH:mm WITA
  waktu: string; // ISO string
}

export interface PelanggaranWbpItem {
  id: string;
  wbp_id?: string | null;
  nama_wbp: string;
  nik?: string;
  kamar?: string;
  blok?: string;
  tanggal: string; // dd/mm/yyyy
  keterangan: string;
  petugas: string;
  dibuat_pada: string;
  diubah_pada?: string;
}

export type WbpArchiveReason = 'Bebas' | 'Pindah';

