/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CalculatedKunjungan, ResepObatItem, WbpItem } from '../types';
import { formatLongDateWita, parseDateMs } from './storage';
import {
  formatBracketedVisitHeader,
  normalizeJamKunjungan,
  parseJamToMinutes,
} from './visitTimeUtils';

export interface UniquePatientVisitDetail {
  visitId: string;
  tanggal: string;
  jamKunjungan: string;
  visitMs: number;
  visitMinutes: number;
  createdMs: number;
  keluhanText: string;
  diagnosisText: string;
  obatText: string;
  hasMenular: boolean;
  isPerhatian: boolean;
}

export interface UniquePatientReportRow {
  key: string;
  wbp?: WbpItem;
  nama: string;
  nik: string;
  noReg: string;
  tanggalLahir: string;
  alamat: string;
  blok: string;
  kamar: string;
  batchBpjs: string;
  kunjunganCount: number;
  firstVisitDate: string;
  firstVisitMs: number;
  lastVisitDate: string;
  lastVisitMs: number;
  visitDetails: UniquePatientVisitDetail[];
  clinicalHistoryText: string;
  hasMenular: boolean;
  hasPerhatian: boolean;
}

export type UniquePatientSortBy = 'terbanyak' | 'terbaru' | 'terlama' | 'nama';

export const UNIQUE_PATIENT_REPORT_HEADERS = [
  'No',
  'Nama',
  'NIK',
  'No. Registrasi',
  'Tanggal Lahir',
  'Alamat',
  'Keluhan, Diagnosis & Obat',
];

/**
 * Total lebar area pakai A4 Landscape (297mm - 28mm margin) = 269mm.
 * Kolom No diberi 13mm + anti-wrap agar nomor 3-4 digit (100-999+) tidak pernah terpotong.
 */
export const UNIQUE_PATIENT_COLUMN_WIDTHS_MM: Record<number, number> = {
  0: 13,
  1: 37,
  2: 31,
  3: 28,
  4: 23,
  5: 40,
  6: 97,
};

export const UNIQUE_PATIENT_CENTER_COLS = [0, 4];
export const UNIQUE_PATIENT_NOWRAP_COLS = [0, 2, 4];

export const UNIQUE_PATIENT_EXCEL_COL_WIDTHS = [
  { wch: 7 },
  { wch: 24 },
  { wch: 20 },
  { wch: 18 },
  { wch: 14 },
  { wch: 30 },
  { wch: 58 },
];

export function formatVisitClinicalDetail(
  v: CalculatedKunjungan,
  resepItems: ResepObatItem[]
): UniquePatientVisitDetail {
  const keluhanParts = [v.keluhan1, v.keluhan2, v.keluhan3]
    .map((c) => (c || '').trim())
    .filter(Boolean);

  const diagnosisParts = [
    { p: v.penyakit1, icd: v.icd10_1 },
    { p: v.penyakit2, icd: v.icd10_2 },
    { p: v.penyakit3, icd: v.icd10_3 },
  ]
    .map((d) => {
      const name = (d.p || '').trim();
      if (!name || name === 'CEK REFERENSI') return '';
      const icd = (d.icd || '').trim();
      return icd && icd !== 'CEK REFERENSI' ? `${name} [${icd}]` : name;
    })
    .filter(Boolean);

  const resepList = resepItems
    .map((r) => {
      const obatName = (r.obat_nama || r.nama_obat || 'Obat').trim();
      const unit = (r.satuan_pemberian || r.satuan_terkecil || r.satuan || 'pcs').trim();
      return `${obatName} (${r.jumlah_diberikan} ${unit})`;
    })
    .filter(Boolean);

  const cleanTerapi = (v.terapi || '').trim();
  let obatText = '-';
  if (resepList.length > 0) {
    obatText = resepList.join(', ');
    if (cleanTerapi && cleanTerapi !== '-') {
      obatText += `; Terapi: ${cleanTerapi}`;
    }
  } else if (cleanTerapi && cleanTerapi !== '-') {
    obatText = cleanTerapi;
  }

  const jamKunjungan = normalizeJamKunjungan(v.jam_kunjungan);
  const visitMinutes = parseJamToMinutes(jamKunjungan) ?? -1;
  let createdMs = 0;
  if (v.dibuat_pada) {
    const parsedCreated = new Date(v.dibuat_pada).getTime();
    if (!Number.isNaN(parsedCreated)) createdMs = parsedCreated;
  }

  return {
    visitId: v.id,
    tanggal: v.tanggal || '-',
    jamKunjungan,
    visitMs: parseDateMs(v.tanggal) || 0,
    visitMinutes,
    createdMs,
    keluhanText: keluhanParts.length > 0 ? keluhanParts.join(', ') : '-',
    diagnosisText: diagnosisParts.length > 0 ? diagnosisParts.join(', ') : '-',
    obatText,
    hasMenular: v.jenis1 === 'Menular' || v.jenis2 === 'Menular' || v.jenis3 === 'Menular',
    isPerhatian: Boolean(v.is_frequent || v.is_duplicate),
  };
}

