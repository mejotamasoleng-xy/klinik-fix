/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WbpItem } from '../types';

export interface SearchQueryPrepared {
  raw: string;
  norm: string;
  compact: string;
  tokens: string[];
  phoneticTokens: string[];
}

export interface IndexedWbpEntry {
  wbp: WbpItem;
  namaNorm: string;
  namaCompact: string;
  namaTokens: string[];
  namaPhoneticTokens: string[];
  nikCompact: string;
  noRegCompact: string;
  kamarNorm: string;
  blokNorm: string;
  extendedNorm: string;
  isAktif: boolean;
}

export interface WbpSearchOptions {
  limit?: number;
  includeExtendedFields?: boolean;
}

const wbpItemCache = new WeakMap<WbpItem, IndexedWbpEntry>();
const wbpListCache = new WeakMap<WbpItem[], IndexedWbpEntry[]>();

/**
 * Normalize text for resilient Indonesian / Lapas name & clinical search:
 * - Lowercase & strip combining diacritics
 * - Remove apostrophes/backticks without splitting ("SYAFI'I" -> "syafii")
 * - Convert separators (dots, hyphens, slashes, commas, underscores) into spaces
 * - Collapse consecutive spaces
 */
export function normalizeSearchText(value?: string | null): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[.,\-/\\():;_"&+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compact alphanumeric key for NIK / No Reg / space-tolerant matching.
 */
export function normalizeCompactCode(value?: string | null): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Conservative Indonesian spelling/phonetic normalizer for rescue fallback:
 * - Collapses double consonants/vowels ("muhammad" -> "muhamad", "abbas" -> "abas")
 * - Normalizes common spelling variants (achmad->ahmad, dj->j, tj->c, oe->u, ph->f, sy->s, kh->h, final t->d / p->f)
 */
export function toPhoneticToken(token: string): string {
  if (!token) return '';
  let t = token
    .toLowerCase()
    .replace(/oe/g, 'u')
    .replace(/dj/g, 'j')
    .replace(/tj/g, 'c')
    .replace(/ph/g, 'f')
    .replace(/ch/g, 'h')
    .replace(/kh/g, 'h')
    .replace(/sy/g, 's')
    .replace(/v/g, 'f')
    .replace(/q/g, 'k')
    .replace(/(.)\1+/g, '$1');

  // Common Indonesian word-ending consonant swaps (ahmad/ahmat, yusuf/yusup)
  if (t.length >= 4) {
    if (t.endsWith('t')) t = t.slice(0, -1) + 'd';
    else if (t.endsWith('p')) t = t.slice(0, -1) + 'f';
  }
  return t;
}

/**
 * Fast bounded edit distance check (returns true if Levenshtein distance <= 1).
 * Avoids full DP matrix allocation.
 */
function isEditDistanceAtMostOne(a: string, b: string): boolean {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > 1) return false;
  if (a === b) return true;

  let i = 0;
  let j = 0;
  let edits = 0;

  while (i < lenA && j < lenB) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    edits++;
    if (edits > 1) return false;

    if (lenA > lenB) {
      i++;
    } else if (lenB > lenA) {
      j++;
    } else {
      // Handle adjacent transposition (e.g. "ahmd" vs "ahmad" or "fauiz" vs "fauzi")
      if (i + 1 < lenA && j + 1 < lenB && a[i] === b[j + 1] && a[i + 1] === b[j]) {
        i += 2;
        j += 2;
      } else {
        i++;
        j++;
      }
    }
  }

  if (i < lenA || j < lenB) edits++;
  return edits <= 1;
}

export function prepareSearchQuery(query: string): SearchQueryPrepared {
  const norm = normalizeSearchText(query);
  const compact = norm.replace(/\s+/g, '');
  const tokens = norm ? norm.split(' ') : [];
  const phoneticTokens = tokens.map(toPhoneticToken);
  return {
    raw: query,
    norm,
    compact,
    tokens,
    phoneticTokens,
  };
}

/**
 * Match multi-token normalized query against combined searchable text fields.
 * Useful for visit tables, monthly recap patient filter, and drill-down searches.
 */
