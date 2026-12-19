/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  KamtibWbpItem,
  PelanggaranWbpItem,
  RiwayatPindahKamarItem,
  SidbUpdateHistory,
} from '../types';
import { normalizeRoomText } from './kamtibRoomUtils';
import { normalizeSentenceDuration } from './sentenceDurationUtils';

export interface KamtibBackupPayload {
  version: string;
  portal: 'kamtib';
  app_name: string;
  exported_at: string;
  counts?: {
    wbp: number;
    wbp_aktif: number;
    wbp_arsip: number;
    riwayat_pindah_kamar: number;
    pelanggaran_wbp: number;
    sidb_history: number;
  };
  wbp: KamtibWbpItem[];
  riwayat_pindah_kamar: RiwayatPindahKamarItem[];
  pelanggaran_wbp: PelanggaranWbpItem[];
  sidb_history?: SidbUpdateHistory[];
  preferences?: {
    kamtib_signature_defaults?: any;
  };
}

export interface KamtibBackupSummary {
  version: string;
  exportedAt: string;
  wbpTotal: number;
  wbpAktif: number;
  wbpArsip: number;
  roomLogs: number;
  violations: number;
  sidbHistory: number;
  hasSignatureDefaults?: boolean;
}

export function buildKamtibBackupSheets(backup: KamtibBackupPayload) {
  const safeStr = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return s.length > 32000 ? s.slice(0, 32000) : s;
  };

  const wbpList = backup.wbp || [];
  const roomLogs = backup.riwayat_pindah_kamar || [];
  const violations = backup.pelanggaran_wbp || [];
  const sidbHistory = backup.sidb_history || [];

  const summaryRows = [
    { Bagian: 'Portal', Keterangan: 'Keamanan dan Ketertiban Lapas Kelas IIB Dompu', Jumlah_Data: '' },
    { Bagian: 'Versi Cadangan', Keterangan: backup.version || 'kamtib-1.0', Jumlah_Data: '' },
    { Bagian: 'Waktu Ekspor', Keterangan: backup.exported_at || new Date().toISOString(), Jumlah_Data: '' },
    { Bagian: 'DATA_WBP_KAMTIB', Keterangan: 'Data WBP non-medis, kamar, arsip & catatan Kamar 11', Jumlah_Data: wbpList.length },
    { Bagian: 'WBP_AKTIF', Keterangan: 'Penghuni aktif saat cadangan dibuat', Jumlah_Data: wbpList.filter((w) => w.status_arsip !== 'arsip').length },
    { Bagian: 'WBP_ARSIP', Keterangan: 'Arsip Bebas / Pindah', Jumlah_Data: wbpList.filter((w) => w.status_arsip === 'arsip').length },
    { Bagian: 'RIWAYAT_PINDAH_KAMAR', Keterangan: 'Log perpindahan kamar hunian', Jumlah_Data: roomLogs.length },
    { Bagian: 'PELANGGARAN_WBP', Keterangan: 'Catatan pelanggaran disiplin WBP (khusus Kamtib)', Jumlah_Data: violations.length },
    { Bagian: 'RIWAYAT_SIDB', Keterangan: 'Riwayat pembaruan file SIDB', Jumlah_Data: sidbHistory.length },
  ];

  const wbpRows = wbpList.map((w, idx) => ({
    No: w.no ?? idx + 1,
    ID: safeStr(w.id),
    NIK: safeStr(w.nik),
    'No Reg Instansi': safeStr(w.no_reg_instansi),
    Nama: safeStr(w.nama),
    'Jenis Kelamin': safeStr(w.jenis_kelamin || 'Laki-laki'),
    'Tempat Lahir': safeStr(w.tempat_lahir),
    'Tanggal Lahir': safeStr(w.tanggal_lahir),
    Alamat: safeStr(w.alamat),
    Pekerjaan: safeStr(w.pekerjaan),
    'Jenis Kejahatan': safeStr(w.jenis_kejahatan),
    Kategori: safeStr(w.kategori || 'Narapidana'),
    'Lama Pidana': safeStr(normalizeSentenceDuration(w.lama_pidana)),
    'Tanggal Masuk': safeStr(w.tanggal_masuk),
    'Tgl Ekspirasi': safeStr(w.tgl_ekspirasi),
    Blok: safeStr(w.blok),
    Kamar: safeStr(normalizeRoomText(w.kamar)),
    'Kamar SIDB': safeStr(normalizeRoomText(w.kamar_sidb || w.kamar)),
    'Lokasi Sel': safeStr(w.lokasi_sel),
    'Status Data': safeStr(w.status_data || 'Aktif'),
    'Perlu Dicek SIDB': w.perlu_dicek ? 'Ya' : 'Tidak',
    'Status Arsip': safeStr(w.status_arsip === 'arsip' ? 'arsip' : 'aktif'),
    'Alasan Arsip': safeStr(w.alasan_arsip),
    'Tanggal Arsip': safeStr(w.tanggal_arsip),
    'Catatan Arsip': safeStr(w.catatan_arsip),
    'Kamar Sejak': safeStr(w.kamar_sejak),
    'Catatan Kamar 11': safeStr(w.catatan_kamar_11),
    'Catatan Kamar 11 Pada': safeStr(w.catatan_kamar_11_pada),
    'Catatan Kamar 11 Oleh': safeStr(w.catatan_kamar_11_oleh),
    'Sumber Update': safeStr(w.sumber_update),
    'Terakhir Diperbarui': safeStr(w.terakhir_diperbarui),
    'Dibuat Pada': safeStr(w.dibuat_pada),
  }));

  const roomLogRows = roomLogs.map((l, idx) => ({
    No: idx + 1,
    ID: safeStr(l.id),
    'WBP ID': safeStr(l.wbp_id),
    'Nama WBP': safeStr(l.nama_wbp),
    NIK: safeStr(l.nik),
    'Blok Lama': safeStr(l.blok_lama),
    'Kamar Lama': safeStr(normalizeRoomText(l.kamar_lama)),
    'Blok Baru': safeStr(l.blok_baru),
    'Kamar Baru': safeStr(normalizeRoomText(l.kamar_baru)),
    Sumber: safeStr(l.sumber),
    Catatan: safeStr(l.catatan),
    Petugas: safeStr(l.petugas),
    Tanggal: safeStr(l.tanggal),
    Jam: safeStr(l.jam),
    Waktu: safeStr(l.waktu),
  }));

  const violationRows = violations.map((v, idx) => ({
    No: idx + 1,
    ID: safeStr(v.id),
    'WBP ID': safeStr(v.wbp_id),
    'Nama WBP': safeStr(v.nama_wbp),
    NIK: safeStr(v.nik),
    Tanggal: safeStr(v.tanggal),
    Keterangan: safeStr(v.keterangan),
    Petugas: safeStr(v.petugas),
    'Dibuat Pada': safeStr(v.dibuat_pada),
    'Diubah Pada': safeStr(v.diubah_pada),
  }));

  const sidbRows = sidbHistory.map((h, idx) => ({
    No: idx + 1,
    ID: safeStr(h.id),
    Tanggal: safeStr(h.tanggal),
    'Nama File': safeStr(h.nama_file),
    'Total Baris': Number(h.total_baris || 0),
    'WBP Baru': Number(h.wbp_baru || 0),
    'WBP Diperbarui': Number(h.wbp_diperbarui || 0),
    'WBP Ditandai Cek': Number(h.wbp_ditandai_cek || 0),
  }));

  return { summaryRows, wbpRows, roomLogRows, violationRows, sidbRows };
}