export function formatPatientClinicalCellText(visitDetails: UniquePatientVisitDetail[]): string {
  if (!visitDetails || visitDetails.length === 0) return '-';
  return visitDetails
    .map((item) =>
      [
        formatBracketedVisitHeader(item.tanggal, item.jamKunjungan),
        `Keluhan: ${item.keluhanText}`,
        `Diagnosis: ${item.diagnosisText}`,
        `Obat: ${item.obatText}`,
      ].join('\n')
    )
    .join('\n');
}

export function buildUniquePatientReportRows(params: {
  visits: CalculatedKunjungan[];
  resepByKunjunganMap: Map<string, ResepObatItem[]>;
  resolveWbpForVisit: (v: CalculatedKunjungan) => WbpItem | undefined;
  getCanonicalPatientKey: (v: CalculatedKunjungan) => string;
  sortBy?: UniquePatientSortBy;
}): UniquePatientReportRow[] {
  const {
    visits,
    resepByKunjunganMap,
    resolveWbpForVisit,
    getCanonicalPatientKey,
    sortBy = 'terbanyak',
  } = params;

  type Acc = Omit<UniquePatientReportRow, 'clinicalHistoryText'> & {
    visitItems: Array<{ detail: UniquePatientVisitDetail; order: number }>;
  };

  const map = new Map<string, Acc>();

  for (let i = 0; i < visits.length; i++) {
    const v = visits[i];
    const resolvedWbp = resolveWbpForVisit(v);
    const key =
      getCanonicalPatientKey({ ...v, wbp: resolvedWbp }) ||
      `name:${(v.nama || '').trim().toLowerCase()}`;
    const visitMs = parseDateMs(v.tanggal) || 0;
    const blokVal = (resolvedWbp?.blok || v.wbp?.blok || '-').trim() || '-';
    const kamarVal = (v.kamar || resolvedWbp?.kamar || '-').trim() || '-';
    const detail = formatVisitClinicalDetail(v, resepByKunjunganMap.get(v.id) || []);

    let entry = map.get(key);
    if (!entry) {
      entry = {
        key,
        wbp: resolvedWbp,
        nama: (resolvedWbp?.nama || v.nama || '-').trim(),
        nik: (resolvedWbp?.nik || v.nik || '-').trim() || '-',
        noReg: (resolvedWbp?.no_reg_instansi || '-').trim() || '-',
        tanggalLahir: (resolvedWbp?.tanggal_lahir || '-').trim() || '-',
        alamat: (resolvedWbp?.alamat || '-').trim() || '-',
        blok: blokVal,
        kamar: kamarVal,
        batchBpjs: resolvedWbp?.batch_bpjs || v.batch_bpjs || 'Belum masuk batch',
        kunjunganCount: 0,
        firstVisitDate: v.tanggal,
        firstVisitMs: visitMs,
        lastVisitDate: v.tanggal,
        lastVisitMs: visitMs,
        visitDetails: [],
        visitItems: [],
        hasMenular: false,
        hasPerhatian: false,
      };
      map.set(key, entry);
    }

    entry.kunjunganCount += 1;
    if (visitMs <= entry.firstVisitMs || entry.firstVisitMs === 0) {
      entry.firstVisitMs = visitMs;
      entry.firstVisitDate = v.tanggal;
    }
    if (visitMs >= entry.lastVisitMs) {
      entry.lastVisitMs = visitMs;
      entry.lastVisitDate = v.tanggal;
      if (kamarVal !== '-') entry.kamar = kamarVal;
      if (blokVal !== '-') entry.blok = blokVal;
    }
    if (detail.hasMenular) entry.hasMenular = true;
    if (detail.isPerhatian) entry.hasPerhatian = true;
    entry.visitItems.push({ detail, order: i });
  }

  const rows: UniquePatientReportRow[] = Array.from(map.values()).map((entry) => {
    // Urutkan kronologis dari tanggal & jam terlama ke terbaru sesuai kesepakatan
    entry.visitItems.sort((a, b) => {
      if (a.detail.visitMs !== b.detail.visitMs) {
        return a.detail.visitMs - b.detail.visitMs;
      }
      if (a.detail.visitMinutes !== b.detail.visitMinutes) {
        return a.detail.visitMinutes - b.detail.visitMinutes;
      }
      if (a.detail.createdMs !== b.detail.createdMs) {
        return a.detail.createdMs - b.detail.createdMs;
      }
      return a.order - b.order;
    });
    const visitDetails = entry.visitItems.map((x) => x.detail);
    return {
      key: entry.key,
      wbp: entry.wbp,
      nama: entry.nama,
      nik: entry.nik,
      noReg: entry.noReg,
      tanggalLahir: entry.tanggalLahir,
      alamat: entry.alamat,
      blok: entry.blok,
      kamar: entry.kamar,
      batchBpjs: entry.batchBpjs,
      kunjunganCount: entry.kunjunganCount,
      firstVisitDate: entry.firstVisitDate,
      firstVisitMs: entry.firstVisitMs,
      lastVisitDate: entry.lastVisitDate,
      lastVisitMs: entry.lastVisitMs,
      visitDetails,
      clinicalHistoryText: formatPatientClinicalCellText(visitDetails),
      hasMenular: entry.hasMenular,
      hasPerhatian: entry.hasPerhatian,
    };
  });

  if (sortBy === 'nama') {
    rows.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  } else if (sortBy === 'terlama') {
    rows.sort((a, b) => a.firstVisitMs - b.firstVisitMs || a.nama.localeCompare(b.nama, 'id'));
  } else if (sortBy === 'terbaru') {
    rows.sort((a, b) => b.lastVisitMs - a.lastVisitMs || a.nama.localeCompare(b.nama, 'id'));
  } else {
    rows.sort(
      (a, b) =>
        b.kunjunganCount - a.kunjunganCount ||
        b.lastVisitMs - a.lastVisitMs ||
        a.nama.localeCompare(b.nama, 'id')
    );
  }

  return rows;
}