export function matchesPreparedTextQuery(
  normalizedHaystack: string,
  pq: SearchQueryPrepared,
  compactHaystack?: string
): boolean {
  if (!pq.norm) return true;
  if (normalizedHaystack.includes(pq.norm)) return true;
  if (compactHaystack && pq.compact.length >= 2 && compactHaystack.includes(pq.compact)) {
    return true;
  }
  if (pq.tokens.length > 1) {
    for (let i = 0; i < pq.tokens.length; i++) {
      if (!normalizedHaystack.includes(pq.tokens[i])) {
        return false;
      }
    }
    return true;
  }
  return false;
}

export function buildIndexedWbpEntry(wbp: WbpItem): IndexedWbpEntry {
  const cached = wbpItemCache.get(wbp);
  if (cached) return cached;

  const namaNorm = normalizeSearchText(wbp.nama);
  const namaTokens = namaNorm ? namaNorm.split(' ') : [];
  const namaCompact = namaTokens.join('');
  const namaPhoneticTokens = namaTokens.map(toPhoneticToken);
  const nikCompact = normalizeCompactCode(wbp.nik);
  const noRegCompact = normalizeCompactCode(wbp.no_reg_instansi);
  const kamarNorm = normalizeSearchText(wbp.kamar || wbp.kamar_sidb);
  const blokNorm = normalizeSearchText(wbp.blok);
  const extendedNorm = normalizeSearchText(
    [
      wbp.alamat,
      wbp.jenis_kejahatan,
      wbp.nomor_surat_penahanan,
      wbp.kendala_bpjs,
      wbp.batch_bpjs,
    ]
      .filter(Boolean)
      .join(' ')
  );

  const entry: IndexedWbpEntry = {
    wbp,
    namaNorm,
    namaCompact,
    namaTokens,
    namaPhoneticTokens,
    nikCompact,
    noRegCompact,
    kamarNorm,
    blokNorm,
    extendedNorm,
    isAktif: !wbp.status_data || wbp.status_data === 'Aktif',
  };

  wbpItemCache.set(wbp, entry);
  return entry;
}

export function getIndexedWbpList(wbpList: WbpItem[]): IndexedWbpEntry[] {
  const cached = wbpListCache.get(wbpList);
  if (cached) return cached;

  const indexed = new Array<IndexedWbpEntry>(wbpList.length);
  for (let i = 0; i < wbpList.length; i++) {
    indexed[i] = buildIndexedWbpEntry(wbpList[i]);
  }
  wbpListCache.set(wbpList, indexed);
  return indexed;
}

function matchOrderedWordPrefixes(nameTokens: string[], queryTokens: string[]): { matched: boolean; startIdx: number; span: number } {
  if (queryTokens.length === 0 || nameTokens.length < queryTokens.length) {
    return { matched: false, startIdx: -1, span: 0 };
  }
  let nIdx = 0;
  let firstMatch = -1;
  let lastMatch = -1;

  for (let qIdx = 0; qIdx < queryTokens.length; qIdx++) {
    const qt = queryTokens[qIdx];
    let found = false;
    while (nIdx < nameTokens.length) {
      if (nameTokens[nIdx].startsWith(qt)) {
        if (firstMatch === -1) firstMatch = nIdx;
        lastMatch = nIdx;
        nIdx++;
        found = true;
        break;
      }
      nIdx++;
    }
    if (!found) {
      return { matched: false, startIdx: -1, span: 0 };
    }
  }
  return { matched: true, startIdx: firstMatch, span: lastMatch - firstMatch + 1 };
}

