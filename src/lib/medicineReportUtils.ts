/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CalculatedKunjungan, MasterObatItem, ResepObatItem } from '../types';
import { parseDate } from './storage';
import {
  formatDecimalId,
  formatVialDanMl,
  roundQty,
} from './pharmacyVialUtils';

export type MedicineSummarySortBy = 'name_asc' | 'total_desc' | 'stok_asc';

export interface MedicineSummaryRow {
  no: number;
  obatId: string;
  namaObatLengkap: string;
  satuan: string;
  totalKeluar: number;
  totalKeluarLabel: string;
  sisaStok: number;
  sisaStokLabel: string;
  stokMinimum: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
  aktif: boolean;
}

export interface MedicineDailyRow {
  no: number;
  tanggal: string;
  obatId: string;
  namaObatLengkap: string;
  satuan: string;
  totalKeluar: number;
  totalKeluarLabel: string;
  sisaStok: number;
  sisaStokLabel: string;
  stokMinimum: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
}

/**
 * Format jumlah obat menjadi pecahan kotak/strip/satuan (atau X vial Y ml jika isiPerVialMl > 0)
 * diikuti total dalam tanda kurung.
 */
export function formatKemasanDenganTotal(
  total: number,
  isiPerKotak: number,
  satuan: string,
  isiPerStrip = 0,
  isiPerVialMl = 0
): string {
  const unitLabel = (satuan || 'satuan').trim() || 'satuan';
  const vialMl = Number(isiPerVialMl) || 0;
  if (vialMl > 0 && unitLabel.toLowerCase() !== 'ml') {
    return formatVialDanMl(total, vialMl, unitLabel, {
      includeBracketTotalMl: true,
      includeKotak: isiPerKotak > 1,
      isiPerKotak,
    });
  }

  const numericTotal = roundQty(Number(total) || 0, 4);

  if (numericTotal < 0) {
    return `${formatDecimalId(numericTotal, 2)} ${unitLabel}`;
  }
  if (Math.abs(numericTotal) < 1e-6) {
    return `0 ${unitLabel}`;
  }
  if (Math.abs(numericTotal - Math.round(numericTotal)) > 1e-4) {
    return `${formatDecimalId(numericTotal, 2)} ${unitLabel}`;
  }

  const intTotal = Math.round(numericTotal);
  const kotakSize = Math.round(Number(isiPerKotak) || 0);
  const stripSize = Math.round(Number(isiPerStrip) || 0);

  const hasKotak = kotakSize > 0;
  const hasStrip = stripSize > 1 && (!hasKotak || stripSize < kotakSize);

  let remaining = intTotal;
  const parts: string[] = [];
  let hasContainerUnit = false;

  if (hasKotak) {
    const kotak = Math.floor(remaining / kotakSize);
    if (kotak > 0) {
      parts.push(`${kotak} kotak`);
      remaining = remaining % kotakSize;
      hasContainerUnit = true;
    }
  }

  if (hasStrip && remaining > 0) {
    const strip = Math.floor(remaining / stripSize);
    if (strip > 0) {
      parts.push(`${strip} strip`);
      remaining = remaining % stripSize;
      hasContainerUnit = true;
    }
  }

  if (remaining > 0 || parts.length === 0) {
    parts.push(`${remaining.toLocaleString('id-ID')} ${unitLabel}`);
  }

  if (!hasContainerUnit) {
    return `${intTotal.toLocaleString('id-ID')} ${unitLabel}`;
  }

  return `${parts.join(' ')} (${intTotal.toLocaleString('id-ID')} ${unitLabel})`;
}

