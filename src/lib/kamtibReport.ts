/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  exportReportToPdf,
  type CleanReportOptions,
  type SignatureConfig,
} from './pdfReport';
import { exportReportToWord } from './wordReport';
import {
  buildRoomMoveSourceLabel,
  compareIsoDateIndoDesc,
  formatRoomDuration,
  formatRoomLocation,
  getTodayDateIndoWita,
  hasKamar11Warning,
  hasKamar7SentenceWarning,
  isWbpArchived,
  normalizeRoomText,
} from './kamtibRoomUtils';
import { formatSentenceDurationDisplay } from './sentenceDurationUtils';
import type {
  KamtibWbpItem,
  PelanggaranWbpItem,
  RiwayatPindahKamarItem,
} from '../types';

export type KamtibExportMode = 'pdf' | 'word';

function getKamtibDefaultSignature(): SignatureConfig {
  return {
    portal: 'kamtib',
    showLeft: true,
    leftTitle: 'Mengetahui,',
    leftRole: 'Kepala Lembaga Pemasyarakatan Kelas IIB Dompu',
    rightRole: 'Kasi Administrasi Kamtib',
    rightNip: 'Seksi Kamtib Lapas Kelas IIB Dompu',
  };
}

function sanitizeFileName(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);
}

async function dispatchKamtibReport(mode: KamtibExportMode, options: CleanReportOptions) {
  const payload: CleanReportOptions = {
    paperSize: 'f4',
    ...options,
    signature: {
      ...getKamtibDefaultSignature(),
      ...(options.signature || {}),
      portal: 'kamtib',
    },
  };
  if (mode === 'word') {
    await exportReportToWord(payload);
  } else {
    await exportReportToPdf(payload);
  }
}

export async function exportKamtibRoomReport(
  mode: KamtibExportMode,
  params: {
    title: string;
    subtitle?: string;
    blok?: string;
    kamar?: string;
    wbpList: KamtibWbpItem[];
  }
): Promise<void> {
  const todayStr = getTodayDateIndoWita();
  const cleanKamar = normalizeRoomText(params.kamar);
  const sorted = [...params.wbpList].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

  const k7Count = sorted.filter((w) => hasKamar7SentenceWarning(w)).length;
  const k11Count = sorted.filter((w) => hasKamar11Warning(w)).length;
  const napiCount = sorted.filter((w) =>
    String(w.kategori || '').toLowerCase().includes('narapidana')
  ).length;
  const tahananCount = sorted.filter((w) =>
    String(w.kategori || '').toLowerCase().includes('tahanan')
  ).length;

  const infoGrid = [
    ...(params.blok ? [{ label: 'Blok Hunian', value: params.blok }] : []),
    ...(cleanKamar ? [{ label: 'Kamar / Sel', value: `Kamar ${cleanKamar}` }] : []),
    { label: 'Total Penghuni', value: `${sorted.length} Orang` },
    { label: 'Komposisi', value: `Narapidana: ${napiCount} · Tahanan: ${tahananCount}` },
    { label: 'Tanggal Cetak', value: `${todayStr} (WITA)` },
  ];

  const rows = sorted.map((w, idx) => {
    const kamarVal = normalizeRoomText(w.kamar || w.kamar_sidb);
    const dur = formatRoomDuration(w.kamar_sejak);
    const warnings: string[] = [];
    if (hasKamar7SentenceWarning(w)) warnings.push('Kamar 7: Sudah Vonis');
    if (hasKamar11Warning(w)) {
      warnings.push(
        w.catatan_kamar_11
          ? `Kamar 11 ≥ 14 hr (${w.catatan_kamar_11})`
          : 'Kamar 11 ≥ 14 hr'
      );
    }
    if (w.perlu_dicek) warnings.push('Perlu Dicek');

    return [
      idx + 1,
      w.nama,
      w.nik || '-',
      w.no_reg_instansi || '-',
      w.kategori || '-',
      kamarVal ? `Kamar ${kamarVal}` : '-',
      dur.days !== null ? `${dur.label}\n(${dur.sinceLabel})` : '-',
      warnings.length > 0 ? warnings.join('; ') : 'Normal',
    ];
  });

  const notes: string[] = [];
  if (k7Count > 0) {
    notes.push(
      `Terdapat ${k7Count} WBP di Kamar 7 dengan status sudah ada vonis (Narapidana atau lama pidana/ekspirasi terisi).`
    );
  }
  if (k11Count > 0) {
    notes.push(
      `Terdapat ${k11Count} WBP di Kamar 11 yang telah berada selama 14 hari atau lebih.`
    );
  }

  const labelSuffix = cleanKamar
    ? `Kamar_${cleanKamar}`
    : params.blok
      ? params.blok
      : 'Semua_Kamar';

  await dispatchKamtibReport(mode, {
    title: params.title,
    subtitle: params.subtitle || 'Seksi Keamanan dan Ketertiban Lapas Kelas IIB Dompu',
    periode: `Data per ${todayStr}`,
    orientation: 'landscape',
    paperSize: 'f4',
    fileName: sanitizeFileName(`Laporan_Hunian_${labelSuffix}_${todayStr}`),
    infoGrid,
    tables: [
      {
        sectionTitle: 'Daftar Penghuni WBP',
        headers: [
          'No',
          'Nama WBP',
          'NIK',
          'No. Registrasi',
          'Kategori',
          'Kamar',
          'Lama di Kamar',
          'Keterangan / Peringatan',
        ],
        rows,
        alignCenterCols: [0, 4, 5, 6],
        noWrapCols: [0, 2, 5],
        emptyMessage: 'Tidak ada WBP aktif pada daftar ini.',
      },
    ],
    notes,
  });
}

