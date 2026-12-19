/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  CalculatedKunjungan,
  JenisPenyakit,
  MasterObatItem,
  ObservasiItem,
  ObservasiLogItem,
  ResepObatItem,
  WbpItem,
} from '../types/index.ts';
import type { CleanReportOptions } from './pdfReport.ts';
import {
  calculateUsia,
  compareVisitsDesc,
  formatJamWita,
  formatObservasiDuration,
  getEkspirasiStatus,
  getObservasiStatusLabel,
  getWitaDateParts,
  getWitaTodayIso,
  normalizeObservasiResepItems,
  parseDate,
  parseIsoDateBounds,
} from './storage.ts';
import { formatObservasiTtvCell } from './observasiReport.ts';
import { formatDecimalId } from './pharmacyVialUtils.ts';

export type MedicalRecordFilterMode = 'all' | 'month' | 'custom';

export interface MedicalRecordPeriodFilter {
  mode: MedicalRecordFilterMode;
  month?: number; // 1..12
  year?: number;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
}

export interface ResolvedMedicalRecordPeriod {
  mode: MedicalRecordFilterMode;
  startIso?: string;
  endIso?: string;
  startMs: number | null;
  endMs: number | null;
  label: string;
  shortLabel: string;
  coveredYears: number[];
}

export interface DiagnosisSummaryItem {
  penyakit: string;
  count: number;
  jenis?: JenisPenyakit;
  icd10?: string;
}

export interface FilteredObservasiEntry {
  observasi: ObservasiItem;
  logs: ObservasiLogItem[];
}

export const INDO_MONTH_NAMES = [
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

function formatIndoDateFromIso(iso?: string): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const year = parseInt(parts[0], 10);
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  const monthName = INDO_MONTH_NAMES[monthIdx] || '';
  if (!year || !monthName || !day) return iso;
  return `${day} ${monthName} ${year}`;
}

export function resolveMedicalRecordPeriodBounds(
  filter: MedicalRecordPeriodFilter
): ResolvedMedicalRecordPeriod {
  const witaNow = getWitaDateParts();

  if (filter.mode === 'month') {
    const month = Math.min(12, Math.max(1, Number(filter.month) || witaNow.month));
    const year = Number(filter.year) || witaNow.year;
    const lastDay = new Date(year, month, 0).getDate();
    const mm = String(month).padStart(2, '0');
    const startIso = `${year}-${mm}-01`;
    const endIso = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;
    const bounds = parseIsoDateBounds(startIso, endIso);
    const monthLabel = `${INDO_MONTH_NAMES[month - 1] || mm} ${year}`;

    return {
      mode: 'month',
      startIso,
      endIso,
      startMs: bounds.startMs,
      endMs: bounds.endMs,
      label: `Periode: Bulan ${monthLabel}`,
      shortLabel: monthLabel,
      coveredYears: [year],
    };
  }

  if (filter.mode === 'custom') {
    let startIso = (filter.startDate || '').trim() || undefined;
    let endIso = (filter.endDate || '').trim() || undefined;

    if (startIso && endIso && startIso > endIso) {
      const temp = startIso;
      startIso = endIso;
      endIso = temp;
    }

    if (!startIso && !endIso) {
      return {
        mode: 'all',
        startMs: null,
        endMs: null,
        label: 'Periode: Semua Riwayat Kunjungan',
        shortLabel: 'Semua',
        coveredYears: [],
      };
    }

    const bounds = parseIsoDateBounds(startIso, endIso);
    const startY = startIso ? parseInt(startIso.split('-')[0], 10) : NaN;
    const endY = endIso ? parseInt(endIso.split('-')[0], 10) : NaN;
    const coveredYears: number[] = [];
    if (!Number.isNaN(startY) && !Number.isNaN(endY)) {
      for (let y = Math.min(startY, endY); y <= Math.max(startY, endY) && coveredYears.length <= 20; y++) {
        coveredYears.push(y);
      }
    } else if (!Number.isNaN(startY)) {
      for (let y = startY; y <= witaNow.year && coveredYears.length <= 20; y++) {
        coveredYears.push(y);
      }
    } else if (!Number.isNaN(endY)) {
      coveredYears.push(endY);
    }

    let rangeText = '';
    if (startIso && endIso) {
      rangeText =
        startIso === endIso
          ? formatIndoDateFromIso(startIso)
          : `${formatIndoDateFromIso(startIso)} s/d ${formatIndoDateFromIso(endIso)}`;
    } else if (startIso) {
      rangeText = `Mulai ${formatIndoDateFromIso(startIso)}`;
    } else if (endIso) {
      rangeText = `Sampai dengan ${formatIndoDateFromIso(endIso)}`;
    }

    return {
      mode: 'custom',
      startIso,
      endIso,
      startMs: bounds.startMs,
      endMs: bounds.endMs,
      label: `Periode: ${rangeText}`,
      shortLabel: rangeText,
      coveredYears,
    };
  }

  return {
    mode: 'all',
    startMs: null,
    endMs: null,
    label: 'Periode: Semua Riwayat Kunjungan',
    shortLabel: 'Semua',
    coveredYears: [],
  };
}

