/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WbpItem } from '../types';
import {
  detectSentenceDurationHeaders,
  normalizeSentenceDuration,
  resolveRowSentenceDuration,
} from './sentenceDurationUtils';

export type WbpImportGroupId = 'identitas' | 'lokasi' | 'perkara' | 'bpjs';

export type WbpImportFieldKey =
  | 'nik'
  | 'no_reg_instansi'
  | 'nama'
  | 'jenis_kelamin'
  | 'tempat_lahir'
  | 'tanggal_lahir'
  | 'alamat'
  | 'nama_ayah'
  | 'nama_ibu'
  | 'pekerjaan'
  | 'kamar'
  | 'kamar_sidb'
  | 'lokasi_sel'
  | 'kategori'
  | 'jenis_kejahatan'
  | 'lama_pidana'
  | 'tanggal_masuk'
  | 'tgl_ekspirasi'
  | 'tgl_surat_penahanan'
  | 'nomor_surat_penahanan'
  | 'status_data'
  | 'batch_bpjs'
  | 'status_skrining'
  | 'kendala_bpjs'
  | 'dasar_pbi'
  | 'catatan_penggabungan';

export interface WbpImportGroupDef {
  id: WbpImportGroupId;
  label: string;
  description: string;
}

export interface WbpImportColumnDef {
  key: WbpImportFieldKey;
  label: string;
  group: WbpImportGroupId;
  aliases: string[];
  isDate?: boolean;
}

export const WBP_IMPORT_GROUPS: WbpImportGroupDef[] = [
  {
    id: 'identitas',
    label: 'Identitas & Alamat',
    description: 'NIK, No Reg, Nama, TTL, Jenis Kelamin, Alamat, Orang Tua, Pekerjaan',
  },
  {
    id: 'lokasi',
    label: 'Lokasi Blok & Kamar',
    description: 'Kamar Hunian, Kamar SIDB, Lokasi Sel (Blok dihitung otomatis)',
  },
  {
    id: 'perkara',
    label: 'Perkara & Ekspirasi',
    description: 'Kategori, Jenis Kejahatan, Lama Pidana, Tgl Masuk & Ekspirasi',
  },
  {
    id: 'bpjs',
    label: 'Status BPJS & Admin',
    description: 'Status Data, Batch BPJS, Skrining, Kendala, Dasar PBI, Catatan',
  },
];

