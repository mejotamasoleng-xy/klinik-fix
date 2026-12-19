/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  MasterObatItem,
  ObservasiHasilAkhir,
  ObservasiItem,
  ObservasiLogItem,
  ResepObatItem,
} from '../types/index.ts';
import { formatDecimalId, roundQty } from './pharmacyVialUtils.ts';
import {
  getWitaTimeHHmm,
  normalizeJamKunjungan,
  parseDateMsIndo,
  parseJamToMinutes,
  WITA_TIMEZONE,
} from './visitTimeUtils.ts';

export const OBSERVASI_HASIL_OPTIONS: ObservasiHasilAkhir[] = ['Membaik', 'Rawat Jalan', 'Rujuk'];

export function isClinicUsageUnitObv(satuan?: string | null): boolean {
  const s = (satuan || '').trim().toLowerCase();
  return s === 'tetes' || s === 'oles';
}

export function sanitizeObservasiResepItems(
  rawItems: unknown,
  fallback?: {
    id?: string | null;
    obat_id?: string | null;
    jumlah_obat?: number | string | null;
    satuan_obat?: string | null;
    aturan_obat?: string | null;
    nama_obat?: string | null;
    kekuatan?: string | null;
  },
  masterObatMap?: Map<string, MasterObatItem>
): ResepObatItem[] {
  const logRefId = (fallback?.id && String(fallback.id)) || '';
  const result: ResepObatItem[] = [];

  if (Array.isArray(rawItems) && rawItems.length > 0) {
    for (let i = 0; i < rawItems.length; i++) {
      const r: any = rawItems[i];
      if (!r || typeof r !== 'object') continue;
      const obatId = String(r.obat_id ?? r.obatId ?? '').trim();
      const qtyRaw = Number(r.jumlah_diberikan ?? r.jumlahDiberikan ?? r.jumlah_obat ?? 0);
      if (!obatId || !Number.isFinite(qtyRaw) || qtyRaw <= 0) continue;

      const qty = roundQty(qtyRaw, 4);
      const master = masterObatMap?.get(obatId);
      const rawSatuanPemberian = r.satuan_pemberian ?? r.satuanPemberian ?? undefined;
      const satuanPemberian =
        typeof rawSatuanPemberian === 'string' && rawSatuanPemberian.trim()
          ? rawSatuanPemberian.trim()
          : undefined;
      const satuanTerkecil =
        (typeof (r.satuan_terkecil ?? r.satuanTerkecil) === 'string' &&
          String(r.satuan_terkecil ?? r.satuanTerkecil).trim()) ||
        master?.satuan_terkecil ||
        (typeof r.satuan === 'string' && r.satuan.trim() ? r.satuan.trim() : undefined);
      const clinicMode =
        r.potong_stok === false ||
        r.potongStok === false ||
        isClinicUsageUnitObv(satuanPemberian || (typeof r.satuan === 'string' ? r.satuan : undefined));
      const aturanPakai =
        typeof (r.aturan_pakai ?? r.aturanPakai) === 'string' &&
        String(r.aturan_pakai ?? r.aturanPakai).trim()
          ? String(r.aturan_pakai ?? r.aturanPakai).trim()
          : undefined;
      const namaObat =
        (typeof (r.nama_obat ?? r.namaObat) === 'string' &&
          String(r.nama_obat ?? r.namaObat).trim()) ||
        master?.nama ||
        undefined;
      const kekuatan =
        (typeof (r.kekuatan ?? r.obat_kekuatan) === 'string' &&
          String(r.kekuatan ?? r.obat_kekuatan).trim()) ||
        master?.kekuatan ||
        undefined;
      const obatNama =
        (typeof (r.obat_nama ?? r.obatNama) === 'string' &&
          String(r.obat_nama ?? r.obatNama).trim()) ||
        (namaObat ? `${namaObat} ${kekuatan || ''}`.trim() : undefined);

      result.push({
        id: String(r.id || `obsresep-${i}-${obatId}`),
        kunjungan_id: String(r.kunjungan_id || logRefId),
        obat_id: obatId,
        jumlah_diberikan: qty,
        satuan_pemberian: satuanPemberian,
        potong_stok: !clinicMode,
        aturan_pakai: aturanPakai,
        catatan: typeof r.catatan === 'string' && r.catatan.trim() ? r.catatan.trim() : undefined,
        is_manual_edited: r.is_manual_edited ?? true,
        is_auto_bundle: Boolean(r.is_auto_bundle),
        nama_obat: namaObat,
        obat_nama: obatNama,
        kekuatan,
        obat_kekuatan: kekuatan,
        satuan_terkecil: satuanTerkecil,
        satuan: satuanPemberian || satuanTerkecil,
        isi_per_kotak: r.isi_per_kotak ?? master?.isi_per_kotak,
        isi_per_strip: r.isi_per_strip ?? master?.isi_per_strip,
        isi_per_vial_ml: r.isi_per_vial_ml ?? master?.isi_per_vial_ml,
      });
    }
  }

  if (result.length === 0 && fallback?.obat_id) {
    const obatId = String(fallback.obat_id).trim();
    const qtyRaw = Number(fallback.jumlah_obat ?? 0);
    if (obatId && Number.isFinite(qtyRaw) && qtyRaw > 0) {
      const qty = roundQty(qtyRaw, 4);
      const master = masterObatMap?.get(obatId);
      const satuanRaw =
        typeof fallback.satuan_obat === 'string' && fallback.satuan_obat.trim()
          ? fallback.satuan_obat.trim()
          : undefined;
      const clinicMode = isClinicUsageUnitObv(satuanRaw);
      const namaObat =
        (typeof fallback.nama_obat === 'string' && fallback.nama_obat.trim()) ||
        master?.nama ||
        undefined;
      const kekuatan =
        (typeof fallback.kekuatan === 'string' && fallback.kekuatan.trim()) ||
        master?.kekuatan ||
        undefined;
      const obatNama = namaObat ? `${namaObat} ${kekuatan || ''}`.trim() : undefined;
      const satuanTerkecil = master?.satuan_terkecil || (!clinicMode ? satuanRaw : undefined);
      const satuanPemberian =
        satuanRaw &&
        (!satuanTerkecil || satuanRaw.toLowerCase() !== satuanTerkecil.toLowerCase())
          ? satuanRaw
          : clinicMode
            ? satuanRaw
            : undefined;

      result.push({
        id: `obsresep-legacy-${logRefId || obatId}`,
        kunjungan_id: logRefId,
        obat_id: obatId,
        jumlah_diberikan: qty,
        satuan_pemberian: satuanPemberian,
        potong_stok: !clinicMode,
        aturan_pakai:
          typeof fallback.aturan_obat === 'string' && fallback.aturan_obat.trim()
            ? fallback.aturan_obat.trim()
            : undefined,
        is_manual_edited: true,
        nama_obat: namaObat,
        obat_nama: obatNama,
        kekuatan,
        obat_kekuatan: kekuatan,
        satuan_terkecil: satuanTerkecil,
        satuan: satuanPemberian || satuanTerkecil || satuanRaw,
        isi_per_kotak: master?.isi_per_kotak,
        isi_per_strip: master?.isi_per_strip,
        isi_per_vial_ml: master?.isi_per_vial_ml,
      });
    }
  }

  return result;
}

