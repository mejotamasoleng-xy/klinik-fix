/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  ArchiveYearSummary,
  CalculatedKunjungan,
  JenisPenyakit,
  KunjunganItem,
  PengaturanApp,
  PenyakitItem,
  ReferensiItem,
  WbpItem,
  AuditLog,
  SidbUpdateHistory,
  MasterObatItem,
  ResepObatItem,
  StokMutasiItem,
  ObservasiHasilAkhir,
  ObservasiItem,
  ObservasiLogItem,
} from '../types';
import {
  INITIAL_KUNJUNGAN,
  INITIAL_MASTER_OBAT,
  INITIAL_PENGATURAN,
  INITIAL_PENYAKIT,
  INITIAL_REFERENSI,
  INITIAL_WBP,
} from '../data/initialData';
import { getAuthToken, logoutSession } from './auth';
import { showToast } from './feedback';
import { searchWbpList } from './patientSearch';
import { isWbpArchived, normalizeRoomText } from './kamtibRoomUtils';
import { normalizeSentenceDuration } from './sentenceDurationUtils';
import {
  convertResepQtyToBaseStock,
  formatDecimalId,
  formatVialDanMl,
  isInfusOrFluidObat,
  isSuntikVialConfig,
  isVialSuntikCandidate,
  parseVialMlFromStrength,
  resolveEffectiveVialMl,
  roundMl,
  roundQty,
} from './pharmacyVialUtils';
import {
  compareVisitsAsc,
  compareVisitsDesc,
  formatBracketedVisitHeader,
  formatJamWita,
  formatJamWitaOrDash,
  formatVisitDateTimeLabel,
  getVisitSortableScore,
  getWitaTimeHHmm,
  normalizeJamKunjungan,
} from './visitTimeUtils';
import {
  OBSERVASI_HASIL_OPTIONS,
  compareObservasiDesc,
  compareObservasiLogsAsc,
  compareObservasiLogsDesc,
  findActiveObservasiForPatient,
  formatObservasiDuration,
  formatObservasiResepSummary,
  formatVitalSummary,
  getObservasiStatusLabel,
  getWitaDateIndo,
  hasObservasiLogContent,
  hasVitalSigns,
  normalizeObservasiHasil,
  normalizeObservasiJam,
  normalizeObservasiResepItems,
  parseVitalNumber,
  sanitizeObservasiResepItems,
} from './observasiUtils';
import {
  normalizeBatchBpjsName,
  normalizeBatchConfigs,
} from './batchBpjsUtils';

export {
  OBSERVASI_HASIL_OPTIONS,
  compareObservasiDesc,
  compareObservasiLogsAsc,
  compareObservasiLogsDesc,
  compareVisitsAsc,
  compareVisitsDesc,
  convertResepQtyToBaseStock,
  findActiveObservasiForPatient,
  formatBracketedVisitHeader,
  formatDecimalId,
  formatJamWita,
  formatJamWitaOrDash,
  formatObservasiDuration,
  formatObservasiResepSummary,
  formatVialDanMl,
  formatVisitDateTimeLabel,
  formatVitalSummary,
  getObservasiStatusLabel,
  getVisitSortableScore,
  getWitaDateIndo,
  getWitaTimeHHmm,
  hasObservasiLogContent,
  hasVitalSigns,
  isInfusOrFluidObat,
  isSuntikVialConfig,
  isVialSuntikCandidate,
  normalizeJamKunjungan,
  normalizeObservasiHasil,
  normalizeObservasiJam,
  normalizeObservasiResepItems,
  parseVialMlFromStrength,
  parseVitalNumber,
  resolveEffectiveVialMl,
  roundQty,
  sanitizeObservasiResepItems,
};

const STORAGE_KEYS = {
  WBP: 'klinik_dompu_wbp_v1',
  KUNJUNGAN: 'klinik_dompu_kunjungan_v1',
  REFERENSI: 'klinik_dompu_referensi_v1',
  PENYAKIT: 'klinik_dompu_penyakit_v1',
  PENGATURAN: 'klinik_dompu_pengaturan_v1',
  AUDIT_LOG: 'klinik_dompu_audit_log_v1',
  SIDB_HISTORY: 'klinik_dompu_sidb_history_v1',
  MASTER_OBAT: 'klinik_dompu_master_obat_v1',
  RESEP_OBAT: 'klinik_dompu_resep_obat_v1',
  STOK_MUTASI: 'klinik_dompu_stok_mutasi_v1',
  OBSERVASI: 'klinik_dompu_observasi_v1',
  OBSERVASI_LOGS: 'klinik_dompu_observasi_logs_v1',
  SESSION: 'klinik_dompu_session_v1',
  FAILED_ATTEMPTS: 'klinik_dompu_failed_login_v1',
  THEME: 'klinik_dompu_theme',
};

// SHA-256 helper
export async function hashPassword(password: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Date helpers for dd/mm/yyyy
const parseDateMsCache = new Map<string, number>();

export function parseDateMs(str: string): number | null {
  if (!str) return null;
  const cached = parseDateMsCache.get(str);
  if (cached !== undefined) {
    return Number.isNaN(cached) ? null : cached;
  }

  let ms = NaN;
  const parts = str.split('/');
  if (parts.length === 3) {
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const year = parseInt(parts[2], 10);
    ms = new Date(year, month, day).getTime();
  } else {
    ms = new Date(str).getTime();
  }

  if (parseDateMsCache.size > 5000) {
    parseDateMsCache.clear();
  }
  parseDateMsCache.set(str, ms);
  return Number.isNaN(ms) ? null : ms;
}

export function parseDate(str: string): Date | null {
  const ms = parseDateMs(str);
  return ms === null ? null : new Date(ms);
}

export function formatDateIndo(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

const DD_MM_YYYY_REGEX = /^\d{2}\/\d{2}\/\d{4}$/;

export function normalizeDateIndo(raw: any): string {
  if (!raw) return '';
  if (raw instanceof Date) {
    return formatDateIndo(raw);
  }
  const str = String(raw).trim();
  if (!str) return '';

  if (DD_MM_YYYY_REGEX.test(str)) {
    return str;
  }

  if (str.includes('/')) {
    const parts = str.split('/');
    if (parts.length === 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10);
      let year = parseInt(parts[2], 10);
      if (year < 100) year += 2000;

      return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
    }
  }

  if (str.includes('-')) {
    const cleanDate = str.split('T')[0];
    const parts = cleanDate.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10);
      const day = parseInt(parts[2], 10);

      return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
    }
  }

  const parsed = parseDate(str);
  if (parsed && !isNaN(parsed.getTime())) {
    return formatDateIndo(parsed);
  }

  return str;
}

export const WITA_TIMEZONE = 'Asia/Makassar';

export function parseIsoDateBounds(
  startIso?: string,
  endIso?: string
): { startMs: number | null; endMs: number | null } {
  const parsePart = (iso?: string, endOfDay = false): number | null => {
    if (!iso) return null;
    const clean = String(iso).trim().split('T')[0];
    const parts = clean.split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const d = endOfDay
      ? new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999)
      : new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  };
  return {
    startMs: parsePart(startIso, false),
    endMs: parsePart(endIso, true),
  };
}

const witaPartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WITA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
let cachedNowWitaParts: { atMs: number; parts: { year: number; month: number; day: number } } | null = null;

export function getWitaDateParts(date?: Date): { year: number; month: number; day: number } {
  if (!date) {
    const nowMs = Date.now();
    if (cachedNowWitaParts && nowMs - cachedNowWitaParts.atMs < 1000) {
      return cachedNowWitaParts.parts;
    }
    const target = new Date(nowMs);
    const formatted = witaPartsFormatter.formatToParts(target);
    const parts = {
      year: Number(formatted.find((p) => p.type === 'year')?.value || target.getFullYear()),
      month: Number(formatted.find((p) => p.type === 'month')?.value || target.getMonth() + 1),
      day: Number(formatted.find((p) => p.type === 'day')?.value || target.getDate()),
    };
    cachedNowWitaParts = { atMs: nowMs, parts };
    return parts;
  }

  const parts = witaPartsFormatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value || date.getFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || date.getMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || date.getDate());
  return { year, month, day };
}

export function getWitaTodayDate(): Date {
  const { year, month, day } = getWitaDateParts();
  return new Date(year, month - 1, day);
}