export async function exportKamtibRoomLogsReport(
  mode: KamtibExportMode,
  logs: RiwayatPindahKamarItem[],
  filterSummary?: string
): Promise<void> {
  const todayStr = getTodayDateIndoWita();
  const rows = logs.map((l, idx) => [
    idx + 1,
    `${l.tanggal}\n${l.jam} WITA`,
    l.nama_wbp,
    l.nik || '-',
    formatRoomLocation(l.blok_lama, l.kamar_lama),
    formatRoomLocation(l.blok_baru, l.kamar_baru),
    buildRoomMoveSourceLabel(l.sumber),
    l.catatan || '-',
    l.petugas || '-',
  ]);

  await dispatchKamtibReport(mode, {
    title: 'LAPORAN RIWAYAT PERPINDAHAN KAMAR WBP',
    subtitle: 'Seksi Keamanan dan Ketertiban Lapas Kelas IIB Dompu',
    periode: filterSummary || `Dicetak ${todayStr}`,
    orientation: 'landscape',
    paperSize: 'f4',
    fileName: sanitizeFileName(`Riwayat_Pindah_Kamar_${todayStr}`),
    infoGrid: [
      { label: 'Total Perpindahan', value: `${logs.length} Catatan` },
      { label: 'Filter Aktif', value: filterSummary || 'Semua Data' },
      { label: 'Tanggal Cetak', value: `${todayStr} (WITA)` },
    ],
    tables: [
      {
        sectionTitle: 'Log Perpindahan Blok dan Kamar',
        headers: [
          'No',
          'Tanggal / Jam',
          'Nama WBP',
          'NIK',
          'Lokasi Asal',
          'Lokasi Tujuan',
          'Sumber',
          'Catatan',
          'Petugas',
        ],
        rows,
        alignCenterCols: [0, 1, 6],
        noWrapCols: [0, 3],
        emptyMessage: 'Belum ada riwayat perpindahan kamar sesuai filter.',
      },
    ],
  });
}