function isDateStringInBounds(
  dateStr: string | undefined,
  startMs: number | null,
  endMs: number | null
): boolean {
  if (startMs === null && endMs === null) return true;
  if (!dateStr) return false;
  const parsed = parseDate(dateStr);
  if (!parsed) return false;
  const ms = parsed.getTime();
  if (startMs !== null && ms < startMs) return false;
  if (endMs !== null && ms > endMs) return false;
  return true;
}

export function filterVisitsByPeriod(
  visits: CalculatedKunjungan[],
  resolved: ResolvedMedicalRecordPeriod
): CalculatedKunjungan[] {
  const filtered =
    resolved.startMs === null && resolved.endMs === null
      ? [...visits]
      : visits.filter((v) => isDateStringInBounds(v.tanggal, resolved.startMs, resolved.endMs));
  return filtered.sort(compareVisitsDesc);
}

export function filterObservasiByPeriod(
  observasiList: ObservasiItem[],
  allLogs: ObservasiLogItem[],
  resolved: ResolvedMedicalRecordPeriod
): FilteredObservasiEntry[] {
  const logsByObsId = new Map<string, ObservasiLogItem[]>();
  for (const l of allLogs) {
    const arr = logsByObsId.get(l.observasi_id) || [];
    arr.push(l);
    logsByObsId.set(l.observasi_id, arr);
  }

  const isFiltered = resolved.startMs !== null || resolved.endMs !== null;
  const results: FilteredObservasiEntry[] = [];

  for (const obs of observasiList) {
    const sessionLogs = logsByObsId.get(obs.id) || [];
    if (!isFiltered) {
      results.push({ observasi: obs, logs: sessionLogs });
      continue;
    }

    const startIn = isDateStringInBounds(obs.tanggal_mulai, resolved.startMs, resolved.endMs);
    const endIn = obs.tanggal_selesai
      ? isDateStringInBounds(obs.tanggal_selesai, resolved.startMs, resolved.endMs)
      : false;
    const logsInRange = sessionLogs.filter((log) =>
      isDateStringInBounds(log.tanggal, resolved.startMs, resolved.endMs)
    );

    if (startIn || endIn || logsInRange.length > 0) {
      results.push({
        observasi: obs,
        logs: logsInRange,
      });
    }
  }

  return results;
}