export function normalizeParsedKamtibBackup(raw: any): {
  payload: KamtibBackupPayload;
  summary: KamtibBackupSummary;
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Format file cadangan Kamtib tidak valid.');
  }

  const rawWbp = Array.isArray(raw.wbp) ? raw.wbp : [];
  const rawLogs = Array.isArray(raw.riwayat_pindah_kamar)
    ? raw.riwayat_pindah_kamar
    : Array.isArray(raw.room_logs)
    ? raw.room_logs
    : [];
  const rawViolations = Array.isArray(raw.pelanggaran_wbp)
    ? raw.pelanggaran_wbp
    : Array.isArray(raw.violations)
    ? raw.violations
    : [];
  const rawSidb = Array.isArray(raw.sidb_history) ? raw.sidb_history : undefined;

  if (
    !Array.isArray(raw.wbp) &&
    !Array.isArray(raw.riwayat_pindah_kamar) &&
    !Array.isArray(raw.room_logs) &&
    !Array.isArray(raw.pelanggaran_wbp) &&
    !Array.isArray(raw.violations)
  ) {
    throw new Error('File tidak berisi struktur cadangan Kamtib (WBP, riwayat pindah kamar, atau pelanggaran).');
  }

  const wbp: KamtibWbpItem[] = rawWbp
    .filter((w: any) => w && String(w.id || '').trim() && String(w.nama || '').trim())
    .map((w: any, idx: number) => ({
      ...w,
      id: String(w.id).trim(),
      no: Number(w.no ?? idx + 1),
      nama: String(w.nama).trim(),
      lama_pidana: normalizeSentenceDuration(w.lama_pidana),
      kamar: normalizeRoomText(w.kamar),
      kamar_sidb: normalizeRoomText(w.kamar_sidb || w.kamar),
      status_arsip: w.status_arsip === 'arsip' ? 'arsip' : 'aktif',
      alasan_arsip: w.alasan_arsip || '',
      tanggal_arsip: w.tanggal_arsip || '',
      catatan_arsip: w.catatan_arsip || '',
      kamar_sejak: w.kamar_sejak || '',
      catatan_kamar_11: w.catatan_kamar_11 || '',
      catatan_kamar_11_pada: w.catatan_kamar_11_pada || '',
      catatan_kamar_11_oleh: w.catatan_kamar_11_oleh || '',
    }));

  const kamtibSignatureDefaults =
    raw.preferences?.kamtib_signature_defaults && typeof raw.preferences.kamtib_signature_defaults === 'object'
      ? raw.preferences.kamtib_signature_defaults
      : undefined;

  const payload: KamtibBackupPayload = {
    version: String(raw.version || 'kamtib-1.0'),
    portal: 'kamtib',
    app_name: String(raw.app_name || 'Keamanan dan Ketertiban Lapas Kelas IIB Dompu'),
    exported_at: String(raw.exported_at || '-'),
    wbp,
    riwayat_pindah_kamar: rawLogs,
    pelanggaran_wbp: rawViolations,
    ...(rawSidb !== undefined ? { sidb_history: rawSidb } : {}),
    ...(kamtibSignatureDefaults ? { preferences: { kamtib_signature_defaults: kamtibSignatureDefaults } } : {}),
  };

  const wbpArsip = wbp.filter((w) => w.status_arsip === 'arsip').length;
  return {
    payload,
    summary: {
      version: payload.version,
      exportedAt: payload.exported_at,
      wbpTotal: wbp.length,
      wbpAktif: wbp.length - wbpArsip,
      wbpArsip,
      roomLogs: rawLogs.length,
      violations: rawViolations.length,
      sidbHistory: rawSidb?.length ?? 0,
      hasSignatureDefaults: Boolean(kamtibSignatureDefaults),
    },
  };
}