export async function exportKamtibViolationsReport(
  mode: KamtibExportMode,
  violations: PelanggaranWbpItem[],
  wbpMap: Map<string, KamtibWbpItem>,
  filterSummary?: string
): Promise<void> {
  const todayStr = getTodayDateIndoWita();
  const sorted = [...violations].sort((a, b) => compareIsoDateIndoDesc(a.tanggal, b.tanggal));
  const rows = sorted.map((v, idx) => {
    const w = v.wbp_id ? wbpMap.get(v.wbp_id) : undefined;
    const statusLabel = w && isWbpArchived(w) ? `Arsip (${w.alasan_arsip || 'Keluar'})` : 'Aktif';
    return [
      idx + 1,
      v.tanggal,
      v.nama_wbp,
      v.nik || w?.nik || '-',
      w ? formatRoomLocation(w.blok, w.kamar) : '-',
      statusLabel,
      v.keterangan,
      v.petugas || '-',
    ];
  });

  await dispatchKamtibReport(mode, {
    title: 'LAPORAN CATATAN PELANGGARAN WBP',
    subtitle: 'Seksi Keamanan dan Ketertiban Lapas Kelas IIB Dompu',
    periode: filterSummary || `Dicetak ${todayStr}`,
    orientation: 'landscape',
    paperSize: 'f4',
    fileName: sanitizeFileName(`Laporan_Pelanggaran_WBP_${todayStr}`),
    infoGrid: [
      { label: 'Total Pelanggaran', value: `${sorted.length} Catatan` },
      { label: 'Filter Aktif', value: filterSummary || 'Semua Data' },
      { label: 'Tanggal Cetak', value: `${todayStr} (WITA)` },
    ],
    tables: [
      {
        sectionTitle: 'Daftar Pelanggaran Warga Binaan Pemasyarakatan',
        headers: [
          'No',
          'Tanggal',
          'Nama WBP',
          'NIK',
          'Kamar Saat Ini',
          'Status',
          'Uraian Pelanggaran',
          'Petugas',
        ],
        rows,
        alignCenterCols: [0, 1, 5],
        noWrapCols: [0, 1, 3],
        emptyMessage: 'Belum ada catatan pelanggaran sesuai filter.',
      },
    ],
  });
}

export async function exportKamtibArchiveReport(
  mode: KamtibExportMode,
  items: KamtibWbpItem[],
  filterSummary?: string
): Promise<void> {
  const todayStr = getTodayDateIndoWita();
  const sorted = [...items].sort((a, b) =>
    compareIsoDateIndoDesc(a.tanggal_arsip || '', b.tanggal_arsip || '')
  );
  const bebasCount = sorted.filter((w) => w.alasan_arsip === 'Bebas').length;
  const pindahCount = sorted.filter((w) => w.alasan_arsip === 'Pindah').length;

  const rows = sorted.map((w, idx) => [
    idx + 1,
    w.nama,
    w.nik || '-',
    w.no_reg_instansi || '-',
    formatRoomLocation(w.blok, w.kamar),
    w.alasan_arsip || 'Bebas',
    w.tanggal_arsip || '-',
    w.catatan_arsip || '-',
  ]);

  await dispatchKamtibReport(mode, {
    title: 'LAPORAN ARSIP WBP BEBAS / PINDAH',
    subtitle: 'Seksi Keamanan dan Ketertiban Lapas Kelas IIB Dompu',
    periode: filterSummary || `Dicetak ${todayStr}`,
    orientation: 'landscape',
    paperSize: 'f4',
    fileName: sanitizeFileName(`Laporan_Arsip_WBP_${todayStr}`),
    infoGrid: [
      { label: 'Total Arsip', value: `${sorted.length} Orang` },
      { label: 'Rincian', value: `Bebas: ${bebasCount} · Pindah: ${pindahCount}` },
      { label: 'Tanggal Cetak', value: `${todayStr} (WITA)` },
    ],
    tables: [
      {
        sectionTitle: 'Daftar Arsip WBP Bebas / Pindah',
        headers: [
          'No',
          'Nama WBP',
          'NIK',
          'No. Registrasi',
          'Kamar Terakhir',
          'Alasan',
          'Tanggal',
          'Keterangan',
        ],
        rows,
        alignCenterCols: [0, 5, 6],
        noWrapCols: [0, 2, 6],
        emptyMessage: 'Belum ada data WBP pada arsip sesuai filter.',
      },
    ],
  });
}