export function summarizeMedicalRecordDiagnoses(visits: CalculatedKunjungan[]): {
  sortedIllnesses: DiagnosisSummaryItem[];
  contagiousIllnesses: string[];
} {
  const illnessCounts: Record<
    string,
    { label: string; count: number; jenis?: JenisPenyakit; icd10?: string }
  > = {};
  const contagiousMap = new Map<string, string>();

  visits.forEach((v) => {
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
        illnessCounts[key].count += 1;
        if (p.jenis === 'Menular' && !contagiousMap.has(key)) {
          contagiousMap.set(key, trimmedName);
        }
      }
    });
  });

  const sortedIllnesses: DiagnosisSummaryItem[] = Object.values(illnessCounts)
    .map((data) => ({
      penyakit: data.label,
      count: data.count,
      jenis: data.jenis,
      icd10: data.icd10,
    }))
    .sort((a, b) => b.count - a.count || a.penyakit.localeCompare(b.penyakit, 'id'));

  return {
    sortedIllnesses,
    contagiousIllnesses: Array.from(contagiousMap.values()),
  };
}

function formatVisitDiagnosisText(v: CalculatedKunjungan): string {
  const entries = [
    { c: v.keluhan1, p: v.penyakit1, icd: v.icd10_1, j: v.jenis1 },
    { c: v.keluhan2, p: v.penyakit2, icd: v.icd10_2, j: v.jenis2 },
    { c: v.keluhan3, p: v.penyakit3, icd: v.icd10_3, j: v.jenis3 },
  ].filter((x) => (x.c && x.c.trim()) || (x.p && x.p.trim()));

  if (entries.length === 0) return '-';

  return entries
    .map((x) => {
      const keluhan = (x.c || '-').trim();
      const diag = (x.p || '-').trim();
      const icd = x.icd && x.icd !== 'CEK REFERENSI' ? ` [${x.icd}]` : '';
      const menular = x.j === 'Menular' ? ' (Menular)' : '';
      return `• ${keluhan} → ${diag}${icd}${menular}`;
    })
    .join('\n');
}

function formatVisitPrescriptionText(items: ResepObatItem[], fallbackTerapi?: string): string {
  const lines: string[] = [];
  for (const item of items) {
    const namaObat = item.obat_nama || item.nama_obat || 'Obat';
    const satuan = item.satuan_pemberian || item.satuan_terkecil || item.satuan || 'satuan';
    const aturan =
      item.aturan_pakai ||
      (item.jumlah_per_minum && item.frekuensi_per_hari
        ? `${item.frekuensi_per_hari}x${item.jumlah_per_minum}`
        : '');
    const qty = formatDecimalId(Number(item.jumlah_diberikan || 0), 2);
    lines.push(`• ${namaObat} (${qty} ${satuan}${aturan ? `, ${aturan}` : ''})`);
  }
  if (fallbackTerapi && fallbackTerapi.trim()) {
    lines.push(items.length > 0 ? `Catatan: ${fallbackTerapi.trim()}` : fallbackTerapi.trim());
  }
  return lines.length > 0 ? lines.join('\n') : '-';
}

