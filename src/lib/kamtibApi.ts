/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getAuthToken, logoutSession } from './auth';
import type {
  KamtibWbpItem,
  PelanggaranWbpItem,
  RiwayatPindahKamarItem,
  SidbUpdateHistory,
  WbpArchiveReason,
} from '../types';
import { buildRoomMoveSourceLabel, formatRoomLocation } from './kamtibRoomUtils';

const KAMTIB_CLIENT_ID = `kamtib-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const KAMTIB_STATE_CACHE_KEY = 'kamtib_dompu_state_cache_v1';

export interface KamtibStatePayload {
  version: number;
  wbp: KamtibWbpItem[];
  sidb_history: SidbUpdateHistory[];
  room_logs: RiwayatPindahKamarItem[];
  violations: PelanggaranWbpItem[];
}

async function kamtibFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
    'X-Client-Id': KAMTIB_CLIENT_ID,
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { cache: 'no-store', ...options, headers });
  if (res.status === 401) {
    clearCachedKamtibState();
    logoutSession('Sesi telah berakhir. Silakan login kembali.');
    throw new Error('Sesi berakhir');
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error || `Permintaan gagal (HTTP ${res.status})`);
  }
  return res;
}

export function readCachedKamtibState(): KamtibStatePayload | null {
  try {
    const raw = localStorage.getItem(KAMTIB_STATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as KamtibStatePayload;
    if (!parsed || !Array.isArray(parsed.wbp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedKamtibState(payload: KamtibStatePayload): void {
  try {
    localStorage.setItem(KAMTIB_STATE_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearCachedKamtibState(): void {
  try {
    localStorage.removeItem(KAMTIB_STATE_CACHE_KEY);
  } catch {
    // Ignore
  }
}

export async function fetchKamtibStateConditional(
  knownVersion?: number | null
): Promise<{ notModified: true; version: number } | { notModified: false; data: KamtibStatePayload }> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'X-Client-Id': KAMTIB_CLIENT_ID,
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (typeof knownVersion === 'number' && Number.isFinite(knownVersion) && knownVersion > 0) {
    headers['If-None-Match'] = `W/"kamtib-${knownVersion}"`;
  }
  const res = await fetch('/api/kamtib/state', { cache: 'no-store', headers });
  if (res.status === 401) {
    clearCachedKamtibState();
    logoutSession('Sesi telah berakhir. Silakan login kembali.');
    throw new Error('Sesi berakhir');
  }
  if (res.status === 304 && typeof knownVersion === 'number') {
    return { notModified: true, version: knownVersion };
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error || `Permintaan gagal (HTTP ${res.status})`);
  }
  const data: KamtibStatePayload = await res.json();
  writeCachedKamtibState(data);
  return { notModified: false, data };
}

export async function fetchKamtibState(): Promise<KamtibStatePayload> {
  const res = await kamtibFetch('/api/kamtib/state');
  const data: KamtibStatePayload = await res.json();
  writeCachedKamtibState(data);
  return data;
}

export async function moveKamtibRoom(payload: {
  wbpId: string;
  kamarBaru: string;
  blokBaru?: string;
  catatan?: string;
}): Promise<{ success: boolean; wbp: KamtibWbpItem | null; log: RiwayatPindahKamarItem }> {
  const res = await kamtibFetch('/api/kamtib/move-room', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function moveKamtibRoomBulk(payload: {
  wbpIds: string[];
  kamarBaru: string;
  blokBaru?: string;
  catatan?: string;
}): Promise<{
  success: boolean;
  movedCount: number;
  wbp: KamtibWbpItem[];
  logs: RiwayatPindahKamarItem[];
}> {
  const res = await kamtibFetch('/api/kamtib/move-room/bulk', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function archiveKamtibWbp(payload: {
  wbpIds: string[];
  alasan: WbpArchiveReason;
  tanggal: string;
  catatan: string;
}): Promise<{ success: boolean; archivedCount: number; wbp: KamtibWbpItem[] }> {
  const res = await kamtibFetch('/api/kamtib/archive', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function updateArchivedKamtibWbp(
  wbpId: string,
  payload: { alasan: WbpArchiveReason; tanggal: string; catatan: string }
): Promise<{ success: boolean; wbp: KamtibWbpItem }> {
  const res = await kamtibFetch(`/api/kamtib/archive/${encodeURIComponent(wbpId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function restoreArchivedKamtibWbp(
  wbpId: string
): Promise<{ success: boolean; wbp: KamtibWbpItem }> {
  const res = await kamtibFetch('/api/kamtib/restore', {
    method: 'POST',
    body: JSON.stringify({ wbpId }),
  });
  return res.json();
}

export async function saveKamar11Note(
  wbpId: string,
  catatan: string
): Promise<{ success: boolean; wbp: KamtibWbpItem }> {
  const res = await kamtibFetch(`/api/kamtib/kamar11-note/${encodeURIComponent(wbpId)}`, {
    method: 'PUT',
    body: JSON.stringify({ catatan }),
  });
  return res.json();
}

export async function createKamtibViolation(payload: {
  wbpId: string;
  tanggal: string;
  keterangan: string;
}): Promise<{ success: boolean; violation: PelanggaranWbpItem }> {
  const res = await kamtibFetch('/api/kamtib/violations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function updateKamtibViolation(
  id: string,
  payload: { tanggal: string; keterangan: string }
): Promise<{ success: boolean; violation: PelanggaranWbpItem }> {
  const res = await kamtibFetch(`/api/kamtib/violations/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function deleteKamtibViolation(id: string): Promise<{ success: boolean }> {
  const res = await kamtibFetch(`/api/kamtib/violations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return res.json();
}

export async function applyKamtibSidb(payload: {
  newWbp: Partial<KamtibWbpItem>[];
  updatedWbp: Partial<KamtibWbpItem>[];
  missingIds: string[];
  history: {
    nama_file: string;
    total_baris: number;
    wbp_baru: number;
    wbp_diperbarui: number;
    wbp_ditandai_cek: number;
  };
}): Promise<{
  success: boolean;
  added: number;
  updated: number;
  flagged: number;
  archived?: number;
  loggedRooms: number;
  history: SidbUpdateHistory;
}> {
  const res = await kamtibFetch('/api/kamtib/sidb-apply', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function changeKamtibPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; message: string }> {
  const res = await kamtibFetch('/api/kamtib/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return res.json();
}

export function getKamtibClientId(): string {
  return KAMTIB_CLIENT_ID;
}

export async function exportRoomLogsToExcel(logs: RiwayatPindahKamarItem[]) {
  const XLSX = await import('xlsx');
  const rows = logs.map((l, idx) => ({
    No: idx + 1,
    Tanggal: l.tanggal,
    'Jam (WITA)': l.jam,
    'Nama WBP': l.nama_wbp,
    NIK: l.nik || '-',
    'Lokasi Asal': formatRoomLocation(l.blok_lama, l.kamar_lama),
    'Lokasi Tujuan': formatRoomLocation(l.blok_baru, l.kamar_baru),
    Sumber: buildRoomMoveSourceLabel(l.sumber),
    Catatan: l.catatan || '-',
    Petugas: l.petugas,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Riwayat Pindah Kamar');
  const todayIso = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Riwayat_Pindah_Kamar_Lapas_Dompu_${todayIso}.xlsx`);
}

export async function exportViolationsToExcel(
  violations: PelanggaranWbpItem[],
  wbpMap: Map<string, KamtibWbpItem>
) {
  const XLSX = await import('xlsx');
  const rows = violations.map((v, idx) => {
    const w = v.wbp_id ? wbpMap.get(v.wbp_id) : undefined;
    return {
      No: idx + 1,
      Tanggal: v.tanggal,
      'Nama WBP': v.nama_wbp,
      NIK: v.nik || w?.nik || '-',
      'Lokasi Kamar Saat Ini': w ? formatRoomLocation(w.blok, w.kamar) : '-',
      'Status WBP': w?.status_arsip === 'arsip' ? `Arsip (${w.alasan_arsip || 'Keluar'})` : 'Aktif',
      'Uraian Pelanggaran': v.keterangan,
      Petugas: v.petugas,
    };
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pelanggaran WBP');
  const todayIso = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Pelanggaran_WBP_Lapas_Dompu_${todayIso}.xlsx`);
}

export async function exportArchivedWbpToExcel(items: KamtibWbpItem[]) {
  const XLSX = await import('xlsx');
  const rows = items.map((w, idx) => ({
    No: idx + 1,
    'Nama WBP': w.nama,
    NIK: w.nik || '-',
    'No Reg': w.no_reg_instansi || '-',
    'Kamar Terakhir': formatRoomLocation(w.blok, w.kamar),
    Status: w.alasan_arsip || 'Keluar',
    Tanggal: w.tanggal_arsip || '-',
    Keterangan: w.catatan_arsip || '-',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Arsip WBP Bebas Pindah');
  const todayIso = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Arsip_WBP_Bebas_Pindah_Lapas_Dompu_${todayIso}.xlsx`);
}

export async function exportKamtibFullBackup(): Promise<import('./kamtibBackupUtils').KamtibBackupPayload> {
  const res = await kamtibFetch('/api/kamtib/backup/export');
  const payload = await res.json();
  if (typeof window !== 'undefined') {
    try {
      const rawSig = localStorage.getItem('kamtib_dompu_signature_defaults_v1');
      if (rawSig) {
        payload.preferences = {
          ...(payload.preferences || {}),
          kamtib_signature_defaults: JSON.parse(rawSig),
        };
      }
    } catch {
      // ignore malformed local preference
    }
  }
  return payload;
}

export async function restoreKamtibFullBackup(
  payload: import('./kamtibBackupUtils').KamtibBackupPayload
): Promise<{
  success: boolean;
  version: number;
  restored: {
    wbpCount: number;
    roomLogsCount: number;
    violationsCount: number;
    sidbHistoryCount: number;
  };
}> {
  const res = await kamtibFetch('/api/kamtib/backup/restore', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (typeof window !== 'undefined' && payload.preferences?.kamtib_signature_defaults) {
    try {
      localStorage.setItem(
        'kamtib_dompu_signature_defaults_v1',
        JSON.stringify(payload.preferences.kamtib_signature_defaults)
      );
      window.dispatchEvent(new CustomEvent('kamtib:signature-defaults-updated'));
    } catch {
      // ignore storage error
    }
  }
  return data;
}

export async function exportKamtibBackupToExcel(
  backup: import('./kamtibBackupUtils').KamtibBackupPayload
) {
  const [XLSX, { buildKamtibBackupSheets }] = await Promise.all([
    import('xlsx'),
    import('./kamtibBackupUtils'),
  ]);
  const { summaryRows, wbpRows, roomLogRows, violationRows, sidbRows } =
    buildKamtibBackupSheets(backup);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'RINGKASAN_BACKUP');
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(wbpRows.length > 0 ? wbpRows : [{ Info: 'Belum ada data WBP' }]),
    'DATA_WBP_KAMTIB'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(roomLogRows.length > 0 ? roomLogRows : [{ Info: 'Belum ada riwayat pindah kamar' }]),
    'RIWAYAT_PINDAH_KAMAR'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(violationRows.length > 0 ? violationRows : [{ Info: 'Belum ada catatan pelanggaran' }]),
    'PELANGGARAN_WBP'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(sidbRows.length > 0 ? sidbRows : [{ Info: 'Belum ada riwayat SIDB' }]),
    'RIWAYAT_SIDB'
  );
  const todayIso = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `BACKUP_MENYELURUH_KAMTIB_LAPAS_DOMPU_${todayIso}.xlsx`);
}

export async function parseKamtibBackupFile(file: File): Promise<{
  payload: import('./kamtibBackupUtils').KamtibBackupPayload;
  summary: import('./kamtibBackupUtils').KamtibBackupSummary;
}> {
  const { normalizeParsedKamtibBackup } = await import('./kamtibBackupUtils');
  const isExcel = /\.(xlsx|xls)$/i.test(file.name);
  if (!isExcel) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    return normalizeParsedKamtibBackup(parsed);
  }

  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array', cellDates: false, raw: false });
  const readSheet = (name: string): any[] => {
    const ws = workbook.Sheets[name];
    if (!ws) return [];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false }) as any[];
    return rows.filter((r) => !('Info' in r && Object.keys(r).length === 1));
  };

  const summarySheet = readSheet('RINGKASAN_BACKUP');
  const versionRow = summarySheet.find((r) => r.Bagian === 'Versi Cadangan');
  const timeRow = summarySheet.find((r) => r.Bagian === 'Waktu Ekspor');

  const wbpRows = readSheet('DATA_WBP_KAMTIB')
    .filter((r) => String(r.Nama || r.nama || '').trim() !== '')
    .map((r, idx) => ({
      id: String(r.ID || r.id || `wbp-kamtib-xls-${Date.now()}-${idx}`).trim(),
      no: Number(r.No || idx + 1),
      nik: String(r.NIK || r.nik || ''),
      no_reg_instansi: String(r['No Reg Instansi'] || r.no_reg_instansi || ''),
      nama: String(r.Nama || r.nama || '').trim(),
      jenis_kelamin: String(r['Jenis Kelamin'] || 'Laki-laki') === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
      tempat_lahir: String(r['Tempat Lahir'] || ''),
      tanggal_lahir: String(r['Tanggal Lahir'] || ''),
      alamat: String(r.Alamat || ''),
      pekerjaan: String(r.Pekerjaan || ''),
      jenis_kejahatan: String(r['Jenis Kejahatan'] || ''),
      kategori: String(r.Kategori || 'Narapidana'),
      lama_pidana: String(r['Lama Pidana'] || ''),
      tanggal_masuk: String(r['Tanggal Masuk'] || ''),
      tgl_ekspirasi: String(r['Tgl Ekspirasi'] || ''),
      blok: String(r.Blok || ''),
      kamar: String(r.Kamar || ''),
      kamar_sidb: String(r['Kamar SIDB'] || r.Kamar || ''),
      lokasi_sel: String(r['Lokasi Sel'] || ''),
      status_data: String(r['Status Data'] || 'Aktif'),
      perlu_dicek: String(r['Perlu Dicek SIDB'] || '').toLowerCase() === 'ya',
      status_arsip: String(r['Status Arsip'] || '').trim().toLowerCase() === 'arsip' ? 'arsip' : 'aktif',
      alasan_arsip: String(r['Alasan Arsip'] || ''),
      tanggal_arsip: String(r['Tanggal Arsip'] || ''),
      catatan_arsip: String(r['Catatan Arsip'] || ''),
      kamar_sejak: String(r['Kamar Sejak'] || ''),
      catatan_kamar_11: String(r['Catatan Kamar 11'] || ''),
      catatan_kamar_11_pada: String(r['Catatan Kamar 11 Pada'] || ''),
      catatan_kamar_11_oleh: String(r['Catatan Kamar 11 Oleh'] || ''),
      sumber_update: String(r['Sumber Update'] || ''),
      terakhir_diperbarui: String(r['Terakhir Diperbarui'] || ''),
      dibuat_pada: String(r['Dibuat Pada'] || ''),
    }));

  const hasRoomLogs = Boolean(workbook.Sheets['RIWAYAT_PINDAH_KAMAR']);
  const riwayat_pindah_kamar = hasRoomLogs
    ? readSheet('RIWAYAT_PINDAH_KAMAR')
        .filter((r) => String(r.ID || r.id || '').trim() !== '')
        .map((r) => ({
          id: String(r.ID || r.id).trim(),
          wbp_id: String(r['WBP ID'] || r.wbp_id || '').trim() || null,
          nama_wbp: String(r['Nama WBP'] || r.nama_wbp || '').trim(),
          nik: String(r.NIK || r.nik || '').trim(),
          blok_lama: String(r['Blok Lama'] || r.blok_lama || '').trim(),
          kamar_lama: String(r['Kamar Lama'] || r.kamar_lama || '').trim(),
          blok_baru: String(r['Blok Baru'] || r.blok_baru || '').trim(),
          kamar_baru: String(r['Kamar Baru'] || r.kamar_baru || '').trim(),
          sumber: String(r.Sumber || r.sumber || 'manual').trim(),
          catatan: String(r.Catatan || r.catatan || '').trim(),
          petugas: String(r.Petugas || r.petugas || 'kamtib').trim(),
          tanggal: String(r.Tanggal || r.tanggal || '').trim(),
          jam: String(r.Jam || r.jam || '').trim(),
          waktu: String(r.Waktu || r.waktu || '').trim(),
        }))
    : [];

  const hasViolations = Boolean(workbook.Sheets['PELANGGARAN_WBP']);
  const pelanggaran_wbp = hasViolations
    ? readSheet('PELANGGARAN_WBP')
        .filter((r) => String(r.ID || r.id || '').trim() !== '' && String(r.Keterangan || r.keterangan || '').trim() !== '')
        .map((r) => ({
          id: String(r.ID || r.id).trim(),
          wbp_id: String(r['WBP ID'] || r.wbp_id || '').trim() || null,
          nama_wbp: String(r['Nama WBP'] || r.nama_wbp || '').trim(),
          nik: String(r.NIK || r.nik || '').trim(),
          tanggal: String(r.Tanggal || r.tanggal || '').trim(),
          keterangan: String(r.Keterangan || r.keterangan || '').trim(),
          petugas: String(r.Petugas || r.petugas || 'kamtib').trim(),
          dibuat_pada: String(r['Dibuat Pada'] || r.dibuat_pada || new Date().toISOString()).trim(),
          diubah_pada: String(r['Diubah Pada'] || r.diubah_pada || '').trim(),
        }))
    : [];

  const hasSidb = Boolean(workbook.Sheets['RIWAYAT_SIDB']);
  const sidb_history = hasSidb
    ? readSheet('RIWAYAT_SIDB')
        .filter((r) => String(r.ID || r.id || '').trim() !== '')
        .map((r) => ({
          id: String(r.ID || r.id).trim(),
          tanggal: String(r.Tanggal || r.tanggal || '').trim(),
          nama_file: String(r['Nama File'] || r.nama_file || '').trim(),
          total_baris: Number(r['Total Baris'] || r.total_baris || 0),
          wbp_baru: Number(r['WBP Baru'] || r.wbp_baru || 0),
          wbp_diperbarui: Number(r['WBP Diperbarui'] || r.wbp_diperbarui || 0),
          wbp_ditandai_cek: Number(r['WBP Ditandai Cek'] || r.wbp_ditandai_cek || 0),
        }))
    : undefined;

  return normalizeParsedKamtibBackup({
    version: versionRow ? String(versionRow.Keterangan || 'kamtib-1.0') : 'kamtib-1.0',
    portal: 'kamtib',
    app_name: 'Keamanan dan Ketertiban Lapas Kelas IIB Dompu',
    exported_at: timeRow ? String(timeRow.Keterangan || '-') : '-',
    wbp: wbpRows,
    riwayat_pindah_kamar,
    pelanggaran_wbp,
    ...(sidb_history !== undefined ? { sidb_history } : {}),
  });
}