export const WBP_IMPORT_COLUMNS: WbpImportColumnDef[] = [
  {
    key: 'nik',
    label: 'NIK',
    group: 'identitas',
    aliases: ['nik', 'no ktp', 'ktp', 'nomor induk kependudukan'],
  },
  {
    key: 'no_reg_instansi',
    label: 'No Reg Instansi',
    group: 'identitas',
    aliases: ['no reg instansi', 'no_reg_instansi', 'no registrasi', 'no reg', 'noreg'],
  },
  {
    key: 'nama',
    label: 'Nama Lengkap',
    group: 'identitas',
    aliases: ['nama', 'nama lengkap', 'nama wbp', 'nama warga binaan'],
  },
  {
    key: 'jenis_kelamin',
    label: 'Jenis Kelamin',
    group: 'identitas',
    aliases: ['jenis kelamin', 'jenis_kelamin', 'kelamin', 'gender', 'jk'],
  },
  {
    key: 'tempat_lahir',
    label: 'Tempat Lahir',
    group: 'identitas',
    aliases: ['tempat lahir', 'tempat_lahir', 'tmp lahir'],
  },
  {
    key: 'tanggal_lahir',
    label: 'Tanggal Lahir',
    group: 'identitas',
    aliases: ['tanggal lahir', 'tanggal_lahir', 'tgl lahir'],
    isDate: true,
  },
  {
    key: 'alamat',
    label: 'Alamat',
    group: 'identitas',
    aliases: ['alamat', 'alamat asal', 'domisili', 'alamat lengkap'],
  },
  {
    key: 'nama_ayah',
    label: 'Nama Ayah',
    group: 'identitas',
    aliases: ['nama ayah', 'nama_ayah', 'ayah'],
  },
  {
    key: 'nama_ibu',
    label: 'Nama Ibu',
    group: 'identitas',
    aliases: ['nama ibu', 'nama_ibu', 'ibu'],
  },
  {
    key: 'pekerjaan',
    label: 'Pekerjaan',
    group: 'identitas',
    aliases: ['pekerjaan'],
  },
  {
    key: 'kamar',
    label: 'Kamar Aktif',
    group: 'lokasi',
    aliases: ['kamar', 'kamar hunian', 'kamar aktif'],
  },
  {
    key: 'kamar_sidb',
    label: 'Kamar Asli (SIDB)',
    group: 'lokasi',
    aliases: ['kamar asli (data sidb)', 'kamar sidb', 'kamar_sidb', 'kamar asli'],
  },
  {
    key: 'lokasi_sel',
    label: 'Lokasi Sel',
    group: 'lokasi',
    aliases: ['lokasi sel', 'lokasi_sel'],
  },
  {
    key: 'kategori',
    label: 'Kategori (Napi/Tahanan)',
    group: 'perkara',
    aliases: ['kategori', 'status warga binaan'],
  },
  {
    key: 'jenis_kejahatan',
    label: 'Jenis Kejahatan',
    group: 'perkara',
    aliases: ['jenis kejahatan', 'jenis_kejahatan', 'kejahatan', 'tindak pidana', 'pasal'],
  },
  {
    key: 'lama_pidana',
    label: 'Lama Pidana',
    group: 'perkara',
    aliases: ['lama pidana', 'lama_pidana', 'vonis'],
  },
  {
    key: 'tanggal_masuk',
    label: 'Tanggal Masuk',
    group: 'perkara',
    aliases: ['tanggal masuk', 'tanggal_masuk', 'tgl masuk'],
    isDate: true,
  },
  {
    key: 'tgl_ekspirasi',
    label: 'Tanggal Ekspirasi',
    group: 'perkara',
    aliases: ['tgl ekspirasi', 'tgl_ekspirasi', 'tanggal ekspirasi', 'ekspirasi', 'tgl bebas'],
    isDate: true,
  },
  {
    key: 'tgl_surat_penahanan',
    label: 'Tgl Surat Penahanan',
    group: 'perkara',
    aliases: ['tgl surat penahanan', 'tgl_surat_penahanan', 'tanggal surat penahanan'],
    isDate: true,
  },
  {
    key: 'nomor_surat_penahanan',
    label: 'No Surat Penahanan',
    group: 'perkara',
    aliases: ['nomor surat penahanan', 'nomor_surat_penahanan', 'no surat penahanan'],
  },
  {
    key: 'status_data',
    label: 'Status Data',
    group: 'bpjs',
    aliases: ['status data', 'status_data'],
  },
  {
    key: 'batch_bpjs',
    label: 'Batch Faskes BPJS',
    group: 'bpjs',
    aliases: ['batch pengalihan faskes bpjs', 'batch bpjs', 'batch_bpjs', 'batch'],
  },
  {
    key: 'status_skrining',
    label: 'Status Skrining',
    group: 'bpjs',
    aliases: ['status skrining', 'status_skrining'],
  },
  {
    key: 'kendala_bpjs',
    label: 'Kendala / Catatan BPJS',
    group: 'bpjs',
    aliases: ['kendala / catatan bpjs', 'kendala bpjs', 'kendala_bpjs'],
  },
  {
    key: 'dasar_pbi',
    label: 'Dasar Pendaftaran PBI',
    group: 'bpjs',
    aliases: ['dasar pendaftaran pbi', 'dasar pbi', 'dasar_pbi'],
  },
  {
    key: 'catatan_penggabungan',
    label: 'Catatan Penggabungan',
    group: 'bpjs',
    aliases: ['catatan penggabungan', 'catatan_penggabungan'],
  },
];

export const WBP_COLUMN_MAP = new Map<WbpImportFieldKey, WbpImportColumnDef>(
  WBP_IMPORT_COLUMNS.map((c) => [c.key, c])
);

export interface DetectedWbpColumn {
  key: WbpImportFieldKey;
  headerName: string | null;
  hasNonEmptyValue: boolean;
  companionHeaders?: {
    tahunHeader?: string;
    bulanHeader?: string;
  };
}

