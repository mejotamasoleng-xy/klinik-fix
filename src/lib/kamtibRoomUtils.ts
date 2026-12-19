/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const WITA_TZ = 'Asia/Makassar';

export const BLOK_OPTIONS = ['Blok Bawah', 'Blok Atas'] as const;

export const ROOM_PRESETS_BY_BLOK: Record<string, string[]> = {
  'Blok Bawah': ['1', '2', '3', '4', '5', '6', '7', 'LANSIA', 'MAXIMUM'],
  'Blok Atas': ['8', '9', '10', '11', '12', '13', '14', 'TAMPING'],
};

export const ALL_ROOM_PRESETS: string[] = [
  ...ROOM_PRESETS_BY_BLOK['Blok Bawah'],
  ...ROOM_PRESETS_BY_BLOK['Blok Atas'],
];

/**
 * Normalizes room names to canonical uppercase format:
 * - "tamping", "Tamping" -> "TAMPING"
 * - "maximum", "Maximum", "maksimum", "MAX" -> "MAXIMUM"
 * - "lansia", "Lansia" -> "LANSIA"
 * - "kamar 10" -> "KAMAR 10", " 7 " -> "7"
 * - empty / placeholder ("-", "kosong", "null") -> ""
 */
export function normalizeRoomText(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  const cleaned = String(raw).trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!cleaned) return '';

  const lower = cleaned.toLowerCase();
  if (
    lower === '-' ||
    lower === 'kosong' ||
    lower === 'tidak ada' ||
    lower === 'null' ||
    lower === 'undefined'
  ) {
    return '';
  }

  // Canonical special room names
  if (lower === 'tamping' || lower.includes('tamping')) {
    return lower === 'tamping' ? 'TAMPING' : cleaned.toUpperCase();
  }
  if (
    lower === 'maximum' ||
    lower === 'maksimum' ||
    lower === 'max' ||
    lower.includes('maximum') ||
    lower.includes('maksim')
  ) {
    return 'MAXIMUM';
  }
  if (lower === 'lansia' || lower.includes('lansia')) {
    return lower === 'lansia' ? 'LANSIA' : cleaned.toUpperCase();
  }

  // Pure numeric room e.g. "07" -> "7"
  if (/^\d+$/.test(cleaned)) {
    return String(parseInt(cleaned, 10));
  }

  return cleaned.toUpperCase();
}

export function determineBlokFromKamar(kamar: string | undefined | null): string {
  const norm = normalizeRoomText(kamar);
  if (!norm) return '';

  if (norm.includes('TAMPING')) return 'Blok Atas';
  if (norm.includes('LANSIA')) return 'Blok Bawah';
  if (norm.includes('MAXIMUM')) return 'Blok Bawah';

  const numMatch = norm.match(/\b\d+\b/) || norm.match(/\d+/);
  if (numMatch) {
    const num = parseInt(numMatch[0], 10);
    if (num >= 8 && num <= 14) return 'Blok Atas';
    if (num >= 1 && num <= 7) return 'Blok Bawah';
  }

  return '';
}

export function resolveBlokValue(rawBlok: unknown, kamar: string): string {
  const cleanBlok = typeof rawBlok === 'string' ? rawBlok.trim().slice(0, 40) : '';
  if (cleanBlok) {
    const lower = cleanBlok.toLowerCase();
    if (lower === 'blok bawah') return 'Blok Bawah';
    if (lower === 'blok atas') return 'Blok Atas';
    return cleanBlok;
  }
  return determineBlokFromKamar(kamar);
}

export function formatWitaLogTimestamp(date: Date = new Date()): {
  tanggal: string;
  jam: string;
  waktu: string;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: WITA_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || '';

  const hourRaw = get('hour');
  const hour = hourRaw === '24' ? '00' : hourRaw;

  return {
    tanggal: `${get('day')}/${get('month')}/${get('year')}`,
    jam: `${hour}:${get('minute')}`,
    waktu: date.toISOString(),
  };
}

export function formatTanggalIndoFromIso(iso: string | undefined | null): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  return formatWitaLogTimestamp(new Date(ms)).tanggal;
}

export function buildRoomMoveSourceLabel(sumber: string): string {
  switch (sumber) {
    case 'manual':
      return 'Pindah Manual';
    case 'massal':
      return 'Pindah Massal';
    case 'sidb':
      return 'Update SIDB';
    case 'klinik':
      return 'Klinik';
    default:
      return sumber || '-';
  }
}

