/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MasterObatItem, ObservasiItem, ObservasiLogItem } from '../types/index.ts';
import type { CleanReportOptions } from './pdfReport.ts';
import {
  compareObservasiLogsAsc,
  compareObservasiLogsDesc,
  formatObservasiDuration,
  formatObservasiResepSummary,
  getObservasiStatusLabel,
  getWitaDateIndo,
  sanitizeObservasiResepItems,
} from './observasiUtils.ts';

function getTodayIsoWita(): string {
  const indo = getWitaDateIndo();
  const [d, m, y] = indo.split('/');
  if (d && m && y) return `${y}-${m}-${d}`;
  return new Date().toISOString().slice(0, 10);
}

/**
 * Combines TD, Suhu, Nadi, RR, and SpO2 into a single compact multi-line cell
 * for Portrait Print A4, PDF, Word (.docx), and Excel reports.
 */
export function formatObservasiTtvCell(log?: Partial<ObservasiLogItem> | null): string {
  if (!log) return '—';
  const lines: string[] = [];

  if (log.tekanan_darah && String(log.tekanan_darah).trim()) {
    lines.push(`TD: ${String(log.tekanan_darah).trim()} mmHg`);
  }

  const line2Parts: string[] = [];
  if (typeof log.suhu === 'number' && Number.isFinite(log.suhu)) {
    line2Parts.push(`S: ${String(log.suhu).replace('.', ',')}°C`);
  }
  if (typeof log.nadi === 'number' && Number.isFinite(log.nadi)) {
    line2Parts.push(`N: ${log.nadi} x/mnt`);
  }
  if (line2Parts.length > 0) {
    lines.push(line2Parts.join(' · '));
  }

  const line3Parts: string[] = [];
  if (typeof log.pernapasan === 'number' && Number.isFinite(log.pernapasan)) {
    line3Parts.push(`RR: ${log.pernapasan} x/mnt`);
  }
  if (typeof log.spo2 === 'number' && Number.isFinite(log.spo2)) {
    line3Parts.push(`SpO₂: ${log.spo2}%`);
  }
  if (line3Parts.length > 0) {
    lines.push(line3Parts.join(' · '));
  }

  return lines.length > 0 ? lines.join('\n') : '—';
}

function formatClinicalComplaintAndNote(log: ObservasiLogItem): string {
  const parts: string[] = [];
  if (log.keluhan && log.keluhan.trim()) {
    parts.push(`Keluhan: ${log.keluhan.trim()}`);
  }
  if (log.perkembangan && log.perkembangan.trim()) {
    parts.push(`Tindakan: ${log.perkembangan.trim()}`);
  }
  return parts.length > 0 ? parts.join('\n') : '—';
}

function formatObatMultiLineCell(
  log: ObservasiLogItem,
  masterObatMap: Map<string, MasterObatItem>
): string {
  const summary = formatObservasiResepSummary(log, masterObatMap);
  if (!summary) return '—';
  return summary
    .split(/;\s+/)
    .filter(Boolean)
    .map((line) => `• ${line}`)
    .join('\n');
}