export function normalizeObservasiResepItems(
  log?: Partial<ObservasiLogItem> | null,
  masterObatMap?: Map<string, MasterObatItem>
): ResepObatItem[] {
  if (!log) return [];
  return sanitizeObservasiResepItems(log.resep_items, log, masterObatMap);
}

export function formatObservasiResepSummary(
  logOrItems?: Partial<ObservasiLogItem> | ResepObatItem[] | null,
  masterObatMap?: Map<string, MasterObatItem>
): string {
  if (!logOrItems) return '';
  const items = Array.isArray(logOrItems)
    ? logOrItems
    : normalizeObservasiResepItems(logOrItems, masterObatMap);
  return items
    .filter((i) => i.obat_id && Number(i.jumlah_diberikan) > 0)
    .map((item) => {
      const obat = masterObatMap?.get(item.obat_id);
      const labelNama =
        item.obat_nama ||
        (item.nama_obat ? `${item.nama_obat} ${item.kekuatan || ''}`.trim() : '') ||
        (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : 'Obat');
      const satuan =
        item.satuan_pemberian || item.satuan_terkecil || obat?.satuan_terkecil || item.satuan || 'satuan';
      const aturan = item.aturan_pakai?.trim();
      return `${labelNama} (${formatDecimalId(Number(item.jumlah_diberikan), 2)} ${satuan}${aturan ? `, ${aturan}` : ''})`;
    })
    .join('; ');
}

export function normalizeObservasiHasil(raw: unknown): ObservasiHasilAkhir | undefined {
  if (raw === 'Membaik' || raw === 'Rawat Jalan' || raw === 'Rujuk') return raw;
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'membaik') return 'Membaik';
  if (s === 'rawat jalan' || s === 'rawat_jalan') return 'Rawat Jalan';
  if (s === 'rujuk' || s === 'dirujuk') return 'Rujuk';
  return undefined;
}