export async function exportKamtibWbpDetailReport(
  mode: KamtibExportMode,
  wbp: KamtibWbpItem,
  roomLogs: RiwayatPindahKamarItem[],
  violations: PelanggaranWbpItem[]
): Promise<void> {
  const todayStr = getTodayDateIndoWita();
  const dur = formatRoomDuration(wbp.kamar_sejak);
  const archived = isWbpArchived(wbp);
  const k11 = hasKamar11Warning(wbp);
  const k7 = hasKamar7SentenceWarning(wbp);

  const infoGrid = [
    { label: 'Nama Lengkap', value: wbp.nama || '-' },
    { label: 'NIK / No. Reg', value: `${wbp.nik || '-'} / ${wbp.no_reg_instansi || '-'}` },
    { label: 'Jenis Kelamin', value: wbp.jenis_kelamin || '-' },
    {
      label: 'Tempat, Tgl Lahir',
      value: `${wbp.tempat_lahir || '-'}, ${wbp.tanggal_lahir || '-'}`,
    },
    { label: 'Alamat', value: wbp.alamat || '-' },
    { label: 'Pekerjaan', value: wbp.pekerjaan || '-' },
    { label: 'Kategori / Perkara', value: `${wbp.kategori || '-'} · ${wbp.jenis_kejahatan || '-'}` },
    { label: 'Lama Pidana / Ekspirasi', value: `${formatSentenceDurationDisplay(wbp.lama_pidana)} · ${wbp.tgl_ekspirasi || '-'}` },
    { label: 'Tanggal Masuk', value: wbp.tanggal_masuk || '-' },
    {
      label: archived ? 'Kamar Terakhir' : 'Lokasi Kamar Aktif',
      value: formatRoomLocation(wbp.blok, wbp.kamar),
    },
    {
      label: 'Lama di Kamar',
      value: dur.days !== null ? `${dur.label} (sejak ${dur.sinceLabel})` : '-',
    },
    {
      label: 'Status Data',
      value: archived
        ? `Arsip (${wbp.alasan_arsip || 'Keluar'}) — ${wbp.tanggal_arsip || '-'}`
        : wbp.perlu_dicek
          ? 'Aktif (Perlu Dicek)'
          : 'Aktif',
    },
  ];

  const notes: string[] = [];
  if (archived && wbp.catatan_arsip) {
    notes.push(`Keterangan Arsip (${wbp.alasan_arsip || 'Keluar'}): ${wbp.catatan_arsip}`);
  }
  if (k7) {
    notes.push('Peringatan Kamar 7: WBP tercatat sudah memiliki vonis (Narapidana atau lama pidana/ekspirasi terisi).');
  }
  if (k11 || wbp.catatan_kamar_11) {
    notes.push(
      `Catatan Kamar 11: ${wbp.catatan_kamar_11 || 'Belum ada keterangan tertulis'} ${
        wbp.catatan_kamar_11_oleh ? `(${wbp.catatan_kamar_11_oleh}, ${wbp.catatan_kamar_11_pada || '-'})` : ''
      }`
    );
  }

  const moveRows = roomLogs.map((l, idx) => [
    idx + 1,
    `${l.tanggal} ${l.jam}`,
    formatRoomLocation(l.blok_lama, l.kamar_lama),
    formatRoomLocation(l.blok_baru, l.kamar_baru),
    buildRoomMoveSourceLabel(l.sumber),
    l.catatan || '-',
    l.petugas || '-',
  ]);

  const violationRows = [...violations]
    .sort((a, b) => compareIsoDateIndoDesc(a.tanggal, b.tanggal))
    .map((v, idx) => [idx + 1, v.tanggal, v.keterangan, v.petugas || '-']);

  await dispatchKamtibReport(mode, {
    title: 'LEMBAR INFORMASI DAN RIWAYAT WBP',
    subtitle: 'Seksi Keamanan dan Ketertiban Lapas Kelas IIB Dompu',
    periode: `Dicetak ${todayStr}`,
    orientation: 'portrait',
    paperSize: 'f4',
    fileName: sanitizeFileName(`Detail_WBP_${wbp.nama}_${todayStr}`),
    infoGrid,
    tables: [
      {
        sectionTitle: 'A. Riwayat Perpindahan Kamar',
        headers: ['No', 'Tanggal / Jam', 'Asal', 'Tujuan', 'Sumber', 'Catatan', 'Petugas'],
        rows: moveRows,
        alignCenterCols: [0, 4],
        noWrapCols: [0],
        emptyMessage: 'Belum ada riwayat perpindahan kamar tercatat.',
      },
      {
        sectionTitle: 'B. Riwayat Pelanggaran',
        headers: ['No', 'Tanggal', 'Uraian Pelanggaran', 'Petugas'],
        rows: violationRows,
        alignCenterCols: [0, 1],
        noWrapCols: [0, 1],
        emptyMessage: 'Tidak ada catatan pelanggaran untuk WBP ini.',
      },
    ],
    notes,
  });
}