export function normalizeObatIdentityKey(nama: string, kekuatan?: string): string {
  return `${nama || ''} ${kekuatan || ''}`
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizeSatuanKey(satuan?: string): string {
  return (satuan || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isClinicUsageUnit(satuan?: string): boolean {
  const norm = normalizeSatuanKey(satuan);
  return norm === 'tetes' || norm === 'oles';
}

export function formatKeluarObatLabel(params: {
  totalKeluar: number;
  isiPerKotak: number;
  satuan: string;
  isiPerStrip?: number;
  isiPerVialMl?: number;
  satuanStok?: string;
}): string {
  const numericTotal = roundQty(Math.max(0, Number(params.totalKeluar) || 0), 4);
  const unit = normalizeSatuanKey(params.satuan) || 'satuan';
  const vialMl = Number(params.isiPerVialMl) || 0;
  const stockUnit = normalizeSatuanKey(params.satuanStok) || 'vial';

  if (unit === 'tetes' || unit === 'oles') {
    if (numericTotal <= 0) return `0 ${unit}`;
    return `${formatDecimalId(numericTotal, 2)} ${unit} (Pemakaian Klinik)`;
  }

  if (vialMl > 0) {
    if (numericTotal <= 0) return `0 ${unit}`;
    if (unit === 'ml' && stockUnit !== 'ml') {
      return formatVialDanMl(numericTotal / vialMl, vialMl, stockUnit, {
        includeBracketTotalMl: true,
        includeKotak: params.isiPerKotak > 1,
        isiPerKotak: params.isiPerKotak,
      });
    }
    if (unit === stockUnit && unit !== 'ml') {
      return formatVialDanMl(numericTotal, vialMl, stockUnit, {
        includeBracketTotalMl: true,
        includeKotak: params.isiPerKotak > 1,
        isiPerKotak: params.isiPerKotak,
      });
    }
  }

  return formatKemasanDenganTotal(
    numericTotal,
    params.isiPerKotak,
    unit,
    params.isiPerStrip ?? 0,
    unit === stockUnit ? vialMl : 0
  );
}

export function formatCombinedKeluarObatLabel(params: {
  unitTotals: Map<string, number>;
  defaultSatuan: string;
  satuanStok: string;
  isiPerKotak: number;
  isiPerStrip?: number;
  isiPerVialMl?: number;
}): string {
  const {
    unitTotals,
    defaultSatuan,
    satuanStok,
    isiPerKotak,
    isiPerStrip = 0,
    isiPerVialMl = 0,
  } = params;
  const normStokUnit = normalizeSatuanKey(satuanStok) || 'satuan';
  const vialMl = Number(isiPerVialMl) || 0;

  // Jika obat vial mempunyai kapasitas ml, gabungkan ml dan vial utuh menjadi format "X vial Y ml"
  if (vialMl > 0 && normStokUnit !== 'ml') {
    let combinedVialEquiv = 0;
    const extraParts: string[] = [];
    for (const [rawUnit, rawQty] of unitTotals.entries()) {
      const qty = roundQty(Math.max(0, Number(rawQty) || 0), 4);
      if (qty <= 0) continue;
      const unit = normalizeSatuanKey(rawUnit) || normStokUnit;
      if (unit === 'ml') {
        combinedVialEquiv = roundQty(combinedVialEquiv + qty / vialMl, 6);
      } else if (unit === normStokUnit) {
        combinedVialEquiv = roundQty(combinedVialEquiv + qty, 6);
      } else if (isClinicUsageUnit(unit)) {
        extraParts.push(`${formatDecimalId(qty, 2)} ${unit} (Pemakaian Klinik)`);
      } else {
        extraParts.push(formatKemasanDenganTotal(qty, 0, unit, 0));
      }
    }

    const parts: string[] = [];
    if (combinedVialEquiv > 1e-6) {
      parts.push(
        formatVialDanMl(combinedVialEquiv, vialMl, normStokUnit, {
          includeBracketTotalMl: true,
          includeKotak: isiPerKotak > 1,
          isiPerKotak,
        })
      );
    }
    parts.push(...extraParts);
    if (parts.length === 0) {
      return `0 ${normStokUnit}`;
    }
    return parts.join(' + ');
  }

  const standardParts: string[] = [];
  const clinicParts: string[] = [];

  for (const [rawUnit, rawQty] of unitTotals.entries()) {
    const qty = roundQty(Math.max(0, Number(rawQty) || 0), 4);
    if (qty <= 0) continue;
    const unit = normalizeSatuanKey(rawUnit) || normStokUnit;
    if (isClinicUsageUnit(unit)) {
      clinicParts.push(`${formatDecimalId(qty, 2)} ${unit} (Pemakaian Klinik)`);
    } else {
      const usePackaging = unit === normStokUnit;
      standardParts.push(
        formatKemasanDenganTotal(
          qty,
          usePackaging ? isiPerKotak : 0,
          unit,
          usePackaging ? isiPerStrip : 0
        )
      );
    }
  }

  const combined = [...standardParts, ...clinicParts];
  if (combined.length === 0) {
    const fallbackUnit = normalizeSatuanKey(defaultSatuan) || normStokUnit;
    return `0 ${fallbackUnit}`;
  }
  return combined.join(' + ');
}

/**
 * Menyusun data Ringkasan per Obat:
 * - Menampilkan seluruh obat aktif dari Master Obat (termasuk yang totalKeluar = 0).
 * - Tetap menyertakan obat yang keluar pada periode terpilih meski status Master-nya non-aktif.
 * - Menggabungkan entri dengan nama + kekuatan identik serta menggabungkan satuan standar & klinik
 *   (contoh: "1 tube + 3 oles (Pemakaian Klinik)") dalam 1 baris agar tidak tampil ganda.
 */
export function buildMedicineSummaryRows(params: {
  masterObatList: MasterObatItem[];
  resepEntries: ResepObatItem[];
  visitMap: Map<string, CalculatedKunjungan>;
  selectedObatIds?: string[];
  sortBy?: MedicineSummarySortBy;
}): MedicineSummaryRow[] {
  const {
    masterObatList,
    resepEntries,
    visitMap,
    selectedObatIds = [],
    sortBy = 'name_asc',
  } = params;

  const selectedSet = selectedObatIds.length > 0 ? new Set(selectedObatIds) : null;
  const masterById = new Map<string, MasterObatItem>();
  const selectedIdentityKeys = new Set<string>();

  for (let i = 0; i < masterObatList.length; i++) {
    const obat = masterObatList[i];
    masterById.set(obat.id, obat);
    if (selectedSet && selectedSet.has(obat.id)) {
      const idKey = normalizeObatIdentityKey(obat.nama, obat.kekuatan);
      if (idKey) selectedIdentityKeys.add(idKey);
    }
  }

  type AccItem = {
    obatId: string;
    namaObat: string;
    kekuatan: string;
    satuanStok: string;
    isiPerKotak: number;
    isiPerStrip: number;
    isiPerVialMl: number;
    unitTotals: Map<string, number>;
    sisaStok: number;
    stokMinimum: number;
    aktif: boolean;
    countedMasterIds: Set<string>;
  };

  const grouped = new Map<string, AccItem>();

  // 1. Seed semua obat aktif di Master Obat (termasuk yang 0 keluar), gabung jika nama+kekuatan identik
  for (let i = 0; i < masterObatList.length; i++) {
    const obat = masterObatList[i];
    if (!obat.aktif) continue;

    const identityKey =
      normalizeObatIdentityKey(obat.nama, obat.kekuatan) || `id:${obat.id}`;

    if (
      selectedSet &&
      !selectedSet.has(obat.id) &&
      !selectedIdentityKeys.has(identityKey)
    ) {
      continue;
    }

    const existing = grouped.get(identityKey);
    if (existing) {
      if (!existing.countedMasterIds.has(obat.id)) {
        existing.countedMasterIds.add(obat.id);
        existing.sisaStok = roundQty(existing.sisaStok + (obat.stok_saat_ini ?? 0), 6);
      }
      if (existing.isiPerVialMl <= 0 && (obat.isi_per_vial_ml ?? 0) > 0) {
        existing.isiPerVialMl = obat.isi_per_vial_ml ?? 0;
      }
      continue;
    }

    grouped.set(identityKey, {
      obatId: obat.id,
      namaObat: obat.nama.trim(),
      kekuatan: (obat.kekuatan || '').trim(),
      satuanStok: normalizeSatuanKey(obat.satuan_terkecil) || 'satuan',
      isiPerKotak: obat.isi_per_kotak || 0,
      isiPerStrip: obat.isi_per_strip ?? 0,
      isiPerVialMl: obat.isi_per_vial_ml ?? 0,
      unitTotals: new Map<string, number>(),
      sisaStok: roundQty(obat.stok_saat_ini ?? 0, 6),
      stokMinimum: obat.stok_minimum ?? 10,
      aktif: true,
      countedMasterIds: new Set([obat.id]),
    });
  }

  // 2. Akumulasi pemakaian obat dari resep pada kunjungan periode aktif
  for (let i = 0; i < resepEntries.length; i++) {
    const r = resepEntries[i];
    if (r.jumlah_diberikan <= 0) continue;
    if (!visitMap.has(r.kunjungan_id)) continue;

    const obat = masterById.get(r.obat_id);
    const namaObat = (obat ? obat.nama : r.nama_obat || 'Obat').trim();
    const kekuatan = (obat ? obat.kekuatan || '' : r.kekuatan || '').trim();
    const identityKey =
      normalizeObatIdentityKey(namaObat, kekuatan) || `id:${r.obat_id}`;

    if (
      selectedSet &&
      !selectedSet.has(r.obat_id) &&
      !selectedIdentityKeys.has(identityKey)
    ) {
      continue;
    }

    const satuanStok =
      normalizeSatuanKey(obat ? obat.satuan_terkecil : r.satuan_terkecil) ||
      normalizeSatuanKey(r.satuan_pemberian) ||
      'satuan';
    const satuanKeluar =
      normalizeSatuanKey(r.satuan_pemberian) || satuanStok;
    const isiPerKotak = obat ? obat.isi_per_kotak || 0 : r.isi_per_kotak || 0;
    const isiPerStrip = obat ? obat.isi_per_strip ?? 0 : r.isi_per_strip ?? 0;
    const isiPerVialMl = obat ? obat.isi_per_vial_ml ?? 0 : r.isi_per_vial_ml ?? 0;

    let item = grouped.get(identityKey);
    if (!item) {
      item = {
        obatId: r.obat_id,
        namaObat,
        kekuatan,
        satuanStok,
        isiPerKotak,
        isiPerStrip,
        isiPerVialMl,
        unitTotals: new Map<string, number>(),
        sisaStok: obat ? roundQty(obat.stok_saat_ini ?? 0, 6) : 0,
        stokMinimum: obat ? obat.stok_minimum ?? 10 : 0,
        aktif: obat ? obat.aktif : false,
        countedMasterIds: new Set(obat ? [obat.id] : []),
      };
      grouped.set(identityKey, item);
    }

    item.unitTotals.set(
      satuanKeluar,
      roundQty((item.unitTotals.get(satuanKeluar) || 0) + r.jumlah_diberikan, 4)
    );
  }

  const list = Array.from(grouped.values()).map((item) => {
    let totalKeluar = 0;
    let firstStandardUnit = '';
    let firstClinicUnit = '';
    for (const [u, qty] of item.unitTotals.entries()) {
      if (qty > 0) {
        if (item.isiPerVialMl > 0 && item.satuanStok !== 'ml') {
          if (u === 'ml') {
            totalKeluar = roundQty(totalKeluar + qty / item.isiPerVialMl, 6);
          } else if (u === item.satuanStok) {
            totalKeluar = roundQty(totalKeluar + qty, 6);
          } else {
            totalKeluar = roundQty(totalKeluar + qty, 4);
          }
        } else {
          totalKeluar = roundQty(totalKeluar + qty, 4);
        }
        if (isClinicUsageUnit(u)) {
          if (!firstClinicUnit) firstClinicUnit = u;
        } else if (!firstStandardUnit) {
          firstStandardUnit = u;
        }
      }
    }
    const primarySatuan = firstStandardUnit || firstClinicUnit || item.satuanStok;
    return {
      ...item,
      totalKeluar,
      primarySatuan,
    };
  });

  list.sort((a, b) => {
    const nameA = `${a.namaObat} ${a.kekuatan}`.trim();
    const nameB = `${b.namaObat} ${b.kekuatan}`.trim();
    if (sortBy === 'total_desc') {
      if (b.totalKeluar !== a.totalKeluar) return b.totalKeluar - a.totalKeluar;
      return nameA.localeCompare(nameB, 'id');
    }
    if (sortBy === 'stok_asc') {
      if (a.sisaStok !== b.sisaStok) return a.sisaStok - b.sisaStok;
      return nameA.localeCompare(nameB, 'id');
    }
    return nameA.localeCompare(nameB, 'id');
  });

  return list.map((item, idx) => {
    const namaObatLengkap = `${item.namaObat} ${item.kekuatan}`.trim();
    return {
      no: idx + 1,
      obatId: item.obatId,
      namaObatLengkap,
      satuan: item.primarySatuan,
      totalKeluar: item.totalKeluar,
      totalKeluarLabel: formatCombinedKeluarObatLabel({
        unitTotals: item.unitTotals,
        defaultSatuan: item.primarySatuan,
        satuanStok: item.satuanStok,
        isiPerKotak: item.isiPerKotak,
        isiPerStrip: item.isiPerStrip,
        isiPerVialMl: item.isiPerVialMl,
      }),
      sisaStok: item.sisaStok,
      sisaStokLabel: formatKemasanDenganTotal(
        item.sisaStok,
        item.isiPerKotak,
        item.satuanStok,
        item.isiPerStrip,
        item.isiPerVialMl
      ),
      stokMinimum: item.stokMinimum,
      isOutOfStock: item.sisaStok <= 0,
      isLowStock: item.sisaStok <= item.stokMinimum,
      aktif: item.aktif,
    };
  });
}

/**
 * Menyusun data Rincian Pengeluaran per Hari dengan kolom ringkas (termasuk Sisa Stok terkini).
 * Tetap dipisahkan per tanggal dan per satuan pemberian (mis. vial/ml/tube/oles klinik).
 */
export function buildMedicineDailyRows(params: {
  masterObatList: MasterObatItem[];
  resepEntries: ResepObatItem[];
  visitMap: Map<string, CalculatedKunjungan>;
  selectedObatIds?: string[];
}): MedicineDailyRow[] {
  const { masterObatList, resepEntries, visitMap, selectedObatIds = [] } = params;
  const selectedSet = selectedObatIds.length > 0 ? new Set(selectedObatIds) : null;

  const masterById = new Map<string, MasterObatItem>();
  const canonicalMasterByIdentity = new Map<string, MasterObatItem>();
  const selectedIdentityKeys = new Set<string>();
  for (let i = 0; i < masterObatList.length; i++) {
    const obat = masterObatList[i];
    masterById.set(obat.id, obat);
    const idKey = normalizeObatIdentityKey(obat.nama, obat.kekuatan);
    if (idKey) {
      const prev = canonicalMasterByIdentity.get(idKey);
      if (!prev || (!prev.aktif && obat.aktif)) {
        canonicalMasterByIdentity.set(idKey, obat);
      }
    }
    if (selectedSet && selectedSet.has(obat.id) && idKey) {
      selectedIdentityKeys.add(idKey);
    }
  }

  const grouped = new Map<
    string,
    {
      tanggal: string;
      dateMs: number;
      obatId: string;
      namaObat: string;
      kekuatan: string;
      satuanKeluar: string;
      satuanStok: string;
      isiPerKotak: number;
      isiPerStrip: number;
      isiPerVialMl: number;
      totalKeluar: number;
      sisaStok: number;
      stokMinimum: number;
    }
  >();

  for (let i = 0; i < resepEntries.length; i++) {
    const r = resepEntries[i];
    if (r.jumlah_diberikan <= 0) continue;
    const visit = visitMap.get(r.kunjungan_id);
    if (!visit) continue;

    const rawObat = masterById.get(r.obat_id);
    const rawNama = (rawObat ? rawObat.nama : r.nama_obat || 'Obat').trim();
    const rawKekuatan = (rawObat ? rawObat.kekuatan || '' : r.kekuatan || '').trim();
    const identityKey =
      normalizeObatIdentityKey(rawNama, rawKekuatan) || `id:${r.obat_id}`;
    const obat = canonicalMasterByIdentity.get(identityKey) ?? rawObat;
    const namaObat = (obat ? obat.nama : rawNama).trim();
    const kekuatan = (obat ? obat.kekuatan || '' : rawKekuatan).trim();

    if (
      selectedSet &&
      !selectedSet.has(r.obat_id) &&
      !selectedIdentityKeys.has(identityKey)
    ) {
      continue;
    }

    const satuanStok =
      normalizeSatuanKey(obat ? obat.satuan_terkecil : r.satuan_terkecil) ||
      normalizeSatuanKey(r.satuan_pemberian) ||
      'satuan';
    const satuanKeluar =
      normalizeSatuanKey(r.satuan_pemberian) || satuanStok;
    const isiPerKotak = obat ? obat.isi_per_kotak || 0 : r.isi_per_kotak || 0;
    const isiPerStrip = obat ? obat.isi_per_strip ?? 0 : r.isi_per_strip ?? 0;
    const isiPerVialMl = obat ? obat.isi_per_vial_ml ?? 0 : r.isi_per_vial_ml ?? 0;

    const key = `${visit.tanggal}___${identityKey}___${satuanKeluar}`;
    let item = grouped.get(key);
    if (!item) {
      const dateObj = parseDate(visit.tanggal);
      item = {
        tanggal: visit.tanggal,
        dateMs: dateObj ? dateObj.getTime() : 0,
        obatId: r.obat_id,
        namaObat,
        kekuatan,
        satuanKeluar,
        satuanStok,
        isiPerKotak,
        isiPerStrip,
        isiPerVialMl,
        totalKeluar: 0,
        sisaStok: obat ? roundQty(obat.stok_saat_ini ?? 0, 6) : 0,
        stokMinimum: obat ? obat.stok_minimum ?? 10 : 0,
      };
      grouped.set(key, item);
    }

    item.totalKeluar = roundQty(item.totalKeluar + r.jumlah_diberikan, 4);
  }

  const list = Array.from(grouped.values()).filter((item) => item.totalKeluar > 0);
  list.sort((a, b) => {
    if (a.dateMs !== b.dateMs) return a.dateMs - b.dateMs;
    const nameCmp = `${a.namaObat} ${a.kekuatan}`.localeCompare(
      `${b.namaObat} ${b.kekuatan}`,
      'id'
    );
    if (nameCmp !== 0) return nameCmp;
    return a.satuanKeluar.localeCompare(b.satuanKeluar, 'id');
  });

  return list.map((item, idx) => ({
    no: idx + 1,
    tanggal: item.tanggal,
    obatId: item.obatId,
    namaObatLengkap: `${item.namaObat} ${item.kekuatan}`.trim(),
    satuan: item.satuanKeluar,
    totalKeluar: item.totalKeluar,
    totalKeluarLabel: formatKeluarObatLabel({
      totalKeluar: item.totalKeluar,
      isiPerKotak: item.isiPerKotak,
      satuan: item.satuanKeluar,
      isiPerStrip: item.isiPerStrip,
      isiPerVialMl: item.isiPerVialMl,
      satuanStok: item.satuanStok,
    }),
    sisaStok: item.sisaStok,
    sisaStokLabel: formatKemasanDenganTotal(
      item.sisaStok,
      item.isiPerKotak,
      item.satuanStok,
      item.isiPerStrip,
      item.isiPerVialMl
    ),
    stokMinimum: item.stokMinimum,
    isOutOfStock: item.sisaStok <= 0,
    isLowStock: item.sisaStok <= item.stokMinimum,
  }));
}
