/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { BatchConfig } from '../types/index.ts';

export const BATCH_BELUM_MASUK = 'Belum masuk batch';
export const BATCH_TIDAK_MASUK = 'Tidak masuk batch';
export const DEFAULT_BATCH_MIGRATION_YEAR = 2026;
export const BATCH_YEAR_OPTIONS = [2024, 2025, 2026, 2027, 2028, 2029, 2030];

export const BATCH_MONTH_SUGGESTIONS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const LEGACY_2026_BATCH_MONTHS = [
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

const LEGACY_2026_MONTH_MAP = new Map<string, string>(
  LEGACY_2026_BATCH_MONTHS.map((m) => [m.toLowerCase(), m])
);

const DEFAULT_MONTH_COLOR_MAP = new Map<string, string>([
  ['juli', '#FFFF99'],
  ['agustus', '#9FC5E8'],
  ['september', '#B6D7A8'],
  ['oktober', '#FFB3DA'],
  ['november', '#F9CB9C'],
  ['desember', '#D5A6BD'],
  ['belum masuk batch', '#D9D9D9'],
  ['tidak masuk batch', '#FFFFFF'],
]);

function collapseSpaces(val: unknown): string {
  return String(val ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSystemBatchName(name: string | undefined | null): boolean {
  const lower = collapseSpaces(name).toLowerCase();
  return lower === 'belum masuk batch' || lower === 'tidak masuk batch';
}

/**
 * Normalizes a batch name:
 * - Empty -> 'Belum masuk batch'
 * - System batches -> canonical casing ('Belum masuk batch' / 'Tidak masuk batch')
 * - Bare legacy months 'Juli'..'Desember' without a year -> '<Bulan> 2026'
 * - Names already ending in or containing a 4-digit year stay intact.
 */
export function normalizeBatchBpjsName(raw?: string | null): string {
  const cleaned = collapseSpaces(raw);
  if (!cleaned) return BATCH_BELUM_MASUK;

  const lower = cleaned.toLowerCase();
  if (lower === 'belum masuk batch') return BATCH_BELUM_MASUK;
  if (lower === 'tidak masuk batch') return BATCH_TIDAK_MASUK;

  const legacyMonth = LEGACY_2026_MONTH_MAP.get(lower);
  if (legacyMonth) {
    return `${legacyMonth} ${DEFAULT_BATCH_MIGRATION_YEAR}`;
  }

  return cleaned;
}

/**
 * Formats a user-entered batch name with a selected year using 'Bulan Tahun' format.
 * Leaves system batches or strings that already contain a 4-digit year untouched.
 */
export function formatBatchNameWithYear(
  rawName: string,
  year: number | string = DEFAULT_BATCH_MIGRATION_YEAR
): string {
  const cleaned = collapseSpaces(rawName);
  if (!cleaned) return '';
  if (cleaned.toLowerCase() === 'belum masuk batch') return BATCH_BELUM_MASUK;
  if (cleaned.toLowerCase() === 'tidak masuk batch') return BATCH_TIDAK_MASUK;
  if (/\b(19|20)\d{2}\b/.test(cleaned)) {
    return cleaned;
  }
  const parsedYear = Number(year);
  const resolvedYear =
    Number.isInteger(parsedYear) && parsedYear >= 1900 && parsedYear <= 2100
      ? parsedYear
      : DEFAULT_BATCH_MIGRATION_YEAR;
  return `${cleaned} ${resolvedYear}`;
}

function normalizeBatchKeterangan(raw?: string): string | undefined {
  const cleaned = collapseSpaces(raw);
  if (!cleaned) return undefined;
  return cleaned.replace(
    /\b(Juli|Agustus|September|Oktober|November|Desember)\b(?!\s*(?:19|20)\d{2})/gi,
    (match) => {
      const canonical = LEGACY_2026_MONTH_MAP.get(match.toLowerCase()) || match;
      return `${canonical} ${DEFAULT_BATCH_MIGRATION_YEAR}`;
    }
  );
}

/**
 * Normalizes an array of BatchConfig items:
 * - Converts legacy 'Juli'..'Desember' entries to '... 2026'
 * - Deduplicates case-insensitively while preserving order
 * - Ensures 'Belum masuk batch' and 'Tidak masuk batch' exist.
 */
export function normalizeBatchConfigs(batches?: BatchConfig[] | null): BatchConfig[] {
  const list = Array.isArray(batches) ? batches : [];
  const byKey = new Map<string, BatchConfig>();
  const orderedKeys: string[] = [];

  for (const item of list) {
    if (!item || !collapseSpaces(item.nama)) continue;
    const normalizedName = normalizeBatchBpjsName(item.nama);
    const key = normalizedName.toLowerCase();
    const normalizedItem: BatchConfig = {
      nama: normalizedName,
      warna: collapseSpaces(item.warna) || getBatchBadgeColor(normalizedName, [], '#E2E8F0'),
      ...(item.keterangan ? { keterangan: normalizeBatchKeterangan(item.keterangan) } : {}),
    };

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, normalizedItem);
      orderedKeys.push(key);
    } else {
      byKey.set(key, {
        nama: existing.nama,
        warna: existing.warna || normalizedItem.warna,
        ...(existing.keterangan || normalizedItem.keterangan
          ? { keterangan: existing.keterangan || normalizedItem.keterangan }
          : {}),
      });
    }
  }

  const ensureSystemBatch = (nama: string, warna: string, keterangan: string) => {
    const key = nama.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { nama, warna, keterangan });
      orderedKeys.push(key);
    }
  };

  ensureSystemBatch(
    BATCH_BELUM_MASUK,
    '#D9D9D9',
    'WBP aktif belum terdaftar di batch'
  );
  ensureSystemBatch(
    BATCH_TIDAK_MASUK,
    '#FFFFFF',
    'WBP tanpa pengalihan faskes / bermasalah'
  );

  return orderedKeys.map((k) => byKey.get(k)!);
}

/**
 * Resolves the badge background color for a batch name:
 * 1. Exact case-insensitive match in configured batches
 * 2. Normalized match (e.g. 'Juli' matching 'Juli 2026')
 * 3. Base month match in configured batches or default palette
 * 4. Caller-provided fallback color
 */
export function getBatchBadgeColor(
  batchName: string | undefined | null,
  batches: BatchConfig[] = [],
  fallback = '#E2E8F0'
): string {
  const raw = collapseSpaces(batchName);
  if (!raw) {
    const belum = batches.find((b) => b.nama.toLowerCase() === 'belum masuk batch');
    return belum ? belum.warna : fallback;
  }

  const lower = raw.toLowerCase();
  const normalizedLower = normalizeBatchBpjsName(raw).toLowerCase();

  const exact = batches.find(
    (b) => b.nama.toLowerCase() === lower || b.nama.toLowerCase() === normalizedLower
  );
  if (exact?.warna) return exact.warna;

  const baseMonth = lower.replace(/\s+(19|20)\d{2}$/, '').trim();
  if (baseMonth) {
    const monthMatch = batches.find(
      (b) => b.nama.toLowerCase().replace(/\s+(19|20)\d{2}$/, '').trim() === baseMonth
    );
    if (monthMatch?.warna) return monthMatch.warna;

    const defaultColor = DEFAULT_MONTH_COLOR_MAP.get(baseMonth);
    if (defaultColor) return defaultColor;
  }

  return fallback;
}
