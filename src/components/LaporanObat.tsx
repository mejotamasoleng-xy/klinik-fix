/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  Download,
  Copy,
  Printer,
  Check,
  Filter,
  ArrowUpDown,
  Archive,
  FileText,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  store,
  parseDate,
  formatLongDateWita,
  getWitaDateParts,
  getWitaTodayIso,
  DateRangePreset,
  getWitaPresetRange,
  detectActiveWitaPreset,
} from '../lib/storage';
import { CalculatedKunjungan } from '../types';
import { exportReportToPdf, printIsolatedReport, CleanReportOptions } from '../lib/pdfReport';
import { exportReportToWord } from '../lib/wordReport';
import {
  MedicineSummarySortBy,
  buildMedicineDailyRows,
  buildMedicineSummaryRows,
  normalizeObatIdentityKey,
} from '../lib/medicineReportUtils';
import { copyToClipboard, showToast } from '../lib/feedback';
import KopSurat from './KopSurat';
import PageHeader from './ui/PageHeader';
import KpiStrip from './ui/KpiStrip';

type LaporanTab = 'ringkasan' | 'harian';

export default function LaporanObat() {
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    const unsubscribe = store.subscribe(() => {
      setDataVersion((v) => v + 1);
    });
    return unsubscribe;
  }, []);

  const [activeTab, setActiveTab] = useState<LaporanTab>('ringkasan');
  const [copySuccess, setCopySuccess] = useState<boolean>(false);

  // Date Filters (default: Bulan ini WITA)
  const witaNow = getWitaDateParts();
  const currentYear = witaNow.year;
  const currentMonth = witaNow.month;
  const todayStr = getWitaTodayIso();
  const firstDayOfMonthStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`;

  const [startDate, setStartDate] = useState<string>(firstDayOfMonthStr);
  const [endDate, setEndDate] = useState<string>(todayStr);

  // Medicine Filter (Multiselect)
  const [selectedObatIds, setSelectedObatIds] = useState<string[]>([]);
  const [obatDropdownOpen, setObatDropdownOpen] = useState(false);
  const [obatSearchQuery, setObatSearchQuery] = useState('');

  // Sorting for Tab A (Ringkasan per Obat)
  const [sortBy, setSortBy] = useState<MedicineSummarySortBy>('name_asc');

  // Print Mode State
  const [isPrintPreview, setIsPrintPreview] = useState(false);
  const [isLoadingArchive, setIsLoadingArchive] = useState(false);

  const coveredYears = useMemo(() => {
    const startYear = parseInt((startDate || '').split('-')[0], 10);
    const endYear = parseInt((endDate || '').split('-')[0], 10);
    if (!Number.isNaN(startYear) && !Number.isNaN(endYear)) {
      const minY = Math.min(startYear, endYear);
      const maxY = Math.max(startYear, endYear);
      const years: number[] = [];
      for (let y = minY; y <= maxY && years.length <= 15; y++) {
        years.push(y);
      }
      return years.length > 0 ? years : [currentYear];
    }
    return [currentYear];
  }, [startDate, endDate, currentYear]);

  const hasArchiveInPeriod = useMemo(
    () => coveredYears.some((y) => store.hasArchivedDataForYear(y)),
    [coveredYears, dataVersion]
  );

  useEffect(() => {
    const missingYears = coveredYears.filter(
      (y) => store.hasArchivedDataForYear(y) && !store.isArchiveYearLoaded(y)
    );
    if (missingYears.length === 0) {
      setIsLoadingArchive(false);
      return;
    }
    let cancelled = false;
    setIsLoadingArchive(true);
    void Promise.all(missingYears.map((y) => store.ensureArchiveYearLoaded(y))).finally(() => {
      if (!cancelled) setIsLoadingArchive(false);
    });
    return () => {
      cancelled = true;
    };
  }, [coveredYears, dataVersion]);

  // Master Data (auto-refreshes when dataVersion increments)
  const masterObatList = useMemo(() => store.getMasterObatList(), [dataVersion]);
  const obsMedData = useMemo(
    () => store.getObservasiMedicineReportData(coveredYears),
    [coveredYears, dataVersion]
  );
  const allVisits = useMemo(
    () => [...store.getCalculatedKunjunganForYears(coveredYears, false), ...obsMedData.syntheticVisits],
    [coveredYears, dataVersion, obsMedData]
  );
  const allResep = useMemo(
    () => [...store.getResepObatListForYears(coveredYears), ...obsMedData.resepEntries],
    [coveredYears, dataVersion, obsMedData]
  );

  // Helper date shortcuts (WITA)
  const handleShortcut = (type: 'today' | 'yesterday' | 'this_month' | 'last_month') => {
    const range = getWitaPresetRange(type);
    setStartDate(range.start);
    setEndDate(range.end);
  };

  const activeDateShortcut = useMemo(
    () =>
      detectActiveWitaPreset(startDate, endDate, [
        'today',
        'yesterday',
        'this_month',
        'last_month',
      ]),
    [startDate, endDate]
  );

  // Human readable period label
  const readablePeriodLabel = useMemo(() => {
    if (!startDate || !endDate) return 'Semua Periode';
    const sParts = startDate.split('-');
    const eParts = endDate.split('-');
    const formatIndo = (parts: string[]) => {
      if (parts.length !== 3) return '';
      const months = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
      ];
      const mIdx = parseInt(parts[1], 10) - 1;
      return `${parseInt(parts[2], 10)} ${months[mIdx] || ''} ${parts[0]}`;
    };
    if (startDate === endDate) {
      return formatIndo(sParts);
    }
    return `${formatIndo(sParts)} s/d ${formatIndo(eParts)}`;
  }, [startDate, endDate]);

  // Filtered Visits based on TANGGAL KUNJUNGAN
  const visitsInDateRange = useMemo(() => {
    if (!startDate || !endDate) return allVisits;
    const parseIsoLocal = (iso: string) => {
      const parts = iso.split('-').map(Number);
      if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
        return new Date(parts[0], parts[1] - 1, parts[2]);
      }
      return new Date(iso);
    };
    const start = parseIsoLocal(startDate);
    start.setHours(0, 0, 0, 0);
    const end = parseIsoLocal(endDate);
    end.setHours(23, 59, 59, 999);

    return allVisits.filter((v) => {
      const d = parseDate(v.tanggal);
      if (!d) return false;
      return d >= start && d <= end;
    });
  }, [allVisits, startDate, endDate]);

  // Map of valid visit IDs in period
  const visitMap = useMemo(() => {
    const map = new Map<string, CalculatedKunjungan>();
    visitsInDateRange.forEach((v) => map.set(v.id, v));
    return map;
  }, [visitsInDateRange]);

  // Resep entries that belong to visits in the date range (filter per obat dilakukan di builder agar ID duplikat nama+kekuatan ikut terjaring)
  const filteredResepEntries = useMemo(() => {
    return allResep.filter((r) => {
      if (!visitMap.has(r.kunjungan_id)) return false;
      return r.jumlah_diberikan > 0;
    });
  }, [allResep, visitMap]);

  // =========================================================================
  // TAB A: RINGKASAN PER OBAT (Semua obat aktif di Master Obat + Sisa Stok)
  // =========================================================================
  const ringkasanData = useMemo(
    () =>
      buildMedicineSummaryRows({
        masterObatList,
        resepEntries: filteredResepEntries,
        visitMap,
        selectedObatIds,
        sortBy,
      }),
    [masterObatList, filteredResepEntries, visitMap, selectedObatIds, sortBy]
  );

  const obatSummaryStats = useMemo(() => {
    let itemsWithOutgoing = 0;
    let lowStockCount = 0;
    for (let i = 0; i < ringkasanData.length; i++) {
      if (ringkasanData[i].totalKeluar > 0) itemsWithOutgoing += 1;
      if (ringkasanData[i].isLowStock) lowStockCount += 1;
    }
    return {
      totalItemsDisplayed: ringkasanData.length,
      itemsWithOutgoing,
      lowStockCount,
    };
  }, [ringkasanData]);

  // =========================================================================
  // TAB B: RINCIAN PER HARI (Kolom ringkas + Sisa Stok)
  // =========================================================================
  const harianData = useMemo(
    () =>
      buildMedicineDailyRows({
        masterObatList,
        resepEntries: filteredResepEntries,
        visitMap,
        selectedObatIds,
      }),
    [masterObatList, filteredResepEntries, visitMap, selectedObatIds]
  );

  // =========================================================================
  // ACTIONS: COPY TABLE (TSV FOR GOOGLE SHEETS)
  // =========================================================================
  const handleCopyTable = async () => {
    try {
      const lines: string[] = [];

      if (activeTab === 'ringkasan') {
        lines.push(['No', 'Nama Obat', 'Total Keluar', 'Sisa Stok'].join('\t'));
        ringkasanData.forEach((row) => {
          lines.push([row.no, row.namaObatLengkap, row.totalKeluarLabel, row.sisaStokLabel].join('\t'));
        });
      } else {
        lines.push(['No', 'Tanggal', 'Nama Obat', 'Total Keluar', 'Sisa Stok'].join('\t'));
        harianData.forEach((row) => {
          lines.push(
            [row.no, row.tanggal, row.namaObatLengkap, row.totalKeluarLabel, row.sisaStokLabel].join('\t')
          );
        });
      }

      const copied = await copyToClipboard(lines.join('\r\n'));
      if (copied) {
        setCopySuccess(true);
        showToast('Tabel laporan obat berhasil disalin ke clipboard.', 'success');
        setTimeout(() => setCopySuccess(false), 3500);
      } else {
        showToast('Gagal menyalin otomatis. Gunakan tombol Unduh CSV / Excel.', 'error');
      }
    } catch (err) {
      console.error('Copy failed', err);
      showToast('Gagal menyalin otomatis. Gunakan tombol Unduh CSV / Excel.', 'error');
    }
  };

  // =========================================================================
  // ACTIONS: DOWNLOAD CSV (UTF-8 WITH BOM FOR EXCEL)
  // =========================================================================
  const handleDownloadCsv = () => {
    const lines: string[] = [];
    const escapeCsv = (str: any) => {
      const text = String(str ?? '').replace(/"/g, '""');
      return `"${text}"`;
    };

    if (activeTab === 'ringkasan') {
      lines.push(['No', 'Nama Obat', 'Total Keluar', 'Sisa Stok'].map(escapeCsv).join(','));
      ringkasanData.forEach((row) => {
        lines.push(
          [row.no, row.namaObatLengkap, row.totalKeluarLabel, row.sisaStokLabel].map(escapeCsv).join(',')
        );
      });
    } else {
      lines.push(['No', 'Tanggal', 'Nama Obat', 'Total Keluar', 'Sisa Stok'].map(escapeCsv).join(','));
      harianData.forEach((row) => {
        lines.push(
          [row.no, row.tanggal, row.namaObatLengkap, row.totalKeluarLabel, row.sisaStokLabel]
            .map(escapeCsv)
            .join(',')
        );
      });
    }

    // Prepend UTF-8 BOM (\uFEFF) so Excel opens UTF-8 Indonesian text correctly
    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LAPORAN_OBAT_${activeTab.toUpperCase()}_${startDate}_sd_${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // =========================================================================
  // ACTIONS: DOWNLOAD EXCEL (.XLSX)
  // =========================================================================
  const handleDownloadExcel = () => {
    const wb = XLSX.utils.book_new();

    const titleRow = [`LAPORAN PEMAKAIAN & SISA STOK OBAT KLINIK LAPAS KELAS IIB DOMPU`];
    const periodRow = [`PERIODE: ${readablePeriodLabel.toUpperCase()}`];
    const emptyRow: any[] = [];

    if (activeTab === 'ringkasan') {
      const rows: any[][] = [
        titleRow,
        periodRow,
        [`TABEL RINGKASAN PEMAKAIAN & SISA STOK PER OBAT`],
        emptyRow,
        ['NO', 'NAMA OBAT', 'TOTAL KELUAR', 'SISA STOK'],
      ];

      ringkasanData.forEach((r) => {
        rows.push([r.no, r.namaObatLengkap, r.totalKeluarLabel, r.sisaStokLabel]);
      });

      rows.push(emptyRow);
      rows.push(['', '', 'Dompu, ' + formatLongDateWita()]);
      rows.push(['', '', 'Dokter Penanggung Jawab / Petugas Medis']);
      rows.push(emptyRow);
      rows.push(emptyRow);
      rows.push(['', '', '(.......................................................)']);

      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Ringkasan Obat');
    } else {
      const rows: any[][] = [
        titleRow,
        periodRow,
        [`TABEL RINCIAN PENGELUARAN OBAT HARIAN`],
        emptyRow,
        ['NO', 'TANGGAL KUNJUNGAN', 'NAMA OBAT', 'TOTAL KELUAR', 'SISA STOK'],
      ];

      harianData.forEach((r) => {
        rows.push([r.no, r.tanggal, r.namaObatLengkap, r.totalKeluarLabel, r.sisaStokLabel]);
      });

      rows.push(emptyRow);
      rows.push(['', '', '', 'Dompu, ' + formatLongDateWita()]);
      rows.push(['', '', '', 'Dokter Penanggung Jawab / Petugas Medis']);
      rows.push(emptyRow);
      rows.push(emptyRow);
      rows.push(['', '', '', '(.......................................................)']);

      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Rincian Harian');
    }

    XLSX.writeFile(wb, `LAPORAN_OBAT_${activeTab.toUpperCase()}_${startDate}_sd_${endDate}.xlsx`);
  };

  // =========================================================================
  // ACTIONS: CLEAN REPORT OPTIONS (ISOLATED PRINT, PDF & WORD .DOCX EXPORT)
  // =========================================================================
  const getReportOptions = (): CleanReportOptions => {
    const baseNotes = [
      '1. Data total keluar dihitung murni dari jumlah riil pengeluaran obat kepada pasien pada Input Harian Pelayanan Medis dan pemantauan berkala Ruang Observasi.',
      '2. Penulisan kemasan kotak & strip menggunakan pembagian bulat isi per kotak dan isi per strip dengan total satuan dalam tanda kurung.',
      '3. Kolom Sisa Stok menampilkan posisi saldo terkini pada Master Obat saat laporan dicetak/diunduh.',
    ];

    if (activeTab === 'ringkasan') {
      return {
        title: 'LAPORAN REKAPITULASI PEMAKAIAN & SISA STOK OBAT RAWAT JALAN',
        subtitle: 'Sumber Data: Catatan Input Harian, Ruang Observasi & Master Stok Obat Klinik Pratama Lapas Kelas IIB Dompu',
        periode: `PERIODE: ${readablePeriodLabel.toUpperCase()}`,
        orientation: 'portrait',
        fileName: `LAPORAN_OBAT_RINGKASAN_${startDate}_sd_${endDate}`,
        tables: [
          {
            headers: ['No', 'Nama Obat (Nama + Kekuatan)', 'Total Keluar', 'Sisa Stok'],
            rows: ringkasanData.map((r) => [
              r.no,
              r.namaObatLengkap,
              r.totalKeluarLabel,
              r.sisaStokLabel,
            ]),
            alignCenterCols: [0],
            emptyMessage: `Tidak ada data obat aktif yang sesuai filter pada periode ${readablePeriodLabel}.`,
          },
        ],
        notes: baseNotes,
        signature: {
          rightRole: 'Dokter Penanggung Jawab Klinik / Petugas Farmasi',
          rightNip: 'Klinik Pratama Lapas Kelas IIB Dompu',
        },
      };
    }

    return {
      title: 'LAPORAN RINCIAN PENGELUARAN & SISA STOK OBAT HARIAN',
      subtitle: 'Sumber Data: Catatan Input Harian, Ruang Observasi & Master Stok Obat Klinik Pratama Lapas Kelas IIB Dompu',
      periode: `PERIODE: ${readablePeriodLabel.toUpperCase()}`,
      orientation: 'portrait',
      fileName: `LAPORAN_OBAT_HARIAN_${startDate}_sd_${endDate}`,
      tables: [
        {
          headers: ['No', 'Tanggal', 'Nama Obat', 'Total Keluar', 'Sisa Stok'],
          rows: harianData.map((r) => [
            r.no,
            r.tanggal,
            r.namaObatLengkap,
            r.totalKeluarLabel,
            r.sisaStokLabel,
          ]),
          alignCenterCols: [0, 1],
          emptyMessage: `Tidak ada rincian obat yang keluar pada periode ${readablePeriodLabel}.`,
        },
      ],
      notes: baseNotes,
      signature: {
        rightRole: 'Dokter Penanggung Jawab Klinik / Petugas Farmasi',
        rightNip: 'Klinik Pratama Lapas Kelas IIB Dompu',
      },
    };
  };

  const handlePrint = () => {
    setIsPrintPreview(true);
    printIsolatedReport(getReportOptions());
  };

  const handleDownloadPdf = () => {
    void exportReportToPdf(getReportOptions());
  };

  const handleDownloadWord = () => {
    void exportReportToWord(getReportOptions());
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Farmasi & Obat"
        title="Laporan Pengeluaran & Pemakaian Obat"
        meta={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <span>Periode {readablePeriodLabel}</span>
            {(isLoadingArchive || hasArchiveInPeriod) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300 font-medium">
                  <Archive className="w-3 h-3" />
                  <span>{isLoadingArchive ? 'Memuat data arsip...' : 'Termasuk arsip'}</span>
                </span>
              </>
            )}
          </span>
        }
        description="Rekapitulasi resmi pengeluaran sediaan obat dan sisa stok terkini berdasarkan catatan pelayanan medis dan Master Obat."
        actions={
          <>
            <button
              type="button"
              onClick={handleCopyTable}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                copySuccess
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                  : 'bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
              title="Salin tabel tab-separated untuk langsung di-paste ke Google Sheets"
            >
              {copySuccess ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copySuccess ? 'Tersalin!' : 'Salin Sheet'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap shrink-0"
              title="Unduh format CSV dengan encoding UTF-8 BOM"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadExcel}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap shrink-0"
              title="Unduh file Microsoft Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.xlsx</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadWord}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-indigo-700 dark:text-indigo-300 rounded-lg text-xs font-medium flex items-center gap-1.5 border border-indigo-200 dark:border-indigo-800/80 transition-colors whitespace-nowrap shrink-0"
              title="Unduh dokumen Microsoft Word (.docx) resmi dengan Kop Surat & Tanda Tangan"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Unduh Word</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap shrink-0"
              title="Unduh langsung dokumen laporan resmi berformat .pdf dengan Kop Surat"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Cetak laporan bersih dengan Kop Surat Resmi"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Laporan</span>
            </button>
          </>
        }
        toolbar={
          <div className="space-y-3">
            {copySuccess && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Tabel berhasil disalin.</strong> Tekan <strong>Ctrl + V</strong> pada Google Sheets atau Excel.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Date Range Inputs */}
              <div className="md:col-span-5 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Dari Tanggal (Kunjungan)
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
              <div className="md:col-span-4 flex flex-col justify-end">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pintasan Periode
                </label>
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  {(
                    [
                      { id: 'today', label: 'Hari ini' },
                      { id: 'yesterday', label: 'Kemarin' },
                      { id: 'this_month', label: 'Bulan ini' },
                      { id: 'last_month', label: 'Bulan lalu' },
                    ] as { id: Extract<DateRangePreset, 'today' | 'yesterday' | 'this_month' | 'last_month'>; label: string }[]
                  ).map((shortcut) => {
                    const isSelected = activeDateShortcut === shortcut.id;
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

              {/* Filter Obat (Multiselect Dropdown) */}
              <div className="md:col-span-3 flex flex-col justify-end relative">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Filter Obat ({selectedObatIds.length ? `${selectedObatIds.length} dipilih` : 'Semua'})
                </label>
                <button
                  type="button"
                  onClick={() => setObatDropdownOpen(!obatDropdownOpen)}
                  className="w-full px-2.5 py-1.5 text-xs text-left bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-between text-slate-800 dark:text-slate-200"
                >
                  <span className="truncate">
                    {selectedObatIds.length === 0
                      ? 'Semua Obat'
                      : `${selectedObatIds.length} Obat Terpilih`}
                  </span>
                  <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
                </button>

                {obatDropdownOpen && (
                  <div className="absolute left-0 sm:left-auto right-0 top-full mt-1 w-full sm:w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg z-30 p-2.5 text-xs">
                    <input
                      type="text"
                      placeholder="Cari obat..."
                      value={obatSearchQuery}
                      onChange={(e) => setObatSearchQuery(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 mb-2 focus:outline-none"
                    />
                    <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setSelectedObatIds([])}
                        className="text-[11px] text-teal-700 dark:text-teal-400 font-semibold hover:underline"
                      >
                        Pilih Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setObatDropdownOpen(false)}
                        className="text-[11px] text-slate-500 hover:text-slate-700"
                      >
                        Tutup
                      </button>
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-1">
                      {Array.from(
                        masterObatList
                          .filter((o) =>
                            `${o.nama} ${o.kekuatan}`.toLowerCase().includes(obatSearchQuery.toLowerCase())
                          )
                          .reduce((acc, o) => {
                            const key = normalizeObatIdentityKey(o.nama, o.kekuatan) || o.id;
                            const prev = acc.get(key);
                            if (!prev || (!prev.aktif && o.aktif)) {
                              acc.set(key, o);
                            }
                            return acc;
                          }, new Map<string, (typeof masterObatList)[number]>())
                          .values()
                      ).map((obat) => {
                        const isSelected = selectedObatIds.includes(obat.id);
                        return (
                          <label
                            key={obat.id}
                            className="flex items-center gap-2 p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-slate-800 dark:text-slate-200"
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedObatIds([...selectedObatIds, obat.id]);
                                } else {
                                  setSelectedObatIds(selectedObatIds.filter((id) => id !== obat.id));
                                }
                              }}
                              className="w-3.5 h-3.5 text-teal-600 rounded border-slate-300"
                            />
                            <span className="truncate">
                              {obat.nama} {obat.kekuatan}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        }
      />

      <KpiStrip
        columns={3}
        className="no-print print:hidden"
        items={[
          {
            id: 'total-obat',
            label: 'Total Item Obat Tercatat',
            value: obatSummaryStats.totalItemsDisplayed.toLocaleString('id-ID'),
            unit: 'item',
            tone: 'teal',
            hint: `Mencakup seluruh obat aktif di Master Obat`,
          },
          {
            id: 'obat-keluar',
            label: 'Item Obat Terpakai',
            value: obatSummaryStats.itemsWithOutgoing.toLocaleString('id-ID'),
            unit: 'item',
            tone: 'indigo',
            hint: `${harianData.length.toLocaleString('id-ID')} entri rincian harian pada periode ini`,
          },
          {
            id: 'stok-menipis',
            label: 'Stok Menipis / Habis',
            value: obatSummaryStats.lowStockCount.toLocaleString('id-ID'),
            unit: 'item',
            tone: obatSummaryStats.lowStockCount > 0 ? 'amber' : 'default',
            hint: 'Saldo saat ini berada pada/di bawah batas minimum',
          },
        ]}
      />

      {/* Tabs Selector & Sort (Hidden in Print Mode) */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-800 rounded-lg p-1 border border-slate-200 dark:border-slate-700 text-xs w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('ringkasan')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'ringkasan'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            A. Ringkasan per Obat ({ringkasanData.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('harian')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'harian'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            B. Rincian per Hari ({harianData.length})
          </button>
        </div>

        {/* Sort Selector for Tab A */}
        {activeTab === 'ringkasan' && (
          <div className="flex items-center gap-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500">Urutkan:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as MedicineSummarySortBy)}
              className="bg-transparent text-slate-800 dark:text-slate-200 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="name_asc">Nama Obat (A - Z)</option>
              <option value="total_desc">Total Keluar Terbanyak</option>
              <option value="stok_asc">Sisa Stok Tersedikit</option>
            </select>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* PRINTABLE REPORT WRAPPER (Includes Official Kop Surat) */}
      {/* ========================================================================= */}
      <div className="print-sheet bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden p-4 md:p-6 print:p-0 print:border-none print:shadow-none print:bg-white print:text-black print:overflow-visible">
        {/* OFFICIAL KOP SURAT (Shown in Print & At Top of Document) */}
        <KopSurat
          className="mb-4"
          subTitle={
            activeTab === 'ringkasan'
              ? 'LAPORAN REKAPITULASI PEMAKAIAN & SISA STOK OBAT RAWAT JALAN'
              : 'LAPORAN RINCIAN PENGELUARAN & SISA STOK OBAT HARIAN'
          }
        />

        {/* Document Period & Metadata */}
        <div className="text-center text-xs mb-4 text-slate-600 dark:text-slate-400 print:text-black">
          <p className="font-semibold">
            PERIODE: {readablePeriodLabel.toUpperCase()}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Sumber Data: Catatan Input Harian &amp; Ruang Observasi Pelayanan Medis Klinik Lapas Dompu
          </p>
        </div>

        {/* TAB A: RINGKASAN PER OBAT */}
        {activeTab === 'ringkasan' && (
          <>
            {/* Mobile Cards View */}
            <div className="md:hidden print:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {ringkasanData.length > 0 ? (
                ringkasanData.map((row) => (
                  <div key={`${row.no}-${row.obatId}`} className="py-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 mr-1.5">
                          #{row.no}
                        </span>
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {row.namaObatLengkap}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Total Keluar</span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            row.totalKeluar > 0
                              ? 'text-teal-800 dark:text-teal-300'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {row.totalKeluarLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Sisa Stok</span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            row.isOutOfStock
                              ? 'text-rose-600 dark:text-rose-400'
                              : row.isLowStock
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {row.sisaStokLabel}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-10 text-center text-xs text-slate-400 italic">
                  Tidak ada data obat aktif yang sesuai filter pada periode {readablePeriodLabel}.
                </div>
              )}
            </div>

            {/* Desktop & Print Plain Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse select-all print:text-[11px]">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 print:bg-gray-100 print:text-black font-semibold border-b-2 border-slate-300 dark:border-slate-700 print:border-black">
                  <tr>
                    <th className="py-2 px-2 w-12 text-center border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      No
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Nama Obat (Nama + Kekuatan)
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Total Keluar
                    </th>
                    <th className="py-2 px-3">
                      Sisa Stok
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-gray-200 font-sans">
                  {ringkasanData.length > 0 ? (
                    ringkasanData.map((row) => (
                      <tr
                        key={`${row.no}-${row.obatId}`}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 print:hover:bg-transparent"
                      >
                        <td className="py-2 px-2 text-center text-slate-400 font-mono tabular-nums border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                          {row.no}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white print:text-black border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                          {row.namaObatLengkap}
                        </td>
                        <td
                          className={`py-2 px-3 font-mono tabular-nums border-r border-slate-100 dark:border-slate-800 print:border-gray-200 ${
                            row.totalKeluar > 0
                              ? 'font-semibold text-teal-800 dark:text-teal-300 print:text-black'
                              : 'text-slate-400 dark:text-slate-500 print:text-gray-500'
                          }`}
                        >
                          {row.totalKeluarLabel}
                        </td>
                        <td
                          className={`py-2 px-3 font-mono tabular-nums font-semibold ${
                            row.isOutOfStock
                              ? 'text-rose-600 dark:text-rose-400 print:text-black'
                              : row.isLowStock
                                ? 'text-amber-700 dark:text-amber-400 print:text-black'
                                : 'text-slate-800 dark:text-slate-200 print:text-black'
                          }`}
                        >
                          {row.sisaStokLabel}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-slate-400 italic">
                        Tidak ada data obat aktif yang sesuai filter pada periode {readablePeriodLabel}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* TAB B: RINCIAN PER HARI */}
        {activeTab === 'harian' && (
          <>
            {/* Mobile Cards View */}
            <div className="md:hidden print:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {harianData.length > 0 ? (
                harianData.map((row) => (
                  <div key={`${row.no}-${row.tanggal}-${row.obatId}`} className="py-3 space-y-1.5">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                        #{row.no} · {row.tanggal}
                      </div>
                      <div className="font-bold text-sm text-slate-900 dark:text-white">
                        {row.namaObatLengkap}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Total Keluar</span>
                        <span className="font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
                          {row.totalKeluarLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Sisa Stok</span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            row.isOutOfStock
                              ? 'text-rose-600 dark:text-rose-400'
                              : row.isLowStock
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {row.sisaStokLabel}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-10 text-center text-xs text-slate-400 italic">
                  Tidak ada rincian obat yang keluar pada periode {readablePeriodLabel}.
                </div>
              )}
            </div>

            {/* Desktop & Print Plain Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse select-all print:text-[11px]">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 print:bg-gray-100 print:text-black font-semibold border-b-2 border-slate-300 dark:border-slate-700 print:border-black">
                  <tr>
                    <th className="py-2 px-2 w-12 text-center border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      No
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Tanggal
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Nama Obat
                    </th>
                    <th className="py-2 px-3 border-r border-slate-200 dark:border-slate-700 print:border-gray-300">
                      Total Keluar
                    </th>
                    <th className="py-2 px-3">
                      Sisa Stok
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-gray-200 font-sans">
                  {harianData.length > 0 ? (
                    harianData.map((row) => (
                      <tr
                        key={`${row.no}-${row.tanggal}-${row.obatId}-${row.satuan}`}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 print:hover:bg-transparent"
                      >
                        <td className="py-2 px-2 text-center text-slate-400 font-mono tabular-nums border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                          {row.no}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200 print:text-black border-r border-slate-100 dark:border-slate-800 print:border-gray-200 whitespace-nowrap">
                          {row.tanggal}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white print:text-black border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                          {row.namaObatLengkap}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300 print:text-black border-r border-slate-100 dark:border-slate-800 print:border-gray-200">
                          {row.totalKeluarLabel}
                        </td>
                        <td
                          className={`py-2 px-3 font-mono tabular-nums font-semibold ${
                            row.isOutOfStock
                              ? 'text-rose-600 dark:text-rose-400 print:text-black'
                              : row.isLowStock
                                ? 'text-amber-700 dark:text-amber-400 print:text-black'
                                : 'text-slate-800 dark:text-slate-200 print:text-black'
                          }`}
                        >
                          {row.sisaStokLabel}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 italic">
                        Tidak ada rincian obat yang keluar pada periode {readablePeriodLabel}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* OFFICIAL INSTITUTIONAL SIGNATURE SECTION */}
        <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 print:border-black flex flex-col md:flex-row justify-between items-start text-xs text-slate-700 dark:text-slate-300 print:text-black gap-6">
          <div className="text-[11px] text-slate-500 print:text-gray-600 max-w-md">
            <p className="font-semibold mb-1">Catatan Pelaporan Pengeluaran &amp; Stok Obat:</p>
            <p>1. Data total keluar dihitung murni dari jumlah riil pengeluaran obat kepada pasien pada Input Harian Pelayanan Medis.</p>
            <p>2. Penulisan kemasan kotak &amp; strip menggunakan pembagian bulat isi per kotak dan isi per strip dengan total satuan dalam tanda kurung.</p>
            <p>3. Kolom Sisa Stok menampilkan posisi saldo terkini pada Master Obat saat laporan dibuat.</p>
          </div>

          <div className="text-center w-64 self-end md:self-auto">
            <p>Dompu, {formatLongDateWita()}</p>
            <p className="font-bold mt-1">Dokter Penanggung Jawab Klinik / Petugas Farmasi</p>
            <div className="h-16"></div>
            <p className="font-bold underline">(.........................................................)</p>
            <p className="text-[11px] text-slate-500 print:text-black mt-0.5">Klinik Pratama Lapas Kelas IIB Dompu</p>
          </div>
        </div>
      </div>
    </div>
  );
}
