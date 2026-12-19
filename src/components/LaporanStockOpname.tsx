/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClipboardCheck,
  Copy,
  Download,
  FileSpreadsheet,
  Printer,
  Search,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import KopSurat from './KopSurat';
import PageHeader from './ui/PageHeader';
import KpiStrip from './ui/KpiStrip';
import {
  DateRangePreset,
  detectActiveWitaPreset,
  formatLongDateWita,
  formatSetaraKotak,
  getWitaDateParts,
  getWitaPresetRange,
  getWitaTodayIso,
  inputFormatToDate,
  parseDate,
  parseIsoDateBounds,
  store,
  useStoreSync,
} from '../lib/storage';
import { copyToClipboard, showToast } from '../lib/feedback';
import { formatDecimalId, formatVialDanMl } from '../lib/pharmacyVialUtils';
import { exportReportToPdf, printIsolatedReport, CleanReportOptions } from '../lib/pdfReport';
import { MasterObatItem } from '../types';

type OpnameViewTab = 'mutasi' | 'saldo';
type DiffFilter = 'all' | 'plus' | 'minus' | 'zero';

export default function LaporanStockOpname() {
  const storeVersion = useStoreSync();

  const defaultMonth = useMemo(() => getWitaPresetRange('this_month'), []);
  const [startDate, setStartDate] = useState<string>(defaultMonth.start);
  const [endDate, setEndDate] = useState<string>(defaultMonth.end);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('all');
  const [activeTab, setActiveTab] = useState<OpnameViewTab>('mutasi');
  const [copySuccess, setCopySuccess] = useState(false);

  const coveredYears = useMemo(() => {
    const witaYear = getWitaDateParts().year;
    if (!startDate && !endDate) {
      const years = new Set<number>([witaYear]);
      store.getArchiveYearSummaries().forEach((y) => years.add(y.year));
      return Array.from(years);
    }
    const sy = parseInt((startDate || '').split('-')[0], 10);
    const ey = parseInt((endDate || '').split('-')[0], 10);
    if (!Number.isNaN(sy) && !Number.isNaN(ey)) {
      const minY = Math.min(sy, ey);
      const maxY = Math.max(sy, ey);
      const ys: number[] = [];
      for (let y = minY; y <= maxY && ys.length <= 15; y++) ys.push(y);
      return ys.length > 0 ? ys : [witaYear];
    }
    const years = new Set<number>([Number.isNaN(sy) ? (Number.isNaN(ey) ? witaYear : ey) : sy]);
    store.getArchiveYearSummaries().forEach((y) => years.add(y.year));
    return Array.from(years);
  }, [startDate, endDate, storeVersion]);

  useEffect(() => {
    const missingYears = coveredYears.filter(
      (y) => store.hasArchivedDataForYear(y) && !store.isArchiveYearLoaded(y)
    );
    if (missingYears.length === 0) return;
    void Promise.all(missingYears.map((y) => store.ensureArchiveYearLoaded(y)));
  }, [coveredYears, storeVersion]);

  const obatList = useMemo(() => store.getMasterObatList(), [storeVersion]);
  const mutasiList = useMemo(
    () => store.getStokMutasiListForYears(coveredYears),
    [coveredYears, storeVersion]
  );
  const stockSummary = useMemo(() => store.getStokAlertsSummary(), [storeVersion]);

  const obatMap = useMemo(() => {
    const map = new Map<string, MasterObatItem>();
    for (const o of obatList) map.set(o.id, o);
    return map;
  }, [obatList]);

  const activeObatList = useMemo(
    () =>
      obatList
        .filter((o) => o.aktif)
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    [obatList]
  );

  const activePreset = useMemo(
    () => detectActiveWitaPreset(startDate, endDate, ['today', 'this_month', 'last_month']),
    [startDate, endDate]
  );

  const handleShortcut = (
    preset: 'all' | Extract<DateRangePreset, 'today' | 'this_month' | 'last_month'>
  ) => {
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const range = getWitaPresetRange(preset);
    setStartDate(range.start);
    setEndDate(range.end);
  };

  const getStockStatus = (o: MasterObatItem): 'empty' | 'low' | 'safe' => {
    const stok = o.stok_saat_ini ?? 0;
    const min = o.stok_minimum ?? 10;
    if (stok <= 0) return 'empty';
    if (stok <= min) return 'low';
    return 'safe';
  };

  const filteredOpnameRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const { startMs, endMs } = parseIsoDateBounds(startDate, endDate);

    return mutasiList.filter((m) => {
      if (m.tipe !== 'opname') return false;
      if (startMs !== null || endMs !== null) {
        const d = parseDate(m.tanggal);
        if (!d) return false;
        const ms = d.getTime();
        if (startMs !== null && ms < startMs) return false;
        if (endMs !== null && ms > endMs) return false;
      }
      if (diffFilter === 'plus' && m.jumlah_perubahan <= 0) return false;
      if (diffFilter === 'minus' && m.jumlah_perubahan >= 0) return false;
      if (diffFilter === 'zero' && m.jumlah_perubahan !== 0) return false;

      if (!q) return true;
      return (
        (m.obat_nama || '').toLowerCase().includes(q) ||
        (m.keterangan || '').toLowerCase().includes(q) ||
        (m.tanggal || '').toLowerCase().includes(q)
      );
    });
  }, [mutasiList, startDate, endDate, diffFilter, searchTerm]);

  const filteredSaldoList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return activeObatList;
    return activeObatList.filter(
      (o) =>
        o.nama.toLowerCase().includes(q) ||
        o.kekuatan.toLowerCase().includes(q) ||
        o.satuan_terkecil.toLowerCase().includes(q)
    );
  }, [activeObatList, searchTerm]);

  const opnameStats = useMemo(() => {
    let plusTotal = 0;
    let minusTotal = 0;
    const uniqueObatIds = new Set<string>();
    for (const m of filteredOpnameRows) {
      uniqueObatIds.add(m.obat_id);
      if (m.jumlah_perubahan > 0) plusTotal += m.jumlah_perubahan;
      if (m.jumlah_perubahan < 0) minusTotal += Math.abs(m.jumlah_perubahan);
    }
    return {
      count: filteredOpnameRows.length,
      uniqueObatCount: uniqueObatIds.size,
      plusTotal,
      minusTotal,
    };
  }, [filteredOpnameRows]);

  const readablePeriode = useMemo(() => {
    if (!startDate && !endDate) return 'Semua Periode Riwayat Opname';
    if (startDate && endDate) {
      const s = inputFormatToDate(startDate);
      const e = inputFormatToDate(endDate);
      return s === e ? s : `${s} s/d ${e}`;
    }
    if (startDate) return `Mulai ${inputFormatToDate(startDate)}`;
    return `Sampai ${inputFormatToDate(endDate)}`;
  }, [startDate, endDate]);

  const formatSetaraFisik = (obatId: string, qty: number, fallbackUnit: string): string => {
    const obat = obatMap.get(obatId);
    if (!obat) return `${formatDecimalId(qty, 4)} ${fallbackUnit}`;
    if (qty <= 0) return `${formatDecimalId(qty, 4)} ${obat.satuan_terkecil}`;
    if ((obat.isi_per_vial_ml ?? 0) > 0 && obat.satuan_terkecil.toLowerCase() !== 'ml') {
      return formatVialDanMl(qty, obat.isi_per_vial_ml!, obat.satuan_terkecil, {
        includeBracketTotalMl: true,
        includeKotak: obat.isi_per_kotak > 1,
        isiPerKotak: obat.isi_per_kotak,
      });
    }
    return formatSetaraKotak(
      qty,
      obat.isi_per_kotak,
      obat.satuan_terkecil,
      obat.isi_per_strip ?? 0,
      obat.isi_per_vial_ml ?? 0
    );
  };

  const getReportOptions = (): CleanReportOptions => ({
    title: 'LAPORAN & BERITA ACARA STOCK OPNAME OBAT',
    subtitle: 'KLINIK PRATAMA LAPAS KELAS IIB DOMPU',
    periode: `Periode: ${readablePeriode}`,
    orientation: 'landscape',
    fileName: `Laporan_Stock_Opname_${getWitaTodayIso()}.pdf`,
    infoGrid: [
      { label: 'Periode Laporan', value: readablePeriode },
      {
        label: 'Catatan Penyesuaian Opname',
        value: `${opnameStats.count} catatan (${opnameStats.uniqueObatCount} obat)`,
      },
      {
        label: 'Total Selisih Opname',
        value: `+${formatDecimalId(opnameStats.plusTotal, 4)} / -${formatDecimalId(opnameStats.minusTotal, 4)} unit`,
      },
      {
        label: 'Posisi Stok Aktif Saat Ini',
        value: `${activeObatList.length} item (${stockSummary.lowCount} menipis, ${stockSummary.emptyCount} habis)`,
      },
    ],
    tables: [
      {
        sectionTitle: '1. Berita Acara Penyesuaian Stock Opname',
        headers: [
          'No',
          'Tanggal',
          'Nama Obat',
          'Satuan',
          'Saldo Sistem',
          'Stok Fisik',
          'Selisih',
          'Setara Kemasan (Fisik)',
          'Keterangan',
        ],
        rows: filteredOpnameRows.map((m, idx) => {
          const obat = obatMap.get(m.obat_id);
          const satuan = m.satuan_terkecil || obat?.satuan_terkecil || 'unit';
          return [
            idx + 1,
            m.tanggal,
            m.obat_nama || (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '-'),
            satuan,
            formatDecimalId(m.saldo_sebelum, 4),
            formatDecimalId(m.saldo_sesudah, 4),
            m.jumlah_perubahan > 0
              ? `+${formatDecimalId(m.jumlah_perubahan, 4)}`
              : formatDecimalId(m.jumlah_perubahan, 4),
            formatSetaraFisik(m.obat_id, Math.max(0, m.saldo_sesudah), satuan),
            m.keterangan || 'Stok Opname',
          ];
        }),
        alignCenterCols: [0, 1, 3],
        alignRightCols: [4, 5, 6],
        emptyMessage: `Tidak ada catatan penyesuaian Stock Opname pada periode "${readablePeriode}".`,
      },
      {
        sectionTitle: '2. Lampiran Saldo Persediaan Obat Aktif Saat Ini',
        headers: [
          'No',
          'Nama Obat',
          'Kekuatan / Sediaan',
          'Saldo Saat Ini',
          'Satuan',
          'Setara Kemasan',
          'Batas Minimum',
          'Status',
        ],
        rows: filteredSaldoList.map((o, idx) => {
          const stok = o.stok_saat_ini ?? 0;
          const status = getStockStatus(o);
          const statusLabel =
            status === 'empty' ? (stok < 0 ? 'Minus' : 'Habis') : status === 'low' ? 'Menipis' : 'Aman';
          return [
            idx + 1,
            o.nama,
            o.kekuatan,
            formatDecimalId(stok, 4),
            o.satuan_terkecil,
            stok > 0
              ? formatSetaraFisik(o.id, stok, o.satuan_terkecil)
              : `${formatDecimalId(stok, 4)} ${o.satuan_terkecil}`,
            formatDecimalId(o.stok_minimum ?? 10, 4),
            statusLabel,
          ];
        }),
        alignCenterCols: [0, 4, 7],
        alignRightCols: [3, 6],
        emptyMessage: 'Belum ada sediaan obat aktif.',
      },
    ],
    notes: [
      '1. Kolom Saldo Sistem menunjukkan jumlah tercatat pada sistem sesaat sebelum penyesuaian Stock Opname.',
      '2. Kolom Stok Fisik menunjukkan hasil penghitungan fisik aktual di ruang farmasi Klinik Pratama Lapas Dompu.',
      '3. Bagian 2 menyajikan posisi saldo akhir seluruh sediaan obat aktif hingga laporan ini dicetak.',
    ],
    signature: {
      showLeft: true,
      leftTitle: 'Mengetahui,',
      leftRole: 'Kepala Lembaga Pemasyarakatan Kelas IIB Dompu',
      rightRole: 'Petugas Farmasi / Dokter Penanggung Jawab Klinik',
      rightNip: 'Klinik Pratama Lapas Kelas IIB Dompu',
    },
  });

  const handleCopySheets = async () => {
    const lines: string[] = [];
    if (activeTab === 'mutasi') {
      lines.push(
        [
          'NO',
          'TANGGAL',
          'NAMA OBAT',
          'SATUAN',
          'SALDO SISTEM',
          'STOK FISIK',
          'SELISIH',
          'SETARA KEMASAN',
          'KETERANGAN',
        ].join('\t')
      );
      filteredOpnameRows.forEach((m, idx) => {
        const obat = obatMap.get(m.obat_id);
        const satuan = m.satuan_terkecil || obat?.satuan_terkecil || 'unit';
        lines.push(
          [
            idx + 1,
            m.tanggal,
            m.obat_nama || (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '-'),
            satuan,
            m.saldo_sebelum,
            m.saldo_sesudah,
            m.jumlah_perubahan,
            formatSetaraFisik(m.obat_id, Math.max(0, m.saldo_sesudah), satuan),
            m.keterangan || 'Stok Opname',
          ].join('\t')
        );
      });
    } else {
      lines.push(
        [
          'NO',
          'NAMA OBAT',
          'KEKUATAN',
          'SALDO SAAT INI',
          'SATUAN',
          'SETARA KEMASAN',
          'BATAS MINIMUM',
          'STATUS',
        ].join('\t')
      );
      filteredSaldoList.forEach((o, idx) => {
        const stok = o.stok_saat_ini ?? 0;
        const status = getStockStatus(o);
        const statusLabel =
          status === 'empty' ? (stok < 0 ? 'Minus' : 'Habis') : status === 'low' ? 'Menipis' : 'Aman';
        lines.push(
          [
            idx + 1,
            o.nama,
            o.kekuatan,
            stok,
            o.satuan_terkecil,
            stok > 0
              ? formatSetaraFisik(o.id, stok, o.satuan_terkecil)
              : `${formatDecimalId(stok, 4)} ${o.satuan_terkecil}`,
            o.stok_minimum ?? 10,
            statusLabel,
          ].join('\t')
        );
      });
    }
    const ok = await copyToClipboard(lines.join('\n'));
    if (ok) {
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 3000);
    }
  };

  const handleDownloadCsv = () => {
    const esc = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const csvRows: string[] = [];

    if (activeTab === 'mutasi') {
      csvRows.push(
        [
          'No',
          'Tanggal',
          'Nama Obat',
          'Satuan',
          'Saldo Sistem',
          'Stok Fisik',
          'Selisih',
          'Setara Kemasan',
          'Keterangan',
        ]
          .map(esc)
          .join(',')
      );
      filteredOpnameRows.forEach((m, idx) => {
        const obat = obatMap.get(m.obat_id);
        const satuan = m.satuan_terkecil || obat?.satuan_terkecil || 'unit';
        csvRows.push(
          [
            idx + 1,
            m.tanggal,
            m.obat_nama || (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '-'),
            satuan,
            m.saldo_sebelum,
            m.saldo_sesudah,
            m.jumlah_perubahan,
            formatSetaraFisik(m.obat_id, Math.max(0, m.saldo_sesudah), satuan),
            m.keterangan || 'Stok Opname',
          ]
            .map(esc)
            .join(',')
        );
      });
    } else {
      csvRows.push(
        [
          'No',
          'Nama Obat',
          'Kekuatan',
          'Saldo Saat Ini',
          'Satuan',
          'Setara Kemasan',
          'Batas Minimum',
          'Status',
        ]
          .map(esc)
          .join(',')
      );
      filteredSaldoList.forEach((o, idx) => {
        const stok = o.stok_saat_ini ?? 0;
        const status = getStockStatus(o);
        const statusLabel =
          status === 'empty' ? (stok < 0 ? 'Minus' : 'Habis') : status === 'low' ? 'Menipis' : 'Aman';
        csvRows.push(
          [
            idx + 1,
            o.nama,
            o.kekuatan,
            stok,
            o.satuan_terkecil,
            stok > 0
              ? formatSetaraFisik(o.id, stok, o.satuan_terkecil)
              : `${formatDecimalId(stok, 4)} ${o.satuan_terkecil}`,
            o.stok_minimum ?? 10,
            statusLabel,
          ]
            .map(esc)
            .join(',')
        );
      });
    }

    const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Laporan_Stock_Opname_${activeTab}_${getWitaTodayIso()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadExcel = () => {
    const wb = XLSX.utils.book_new();

    const opnameSheetRows: any[][] = [
      ['KLINIK PRATAMA LAPAS KELAS IIB DOMPU'],
      ['LAPORAN & BERITA ACARA STOCK OPNAME OBAT'],
      [`PERIODE: ${readablePeriode.toUpperCase()}`],
      [],
      [
        'NO',
        'TANGGAL',
        'NAMA OBAT',
        'SATUAN',
        'SALDO SISTEM',
        'STOK FISIK',
        'SELISIH (+/-)',
        'SETARA KEMASAN (FISIK)',
        'KETERANGAN',
      ],
    ];

    if (filteredOpnameRows.length === 0) {
      opnameSheetRows.push([
        '-',
        '-',
        `Tidak ada catatan penyesuaian Stock Opname pada periode ${readablePeriode}`,
        '-',
        0,
        0,
        0,
        '-',
        '-',
      ]);
    } else {
      filteredOpnameRows.forEach((m, idx) => {
        const obat = obatMap.get(m.obat_id);
        const satuan = m.satuan_terkecil || obat?.satuan_terkecil || 'unit';
        opnameSheetRows.push([
          idx + 1,
          m.tanggal,
          m.obat_nama || (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '-'),
          satuan,
          m.saldo_sebelum,
          m.saldo_sesudah,
          m.jumlah_perubahan,
          formatSetaraFisik(m.obat_id, Math.max(0, m.saldo_sesudah), satuan),
          m.keterangan || 'Stok Opname',
        ]);
      });
    }

    opnameSheetRows.push([]);
    opnameSheetRows.push(['', '', '', '', '', 'Dompu, ' + formatLongDateWita()]);
    opnameSheetRows.push(['', '', '', '', '', 'Petugas Farmasi / Dokter Penanggung Jawab']);
    opnameSheetRows.push([]);
    opnameSheetRows.push([]);
    opnameSheetRows.push(['', '', '', '', '', '(.......................................................)']);

    const wsOpname = XLSX.utils.aoa_to_sheet(opnameSheetRows);
    wsOpname['!cols'] = [
      { wch: 5 },
      { wch: 13 },
      { wch: 30 },
      { wch: 10 },
      { wch: 15 },
      { wch: 15 },
      { wch: 14 },
      { wch: 24 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, wsOpname, 'Berita Acara Opname');

    const saldoSheetRows: any[][] = [
      ['KLINIK PRATAMA LAPAS KELAS IIB DOMPU'],
      ['LAMPIRAN SALDO PERSEDIAAN OBAT AKTIF SAAT INI'],
      [`POSISI PER TANGGAL: ${formatLongDateWita().toUpperCase()}`],
      [],
      [
        'NO',
        'NAMA OBAT',
        'KEKUATAN',
        'SALDO SAAT INI',
        'SATUAN',
        'SETARA KEMASAN',
        'BATAS MINIMUM',
        'STATUS',
      ],
    ];
    filteredSaldoList.forEach((o, idx) => {
      const stok = o.stok_saat_ini ?? 0;
      const status = getStockStatus(o);
      const statusLabel =
        status === 'empty' ? (stok < 0 ? 'Minus' : 'Habis') : status === 'low' ? 'Menipis' : 'Aman';
      saldoSheetRows.push([
        idx + 1,
        o.nama,
        o.kekuatan,
        stok,
        o.satuan_terkecil,
        stok > 0
          ? formatSetaraFisik(o.id, stok, o.satuan_terkecil)
          : `${formatDecimalId(stok, 4)} ${o.satuan_terkecil}`,
        o.stok_minimum ?? 10,
        statusLabel,
      ]);
    });

    const wsSaldo = XLSX.utils.aoa_to_sheet(saldoSheetRows);
    wsSaldo['!cols'] = [
      { wch: 5 },
      { wch: 28 },
      { wch: 16 },
      { wch: 14 },
      { wch: 10 },
      { wch: 24 },
      { wch: 14 },
      { wch: 12 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSaldo, 'Saldo Fisik Saat Ini');

    XLSX.writeFile(wb, `Laporan_Stock_Opname_${getWitaTodayIso()}.xlsx`);
    showToast('Laporan Stock Opname berhasil diekspor ke Excel (2 sheet).', 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Farmasi & Obat"
        title="Laporan Stock Opname"
        description="Berita acara hasil penyesuaian stok fisik, rekap selisih opname per periode, dan lampiran saldo persediaan obat aktif."
        meta={
          <span className="font-mono">
            Periode <strong className="text-slate-700 dark:text-slate-200">{readablePeriode}</strong>
          </span>
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => void handleCopySheets()}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                copySuccess
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                  : 'bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              {copySuccess ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copySuccess ? 'Tersalin!' : 'Salin Google Sheets'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh CSV</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadExcel}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Unduh .xlsx</span>
            </button>

            <button
              type="button"
              onClick={() => void exportReportToPdf(getReportOptions())}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </button>

            <button
              type="button"
              onClick={() => printIsolatedReport(getReportOptions())}
              className="px-3.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Laporan</span>
            </button>
          </>
        }
        toolbar={
          <div className="space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              {/* Date Range */}
              <div className="lg:col-span-4 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Dari Tanggal Opname
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-teal-500 font-mono"
                  />
                </div>
                <span className="hidden sm:inline text-slate-400 mt-5">s/d</span>
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Sampai Tanggal
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-teal-500 font-mono"
                  />
                </div>
              </div>

              {/* Quick Shortcuts */}
              <div className="lg:col-span-4">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pintasan Periode
                </label>
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'today', label: 'Hari ini' },
                      { id: 'this_month', label: 'Bulan ini' },
                      { id: 'last_month', label: 'Bulan lalu' },
                    ] as const
                  ).map((shortcut) => {
                    const isSelected =
                      shortcut.id === 'all'
                        ? !startDate && !endDate
                        : activePreset === shortcut.id;
                    return (
                      <button
                        key={shortcut.id}
                        type="button"
                        onClick={() => handleShortcut(shortcut.id)}
                        className={`px-2.5 py-1.5 rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/60 text-teal-800 dark:text-teal-300 font-semibold border-teal-200 dark:border-teal-800'
                            : 'bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {shortcut.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Search & Diff Filter */}
              <div className="lg:col-span-4 flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 min-w-0">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Cari Obat / Keterangan
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Nama obat atau keterangan..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    />
                  </div>
                </div>
                {activeTab === 'mutasi' && (
                  <div className="sm:w-36 shrink-0">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Jenis Selisih
                    </label>
                    <select
                      value={diffFilter}
                      onChange={(e) => setDiffFilter(e.target.value as DiffFilter)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    >
                      <option value="all">Semua Selisih</option>
                      <option value="plus">Bertambah (+)</option>
                      <option value="minus">Berkurang (-)</option>
                      <option value="zero">Sesuai (0)</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          </div>
        }
      />

      <KpiStrip
        columns={4}
        className="no-print print:hidden"
        items={[
          {
            id: 'catatan-opname',
            label: 'Catatan Opname Periode',
            value: opnameStats.count.toLocaleString('id-ID'),
            unit: 'penyesuaian',
            tone: 'teal',
            icon: <ClipboardCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
            hint: `${opnameStats.uniqueObatCount} jenis obat disesuaikan`,
          },
          {
            id: 'selisih-plus',
            label: 'Total Penyesuaian (+)',
            value: `+${formatDecimalId(opnameStats.plusTotal, 4)}`,
            unit: 'unit',
            tone: 'default',
            hint: 'Stok fisik lebih besar dari sistem',
          },
          {
            id: 'selisih-minus',
            label: 'Total Penyesuaian (-)',
            value: `-${formatDecimalId(opnameStats.minusTotal, 4)}`,
            unit: 'unit',
            tone: opnameStats.minusTotal > 0 ? 'amber' : 'default',
            hint: 'Stok fisik lebih kecil dari sistem',
          },
          {
            id: 'saldo-aktif',
            label: 'Obat Aktif Saat Ini',
            value: activeObatList.length.toLocaleString('id-ID'),
            unit: 'item',
            tone: stockSummary.emptyCount > 0 ? 'rose' : 'indigo',
            hint: `${stockSummary.emptyCount} habis · ${stockSummary.lowCount} menipis`,
          },
        ]}
      />

      {/* Tabs Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-800 rounded-lg p-1 border border-slate-200 dark:border-slate-700 text-xs w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('mutasi')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'mutasi'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            A. Berita Acara Opname ({filteredOpnameRows.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('saldo')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'saldo'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            B. Lampiran Saldo Stok Fisik ({filteredSaldoList.length})
          </button>
        </div>

        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Ekspor PDF, Cetak, dan Excel otomatis menyertakan kedua bagian sekaligus.
        </span>
      </div>

      {/* Printable Document Preview */}
      <div className="print-sheet bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden p-4 md:p-6 print:p-0 print:border-none print:shadow-none print:bg-white print:text-black print:overflow-visible">
        <KopSurat
          className="mb-4"
          subTitle={
            activeTab === 'mutasi'
              ? 'LAPORAN & BERITA ACARA STOCK OPNAME OBAT'
              : 'LAMPIRAN SALDO PERSEDIAAN OBAT AKTIF (STOCK OPNAME)'
          }
        />

        <div className="text-center text-xs mb-4 text-slate-600 dark:text-slate-400 print:text-black">
          <p className="font-semibold">PERIODE: {readablePeriode.toUpperCase()}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Sumber Data: Pemeriksaan Fisik &amp; Mutasi Stok Opname Klinik Pratama Lapas Kelas IIB Dompu
          </p>
        </div>

        {activeTab === 'mutasi' ? (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden print:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOpnameRows.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 italic">
                  Tidak ada catatan penyesuaian Stock Opname pada periode {readablePeriode}.
                </div>
              ) : (
                filteredOpnameRows.map((m, idx) => {
                  const obat = obatMap.get(m.obat_id);
                  const satuan = m.satuan_terkecil || obat?.satuan_terkecil || 'unit';
                  return (
                    <div key={m.id} className="py-3 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[11px] font-mono text-slate-400 mr-1.5">#{idx + 1}</span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {m.obat_nama || (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '-')}
                          </span>
                        </div>
                        <span
                          className={`font-mono tabular-nums font-bold shrink-0 ${
                            m.jumlah_perubahan > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : m.jumlah_perubahan < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-500'
                          }`}
                        >
                          {m.jumlah_perubahan > 0
                            ? `+${formatDecimalId(m.jumlah_perubahan, 4)}`
                            : formatDecimalId(m.jumlah_perubahan, 4)}{' '}
                          {satuan}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span>{m.tanggal}</span>
                        <span>
                          Sistem: {formatDecimalId(m.saldo_sebelum, 4)} → Fisik:{' '}
                          {formatDecimalId(m.saldo_sesudah, 4)} {satuan}
                        </span>
                      </div>
                      {m.keterangan && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {m.keterangan}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop & Print Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse select-all print:text-[11px]">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 print:bg-gray-100 print:text-black font-semibold border-b-2 border-slate-300 dark:border-slate-700 print:border-black">
                  <tr>
                    <th className="py-2 px-2 w-10 text-center border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      No
                    </th>
                    <th className="py-2 px-2.5 text-center border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Tanggal
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Nama Obat (Nama + Kekuatan)
                    </th>
                    <th className="py-2 px-2.5 text-center border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Satuan
                    </th>
                    <th className="py-2 px-3 text-right border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Saldo Sistem
                    </th>
                    <th className="py-2 px-3 text-right border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Stok Fisik
                    </th>
                    <th className="py-2 px-3 text-right border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Selisih
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Setara Kemasan (Fisik)
                    </th>
                    <th className="py-2 px-3">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 print:divide-gray-300">
                  {filteredOpnameRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400 italic">
                        Tidak ada catatan penyesuaian Stock Opname pada periode {readablePeriode}. Buka tab B untuk meninjau saldo stok fisik terkini.
                      </td>
                    </tr>
                  ) : (
                    filteredOpnameRows.map((m, idx) => {
                      const obat = obatMap.get(m.obat_id);
                      const satuan = m.satuan_terkecil || obat?.satuan_terkecil || 'unit';
                      return (
                        <tr
                          key={m.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-500 border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2.5 text-center font-mono tabular-nums text-slate-600 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 print:border-gray-200 whitespace-nowrap">
                            {m.tanggal}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {m.obat_nama || (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '-')}
                          </td>
                          <td className="py-2 px-2.5 text-center text-slate-600 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {satuan}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {formatDecimalId(m.saldo_sebelum, 4)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {formatDecimalId(m.saldo_sesudah, 4)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono tabular-nums font-bold border-r border-slate-100 dark:border-slate-800 print:border-gray-200 ${
                              m.jumlah_perubahan > 0
                                ? 'text-emerald-700 dark:text-emerald-400 print:text-black'
                                : m.jumlah_perubahan < 0
                                  ? 'text-rose-700 dark:text-rose-400 print:text-black'
                                  : 'text-slate-400'
                            }`}
                          >
                            {m.jumlah_perubahan > 0
                              ? `+${formatDecimalId(m.jumlah_perubahan, 4)}`
                              : formatDecimalId(m.jumlah_perubahan, 4)}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {formatSetaraFisik(m.obat_id, Math.max(0, m.saldo_sesudah), satuan)}
                          </td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                            {m.keterangan || 'Stok Opname'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            {/* Mobile Cards Saldo */}
            <div className="md:hidden print:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSaldoList.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 italic">
                  Tidak ada data obat aktif yang cocok dengan pencarian.
                </div>
              ) : (
                filteredSaldoList.map((o, idx) => {
                  const stok = o.stok_saat_ini ?? 0;
                  const status = getStockStatus(o);
                  return (
                    <div key={o.id} className="py-3 space-y-1 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[11px] font-mono text-slate-400 mr-1.5">#{idx + 1}</span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {o.nama} {o.kekuatan}
                          </span>
                        </div>
                        <span
                          className={`font-mono tabular-nums font-bold shrink-0 ${
                            status === 'empty'
                              ? 'text-rose-600 dark:text-rose-400'
                              : status === 'low'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-teal-700 dark:text-teal-300'
                          }`}
                        >
                          {formatDecimalId(stok, 4)} {o.satuan_terkecil}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span>
                          {stok > 0
                            ? formatSetaraFisik(o.id, stok, o.satuan_terkecil)
                            : `${formatDecimalId(stok, 4)} ${o.satuan_terkecil}`}
                        </span>
                        <span>Min: {formatDecimalId(o.stok_minimum ?? 10, 4)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop & Print Saldo Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse select-all print:text-[11px]">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 print:bg-gray-100 print:text-black font-semibold border-b-2 border-slate-300 dark:border-slate-700 print:border-black">
                  <tr>
                    <th className="py-2 px-2 w-10 text-center border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      No
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Nama Obat
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Kekuatan / Sediaan
                    </th>
                    <th className="py-2 px-3 text-right border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Saldo Saat Ini
                    </th>
                    <th className="py-2 px-2.5 text-center border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Satuan
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Setara Kemasan
                    </th>
                    <th className="py-2 px-3 text-right border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Batas Min.
                    </th>
                    <th className="py-2 px-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 print:divide-gray-300">
                  {filteredSaldoList.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400 italic">
                        Tidak ada data obat aktif yang sesuai pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredSaldoList.map((o, idx) => {
                      const stok = o.stok_saat_ini ?? 0;
                      const status = getStockStatus(o);
                      const statusLabel =
                        status === 'empty'
                          ? stok < 0
                            ? 'Minus'
                            : 'Habis'
                          : status === 'low'
                            ? 'Menipis'
                            : 'Aman';
                      return (
                        <tr
                          key={o.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-500 border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {o.nama}
                          </td>
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {o.kekuatan}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono tabular-nums font-bold border-r border-slate-100 dark:border-slate-800 print:border-gray-200 ${
                              status === 'empty'
                                ? 'text-rose-700 dark:text-rose-400 print:text-black'
                                : status === 'low'
                                  ? 'text-amber-700 dark:text-amber-400 print:text-black'
                                  : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {formatDecimalId(stok, 4)}
                          </td>
                          <td className="py-2 px-2.5 text-center text-slate-600 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {o.satuan_terkecil}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {stok > 0
                              ? formatSetaraFisik(o.id, stok, o.satuan_terkecil)
                              : `${formatDecimalId(stok, 4)} ${o.satuan_terkecil}`}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                            {formatDecimalId(o.stok_minimum ?? 10, 4)}
                          </td>
                          <td
                            className={`py-2 px-2.5 text-center font-semibold ${
                              status === 'empty'
                                ? 'text-rose-700 dark:text-rose-400 print:text-black'
                                : status === 'low'
                                  ? 'text-amber-700 dark:text-amber-400 print:text-black'
                                  : 'text-emerald-700 dark:text-emerald-400 print:text-black'
                            }`}
                          >
                            {statusLabel}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Signature Block */}
        <div className="mt-8 pt-4 border-t border-slate-100 dark:border-slate-800 print:border-none grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-slate-700 dark:text-slate-300 print:text-black">
          <div className="text-center">
            <p>Mengetahui,</p>
            <p className="font-semibold">Kepala Lembaga Pemasyarakatan Kelas IIB Dompu</p>
            <div className="h-16" />
            <p className="font-bold underline">(.......................................................)</p>
          </div>
          <div className="text-center">
            <p>Dompu, {formatLongDateWita()}</p>
            <p className="font-semibold">Petugas Farmasi / Dokter Penanggung Jawab Klinik</p>
            <div className="h-16" />
            <p className="font-bold underline">(.......................................................)</p>
            <p className="text-[11px] text-slate-500 print:text-gray-600 mt-0.5">
              Klinik Pratama Lapas Kelas IIB Dompu
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