export function getWitaTodayIso(): string {
  const { year, month, day } = getWitaDateParts();
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatLongDateWita(date: Date = new Date()): string {
  return date.toLocaleDateString('id-ID', {
    timeZone: WITA_TIMEZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'this_year';

export function getWitaPresetRange(preset: DateRangePreset): { start: string; end: string } {
  const today = getWitaTodayDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayIso = toIso(today);

  if (preset === 'today') {
    return { start: todayIso, end: todayIso };
  }
  if (preset === 'yesterday') {
    const y = getWitaTodayDate();
    y.setDate(today.getDate() - 1);
    const d = toIso(y);
    return { start: d, end: d };
  }
  if (preset === 'last_7_days') {
    const p = getWitaTodayDate();
    p.setDate(today.getDate() - 6);
    return { start: toIso(p), end: todayIso };
  }
  if (preset === 'last_30_days') {
    const p = getWitaTodayDate();
    p.setDate(today.getDate() - 29);
    return { start: toIso(p), end: todayIso };
  }
  if (preset === 'this_month') {
    return {
      start: `${today.getFullYear()}-${pad(today.getMonth() + 1)}-01`,
      end: todayIso,
    };
  }
  if (preset === 'last_month') {
    const prevM = today.getMonth() === 0 ? 11 : today.getMonth() - 1;
    const prevY = today.getMonth() === 0 ? today.getFullYear() - 1 : today.getFullYear();
    const lastDay = new Date(prevY, prevM + 1, 0).getDate();
    return {
      start: `${prevY}-${pad(prevM + 1)}-01`,
      end: `${prevY}-${pad(prevM + 1)}-${pad(lastDay)}`,
    };
  }
  return {
    start: `${today.getFullYear()}-01-01`,
    end: `${today.getFullYear()}-12-31`,
  };
}

export function detectActiveWitaPreset(
  startDate: string,
  endDate: string,
  candidates: DateRangePreset[]
): DateRangePreset | null {
  if (!startDate || !endDate) return null;
  for (const preset of candidates) {
    const range = getWitaPresetRange(preset);
    if (range.start === startDate && range.end === endDate) {
      return preset;
    }
  }
  return null;
}

export function formatDateTimeWita(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return String(dateInput || '-');
  return `${d.toLocaleString('id-ID', { timeZone: WITA_TIMEZONE })} WITA`;
}

export function getTodayFormatted(): string {
  const { year, month, day } = getWitaDateParts();
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

export function determineBlokByKamar(kamar: string | undefined | null): string {
  const normalized = normalizeRoomText(kamar);
  if (!normalized) return '';
  const clean = normalized.toLowerCase();

  if (clean.includes('tamping')) {
    return 'Blok Atas';
  }

  if (clean.includes('lansia')) {
    return 'Blok Bawah';
  }

  if (clean.includes('maximum') || clean.includes('maksim') || clean.includes('max')) {
    return 'Blok Bawah';
  }

  const numMatch = clean.match(/\b\d+\b/) || clean.match(/\d+/);
  if (numMatch) {
    const num = parseInt(numMatch[0], 10);
    if (num >= 8 && num <= 14) {
      return 'Blok Atas';
    }
    if (num >= 1 && num <= 7) {
      return 'Blok Bawah';
    }
  }

  return '';
}

export function dateToInputFormat(str: string): string {
  if (!str) return '';
  const parts = str.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return str;
}

export function inputFormatToDate(str: string): string {
  if (!str) return '';
  const parts = str.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return str;
}

export function calculateUsia(tanggal_lahir: string): number {
  const birth = parseDate(tanggal_lahir);
  if (!birth) return 0;
  const today = getWitaTodayDate();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return Math.max(0, age);
}

export function calculateSisaBulan(tgl_ekspirasi: string): number {
  const exp = parseDate(tgl_ekspirasi);
  if (!exp) return 0;
  const today = getWitaTodayDate();
  let months = (exp.getFullYear() - today.getFullYear()) * 12 + (exp.getMonth() - today.getMonth());
  if (exp.getDate() < today.getDate()) {
    months -= 1;
  }
  return Math.max(0, months);
}

export function getEkspirasiStatus(tgl_ekspirasi?: string): {
  hasDate: boolean;
  isExpired: boolean;
  monthsRemaining: number;
  daysRemaining: number;
  label: string;
} {
  if (!tgl_ekspirasi || !tgl_ekspirasi.trim()) {
    return {
      hasDate: false,
      isExpired: false,
      monthsRemaining: 0,
      daysRemaining: 0,
      label: 'Belum tercatat',
    };
  }
  const exp = parseDate(tgl_ekspirasi);
  if (!exp) {
    return {
      hasDate: false,
      isExpired: false,
      monthsRemaining: 0,
      daysRemaining: 0,
      label: tgl_ekspirasi,
    };
  }
  const today = getWitaTodayDate();
  const expMidnight = new Date(exp.getFullYear(), exp.getMonth(), exp.getDate()).getTime();
  const todayMidnight = today.getTime();
  const daysRemaining = Math.round((expMidnight - todayMidnight) / 86400000);

  if (daysRemaining < 0) {
    return {
      hasDate: true,
      isExpired: true,
      monthsRemaining: 0,
      daysRemaining,
      label: `Sudah Ekspirasi (${Math.abs(daysRemaining)} hari lalu)`,
    };
  }

  const monthsRemaining = calculateSisaBulan(tgl_ekspirasi);
  if (monthsRemaining === 0) {
    return {
      hasDate: true,
      isExpired: false,
      monthsRemaining: 0,
      daysRemaining,
      label: daysRemaining === 0 ? 'Ekspirasi Hari Ini' : `${daysRemaining} hari lagi`,
    };
  }

  return {
    hasDate: true,
    isExpired: false,
    monthsRemaining,
    daysRemaining,
    label: `Sisa ${monthsRemaining} bulan`,
  };
}

export function getRelativeTime(dateStr: string): string {
  const date = parseDate(dateStr);
  if (!date) return dateStr;
  const today = getWitaTodayDate();
  today.setHours(0, 0, 0, 0);
  date.setHours(0, 0, 0, 0);
  const diffTime = today.getTime() - date.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Hari ini';
  if (diffDays === 1) return 'Kemarin';
  if (diffDays > 1 && diffDays < 30) return `${diffDays} hari lalu`;
  if (diffDays >= 30 && diffDays < 365) return `${Math.floor(diffDays / 30)} bulan lalu`;
  return `${Math.floor(diffDays / 365)} tahun lalu`;
}

// Storage & Cross-Device Real-Time Sync Manager
export class DataStore {
  private wbpList: WbpItem[] = [];
  private kunjunganList: KunjunganItem[] = [];
  private referensiList: ReferensiItem[] = [];
  private penyakitList: PenyakitItem[] = [];
  private pengaturan: PengaturanApp = INITIAL_PENGATURAN;
  private auditLogs: AuditLog[] = [];
  private sidbHistory: SidbUpdateHistory[] = [];
  private masterObatList: MasterObatItem[] = [];
  private resepObatList: ResepObatItem[] = [];
  private stokMutasiList: StokMutasiItem[] = [];
  private observasiList: ObservasiItem[] = [];
  private observasiLogsList: ObservasiLogItem[] = [];
  private archiveYears: ArchiveYearSummary[] = [];
  private archivedYearCache = new Map<
    number,
    { kunjungan: KunjunganItem[]; resep_obat: ResepObatItem[]; stok_obat_mutasi: StokMutasiItem[] }
  >();
  private archivedYearPromises = new Map<number, Promise<boolean>>();
  private archivedResepById = new Map<string, ResepObatItem>();
  private listeners = new Set<() => void>();
  private version = 0;
  private syncInFlight: Promise<boolean> | null = null;
  private lastKnownServerVersion = 0;
  private eventSource: EventSource | null = null;
  private hasConnectedSseOnce = false;
  private pendingMutations = 0;
  private mutationSeq = 0;
  private needsResyncAfterWrite = false;
  private writeQueue: Promise<void> = Promise.resolve();
  private clientId: string;

  // Derived data memoization caches (invalidated when `this.version` increments)
  private cachedAllWbpList: WbpItem[] | null = null;
  private cachedWbpList: WbpItem[] | null = null;
  private cachedWbpVersion = -1;
  private cachedCalcActive: CalculatedKunjungan[] | null = null;
  private cachedCalcActiveVersion = -1;
  private cachedCalcAll: CalculatedKunjungan[] | null = null;
  private cachedCalcAllVersion = -1;
  private cachedResepList: ResepObatItem[] | null = null;
  private cachedResepVersion = -1;
  private refLookupMap: Map<
    string,
    { penyakit: string; icd10?: string; nama_icd10?: string; jenis?: JenisPenyakit }
  > | null = null;
  private refLookupVersion = -1;

  // Coalesced localStorage persistence so rapid mutations don't freeze the UI thread
  private dirtyStorageKeys = new Set<string>();
  private storageFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private isAuthenticated = false;
  private sseReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sseRetryCount = 0;
  private quotaToastShown = false;

  constructor() {
    this.clientId =
      typeof window !== 'undefined'
        ? 'client-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
        : 'ssr';
    this.loadFromLocalStorage();
    if (typeof window !== 'undefined') {
      this.isAuthenticated = Boolean(getAuthToken());
      this.initRealtimeSync();
    }
  }

  public setAuthenticated(active: boolean) {
    this.isAuthenticated = active;
    if (typeof window === 'undefined') return;
    if (active) {
      void this.syncFromDatabase();
      this.connectSse();
    } else {
      this.disconnectSse();
    }
  }

  private handleUnauthorized() {
    if (!this.isAuthenticated) return;
    this.isAuthenticated = false;
    this.disconnectSse();
    logoutSession('Sesi telah berakhir. Silakan login kembali.');
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getVersion(): number {
    return this.version;
  }

  private notifyListeners() {
    this.version += 1;
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.error('Store listener error:', err);
      }
    });
  }

  private async apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
    const token = getAuthToken();
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> | undefined),
      'X-Client-Id': this.clientId,
    };
    if (token && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, { cache: 'no-store', ...options, headers });
    if (res.status === 401 && !url.startsWith('/api/auth/login')) {
      this.handleUnauthorized();
    }
    return res;
  }

  private async apiFetchChecked(url: string, options: RequestInit = {}): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await this.apiFetch(url, options);
        if (res.ok) return res;
        let errText = `HTTP ${res.status}`;
        try {
          const parsed = await res.clone().json();
          if (parsed?.error) errText = parsed.error;
        } catch {
          // ignore non-json error body
        }
        const err = new Error(errText);
        if (res.status >= 500 && attempt < 2) {
          lastError = err;
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        throw err;
      } catch (err) {
        lastError = err;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Gagal terhubung ke server Cloud SQL');
  }

  private enqueueServerWrite(taskName: string, runner: () => Promise<Response>): Promise<boolean> {
    if (typeof window === 'undefined' || !this.isAuthenticated) return Promise.resolve(true);
    this.pendingMutations += 1;
    this.mutationSeq += 1;

    const task = this.writeQueue.then(async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const res = await runner();
          if (res.ok) {
            return true;
          }
          if (res.status === 401) {
            return false;
          }
          let errMsg = `HTTP ${res.status}`;
          try {
            const parsed = await res.clone().json();
            if (parsed?.error) errMsg = parsed.error;
          } catch {
            // ignore
          }
          lastError = new Error(errMsg);
          if (res.status >= 500 && attempt < 2) {
            await new Promise((r) => setTimeout(r, 900));
            continue;
          }
          break;
        } catch (err) {
          lastError = err;
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 900));
            continue;
          }
        }
      }
      console.error(`Failed to sync ${taskName}:`, lastError);
      return false;
    });

    this.writeQueue = task.then(
      () => undefined,
      () => undefined
    );

    return task.finally(() => {
      this.pendingMutations = Math.max(0, this.pendingMutations - 1);
      if (this.pendingMutations === 0 && this.needsResyncAfterWrite) {
        this.needsResyncAfterWrite = false;
        void this.syncFromDatabase();
      }
    });
  }

  private enqueueBatchWrite<T>(runner: () => Promise<T>): Promise<T> {
    this.pendingMutations += 1;
    this.mutationSeq += 1;

    const task = this.writeQueue.then(() => runner());
    this.writeQueue = task.then(
      () => undefined,
      () => undefined
    );

    return task.finally(() => {
      this.pendingMutations = Math.max(0, this.pendingMutations - 1);
      if (this.pendingMutations === 0 && this.needsResyncAfterWrite) {
        this.needsResyncAfterWrite = false;
        void this.syncFromDatabase();
      }
    });
  }

  private async checkForRemoteUpdates(): Promise<void> {
    if (typeof window === 'undefined' || !this.isAuthenticated || !getAuthToken()) return;
    if (this.pendingMutations > 0) {
      this.needsResyncAfterWrite = true;
      return;
    }
    try {
      const res = await this.apiFetch('/api/sync/version');
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data?.version === 'number' && data.version !== this.lastKnownServerVersion) {
        await this.syncFromDatabase();
      }
    } catch {
      // ignore transient offline poll
    }
  }

  private disconnectSse() {
    if (this.sseReconnectTimer) {
      clearTimeout(this.sseReconnectTimer);
      this.sseReconnectTimer = null;
    }
    this.sseRetryCount = 0;
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  private connectSse() {
    if (typeof window === 'undefined' || !this.isAuthenticated) return;
    const token = getAuthToken();
    if (!token) return;

    if (this.sseReconnectTimer) {
      clearTimeout(this.sseReconnectTimer);
      this.sseReconnectTimer = null;
    }
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }

    try {
      const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
      this.eventSource = es;

      es.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'connected') {
            this.sseRetryCount = 0;
            const versionMismatch =
              !this.lastKnownServerVersion ||
              (typeof msg.version === 'number' && msg.version !== this.lastKnownServerVersion);
            const wasConnectedBefore = this.hasConnectedSseOnce;
            this.hasConnectedSseOnce = true;
            if (versionMismatch) {
              void this.syncFromDatabase();
            } else if (wasConnectedBefore) {
              void this.checkForRemoteUpdates();
            }
          } else if (msg.type === 'sync') {
            if (msg.sourceClientId !== this.clientId) {
              void this.syncFromDatabase();
            } else if (typeof msg.version === 'number') {
              this.lastKnownServerVersion = msg.version;
            }
          }
        } catch {
          // ignore malformed heartbeat
        }
      };

      es.onerror = () => {
        es.close();
        if (this.eventSource === es) {
          this.eventSource = null;
        }
        if (this.isAuthenticated && getAuthToken()) {
          this.sseRetryCount += 1;
          const backoffMs = Math.min(30000, 4000 * Math.pow(1.5, Math.min(this.sseRetryCount - 1, 5)));
          const jitterMs = Math.floor(Math.random() * 1500);
          this.sseReconnectTimer = setTimeout(() => this.connectSse(), backoffMs + jitterMs);
        }
      };
    } catch {
      // ignore if EventSource unavailable
    }
  }

  private initRealtimeSync() {
    if (this.isAuthenticated && getAuthToken()) {
      void this.syncFromDatabase();
      this.connectSse();
    }

    window.addEventListener('focus', () => {
      void this.checkForRemoteUpdates();
    });
    window.addEventListener('online', () => {
      if (this.isAuthenticated && getAuthToken()) {
        void this.syncFromDatabase();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.checkForRemoteUpdates();
      }
    });

    setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        this.eventSource?.readyState !== EventSource.OPEN
      ) {
        void this.checkForRemoteUpdates();
      }
    }, 12000);

    window.addEventListener('beforeunload', () => this.flushLocalStorage());
    window.addEventListener('pagehide', () => this.flushLocalStorage());
  }

  private loadFromLocalStorage() {
    if (typeof localStorage === 'undefined') {
      this.wbpList = INITIAL_WBP.map((w) => {
        const room = (w.kamar || w.kamar_sidb || '').trim();
        return {
          ...w,
          kamar: room,
          blok: determineBlokByKamar(room),
        };
      });
      this.kunjunganList = INITIAL_KUNJUNGAN.map((k) => ({
        ...k,
        tanggal: normalizeDateIndo(k.tanggal),
      }));
      this.referensiList = INITIAL_REFERENSI;
      this.penyakitList = INITIAL_PENYAKIT;
      this.pengaturan = INITIAL_PENGATURAN;
      this.auditLogs = [];
      this.sidbHistory = [];
      this.masterObatList = INITIAL_MASTER_OBAT.map(normalizeMasterObatRecord);
      this.resepObatList = [];
      this.stokMutasiList = [];
      this.observasiList = [];
      this.observasiLogsList = [];
      return;
    }

    try {
      const storedWbp = localStorage.getItem(STORAGE_KEYS.WBP);
      const rawWbp: WbpItem[] = storedWbp ? JSON.parse(storedWbp) : INITIAL_WBP;
      let batchMigrated = false;
      this.wbpList = rawWbp.map((w) => {
        const room = (w.kamar || w.kamar_sidb || '').trim();
        const normalizedBatch = normalizeBatchBpjsName(w.batch_bpjs);
        if (normalizedBatch !== (w.batch_bpjs || '')) {
          batchMigrated = true;
        }
        return {
          ...w,
          kamar: room,
          blok: determineBlokByKamar(room),
          batch_bpjs: normalizedBatch,
        };
      });

      const storedKunjungan = localStorage.getItem(STORAGE_KEYS.KUNJUNGAN);
      this.kunjunganList = (storedKunjungan ? JSON.parse(storedKunjungan) : INITIAL_KUNJUNGAN).map(
        (k: KunjunganItem) => ({
          ...k,
          tanggal: normalizeDateIndo(k.tanggal),
          jam_kunjungan: normalizeJamKunjungan(k.jam_kunjungan) || undefined,
        })
      );

      const storedRef = localStorage.getItem(STORAGE_KEYS.REFERENSI);
      this.referensiList = storedRef ? JSON.parse(storedRef) : INITIAL_REFERENSI;

      const storedPenyakit = localStorage.getItem(STORAGE_KEYS.PENYAKIT);
      this.penyakitList = storedPenyakit ? JSON.parse(storedPenyakit) : INITIAL_PENYAKIT;

      const storedPengaturan = localStorage.getItem(STORAGE_KEYS.PENGATURAN);
      const parsedPengaturan = storedPengaturan
        ? { ...INITIAL_PENGATURAN, ...JSON.parse(storedPengaturan) }
        : INITIAL_PENGATURAN;
      const normalizedBatches = normalizeBatchConfigs(parsedPengaturan.batches);
      if (JSON.stringify(normalizedBatches) !== JSON.stringify(parsedPengaturan.batches || [])) {
        batchMigrated = true;
      }
      this.pengaturan = {
        ...parsedPengaturan,
        batches: normalizedBatches,
      };
      if (batchMigrated) {
        try {
          if (storedWbp) localStorage.setItem(STORAGE_KEYS.WBP, JSON.stringify(this.wbpList));
          if (storedPengaturan) {
            localStorage.setItem(STORAGE_KEYS.PENGATURAN, JSON.stringify(this.pengaturan));
          }
        } catch {
          // ignore quota errors during startup migration
        }
      }

      const storedAudit = localStorage.getItem(STORAGE_KEYS.AUDIT_LOG);
      this.auditLogs = storedAudit ? JSON.parse(storedAudit) : [];

      const storedSidbHistory = localStorage.getItem(STORAGE_KEYS.SIDB_HISTORY);
      this.sidbHistory = storedSidbHistory ? JSON.parse(storedSidbHistory) : [];

      const storedObat = localStorage.getItem(STORAGE_KEYS.MASTER_OBAT);
      this.masterObatList = (storedObat ? JSON.parse(storedObat) : INITIAL_MASTER_OBAT).map(
        normalizeMasterObatRecord
      );

      const storedResep = localStorage.getItem(STORAGE_KEYS.RESEP_OBAT);
      this.resepObatList = storedResep ? JSON.parse(storedResep) : [];

      const storedMutasi = localStorage.getItem(STORAGE_KEYS.STOK_MUTASI);
      this.stokMutasiList = storedMutasi ? JSON.parse(storedMutasi) : [];

      const storedObservasi = localStorage.getItem(STORAGE_KEYS.OBSERVASI);
      this.observasiList = storedObservasi
        ? (JSON.parse(storedObservasi) as ObservasiItem[]).map((o) => ({
            ...o,
            tanggal_mulai: normalizeDateIndo(o.tanggal_mulai),
            jam_mulai: normalizeObservasiJam(o.jam_mulai, false),
            tanggal_selesai: o.tanggal_selesai ? normalizeDateIndo(o.tanggal_selesai) : undefined,
            jam_selesai: o.jam_selesai ? normalizeObservasiJam(o.jam_selesai, false) : undefined,
            hasil_akhir: normalizeObservasiHasil(o.hasil_akhir),
          }))
        : [];

      const storedObservasiLogs = localStorage.getItem(STORAGE_KEYS.OBSERVASI_LOGS);
      const localObatMap = new Map(this.masterObatList.map((o) => [o.id, o]));
      this.observasiLogsList = storedObservasiLogs
        ? (JSON.parse(storedObservasiLogs) as ObservasiLogItem[]).map((l) => {
            const normalizedItems = normalizeObservasiResepItems(l, localObatMap);
            return {
              ...l,
              tanggal: normalizeDateIndo(l.tanggal),
              jam: normalizeObservasiJam(l.jam, false),
              resep_items: normalizedItems.length > 0 ? normalizedItems : undefined,
            };
          })
        : [];
    } catch (e) {
      console.error('Failed to load storage, initializing with defaults', e);
      this.wbpList = INITIAL_WBP;
      this.kunjunganList = INITIAL_KUNJUNGAN;
      this.referensiList = INITIAL_REFERENSI;
      this.penyakitList = INITIAL_PENYAKIT;
      this.pengaturan = INITIAL_PENGATURAN;
      this.masterObatList = INITIAL_MASTER_OBAT.map(normalizeMasterObatRecord);
      this.resepObatList = [];
      this.stokMutasiList = [];
      this.observasiList = [];
      this.observasiLogsList = [];
    }
  }

  public async syncFromDatabase(): Promise<boolean> {
    if (typeof window === 'undefined' || !getAuthToken()) return false;
    if (this.pendingMutations > 0) {
      this.needsResyncAfterWrite = true;
      return false;
    }
    if (this.syncInFlight) return this.syncInFlight;

    const seqAtStart = this.mutationSeq;

    this.syncInFlight = (async () => {
      try {
        const conditionalHeaders: Record<string, string> = {};
        if (this.lastKnownServerVersion > 0) {
          conditionalHeaders['If-None-Match'] = `W/"klinik-${this.lastKnownServerVersion}"`;
        }
        const res = await this.apiFetch('/api/sync/state', { headers: conditionalHeaders });
        if (res.status === 304) return true;
        if (!res.ok) return false;
        const snapshot = await res.json();

        if (!snapshot || typeof snapshot !== 'object') return false;
        if (!Array.isArray(snapshot.wbp) || !Array.isArray(snapshot.kunjungan)) return false;

        // Abort overwriting if a local write started while this snapshot was in flight
        if (this.pendingMutations > 0 || this.mutationSeq !== seqAtStart) {
          this.needsResyncAfterWrite = true;
          return false;
        }

        if (snapshot.version) {
          this.lastKnownServerVersion = snapshot.version;
        }

        this.wbpList = snapshot.wbp.map((w: WbpItem) => {
          const room = (w.kamar || w.kamar_sidb || '').trim();
          return {
            ...w,
            kamar: room,
            blok: w.blok || determineBlokByKamar(room),
            batch_bpjs: normalizeBatchBpjsName(w.batch_bpjs),
          };
        });

        this.kunjunganList = snapshot.kunjungan.map((k: KunjunganItem) => ({
          ...k,
          tanggal: normalizeDateIndo(k.tanggal),
          jam_kunjungan: normalizeJamKunjungan(k.jam_kunjungan) || undefined,
        }));

        if (Array.isArray(snapshot.referensi) && snapshot.referensi.length > 0) {
          this.referensiList = snapshot.referensi;
        }

        if (Array.isArray(snapshot.penyakit) && snapshot.penyakit.length > 0) {
          this.penyakitList = snapshot.penyakit;
        }

        if (snapshot.pengaturan && typeof snapshot.pengaturan === 'object') {
          const mergedSettings = { ...INITIAL_PENGATURAN, ...snapshot.pengaturan };
          this.pengaturan = {
            ...mergedSettings,
            batches: normalizeBatchConfigs(mergedSettings.batches),
          };
        }

        if (Array.isArray(snapshot.sidb_history)) {
          this.sidbHistory = snapshot.sidb_history;
        }

        if (Array.isArray(snapshot.audit_logs)) {
          this.auditLogs = snapshot.audit_logs;
        }

        if (Array.isArray(snapshot.master_obat) && snapshot.master_obat.length > 0) {
          this.masterObatList = snapshot.master_obat.map(normalizeMasterObatRecord);
        }

        if (Array.isArray(snapshot.resep_obat)) {
          this.resepObatList = snapshot.resep_obat;
        }

        if (Array.isArray(snapshot.stok_obat_mutasi)) {
          this.stokMutasiList = snapshot.stok_obat_mutasi;
        }

        if (Array.isArray(snapshot.observasi)) {
          this.observasiList = snapshot.observasi.map((o: ObservasiItem) => ({
            ...o,
            tanggal_mulai: normalizeDateIndo(o.tanggal_mulai),
            jam_mulai: normalizeObservasiJam(o.jam_mulai, false),
            tanggal_selesai: o.tanggal_selesai ? normalizeDateIndo(o.tanggal_selesai) : undefined,
            jam_selesai: o.jam_selesai ? normalizeObservasiJam(o.jam_selesai, false) : undefined,
            hasil_akhir: normalizeObservasiHasil(o.hasil_akhir),
          }));
        }

        if (Array.isArray(snapshot.observasi_logs)) {
          const syncedObatMap = new Map(this.masterObatList.map((o) => [o.id, o]));
          this.observasiLogsList = snapshot.observasi_logs.map((l: ObservasiLogItem) => {
            const normalizedItems = normalizeObservasiResepItems(l, syncedObatMap);
            return {
              ...l,
              tanggal: normalizeDateIndo(l.tanggal),
              jam: normalizeObservasiJam(l.jam, false),
              resep_items: normalizedItems.length > 0 ? normalizedItems : undefined,
            };
          });
        }

        if (Array.isArray(snapshot.archive_years)) {
          this.archiveYears = snapshot.archive_years;
        }

        this.archivedYearCache.clear();
        this.archivedYearPromises.clear();
        this.archivedResepById.clear();

        this.saveToLocalStorage();
        this.notifyListeners();
        return true;
      } catch {
        // Silently continue with cached local data if offline
        return false;
      } finally {
        this.syncInFlight = null;
      }
    })();

    return this.syncInFlight;
  }

  private writeStorageKey(key: string): void {
    switch (key) {
      case STORAGE_KEYS.WBP:
        localStorage.setItem(STORAGE_KEYS.WBP, JSON.stringify(this.wbpList));
        break;
      case STORAGE_KEYS.KUNJUNGAN:
        localStorage.setItem(STORAGE_KEYS.KUNJUNGAN, JSON.stringify(this.kunjunganList));
        break;
      case STORAGE_KEYS.REFERENSI:
        localStorage.setItem(STORAGE_KEYS.REFERENSI, JSON.stringify(this.referensiList));
        break;
      case STORAGE_KEYS.PENYAKIT:
        localStorage.setItem(STORAGE_KEYS.PENYAKIT, JSON.stringify(this.penyakitList));
        break;
      case STORAGE_KEYS.PENGATURAN: {
        const { password_hash: _omit, ...safePengaturan } = this.pengaturan as PengaturanApp;
        localStorage.setItem(STORAGE_KEYS.PENGATURAN, JSON.stringify(safePengaturan));
        break;
      }
      case STORAGE_KEYS.AUDIT_LOG:
        localStorage.setItem(STORAGE_KEYS.AUDIT_LOG, JSON.stringify(this.auditLogs.slice(0, 200)));
        break;
      case STORAGE_KEYS.SIDB_HISTORY:
        localStorage.setItem(STORAGE_KEYS.SIDB_HISTORY, JSON.stringify(this.sidbHistory));
        break;
      case STORAGE_KEYS.MASTER_OBAT:
        localStorage.setItem(STORAGE_KEYS.MASTER_OBAT, JSON.stringify(this.masterObatList));
        break;
      case STORAGE_KEYS.RESEP_OBAT:
        localStorage.setItem(STORAGE_KEYS.RESEP_OBAT, JSON.stringify(this.resepObatList));
        break;
      case STORAGE_KEYS.STOK_MUTASI:
        localStorage.setItem(STORAGE_KEYS.STOK_MUTASI, JSON.stringify(this.stokMutasiList));
        break;
      case STORAGE_KEYS.OBSERVASI:
        localStorage.setItem(STORAGE_KEYS.OBSERVASI, JSON.stringify(this.observasiList));
        break;
      case STORAGE_KEYS.OBSERVASI_LOGS:
        localStorage.setItem(STORAGE_KEYS.OBSERVASI_LOGS, JSON.stringify(this.observasiLogsList));
        break;
    }
  }

  private flushLocalStorage() {
    if (this.storageFlushTimer) {
      clearTimeout(this.storageFlushTimer);
      this.storageFlushTimer = null;
    }
    if (this.dirtyStorageKeys.size === 0 || typeof window === 'undefined') return;
    const keys = Array.from(this.dirtyStorageKeys);
    this.dirtyStorageKeys.clear();

    const criticalOrder = [
      STORAGE_KEYS.WBP,
      STORAGE_KEYS.KUNJUNGAN,
      STORAGE_KEYS.OBSERVASI,
      STORAGE_KEYS.OBSERVASI_LOGS,
      STORAGE_KEYS.RESEP_OBAT,
      STORAGE_KEYS.PENGATURAN,
      STORAGE_KEYS.REFERENSI,
      STORAGE_KEYS.PENYAKIT,
      STORAGE_KEYS.MASTER_OBAT,
      STORAGE_KEYS.STOK_MUTASI,
      STORAGE_KEYS.SIDB_HISTORY,
      STORAGE_KEYS.AUDIT_LOG,
    ];
    keys.sort((a, b) => criticalOrder.indexOf(a) - criticalOrder.indexOf(b));

    for (const key of keys) {
      try {
        this.writeStorageKey(key);
      } catch (e: any) {
        const isQuota =
          e?.name === 'QuotaExceededError' ||
          e?.code === 22 ||
          String(e?.message || '').toLowerCase().includes('quota');
        if (isQuota) {
          try {
            localStorage.removeItem(STORAGE_KEYS.AUDIT_LOG);
            localStorage.removeItem(STORAGE_KEYS.SIDB_HISTORY);
            if (key !== STORAGE_KEYS.AUDIT_LOG && key !== STORAGE_KEYS.SIDB_HISTORY) {
              this.writeStorageKey(key);
              continue;
            }
          } catch {
            // still full after eviction
          }
          if (!this.quotaToastShown) {
            this.quotaToastShown = true;
            showToast(
              'Kapasitas cache browser penuh. Data tetap tersimpan di Cloud SQL server.',
              'warning'
            );
          }
        }
        console.error(`Failed to save ${key} to localStorage`, e);
      }
    }
  }

  private saveToLocalStorage(keys?: string[]) {
    if (typeof window === 'undefined') return;
    const targets = keys && keys.length > 0
      ? keys
      : [
          STORAGE_KEYS.WBP,
          STORAGE_KEYS.KUNJUNGAN,
          STORAGE_KEYS.OBSERVASI,
          STORAGE_KEYS.OBSERVASI_LOGS,
          STORAGE_KEYS.REFERENSI,
          STORAGE_KEYS.PENYAKIT,
          STORAGE_KEYS.PENGATURAN,
          STORAGE_KEYS.AUDIT_LOG,
          STORAGE_KEYS.SIDB_HISTORY,
          STORAGE_KEYS.MASTER_OBAT,
          STORAGE_KEYS.RESEP_OBAT,
          STORAGE_KEYS.STOK_MUTASI,
        ];
    for (const k of targets) {
      this.dirtyStorageKeys.add(k);
    }
    if (!this.storageFlushTimer) {
      this.storageFlushTimer = setTimeout(() => {
        this.flushLocalStorage();
      }, 150);
    }
  }

  public logAudit(aksi: string, rincian: string) {
    const log: AuditLog = {
      id: 'log-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      waktu: new Date().toISOString(),
      aksi,
      rincian,
      perangkat: navigator.userAgent.includes('Mobile') ? 'Smartphone' : 'Komputer Desktop',
    };
    this.auditLogs.unshift(log);
    if (this.auditLogs.length > 500) {
      this.auditLogs = this.auditLogs.slice(0, 500);
    }
    this.saveToLocalStorage([STORAGE_KEYS.AUDIT_LOG]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('logAudit', () =>
        this.apiFetch('/api/audit', {
          method: 'POST',
          body: JSON.stringify(log),
        })
      );
    }
  }

  // WBP Methods
  public getAllWbpList(): WbpItem[] {
    if (this.cachedAllWbpList && this.cachedWbpVersion === this.version) {
      return this.cachedAllWbpList;
    }

    // Single O(K) pass to resolve the latest non-empty room per patient
    type RoomCandidate = { dateMs: number; minutes: number; createdMs: number; kamar: string };
    const latestById = new Map<string, RoomCandidate>();
    const latestByName = new Map<string, RoomCandidate>();
    const isNewer = (cand: RoomCandidate, prev?: RoomCandidate) => {
      if (!prev) return true;
      if (cand.dateMs !== prev.dateMs) return cand.dateMs > prev.dateMs;
      if (cand.minutes !== prev.minutes) return cand.minutes > prev.minutes;
      return cand.createdMs > prev.createdMs;
    };

    for (let i = 0; i < this.kunjunganList.length; i++) {
      const k = this.kunjunganList[i];
      if (k.dihapus) continue;
      const room = normalizeRoomText(k.kamar);
      if (!room) continue;
      const score = getVisitSortableScore(k);
      const candidate: RoomCandidate = { ...score, kamar: room };

      if (k.wbp_id) {
        const prev = latestById.get(k.wbp_id);
        if (isNewer(candidate, prev)) {
          latestById.set(k.wbp_id, candidate);
        }
      }
      if (k.nama) {
        const cleanName = k.nama.trim().toLowerCase();
        if (cleanName) {
          const prev = latestByName.get(cleanName);
          if (isNewer(candidate, prev)) {
            latestByName.set(cleanName, candidate);
          }
        }
      }
    }

    const allResult = this.wbpList.map((w) => {
      const cleanName = w.nama ? w.nama.trim().toLowerCase() : '';
      const fromId = latestById.get(w.id);
      const fromName = cleanName ? latestByName.get(cleanName) : undefined;
      let latestCandidate: RoomCandidate | undefined;
      if (fromId && fromName) {
        latestCandidate = isNewer(fromId, fromName) ? fromId : fromName;
      } else {
        latestCandidate = fromId || fromName;
      }

      const masterRoom = normalizeRoomText(w.kamar || w.kamar_sidb);
      const sumber = (w.sumber_update || '').trim().toLowerCase();
      const isKamtibOrSidb = sumber.includes('kamtib') || sumber.includes('sidb');
      const masterUpdatedMs = w.terakhir_diperbarui ? Date.parse(w.terakhir_diperbarui) : NaN;
      const latestVisitMs = latestCandidate?.createdMs || 0;

      // If Kamtib or SIDB updated the room more recently than the latest recorded visit,
      // master WBP room wins so Klinik immediately reflects Kamtib changes while historical visits keep old kamar.
      const preferMasterRoom =
        Boolean(masterRoom) &&
        isKamtibOrSidb &&
        !Number.isNaN(masterUpdatedMs) &&
        masterUpdatedMs >= latestVisitMs;

      const currentRoom = preferMasterRoom
        ? masterRoom
        : normalizeRoomText(latestCandidate?.kamar || masterRoom);
      const currentBlok = preferMasterRoom
        ? (w.blok || determineBlokByKamar(currentRoom))
        : (determineBlokByKamar(currentRoom) || w.blok || '');
      return {
        ...w,
        kamar: currentRoom,
        kamar_sidb: normalizeRoomText(w.kamar_sidb),
        blok: currentBlok,
      };
    });

    this.cachedAllWbpList = allResult;
    this.cachedWbpList = allResult.filter((w) => !isWbpArchived(w));
    this.cachedWbpVersion = this.version;
    return allResult;
  }

  // Active WBP list only (excludes WBP archived as Bebas / Pindah)
  public getWbpList(): WbpItem[] {
    if (this.cachedWbpList && this.cachedWbpVersion === this.version) {
      return this.cachedWbpList;
    }
    this.getAllWbpList();
    return this.cachedWbpList || [];
  }

  // Resolves across all WBP (including archived) so historical medical records remain accessible
  public getWbpById(id: string): WbpItem | undefined {
    return this.getAllWbpList().find((w) => w.id === id);
  }

  public findWbpByNameOrNik(query: string, limit?: number): WbpItem[] {
    return searchWbpList(this.getWbpList(), query, { limit });
  }

  public addWbp(item: Omit<WbpItem, 'id' | 'no'>): WbpItem {
    const newId = 'wbp-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6);
    const newNo = this.wbpList.length > 0 ? Math.max(...this.wbpList.map((w) => w.no || 0)) + 1 : 1;
    const cleanRoom = normalizeRoomText(item.kamar || item.kamar_sidb);
    const autoBlok = determineBlokByKamar(cleanRoom);
    const nowIso = new Date().toISOString();
    const newItem: WbpItem = {
      ...item,
      id: newId,
      no: newNo,
      kamar: cleanRoom,
      blok: autoBlok,
      kamar_sidb: normalizeRoomText(item.kamar_sidb || cleanRoom),
      kamar_sejak: cleanRoom ? (item.kamar_sejak || nowIso) : (item.kamar_sejak || ''),
      status_arsip: item.status_arsip || 'aktif',
      batch_bpjs: normalizeBatchBpjsName(item.batch_bpjs),
      dibuat_pada: nowIso,
      terakhir_diperbarui: nowIso,
    };
    this.wbpList.push(newItem);
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('addWbp', () =>
        this.apiFetch('/api/wbp', {
          method: 'POST',
          body: JSON.stringify(newItem),
        })
      );
    }

    this.logAudit('Tambah WBP', `Menambah data WBP: ${newItem.nama} (NIK: ${newItem.nik})`);
    return newItem;
  }

  public updateWbp(id: string, updates: Partial<WbpItem>, syncToServer = true): WbpItem | null {
    const idx = this.wbpList.findIndex((w) => w.id === id);
    if (idx === -1) return null;
    const finalKamar =
      updates.kamar !== undefined
        ? normalizeRoomText(updates.kamar)
        : normalizeRoomText(this.wbpList[idx].kamar);
    const finalBlok =
      updates.kamar !== undefined
        ? determineBlokByKamar(finalKamar)
        : updates.blok !== undefined
          ? updates.blok
          : determineBlokByKamar(finalKamar);
    const finalBatch =
      updates.batch_bpjs !== undefined
        ? normalizeBatchBpjsName(updates.batch_bpjs)
        : normalizeBatchBpjsName(this.wbpList[idx].batch_bpjs);

    this.wbpList[idx] = {
      ...this.wbpList[idx],
      ...updates,
      kamar: finalKamar,
      blok: finalBlok,
      batch_bpjs: finalBatch,
      terakhir_diperbarui: new Date().toISOString(),
    };
    this.saveToLocalStorage();
    this.notifyListeners();

    if (syncToServer && typeof window !== 'undefined') {
      const itemSnapshot = { ...this.wbpList[idx] };
      void this.enqueueServerWrite('updateWbp', () =>
        this.apiFetch(`/api/wbp/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(itemSnapshot),
        })
      );
    }

    this.logAudit('Ubah WBP', `Memperbarui data WBP: ${this.wbpList[idx].nama}`);
    return this.wbpList[idx];
  }

  public deleteWbp(id: string): boolean {
    const idx = this.wbpList.findIndex((w) => w.id === id);
    if (idx === -1) return false;
    const deleted = this.wbpList.splice(idx, 1)[0];
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('deleteWbp', () =>
        this.apiFetch(`/api/wbp/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        })
      );
    }

    this.logAudit('Hapus WBP', `Menghapus WBP: ${deleted.nama}`);
    return true;
  }

  public async applySidbUpdates(params: {
    newWbp: WbpItem[];
    updatedWbp: WbpItem[];
    missingIds: string[];
    history: Omit<SidbUpdateHistory, 'id'>;
  }): Promise<{ added: number; updated: number; flagged: number; archived: number; loggedRooms: number }> {
    const nowIso = new Date().toISOString();
    const witaDateStr = new Date().toLocaleDateString('id-ID', {
      timeZone: WITA_TIMEZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    const normalizedNew = params.newWbp.map((w) => {
      const cleanRoom = '11';
      return {
        ...w,
        lama_pidana: normalizeSentenceDuration(w.lama_pidana),
        kamar: cleanRoom,
        kamar_sidb: cleanRoom,
        blok: determineBlokByKamar(cleanRoom),
        kamar_sejak: nowIso,
        batch_bpjs: 'Belum masuk batch',
        status_arsip: 'aktif' as const,
        sumber_update: 'SIDB',
        terakhir_diperbarui: nowIso,
        dibuat_pada: w.dibuat_pada || nowIso,
      };
    });

    const normalizedUpdated = params.updatedWbp.map((u) => {
      const cleanRoom = normalizeRoomText(u.kamar || u.kamar_sidb);
      return {
        ...u,
        lama_pidana: normalizeSentenceDuration(u.lama_pidana),
        kamar: cleanRoom,
        kamar_sidb: normalizeRoomText(u.kamar_sidb || cleanRoom),
        blok: determineBlokByKamar(cleanRoom),
        status_arsip: 'aktif' as const,
        perlu_dicek: false,
        sumber_update: 'SIDB',
        terakhir_diperbarui: nowIso,
      };
    });

    let serverResult = {
      added: normalizedNew.length,
      updated: normalizedUpdated.length,
      flagged: 0,
      archived: 0,
      loggedRooms: 0,
    };

    if (typeof window !== 'undefined') {
      const res = await this.enqueueBatchWrite(async () => {
        const apiRes = await this.apiFetchChecked('/api/wbp/sidb-apply', {
          method: 'POST',
          body: JSON.stringify({
            newWbp: normalizedNew,
            updatedWbp: normalizedUpdated,
            missingIds: params.missingIds,
            history: params.history,
          }),
        });
        return (await apiRes.json()) as {
          added?: number;
          updated?: number;
          flagged?: number;
          archived?: number;
          loggedRooms?: number;
        };
      });
      serverResult = {
        added: res.added ?? normalizedNew.length,
        updated: res.updated ?? normalizedUpdated.length,
        flagged: res.flagged ?? 0,
        archived: res.archived ?? 0,
        loggedRooms: res.loggedRooms ?? 0,
      };
      this.lastKnownServerVersion = 0;
      await this.syncFromDatabase();
    } else {
      normalizedNew.forEach((item) => this.wbpList.push(item));
      normalizedUpdated.forEach((u) => {
        const idx = this.wbpList.findIndex((w) => w.id === u.id);
        if (idx !== -1) {
          this.wbpList[idx] = { ...this.wbpList[idx], ...u };
        }
      });
      const updatedIdSet = new Set(normalizedUpdated.map((u) => u.id));
      let archived = 0;
      params.missingIds.forEach((id) => {
        if (updatedIdSet.has(id)) return;
        const idx = this.wbpList.findIndex((w) => w.id === id);
        if (idx !== -1 && !isWbpArchived(this.wbpList[idx])) {
          this.wbpList[idx] = {
            ...this.wbpList[idx],
            status_arsip: 'arsip',
            alasan_arsip: 'Bebas',
            tanggal_arsip: witaDateStr,
            catatan_arsip: `Otomatis: tidak ditemukan pada pembaruan SIDB "${params.history.nama_file}"`,
            perlu_dicek: false,
            sumber_update: 'SIDB',
            terakhir_diperbarui: nowIso,
          };
          archived += 1;
        }
      });
      serverResult.archived = archived;
      this.sidbHistory.unshift({ ...params.history, id: 'sidb-' + Date.now() });
      this.saveToLocalStorage();
      this.notifyListeners();
    }

    this.logAudit(
      'Update SIDB',
      `Sinkronisasi SIDB "${params.history.nama_file}": +${serverResult.added} baru (Kamar 11), ${serverResult.updated} diperbarui, ${serverResult.archived} otomatis arsip`
    );
    return serverResult;
  }

  public async bulkImportWbp(items: WbpItem[], replaceAll = false) {
    const nowIso = new Date().toISOString();
    const normalizedItems = items.map((w) => {
      const room = normalizeRoomText(w.kamar || w.kamar_sidb);
      return {
        ...w,
        lama_pidana: normalizeSentenceDuration(w.lama_pidana),
        kamar: room,
        kamar_sidb: normalizeRoomText(w.kamar_sidb || room),
        blok: determineBlokByKamar(room),
        batch_bpjs: normalizeBatchBpjsName(w.batch_bpjs),
        sumber_update: w.sumber_update || 'Impor',
        terakhir_diperbarui: nowIso,
        dibuat_pada: w.dibuat_pada || nowIso,
      };
    });

    const changedItems: WbpItem[] = [];
    if (replaceAll) {
      this.wbpList = normalizedItems;
    } else {
      for (const item of normalizedItems) {
        const existingIdx = this.wbpList.findIndex(
          (w) =>
            (w.nik && item.nik && w.nik === item.nik) ||
            w.nama.trim().toLowerCase() === item.nama.trim().toLowerCase()
        );
        if (existingIdx !== -1) {
          const merged: WbpItem = {
            ...this.wbpList[existingIdx],
            ...item,
            id: this.wbpList[existingIdx].id,
            no: this.wbpList[existingIdx].no,
          };
          this.wbpList[existingIdx] = merged;
          changedItems.push(merged);
        } else {
          this.wbpList.push(item);
          changedItems.push(item);
        }
      }
    }
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      const payload = replaceAll ? [...this.wbpList] : changedItems;
      await this.enqueueBatchWrite(async () => {
        if (replaceAll) {
          await this.apiFetchChecked('/api/wbp/all', { method: 'DELETE' });
        }
        if (payload.length > 0) {
          await this.apiFetchChecked('/api/wbp/batch', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
        }
      });
    }

    this.logAudit(
      'Impor WBP',
      `Mengimpor ${items.length} WBP (${replaceAll ? 'Timpa Semua' : 'Tambah/Perbarui'})`
    );
  }

  public async bulkImportWbpSelective(params: {
    newItems: WbpItem[];
    updatedItems: WbpItem[];
    summaryText?: string;
  }): Promise<{ addedCount: number; updatedCount: number }> {
    const nowIso = new Date().toISOString();
    const normalizeRecord = (w: WbpItem): WbpItem => {
      const room = normalizeRoomText(w.kamar || w.kamar_sidb);
      return {
        ...w,
        lama_pidana: normalizeSentenceDuration(w.lama_pidana),
        kamar: room,
        kamar_sidb: normalizeRoomText(w.kamar_sidb || room),
        blok: determineBlokByKamar(room),
        batch_bpjs: normalizeBatchBpjsName(w.batch_bpjs),
        terakhir_diperbarui: nowIso,
        dibuat_pada: w.dibuat_pada || nowIso,
      };
    };

    const normalizedNew = params.newItems.map(normalizeRecord);
    const normalizedUpdated = params.updatedItems.map(normalizeRecord);

    const updatedById = new Map<string, WbpItem>(normalizedUpdated.map((u) => [u.id, u]));
    this.wbpList = this.wbpList.map((existing) => updatedById.get(existing.id) || existing);
    for (const item of normalizedNew) {
      this.wbpList.push(item);
    }

    this.saveToLocalStorage();
    this.notifyListeners();

    const changedPayload = [...normalizedUpdated, ...normalizedNew];
    if (typeof window !== 'undefined' && changedPayload.length > 0) {
      await this.enqueueBatchWrite(async () => {
        await this.apiFetchChecked('/api/wbp/batch', {
          method: 'POST',
          body: JSON.stringify(changedPayload),
        });
      });
    }

    this.logAudit(
      'Impor WBP Selektif',
      params.summaryText ||
        `Menambah ${normalizedNew.length} WBP baru & memperbarui selektif ${normalizedUpdated.length} WBP`
    );

    return {
      addedCount: normalizedNew.length,
      updatedCount: normalizedUpdated.length,
    };
  }

  // Kunjungan Methods
  public getRawKunjungan(): KunjunganItem[] {
    return this.kunjunganList;
  }

  public getCalculatedKunjungan(includeDeleted = false): CalculatedKunjungan[] {
    if (!includeDeleted && this.cachedCalcActive && this.cachedCalcActiveVersion === this.version) {
      return this.cachedCalcActive;
    }
    if (includeDeleted && this.cachedCalcAll && this.cachedCalcAllVersion === this.version) {
      return this.cachedCalcAll;
    }

    const calculated = this.computeCalculatedVisits(this.kunjunganList, includeDeleted);

    if (includeDeleted) {
      this.cachedCalcAll = calculated;
      this.cachedCalcAllVersion = this.version;
    } else {
      this.cachedCalcActive = calculated;
      this.cachedCalcActiveVersion = this.version;
    }

    return calculated;
  }

  private computeCalculatedVisits(rawVisits: KunjunganItem[], includeDeleted = false): CalculatedKunjungan[] {
    const list = this.getWbpList();
    const wbpMap = new Map<string, WbpItem>();
    const wbpNikMap = new Map<string, WbpItem>();
    const wbpNameMap = new Map<string, WbpItem>();
    for (const w of list) {
      wbpMap.set(w.id, w);
      if (w.nik && w.nik.trim()) {
        wbpNikMap.set(w.nik.trim().toLowerCase(), w);
      }
      if (w.nama && w.nama.trim()) {
        wbpNameMap.set(w.nama.trim().toLowerCase(), w);
      }
    }

    // Group active visits once by wbp_id, nik, and lowercased name for O(1) per-patient lookups
    type VisitMeta = { id: string; tanggal: string; timeMs: number | null };
    const activeByWbpId = new Map<string, VisitMeta[]>();
    const activeByNik = new Map<string, VisitMeta[]>();
    const activeByName = new Map<string, VisitMeta[]>();

    for (let i = 0; i < rawVisits.length; i++) {
      const item = rawVisits[i];
      if (item.dihapus) continue;
      const meta: VisitMeta = {
        id: item.id,
        tanggal: item.tanggal,
        timeMs: parseDateMs(item.tanggal),
      };
      if (item.wbp_id) {
        let arr = activeByWbpId.get(item.wbp_id);
        if (!arr) {
          arr = [];
          activeByWbpId.set(item.wbp_id, arr);
        }
        arr.push(meta);
      }
      if (item.nik && item.nik.trim()) {
        const cleanNik = item.nik.trim().toLowerCase();
        let arr = activeByNik.get(cleanNik);
        if (!arr) {
          arr = [];
          activeByNik.set(cleanNik, arr);
        }
        arr.push(meta);
      }
      if (item.nama) {
        const cleanName = item.nama.trim().toLowerCase();
        if (cleanName) {
          let arr = activeByName.get(cleanName);
          if (!arr) {
            arr = [];
            activeByName.set(cleanName, arr);
          }
          arr.push(meta);
        }
      }
    }

    const limitDays = this.pengaturan.periode_sering_hari || 7;
    const limitCount = this.pengaturan.batas_sering_berobat_kali || 7;
    const windowMs = limitDays * 24 * 60 * 60 * 1000;

    const filtered = includeDeleted ? rawVisits : rawVisits.filter((k) => !k.dihapus);

    return filtered.map((k) => {
      const cleanName = k.nama ? k.nama.trim().toLowerCase() : '';
      const cleanNik = k.nik ? k.nik.trim().toLowerCase() : '';
      let wbp = k.wbp_id ? wbpMap.get(k.wbp_id) : undefined;
      if (!wbp && cleanNik) {
        wbp = wbpNikMap.get(cleanNik);
      }
      if (!wbp && cleanName) {
        wbp = wbpNameMap.get(cleanName);
      }

      const ref1 = this.resolveComplaint(k.keluhan1);
      const ref2 = this.resolveComplaint(k.keluhan2);
      const ref3 = this.resolveComplaint(k.keluhan3);

      const resolvedWbpId = wbp?.id || k.wbp_id;
      const idMatches = resolvedWbpId ? activeByWbpId.get(resolvedWbpId) : undefined;
      const nikMatches = cleanNik ? activeByNik.get(cleanNik) : undefined;
      const nameMatches = cleanName ? activeByName.get(cleanName) : undefined;

      const kTime = parseDateMs(k.tanggal);
      const timeWindowStart = kTime !== null ? kTime - windowMs : 0;

      let is_duplicate = false;
      let frequent_count = 0;

      const groupCount = (idMatches ? 1 : 0) + (nikMatches ? 1 : 0) + (nameMatches ? 1 : 0);
      const seenIds = groupCount > 1 ? new Set<string>() : null;

      const checkGroup = (group: VisitMeta[] | undefined) => {
        if (!group) return;
        for (let i = 0; i < group.length; i++) {
          const other = group[i];
          if (seenIds) {
            if (seenIds.has(other.id)) continue;
            seenIds.add(other.id);
          }
          if (!is_duplicate && other.id !== k.id && other.tanggal === k.tanggal) {
            is_duplicate = true;
          }
          if (kTime !== null && other.timeMs !== null && other.timeMs >= timeWindowStart && other.timeMs <= kTime) {
            frequent_count += 1;
          }
        }
      };

      checkGroup(idMatches);
      checkGroup(nikMatches);
      checkGroup(nameMatches);

      const is_frequent = kTime !== null && frequent_count >= limitCount;
      const status_wbp: 'Aktif' | 'TIDAK DITEMUKAN' = wbp ? 'Aktif' : 'TIDAK DITEMUKAN';
      const batch_bpjs = wbp?.batch_bpjs || 'Belum masuk batch';

      return {
        ...k,
        penyakit1: ref1.penyakit,
        penyakit2: ref2.penyakit,
        penyakit3: ref3.penyakit,
        jenis1: ref1.jenis,
        jenis2: ref2.jenis,
        jenis3: ref3.jenis,
        icd10_1: ref1.icd10,
        icd10_2: ref2.icd10,
        icd10_3: ref3.icd10,
        nama_icd10_1: ref1.nama_icd10,
        nama_icd10_2: ref2.nama_icd10,
        nama_icd10_3: ref3.nama_icd10,
        status_wbp,
        batch_bpjs,
        is_duplicate,
        is_frequent,
        frequent_count,
        frequent_days: limitDays,
        wbp,
      };
    });
  }

  private extractYearFromTanggal(tanggal?: string): number | null {
    if (!tanggal) return null;
    const d = parseDate(tanggal);
    if (d && !Number.isNaN(d.getTime())) {
      return d.getFullYear();
    }
    const trimmed = tanggal.trim();
    const parts = trimmed.split(/[/-]/);
    if (parts.length === 3) {
      const candidate = parts[0].length === 4 ? parseInt(parts[0], 10) : parseInt(parts[2], 10);
      if (candidate >= 2000 && candidate <= 2100) return candidate;
    }
    return null;
  }

  public getArchiveYearSummaries(): ArchiveYearSummary[] {
    const map = new Map<number, ArchiveYearSummary>();
    const serverYears = new Set<number>();

    for (const row of this.archiveYears) {
      serverYears.add(row.year);
      map.set(row.year, {
        year: row.year,
        activeCount: row.activeCount || 0,
        archivedCount: row.archivedCount || 0,
        deletedCount: row.deletedCount || 0,
        mutasiActiveCount: row.mutasiActiveCount || 0,
        mutasiArchivedCount: row.mutasiArchivedCount || 0,
      });
    }

    for (const k of this.kunjunganList) {
      const year = (k.arsip ? k.arsip_tahun : null) ?? this.extractYearFromTanggal(k.tanggal);
      if (!year) continue;
      if (serverYears.has(year)) continue;
      let entry = map.get(year);
      if (!entry) {
        entry = {
          year,
          activeCount: 0,
          archivedCount: 0,
          deletedCount: 0,
          mutasiActiveCount: 0,
          mutasiArchivedCount: 0,
        };
        map.set(year, entry);
      }
      if (k.arsip) {
        entry.archivedCount += 1;
      } else if (k.dihapus) {
        entry.deletedCount += 1;
      } else {
        entry.activeCount += 1;
      }
    }

    for (const m of this.stokMutasiList) {
      const year = (m.arsip ? m.arsip_tahun : null) ?? this.extractYearFromTanggal(m.tanggal);
      if (!year) continue;
      if (serverYears.has(year)) continue;
      let entry = map.get(year);
      if (!entry) {
        entry = {
          year,
          activeCount: 0,
          archivedCount: 0,
          deletedCount: 0,
          mutasiActiveCount: 0,
          mutasiArchivedCount: 0,
        };
        map.set(year, entry);
      }
      if (m.arsip) {
        entry.mutasiArchivedCount = (entry.mutasiArchivedCount || 0) + 1;
      } else {
        entry.mutasiActiveCount = (entry.mutasiActiveCount || 0) + 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.year - a.year);
  }

  public hasArchivedDataForYear(year: number): boolean {
    return this.archiveYears.some(
      (y) => y.year === year && (y.archivedCount > 0 || (y.mutasiArchivedCount ?? 0) > 0)
    );
  }

  public isArchiveYearLoaded(year: number): boolean {
    return this.archivedYearCache.has(year);
  }

  public async fetchArchiveYears(): Promise<ArchiveYearSummary[]> {
    if (typeof window !== 'undefined' && getAuthToken()) {
      try {
        const res = await this.apiFetch('/api/archive/years');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.years)) {
            this.archiveYears = data.years;
            this.notifyListeners();
          }
        }
      } catch {
        // ignore offline errors
      }
    }
    return this.getArchiveYearSummaries();
  }

  public async fetchArchiveYearPackage(year: number): Promise<{
    year: number;
    exported_at: string;
    kunjungan: KunjunganItem[];
    resep_obat: ResepObatItem[];
    stok_obat_mutasi: StokMutasiItem[];
    master_obat: MasterObatItem[];
  }> {
    if (typeof window !== 'undefined' && getAuthToken()) {
      const res = await this.apiFetchChecked(`/api/archive/year/${year}?package=1`);
      const data = await res.json();
      return {
        year: Number(data?.year || year),
        exported_at: String(data?.exported_at || new Date().toISOString()),
        kunjungan: Array.isArray(data?.kunjungan) ? data.kunjungan : [],
        resep_obat: Array.isArray(data?.resep_obat) ? data.resep_obat : [],
        stok_obat_mutasi: Array.isArray(data?.stok_obat_mutasi) ? data.stok_obat_mutasi : [],
        master_obat: Array.isArray(data?.master_obat) ? data.master_obat : this.masterObatList,
      };
    }
    const kunjunganInYear = this.kunjunganList.filter(
      (k) => !k.dihapus && ((k.arsip ? k.arsip_tahun : null) ?? this.extractYearFromTanggal(k.tanggal)) === year
    );
    const idSet = new Set(kunjunganInYear.map((k) => k.id));
    const resepInYear = this.resepObatList.filter((r) => idSet.has(r.kunjungan_id));
    const mutasiInYear = this.stokMutasiList.filter(
      (m) => ((m.arsip ? m.arsip_tahun : null) ?? this.extractYearFromTanggal(m.tanggal)) === year
    );
    return {
      year,
      exported_at: new Date().toISOString(),
      kunjungan: kunjunganInYear,
      resep_obat: resepInYear,
      stok_obat_mutasi: mutasiInYear,
      master_obat: this.masterObatList,
    };
  }

  public hydrateArchiveYearCache(
    year: number,
    rawKunjungan: KunjunganItem[],
    resepObat: ResepObatItem[],
    rawMutasi: StokMutasiItem[] = []
  ): void {
    const kunjungan: KunjunganItem[] = rawKunjungan.map((k) => ({
      ...k,
      tanggal: normalizeDateIndo(k.tanggal),
      jam_kunjungan: normalizeJamKunjungan(k.jam_kunjungan) || undefined,
    }));
    const stok_obat_mutasi: StokMutasiItem[] = rawMutasi.map((m) => ({
      ...m,
      tanggal: normalizeDateIndo(m.tanggal),
    }));
    this.archivedYearCache.set(year, { kunjungan, resep_obat: resepObat, stok_obat_mutasi });
    for (const r of resepObat) {
      this.archivedResepById.set(r.id, r);
    }
    this.notifyListeners();
  }

  public async ensureArchiveYearLoaded(year: number): Promise<boolean> {
    if (!this.hasArchivedDataForYear(year)) return true;
    if (this.archivedYearCache.has(year)) return true;
    const inflight = this.archivedYearPromises.get(year);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        if (typeof window === 'undefined' || !getAuthToken()) return false;
        const res = await this.apiFetch(`/api/archive/year/${year}`);
        if (!res.ok) return false;
        const data = await res.json();
        const rawKunjungan: KunjunganItem[] = Array.isArray(data?.kunjungan) ? data.kunjungan : [];
        const resep_obat: ResepObatItem[] = Array.isArray(data?.resep_obat) ? data.resep_obat : [];
        const stok_obat_mutasi: StokMutasiItem[] = Array.isArray(data?.stok_obat_mutasi)
          ? data.stok_obat_mutasi
          : [];

        this.hydrateArchiveYearCache(year, rawKunjungan, resep_obat, stok_obat_mutasi);
        return true;
      } catch {
        return false;
      } finally {
        this.archivedYearPromises.delete(year);
      }
    })();

    this.archivedYearPromises.set(year, promise);
    return promise;
  }

  public async archiveYear(
    year: number,
    scope: 'all' | 'kunjungan' | 'mutasi' = 'all'
  ): Promise<{ success: boolean; archivedCount: number; archivedMutasiCount: number; message?: string }> {
    return this.enqueueBatchWrite(async () => {
      try {
        const res = await this.apiFetchChecked(`/api/archive/year/${year}`, {
          method: 'POST',
          body: JSON.stringify({ scope }),
        });
        const data = await res.json();
        const archivedCount = Number(data?.archivedCount || 0);
        const archivedMutasiCount = Number(data?.archivedMutasiCount || 0);
        if (Array.isArray(data?.years)) {
          this.archiveYears = data.years;
        }
        if (scope === 'all' || scope === 'kunjungan') {
          const removedIds = new Set<string>();
          this.kunjunganList = this.kunjunganList.filter((k) => {
            const kYear = this.extractYearFromTanggal(k.tanggal);
            if (kYear === year) {
              removedIds.add(k.id);
              return false;
            }
            return true;
          });
          if (removedIds.size > 0) {
            this.resepObatList = this.resepObatList.filter((r) => !removedIds.has(r.kunjungan_id));
          }
        }
        if (scope === 'all' || scope === 'mutasi') {
          this.stokMutasiList = this.stokMutasiList.filter((m) => {
            const mYear = this.extractYearFromTanggal(m.tanggal);
            return mYear !== year;
          });
        }
        this.archivedYearCache.delete(year);
        this.archivedYearPromises.delete(year);
        this.saveToLocalStorage();
        this.notifyListeners();
        this.logAudit(
          'Arsipkan Data Tahun',
          `Mengarsipkan ${archivedCount} kunjungan & ${archivedMutasiCount} mutasi stok tahun ${year}`
        );
        return { success: true, archivedCount, archivedMutasiCount };
      } catch (err: any) {
        return {
          success: false,
          archivedCount: 0,
          archivedMutasiCount: 0,
          message: err?.message || `Gagal mengarsipkan data tahun ${year}.`,
        };
      }
    });
  }

  public async restoreArchiveYear(
    year: number,
    scope: 'all' | 'kunjungan' | 'mutasi' = 'all'
  ): Promise<{ success: boolean; restoredCount: number; restoredMutasiCount: number; message?: string }> {
    return this.enqueueBatchWrite(async () => {
      try {
        const res = await this.apiFetchChecked(`/api/archive/year/${year}/restore`, {
          method: 'POST',
          body: JSON.stringify({ scope }),
        });
        const data = await res.json();
        const restoredCount = Number(data?.restoredCount || 0);
        const restoredMutasiCount = Number(data?.restoredMutasiCount || 0);
        if (Array.isArray(data?.years)) {
          this.archiveYears = data.years;
        }
        this.archivedYearCache.delete(year);
        this.archivedYearPromises.delete(year);
        this.logAudit(
          'Pulihkan Arsip Tahun',
          `Memulihkan ${restoredCount} kunjungan & ${restoredMutasiCount} mutasi stok arsip tahun ${year} ke data aktif`
        );
        return { success: true, restoredCount, restoredMutasiCount };
      } catch (err: any) {
        return {
          success: false,
          restoredCount: 0,
          restoredMutasiCount: 0,
          message: err?.message || `Gagal memulihkan arsip tahun ${year}.`,
        };
      }
    }).then(async (result) => {
      if (result.success) {
        await this.syncFromDatabase();
      }
      return result;
    });
  }

  public getCalculatedKunjunganForYears(years: number[], includeDeleted = false): CalculatedKunjungan[] {
    const extraRaw: KunjunganItem[] = [];
    const seenIds = new Set(this.kunjunganList.map((k) => k.id));
    for (const year of years) {
      const cached = this.archivedYearCache.get(year);
      if (!cached) continue;
      for (const k of cached.kunjungan) {
        if (!seenIds.has(k.id)) {
          seenIds.add(k.id);
          extraRaw.push(k);
        }
      }
    }
    if (extraRaw.length === 0) {
      return this.getCalculatedKunjungan(includeDeleted);
    }
    return this.computeCalculatedVisits([...this.kunjunganList, ...extraRaw], includeDeleted);
  }

  public getResepObatListForYears(years: number[]): ResepObatItem[] {
    const base = this.getResepObatList();
    const extraRaw: ResepObatItem[] = [];
    const seenIds = new Set(base.map((r) => r.id));
    for (const year of years) {
      const cached = this.archivedYearCache.get(year);
      if (!cached) continue;
      for (const r of cached.resep_obat) {
        if (!seenIds.has(r.id)) {
          seenIds.add(r.id);
          extraRaw.push(r);
        }
      }
    }
    if (extraRaw.length === 0) return base;
    return [...base, ...this.enrichResepItems(extraRaw)];
  }

  public async fetchPatientArchivedRecords(patient: {
    id?: string;
    nik?: string;
    nama?: string;
  }): Promise<{ kunjungan: CalculatedKunjungan[]; resep_obat: ResepObatItem[] }> {
    if (typeof window === 'undefined' || !getAuthToken()) {
      return { kunjungan: [], resep_obat: [] };
    }
    try {
      const params = new URLSearchParams();
      if (patient.id) params.set('wbpId', patient.id);
      if (patient.nik) params.set('nik', patient.nik);
      if (patient.nama) params.set('nama', patient.nama);
      const res = await this.apiFetch(`/api/archive/patient?${params.toString()}`);
      if (!res.ok) return { kunjungan: [], resep_obat: [] };
      const data = await res.json();
      const rawKunjungan: KunjunganItem[] = Array.isArray(data?.kunjungan)
        ? data.kunjungan.map((k: KunjunganItem) => ({
            ...k,
            tanggal: normalizeDateIndo(k.tanggal),
            jam_kunjungan: normalizeJamKunjungan(k.jam_kunjungan) || undefined,
          }))
        : [];
      const rawResep: ResepObatItem[] = Array.isArray(data?.resep_obat) ? data.resep_obat : [];

      for (const r of rawResep) {
        this.archivedResepById.set(r.id, r);
      }

      const activeIds = new Set(this.kunjunganList.map((k) => k.id));
      const archivedOnly = rawKunjungan.filter((k) => !activeIds.has(k.id));
      if (archivedOnly.length === 0) {
        return { kunjungan: [], resep_obat: this.enrichResepItems(rawResep) };
      }

      const calculatedAll = this.computeCalculatedVisits([...this.kunjunganList, ...archivedOnly], false);
      const archivedIdSet = new Set(archivedOnly.map((k) => k.id));
      return {
        kunjungan: calculatedAll.filter((k) => archivedIdSet.has(k.id)),
        resep_obat: this.enrichResepItems(rawResep),
      };
    } catch {
      return { kunjungan: [], resep_obat: [] };
    }
  }

  private getRefLookupMap() {
    if (this.refLookupMap && this.refLookupVersion === this.version) {
      return this.refLookupMap;
    }
    const penyakitByName = new Map<string, PenyakitItem>();
    for (let i = 0; i < this.penyakitList.length; i++) {
      const p = this.penyakitList[i];
      penyakitByName.set(p.penyakit.trim().toLowerCase(), p);
    }
    const map = new Map<
      string,
      { penyakit: string; icd10?: string; nama_icd10?: string; jenis?: JenisPenyakit }
    >();
    for (let i = 0; i < this.referensiList.length; i++) {
      const r = this.referensiList[i];
      const key = r.keluhan.trim().toLowerCase();
      if (map.has(key)) continue;
      let currentJenis = r.jenis;
      if (r.masuk_penyakit) {
        const pen = penyakitByName.get(r.masuk_penyakit.trim().toLowerCase());
        if (pen) currentJenis = pen.jenis;
      }
      map.set(key, {
        penyakit: r.masuk_penyakit || '',
        icd10: r.kode_icd10 || '',
        nama_icd10: r.nama_icd10 || '',
        jenis: currentJenis,
      });
    }
    this.refLookupMap = map;
    this.refLookupVersion = this.version;
    return map;
  }

  public resolveComplaint(keluhan?: string): {
    penyakit: string;
    icd10?: string;
    nama_icd10?: string;
    jenis?: JenisPenyakit;
  } {
    if (!keluhan || !keluhan.trim()) {
      return { penyakit: '' };
    }
    const clean = keluhan.trim().toLowerCase();
    const found = this.getRefLookupMap().get(clean);
    if (found) {
      return found;
    }

    return {
      penyakit: 'CEK REFERENSI',
      icd10: 'CEK REFERENSI',
      nama_icd10: 'Keluhan belum terdaftar di referensi ICD-10',
    };
  }

  private resolveMatchingWbp(wbpId?: string, nik?: string, nama?: string): WbpItem | undefined {
    if (wbpId) {
      const byId = this.wbpList.find((w) => w.id === wbpId);
      if (byId) return byId;
    }
    const cleanNik = (nik || '').trim().toLowerCase();
    if (cleanNik) {
      const byNik = this.wbpList.find((w) => (w.nik || '').trim().toLowerCase() === cleanNik);
      if (byNik) return byNik;
    }
    const cleanName = (nama || '').trim().toLowerCase();
    if (cleanName) {
      return this.wbpList.find((w) => w.nama.trim().toLowerCase() === cleanName);
    }
    return undefined;
  }

  public addKunjungan(k: Omit<KunjunganItem, 'id' | 'dibuat_pada' | 'dihapus'>): KunjunganItem {
    const newId = 'k-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
    const matchedWbp = this.resolveMatchingWbp(k.wbp_id, k.nik, k.nama);
    const now = new Date();
    const autoJam = normalizeJamKunjungan(k.jam_kunjungan) || getWitaTimeHHmm(now);
    const item: KunjunganItem = {
      ...k,
      jam_kunjungan: autoJam,
      wbp_id: matchedWbp ? matchedWbp.id : k.wbp_id || '',
      nik: (k.nik || matchedWbp?.nik || '').trim(),
      id: newId,
      dihapus: false,
      dibuat_pada: now.toISOString(),
    };
    this.kunjunganList.unshift(item);

    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('addKunjungan', () =>
        this.apiFetch('/api/kunjungan', {
          method: 'POST',
          body: JSON.stringify(item),
        })
      );
    }

    this.logAudit(
      'Tambah Kunjungan',
      `Kunjungan pasien: ${k.nama} pada tanggal ${k.tanggal} (${autoJam} WITA)`
    );
    return item;
  }

  public updateKunjungan(id: string, updates: Partial<KunjunganItem>): KunjunganItem | null {
    const idx = this.kunjunganList.findIndex((k) => k.id === id);
    if (idx === -1) return null;
    const existing = this.kunjunganList[idx];
    const preservedJam =
      updates.jam_kunjungan !== undefined
        ? normalizeJamKunjungan(updates.jam_kunjungan) || undefined
        : normalizeJamKunjungan(existing.jam_kunjungan) || undefined;
    const merged = {
      ...existing,
      ...updates,
      jam_kunjungan: preservedJam,
    };
    const isClearedWbp = updates.wbp_id === '';
    const isNameChangedWithoutNik =
      updates.nama !== undefined &&
      updates.nama.trim().toLowerCase() !== (existing.nama || '').trim().toLowerCase() &&
      updates.nik === undefined;
    const candidateNik =
      updates.nik !== undefined
        ? updates.nik
        : isClearedWbp || isNameChangedWithoutNik
          ? ''
          : existing.nik || '';
    const matchedWbp = isClearedWbp
      ? undefined
      : this.resolveMatchingWbp(merged.wbp_id, candidateNik, merged.nama);
    const nextNik = (matchedWbp ? updates.nik ?? matchedWbp.nik ?? '' : candidateNik).trim();
    this.kunjunganList[idx] = {
      ...merged,
      wbp_id: matchedWbp ? matchedWbp.id : isClearedWbp ? '' : merged.wbp_id || '',
      nik: nextNik,
      diubah_pada: new Date().toISOString(),
    };
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      const itemSnapshot = { ...this.kunjunganList[idx] };
      void this.enqueueServerWrite('updateKunjungan', () =>
        this.apiFetch(`/api/kunjungan/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(itemSnapshot),
        })
      );
    }

    this.logAudit('Ubah Kunjungan', `Memperbarui kunjungan ID ${id} (${this.kunjunganList[idx].nama})`);
    return this.kunjunganList[idx];
  }

  public softDeleteKunjungan(id: string): boolean {
    const idx = this.kunjunganList.findIndex((k) => k.id === id);
    if (idx === -1) return false;
    const nowIso = new Date().toISOString();
    const wasDeleted = Boolean(this.kunjunganList[idx].dihapus);
    this.kunjunganList[idx].dihapus = true;
    this.kunjunganList[idx].diubah_pada = nowIso;

    if (!wasDeleted) {
      const visitResep = this.resepObatList.filter((r) => r.kunjungan_id === id);
      for (const r of visitResep) {
        if (r.potong_stok === false) continue;
        const obat = this.masterObatList.find((o) => o.id === r.obat_id);
        if (obat) {
          const baseQty = convertResepQtyToBaseStock({
            jumlahDiberikan: r.jumlah_diberikan || 0,
            satuanPemberian: r.satuan_pemberian,
            potongStok: r.potong_stok,
            isiPerVialMl: obat.isi_per_vial_ml,
            satuanTerkecil: obat.satuan_terkecil,
          });
          obat.stok_saat_ini = roundQty((obat.stok_saat_ini ?? 0) + baseQty, 6);
        }
      }
    }

    const linkedObs = this.observasiList.filter((o) => o.kunjungan_id === id && !o.dihapus);
    if (linkedObs.length > 0) {
      const linkedObsIds = new Set(linkedObs.map((o) => o.id));
      for (const obs of linkedObs) {
        obs.dihapus = true;
        obs.diubah_pada = nowIso;
      }
      const linkedLogs = this.observasiLogsList.filter((l) => linkedObsIds.has(l.observasi_id));
      for (const log of linkedLogs) {
        this.adjustStockForObservasiLog(log, 1);
      }
    }

    this.saveToLocalStorage([
      STORAGE_KEYS.KUNJUNGAN,
      STORAGE_KEYS.OBSERVASI,
      STORAGE_KEYS.MASTER_OBAT,
    ]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('softDeleteKunjungan', () =>
        this.apiFetch(`/api/kunjungan/${encodeURIComponent(id)}`, { method: 'DELETE' })
      );
    }

    this.logAudit(
      'Hapus Kunjungan',
      `Menghapus (soft delete) kunjungan pasien ${this.kunjunganList[idx].nama}`
    );
    return true;
  }

  public restoreKunjungan(id: string): boolean {
    const idx = this.kunjunganList.findIndex((k) => k.id === id);
    if (idx === -1) return false;
    const nowIso = new Date().toISOString();
    const wasDeleted = Boolean(this.kunjunganList[idx].dihapus);
    this.kunjunganList[idx].dihapus = false;
    this.kunjunganList[idx].diubah_pada = nowIso;

    if (wasDeleted) {
      const visitResep = this.resepObatList.filter((r) => r.kunjungan_id === id);
      for (const r of visitResep) {
        if (r.potong_stok === false) continue;
        const obat = this.masterObatList.find((o) => o.id === r.obat_id);
        if (obat) {
          const baseQty = convertResepQtyToBaseStock({
            jumlahDiberikan: r.jumlah_diberikan || 0,
            satuanPemberian: r.satuan_pemberian,
            potongStok: r.potong_stok,
            isiPerVialMl: obat.isi_per_vial_ml,
            satuanTerkecil: obat.satuan_terkecil,
          });
          obat.stok_saat_ini = roundQty((obat.stok_saat_ini ?? 0) - baseQty, 6);
        }
      }

      const linkedObs = this.observasiList.filter((o) => o.kunjungan_id === id && Boolean(o.dihapus));
      if (linkedObs.length > 0) {
        const linkedObsIds = new Set(linkedObs.map((o) => o.id));
        for (const obs of linkedObs) {
          obs.dihapus = false;
          obs.diubah_pada = nowIso;
        }
        const linkedLogs = this.observasiLogsList.filter((l) => linkedObsIds.has(l.observasi_id));
        for (const log of linkedLogs) {
          this.adjustStockForObservasiLog(log, -1);
        }
      }
    }

    this.saveToLocalStorage([
      STORAGE_KEYS.KUNJUNGAN,
      STORAGE_KEYS.OBSERVASI,
      STORAGE_KEYS.MASTER_OBAT,
    ]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('restoreKunjungan', () =>
        this.apiFetch(`/api/kunjungan/${encodeURIComponent(id)}/restore`, {
          method: 'PATCH',
        })
      );
    }

    this.logAudit('Pulihkan Kunjungan', `Memulihkan kunjungan pasien ${this.kunjunganList[idx].nama}`);
    return true;
  }

  public permanentDeleteKunjungan(id: string): boolean {
    const idx = this.kunjunganList.findIndex((k) => k.id === id);
    if (idx === -1) return false;
    const wasDeleted = Boolean(this.kunjunganList[idx].dihapus);
    const visitResep = this.resepObatList.filter((r) => r.kunjungan_id === id);
    if (!wasDeleted) {
      for (const r of visitResep) {
        if (r.potong_stok === false) continue;
        const obat = this.masterObatList.find((o) => o.id === r.obat_id);
        if (obat) {
          const baseQty = convertResepQtyToBaseStock({
            jumlahDiberikan: r.jumlah_diberikan || 0,
            satuanPemberian: r.satuan_pemberian,
            potongStok: r.potong_stok,
            isiPerVialMl: obat.isi_per_vial_ml,
            satuanTerkecil: obat.satuan_terkecil,
          });
          obat.stok_saat_ini = roundQty((obat.stok_saat_ini ?? 0) + baseQty, 6);
        }
      }
    }

    const linkedObs = this.observasiList.filter((o) => o.kunjungan_id === id);
    if (linkedObs.length > 0) {
      const activeLinkedObsIds = new Set(linkedObs.filter((o) => !o.dihapus).map((o) => o.id));
      for (const log of this.observasiLogsList) {
        if (activeLinkedObsIds.has(log.observasi_id)) {
          this.adjustStockForObservasiLog(log, 1);
        }
      }
      const allLinkedIds = new Set(linkedObs.map((o) => o.id));
      this.observasiLogsList = this.observasiLogsList.filter(
        (l) => !allLinkedIds.has(l.observasi_id)
      );
      this.observasiList = this.observasiList.filter((o) => !allLinkedIds.has(o.id));
    }

    const item = this.kunjunganList.splice(idx, 1)[0];
    this.resepObatList = this.resepObatList.filter((r) => r.kunjungan_id !== id);
    this.saveToLocalStorage([
      STORAGE_KEYS.KUNJUNGAN,
      STORAGE_KEYS.RESEP_OBAT,
      STORAGE_KEYS.OBSERVASI,
      STORAGE_KEYS.OBSERVASI_LOGS,
      STORAGE_KEYS.MASTER_OBAT,
    ]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('permanentDeleteKunjungan', () =>
        this.apiFetch(`/api/kunjungan/${encodeURIComponent(id)}/permanent`, {
          method: 'DELETE',
        })
      );
    }

    this.logAudit('Hapus Permanen Kunjungan', `Menghapus permanen kunjungan pasien ${item.nama}`);
    return true;
  }

  public async bulkImportKunjungan(items: KunjunganItem[], replaceAll = false) {
    const normalized = items.map((item) => ({
      ...item,
      tanggal: normalizeDateIndo(item.tanggal),
      jam_kunjungan: normalizeJamKunjungan(item.jam_kunjungan) || undefined,
      dihapus: false,
      dibuat_pada: item.dibuat_pada || new Date().toISOString(),
    }));

    if (replaceAll) {
      this.kunjunganList = normalized;
    } else {
      for (const item of normalized) {
        this.kunjunganList.push(item);
      }
    }

    const updatedWbpMap = new Map<string, WbpItem>();
    normalized.forEach((k) => {
      const cleanRoom = normalizeRoomText(k.kamar || '');
      if (cleanRoom) {
        const autoBlok = determineBlokByKamar(cleanRoom);
        let wbpIdx = -1;
        if (k.wbp_id) {
          wbpIdx = this.wbpList.findIndex((w) => w.id === k.wbp_id);
        } else if (k.nama) {
          wbpIdx = this.wbpList.findIndex(
            (w) => w.nama.trim().toLowerCase() === k.nama.trim().toLowerCase()
          );
        }
        if (wbpIdx !== -1) {
          this.wbpList[wbpIdx].kamar = cleanRoom;
          this.wbpList[wbpIdx].blok = autoBlok;
          updatedWbpMap.set(this.wbpList[wbpIdx].id, this.wbpList[wbpIdx]);
        }
      }
    });
    const updatedWbps = Array.from(updatedWbpMap.values());

    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      await this.enqueueBatchWrite(async () => {
        if (replaceAll) {
          await this.apiFetchChecked('/api/kunjungan/all', { method: 'DELETE' });
        }
        await this.apiFetchChecked('/api/kunjungan/batch', {
          method: 'POST',
          body: JSON.stringify(normalized),
        });
        if (updatedWbps.length > 0) {
          await this.apiFetchChecked('/api/wbp/batch', {
            method: 'POST',
            body: JSON.stringify(updatedWbps),
          });
        }
      });
    }

    this.logAudit(
      'Impor Kunjungan',
      `Mengimpor ${items.length} kunjungan (${replaceAll ? 'Timpa Semua' : 'Tambah/Perbarui'})`
    );
  }

  public async clearAllKunjungan(): Promise<void> {
    const activeVisitIds = new Set(
      this.kunjunganList.filter((k) => !k.dihapus).map((k) => k.id)
    );
    for (const r of this.resepObatList) {
      if (!activeVisitIds.has(r.kunjungan_id) || r.potong_stok === false) continue;
      const obat = this.masterObatList.find((o) => o.id === r.obat_id);
      if (obat) {
        const baseQty = convertResepQtyToBaseStock({
          jumlahDiberikan: r.jumlah_diberikan || 0,
          satuanPemberian: r.satuan_pemberian,
          potongStok: r.potong_stok,
          isiPerVialMl: obat.isi_per_vial_ml,
          satuanTerkecil: obat.satuan_terkecil,
        });
        obat.stok_saat_ini = roundQty((obat.stok_saat_ini ?? 0) + baseQty, 6);
      }
    }

    const linkedObs = this.observasiList.filter((o) => Boolean(o.kunjungan_id && o.kunjungan_id.trim()));
    if (linkedObs.length > 0) {
      const activeLinkedObsIds = new Set(linkedObs.filter((o) => !o.dihapus).map((o) => o.id));
      for (const log of this.observasiLogsList) {
        if (activeLinkedObsIds.has(log.observasi_id)) {
          this.adjustStockForObservasiLog(log, 1);
        }
      }
      const linkedObsIds = new Set(linkedObs.map((o) => o.id));
      this.observasiLogsList = this.observasiLogsList.filter(
        (l) => !linkedObsIds.has(l.observasi_id)
      );
      this.observasiList = this.observasiList.filter((o) => !linkedObsIds.has(o.id));
    }
    this.kunjunganList = [];
    this.resepObatList = [];
    this.archivedYearCache.clear();
    this.saveToLocalStorage();
    this.notifyListeners();
    if (typeof window !== 'undefined') {
      await this.enqueueBatchWrite(async () => {
        await this.apiFetchChecked('/api/kunjungan/all', { method: 'DELETE' });
      });
      void this.fetchArchiveYears();
    }
    this.logAudit('Hapus Semua Kunjungan', 'Mengosongkan seluruh data kunjungan berobat');
  }

  public async clearAllWbp(): Promise<void> {
    this.wbpList = [];
    this.kunjunganList = [];
    this.resepObatList = [];
    this.observasiList = [];
    this.observasiLogsList = [];
    this.archivedYearCache.clear();
    this.saveToLocalStorage();
    this.notifyListeners();
    if (typeof window !== 'undefined') {
      await this.enqueueBatchWrite(async () => {
        await this.apiFetchChecked('/api/wbp/all', { method: 'DELETE' });
      });
      void this.fetchArchiveYears();
    }
    this.logAudit('Hapus Semua WBP', 'Mengosongkan seluruh direktori WBP dan data kunjungan terkait');
  }

  public async clearStokMutasi(resetStockToZero = false): Promise<void> {
    this.stokMutasiList = [];
    if (resetStockToZero) {
      this.masterObatList = this.masterObatList.map((o) => ({ ...o, stok_saat_ini: 0 }));
    }
    this.saveToLocalStorage();
    this.notifyListeners();
    if (typeof window !== 'undefined') {
      await this.enqueueBatchWrite(async () => {
        await this.apiFetchChecked(
          `/api/farmasi/mutasi?resetStock=${resetStockToZero ? 'true' : 'false'}`,
          { method: 'DELETE' }
        );
      });
      void this.fetchArchiveYears();
    }
    this.logAudit(
      'Hapus Mutasi Stok',
      resetStockToZero
        ? 'Mengosongkan riwayat mutasi stok & opname serta menyetel ulang saldo obat ke 0'
        : 'Mengosongkan riwayat mutasi stok & opname (saldo master obat tetap)'
    );
  }

  public async clearAllFarmasi(): Promise<void> {
    this.masterObatList = [];
    this.resepObatList = [];
    this.stokMutasiList = [];
    this.archivedResepById.clear();
    this.archivedYearCache.clear();
    this.saveToLocalStorage();
    this.notifyListeners();
    if (typeof window !== 'undefined') {
      await this.enqueueBatchWrite(async () => {
        await this.apiFetchChecked('/api/farmasi/all', { method: 'DELETE' });
      });
      void this.fetchArchiveYears();
    }
    this.logAudit(
      'Hapus Semua Data Farmasi',
      'Mengosongkan seluruh Master Obat, Resep Obat, dan Riwayat Mutasi Stok'
    );
  }

  public async resetAllData(): Promise<void> {
    this.wbpList = INITIAL_WBP;
    this.kunjunganList = INITIAL_KUNJUNGAN.map((k) => ({
      ...k,
      tanggal: normalizeDateIndo(k.tanggal),
    }));
    this.referensiList = INITIAL_REFERENSI;
    this.penyakitList = INITIAL_PENYAKIT;
    this.pengaturan = INITIAL_PENGATURAN;
    this.sidbHistory = [];
    this.auditLogs = [];
    this.masterObatList = INITIAL_MASTER_OBAT;
    this.resepObatList = [];
    this.stokMutasiList = [];
    this.observasiList = [];
    this.observasiLogsList = [];
    this.archiveYears = [];
    this.archivedYearCache.clear();
    this.archivedResepById.clear();
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('klinik_dompu_laporan_fields_v1');
        localStorage.removeItem('klinik_dompu_signature_defaults_v1');
        window.dispatchEvent(new CustomEvent('klinik:laporan-fields-updated'));
        window.dispatchEvent(new CustomEvent('klinik:signature-defaults-updated'));
      } catch {
        // ignore storage errors
      }
    }
    this.saveToLocalStorage();
    this.notifyListeners();
    if (typeof window !== 'undefined') {
      await this.enqueueBatchWrite(async () => {
        await this.apiFetchChecked('/api/system/factory-reset', { method: 'POST' });
      });
    }
    this.logAudit('Reset Data Pabrik', 'Mengembalikan seluruh data ke konfigurasi awal bawaan');
  }

  // Referensi & Penyakit Methods
  public getReferensi(): ReferensiItem[] {
    return this.referensiList;
  }

  public addReferensi(item: Omit<ReferensiItem, 'id'>): ReferensiItem {
    const normalizedKeluhan = (item.keluhan || '').trim().toLowerCase();
    if (!normalizedKeluhan) {
      throw new Error('Nama keluhan wajib diisi.');
    }
    const existing = this.referensiList.find(
      (r) => r.keluhan.trim().toLowerCase() === normalizedKeluhan
    );
    if (existing) {
      throw new Error(
        `Keluhan "${existing.keluhan}" sudah terdaftar pada referensi (${existing.masuk_penyakit || '-'} / ${existing.kode_icd10 || '-'}).`
      );
    }

    const newId = 'ref-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6);
    const newItem: ReferensiItem = {
      ...item,
      id: newId,
      keluhan: item.keluhan.trim(),
      masuk_penyakit: (item.masuk_penyakit || '').trim(),
      kode_icd10: (item.kode_icd10 || '').trim(),
      nama_icd10: (item.nama_icd10 || '').trim(),
    };
    this.referensiList.push(newItem);
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('addReferensi', () =>
        this.apiFetch('/api/referensi', {
          method: 'POST',
          body: JSON.stringify(newItem),
        })
      );
    }

    this.logAudit('Tambah Referensi', `Menambah keluhan: ${newItem.keluhan} -> ${newItem.masuk_penyakit}`);
    return newItem;
  }

  public updateReferensi(id: string, updates: Partial<ReferensiItem>): ReferensiItem | null {
    const idx = this.referensiList.findIndex((r) => r.id === id);
    if (idx === -1) return null;

    if (updates.keluhan !== undefined) {
      const normalizedKeluhan = updates.keluhan.trim().toLowerCase();
      if (!normalizedKeluhan) {
        throw new Error('Nama keluhan wajib diisi.');
      }
      const duplicate = this.referensiList.find(
        (r) => r.id !== id && r.keluhan.trim().toLowerCase() === normalizedKeluhan
      );
      if (duplicate) {
        throw new Error(
          `Keluhan "${duplicate.keluhan}" sudah terdaftar pada referensi lain (${duplicate.masuk_penyakit || '-'} / ${duplicate.kode_icd10 || '-'}).`
        );
      }
    }

    this.referensiList[idx] = {
      ...this.referensiList[idx],
      ...updates,
      keluhan: updates.keluhan !== undefined ? updates.keluhan.trim() : this.referensiList[idx].keluhan,
      masuk_penyakit:
        updates.masuk_penyakit !== undefined
          ? updates.masuk_penyakit.trim()
          : this.referensiList[idx].masuk_penyakit,
      kode_icd10:
        updates.kode_icd10 !== undefined ? updates.kode_icd10.trim() : this.referensiList[idx].kode_icd10,
      nama_icd10:
        updates.nama_icd10 !== undefined ? updates.nama_icd10.trim() : this.referensiList[idx].nama_icd10,
    };
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      const snapshot = { ...this.referensiList[idx] };
      void this.enqueueServerWrite('updateReferensi', () =>
        this.apiFetch(`/api/referensi/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(snapshot),
        })
      );
    }

    this.logAudit('Ubah Referensi', `Memperbarui referensi keluhan ${this.referensiList[idx].keluhan}`);
    return this.referensiList[idx];
  }

  public deleteReferensi(id: string): boolean {
    const idx = this.referensiList.findIndex((r) => r.id === id);
    if (idx === -1) return false;
    const deleted = this.referensiList.splice(idx, 1)[0];
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('deleteReferensi', () =>
        this.apiFetch(`/api/referensi/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        })
      );
    }

    this.logAudit('Hapus Referensi', `Menghapus referensi keluhan: ${deleted.keluhan}`);
    return true;
  }

  public getPenyakit(): PenyakitItem[] {
    return this.penyakitList;
  }

  public updatePenyakit(id: string, updates: Partial<PenyakitItem>): PenyakitItem | null {
    const idx = this.penyakitList.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const prevName = this.penyakitList[idx].penyakit.trim();
    const prevNameLower = prevName.toLowerCase();
    this.penyakitList[idx] = { ...this.penyakitList[idx], ...updates };
    const nextName = this.penyakitList[idx].penyakit.trim();
    const isRenamed = Boolean(nextName && nextName.toLowerCase() !== prevNameLower);

    if (updates.jenis || isRenamed) {
      this.referensiList.forEach((r) => {
        if ((r.masuk_penyakit || '').trim().toLowerCase() === prevNameLower) {
          if (isRenamed) r.masuk_penyakit = nextName;
          if (updates.jenis) r.jenis = updates.jenis;
        }
      });
    }

    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      const snapshot = { ...this.penyakitList[idx] };
      void this.enqueueServerWrite('updatePenyakit', () =>
        this.apiFetch(`/api/penyakit/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(snapshot),
        })
      );
    }

    this.logAudit(
      'Ubah Penyakit',
      `Memperbarui penyakit ${this.penyakitList[idx].penyakit} (Jenis: ${this.penyakitList[idx].jenis})`
    );
    return this.penyakitList[idx];
  }

  public addPenyakit(item: Omit<PenyakitItem, 'id'>): PenyakitItem {
    const newId = 'pen-' + Date.now();
    const newItem: PenyakitItem = {
      ...item,
      id: newId,
      urutan: item.urutan ?? this.penyakitList.length + 1,
    };
    this.penyakitList.push(newItem);
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('addPenyakit', () =>
        this.apiFetch('/api/penyakit', {
          method: 'POST',
          body: JSON.stringify(newItem),
        })
      );
    }

    this.logAudit('Tambah Penyakit', `Menambah penyakit baru: ${newItem.penyakit}`);
    return newItem;
  }

  public async bulkImportReferensi(items: Omit<ReferensiItem, 'id'>[], replaceAll = false) {
    const dedupedIncomingMap = new Map<string, ReferensiItem>();
    items.forEach((item, idx) => {
      const keluhanTrim = (item.keluhan || '').trim();
      if (!keluhanTrim) return;
      const key = keluhanTrim.toLowerCase();
      dedupedIncomingMap.set(key, {
        ...item,
        keluhan: keluhanTrim,
        masuk_penyakit: (item.masuk_penyakit || '').trim(),
        kode_icd10: (item.kode_icd10 || '').trim(),
        nama_icd10: (item.nama_icd10 || '').trim(),
        id: (item as any).id || `ref-imp-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
      });
    });
    const newItems: ReferensiItem[] = Array.from(dedupedIncomingMap.values());

    if (replaceAll) {
      this.referensiList = newItems;
    } else {
      const existingByKeluhan = new Map<string, number>();
      this.referensiList.forEach((r, idx) => {
        existingByKeluhan.set(r.keluhan.trim().toLowerCase(), idx);
      });
      newItems.forEach((item) => {
        const key = item.keluhan.trim().toLowerCase();
        if (existingByKeluhan.has(key)) {
          const idx = existingByKeluhan.get(key)!;
          this.referensiList[idx] = { ...item, id: this.referensiList[idx].id };
        } else {
          this.referensiList.push(item);
          existingByKeluhan.set(key, this.referensiList.length - 1);
        }
      });
    }

    const payloadItems = replaceAll ? this.referensiList : newItems;
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      await this.enqueueBatchWrite(async () => {
        await this.apiFetchChecked('/api/referensi/batch', {
          method: 'POST',
          body: JSON.stringify({ items: this.referensiList, replaceAll }),
        });
      });
    }

    this.logAudit(
      'Impor Referensi ICD-10',
      `Mengimpor ${payloadItems.length} referensi keluhan (${replaceAll ? 'Timpa Semua' : 'Tambah/Gabung'})`
    );
  }

  public async bulkImportPenyakit(items: Omit<PenyakitItem, 'id'>[], replaceAll = false) {
    const newItems: PenyakitItem[] = items.map((item, idx) => ({
      ...item,
      id: (item as any).id || `pen-imp-${Date.now()}-${idx}`,
      urutan: item.urutan ?? idx + 1,
    }));

    if (replaceAll) {
      this.penyakitList = newItems;
    } else {
      const existingByName = new Map<string, number>();
      this.penyakitList.forEach((p, idx) => {
        existingByName.set(p.penyakit.trim().toLowerCase(), idx);
      });
      newItems.forEach((item) => {
        const key = item.penyakit.trim().toLowerCase();
        if (existingByName.has(key)) {
          const idx = existingByName.get(key)!;
          this.penyakitList[idx] = {
            ...item,
            id: this.penyakitList[idx].id,
            urutan: this.penyakitList[idx].urutan ?? item.urutan,
          };
        } else {
          this.penyakitList.push({ ...item, urutan: this.penyakitList.length + 1 });
          existingByName.set(key, this.penyakitList.length - 1);
        }
      });
    }

    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      await this.enqueueBatchWrite(async () => {
        await this.apiFetchChecked('/api/penyakit/batch', {
          method: 'POST',
          body: JSON.stringify({ items: this.penyakitList, replaceAll }),
        });
      });
    }

    this.logAudit(
      'Impor Daftar Penyakit',
      `Mengimpor ${items.length} daftar penyakit (${replaceAll ? 'Timpa Semua' : 'Tambah/Gabung'})`
    );
  }

  public async bulkImportMasterObat(items: Omit<MasterObatItem, 'id'>[], replaceAll = false) {
    const newItems: MasterObatItem[] = items.map((item, idx) => {
      const cleanName = String(item.nama || '').trim();
      const cleanKekuatan = String(item.kekuatan || '').trim();
      const cleanSatuan = String(item.satuan_terkecil || 'tablet').trim().toLowerCase();
      return normalizeMasterObatRecord({
        ...item,
        id: (item as any).id || `obat-imp-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
        nama: cleanName,
        kekuatan: cleanKekuatan,
        satuan_terkecil: cleanSatuan,
        isi_per_kotak: Math.max(1, Math.round(Number(item.isi_per_kotak || 1))),
        isi_per_strip: Math.max(0, Math.round(Number(item.isi_per_strip || 0))),
        mode_pemakaian:
          item.mode_pemakaian ||
          inferModePemakaianFromFields(cleanName, cleanSatuan, cleanKekuatan),
        aktif: item.aktif ?? true,
        dibuat_pada: item.dibuat_pada || new Date().toISOString(),
      });
    });

    if (replaceAll) {
      this.masterObatList = newItems;
      this.resepObatList = [];
      this.stokMutasiList = [];
      this.archivedResepById.clear();
    } else {
      const keyOf = (o: { nama: string; kekuatan: string }) =>
        `${o.nama.trim().toLowerCase().replace(/\s+/g, ' ')}_${o.kekuatan.trim().toLowerCase().replace(/\s+/g, ' ')}`;
      const existingByKey = new Map<string, number>();
      this.masterObatList.forEach((o, idx) => existingByKey.set(keyOf(o), idx));

      newItems.forEach((item) => {
        const key = keyOf(item);
        if (existingByKey.has(key)) {
          const idx = existingByKey.get(key)!;
          this.masterObatList[idx] = {
            ...this.masterObatList[idx],
            ...item,
            id: this.masterObatList[idx].id,
          };
        } else {
          this.masterObatList.push(item);
          existingByKey.set(key, this.masterObatList.length - 1);
        }
      });
    }

    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      await this.enqueueBatchWrite(async () => {
        await this.apiFetchChecked('/api/obat/batch', {
          method: 'POST',
          body: JSON.stringify({ items: this.masterObatList, replaceAll }),
        });
      });
    }

    this.logAudit(
      'Impor Master Obat',
      `Mengimpor ${items.length} item obat (${replaceAll ? 'Timpa Semua' : 'Tambah/Gabung'})`
    );
  }

  // Pengaturan Methods
  public getPengaturan(): PengaturanApp {
    return this.pengaturan;
  }

  public updatePengaturan(updates: Partial<PengaturanApp>): Promise<boolean> {
    const next = {
      ...this.pengaturan,
      ...updates,
      ...(updates.batches !== undefined
        ? { batches: normalizeBatchConfigs(updates.batches) }
        : { batches: normalizeBatchConfigs(this.pengaturan.batches) }),
    };
    const { password_hash: _omitHash, ...safeSnapshot } = next;
    this.pengaturan = next;
    this.saveToLocalStorage();
    this.notifyListeners();

    this.logAudit('Ubah Pengaturan', 'Memperbarui konfigurasi sistem');

    if (typeof window !== 'undefined') {
      return this.enqueueServerWrite('updatePengaturan', () =>
        this.apiFetch('/api/pengaturan/app_settings', {
          method: 'POST',
          body: JSON.stringify(safeSnapshot),
        })
      );
    }
    return Promise.resolve(true);
  }

  public async changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> {
    try {
      const res = await this.apiFetch('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          success: false,
          message: data?.error || 'Gagal memperbarui kata sandi.',
        };
      }
      this.logAudit('Ubah Password', 'Mengubah kata sandi akses login klinik');
      return {
        success: true,
        message: data?.message || 'Kata sandi berhasil diperbarui!',
      };
    } catch {
      return {
        success: false,
        message: 'Gagal menghubungi server untuk mengubah kata sandi.',
      };
    }
  }

  public getAuditLogs(): AuditLog[] {
    return this.auditLogs;
  }

  public getSidbHistory(): SidbUpdateHistory[] {
    return this.sidbHistory;
  }

  public addSidbHistory(history: Omit<SidbUpdateHistory, 'id'>) {
    const item: SidbUpdateHistory = {
      ...history,
      id: 'sidb-' + Date.now(),
    };
    this.sidbHistory.unshift(item);
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('addSidbHistory', () =>
        this.apiFetch('/api/sidb-history', {
          method: 'POST',
          body: JSON.stringify(item),
        })
      );
    }
  }

  // Comprehensive Full Backup Export & Restore (All Entities + Settings + Logs + Preferences)
  private readLocalPreferences() {
    if (typeof window === 'undefined') {
      return {
        theme: 'light',
        signature_defaults: null as any,
        kamtib_signature_defaults: null as any,
        laporan_fields: null as any,
      };
    }
    const theme = localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
    let signature_defaults: any = null;
    try {
      const rawSig = localStorage.getItem('klinik_dompu_signature_defaults_v1');
      if (rawSig) signature_defaults = JSON.parse(rawSig);
    } catch {
      signature_defaults = null;
    }
    let kamtib_signature_defaults: any = null;
    try {
      const rawKamtibSig = localStorage.getItem('kamtib_dompu_signature_defaults_v1');
      if (rawKamtibSig) kamtib_signature_defaults = JSON.parse(rawKamtibSig);
    } catch {
      kamtib_signature_defaults = null;
    }
    let laporan_fields: any = null;
    try {
      const rawLap = localStorage.getItem('klinik_dompu_laporan_fields_v1');
      if (rawLap) laporan_fields = JSON.parse(rawLap);
    } catch {
      laporan_fields = null;
    }
    return { theme, signature_defaults, kamtib_signature_defaults, laporan_fields };
  }

  public exportFullBackup(): string {
    const prefs = this.readLocalPreferences();
    const data = {
      version: '2.3',
      exported_source: 'local_offline',
      app_name: 'Klinik Pratama Lapas Kelas IIB Dompu',
      exported_at: new Date().toISOString(),
      counts: {
        wbp: this.wbpList.length,
        kunjungan_total: this.kunjunganList.length,
        kunjungan_aktif: this.kunjunganList.filter((k) => !k.dihapus && !k.arsip).length,
        kunjungan_arsip: this.kunjunganList.filter((k) => Boolean(k.arsip) && !k.dihapus).length,
        kunjungan_sampah: this.kunjunganList.filter((k) => Boolean(k.dihapus)).length,
        referensi: this.referensiList.length,
        penyakit: this.penyakitList.length,
        sidb_history: this.sidbHistory.length,
        audit_logs: this.auditLogs.length,
        master_obat: this.masterObatList.length,
        resep_obat: this.resepObatList.length,
        stok_obat_mutasi: this.stokMutasiList.length,
        stok_mutasi_arsip: this.stokMutasiList.filter((m) => Boolean(m.arsip)).length,
        observasi: this.observasiList.length,
        observasi_aktif: this.observasiList.filter((o) => !o.dihapus && o.status === 'aktif').length,
        observasi_selesai: this.observasiList.filter((o) => !o.dihapus && o.status === 'selesai').length,
        observasi_dihapus: this.observasiList.filter((o) => Boolean(o.dihapus)).length,
        observasi_logs: this.observasiLogsList.length,
        batches: Array.isArray(this.pengaturan?.batches) ? this.pengaturan.batches.length : 0,
      },
      wbp: this.wbpList,
      kunjungan: this.kunjunganList,
      referensi: this.referensiList,
      penyakit: this.penyakitList,
      pengaturan: this.pengaturan,
      sidb_history: this.sidbHistory,
      audit_logs: this.auditLogs,
      master_obat: this.masterObatList,
      resep_obat: this.resepObatList,
      stok_obat_mutasi: this.stokMutasiList,
      observasi: this.observasiList,
      observasi_logs: this.observasiLogsList,
      preferences: prefs,
    };
    return JSON.stringify(data, null, 2);
  }

  public async exportFullBackupAsync(): Promise<string> {
    const prefs = this.readLocalPreferences();
    try {
      const res = await this.apiFetch('/api/backup/export');
      if (res.ok) {
        const serverBackup = await res.json();
        serverBackup.exported_source = 'cloudsql';
        serverBackup.preferences = prefs;
        return JSON.stringify(serverBackup, null, 2);
      }
    } catch {
      // fallback to local
    }
    return this.exportFullBackup();
  }

  public async importFullBackupAsync(jsonString: string): Promise<boolean> {
    try {
      const data = JSON.parse(jsonString);
      if (!data || typeof data !== 'object') return false;
      if (
        !Array.isArray(data.wbp) &&
        !Array.isArray(data.kunjungan) &&
        !Array.isArray(data.referensi) &&
        !Array.isArray(data.penyakit) &&
        !Array.isArray(data.master_obat)
      ) {
        return false;
      }

      if (Array.isArray(data.wbp)) {
        this.wbpList = data.wbp.map((w: WbpItem) => ({
          ...w,
          lama_pidana: normalizeSentenceDuration(w.lama_pidana),
          batch_bpjs: normalizeBatchBpjsName(w.batch_bpjs),
          status_arsip: w.status_arsip === 'arsip' ? 'arsip' : 'aktif',
          alasan_arsip: w.alasan_arsip || '',
          tanggal_arsip: w.tanggal_arsip || '',
          catatan_arsip: w.catatan_arsip || '',
          kamar_sejak: w.kamar_sejak || '',
        }));
      }
      if (Array.isArray(data.kunjungan)) {
        this.kunjunganList = data.kunjungan.map((k: KunjunganItem) => ({
          ...k,
          tanggal: normalizeDateIndo(k.tanggal),
          jam_kunjungan: normalizeJamKunjungan(k.jam_kunjungan) || undefined,
        }));
      }
      if (Array.isArray(data.referensi)) this.referensiList = data.referensi;
      if (Array.isArray(data.penyakit)) this.penyakitList = data.penyakit;
      if (data.pengaturan) {
        const merged = { ...INITIAL_PENGATURAN, ...data.pengaturan };
        this.pengaturan = {
          ...merged,
          batches: normalizeBatchConfigs(merged.batches),
        };
      }
      if (Array.isArray(data.sidb_history)) this.sidbHistory = data.sidb_history;
      if (Array.isArray(data.audit_logs)) this.auditLogs = data.audit_logs;
      if (Array.isArray(data.master_obat)) {
        this.masterObatList = data.master_obat.map(normalizeMasterObatRecord);
      }
      if (Array.isArray(data.resep_obat)) this.resepObatList = data.resep_obat;
      if (Array.isArray(data.stok_obat_mutasi)) this.stokMutasiList = data.stok_obat_mutasi;
      if (Array.isArray(data.observasi)) {
        this.observasiList = data.observasi.map((o: ObservasiItem) => ({
          ...o,
          tanggal_mulai: normalizeDateIndo(o.tanggal_mulai),
          jam_mulai: normalizeObservasiJam(o.jam_mulai, false),
          tanggal_selesai: o.tanggal_selesai ? normalizeDateIndo(o.tanggal_selesai) : undefined,
          jam_selesai: o.jam_selesai ? normalizeObservasiJam(o.jam_selesai, false) : undefined,
          hasil_akhir: normalizeObservasiHasil(o.hasil_akhir),
        }));
      } else {
        this.observasiList = [];
      }
      if (Array.isArray(data.observasi_logs)) {
        this.observasiLogsList = data.observasi_logs.map((l: ObservasiLogItem) => ({
          ...l,
          tanggal: normalizeDateIndo(l.tanggal),
          jam: normalizeObservasiJam(l.jam, false),
        }));
      } else {
        this.observasiLogsList = [];
      }
      if (typeof window !== 'undefined') {
        if (data.preferences?.theme) {
          localStorage.setItem(STORAGE_KEYS.THEME, data.preferences.theme);
          document.documentElement.classList.toggle('dark', data.preferences.theme === 'dark');
        }
        if (data.preferences?.signature_defaults) {
          localStorage.setItem(
            'klinik_dompu_signature_defaults_v1',
            JSON.stringify(data.preferences.signature_defaults)
          );
          window.dispatchEvent(new CustomEvent('klinik:signature-defaults-updated'));
        }
        if (data.preferences?.kamtib_signature_defaults) {
          localStorage.setItem(
            'kamtib_dompu_signature_defaults_v1',
            JSON.stringify(data.preferences.kamtib_signature_defaults)
          );
          window.dispatchEvent(new CustomEvent('kamtib:signature-defaults-updated'));
        }
        if (data.preferences?.laporan_fields && typeof data.preferences.laporan_fields === 'object') {
          localStorage.setItem(
            'klinik_dompu_laporan_fields_v1',
            JSON.stringify(data.preferences.laporan_fields)
          );
          window.dispatchEvent(new CustomEvent('klinik:laporan-fields-updated'));
        }
      }

      this.archivedYearCache.clear();
      this.archivedResepById.clear();
      this.saveToLocalStorage();
      this.notifyListeners();

      if (typeof window !== 'undefined') {
        const payload = {
          wbp: this.wbpList,
          kunjungan: this.kunjunganList,
          referensi: this.referensiList,
          penyakit: this.penyakitList,
          pengaturan: this.pengaturan,
          sidb_history: this.sidbHistory,
          audit_logs: this.auditLogs,
          master_obat: this.masterObatList,
          resep_obat: this.resepObatList,
          stok_obat_mutasi: this.stokMutasiList,
          observasi: this.observasiList,
          observasi_logs: this.observasiLogsList,
          ...(Array.isArray(data.riwayat_pindah_kamar)
            ? { riwayat_pindah_kamar: data.riwayat_pindah_kamar }
            : {}),
          ...(Array.isArray(data.pelanggaran_wbp)
            ? { pelanggaran_wbp: data.pelanggaran_wbp }
            : {}),
        };
        await this.enqueueBatchWrite(async () => {
          await this.apiFetchChecked('/api/backup/restore', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
        });
        this.lastKnownServerVersion = 0;
        await this.syncFromDatabase();
      }

      this.logAudit('Pulihkan Backup', 'Memulihkan cadangan menyeluruh sistem ke Cloud SQL');
      return true;
    } catch (e) {
      console.error('Invalid backup file', e);
      return false;
    }
  }

  public importFullBackup(jsonString: string): boolean {
    try {
      const data = JSON.parse(jsonString);
      if (!data || typeof data !== 'object') return false;
      void this.importFullBackupAsync(jsonString);
      return true;
    } catch {
      return false;
    }
  }

  // Patient Medical Record (Rekam Medis) aggregator
  public getPatientMedicalRecord(patientIdOrName: string, extraArchivedVisits: CalculatedKunjungan[] = []) {
    const list = this.getAllWbpList();
    const cleanQuery = patientIdOrName.trim().toLowerCase();
    let patient = list.find((w) => w.id === patientIdOrName);
    if (!patient && cleanQuery) {
      patient = list.find((w) => (w.nik || '').trim().toLowerCase() === cleanQuery);
    }
    if (!patient && cleanQuery) {
      patient = list.find((w) => w.nama.trim().toLowerCase() === cleanQuery);
    }

    const activeCalculated = this.getCalculatedKunjungan(false);
    const seenVisitIds = new Set(activeCalculated.map((k) => k.id));
    const calculated =
      extraArchivedVisits.length > 0
        ? [...activeCalculated, ...extraArchivedVisits.filter((k) => !seenVisitIds.has(k.id))]
        : activeCalculated;
    const patientCleanName = patient ? patient.nama.trim().toLowerCase() : cleanQuery;
    const patientCleanNik = patient?.nik ? patient.nik.trim().toLowerCase() : '';

    const patientVisits = calculated
      .filter((k) => {
        if (patient) {
          const kName = (k.nama || '').trim().toLowerCase();
          const kNik = (k.nik || '').trim().toLowerCase();
          return (
            k.wbp_id === patient.id ||
            (patientCleanNik !== '' && kNik === patientCleanNik) ||
            (patientCleanName !== '' && kName === patientCleanName)
          );
        }
        return (k.nama || '').trim().toLowerCase() === cleanQuery;
      })
      .sort(compareVisitsDesc);

    const totalVisits = patientVisits.length;

    const witaNow = getWitaDateParts();
    const currentMonth = witaNow.month;
    const currentYear = witaNow.year;

    const thisMonthVisits = patientVisits.filter((k) => {
      const d = parseDate(k.tanggal);
      return d && d.getMonth() + 1 === currentMonth && d.getFullYear() === currentYear;
    });

    const illnessCounts: Record<
      string,
      { label: string; count: number; jenis?: JenisPenyakit; icd10?: string }
    > = {};
    const contagiousIllnessMap = new Map<string, string>();

    thisMonthVisits.forEach((v) => {
      [
        { name: v.penyakit1, jenis: v.jenis1, icd10: v.icd10_1 },
        { name: v.penyakit2, jenis: v.jenis2, icd10: v.icd10_2 },
        { name: v.penyakit3, jenis: v.jenis3, icd10: v.icd10_3 },
      ].forEach((p) => {
        const trimmedName = (p.name || '').trim();
        if (trimmedName && trimmedName !== 'CEK REFERENSI') {
          const key = trimmedName.toLowerCase();
          if (!illnessCounts[key]) {
            illnessCounts[key] = {
              label: trimmedName,
              count: 0,
              jenis: p.jenis,
              icd10: p.icd10,
            };
          }
          illnessCounts[key].count++;
          if (p.jenis === 'Menular' && !contagiousIllnessMap.has(key)) {
            contagiousIllnessMap.set(key, trimmedName);
          }
        }
      });
    });

    const sortedIllnesses = Object.values(illnessCounts)
      .map((data) => ({
        penyakit: data.label,
        count: data.count,
        jenis: data.jenis,
        icd10: data.icd10,
      }))
      .sort((a, b) => b.count - a.count);

    const contagiousIllnessesThisMonth = Array.from(contagiousIllnessMap.values());
    const last10Visits = patientVisits.slice(0, 10);
    const firstVisit = patientVisits.length > 0 ? patientVisits[patientVisits.length - 1] : null;
    const previousVisit = patientVisits.length > 1 ? patientVisits[1] : null;

    const todayStartMs = getWitaTodayDate().getTime();
    const sevenDaysAgoStart = todayStartMs - 6 * 86400000;
    const todayEndMs = todayStartMs + 86400000 - 1;
    const last7DaysVisits = patientVisits.filter((k) => {
      const ms = parseDateMs(k.tanggal);
      return ms !== null && ms >= sevenDaysAgoStart && ms <= todayEndMs;
    });

    return {
      patient,
      totalKunjungan: totalVisits,
      totalVisits,
      kunjunganBulanIni: thisMonthVisits.length,
      thisMonthVisitsCount: thisMonthVisits.length,
      kunjungan7HariTerakhir: last7DaysVisits.length,
      firstVisitDate: firstVisit?.tanggal || null,
      previousVisitDate: previousVisit?.tanggal || null,
      previousVisitDaysAgo: previousVisit ? getRelativeTime(previousVisit.tanggal) : null,
      sortedIllnesses,
      contagiousIllnessesThisMonth,
      last10Visits,
      allVisits: patientVisits,
    };
  }

  public getCanonicalPatientKey(v: {
    wbp?: { id?: string } | null;
    wbp_id?: string;
    nik?: string;
    nama?: string;
  }): string {
    if (v.wbp?.id) return v.wbp.id;
    if (v.wbp_id && v.wbp_id.trim()) return v.wbp_id.trim();
    if (v.nik && v.nik.trim()) return `nik:${v.nik.trim().toLowerCase()}`;
    if (v.nama && v.nama.trim()) return `name:${v.nama.trim().toLowerCase()}`;
    return '';
  }

  public calculateMetrics(visits: CalculatedKunjungan[]) {
    const totalKunjungan = visits.length;
    const uniquePatients = new Set<string>();
    let unregisteredCount = 0;

    const casesByDisease: Record<string, number> = {};
    const patientsByDisease: Record<string, Set<string>> = {};
    const contagiousCasesVisits = new Set<string>();
    const contagiousPatients = new Set<string>();

    let totalDiagnosa = 0;
    let totalDiagnosaMenular = 0;
    let totalDiagnosaTidakMenular = 0;

    visits.forEach((v) => {
      const patientKey = this.getCanonicalPatientKey(v);
      if (patientKey) {
        uniquePatients.add(patientKey);
      }
      if (!v.wbp_id && !v.wbp) {
        unregisteredCount++;
      }

      const diseasesInVisit = new Set<string>();
      let hasContagious = false;

      [
        { name: v.penyakit1, jenis: v.jenis1 },
        { name: v.penyakit2, jenis: v.jenis2 },
        { name: v.penyakit3, jenis: v.jenis3 },
      ].forEach((p) => {
        const cleanDisease = (p.name || '').trim();
        if (cleanDisease && cleanDisease !== 'CEK REFERENSI') {
          totalDiagnosa += 1;
          if (p.jenis === 'Menular') {
            totalDiagnosaMenular += 1;
            hasContagious = true;
          } else {
            totalDiagnosaTidakMenular += 1;
          }
          diseasesInVisit.add(cleanDisease);
        }
      });

      diseasesInVisit.forEach((diseaseName) => {
        casesByDisease[diseaseName] = (casesByDisease[diseaseName] || 0) + 1;
        if (!patientsByDisease[diseaseName]) {
          patientsByDisease[diseaseName] = new Set();
        }
        if (patientKey) {
          patientsByDisease[diseaseName].add(patientKey);
        }
      });

      if (hasContagious) {
        contagiousCasesVisits.add(v.id);
        if (patientKey) {
          contagiousPatients.add(patientKey);
        }
      }
    });

    const pasienUnikCount = uniquePatients.size;
    const kunjunganPerPasien = pasienUnikCount > 0 ? totalKunjungan / pasienUnikCount : 0;

    return {
      totalKunjungan,
      pasienUnikCount,
      unregisteredCount,
      kunjunganPerPasien,
      casesByDisease,
      patientsByDisease,
      totalKasusMenular: contagiousCasesVisits.size,
      pasienUnikMenular: contagiousPatients.size,
      totalDiagnosa,
      totalDiagnosaMenular,
      totalDiagnosaTidakMenular,
    };
  }

  // =========================================================================
  // MASTER OBAT & RESEP OBAT METHODS
  // =========================================================================

  public getMasterObatList(onlyActive = false): MasterObatItem[] {
    if (onlyActive) {
      return this.masterObatList.filter((o) => o.aktif);
    }
    return this.masterObatList;
  }

  public getMasterObatById(id: string): MasterObatItem | undefined {
    return this.masterObatList.find((o) => o.id === id);
  }

  public isObatUsedInResep(obatId: string): boolean {
    const activeVisitIds = new Set(this.kunjunganList.filter((k) => !k.dihapus).map((k) => k.id));
    if (this.resepObatList.some((r) => r.obat_id === obatId && activeVisitIds.has(r.kunjungan_id))) {
      return true;
    }
    const activeObsIds = new Set(this.observasiList.filter((o) => !o.dihapus).map((o) => o.id));
    const obatMap = new Map(this.masterObatList.map((o) => [o.id, o]));
    return this.observasiLogsList.some((l) => {
      if (!activeObsIds.has(l.observasi_id)) return false;
      return normalizeObservasiResepItems(l, obatMap).some((item) => item.obat_id === obatId);
    });
  }

  public getResepCountByObatId(obatId: string): number {
    const activeVisitIds = new Set(this.kunjunganList.filter((k) => !k.dihapus).map((k) => k.id));
    const visitCount = this.resepObatList.filter(
      (r) => r.obat_id === obatId && activeVisitIds.has(r.kunjungan_id)
    ).length;
    const activeObsIds = new Set(this.observasiList.filter((o) => !o.dihapus).map((o) => o.id));
    const obatMap = new Map(this.masterObatList.map((o) => [o.id, o]));
    let obsCount = 0;
    for (const l of this.observasiLogsList) {
      if (!activeObsIds.has(l.observasi_id)) continue;
      obsCount += normalizeObservasiResepItems(l, obatMap).filter(
        (item) => item.obat_id === obatId
      ).length;
    }
    return visitCount + obsCount;
  }

  public deleteMasterObat(id: string, force = false): boolean {
    const isUsed = this.isObatUsedInResep(id);
    if (isUsed && !force) {
      throw new Error(
        'Obat yang sudah pernah dipakai di kunjungan TIDAK boleh dihapus, hanya boleh dinonaktifkan.'
      );
    }
    const idx = this.masterObatList.findIndex((o) => o.id === id);
    if (idx === -1) return false;
    const deleted = this.masterObatList.splice(idx, 1)[0];
    this.resepObatList = this.resepObatList.filter((r) => r.obat_id !== id);
    this.stokMutasiList = this.stokMutasiList.filter((m) => m.obat_id !== id);
    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('deleteMasterObat', () =>
        this.apiFetch(`/api/obat/${encodeURIComponent(id)}`, { method: 'DELETE' })
      );
    }

    this.logAudit(
      'Hapus Master Obat',
      `Menghapus obat: ${deleted.nama} ${deleted.kekuatan}${force ? ' (termasuk riwayat resep)' : ''}`
    );
    return true;
  }

  public saveMasterObat(obat: Omit<MasterObatItem, 'id'> & { id?: string }): {
    success: boolean;
    data: MasterObatItem;
  } {
    const cleanNama = obat.nama.trim().replace(/\s+/g, ' ');
    const cleanKekuatan = obat.kekuatan.trim().replace(/\s+/g, ' ');

    if (!cleanNama) throw new Error('Nama obat wajib diisi.');
    if (!cleanKekuatan) throw new Error('Kekuatan/sediaan obat wajib diisi.');
    if (!obat.satuan_terkecil) throw new Error('Satuan terkecil wajib dipilih.');
    const isiPerKotak = Math.round(Number(obat.isi_per_kotak));
    if (isNaN(isiPerKotak) || isiPerKotak <= 0) {
      throw new Error('Isi per 1 kotak wajib berupa bilangan bulat lebih dari 0.');
    }
    const rawStrip = obat.isi_per_strip !== undefined && obat.isi_per_strip !== null ? Math.round(Number(obat.isi_per_strip)) : 0;
    if (isNaN(rawStrip) || rawStrip < 0) {
      throw new Error('Isi per 1 strip tidak boleh bernilai negatif.');
    }
    if (rawStrip === 1) {
      throw new Error('Isi per 1 strip minimal 2, atau isi 0 jika obat tidak dikemas per strip.');
    }
    if (rawStrip > 0 && rawStrip >= isiPerKotak) {
      throw new Error('Isi per 1 strip harus lebih kecil dari isi per 1 kotak (atau isi 0 jika tidak memakai strip).');
    }

    const rawVialMl =
      obat.isi_per_vial_ml !== undefined && obat.isi_per_vial_ml !== null
        ? roundQty(Number(obat.isi_per_vial_ml), 4)
        : 0;
    if (!Number.isFinite(rawVialMl) || rawVialMl < 0) {
      throw new Error('Isi volume per 1 vial (ml) tidak boleh bernilai negatif.');
    }

    const newKey = `${cleanNama.toLowerCase()}_${cleanKekuatan.toLowerCase()}`;
    const duplicate = this.masterObatList.find(
      (o) =>
        o.id !== obat.id &&
        `${o.nama.trim().toLowerCase().replace(/\s+/g, ' ')}_${o.kekuatan.trim().toLowerCase().replace(/\s+/g, ' ')}` ===
          newKey
    );

    if (duplicate) {
      throw new Error(`Obat "${cleanNama} ${cleanKekuatan}" sudah terdaftar dalam Master Obat.`);
    }

    if (obat.id) {
      const idx = this.masterObatList.findIndex((o) => o.id === obat.id);
      if (idx === -1) throw new Error('Data obat tidak ditemukan.');

      const existing = this.masterObatList[idx];
      const cleanSatuan = obat.satuan_terkecil.trim();
      const resolvedMode =
        obat.mode_pemakaian ||
        existing.mode_pemakaian ||
        inferModePemakaianFromFields(cleanNama, cleanSatuan);
      const nextVialMl =
        obat.isi_per_vial_ml !== undefined ? rawVialMl : (existing.isi_per_vial_ml ?? 0);
      if (resolvedMode === 'suntik' && nextVialMl <= 0) {
        throw new Error('Isi volume per 1 vial/ampul (ml) wajib lebih dari 0 untuk mode suntik per ml.');
      }
      const updated: MasterObatItem = {
        ...existing,
        nama: cleanNama,
        kekuatan: cleanKekuatan,
        satuan_terkecil: cleanSatuan,
        isi_per_kotak: isiPerKotak,
        isi_per_strip: rawStrip,
        isi_per_vial_ml: nextVialMl,
        stok_saat_ini: existing.stok_saat_ini ?? 0,
        stok_minimum: existing.stok_minimum ?? 10,
        mode_pemakaian: resolvedMode,
        aktif: obat.aktif ?? true,
        diubah_pada: new Date().toISOString(),
      };
      this.masterObatList[idx] = updated;
      this.saveToLocalStorage();
      this.notifyListeners();

      if (typeof window !== 'undefined') {
        const { stok_saat_ini: _omitStok, stok_minimum: _omitMin, ...metadataPayload } = updated;
        void this.enqueueServerWrite('saveMasterObat', () =>
          this.apiFetch('/api/obat', {
            method: 'POST',
            body: JSON.stringify(metadataPayload),
          })
        );
      }

      this.logAudit('Ubah Master Obat', `Memperbarui obat: ${cleanNama} ${cleanKekuatan}`);
      return { success: true, data: updated };
    } else {
      const newId = 'obat-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6);
      const cleanSatuan = obat.satuan_terkecil.trim();
      const resolvedMode =
        obat.mode_pemakaian || inferModePemakaianFromFields(cleanNama, cleanSatuan);
      if (resolvedMode === 'suntik' && rawVialMl <= 0) {
        throw new Error('Isi volume per 1 vial/ampul (ml) wajib lebih dari 0 untuk mode suntik per ml.');
      }
      const created: MasterObatItem = {
        id: newId,
        nama: cleanNama,
        kekuatan: cleanKekuatan,
        satuan_terkecil: cleanSatuan,
        isi_per_kotak: isiPerKotak,
        isi_per_strip: rawStrip,
        isi_per_vial_ml: rawVialMl,
        stok_saat_ini: obat.stok_saat_ini ?? 0,
        stok_minimum: obat.stok_minimum ?? 10,
        mode_pemakaian: resolvedMode,
        aktif: obat.aktif ?? true,
        dibuat_pada: new Date().toISOString(),
      };
      this.masterObatList.unshift(created);
      this.saveToLocalStorage();
      this.notifyListeners();

      if (typeof window !== 'undefined') {
        void this.enqueueServerWrite('saveMasterObat', () =>
          this.apiFetch('/api/obat', {
            method: 'POST',
            body: JSON.stringify(created),
          })
        );
      }

      this.logAudit('Tambah Master Obat', `Menambahkan obat baru: ${cleanNama} ${cleanKekuatan}`);
      return { success: true, data: created };
    }
  }

  public updateObatVialConfig(obatId: string, isiPerVialMl: number): MasterObatItem {
    const idx = this.masterObatList.findIndex((o) => o.id === obatId);
    if (idx === -1) {
      throw new Error('Data obat tidak ditemukan.');
    }
    const cleanMl = roundMl(Number(isiPerVialMl));
    if (!Number.isFinite(cleanMl) || cleanMl <= 0) {
      throw new Error('Isi volume per 1 vial (ml) wajib lebih dari 0.');
    }
    const existing = this.masterObatList[idx];
    const updated: MasterObatItem = {
      ...existing,
      isi_per_vial_ml: cleanMl,
      mode_pemakaian: 'suntik',
      diubah_pada: new Date().toISOString(),
    };
    this.masterObatList[idx] = updated;
    this.saveToLocalStorage([STORAGE_KEYS.MASTER_OBAT]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      const { stok_saat_ini: _omitStok, stok_minimum: _omitMin, ...metadataPayload } = updated;
      void this.enqueueServerWrite('updateObatVialConfig', () =>
        this.apiFetch('/api/obat', {
          method: 'POST',
          body: JSON.stringify(metadataPayload),
        })
      );
    }

    this.logAudit(
      'Atur Kapasitas Vial',
      `Menetapkan kapasitas ${updated.nama} ${updated.kekuatan}: 1 ${updated.satuan_terkecil} = ${formatDecimalId(cleanMl)} ml`
    );
    return updated;
  }

  private enrichResepItems(items: ResepObatItem[]): ResepObatItem[] {
    const obatMap = new Map<string, MasterObatItem>();
    for (let i = 0; i < this.masterObatList.length; i++) {
      obatMap.set(this.masterObatList[i].id, this.masterObatList[i]);
    }
    return items.map((r) => {
      const obat = obatMap.get(r.obat_id);
      const nama = obat ? obat.nama : r.nama_obat || 'Obat Tidak Dikenal';
      const kekuatan = obat ? obat.kekuatan : r.kekuatan || '';
      const satuanKemasan = obat ? obat.satuan_terkecil : r.satuan_terkecil || 'satuan';
      const effectiveSatuan = r.satuan_pemberian || satuanKemasan;
      return {
        ...r,
        nama_obat: nama,
        obat_nama: kekuatan ? `${nama} ${kekuatan}` : nama,
        kekuatan,
        obat_kekuatan: kekuatan,
        satuan_terkecil: satuanKemasan,
        satuan_pemberian: r.satuan_pemberian,
        potong_stok: r.potong_stok !== false,
        satuan: effectiveSatuan,
        isi_per_kotak: obat ? obat.isi_per_kotak : r.isi_per_kotak || 1,
        isi_per_strip: obat ? (obat.isi_per_strip ?? 0) : (r.isi_per_strip ?? 0),
        isi_per_vial_ml: obat ? (obat.isi_per_vial_ml ?? 0) : (r.isi_per_vial_ml ?? 0),
      };
    });
  }

  public getResepObatList(): ResepObatItem[] {
    if (this.cachedResepList && this.cachedResepVersion === this.version) {
      return this.cachedResepList;
    }
    const enriched = this.enrichResepItems(this.resepObatList);
    this.cachedResepList = enriched;
    this.cachedResepVersion = this.version;
    return enriched;
  }

  public getResepByKunjunganId(kunjunganId: string): ResepObatItem[] {
    const active = this.getResepObatList().filter((r) => r.kunjungan_id === kunjunganId);
    if (active.length > 0) return active;
    const archivedMatches: ResepObatItem[] = [];
    this.archivedResepById.forEach((r) => {
      if (r.kunjungan_id === kunjunganId) {
        archivedMatches.push(r);
      }
    });
    return archivedMatches.length > 0 ? this.enrichResepItems(archivedMatches) : [];
  }

  public saveResepForKunjungan(kunjunganId: string, items: ResepObatItem[]): void {
    const obatMap = new Map<string, MasterObatItem>();
    for (const o of this.masterObatList) {
      obatMap.set(o.id, o);
    }

    const oldQtyByObat = new Map<string, number>();
    for (const r of this.resepObatList) {
      if (r.kunjungan_id === kunjunganId && r.potong_stok !== false) {
        const obat = obatMap.get(r.obat_id);
        const baseQty = convertResepQtyToBaseStock({
          jumlahDiberikan: r.jumlah_diberikan || 0,
          satuanPemberian: r.satuan_pemberian,
          potongStok: r.potong_stok,
          isiPerVialMl: obat?.isi_per_vial_ml ?? r.isi_per_vial_ml,
          satuanTerkecil: obat?.satuan_terkecil ?? r.satuan_terkecil,
        });
        oldQtyByObat.set(r.obat_id, roundQty((oldQtyByObat.get(r.obat_id) ?? 0) + baseQty, 6));
      }
    }

    this.resepObatList = this.resepObatList.filter((r) => r.kunjungan_id !== kunjunganId);

    const valid = items
      .filter((i) => i.obat_id && Number(i.jumlah_diberikan) > 0)
      .map((i, idx) => {
        const { is_auto_bundle: _omitBundle, ...rest } = i;
        const parsedQty = roundQty(Number(i.jumlah_diberikan), 4);
        return {
          ...rest,
          id: i.id || `resep-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
          kunjungan_id: kunjunganId,
          jumlah_diberikan: parsedQty > 0 ? parsedQty : 1,
          satuan_pemberian: i.satuan_pemberian || undefined,
          potong_stok: i.potong_stok !== false,
        };
      });

    this.resepObatList.push(...valid);

    const visit = this.kunjunganList.find((k) => k.id === kunjunganId);
    const isActiveVisit = !visit || !visit.dihapus;
    if (isActiveVisit) {
      const newQtyByObat = new Map<string, number>();
      for (const r of valid) {
        if (r.potong_stok === false) continue;
        const obat = obatMap.get(r.obat_id);
        const baseQty = convertResepQtyToBaseStock({
          jumlahDiberikan: r.jumlah_diberikan || 0,
          satuanPemberian: r.satuan_pemberian,
          potongStok: r.potong_stok,
          isiPerVialMl: obat?.isi_per_vial_ml ?? r.isi_per_vial_ml,
          satuanTerkecil: obat?.satuan_terkecil ?? r.satuan_terkecil,
        });
        newQtyByObat.set(r.obat_id, roundQty((newQtyByObat.get(r.obat_id) ?? 0) + baseQty, 6));
      }
      const allObatIds = new Set([...oldQtyByObat.keys(), ...newQtyByObat.keys()]);
      for (const obatId of allObatIds) {
        const delta = roundQty((oldQtyByObat.get(obatId) ?? 0) - (newQtyByObat.get(obatId) ?? 0), 6);
        if (Math.abs(delta) > 1e-6) {
          const obat = obatMap.get(obatId);
          if (obat) {
            obat.stok_saat_ini = roundQty((obat.stok_saat_ini ?? 0) + delta, 6);
          }
        }
      }
    }

    this.saveToLocalStorage();
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('saveResepForKunjungan', () =>
        this.apiFetch(`/api/resep/kunjungan/${encodeURIComponent(kunjunganId)}`, {
          method: 'PUT',
          body: JSON.stringify(valid),
        })
      );
    }
  }

  // =========================================================================
  // STOK OBAT & MUTASI (MASUK & STOK OPNAME) METHODS
  // =========================================================================

  public getStokMutasiList(): StokMutasiItem[] {
    const obatMap = new Map<string, MasterObatItem>();
    for (let i = 0; i < this.masterObatList.length; i++) {
      obatMap.set(this.masterObatList[i].id, this.masterObatList[i]);
    }
    return this.stokMutasiList.map((m) => {
      const obat = obatMap.get(m.obat_id);
      return {
        ...m,
        obat_nama: obat ? `${obat.nama} ${obat.kekuatan}`.trim() : m.obat_nama || 'Obat Terhapus',
        satuan_terkecil: obat ? obat.satuan_terkecil : m.satuan_terkecil || 'satuan',
      };
    });
  }

  public getStokMutasiListForYears(years: number[]): StokMutasiItem[] {
    const base = this.getStokMutasiList();
    if (!years || years.length === 0) return base;
    const obatMap = new Map<string, MasterObatItem>();
    for (let i = 0; i < this.masterObatList.length; i++) {
      obatMap.set(this.masterObatList[i].id, this.masterObatList[i]);
    }
    const extra: StokMutasiItem[] = [];
    const seenIds = new Set(base.map((m) => m.id));
    for (const year of years) {
      const cached = this.archivedYearCache.get(year);
      if (!cached || !Array.isArray(cached.stok_obat_mutasi)) continue;
      for (const m of cached.stok_obat_mutasi) {
        if (seenIds.has(m.id)) continue;
        seenIds.add(m.id);
        const obat = obatMap.get(m.obat_id);
        extra.push({
          ...m,
          obat_nama: obat ? `${obat.nama} ${obat.kekuatan}`.trim() : m.obat_nama || 'Obat Terhapus',
          satuan_terkecil: obat ? obat.satuan_terkecil : m.satuan_terkecil || 'satuan',
        });
      }
    }
    if (extra.length === 0) return base;
    return [...base, ...extra].sort((a, b) => {
      const msDiff = (parseDateMs(b.tanggal) ?? 0) - (parseDateMs(a.tanggal) ?? 0);
      if (msDiff !== 0) return msDiff;
      return String(b.dibuat_pada || '').localeCompare(String(a.dibuat_pada || ''));
    });
  }

  public getStokAlertsSummary(): {
    lowCount: number;
    emptyCount: number;
    safeCount: number;
    totalAlertCount: number;
    totalActive: number;
  } {
    let lowCount = 0;
    let emptyCount = 0;
    let safeCount = 0;
    let totalActive = 0;
    for (const o of this.masterObatList) {
      if (!o.aktif) continue;
      totalActive += 1;
      const stok = o.stok_saat_ini ?? 0;
      const min = o.stok_minimum ?? 10;
      if (stok <= 0) {
        emptyCount += 1;
      } else if (stok <= min) {
        lowCount += 1;
      } else {
        safeCount += 1;
      }
    }
    return {
      lowCount,
      emptyCount,
      safeCount,
      totalAlertCount: lowCount + emptyCount,
      totalActive,
    };
  }

  public async catatStokMasuk(params: {
    obat_id: string;
    jumlah: number;
    satuan_mode: 'satuan' | 'kotak' | 'ml';
    tanggal: string;
    keterangan?: string;
  }): Promise<{ obat: MasterObatItem; mutasi: StokMutasiItem }> {
    const target = this.masterObatList.find((o) => o.id === params.obat_id);
    if (!target) throw new Error('Data obat tidak ditemukan.');
    const rawJumlah = Number(params.jumlah);
    const jumlah =
      params.satuan_mode === 'ml' ? roundQty(rawJumlah, 4) : Math.round(rawJumlah);
    if (!Number.isFinite(jumlah) || jumlah <= 0) {
      throw new Error('Jumlah stok masuk harus lebih dari 0.');
    }

    const mutasiId = `mutasi-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    if (typeof window !== 'undefined') {
      const result = await this.enqueueBatchWrite(async () => {
        const res = await this.apiFetchChecked('/api/stok-obat/masuk', {
          method: 'POST',
          body: JSON.stringify({
            id: mutasiId,
            obat_id: params.obat_id,
            jumlah,
            satuan_mode: params.satuan_mode,
            tanggal: params.tanggal,
            keterangan: params.keterangan,
          }),
        });
        return (await res.json()) as { obat: MasterObatItem; mutasi: StokMutasiItem };
      });

      const idx = this.masterObatList.findIndex((o) => o.id === result.obat.id);
      if (idx !== -1) {
        this.masterObatList[idx] = result.obat;
      }
      this.stokMutasiList.unshift(result.mutasi);
      this.saveToLocalStorage([STORAGE_KEYS.MASTER_OBAT, STORAGE_KEYS.STOK_MUTASI]);
      this.notifyListeners();
      this.logAudit(
        'Catat Stok Masuk',
        `Menambah stok ${target.nama} ${target.kekuatan} (+${formatDecimalId(result.mutasi.jumlah_perubahan, 2)} ${target.satuan_terkecil})`
      );
      return result;
    }

    const qtySatuan =
      params.satuan_mode === 'kotak'
        ? jumlah * Math.max(1, target.isi_per_kotak || 1)
        : params.satuan_mode === 'ml' && (target.isi_per_vial_ml ?? 0) > 0
          ? roundQty(jumlah / target.isi_per_vial_ml!, 6)
          : jumlah;
    const before = roundQty(target.stok_saat_ini ?? 0, 6);
    const after = roundQty(before + qtySatuan, 6);
    target.stok_saat_ini = after;
    const mutasi: StokMutasiItem = {
      id: mutasiId,
      obat_id: target.id,
      tipe: 'masuk',
      jumlah_perubahan: qtySatuan,
      saldo_sebelum: before,
      saldo_sesudah: after,
      tanggal: params.tanggal,
      keterangan: params.keterangan,
      dibuat_pada: new Date().toISOString(),
    };
    this.stokMutasiList.unshift(mutasi);
    this.notifyListeners();
    return { obat: target, mutasi };
  }

  public async simpanStokOpname(params: {
    entries: Array<{ obat_id: string; stok_fisik: number; stok_minimum?: number }>;
    tanggal: string;
    keterangan?: string;
  }): Promise<{ updatedCount: number; mutasiCount: number }> {
    if (!params.entries.length) {
      throw new Error('Tidak ada perubahan stok opname untuk disimpan.');
    }

    const payloadEntries = params.entries.map((e, i) => ({
      mutasi_id: `opname-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`,
      obat_id: e.obat_id,
      stok_fisik: Math.max(0, roundQty(Number(e.stok_fisik), 6)),
      stok_minimum:
        e.stok_minimum !== undefined
          ? Math.max(0, roundQty(Number(e.stok_minimum), 6))
          : undefined,
    }));

    if (typeof window !== 'undefined') {
      const result = await this.enqueueBatchWrite(async () => {
        const res = await this.apiFetchChecked('/api/stok-obat/opname', {
          method: 'POST',
          body: JSON.stringify({
            entries: payloadEntries,
            tanggal: params.tanggal,
            keterangan: params.keterangan,
          }),
        });
        return (await res.json()) as {
          updated_obat: MasterObatItem[];
          mutasi: StokMutasiItem[];
        };
      });

      const updatedMap = new Map(result.updated_obat.map((o) => [o.id, o]));
      this.masterObatList = this.masterObatList.map((o) => updatedMap.get(o.id) ?? o);
      if (result.mutasi.length > 0) {
        this.stokMutasiList = [...result.mutasi.reverse(), ...this.stokMutasiList];
      }
      this.saveToLocalStorage([STORAGE_KEYS.MASTER_OBAT, STORAGE_KEYS.STOK_MUTASI]);
      this.notifyListeners();
      this.logAudit(
        'Stok Opname',
        `Memperbarui ${result.updated_obat.length} item obat (${result.mutasi.length} penyesuaian saldo)`
      );
      return {
        updatedCount: result.updated_obat.length,
        mutasiCount: result.mutasi.length,
      };
    }

    return { updatedCount: 0, mutasiCount: 0 };
  }

  public async updateStokMinimum(obatId: string, stokMinimum: number): Promise<MasterObatItem> {
    const safeMin = Math.max(0, roundQty(Number(stokMinimum), 6));
    if (typeof window !== 'undefined') {
      const updated = await this.enqueueBatchWrite(async () => {
        const res = await this.apiFetchChecked(
          `/api/stok-obat/minimum/${encodeURIComponent(obatId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ stok_minimum: safeMin }),
          }
        );
        return (await res.json()) as MasterObatItem;
      });
      const idx = this.masterObatList.findIndex((o) => o.id === updated.id);
      if (idx !== -1) {
        this.masterObatList[idx] = updated;
      }
      this.saveToLocalStorage([STORAGE_KEYS.MASTER_OBAT]);
      this.notifyListeners();
      this.logAudit(
        'Ubah Batas Minimum Stok',
        `Batas minimum ${updated.nama} ${updated.kekuatan} diubah menjadi ${safeMin} ${updated.satuan_terkecil}`
      );
      return updated;
    }
    const target = this.masterObatList.find((o) => o.id === obatId);
    if (!target) throw new Error('Obat tidak ditemukan.');
    target.stok_minimum = safeMin;
    this.notifyListeners();
    return target;
  }

  public async catatPemakaianKlinik(params: {
    obat_id: string;
    jumlah?: number;
    tanggal: string;
    keterangan?: string;
  }): Promise<{ obat: MasterObatItem; mutasi: StokMutasiItem }> {
    const target = this.masterObatList.find((o) => o.id === params.obat_id);
    if (!target) throw new Error('Data obat tidak ditemukan.');
    const jumlah = Math.round(Number(params.jumlah ?? 1));
    if (!Number.isFinite(jumlah) || jumlah <= 0) {
      throw new Error('Jumlah kemasan yang dibuka harus lebih dari 0.');
    }

    const mutasiId = `klinik-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    if (typeof window !== 'undefined') {
      const result = await this.enqueueBatchWrite(async () => {
        const res = await this.apiFetchChecked('/api/stok-obat/pakai-klinik', {
          method: 'POST',
          body: JSON.stringify({
            id: mutasiId,
            obat_id: params.obat_id,
            jumlah,
            tanggal: params.tanggal,
            keterangan: params.keterangan || 'Buka kemasan baru untuk pemakaian di klinik',
          }),
        });
        return (await res.json()) as { obat: MasterObatItem; mutasi: StokMutasiItem };
      });

      const idx = this.masterObatList.findIndex((o) => o.id === result.obat.id);
      if (idx !== -1) {
        this.masterObatList[idx] = result.obat;
      }
      this.stokMutasiList.unshift(result.mutasi);
      this.saveToLocalStorage([STORAGE_KEYS.MASTER_OBAT, STORAGE_KEYS.STOK_MUTASI]);
      this.notifyListeners();
      this.logAudit(
        'Pemakaian Kemasan Klinik',
        `Membuka ${jumlah} ${target.satuan_terkecil} ${target.nama} ${target.kekuatan} untuk pemakaian di klinik (sisa: ${result.obat.stok_saat_ini ?? 0})`
      );
      return result;
    }

    const before = target.stok_saat_ini ?? 0;
    const after = before - jumlah;
    target.stok_saat_ini = after;
    const mutasi: StokMutasiItem = {
      id: mutasiId,
      obat_id: target.id,
      tipe: 'pakai_klinik',
      jumlah_perubahan: -jumlah,
      saldo_sebelum: before,
      saldo_sesudah: after,
      tanggal: params.tanggal,
      keterangan: params.keterangan || 'Buka kemasan baru untuk pemakaian di klinik',
      dibuat_pada: new Date().toISOString(),
    };
    this.stokMutasiList.unshift(mutasi);
    this.notifyListeners();
    return { obat: target, mutasi };
  }

  public async batalStokMasuk(mutasiId: string): Promise<void> {
    if (typeof window !== 'undefined') {
      const result = await this.enqueueBatchWrite(async () => {
        const res = await this.apiFetchChecked(
          `/api/stok-obat/mutasi/${encodeURIComponent(mutasiId)}`,
          {
            method: 'DELETE',
          }
        );
        return (await res.json()) as {
          deleted: StokMutasiItem;
          updated_obat: MasterObatItem | null;
        };
      });
      this.stokMutasiList = this.stokMutasiList.filter((m) => m.id !== mutasiId);
      if (result.updated_obat) {
        const idx = this.masterObatList.findIndex((o) => o.id === result.updated_obat!.id);
        if (idx !== -1) {
          this.masterObatList[idx] = result.updated_obat;
        }
      }
      this.saveToLocalStorage([STORAGE_KEYS.MASTER_OBAT, STORAGE_KEYS.STOK_MUTASI]);
      this.notifyListeners();
      const labelAksi =
        result.deleted.tipe === 'pakai_klinik'
          ? 'Batalkan Pemakaian Kemasan Klinik'
          : 'Batalkan Stok Masuk';
      this.logAudit(
        labelAksi,
        `Membatalkan mutasi stok (${result.deleted.jumlah_perubahan > 0 ? `+${result.deleted.jumlah_perubahan}` : result.deleted.jumlah_perubahan})`
      );
    }
  }

  // =========================================================================
  // OBSERVASI PASIEN & CATATAN PEMANTAUAN METHODS
  // =========================================================================

  public getObservasiList(includeDeleted = false): ObservasiItem[] {
    const filtered = includeDeleted
      ? [...this.observasiList]
      : this.observasiList.filter((o) => !o.dihapus);
    return filtered.sort(compareObservasiDesc);
  }

  public getObservasiById(id: string): ObservasiItem | undefined {
    return this.observasiList.find((o) => o.id === id && !o.dihapus);
  }

  public getActiveObservasiCount(): number {
    return this.observasiList.filter((o) => !o.dihapus && o.status === 'aktif').length;
  }

  public getActiveObservasiForPatient(patient: {
    wbpId?: string;
    nik?: string;
    nama?: string;
  }): ObservasiItem | undefined {
    return findActiveObservasiForPatient(this.observasiList, patient);
  }

  public getObservasiByKunjunganId(kunjunganId: string, includeDeleted = false): ObservasiItem | undefined {
    if (!kunjunganId) return undefined;
    return this.observasiList.find(
      (o) => (includeDeleted || !o.dihapus) && o.kunjungan_id === kunjunganId
    );
  }

  public getAllObservasiLogs(): ObservasiLogItem[] {
    return [...this.observasiLogsList].sort(compareObservasiLogsDesc);
  }

  public getObservasiLogsByObservasiId(observasiId: string): ObservasiLogItem[] {
    return this.observasiLogsList
      .filter((l) => l.observasi_id === observasiId)
      .sort(compareObservasiLogsDesc);
  }

  public getLatestObservasiLog(observasiId: string): ObservasiLogItem | undefined {
    const logs = this.getObservasiLogsByObservasiId(observasiId);
    return logs[0];
  }

  public getObservasiByPatient(
    patientIdOrName: string
  ): Array<ObservasiItem & { logs: ObservasiLogItem[] }> {
    const cleanQuery = (patientIdOrName || '').trim().toLowerCase();
    if (!cleanQuery) return [];
    const list = this.getAllWbpList();
    let patient = list.find((w) => w.id === patientIdOrName);
    if (!patient) patient = list.find((w) => (w.nik || '').trim().toLowerCase() === cleanQuery);
    if (!patient) patient = list.find((w) => w.nama.trim().toLowerCase() === cleanQuery);

    const pName = patient ? patient.nama.trim().toLowerCase() : cleanQuery;
    const pNik = patient?.nik ? patient.nik.trim().toLowerCase() : '';

    return this.getObservasiList(false)
      .filter((o) => {
        if (patient) {
          const oName = (o.nama || '').trim().toLowerCase();
          const oNik = (o.nik || '').trim().toLowerCase();
          return (
            o.wbp_id === patient.id ||
            (pNik !== '' && oNik === pNik) ||
            (pName !== '' && oName === pName)
          );
        }
        return (o.nama || '').trim().toLowerCase() === cleanQuery;
      })
      .map((obs) => ({
        ...obs,
        logs: this.getObservasiLogsByObservasiId(obs.id),
      }));
  }

  public getMasterObatMap(): Map<string, MasterObatItem> {
    const map = new Map<string, MasterObatItem>();
    for (const o of this.masterObatList) {
      map.set(o.id, o);
    }
    return map;
  }

  private normalizeObservasiLogMeds(
    logId: string,
    raw: {
      resep_items?: ResepObatItem[] | null;
      obat_id?: string | null;
      jumlah_obat?: number | string | null;
      satuan_obat?: string | null;
      aturan_obat?: string | null;
    }
  ): {
    resep_items?: ResepObatItem[];
    obat_id?: string;
    jumlah_obat?: number;
    satuan_obat?: string;
    aturan_obat?: string;
  } {
    const obatMap = this.getMasterObatMap();
    const sanitized = sanitizeObservasiResepItems(
      raw.resep_items,
      {
        id: logId,
        obat_id: raw.obat_id,
        jumlah_obat: raw.jumlah_obat,
        satuan_obat: raw.satuan_obat,
        aturan_obat: raw.aturan_obat,
      },
      obatMap
    );
    const enriched = this.enrichResepItems(sanitized).map((item, idx) => {
      const { is_auto_bundle: _omitBundle, ...rest } = item;
      return {
        ...rest,
        id: item.id || `obsresep-${logId}-${idx}`,
        kunjungan_id: logId,
      };
    });
    const first = enriched[0];
    return {
      resep_items: enriched.length > 0 ? enriched : undefined,
      obat_id: first ? first.obat_id : undefined,
      jumlah_obat: first ? first.jumlah_diberikan : undefined,
      satuan_obat: first
        ? first.satuan_pemberian || first.satuan_terkecil || first.satuan
        : undefined,
      aturan_obat: first?.aturan_pakai || undefined,
    };
  }

  private adjustStockForObservasiLog(
    log: Partial<ObservasiLogItem>,
    direction: 1 | -1
  ): void {
    const obatMap = this.getMasterObatMap();
    const items = normalizeObservasiResepItems(log, obatMap);
    for (const item of items) {
      if (item.potong_stok === false) continue;
      const obat = obatMap.get(item.obat_id);
      if (!obat) continue;
      const baseQty = convertResepQtyToBaseStock({
        jumlahDiberikan: item.jumlah_diberikan || 0,
        satuanPemberian: item.satuan_pemberian,
        potongStok: item.potong_stok,
        isiPerVialMl: obat.isi_per_vial_ml ?? item.isi_per_vial_ml,
        satuanTerkecil: obat.satuan_terkecil ?? item.satuan_terkecil,
      });
      if (baseQty > 0) {
        obat.stok_saat_ini = roundQty((obat.stok_saat_ini ?? 0) + direction * baseQty, 6);
      }
    }
  }

  public getObservasiMedicineReportData(targetYears?: number[]): {
    resepEntries: ResepObatItem[];
    syntheticVisits: CalculatedKunjungan[];
  } {
    const yearFilter =
      targetYears && targetYears.length > 0 ? new Set(targetYears) : null;
    const obatMap = this.getMasterObatMap();
    const wbpMap = new Map(this.getAllWbpList().map((w) => [w.id, w]));
    const activeObsMap = new Map<string, ObservasiItem>();
    for (const obs of this.observasiList) {
      if (!obs.dihapus) {
        activeObsMap.set(obs.id, obs);
      }
    }

    const resepEntries: ResepObatItem[] = [];
    const syntheticVisits: CalculatedKunjungan[] = [];

    for (const log of this.observasiLogsList) {
      const obs = activeObsMap.get(log.observasi_id);
      if (!obs) continue;

      const items = normalizeObservasiResepItems(log, obatMap).filter(
        (i) => i.obat_id && Number(i.jumlah_diberikan) > 0
      );
      if (items.length === 0) continue;

      const tanggalLog = normalizeDateIndo(log.tanggal || obs.tanggal_mulai);
      if (yearFilter) {
        const d = parseDate(tanggalLog);
        if (d && !yearFilter.has(d.getFullYear())) continue;
      }

      const syntheticVisitId = `obslog-${log.id}`;
      const enriched = this.enrichResepItems(items).map((item, idx) => ({
        ...item,
        id: item.id || `obsresep-${log.id}-${idx}`,
        kunjungan_id: syntheticVisitId,
      }));
      resepEntries.push(...enriched);

      const matchedWbp =
        (obs.wbp_id ? wbpMap.get(obs.wbp_id) : undefined) ||
        this.resolveMatchingWbp(obs.wbp_id, obs.nik, obs.nama);

      syntheticVisits.push({
        id: syntheticVisitId,
        tanggal: tanggalLog,
        jam_kunjungan: log.jam || obs.jam_mulai,
        wbp_id: matchedWbp?.id || obs.wbp_id || '',
        wbp: matchedWbp,
        nama: obs.nama,
        nik: obs.nik || matchedWbp?.nik || '',
        kamar: obs.kamar || matchedWbp?.kamar || '',
        keluhan1: log.keluhan || obs.alasan_observasi || 'Pemantauan Observasi',
        keluhan2: '',
        keluhan3: '',
        penyakit1: obs.diagnosa_awal || 'Pemantauan Observasi',
        jenis1: 'Tidak Menular',
        penyakit2: '',
        penyakit3: '',
        terapi: formatObservasiResepSummary(enriched, obatMap),
        dokter_pemeriksa: '',
        perawat: log.petugas || obs.petugas_mulai || '',
        catatan: 'Pemantauan Ruang Observasi',
        status_wbp: matchedWbp ? 'Aktif' : 'TIDAK DITEMUKAN',
        batch_bpjs: matchedWbp?.batch_bpjs || 'Belum masuk batch',
        is_duplicate: false,
        is_frequent: false,
        dihapus: false,
        dibuat_pada: log.dibuat_pada || obs.dibuat_pada,
        diubah_pada: log.diubah_pada,
      });
    }

    return { resepEntries, syntheticVisits };
  }

  public startObservasi(
    input: {
      wbp_id?: string;
      kunjungan_id?: string;
      nama: string;
      nik?: string;
      kamar?: string;
      tanggal_mulai?: string;
      jam_mulai?: string;
      alasan_observasi?: string;
      diagnosa_awal?: string;
      petugas_mulai?: string;
    },
    initialLog?: {
      tekanan_darah?: string;
      suhu?: number | string;
      nadi?: number | string;
      pernapasan?: number | string;
      spo2?: number | string;
      keluhan?: string;
      perkembangan?: string;
      obat_id?: string;
      jumlah_obat?: number | string;
      satuan_obat?: string;
      aturan_obat?: string;
      resep_items?: ResepObatItem[];
      petugas?: string;
      tanggal?: string;
      jam?: string;
    }
  ): { observasi: ObservasiItem; initialLog?: ObservasiLogItem; alreadyActive?: boolean } {
    const cleanNama = (input.nama || '').trim();
    if (!cleanNama) {
      throw new Error('Nama pasien wajib diisi untuk memulai observasi.');
    }

    const existingActive = this.getActiveObservasiForPatient({
      wbpId: input.wbp_id,
      nik: input.nik,
      nama: cleanNama,
    });
    if (existingActive) {
      throw new Error(
        `Pasien "${existingActive.nama}" sedang aktif dipantau di Ruang Observasi sejak ${existingActive.tanggal_mulai} pukul ${existingActive.jam_mulai} WITA.`
      );
    }

    const nowIso = new Date().toISOString();
    const defaultPetugas =
      (input.petugas_mulai || '').trim() ||
      this.pengaturan.perawat_pemeriksa ||
      this.pengaturan.dokter_penanggung_jawab ||
      'Petugas Klinik';
    const tanggalMulai = input.tanggal_mulai
      ? normalizeDateIndo(input.tanggal_mulai)
      : getWitaDateIndo();
    const jamMulai = normalizeObservasiJam(input.jam_mulai, true);
    const diagnosaAwal = (input.diagnosa_awal || '').trim();
    const alasan = (input.alasan_observasi || '').trim() || diagnosaAwal || 'Pemantauan klinis berkala';

    const obsItem: ObservasiItem = {
      id: `obs-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      wbp_id: input.wbp_id?.trim() || undefined,
      kunjungan_id: input.kunjungan_id?.trim() || undefined,
      nama: cleanNama,
      nik: (input.nik || '').trim(),
      kamar: (input.kamar || '').trim(),
      tanggal_mulai: tanggalMulai,
      jam_mulai: jamMulai,
      alasan_observasi: alasan,
      diagnosa_awal: diagnosaAwal,
      status: 'aktif',
      petugas_mulai: defaultPetugas,
      dihapus: false,
      dibuat_pada: nowIso,
    };

    let createdLog: ObservasiLogItem | undefined;
    if (initialLog && hasObservasiLogContent(initialLog)) {
      const logId = `obslog-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const normalizedMeds = this.normalizeObservasiLogMeds(logId, {
        resep_items: initialLog.resep_items,
        obat_id: initialLog.obat_id,
        jumlah_obat: initialLog.jumlah_obat,
        satuan_obat: initialLog.satuan_obat,
        aturan_obat: initialLog.aturan_obat,
      });
      createdLog = {
        id: logId,
        observasi_id: obsItem.id,
        tanggal: initialLog.tanggal ? normalizeDateIndo(initialLog.tanggal) : tanggalMulai,
        jam: normalizeObservasiJam(initialLog.jam || jamMulai, true),
        tekanan_darah: initialLog.tekanan_darah?.trim() || undefined,
        suhu: parseVitalNumber(initialLog.suhu, { min: 30, max: 45, integer: false }),
        nadi: parseVitalNumber(initialLog.nadi, { min: 20, max: 260, integer: true }),
        pernapasan: parseVitalNumber(initialLog.pernapasan, { min: 5, max: 80, integer: true }),
        spo2: parseVitalNumber(initialLog.spo2, { min: 40, max: 100, integer: true }),
        keluhan: initialLog.keluhan?.trim() || undefined,
        perkembangan: initialLog.perkembangan?.trim() || undefined,
        ...normalizedMeds,
        petugas: initialLog.petugas?.trim() || defaultPetugas,
        dibuat_pada: nowIso,
      };
      this.adjustStockForObservasiLog(createdLog, -1);
      this.observasiLogsList.unshift(createdLog);
    }

    this.observasiList.unshift(obsItem);
    this.saveToLocalStorage([
      STORAGE_KEYS.OBSERVASI,
      STORAGE_KEYS.OBSERVASI_LOGS,
      STORAGE_KEYS.MASTER_OBAT,
    ]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('startObservasi', () =>
        this.apiFetch('/api/observasi', {
          method: 'POST',
          body: JSON.stringify({
            ...obsItem,
            ...(createdLog ? { initial_log: createdLog } : {}),
          }),
        })
      );
    }

    this.logAudit(
      'Mulai Observasi Pasien',
      `Memasukkan ${obsItem.nama} ke pemantauan observasi (${obsItem.alasan_observasi})`
    );
    return { observasi: obsItem, initialLog: createdLog };
  }

  public updateObservasiInfo(
    observasiId: string,
    updates: Partial<
      Pick<
        ObservasiItem,
        'alasan_observasi' | 'diagnosa_awal' | 'kamar' | 'tanggal_mulai' | 'jam_mulai' | 'petugas_mulai'
      >
    >
  ): ObservasiItem {
    const idx = this.observasiList.findIndex((o) => o.id === observasiId && !o.dihapus);
    if (idx === -1) {
      throw new Error('Data observasi tidak ditemukan.');
    }
    const existing = this.observasiList[idx];
    const updated: ObservasiItem = {
      ...existing,
      alasan_observasi:
        updates.alasan_observasi !== undefined
          ? updates.alasan_observasi.trim() || existing.alasan_observasi
          : existing.alasan_observasi,
      diagnosa_awal:
        updates.diagnosa_awal !== undefined ? updates.diagnosa_awal.trim() : existing.diagnosa_awal,
      kamar: updates.kamar !== undefined ? updates.kamar.trim() : existing.kamar,
      tanggal_mulai:
        updates.tanggal_mulai !== undefined
          ? normalizeDateIndo(updates.tanggal_mulai)
          : existing.tanggal_mulai,
      jam_mulai:
        updates.jam_mulai !== undefined
          ? normalizeObservasiJam(updates.jam_mulai, true)
          : existing.jam_mulai,
      petugas_mulai:
        updates.petugas_mulai !== undefined ? updates.petugas_mulai.trim() : existing.petugas_mulai,
      diubah_pada: new Date().toISOString(),
    };

    this.observasiList[idx] = updated;
    this.saveToLocalStorage([STORAGE_KEYS.OBSERVASI]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('updateObservasiInfo', () =>
        this.apiFetch(`/api/observasi/${encodeURIComponent(observasiId)}`, {
          method: 'PUT',
          body: JSON.stringify(updated),
        })
      );
    }

    this.logAudit('Ubah Info Observasi', `Memperbarui info observasi pasien ${updated.nama}`);
    return updated;
  }

  public addObservasiLog(
    observasiId: string,
    input: {
      tanggal?: string;
      jam?: string;
      tekanan_darah?: string;
      suhu?: number | string;
      nadi?: number | string;
      pernapasan?: number | string;
      spo2?: number | string;
      keluhan?: string;
      perkembangan?: string;
      obat_id?: string;
      jumlah_obat?: number | string;
      satuan_obat?: string;
      aturan_obat?: string;
      resep_items?: ResepObatItem[];
      petugas?: string;
    }
  ): ObservasiLogItem {
    const obs = this.getObservasiById(observasiId);
    if (!obs) {
      throw new Error('Sesi observasi tidak ditemukan.');
    }
    if (!hasObservasiLogContent(input)) {
      throw new Error('Isi minimal Tanda Vital (TTV), Keluhan pasien, Catatan Perkembangan, atau Pemakaian Obat.');
    }

    const logId = `obslog-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const normalizedMeds = this.normalizeObservasiLogMeds(logId, {
      resep_items: input.resep_items,
      obat_id: input.obat_id,
      jumlah_obat: input.jumlah_obat,
      satuan_obat: input.satuan_obat,
      aturan_obat: input.aturan_obat,
    });

    const nowIso = new Date().toISOString();
    const defaultPetugas =
      (input.petugas || '').trim() ||
      this.pengaturan.perawat_pemeriksa ||
      this.pengaturan.dokter_penanggung_jawab ||
      'Petugas Klinik';

    const logItem: ObservasiLogItem = {
      id: logId,
      observasi_id: observasiId,
      tanggal: input.tanggal ? normalizeDateIndo(input.tanggal) : getWitaDateIndo(),
      jam: normalizeObservasiJam(input.jam, true),
      tekanan_darah: input.tekanan_darah?.trim() || undefined,
      suhu: parseVitalNumber(input.suhu, { min: 30, max: 45, integer: false }),
      nadi: parseVitalNumber(input.nadi, { min: 20, max: 260, integer: true }),
      pernapasan: parseVitalNumber(input.pernapasan, { min: 5, max: 80, integer: true }),
      spo2: parseVitalNumber(input.spo2, { min: 40, max: 100, integer: true }),
      keluhan: input.keluhan?.trim() || undefined,
      perkembangan: input.perkembangan?.trim() || undefined,
      ...normalizedMeds,
      petugas: defaultPetugas,
      dibuat_pada: nowIso,
    };

    this.adjustStockForObservasiLog(logItem, -1);
    this.observasiLogsList.unshift(logItem);
    this.saveToLocalStorage([STORAGE_KEYS.OBSERVASI_LOGS, STORAGE_KEYS.MASTER_OBAT]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('addObservasiLog', () =>
        this.apiFetch(`/api/observasi/${encodeURIComponent(observasiId)}/logs`, {
          method: 'POST',
          body: JSON.stringify(logItem),
        })
      );
    }

    this.logAudit(
      'Catat Pemantauan Observasi',
      `Mencatat pemantauan ${obs.nama} pada ${logItem.tanggal} ${logItem.jam} WITA`
    );
    return logItem;
  }

  public updateObservasiLog(
    logId: string,
    updates: {
      tanggal?: string;
      jam?: string;
      tekanan_darah?: string;
      suhu?: number | string;
      nadi?: number | string;
      pernapasan?: number | string;
      spo2?: number | string;
      keluhan?: string;
      perkembangan?: string;
      obat_id?: string;
      jumlah_obat?: number | string;
      satuan_obat?: string;
      aturan_obat?: string;
      resep_items?: ResepObatItem[];
      petugas?: string;
    }
  ): ObservasiLogItem {
    const idx = this.observasiLogsList.findIndex((l) => l.id === logId);
    if (idx === -1) {
      throw new Error('Catatan pemantauan tidak ditemukan.');
    }
    const existing = this.observasiLogsList[idx];

    let nextMeds: {
      resep_items?: ResepObatItem[];
      obat_id?: string;
      jumlah_obat?: number;
      satuan_obat?: string;
      aturan_obat?: string;
    };
    if (updates.resep_items !== undefined) {
      nextMeds = this.normalizeObservasiLogMeds(logId, {
        resep_items: updates.resep_items,
      });
    } else if (
      updates.obat_id !== undefined ||
      updates.jumlah_obat !== undefined ||
      updates.satuan_obat !== undefined ||
      updates.aturan_obat !== undefined
    ) {
      nextMeds = this.normalizeObservasiLogMeds(logId, {
        obat_id: updates.obat_id !== undefined ? updates.obat_id : existing.obat_id,
        jumlah_obat: updates.jumlah_obat !== undefined ? updates.jumlah_obat : existing.jumlah_obat,
        satuan_obat: updates.satuan_obat !== undefined ? updates.satuan_obat : existing.satuan_obat,
        aturan_obat: updates.aturan_obat !== undefined ? updates.aturan_obat : existing.aturan_obat,
      });
    } else {
      nextMeds = this.normalizeObservasiLogMeds(logId, existing);
    }

    const nextCandidate = {
      tekanan_darah:
        updates.tekanan_darah !== undefined
          ? updates.tekanan_darah.trim() || undefined
          : existing.tekanan_darah,
      suhu:
        updates.suhu !== undefined
          ? parseVitalNumber(updates.suhu, { min: 30, max: 45, integer: false })
          : existing.suhu,
      nadi:
        updates.nadi !== undefined
          ? parseVitalNumber(updates.nadi, { min: 20, max: 260, integer: true })
          : existing.nadi,
      pernapasan:
        updates.pernapasan !== undefined
          ? parseVitalNumber(updates.pernapasan, { min: 5, max: 80, integer: true })
          : existing.pernapasan,
      spo2:
        updates.spo2 !== undefined
          ? parseVitalNumber(updates.spo2, { min: 40, max: 100, integer: true })
          : existing.spo2,
      keluhan: updates.keluhan !== undefined ? updates.keluhan.trim() || undefined : existing.keluhan,
      perkembangan:
        updates.perkembangan !== undefined
          ? updates.perkembangan.trim() || undefined
          : existing.perkembangan,
      ...nextMeds,
    };

    if (!hasObservasiLogContent(nextCandidate)) {
      throw new Error('Isi minimal Tanda Vital (TTV), Keluhan pasien, Catatan Perkembangan, atau Pemakaian Obat.');
    }

    const parent = this.observasiList.find((o) => o.id === existing.observasi_id);
    const isParentActive = !parent || !parent.dihapus;

    const updated: ObservasiLogItem = {
      ...existing,
      ...nextCandidate,
      tanggal: updates.tanggal ? normalizeDateIndo(updates.tanggal) : existing.tanggal,
      jam: updates.jam !== undefined ? normalizeObservasiJam(updates.jam, true) : existing.jam,
      petugas:
        updates.petugas !== undefined ? updates.petugas.trim() || existing.petugas : existing.petugas,
      diubah_pada: new Date().toISOString(),
    };

    if (isParentActive) {
      this.adjustStockForObservasiLog(existing, 1);
      this.adjustStockForObservasiLog(updated, -1);
    }

    this.observasiLogsList[idx] = updated;
    this.saveToLocalStorage([STORAGE_KEYS.OBSERVASI_LOGS, STORAGE_KEYS.MASTER_OBAT]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('updateObservasiLog', () =>
        this.apiFetch(`/api/observasi/logs/${encodeURIComponent(logId)}`, {
          method: 'PUT',
          body: JSON.stringify(updated),
        })
      );
    }

    this.logAudit('Ubah Catatan Observasi', `Memperbarui catatan pemantauan ${updated.tanggal} ${updated.jam} WITA`);
    return updated;
  }

  public deleteObservasiLog(logId: string): boolean {
    const idx = this.observasiLogsList.findIndex((l) => l.id === logId);
    if (idx === -1) return false;
    const removed = this.observasiLogsList.splice(idx, 1)[0];
    const parent = this.observasiList.find((o) => o.id === removed.observasi_id);
    if (!parent || !parent.dihapus) {
      this.adjustStockForObservasiLog(removed, 1);
    }
    this.saveToLocalStorage([STORAGE_KEYS.OBSERVASI_LOGS, STORAGE_KEYS.MASTER_OBAT]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('deleteObservasiLog', () =>
        this.apiFetch(`/api/observasi/logs/${encodeURIComponent(logId)}`, {
          method: 'DELETE',
        })
      );
    }

    this.logAudit('Hapus Catatan Observasi', `Menghapus entri pemantauan ${removed.tanggal} ${removed.jam} WITA`);
    return true;
  }

  public finishObservasi(
    observasiId: string,
    params: {
      hasil_akhir: ObservasiHasilAkhir;
      catatan_akhir?: string;
      tanggal_selesai?: string;
      jam_selesai?: string;
      petugas_selesai?: string;
    }
  ): ObservasiItem {
    const idx = this.observasiList.findIndex((o) => o.id === observasiId && !o.dihapus);
    if (idx === -1) {
      throw new Error('Data sesi observasi tidak ditemukan.');
    }
    const normalizedOutcome = normalizeObservasiHasil(params.hasil_akhir);
    if (!normalizedOutcome) {
      throw new Error(`Hasil akhir wajib dipilih (${OBSERVASI_HASIL_OPTIONS.join(', ')}).`);
    }

    const existing = this.observasiList[idx];
    const nowIso = new Date().toISOString();
    const defaultPetugas =
      (params.petugas_selesai || '').trim() ||
      this.pengaturan.dokter_penanggung_jawab ||
      this.pengaturan.perawat_pemeriksa ||
      'Petugas Klinik';

    const updated: ObservasiItem = {
      ...existing,
      status: 'selesai',
      hasil_akhir: normalizedOutcome,
      catatan_akhir: params.catatan_akhir?.trim() || undefined,
      tanggal_selesai: params.tanggal_selesai
        ? normalizeDateIndo(params.tanggal_selesai)
        : getWitaDateIndo(),
      jam_selesai: normalizeObservasiJam(params.jam_selesai, true),
      petugas_selesai: defaultPetugas,
      diubah_pada: nowIso,
    };

    this.observasiList[idx] = updated;
    this.saveToLocalStorage([STORAGE_KEYS.OBSERVASI]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('finishObservasi', () =>
        this.apiFetch(`/api/observasi/${encodeURIComponent(observasiId)}/selesai`, {
          method: 'POST',
          body: JSON.stringify({
            hasil_akhir: updated.hasil_akhir,
            catatan_akhir: updated.catatan_akhir,
            tanggal_selesai: updated.tanggal_selesai,
            jam_selesai: updated.jam_selesai,
            petugas_selesai: updated.petugas_selesai,
          }),
        })
      );
    }

    this.logAudit(
      'Selesai Observasi Pasien',
      `Menutup observasi ${updated.nama} dengan hasil akhir: ${updated.hasil_akhir}`
    );
    return updated;
  }

  public deleteObservasi(observasiId: string): boolean {
    const idx = this.observasiList.findIndex((o) => o.id === observasiId);
    if (idx === -1) return false;
    const removed = this.observasiList.splice(idx, 1)[0];
    const removedLogs = this.observasiLogsList.filter((l) => l.observasi_id === observasiId);
    if (!removed.dihapus) {
      for (const log of removedLogs) {
        this.adjustStockForObservasiLog(log, 1);
      }
    }
    this.observasiLogsList = this.observasiLogsList.filter((l) => l.observasi_id !== observasiId);
    this.saveToLocalStorage([
      STORAGE_KEYS.OBSERVASI,
      STORAGE_KEYS.OBSERVASI_LOGS,
      STORAGE_KEYS.MASTER_OBAT,
    ]);
    this.notifyListeners();

    if (typeof window !== 'undefined') {
      void this.enqueueServerWrite('deleteObservasi', () =>
        this.apiFetch(`/api/observasi/${encodeURIComponent(observasiId)}`, {
          method: 'DELETE',
        })
      );
    }

    this.logAudit('Hapus Sesi Observasi', `Menghapus data observasi pasien ${removed.nama}`);
    return true;
  }
}

export function inferModePemakaianFromFields(
  nama: string,
  satuanTerkecil: string,
  kekuatan = ''
): 'standar' | 'tetes' | 'oles' | 'suntik' {
  const unit = (satuanTerkecil || '').trim().toLowerCase();
  const n = (nama || '').trim().toLowerCase();
  if (unit === 'tube') return 'oles';
  if (unit === 'botol' && (n.includes('tetes') || n.includes('insto'))) return 'tetes';
  if (unit === 'vial' && !isInfusOrFluidObat({ nama, kekuatan })) return 'suntik';
  return 'standar';
}

export function normalizeMasterObatRecord(obat: MasterObatItem): MasterObatItem {
  const isVialCandidate = isVialSuntikCandidate(obat);
  const rawMode = obat.mode_pemakaian;
  let modePemakaian: 'standar' | 'tetes' | 'oles' | 'suntik' =
    rawMode === 'tetes' || rawMode === 'oles' || rawMode === 'suntik' || rawMode === 'standar'
      ? rawMode
      : inferModePemakaianFromFields(obat.nama, obat.satuan_terkecil, obat.kekuatan);
  if (isVialCandidate && modePemakaian === 'standar') {
    modePemakaian = 'suntik';
  }
  const effectiveMl = resolveEffectiveVialMl({
    ...obat,
    mode_pemakaian: modePemakaian,
  });
  return {
    ...obat,
    mode_pemakaian: modePemakaian,
    isi_per_vial_ml: effectiveMl > 0 ? effectiveMl : (obat.isi_per_vial_ml ?? 0),
  };
}

export function getEffectiveModePemakaian(
  obat?: Pick<MasterObatItem, 'nama' | 'kekuatan' | 'satuan_terkecil' | 'mode_pemakaian'> | null
): 'standar' | 'tetes' | 'oles' | 'suntik' {
  if (!obat) return 'standar';
  if (isVialSuntikCandidate(obat)) return 'suntik';
  if (
    obat.mode_pemakaian === 'tetes' ||
    obat.mode_pemakaian === 'oles' ||
    obat.mode_pemakaian === 'standar' ||
    obat.mode_pemakaian === 'suntik'
  ) {
    return obat.mode_pemakaian;
  }
  return inferModePemakaianFromFields(obat.nama, obat.satuan_terkecil, obat.kekuatan);
}

export function isCairanInfusObat(
  obat?: Pick<MasterObatItem, 'nama' | 'kekuatan'> | null
): boolean {
  if (!obat) return false;
  const full = `${obat.nama || ''} ${obat.kekuatan || ''}`.toLowerCase();
  return full.includes('cairan infus');
}

export function isSpuitObat(
  obat?: Pick<MasterObatItem, 'nama'> | null
): boolean {
  if (!obat) return false;
  return (obat.nama || '').toLowerCase().includes('spuit');
}

export function isInjeksiObat(
  obat?: Pick<MasterObatItem, 'nama' | 'kekuatan' | 'satuan_terkecil'> | null
): boolean {
  if (!obat) return false;
  const full = `${obat.nama || ''} ${obat.kekuatan || ''}`.toLowerCase();
  if (full.includes('infus')) return false;
  const unit = (obat.satuan_terkecil || '').trim().toLowerCase();
  return full.includes('injeksi') || unit === 'ampul' || unit === 'vial';
}

export function sortSpuitObatList<T extends Pick<MasterObatItem, 'nama' | 'kekuatan'>>(
  list: T[]
): T[] {
  const extractSize = (kekuatan: string): number => {
    const match = (kekuatan || '').replace(',', '.').match(/\d+(?:\.\d+)?/);
    return match ? parseFloat(match[0]) : 999;
  };
  return [...list].sort((a, b) => {
    const diff = extractSize(a.kekuatan) - extractSize(b.kekuatan);
    if (diff !== 0) return diff;
    return (a.kekuatan || '').localeCompare(b.kekuatan || '');
  });
}

export function formatSetaraKotak(
  total: number,
  isiPerKotak: number,
  satuan: string,
  isiPerStrip = 0,
  isiPerVialMl = 0
): string {
  const vialMl = Number(isiPerVialMl) || 0;
  if (vialMl > 0 && (satuan || '').trim().toLowerCase() !== 'ml') {
    return formatVialDanMl(total, vialMl, satuan, {
      includeKotak: isiPerKotak > 1,
      isiPerKotak,
    });
  }

  const rawTotal = roundQty(Number(total) || 0, 4);
  const safeTotal = Math.max(0, rawTotal);
  const kotakSize = Math.round(Number(isiPerKotak) || 0);
  const stripSize = Math.round(Number(isiPerStrip) || 0);

  if (Math.abs(safeTotal - Math.round(safeTotal)) > 1e-4) {
    return `${formatDecimalId(safeTotal, 2)} ${satuan}`;
  }

  const hasKotak = kotakSize > 0;
  const hasStrip = stripSize > 1 && (!hasKotak || stripSize < kotakSize);

  let remaining = Math.round(safeTotal);
  const parts: string[] = [];

  if (hasKotak) {
    const kotak = Math.floor(remaining / kotakSize);
    if (kotak > 0) {
      parts.push(`${kotak} kotak`);
      remaining = remaining % kotakSize;
    }
  }

  if (hasStrip && remaining > 0) {
    const strip = Math.floor(remaining / stripSize);
    if (strip > 0) {
      parts.push(`${strip} strip`);
      remaining = remaining % stripSize;
    }
  }

  if (remaining > 0 || parts.length === 0) {
    parts.push(`${remaining} ${satuan}`);
  }

  return parts.join(' + ');
}

export const store = new DataStore();

export function useStoreSync(): number {
  const [version, setVersion] = useState(() => store.getVersion());
  useEffect(() => {
    return store.subscribe(() => {
      setVersion(store.getVersion());
    });
  }, []);
  return version;
}