function normalizeHeaderName(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectWbpFileColumns(
  headers: string[],
  rows: Record<string, any>[]
): Record<WbpImportFieldKey, DetectedWbpColumn> {
  const normalizedHeaders = headers.map((h) => ({
    raw: h,
    norm: normalizeHeaderName(h),
  }));

  const result = {} as Record<WbpImportFieldKey, DetectedWbpColumn>;

  for (const col of WBP_IMPORT_COLUMNS) {
    let matchedHeader: string | null = null;
    for (const alias of col.aliases) {
      const exact = normalizedHeaders.find((h) => h.norm === alias);
      if (exact) {
        matchedHeader = exact.raw;
        break;
      }
    }
    if (!matchedHeader) {
      for (const alias of col.aliases) {
        if (alias.length < 4) continue;
        const partial = normalizedHeaders.find((h) => h.norm.includes(alias));
        if (partial) {
          matchedHeader = partial.raw;
          break;
        }
      }
    }

    let hasNonEmptyValue = false;
    if (matchedHeader) {
      hasNonEmptyValue = rows.some((r) => String(r[matchedHeader!] ?? '').trim() !== '');
    }

    result[col.key] = {
      key: col.key,
      headerName: matchedHeader,
      hasNonEmptyValue,
    };
  }

  // Smartly detect separate Lama Pidana Tahun & Bulan columns without overwriting each other
  const durationHeaders = detectSentenceDurationHeaders(headers);
  if (durationHeaders.tahunHeader || durationHeaders.bulanHeader || durationHeaders.combinedHeader) {
    const primaryHeader =
      durationHeaders.combinedHeader || durationHeaders.tahunHeader || durationHeaders.bulanHeader;
    const activeHeaders = [
      durationHeaders.combinedHeader,
      durationHeaders.tahunHeader,
      durationHeaders.bulanHeader,
    ].filter(Boolean);
    const hasAnyValue = rows.some((r) =>
      activeHeaders.some((hdr) => String(r[hdr] ?? '').trim() !== '')
    );
    result.lama_pidana = {
      key: 'lama_pidana',
      headerName: primaryHeader || null,
      hasNonEmptyValue: hasAnyValue,
      companionHeaders: {
        tahunHeader: durationHeaders.tahunHeader || undefined,
        bulanHeader: durationHeaders.bulanHeader || undefined,
      },
    };
  }

  // Fallback: if file has "Kamar" without "Kamar asli (data SIDB)", don't mark kamar_sidb as present
  return result;
}

export function normalizeNik(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s || s === '-' || s === '0') return '';
  const digits = s.replace(/\D/g, '');
  return digits.length >= 6 ? digits : s.toLowerCase();
}