export function buildUniquePatientExcelSheetRows(params: {
  periodeLabel: string;
  subtitle?: string;
  rows: UniquePatientReportRow[];
  signatureDateText?: string;
}): {
  aoa: (string | number)[][];
  colWidths: { wch: number }[];
} {
  const { periodeLabel, subtitle, rows, signatureDateText } = params;
  const aoa: (string | number)[][] = [
    ['DAFTAR PASIEN UNIK KUNJUNGAN KLINIK RAWAT JALAN'],
    ['Klinik Pratama Lembaga Pemasyarakatan Kelas IIB Dompu'],
    [subtitle ? `${subtitle} | PERIODE: ${periodeLabel.toUpperCase()}` : `PERIODE: ${periodeLabel.toUpperCase()}`],
    [],
    UNIQUE_PATIENT_REPORT_HEADERS,
  ];

  rows.forEach((p, idx) => {
    aoa.push([
      idx + 1,
      p.nama,
      p.nik,
      p.noReg,
      p.tanggalLahir,
      p.alamat,
      p.clinicalHistoryText,
    ]);
  });

  aoa.push([]);
  aoa.push(['', '', '', '', '', 'Dompu, ' + (signatureDateText || formatLongDateWita())]);
  aoa.push(['', '', '', '', '', 'Dokter / Petugas Medis Klinik']);
  aoa.push([]);
  aoa.push([]);
  aoa.push(['', '', '', '', '', '(.......................................................)']);

  return {
    aoa,
    colWidths: UNIQUE_PATIENT_EXCEL_COL_WIDTHS,
  };
}
