/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const WITA_TIMEZONE = 'Asia/Makassar';

const witaTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: WITA_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Mengembalikan jam saat ini pada zona waktu WITA (Asia/Makassar) dalam format 24-jam "HH:mm".
 */
export function getWitaTimeHHmm(date: Date = new Date()): string {
  const parts = witaTimeFormatter.formatToParts(date);
  let hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  if (hour === '24') hour = '00';
  return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
}

/**
 * Menormalkan input jam berkunjung ke format standar "HH:mm".
 * Mendukung contoh input: "09:42", "9:5", "09.42", "09:42 WITA", "09:42:10".
 * Mengembalikan string kosong "" jika tidak valid atau kosong.
 */
export function normalizeJamKunjungan(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return getWitaTimeHHmm(raw);
  }
  const str = String(raw).trim();
  if (!str || str === '-') return '';

  const match = str.match(/^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?(?:\s*WITA)?$/i);
  if (!match) return '';

  const hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  if (Number.isNaN(hour) || Number.isNaN(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return '';
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Mengembalikan label "HH:mm WITA" jika jam valid, atau "" jika kosong.
 */
export function formatJamWita(raw: unknown): string {
  const clean = normalizeJamKunjungan(raw);
  return clean ? `${clean} WITA` : '';
}

/**
 * Mengembalikan label "HH:mm WITA" jika jam valid, atau "-" untuk data lama tanpa jam.
 */
export function formatJamWitaOrDash(raw: unknown): string {
  const clean = normalizeJamKunjungan(raw);
  return clean ? `${clean} WITA` : '-';
}

/**
 * Memformat tanggal & jam berkunjung ringkas, misal "08/12/2026 · 09:42 WITA" atau "08/12/2026".
 */
export function formatVisitDateTimeLabel(tanggal: string, jamKunjungan?: unknown): string {
  const cleanDate = String(tanggal || '').trim();
  const jamLabel = formatJamWita(jamKunjungan);
  if (!cleanDate) return jamLabel;
  return jamLabel ? `${cleanDate} · ${jamLabel}` : cleanDate;
}

/**
 * Memformat header blok riwayat kunjungan berkurung siku:
 * "[08/12/2026 · 09:42 WITA]" atau "[08/12/2026]" untuk data lama.
 */
export function formatBracketedVisitHeader(tanggal: string, jamKunjungan?: unknown): string {
  const label = formatVisitDateTimeLabel(tanggal, jamKunjungan);
  return label ? `[${label}]` : '[]';
}

export function parseJamToMinutes(raw: unknown): number | null {
  const clean = normalizeJamKunjungan(raw);
  if (!clean) return null;
  const [hh, mm] = clean.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return hh * 60 + mm;
}

export function parseDateMsIndo(str?: string): number {
  if (!str) return 0;
  const trimmed = String(str).trim();
  if (!trimmed) return 0;
  const parts = trimmed.split('/');
  if (parts.length === 3) {
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const year = parseInt(parts[2], 10);
    const ms = new Date(year, month, day).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  const ms = new Date(trimmed).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

export interface VisitSortableFields {
  tanggal?: string;
  jam_kunjungan?: string;
  dibuat_pada?: string;
}

export function getVisitSortableScore(v: VisitSortableFields): {
  dateMs: number;
  minutes: number;
  createdMs: number;
} {
  const dateMs = parseDateMsIndo(v.tanggal);
  const minutes = parseJamToMinutes(v.jam_kunjungan) ?? -1;
  let createdMs = 0;
  if (v.dibuat_pada) {
    const parsed = new Date(v.dibuat_pada).getTime();
    if (!Number.isNaN(parsed)) createdMs = parsed;
  }
  return { dateMs, minutes, createdMs };
}

/**
 * Pembanding kronologis terbaru ke terlama (descending).
 */
export function compareVisitsDesc(a: VisitSortableFields, b: VisitSortableFields): number {
  const sa = getVisitSortableScore(a);
  const sb = getVisitSortableScore(b);
  if (sb.dateMs !== sa.dateMs) return sb.dateMs - sa.dateMs;
  if (sb.minutes !== sa.minutes) return sb.minutes - sa.minutes;
  return sb.createdMs - sa.createdMs;
}

/**
 * Pembanding kronologis terlama ke terbaru (ascending).
 */
export function compareVisitsAsc(a: VisitSortableFields, b: VisitSortableFields): number {
  const sa = getVisitSortableScore(a);
  const sb = getVisitSortableScore(b);
  if (sa.dateMs !== sb.dateMs) return sa.dateMs - sb.dateMs;
  if (sa.minutes !== sb.minutes) return sa.minutes - sb.minutes;
  return sa.createdMs - sb.createdMs;
}