export function normalizePersonName(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[.,'"`]/g, ' ')
    .replace(/\b(bin|binti|alm|h|hj)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeAddressText(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/\bjl\.?\b/g, 'jalan')
    .replace(/\bdsn\.?\b/g, 'dusun')
    .replace(/\bds\.?\b/g, 'desa')
    .replace(/\bkel\.?\b/g, 'kelurahan')
    .replace(/\bkec\.?\b/g, 'kecamatan')
    .replace(/\bkab\.?\b/g, 'kabupaten')
    .replace(/[.,/#\-'"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenJaccard(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const setA = new Set(a.split(' ').filter((t) => t.length >= 2));
  const setB = new Set(b.split(' ').filter((t) => t.length >= 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

function levenshteinSimilarity(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;

  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return 1 - dp[b.length] / maxLen;
}

export function computeNameSimilarity(aRaw: unknown, bRaw: unknown): number {
  const a = normalizePersonName(aRaw);
  const b = normalizePersonName(bRaw);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const lev = levenshteinSimilarity(a, b);
  const tok = tokenJaccard(a, b);
  return Math.max(lev, tok * 0.95);
}

export function computeAddressSimilarity(aRaw: unknown, bRaw: unknown): number {
  const a = normalizeAddressText(aRaw);
  const b = normalizeAddressText(bRaw);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.9;
  return tokenJaccard(a, b);
}

export type WbpRowMatchStatus = 'exact' | 'review' | 'new';

export interface WbpMatchCandidate {
  wbp: WbpItem;
  score: number;
  reason: string;
}

export interface WbpRowMatchAnalysis {
  rowIndex: number;
  fileNik: string;
  fileNoReg: string;
  fileNama: string;
  fileAlamat: string;
  status: WbpRowMatchStatus;
  suggestedWbp: WbpItem | null;
  reason: string;
  candidates: WbpMatchCandidate[];
}

export interface WbpRowMatchOverride {
  action: 'matched' | 'new' | 'skip';
  targetWbpId?: string;
}

export function analyzeWbpRowMatch(
  rowIndex: number,
  row: Record<string, any>,
  detected: Record<WbpImportFieldKey, DetectedWbpColumn>,
  existingList: WbpItem[]
): WbpRowMatchAnalysis {
  const getRaw = (key: WbpImportFieldKey): string => {
    const header = detected[key]?.headerName;
    if (!header) return '';
    return String(row[header] ?? '').trim();
  };

  const fileNikRaw = getRaw('nik');
  const fileNoReg = getRaw('no_reg_instansi');
  const fileNama = getRaw('nama');
  const fileAlamat = getRaw('alamat');

  const normFileNik = normalizeNik(fileNikRaw);
  const normFileNoReg = fileNoReg.trim().toLowerCase();

  const scored: WbpMatchCandidate[] = [];

  for (const w of existingList) {
    const normDbNik = normalizeNik(w.nik);
    const normDbNoReg = (w.no_reg_instansi || '').trim().toLowerCase();
    const nikExact = Boolean(normFileNik && normDbNik && normFileNik === normDbNik);
    const nikConflict = Boolean(normFileNik && normDbNik && normFileNik !== normDbNik);
    const noRegExact = Boolean(normFileNoReg && normDbNoReg && normFileNoReg === normDbNoReg);
    const nameSim = computeNameSimilarity(fileNama, w.nama);
    const addrSim = computeAddressSimilarity(fileAlamat, w.alamat);
    const bothHaveAddr = Boolean(normalizeAddressText(fileAlamat) && normalizeAddressText(w.alamat));

    let score = 0;
    const reasons: string[] = [];

    if (nikExact) {
      score += 60;
      reasons.push('NIK identik');
    } else if (nikConflict) {
      reasons.push('NIK berbeda');
    }

    if (noRegExact) {
      score += 25;
      reasons.push('No Reg sama');
    }

    if (nameSim >= 0.99) {
      score += 45;
      reasons.push('Nama identik');
    } else if (nameSim >= 0.8) {
      score += 32;
      reasons.push('Nama sangat mirip (ejaan koreksi)');
    } else if (nameSim >= 0.62) {
      score += 18;
      reasons.push('Nama mirip sebagian');
    }

    if (bothHaveAddr) {
      if (addrSim >= 0.65) {
        score += 25;
        reasons.push('Alamat cocok');
      } else if (addrSim >= 0.35) {
        score += 12;
        reasons.push('Alamat mirip');
      } else if (nameSim >= 0.8 && !nikExact) {
        score -= 12;
        reasons.push('Alamat berbeda');
      }
    }

    if (score >= 42 || nikExact || noRegExact || nameSim >= 0.78) {
      scored.push({
        wbp: w,
        score,
        reason: reasons.join(' · '),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0] || null;

  if (!top) {
    return {
      rowIndex,
      fileNik: fileNikRaw,
      fileNoReg,
      fileNama,
      fileAlamat,
      status: 'new',
      suggestedWbp: null,
      reason: 'Tidak ditemukan kecocokan NIK, Nama, maupun Alamat di sistem',
      candidates: [],
    };
  }

  const w = top.wbp;
  const normDbNik = normalizeNik(w.nik);
  const nikExact = Boolean(normFileNik && normDbNik && normFileNik === normDbNik);
  const nikDifferent = Boolean(normFileNik && normDbNik && normFileNik !== normDbNik);
  const noRegExact = Boolean(
    normFileNoReg && (w.no_reg_instansi || '').trim().toLowerCase() === normFileNoReg
  );
  const nameSim = computeNameSimilarity(fileNama, w.nama);
  const addrSim = computeAddressSimilarity(fileAlamat, w.alamat);
  const bothHaveAddr = Boolean(normalizeAddressText(fileAlamat) && normalizeAddressText(w.alamat));

  // Classify exact vs needs-review
  let status: WbpRowMatchStatus = 'review';
  let reason = top.reason;

  if (nikExact && nameSim >= 0.95) {
    status = 'exact';
    reason = 'NIK & Nama cocok persis';
  } else if (nikExact && nameSim >= 0.8 && (!bothHaveAddr || addrSim >= 0.35)) {
    status = 'exact';
    reason = 'NIK cocok & Nama sesuai';
  } else if (!nikDifferent && nameSim >= 0.98 && (!bothHaveAddr || addrSim >= 0.45)) {
    status = 'exact';
    reason = bothHaveAddr ? 'Nama identik & Alamat sesuai' : 'Nama identik (NIK tidak bertentangan)';
  } else if (nikExact && nameSim < 0.8) {
    status = 'review';
    reason = 'NIK sama, tetapi Nama di file berbeda (periksa koreksi nama)';
  } else if (nikDifferent && nameSim >= 0.75) {
    status = 'review';
    reason =
      bothHaveAddr && addrSim >= 0.45
        ? 'Nama & Alamat cocok, tetapi NIK berbeda (kemungkinan perbaikan NIK)'
        : 'Nama mirip, tetapi NIK berbeda (pastikan apakah koreksi NIK atau orang lain)';
  } else if (nameSim >= 0.8 && bothHaveAddr && addrSim < 0.35) {
    status = 'review';
    reason = 'Nama sama/mirip, tetapi Alamat berbeda (pastikan bukan dua orang berbeda)';
  } else if (top.score >= 42 || nikExact || noRegExact || nameSim >= 0.78) {
    status = 'review';
  } else {
    status = 'new';
  }

  return {
    rowIndex,
    fileNik: fileNikRaw,
    fileNoReg,
    fileNama,
    fileAlamat,
    status,
    suggestedWbp: status === 'new' ? null : w,
    reason,
    candidates: scored.slice(0, 5),
  };
}

export interface WbpFieldConflict {
  key: string; // `${rowIndex}::${field}`
  rowIndex: number;
  targetWbpId: string;
  wbpNama: string;
  wbpNik: string;
  field: WbpImportFieldKey;
  fieldLabel: string;
  appValue: string;
  fileValue: string;
}

export interface WbpAutoFillChange {
  rowIndex: number;
  targetWbpId: string;
  wbpNama: string;
  field: WbpImportFieldKey;
  fieldLabel: string;
  fileValue: string;
}

export interface WbpSelectiveMergePlan {
  newItems: WbpItem[];
  updatedItems: WbpItem[];
  autoFills: WbpAutoFillChange[];
  conflicts: WbpFieldConflict[];
  selectedOverwriteCount: number;
  skippedRowsCount: number;
  unchangedMatchedCount: number;
}

export function extractNormalizedWbpFieldValue(
  row: Record<string, any>,
  detected: Record<WbpImportFieldKey, DetectedWbpColumn>,
  field: WbpImportFieldKey,
  normalizeDateFn?: (raw: string) => string
): string {
  if (field === 'lama_pidana') {
    const det = detected.lama_pidana;
    const resolved = resolveRowSentenceDuration(
      row,
      {
        combinedCol:
          det?.companionHeaders?.tahunHeader || det?.companionHeaders?.bulanHeader
            ? undefined
            : det?.headerName || undefined,
        tahunCol: det?.companionHeaders?.tahunHeader,
        bulanCol: det?.companionHeaders?.bulanHeader,
      },
      ''
    );
    return resolved.value;
  }

  const header = detected[field]?.headerName;
  if (!header) return '';
  let val = String(row[header] ?? '').trim();
  if (!val) return '';

  const colDef = WBP_COLUMN_MAP.get(field);
  if (colDef?.isDate && normalizeDateFn) {
    val = normalizeDateFn(val);
  }
  if (field === 'jenis_kelamin') {
    const low = val.toLowerCase();
    if (low === 'p' || low.includes('perempuan') || low.includes('wanita')) return 'Perempuan';
    if (low === 'l' || low.includes('laki') || low.includes('pria')) return 'Laki-laki';
  }
  return val;
}

export function computeWbpSelectiveMergePlan(params: {
  rows: Record<string, any>[];
  analyses: WbpRowMatchAnalysis[];
  detected: Record<WbpImportFieldKey, DetectedWbpColumn>;
  selectedColumns: Set<WbpImportFieldKey>;
  existingList: WbpItem[];
  rowOverrides: Record<number, WbpRowMatchOverride>;
  overwriteDecisions: Record<string, boolean>;
  determineBlokFn: (room: string) => string;
  normalizeDateFn?: (raw: string) => string;
}): WbpSelectiveMergePlan {
  const {
    rows,
    analyses,
    detected,
    selectedColumns,
    existingList,
    rowOverrides,
    overwriteDecisions,
    determineBlokFn,
    normalizeDateFn,
  } = params;

  const existingById = new Map<string, WbpItem>(existingList.map((w) => [w.id, w]));
  const nowIso = new Date().toISOString();
  let nextNo = existingList.length > 0 ? Math.max(...existingList.map((w) => Number(w.no) || 0)) + 1 : 1;

  const newItems: WbpItem[] = [];
  const updatedMap = new Map<string, WbpItem>();
  const autoFills: WbpAutoFillChange[] = [];
  const conflicts: WbpFieldConflict[] = [];
  let selectedOverwriteCount = 0;
  let skippedRowsCount = 0;
  let unchangedMatchedCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const analysis = analyses[i];
    const override = rowOverrides[i];

    if (override?.action === 'skip') {
      skippedRowsCount += 1;
      continue;
    }

    let resolvedAction: 'matched' | 'new' = 'new';
    let targetWbp: WbpItem | undefined;

    if (override?.action === 'new') {
      resolvedAction = 'new';
    } else if (override?.action === 'matched' && override.targetWbpId) {
      targetWbp = existingById.get(override.targetWbpId);
      resolvedAction = targetWbp ? 'matched' : 'new';
    } else if (analysis?.status === 'exact' && analysis.suggestedWbp) {
      targetWbp = existingById.get(analysis.suggestedWbp.id) || analysis.suggestedWbp;
      resolvedAction = 'matched';
    } else if (analysis?.status === 'review' && analysis.suggestedWbp) {
      // Review rows default to matched to suggested candidate unless user switches to new/skip
      targetWbp = existingById.get(analysis.suggestedWbp.id) || analysis.suggestedWbp;
      resolvedAction = 'matched';
    }

    if (resolvedAction === 'matched' && targetWbp) {
      const baseRecord: WbpItem = updatedMap.get(targetWbp.id) || { ...targetWbp };
      let hasAnyChange = false;

      for (const field of selectedColumns) {
        const fileVal = extractNormalizedWbpFieldValue(row, detected, field, normalizeDateFn);
        if (!fileVal || fileVal === '-') continue;

        const appRaw = (baseRecord as any)[field];
        const rawAppStr = appRaw === null || appRaw === undefined ? '' : String(appRaw).trim();
        const appVal =
          field === 'lama_pidana'
            ? normalizeSentenceDuration(rawAppStr)
            : rawAppStr === '-'
              ? ''
              : rawAppStr;
        const colLabel = WBP_COLUMN_MAP.get(field)?.label || field;

        if (!appVal) {
          // Blank in DB -> Auto-Fill
          (baseRecord as any)[field] = fileVal;
          hasAnyChange = true;
          autoFills.push({
            rowIndex: i,
            targetWbpId: baseRecord.id,
            wbpNama: baseRecord.nama,
            field,
            fieldLabel: colLabel,
            fileValue: fileVal,
          });
        } else {
          const normSame =
            field === 'nik'
              ? normalizeNik(appVal) === normalizeNik(fileVal)
              : field === 'nama'
                ? appVal.toLowerCase() === fileVal.toLowerCase()
                : appVal === fileVal;

          if (!normSame) {
            const conflictKey = `${i}::${field}`;
            const approved = Boolean(overwriteDecisions[conflictKey]);
            conflicts.push({
              key: conflictKey,
              rowIndex: i,
              targetWbpId: baseRecord.id,
              wbpNama: baseRecord.nama,
              wbpNik: baseRecord.nik || '-',
              field,
              fieldLabel: colLabel,
              appValue: appVal,
              fileValue: fileVal,
            });
            if (approved) {
              (baseRecord as any)[field] = fileVal;
              hasAnyChange = true;
              selectedOverwriteCount += 1;
            }
          }
        }
      }

      if (hasAnyChange) {
        const room = (baseRecord.kamar || baseRecord.kamar_sidb || '').trim();
        baseRecord.kamar = room;
        baseRecord.blok = determineBlokFn(room);
        baseRecord.sumber_update = 'Impor Selektif';
        baseRecord.terakhir_diperbarui = nowIso;
        updatedMap.set(baseRecord.id, baseRecord);
      } else {
        unchangedMatchedCount += 1;
      }
    } else {
      // Create new WBP using only selected columns
      const namaVal =
        (selectedColumns.has('nama')
          ? extractNormalizedWbpFieldValue(row, detected, 'nama', normalizeDateFn)
          : '') || analysis?.fileNama;
      if (!namaVal) {
        skippedRowsCount += 1;
        continue;
      }

      const pickSelected = (field: WbpImportFieldKey, fallback = ''): string => {
        if (!selectedColumns.has(field)) return fallback;
        return extractNormalizedWbpFieldValue(row, detected, field, normalizeDateFn) || fallback;
      };

      const kamar = pickSelected('kamar');
      const kamarSidb = pickSelected('kamar_sidb') || kamar;
      const effectiveRoom = (kamar || kamarSidb).trim();
      const jenisKelaminRaw = pickSelected('jenis_kelamin', 'Laki-laki');

      const created: WbpItem = {
        id: `wbp-imp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        no: nextNo++,
        nik: pickSelected('nik'),
        no_reg_instansi: pickSelected('no_reg_instansi'),
        nama: namaVal,
        jenis_kelamin: jenisKelaminRaw === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
        tempat_lahir: pickSelected('tempat_lahir'),
        tanggal_lahir: pickSelected('tanggal_lahir'),
        alamat: pickSelected('alamat'),
        nama_ayah: pickSelected('nama_ayah'),
        nama_ibu: pickSelected('nama_ibu'),
        pekerjaan: pickSelected('pekerjaan'),
        jenis_kejahatan: pickSelected('jenis_kejahatan'),
        kategori: pickSelected('kategori', 'Narapidana'),
        lama_pidana: pickSelected('lama_pidana'),
        tanggal_masuk: pickSelected('tanggal_masuk'),
        tgl_ekspirasi: pickSelected('tgl_ekspirasi'),
        blok: determineBlokFn(effectiveRoom),
        kamar: effectiveRoom,
        kamar_sidb: kamarSidb,
        lokasi_sel: pickSelected('lokasi_sel'),
        tgl_surat_penahanan: pickSelected('tgl_surat_penahanan'),
        nomor_surat_penahanan: pickSelected('nomor_surat_penahanan'),
        status_data: pickSelected('status_data', 'Aktif'),
        batch_bpjs: pickSelected('batch_bpjs', 'Belum masuk batch'),
        status_skrining: pickSelected('status_skrining'),
        kendala_bpjs: pickSelected('kendala_bpjs'),
        dasar_pbi: pickSelected('dasar_pbi'),
        catatan_penggabungan: pickSelected('catatan_penggabungan'),
        sumber_update: 'Impor Selektif',
        dibuat_pada: nowIso,
        terakhir_diperbarui: nowIso,
      };
      newItems.push(created);
    }
  }

  return {
    newItems,
    updatedItems: Array.from(updatedMap.values()),
    autoFills,
    conflicts,
    selectedOverwriteCount,
    skippedRowsCount,
    unchangedMatchedCount,
  };
}