export function buildObservasiPatientReportOptions(params: {
  obs: ObservasiItem;
  logs: ObservasiLogItem[];
  masterObatMap: Map<string, MasterObatItem>;
  dokterDefault?: string;
  klinikName?: string;
}): CleanReportOptions {
  const { obs, logs, masterObatMap, dokterDefault, klinikName } = params;
  const sortedAsc = [...logs].sort(compareObservasiLogsAsc);
  const safeName = (obs.nama || 'pasien')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);

  let logsWithMedicineCount = 0;
  let totalMedicineLineItems = 0;
  for (const log of sortedAsc) {
    const items = sanitizeObservasiResepItems(log.resep_items, log);
    if (items.length > 0) {
      logsWithMedicineCount += 1;
      totalMedicineLineItems += items.length;
    }
  }

  const infoGrid: NonNullable<CleanReportOptions['infoGrid']> = [
    { label: 'Nama Pasien', value: obs.nama || '-' },
    { label: 'NIK / Kamar', value: `${obs.nik || '-'} · Kamar ${obs.kamar || '-'}` },
    { label: 'Status & Durasi', value: `${getObservasiStatusLabel(obs)} (${formatObservasiDuration(obs)})` },
    { label: 'Mulai Observasi', value: `${obs.tanggal_mulai} · ${obs.jam_mulai} WITA` },
    {
      label: 'Selesai Observasi',
      value:
        obs.status === 'selesai' && obs.tanggal_selesai
          ? `${obs.tanggal_selesai} · ${obs.jam_selesai || '-'} WITA`
          : 'Masih Aktif Dipantau',
    },
    { label: 'Petugas Mulai', value: obs.petugas_mulai || '-' },
    { label: 'Diagnosa Awal', value: obs.diagnosa_awal || '-' },
    { label: 'Alasan Observasi', value: obs.alasan_observasi || '-' },
  ];

  if (obs.status === 'selesai') {
    infoGrid.push({ label: 'Hasil Akhir', value: obs.hasil_akhir || '-' });
    infoGrid.push({ label: 'Petugas Penutup', value: obs.petugas_selesai || '-' });
  }

  const rows: (string | number)[][] = sortedAsc.map((log, idx) => [
    idx + 1,
    `${log.tanggal}\n${log.jam} WITA`,
    formatObservasiTtvCell(log),
    formatClinicalComplaintAndNote(log),
    formatObatMultiLineCell(log, masterObatMap),
    log.petugas || '—',
  ]);

  const notes: string[] = [
    `Total catatan pemantauan berkala: ${sortedAsc.length} entri (${logsWithMedicineCount} entri disertai pemakaian ${totalMedicineLineItems} item obat).`,
  ];
  if (obs.status === 'selesai' && obs.catatan_akhir) {
    notes.push(`Catatan Akhir (${obs.hasil_akhir || 'Selesai'}): ${obs.catatan_akhir}`);
  }

  return {
    title: 'LEMBAR PEMANTAUAN OBSERVASI PASIEN',
    subtitle: klinikName || 'Klinik Pratama Lembaga Pemasyarakatan Kelas IIB Dompu',
    periode: `${obs.nama} · ${getObservasiStatusLabel(obs)}`,
    orientation: 'portrait',
    fileName: `LEMBAR_OBSERVASI_${safeName}_${getTodayIsoWita()}`,
    infoGrid,
    tables: [
      {
        sectionTitle: `Riwayat Pemantauan TTV & Terapi (${sortedAsc.length} Entri Kronologis)`,
        headers: ['No', 'Waktu (WITA)', 'TTV', 'Keluhan & Perkembangan', 'Pemakaian Obat', 'Petugas'],
        rows,
        columnWidths: {
          0: 9,
          1: 24,
          2: 39,
          3: 46,
          4: 42,
          5: 22,
        },
        alignCenterCols: [0],
        noWrapCols: [0, 1],
        emptyMessage: 'Belum ada catatan pemantauan berkala untuk sesi observasi ini.',
      },
    ],
    notes,
    signature: {
      showLeft: true,
      leftRole: 'Kepala Lembaga Pemasyarakatan Kelas IIB Dompu',
      rightRole: 'Dokter / Petugas Perawatan Klinik Pratama',
      rightName: dokterDefault || obs.petugas_mulai || undefined,
    },
  };
}