export function formatRoomLocation(blok?: string, kamar?: string): string {
  const cleanKamar = normalizeRoomText(kamar);
  const cleanBlok = (blok || '').trim();
  if (!cleanKamar && !cleanBlok) return 'Belum berkamar';
  if (cleanBlok && cleanKamar) return `${cleanBlok} · Kamar ${cleanKamar}`;
  if (cleanKamar) return `Kamar ${cleanKamar}`;
  return cleanBlok;
}

export function isWbpArchived(w: { status_arsip?: string; statusArsip?: string } | null | undefined): boolean {
  if (!w) return false;
  const s = (w.status_arsip ?? w.statusArsip ?? 'aktif').trim().toLowerCase();
  return s === 'arsip';
}

export function getDaysInRoom(
  kamarSejak: string | undefined | null,
  nowMs: number = Date.now()
): number | null {
  if (!kamarSejak) return null;
  const trimmed = String(kamarSejak).trim();
  if (!trimmed) return null;
  const startMs = Date.parse(trimmed);
  if (Number.isNaN(startMs)) return null;
  const diffMs = nowMs - startMs;
  if (diffMs < 0) return 0;
  return Math.floor(diffMs / 86_400_000);
}

export function formatRoomDuration(
  kamarSejak: string | undefined | null,
  nowMs: number = Date.now()
): { days: number | null; label: string; sinceLabel: string } {
  const days = getDaysInRoom(kamarSejak, nowMs);
  if (days === null) {
    return { days: null, label: '-', sinceLabel: '-' };
  }
  const sinceLabel = formatTanggalIndoFromIso(kamarSejak) || '-';
  const label = days === 0 ? 'Hari ini' : `${days} hari`;
  return { days, label, sinceLabel };
}

export const KAMAR_11_WARNING_DAYS = 14;

export function hasKamar11Warning(
  w: {
    kamar?: string | null;
    kamar_sejak?: string | null;
    status_arsip?: string | null;
  },
  nowMs: number = Date.now()
): boolean {
  if (isWbpArchived({ status_arsip: w.status_arsip || undefined })) return false;
  const room = normalizeRoomText(w.kamar);
  if (room !== '11') return false;
  const days = getDaysInRoom(w.kamar_sejak, nowMs);
  return days !== null && days >= KAMAR_11_WARNING_DAYS;
}

import { hasMeaningfulSentenceDuration } from './sentenceDurationUtils';

export const hasNonEmptySentenceDuration = hasMeaningfulSentenceDuration;

/**
 * Kamar 7 warning (confirmed):
 * Triggered when an active WBP in Kamar 7 has kategori "Narapidana"
 * OR has lama_pidana / tgl_ekspirasi filled.
 */
export function hasKamar7SentenceWarning(w: {
  kamar?: string | null;
  kategori?: string | null;
  lama_pidana?: string | null;
  tgl_ekspirasi?: string | null;
  status_arsip?: string | null;
}): boolean {
  if (isWbpArchived({ status_arsip: w.status_arsip || undefined })) return false;
  const room = normalizeRoomText(w.kamar);
  if (room !== '7') return false;

  const kategori = String(w.kategori || '').trim().toLowerCase();
  if (kategori.includes('narapidana') || kategori === 'napi') return true;
  if (hasNonEmptySentenceDuration(w.lama_pidana)) return true;

  const ekspirasi = String(w.tgl_ekspirasi || '').trim();
  if (ekspirasi && ekspirasi !== '-' && ekspirasi.toLowerCase() !== 'null') return true;

  return false;
}

export function sortRoomLabels(rooms: string[]): string[] {
  return [...rooms].sort((a, b) => {
    const na = /^\d+$/.test(a) ? parseInt(a, 10) : null;
    const nb = /^\d+$/.test(b) ? parseInt(b, 10) : null;
    if (na !== null && nb !== null) return na - nb;
    if (na !== null) return -1;
    if (nb !== null) return 1;
    return a.localeCompare(b, 'id');
  });
}

export function compareIsoDateIndoDesc(dateA: string, dateB: string): number {
  const toKey = (d: string) => {
    const parts = String(d || '').trim().split('/');
    if (parts.length !== 3) return '';
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  };
  return toKey(dateB).localeCompare(toKey(dateA));
}

export function getTodayDateIndoWita(): string {
  return formatWitaLogTimestamp(new Date()).tanggal;
}