export function getWitaDateIndo(date: Date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: WITA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = formatted.find((p) => p.type === 'year')?.value || String(date.getFullYear());
  const month = formatted.find((p) => p.type === 'month')?.value || String(date.getMonth() + 1).padStart(2, '0');
  const day = formatted.find((p) => p.type === 'day')?.value || String(date.getDate()).padStart(2, '0');
  return `${day}/${month}/${year}`;
}

export function parseVitalNumber(
  raw: unknown,
  opts: { min: number; max: number; integer?: boolean }
): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const normalized = typeof raw === 'string' ? raw.trim().replace(',', '.') : String(raw);
  if (!normalized) return undefined;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < opts.min || num > opts.max) return undefined;
  if (opts.integer) return Math.round(num);
  return Math.round(num * 10) / 10;
}

export function hasVitalSigns(log: {
  tekanan_darah?: string | null;
  suhu?: number | string | null;
  nadi?: number | string | null;
  pernapasan?: number | string | null;
  spo2?: number | string | null;
}): boolean {
  const td = typeof log.tekanan_darah === 'string' ? log.tekanan_darah.trim() : '';
  return Boolean(
    td ||
      (log.suhu !== undefined && log.suhu !== null && String(log.suhu).trim() !== '') ||
      (log.nadi !== undefined && log.nadi !== null && String(log.nadi).trim() !== '') ||
      (log.pernapasan !== undefined && log.pernapasan !== null && String(log.pernapasan).trim() !== '') ||
      (log.spo2 !== undefined && log.spo2 !== null && String(log.spo2).trim() !== '')
  );
}

export function hasObservasiLogContent(log: {
  tekanan_darah?: string | null;
  suhu?: number | string | null;
  nadi?: number | string | null;
  pernapasan?: number | string | null;
  spo2?: number | string | null;
  keluhan?: string | null;
  perkembangan?: string | null;
  obat_id?: string | null;
  jumlah_obat?: number | string | null;
  resep_items?: ResepObatItem[] | null;
}): boolean {
  const keluhan = typeof log.keluhan === 'string' ? log.keluhan.trim() : '';
  const perkembangan = typeof log.perkembangan === 'string' ? log.perkembangan.trim() : '';
  const hasMeds = sanitizeObservasiResepItems(log.resep_items, log).length > 0;
  return hasVitalSigns(log) || Boolean(keluhan) || Boolean(perkembangan) || hasMeds;
}

export function formatVitalSummary(log?: Partial<ObservasiLogItem> | null): string {
  if (!log) return '';
  const parts: string[] = [];
  if (log.tekanan_darah && log.tekanan_darah.trim()) {
    parts.push(`TD ${log.tekanan_darah.trim()} mmHg`);
  }
  if (typeof log.suhu === 'number' && Number.isFinite(log.suhu)) {
    parts.push(`S ${String(log.suhu).replace('.', ',')}°C`);
  }
  if (typeof log.nadi === 'number' && Number.isFinite(log.nadi)) {
    parts.push(`N ${log.nadi}x/mnt`);
  }
  if (typeof log.pernapasan === 'number' && Number.isFinite(log.pernapasan)) {
    parts.push(`RR ${log.pernapasan}x/mnt`);
  }
  if (typeof log.spo2 === 'number' && Number.isFinite(log.spo2)) {
    parts.push(`SpO₂ ${log.spo2}%`);
  }
  return parts.join(' · ');
}

export function getObservasiStatusLabel(obs: Pick<ObservasiItem, 'status' | 'hasil_akhir'>): string {
  if (obs.status === 'aktif') return 'Aktif Dipantau';
  return obs.hasil_akhir ? `Selesai · ${obs.hasil_akhir}` : 'Selesai';
}

function getObservasiTimestampMs(tanggal?: string, jam?: string): number | null {
  const dateMs = parseDateMsIndo(tanggal || '');
  if (dateMs === null) return null;
  const minutes = parseJamToMinutes(jam);
  const safeMinutes = minutes !== null && minutes >= 0 ? minutes : 0;
  return dateMs + safeMinutes * 60000;
}