export function buildObservasiRekapReportOptions(params: {
  items: ObservasiItem[];
  allLogs: ObservasiLogItem[];
  filterLabel?: string;
  masterObatMap: Map<string, MasterObatItem>;
  dokterDefault?: string;
  klinikName?: string;
}): CleanReportOptions {
  const { items, allLogs, filterLabel = 'Semua', masterObatMap, dokterDefault, klinikName } = params;

  const logsByObsId = new Map<string, ObservasiLogItem[]>();
  for (const l of allLogs) {
    const arr = logsByObsId.get(l.observasi_id) || [];
    arr.push(l);
    logsByObsId.set(l.observasi_id, arr);
  }

  const activeCount = items.filter((o) => o.status === 'aktif').length;
  const completedCount = items.filter((o) => o.status === 'selesai').length;
  const matchedLogsCount = items.reduce((sum, o) => sum + (logsByObsId.get(o.id)?.length || 0), 0);

  const rows: (string | number)[][] = items.map((obs, idx) => {
    const logs = [...(logsByObsId.get(obs.id) || [])].sort(compareObservasiLogsDesc);
    const latest = logs[0];
    const ttvText = latest
      ? `${formatObservasiTtvCell(latest)}\n(${latest.tanggal} ${latest.jam})`
      : 'Belum ada TTV';

    const obatList: string[] = [];
    for (const log of logs) {
      const summary = formatObservasiResepSummary(log, masterObatMap);
      if (summary) obatList.push(summary);
    }
    const obatRingkas =
      obatList.length > 0
        ? `Obat: ${obatList.slice(0, 2).join('; ')}${obatList.length > 2 ? ` (+${obatList.length - 2} log)` : ''}`
        : 'Obat: —';

    const outcomeParts = [
      `Pantauan: ${logs.length} entri`,
      obatRingkas,
      obs.status === 'selesai' && obs.catatan_akhir ? `Catatan: ${obs.catatan_akhir}` : '',
    ].filter(Boolean);

    return [
      idx + 1,
      `${obs.nama}\nKamar: ${obs.kamar || '-'}${obs.nik ? `\nNIK: ${obs.nik}` : ''}`,
      `${getObservasiStatusLabel(obs)}\nMulai: ${obs.tanggal_mulai} ${obs.jam_mulai}\nDurasi: ${formatObservasiDuration(obs)}`,
      ttvText,
      `${obs.alasan_observasi || '-'}${obs.diagnosa_awal ? `\nDx: ${obs.diagnosa_awal}` : ''}`,
      outcomeParts.join('\n'),
    ];
  });

  return {
    title: 'REKAPITULASI PASIEN RUANG OBSERVASI',
    subtitle: klinikName || 'Klinik Pratama Lembaga Pemasyarakatan Kelas IIB Dompu',
    periode: `Filter: ${filterLabel} · ${items.length} Pasien (${activeCount} Aktif, ${completedCount} Selesai)`,
    orientation: 'portrait',
    fileName: `REKAP_OBSERVASI_KLINIK_DOMPU_${getTodayIsoWita()}`,
    infoGrid: [
      { label: 'Filter Tampilan', value: filterLabel },
      { label: 'Total Sesi Observasi', value: `${items.length} pasien` },
      { label: 'Aktif / Selesai', value: `${activeCount} sedang dipantau · ${completedCount} selesai` },
      { label: 'Total Catatan TTV', value: `${matchedLogsCount} entri pemantauan` },
    ],
    tables: [
      {
        sectionTitle: 'Daftar Pasien & Ringkasan TTV Terakhir',
        headers: ['No', 'Pasien & Kamar', 'Status & Durasi', 'TTV Terakhir', 'Alasan / Diagnosa', 'Hasil & Obat'],
        rows,
        columnWidths: {
          0: 9,
          1: 35,
          2: 30,
          3: 39,
          4: 34,
          5: 35,
        },
        alignCenterCols: [0],
        noWrapCols: [0],
        emptyMessage: `Tidak ada pasien observasi untuk filter "${filterLabel}".`,
      },
    ],
    notes: [
      'Kolom TTV Terakhir menampilkan catatan Tanda Vital (TD, Suhu, Nadi, RR, SpO₂) paling mutakhir pada masing-masing sesi observasi.',
    ],
    signature: {
      showLeft: true,
      leftRole: 'Kepala Lembaga Pemasyarakatan Kelas IIB Dompu',
      rightRole: 'Dokter / Petugas Perawatan Klinik Pratama',
      rightName: dokterDefault || undefined,
    },
  };
}
