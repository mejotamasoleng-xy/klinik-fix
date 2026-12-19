/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SentenceDurationParts {
  tahun: number;
  bulan: number;
}

export interface DetectedSentenceDurationHeaders {
  combinedHeader: string;
  tahunHeader: string;
  bulanHeader: string;
}

const ZERO_LIKE_VALUES = new Set([
  '',
  '-',
  '--',
  '—',
  'null',
  'undefined',
  'nihil',
  'kosong',
  'n/a',
  'na',
]);

/**
 * Parses a numeric cell for years or months (e.g., 2, "2", "2.0", "6 bln", "").
 * Returns a non-negative integer, or 0 when empty/invalid.
 */
export function parseSentencePartNumber(raw: unknown): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  }
  const s = String(raw).trim().toLowerCase();
  if (ZERO_LIKE_VALUES.has(s)) return 0;
  const normalized = s.replace(/,/g, '.');
  const match = normalized.match(/\d+(?:\.\d+)?/);
  if (!match) return 0;
  const num = Number(match[0]);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}

/**
 * Combines years and months into the standard concise display string:
 * e.g. (2, 6) -> "2 Thn 6 Bln", (3, 0) -> "3 Thn", (0, 6) -> "6 Bln", (0, 0) -> "".
 */
export function combineSentenceDuration(tahunRaw: unknown, bulanRaw: unknown): string {
  const totalTahun = parseSentencePartNumber(tahunRaw);
  const rawBulan = parseSentencePartNumber(bulanRaw);

  const extraYears = rawBulan >= 12 ? Math.floor(rawBulan / 12) : 0;
  const tahun = totalTahun + extraYears;
  const bulan = rawBulan >= 12 ? rawBulan % 12 : rawBulan;

  if (tahun <= 0 && bulan <= 0) return '';
  if (tahun > 0 && bulan > 0) return `${tahun} Thn ${bulan} Bln`;
  if (tahun > 0) return `${tahun} Thn`;
  return `${bulan} Bln`;
}

/**
 * Extracts year and month integers from a combined sentence duration string.
 * Supports "2 Thn 6 Bln", "2 Tahun 6 Bulan", "3 Thn", "6 Bln", "1 th 4 bl", etc.
 */
export function parseSentenceDuration(raw: unknown): SentenceDurationParts {
  if (raw === null || raw === undefined) return { tahun: 0, bulan: 0 };
  const s = String(raw).trim().toLowerCase();
  if (ZERO_LIKE_VALUES.has(s)) return { tahun: 0, bulan: 0 };

  const tahunMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:tahun|thn|th)\b/);
  const bulanMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:bulan|bln|bl)\b/);

  if (tahunMatch || bulanMatch) {
    return {
      tahun: tahunMatch ? parseSentencePartNumber(tahunMatch[1]) : 0,
      bulan: bulanMatch ? parseSentencePartNumber(bulanMatch[1]) : 0,
    };
  }

  return { tahun: 0, bulan: 0 };
}

/**
 * Normalizes a stored or imported `lama_pidana` string for storage:
 * - Zero/empty values become ""
 * - Recognizable year/month strings become concise "X Thn Y Bln" / "X Thn" / "Y Bln"
 * - Other non-empty strings (e.g. "Seumur Hidup") are preserved trimmed
 */
export function normalizeSentenceDuration(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const cleaned = String(raw).trim().replace(/\s+/g, ' ');
  const lower = cleaned.toLowerCase();
  if (ZERO_LIKE_VALUES.has(lower)) return '';

  // Pure numeric zero (e.g. "0", "0.0", "00")
  if (/^0+(?:[.,]0+)?$/.test(cleaned)) return '';

  // Explicit zero-only duration strings (e.g. "0 Thn 0 Bln", "0 Tahun", "0 hari")
  if (/^(?:0+\s*(?:tahun|thn|th|bulan|bln|bl|hari|hr)\s*[,/-]?\s*)+$/i.test(cleaned)) {
    return '';
  }

  const parsed = parseSentenceDuration(cleaned);
  if (parsed.tahun > 0 || parsed.bulan > 0) {
    return combineSentenceDuration(parsed.tahun, parsed.bulan);
  }

  return cleaned;
}

/**
 * Formats a `lama_pidana` value for UI and report display.
 * Returns "-" when empty or zero.
 */
export function formatSentenceDurationDisplay(raw: unknown): string {
  return normalizeSentenceDuration(raw) || '-';
}

/**
 * Returns true only if `lama_pidana` represents a meaningful (non-zero, non-empty) duration.
 */
export function hasMeaningfulSentenceDuration(raw: unknown): boolean {
  return normalizeSentenceDuration(raw) !== '';
}

/**
 * Detects separate `Lama Pidana Tahun`, `Lama Pidana Bulan`, and combined `Lama Pidana`
 * headers without letting one overwrite another.
 */
export function detectSentenceDurationHeaders(headers: string[]): DetectedSentenceDurationHeaders {
  let combinedHeader = '';
  let tahunHeader = '';
  let bulanHeader = '';

  const normalize = (h: string) =>
    String(h || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  for (const h of headers) {
    const norm = normalize(h);
    if (!norm) continue;
    // Skip unrelated offense/article columns
    if (norm.includes('tindak') || norm.includes('jenis') || norm.includes('pasal') || norm.includes('kejahatan')) {
      continue;
    }

    const hasPidanaContext =
      norm.includes('lama') || norm.includes('pidana') || norm.includes('vonis') || norm.includes('masa');
    const isTahun = /\b(?:tahun|thn|th)\b/.test(norm);
    const isBulan = /\b(?:bulan|bln|bl)\b/.test(norm);
    const isHari = /\b(?:hari|hr)\b/.test(norm);

    if (hasPidanaContext && isTahun && !isBulan) {
      if (!tahunHeader) tahunHeader = h;
      continue;
    }
    if (hasPidanaContext && isBulan && !isTahun) {
      if (!bulanHeader) bulanHeader = h;
      continue;
    }
    if (hasPidanaContext && !isTahun && !isBulan && !isHari) {
      if (!combinedHeader) combinedHeader = h;
    }
  }

  return { combinedHeader, tahunHeader, bulanHeader };
}

/**
 * Resolves a single row's normalized `lama_pidana` from mapped columns.
 * Prefers separate Tahun + Bulan columns when mapped and at least one cell is present.
 */
export function resolveRowSentenceDuration(
  row: Record<string, any>,
  mapping: {
    combinedCol?: string;
    tahunCol?: string;
    bulanCol?: string;
  },
  fallback = ''
): { value: string; hasInput: boolean } {
  const hasCell = (col?: string) => {
    if (!col) return false;
    const v = row[col];
    return v !== undefined && v !== null && String(v).trim() !== '';
  };

  const hasTahun = hasCell(mapping.tahunCol);
  const hasBulan = hasCell(mapping.bulanCol);
  if (hasTahun || hasBulan) {
    const combined = combineSentenceDuration(
      mapping.tahunCol ? row[mapping.tahunCol] : 0,
      mapping.bulanCol ? row[mapping.bulanCol] : 0
    );
    return { value: combined, hasInput: true };
  }

  if (hasCell(mapping.combinedCol)) {
    const normalized = normalizeSentenceDuration(mapping.combinedCol ? row[mapping.combinedCol] : '');
    return { value: normalized, hasInput: true };
  }

  return { value: normalizeSentenceDuration(fallback), hasInput: false };
}
