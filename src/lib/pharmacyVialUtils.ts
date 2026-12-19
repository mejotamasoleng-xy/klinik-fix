/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export function roundQty(val: number, decimals = 6): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round((num + Number.EPSILON * Math.sign(num)) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function roundMl(val: number): number {
  return roundQty(val, 2);
}

export function formatDecimalId(val: number, maxDecimals = 2): string {
  const safe = roundQty(val, maxDecimals);
  return safe.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

export function isInfusOrFluidObat(params?: {
  nama?: string | null;
  kekuatan?: string | null;
} | null): boolean {
  if (!params) return false;
  const full = `${params.nama ?? ''} ${params.kekuatan ?? ''}`.toLowerCase();
  return full.includes('infus');
}

/**
 * Mengekstrak kapasitas volume per vial (ml) dari teks kekuatan atau nama obat,
 * misalnya "500 mg / 10 ml" -> 10, "150 mg / 15 ml" -> 15, "2,5 ml" -> 2.5.
 */
export function parseVialMlFromStrength(
  kekuatan?: string | null,
  nama?: string | null
): number {
  const extractFrom = (raw?: string | null): number => {
    const text = String(raw ?? '').trim();
    if (!text) return 0;
    const regex = /(\d+(?:[.,]\d+)?)\s*ml\b/gi;
    let match: RegExpExecArray | null;
    let lastValid = 0;
    while ((match = regex.exec(text)) !== null) {
      const normalized = match[1].replace(',', '.');
      const parsed = Number(normalized);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 2000) {
        lastValid = roundMl(parsed);
      }
    }
    return lastValid;
  };

  return extractFrom(kekuatan) || extractFrom(nama);
}

/**
 * Menentukan apakah obat termasuk kandidat pemakaian suntik per ml:
 * semua sediaan vial (kecuali cairan infus) atau obat yang eksplisit disetel ke mode 'suntik'.
 */
export function isVialSuntikCandidate(params?: {
  nama?: string | null;
  kekuatan?: string | null;
  mode_pemakaian?: string | null;
  modePemakaian?: string | null;
  satuan_terkecil?: string | null;
  satuanTerkecil?: string | null;
} | null): boolean {
  if (!params) return false;
  const unit = String(params.satuan_terkecil ?? params.satuanTerkecil ?? '').trim().toLowerCase();
  if (unit === 'ml') return false;
  const mode = params.mode_pemakaian ?? params.modePemakaian;
  if (mode === 'suntik') return true;
  if (mode === 'tetes' || mode === 'oles') return false;
  if (unit === 'vial' && !isInfusOrFluidObat(params)) return true;
  return false;
}

/**
 * Mengambil kapasitas isi per 1 vial/kemasan (ml): memprioritaskan isi_per_vial_ml eksplisit,
 * lalu fallback otomatis membaca angka ml dari kekuatan obat untuk kandidat vial suntik.
 */
export function resolveEffectiveVialMl(params?: {
  nama?: string | null;
  kekuatan?: string | null;
  isi_per_vial_ml?: number | null;
  isiPerVialMl?: number | null;
  mode_pemakaian?: string | null;
  modePemakaian?: string | null;
  satuan_terkecil?: string | null;
  satuanTerkecil?: string | null;
} | null): number {
  if (!params) return 0;
  const unit = String(params.satuan_terkecil ?? params.satuanTerkecil ?? '').trim().toLowerCase();
  if (unit === 'ml') return 0;
  const explicit = Number(params.isi_per_vial_ml ?? params.isiPerVialMl ?? 0);
  if (Number.isFinite(explicit) && explicit > 0) {
    return roundMl(explicit);
  }
  if (isVialSuntikCandidate(params)) {
    return parseVialMlFromStrength(params.kekuatan, params.nama);
  }
  return 0;
}

export function isSuntikVialConfig(params?: {
  nama?: string | null;
  kekuatan?: string | null;
  mode_pemakaian?: string | null;
  modePemakaian?: string | null;
  isi_per_vial_ml?: number | null;
  isiPerVialMl?: number | null;
  satuan_terkecil?: string | null;
  satuanTerkecil?: string | null;
} | null): boolean {
  if (!params) return false;
  const candidate = isVialSuntikCandidate(params);
  if (!candidate) return false;
  const ml = resolveEffectiveVialMl(params);
  return Number.isFinite(ml) && ml > 0;
}

/**
 * Mengonversi jumlah pemberian resep (mis. 1.5 ml atau 1 vial) menjadi potongan stok
 * dalam satuan dasar Master Obat (mis. 0.15 vial atau 1 vial).
 */
export function convertResepQtyToBaseStock(params: {
  jumlahDiberikan: number;
  satuanPemberian?: string | null;
  potongStok?: boolean | null;
  isiPerVialMl?: number | null;
  satuanTerkecil?: string | null;
}): number {
  if (params.potongStok === false) return 0;
  const qty = Number(params.jumlahDiberikan);
  if (!Number.isFinite(qty) || qty <= 0) return 0;

  const givenUnit = String(params.satuanPemberian || '').trim().toLowerCase();
  const baseUnit = String(params.satuanTerkecil || '').trim().toLowerCase();
  const vialMl = Number(params.isiPerVialMl ?? 0);

  if (givenUnit === 'ml' && Number.isFinite(vialMl) && vialMl > 0 && baseUnit !== 'ml') {
    return roundQty(qty / vialMl, 6);
  }
  return roundQty(qty, 6);
}

/**
 * Memformat saldo/jumlah vial pecahan ke format campuran "X vial Y ml" (opsional dengan
 * konversi kotak jika isiPerKotak > 1 dan total dalam kurung).
 */
export function formatVialDanMl(
  totalVial: number,
  isiPerVialMl: number,
  unitLabel = 'vial',
  opts?: {
    includeBracketTotalMl?: boolean;
    includeKotak?: boolean;
    isiPerKotak?: number;
  }
): string {
  const cleanUnit = (unitLabel || 'vial').trim() || 'vial';
  const vialMl = roundMl(Number(isiPerVialMl) || 0);
  const safeTotal = roundQty(Number(totalVial) || 0, 6);

  if (vialMl <= 0) {
    return `${formatDecimalId(safeTotal, 2)} ${cleanUnit}`;
  }
  if (Math.abs(safeTotal) < 1e-6) {
    return `0 ${cleanUnit}`;
  }

  const isNegative = safeTotal < 0;
  const absVial = Math.abs(safeTotal);
  const totalMl = roundMl(absVial * vialMl);
  const totalMlRounded = totalMl;
  let wholeVials = Math.floor((totalMl + 1e-4) / vialMl);
  let remMl = roundMl(totalMl - wholeVials * vialMl);
  if (remMl >= vialMl - 1e-4) {
    wholeVials += 1;
    remMl = 0;
  }

  const parts: string[] = [];
  const kotakSize = Math.round(Number(opts?.isiPerKotak) || 0);
  let remainingVials = wholeVials;

  if (opts?.includeKotak && kotakSize > 1 && remainingVials >= kotakSize) {
    const kotak = Math.floor(remainingVials / kotakSize);
    if (kotak > 0) {
      parts.push(`${kotak.toLocaleString('id-ID')} kotak`);
      remainingVials = remainingVials % kotakSize;
    }
  }

  if (remainingVials > 0) {
    parts.push(`${remainingVials.toLocaleString('id-ID')} ${cleanUnit}`);
  }
  if (remMl > 0) {
    parts.push(`${formatDecimalId(remMl, 2)} ml`);
  }
  if (parts.length === 0) {
    parts.push(`0 ${cleanUnit}`);
  }

  const prefix = isNegative ? '-' : '';
  const mainText = `${prefix}${parts.join(' ')}`;

  if (opts?.includeBracketTotalMl && (wholeVials > 0 || parts.length > 1)) {
    return `${mainText} (${prefix}${formatDecimalId(totalMlRounded, 2)} ml)`;
  }

  return mainText;
}

/**
 * Mengonversi input fisik (jumlah vial utuh + sisa ml) menjadi angka stok dalam satuan dasar vial.
 */
export function combineVialAndMlToBase(
  wholeVial: number,
  extraMl: number,
  isiPerVialMl: number
): number {
  const v = Math.max(0, Number(wholeVial) || 0);
  const ml = Math.max(0, Number(extraMl) || 0);
  const cap = Number(isiPerVialMl) || 0;
  if (cap <= 0) return roundQty(v, 6);
  return roundQty(v + ml / cap, 6);
}

/**
 * Memecah stok dasar vial desimal menjadi komponen bilangan bulat vial + sisa ml untuk input form opname.
 */
export function splitBaseVialToParts(
  stokVial: number,
  isiPerVialMl: number
): { wholeVial: number; remMl: number } {
  const safe = Math.max(0, Number(stokVial) || 0);
  const cap = Number(isiPerVialMl) || 0;
  if (cap <= 0) {
    return { wholeVial: Math.floor(safe + 1e-6), remMl: 0 };
  }
  const totalMl = roundMl(safe * cap);
  let wholeVial = Math.floor((totalMl + 1e-4) / cap);
  let remMl = roundMl(totalMl - wholeVial * cap);
  if (remMl >= cap - 1e-4) {
    wholeVial += 1;
    remMl = 0;
  }
  return { wholeVial, remMl };
}