export function formatObservasiDuration(
  obs: Pick<ObservasiItem, 'tanggal_mulai' | 'jam_mulai' | 'status' | 'tanggal_selesai' | 'jam_selesai'>,
  nowDate: Date = new Date()
): string {
  const startMs = getObservasiTimestampMs(obs.tanggal_mulai, obs.jam_mulai);
  if (startMs === null) return '-';

  const endTanggal =
    obs.status === 'selesai' && obs.tanggal_selesai ? obs.tanggal_selesai : getWitaDateIndo(nowDate);
  const endJam =
    obs.status === 'selesai' && obs.jam_selesai ? obs.jam_selesai : getWitaTimeHHmm(nowDate);
  const endMs = getObservasiTimestampMs(endTanggal, endJam);
  if (endMs === null) return '-';

  const diffMins = Math.max(0, Math.round((endMs - startMs) / 60000));
  if (diffMins < 60) {
    return `${diffMins} mnt`;
  }
  const totalHours = Math.floor(diffMins / 60);
  const remMins = diffMins % 60;
  if (totalHours < 24) {
    return remMins > 0 ? `${totalHours} jam ${remMins} mnt` : `${totalHours} jam`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days} hr ${remHours} jam` : `${days} hr`;
}

function getLogSortableScore(log: Pick<ObservasiLogItem, 'tanggal' | 'jam' | 'dibuat_pada'>) {
  const dateMs = parseDateMsIndo(log.tanggal) ?? -Infinity;
  const minutes = parseJamToMinutes(log.jam) ?? -1;
  const createdMs = log.dibuat_pada ? Date.parse(log.dibuat_pada) : NaN;
  return {
    dateMs,
    minutes,
    createdMs: Number.isNaN(createdMs) ? -Infinity : createdMs,
  };
}

export function compareObservasiLogsDesc(
  a: Pick<ObservasiLogItem, 'tanggal' | 'jam' | 'dibuat_pada'>,
  b: Pick<ObservasiLogItem, 'tanggal' | 'jam' | 'dibuat_pada'>
): number {
  const sa = getLogSortableScore(a);
  const sb = getLogSortableScore(b);
  if (sa.dateMs !== sb.dateMs) return sb.dateMs - sa.dateMs;
  if (sa.minutes !== sb.minutes) return sb.minutes - sa.minutes;
  return sb.createdMs - sa.createdMs;
}

export function compareObservasiLogsAsc(
  a: Pick<ObservasiLogItem, 'tanggal' | 'jam' | 'dibuat_pada'>,
  b: Pick<ObservasiLogItem, 'tanggal' | 'jam' | 'dibuat_pada'>
): number {
  return -compareObservasiLogsDesc(a, b);
}

export function compareObservasiDesc(
  a: Pick<ObservasiItem, 'status' | 'tanggal_mulai' | 'jam_mulai' | 'dibuat_pada'>,
  b: Pick<ObservasiItem, 'status' | 'tanggal_mulai' | 'jam_mulai' | 'dibuat_pada'>
): number {
  if (a.status !== b.status) {
    return a.status === 'aktif' ? -1 : 1;
  }
  const dateA = parseDateMsIndo(a.tanggal_mulai) ?? -Infinity;
  const dateB = parseDateMsIndo(b.tanggal_mulai) ?? -Infinity;
  if (dateA !== dateB) return dateB - dateA;
  const minA = parseJamToMinutes(a.jam_mulai) ?? -1;
  const minB = parseJamToMinutes(b.jam_mulai) ?? -1;
  if (minA !== minB) return minB - minA;
  const crA = a.dibuat_pada ? Date.parse(a.dibuat_pada) : 0;
  const crB = b.dibuat_pada ? Date.parse(b.dibuat_pada) : 0;
  return crB - crA;
}

export function findActiveObservasiForPatient(
  list: ObservasiItem[],
  patient: { wbpId?: string; nik?: string; nama?: string }
): ObservasiItem | undefined {
  const cleanWbpId = (patient.wbpId || '').trim();
  const cleanNik = (patient.nik || '').trim().toLowerCase();
  const cleanNama = (patient.nama || '').trim().toLowerCase();
  if (!cleanWbpId && !cleanNik && !cleanNama) return undefined;

  return list.find((o) => {
    if (o.dihapus || o.status !== 'aktif') return false;
    if (cleanWbpId && o.wbp_id && o.wbp_id === cleanWbpId) return true;
    if (cleanNik && o.nik && o.nik.trim().toLowerCase() === cleanNik) return true;
    if (cleanNama && o.nama.trim().toLowerCase() === cleanNama) {
      if (cleanWbpId && o.wbp_id && o.wbp_id !== cleanWbpId) return false;
      return true;
    }
    return false;
  });
}

export function normalizeObservasiJam(raw?: string | null, fallbackNow = false): string {
  const norm = normalizeJamKunjungan(raw);
  if (norm) return norm;
  return fallbackNow ? getWitaTimeHHmm() : '';
}