export function buildMedicalRecordReportOptions(params: {
  wbp: WbpItem;
  visits: CalculatedKunjungan[];
  observasiEntries: FilteredObservasiEntry[];
  diagnosisSummary: DiagnosisSummaryItem[];
  contagiousIllnesses: string[];
  resolvedPeriod: ResolvedMedicalRecordPeriod;
  getResepByKunjunganId: (visitId: string) => ResepObatItem[];
  masterObatMap: Map<string, MasterObatItem>;
  dokterDefault?: string;
  klinikName?: string;
}): CleanReportOptions {
  const {
    wbp,
    visits,
    observasiEntries,
    diagnosisSummary,
    contagiousIllnesses,
    resolvedPeriod,
    getResepByKunjunganId,
    masterObatMap,
    dokterDefault,
    klinikName,
  } = params;

  const usia = calculateUsia(wbp.tanggal_lahir);
  const ekspirasi = getEkspirasiStatus(wbp.tgl_ekspirasi);
  const safeName = (wbp.nama || 'pasien')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);

  const infoGrid: NonNullable<CleanReportOptions['infoGrid']> = [
    { label: 'Nama Pasien', value: wbp.nama || '-' },
    { label: 'NIK', value: wbp.nik || '-' },
    { label: 'No. Registrasi Instansi', value: wbp.no_reg_instansi || '-' },
    {
      label: 'Tempat & Tanggal Lahir',
      value: `${wbp.tempat_lahir || '-'}, ${wbp.tanggal_lahir || '-'}`,
    },
    {
      label: 'Usia / Jenis Kelamin',
      value: `${usia > 0 ? `${usia} Tahun` : '-'} · ${wbp.jenis_kelamin || '-'}`,
    },
    {
      label: 'Penempatan Blok / Kamar',
      value: `${wbp.blok || '-'} / Kamar ${wbp.kamar || '-'}`,
    },
    {
      label: 'Kategori / Perkara',
      value: `${wbp.kategori || '-'} · ${wbp.jenis_kejahatan || '-'}`,
    },
    { label: 'Status BPJS', value: wbp.batch_bpjs || 'Belum masuk batch' },
    {
      label: 'Tanggal Ekspirasi',
      value: wbp.tgl_ekspirasi ? `${wbp.tgl_ekspirasi} (${ekspirasi.label})` : '-',
    },
  ];

  if (wbp.kendala_bpjs) {
    infoGrid.push({ label: 'Kendala BPJS', value: wbp.kendala_bpjs });
  }
  if (wbp.alamat) {
    infoGrid.push({ label: 'Alamat Asal', value: wbp.alamat });
  }

  // Main table: Visit history (total columnWidths = 187mm for F4 Portrait 215mm - 28mm margins)
  const visitRows: (string | number)[][] = visits.map((v, idx) => {
    const jam = formatJamWita(v.jam_kunjungan);
    const tanggalCellParts = [
      v.tanggal,
      jam || '',
      v.arsip ? `Arsip ${v.arsip_tahun || ''}`.trim() : '',
    ].filter(Boolean);

    const resepItems = getResepByKunjunganId(v.id);

    return [
      idx + 1,
      tanggalCellParts.join('\n'),
      v.kamar || '-',
      formatVisitDiagnosisText(v),
      formatVisitPrescriptionText(resepItems, v.terapi),
    ];
  });

  const tables: CleanReportOptions['tables'] = [
    {
      sectionTitle: `Riwayat Kunjungan & Pemberian Obat (${visits.length} Kunjungan · ${resolvedPeriod.shortLabel})`,
      headers: ['No', 'Tanggal & Jam', 'Kamar', 'Keluhan & Diagnosa (ICD-10)', 'Resep / Terapi'],
      rows: visitRows,
      columnWidths: {
        0: 10,
        1: 31,
        2: 19,
        3: 68,
        4: 59,
      },
      alignCenterCols: [0, 2],
      noWrapCols: [0, 1, 2],
      emptyMessage:
        resolvedPeriod.mode === 'all'
          ? 'Belum ada riwayat kunjungan tercatat untuk pasien ini.'
          : `Tidak ada riwayat kunjungan pada periode ${resolvedPeriod.shortLabel}.`,
    },
  ];

  if (diagnosisSummary.length > 0) {
    tables.push({
      sectionTitle: `Ringkasan Diagnosa (${diagnosisSummary.length} Jenis Penyakit · ${resolvedPeriod.shortLabel})`,
      headers: ['No', 'Diagnosa Penyakit', 'Kode ICD-10', 'Klasifikasi', 'Frekuensi'],
      rows: diagnosisSummary.map((item, idx) => [
        idx + 1,
        item.penyakit,
        item.icd10 && item.icd10 !== 'CEK REFERENSI' ? item.icd10 : '-',
        item.jenis || 'Tidak Menular',
        `${item.count} kali`,
      ]),
      columnWidths: {
        0: 10,
        1: 92,
        2: 28,
        3: 32,
        4: 25,
      },
      alignCenterCols: [0, 2, 3],
      alignRightCols: [4],
      noWrapCols: [0, 2, 4],
    });
  }

  if (observasiEntries.length > 0) {
    const obsRows: (string | number)[][] = [];
    let rowNo = 1;
    for (const entry of observasiEntries) {
      const obs = entry.observasi;
      const sessionLabel = [
        obs.alasan_observasi || obs.diagnosa_awal || 'Observasi Klinis',
        `${getObservasiStatusLabel(obs)}${obs.hasil_akhir ? ` (${obs.hasil_akhir})` : ''}`,
        `Mulai: ${obs.tanggal_mulai} ${obs.jam_mulai} WITA`,
        `Durasi: ${formatObservasiDuration(obs)}`,
      ].join('\n');

      if (entry.logs.length === 0) {
        obsRows.push([
          rowNo++,
          sessionLabel,
          `${obs.tanggal_mulai}\n${obs.jam_mulai} WITA`,
          obs.catatan_akhir ? `Catatan Akhir: ${obs.catatan_akhir}` : 'Belum ada entri pemantauan TTV.',
          '-',
        ]);
        continue;
      }

      for (const log of entry.logs) {
        const medItems = normalizeObservasiResepItems(log, masterObatMap);
        const obatLines = medItems.map((item) => {
          const master = masterObatMap.get(item.obat_id);
          const labelNama =
            item.obat_nama ||
            (item.nama_obat ? `${item.nama_obat} ${item.kekuatan || ''}`.trim() : '') ||
            (master ? `${master.nama} ${master.kekuatan}`.trim() : 'Obat');
          const satuan =
            item.satuan_pemberian ||
            item.satuan_terkecil ||
            master?.satuan_terkecil ||
            item.satuan ||
            'satuan';
          return `• ${labelNama} (${formatDecimalId(Number(item.jumlah_diberikan || 0), 2)} ${satuan}${
            item.aturan_pakai ? `, ${item.aturan_pakai}` : ''
          })`;
        });

        const ttvAndNotes = [
          formatObservasiTtvCell(log),
          log.keluhan ? `Keluhan: ${log.keluhan}` : '',
          log.perkembangan ? `Tindakan: ${log.perkembangan}` : '',
          log.petugas ? `Petugas: ${log.petugas}` : '',
        ]
          .filter((s) => s && s !== '—')
          .join('\n');

        obsRows.push([
          rowNo++,
          sessionLabel,
          `${log.tanggal}\n${log.jam} WITA`,
          ttvAndNotes || '—',
          obatLines.length > 0 ? obatLines.join('\n') : '-',
        ]);
      }
    }

    tables.push({
      sectionTitle: `Riwayat Observasi Klinis & Pemantauan Berkala (${observasiEntries.length} Sesi)`,
      headers: ['No', 'Sesi Observasi', 'Waktu (WITA)', 'TTV & Perkembangan', 'Pemakaian Obat'],
      rows: obsRows,
      columnWidths: {
        0: 10,
        1: 42,
        2: 27,
        3: 61,
        4: 47,
      },
      alignCenterCols: [0],
      noWrapCols: [0, 2],
    });
  }

  const notes: string[] = [
    `Cakupan data: ${resolvedPeriod.shortLabel} (${visits.length} kunjungan tercatat${
      observasiEntries.length > 0 ? `, ${observasiEntries.length} sesi observasi` : ''
    }).`,
  ];
  if (contagiousIllnesses.length > 0) {
    notes.push(
      `Perhatian Kasus Menular (${contagiousIllnesses.length} jenis pada periode ini): ${contagiousIllnesses.join(', ')}.`
    );
  }

  return {
    title: 'KARTU REKAM MEDIS PASIEN RAWAT JALAN',
    subtitle: klinikName || 'Klinik Pratama Lembaga Pemasyarakatan Kelas IIB Dompu',
    periode: resolvedPeriod.label,
    orientation: 'portrait',
    paperSize: 'f4',
    fileName: `REKAM_MEDIS_${safeName}_${getWitaTodayIso()}`,
    infoGrid,
    tables,
    notes,
    signature: {
      showLeft: true,
      leftRole: 'Kepala Lembaga Pemasyarakatan Kelas IIB Dompu',
      rightRole: 'Dokter / Petugas Perawatan Klinik Pratama',
      rightName: dokterDefault || undefined,
    },
  };
}