function matchUnorderedWordPrefixes(nameTokens: string[], queryTokens: string[]): boolean {
  if (queryTokens.length === 0) return false;
  for (let qIdx = 0; qIdx < queryTokens.length; qIdx++) {
    const qt = queryTokens[qIdx];
    let found = false;
    for (let nIdx = 0; nIdx < nameTokens.length; nIdx++) {
      if (nameTokens[nIdx].startsWith(qt)) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

/**
 * Score an indexed WBP item against a prepared query.
 * Higher score = better match. 0 = no match.
 */
export function scoreIndexedWbp(
  entry: IndexedWbpEntry,
  pq: SearchQueryPrepared,
  includeExtendedFields = false
): number {
  if (!pq.norm && !pq.compact) return 0;

  let score = 0;
  const activeBonus = entry.isAktif ? 50 : 0;
  const lengthTieBreaker = Math.min(20, entry.namaNorm.length * 0.15);

  // 1. Exact full identity matches
  if (pq.norm && entry.namaNorm === pq.norm) {
    return 10000 + activeBonus;
  }
  if (pq.compact && entry.nikCompact && entry.nikCompact === pq.compact) {
    return 9900 + activeBonus;
  }
  if (pq.compact && entry.noRegCompact && entry.noRegCompact === pq.compact) {
    return 9800 + activeBonus;
  }

  // 2. Full normalized name starts with query
  if (pq.norm && entry.namaNorm.startsWith(pq.norm)) {
    score = 8600 - lengthTieBreaker;
  }

  // 3. Compact name prefix (handles "alqadri" -> "AL QADRI" or "mfauzi" -> "M FAUZI")
  if (score === 0 && pq.compact.length >= 2 && entry.namaCompact.startsWith(pq.compact)) {
    score = 8100 - lengthTieBreaker;
  }

  // 4. Word-boundary substring or contiguous query match in full name
  if (score === 0 && pq.norm) {
    const idx = entry.namaNorm.indexOf(pq.norm);
    if (idx !== -1) {
      const atWordBoundary = idx === 0 || entry.namaNorm[idx - 1] === ' ';
      if (atWordBoundary) {
        score = 7300 - idx * 2 - lengthTieBreaker;
      } else {
        score = 5400 - idx - lengthTieBreaker;
      }
    }
  }

  // 5. Ordered word prefixes (e.g., "muh fau" -> "MUHAMMAD FAUZI", "ahmad hamzah" -> "AHMAD BIN HAMZAH")
  if (score === 0 && pq.tokens.length >= 1) {
    const ordered = matchOrderedWordPrefixes(entry.namaTokens, pq.tokens);
    if (ordered.matched) {
      const gapPenalty = (ordered.span - pq.tokens.length) * 40;
      const startPenalty = ordered.startIdx * 25;
      score = 6800 - gapPenalty - startPenalty - lengthTieBreaker;
    }
  }

  // 6. Unordered word prefixes (e.g., "fauzi muh" -> "MUHAMMAD FAUZI")
  if (score === 0 && pq.tokens.length >= 2) {
    if (matchUnorderedWordPrefixes(entry.namaTokens, pq.tokens)) {
      score = 6200 - lengthTieBreaker;
    }
  }

  // 7. Compact name substring (e.g. "abdulrahman" -> "MUH ABDUL RAHMAN")
  if (score === 0 && pq.compact.length >= 3 && entry.namaCompact.includes(pq.compact)) {
    score = 5200 - lengthTieBreaker;
  }

  // 8. NIK / No Reg matches (common workflow: typing last 4 digits of NIK!)
  if (score === 0 && pq.compact.length >= 2) {
    if (entry.nikCompact) {
      if (entry.nikCompact.endsWith(pq.compact)) {
        score = 6000;
      } else if (entry.nikCompact.startsWith(pq.compact)) {
        score = 5900;
      } else if (entry.nikCompact.includes(pq.compact)) {
        score = 5600;
      }
    }
    if (score === 0 && entry.noRegCompact && entry.noRegCompact.includes(pq.compact)) {
      score = entry.noRegCompact.startsWith(pq.compact) ? 5800 : 5450;
    }
  }

  // 9. Multi-token match across name + NIK / NoReg / Kamar / Blok (e.g. "ahmad 5", "budi bawah")
  if (score === 0 && pq.tokens.length >= 1) {
    const combinedCore = `${entry.namaNorm} ${entry.nikCompact} ${entry.noRegCompact} ${entry.kamarNorm} ${entry.blokNorm}`;
    let allTokensInCore = true;
    for (let i = 0; i < pq.tokens.length; i++) {
      if (!combinedCore.includes(pq.tokens[i])) {
        allTokensInCore = false;
        break;
      }
    }
    if (allTokensInCore) {
      // Check if all tokens were actually in namaNorm (non-prefix substring match)
      const allInName = pq.tokens.every((t) => entry.namaNorm.includes(t));
      score = allInName ? 5100 - lengthTieBreaker : 4400 - lengthTieBreaker;
    }
  }

  // 10. Optional extended fields (Alamat, Kejahatan, Surat Penahanan, Kendala BPJS)
  if (score === 0 && includeExtendedFields && entry.extendedNorm) {
    if (pq.norm && entry.extendedNorm.includes(pq.norm)) {
      score = 3800;
    } else if (pq.tokens.length > 1) {
      const combinedAll = `${entry.namaNorm} ${entry.nikCompact} ${entry.noRegCompact} ${entry.kamarNorm} ${entry.blokNorm} ${entry.extendedNorm}`;
      if (pq.tokens.every((t) => combinedAll.includes(t))) {
        score = 3500;
      }
    }
  }

  // 11. Phonetic / single-typo rescue tier (for spelling differences like Muhamad/Muhammad, Achmad/Ahmad, Yusup/Yusuf, Syafi'i/Safii)
  if (score === 0 && pq.tokens.length >= 1 && pq.tokens.every((t) => t.length >= 3)) {
    let phoneticHit = true;
    let usedFuzzyEdit = false;

    for (let qIdx = 0; qIdx < pq.tokens.length; qIdx++) {
      const qt = pq.tokens[qIdx];
      const qPhon = pq.phoneticTokens[qIdx];
      let tokenMatched = false;

      // Exact/prefix normal check first for mixed queries like "muhamad fauzi"
      for (let nIdx = 0; nIdx < entry.namaTokens.length; nIdx++) {
        if (entry.namaTokens[nIdx].startsWith(qt) || entry.namaPhoneticTokens[nIdx].startsWith(qPhon)) {
          tokenMatched = true;
          break;
        }
      }

      // Single-character typo tolerance for tokens >= 4 chars
      if (!tokenMatched && qt.length >= 4) {
        for (let nIdx = 0; nIdx < entry.namaTokens.length; nIdx++) {
          const nt = entry.namaTokens[nIdx];
          const nPhon = entry.namaPhoneticTokens[nIdx];
          if (
            isEditDistanceAtMostOne(qt, nt) ||
            isEditDistanceAtMostOne(qPhon, nPhon) ||
            (nt.length > qt.length && isEditDistanceAtMostOne(qt, nt.slice(0, qt.length)))
          ) {
            tokenMatched = true;
            usedFuzzyEdit = true;
            break;
          }
        }
      }

      if (!tokenMatched) {
        phoneticHit = false;
        break;
      }
    }

    if (phoneticHit) {
      score = (usedFuzzyEdit ? 1700 : 2300) - lengthTieBreaker;
    }
  }

  return score > 0 ? score + activeBonus : 0;
}

/**
 * Search and rank WBP records cleanly and fast using pre-indexed WeakMap entries.
 * Always ranks BEFORE slicing so exact/prefix matches are never hidden behind partial matches.
 */
export function searchWbpList(
  wbpList: WbpItem[],
  query: string,
  options: WbpSearchOptions = {}
): WbpItem[] {
  const pq = prepareSearchQuery(query);
  if (!pq.norm && !pq.compact) return [];

  const indexed = getIndexedWbpList(wbpList);
  const includeExtended = Boolean(options.includeExtendedFields);
  const scored: { wbp: WbpItem; score: number }[] = [];

  for (let i = 0; i < indexed.length; i++) {
    const entry = indexed[i];
    const score = scoreIndexedWbp(entry, pq, includeExtended);
    if (score > 0) {
      scored.push({ wbp: entry.wbp, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.wbp.nama.localeCompare(b.wbp.nama, 'id');
  });

  const limit = options.limit && options.limit > 0 ? options.limit : scored.length;
  const count = Math.min(limit, scored.length);
  const result = new Array<WbpItem>(count);
  for (let i = 0; i < count; i++) {
    result[i] = scored[i].wbp;
  }
  return result;
}
