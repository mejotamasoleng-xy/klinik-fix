/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Printer,
  ShieldCheck,
  AlertCircle,
  Pill,
  FileText,
  Clock,
  ChevronDown,
  ChevronUp,
  Archive,
  Activity,
  Download,
  Calendar,
  Filter,
  RotateCcw,
} from 'lucide-react';
import KpiStrip from './ui/KpiStrip';
import KopSurat from './KopSurat';
import { CalculatedKunjungan, WbpItem } from '../types';
import {
  calculateUsia,
  formatJamWita,
  formatObservasiDuration,
  formatVisitDateTimeLabel,
  formatVitalSummary,
  getEkspirasiStatus,
  getObservasiStatusLabel,
  getRelativeTime,
  getWitaDateParts,
  normalizeObservasiResepItems,
  parseDate,
  store,
  useStoreSync,
} from '../lib/storage';
import { formatDecimalId } from '../lib/pharmacyVialUtils';
import { showToast } from '../lib/feedback';
import { exportReportToPdf, printIsolatedReport } from '../lib/pdfReport';
import { exportReportToWord } from '../lib/wordReport';
import {
  INDO_MONTH_NAMES,
  MedicalRecordFilterMode,
  buildMedicalRecordReportOptions,
  filterObservasiByPeriod,
  filterVisitsByPeriod,
  resolveMedicalRecordPeriodBounds,
  summarizeMedicalRecordDiagnoses,
} from '../lib/medicalRecordReport';

interface MedicalRecordModalProps {
  wbp: WbpItem | null;
  onClose: () => void;
}

function getReadableBatchTextColor(hexBg?: string): string {
  if (!hexBg || !/^#?[0-9a-f]{6}$/i.test(hexBg.trim())) return '#0f172a';
  const clean = hexBg.trim().replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0f172a' : '#ffffff';
}

export default function MedicalRecordModal({ wbp, onClose }: MedicalRecordModalProps) {
  const storeVersion = useStoreSync();
  const witaNow = getWitaDateParts();

  const [showAllVisits, setShowAllVisits] = useState(false);
  const [archivedVisits, setArchivedVisits] = useState<CalculatedKunjungan[]>([]);
  const [isLoadingArchive, setIsLoadingArchive] = useState(false);

  // Filter Periode (Default: 'all' / Semua)
  const [filterMode, setFilterMode] = useState<MedicalRecordFilterMode>('all');
  const [filterMonth, setFilterMonth] = useState<number>(witaNow.month);
  const [filterYear, setFilterYear] = useState<number>(witaNow.year);
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  useEffect(() => {
    const now = getWitaDateParts();
    setShowAllVisits(false);
    setArchivedVisits([]);
    setFilterMode('all');
    setFilterMonth(now.month);
    setFilterYear(now.year);
    setCustomStartDate('');
    setCustomEndDate('');
  }, [wbp?.id]);

  useEffect(() => {
    if (!wbp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wbp, onClose]);

  const currentWbpForArchive = wbp ? store.getWbpById(wbp.id) || wbp : null;

  useEffect(() => {
    if (!currentWbpForArchive) return;
    let cancelled = false;
    setIsLoadingArchive(true);
    void store
      .fetchPatientArchivedRecords({
        id: currentWbpForArchive.id,
        nik: currentWbpForArchive.nik,
        nama: currentWbpForArchive.nama,
      })
      .then((result) => {
        if (!cancelled) {
          setArchivedVisits(result.kunjungan);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingArchive(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentWbpForArchive?.id, currentWbpForArchive?.nik, currentWbpForArchive?.nama, storeVersion]);

  const resolvedPeriod = useMemo(
    () =>
      resolveMedicalRecordPeriodBounds({
        mode: filterMode,
        month: filterMonth,
        year: filterYear,
        startDate: customStartDate,
        endDate: customEndDate,
      }),
    [filterMode, filterMonth, filterYear, customStartDate, customEndDate]
  );

  if (!wbp) return null;

  const currentWbp = currentWbpForArchive || wbp;
  const dossier = store.getPatientMedicalRecord(currentWbp.id || currentWbp.nama, archivedVisits);
  const observasiHistory = store.getObservasiByPatient(currentWbp.id || currentWbp.nama);
  const allObservasiLogs = store.getAllObservasiLogs();
  const masterObatMap = store.getMasterObatMap();
  const usia = calculateUsia(currentWbp.tanggal_lahir);
  const ekspirasi = getEkspirasiStatus(currentWbp.tgl_ekspirasi);
  const pengaturan = store.getPengaturan();

  const availableYears = (() => {
    const yearSet = new Set<number>([witaNow.year]);
    dossier.allVisits.forEach((v) => {
      const d = parseDate(v.tanggal);
      if (d) yearSet.add(d.getFullYear());
    });
    observasiHistory.forEach((o) => {
      const d = parseDate(o.tanggal_mulai);
      if (d) yearSet.add(d.getFullYear());
    });
    return Array.from(yearSet).sort((a, b) => b - a);
  })();

  // Filtered clinical datasets (visits, observasi, diagnosis summary)
  const filteredVisits = filterVisitsByPeriod(dossier.allVisits, resolvedPeriod);
  const filteredObservasi = filterObservasiByPeriod(observasiHistory, allObservasiLogs, resolvedPeriod);
  const { sortedIllnesses: filteredDiagnoses, contagiousIllnesses: filteredContagious } =
    summarizeMedicalRecordDiagnoses(filteredVisits);

  const activeObservasiCount = filteredObservasi.filter((entry) => entry.observasi.status === 'aktif').length;

  const batchColor =
    pengaturan.batches?.find(
      (b) => b.nama.trim().toLowerCase() === (currentWbp.batch_bpjs || '').trim().toLowerCase()
    )?.warna || '#E2E8F0';
  const batchTextColor = getReadableBatchTextColor(batchColor);

  const isAllMode = resolvedPeriod.mode === 'all';
  const displayedVisits = isAllMode && !showAllVisits ? filteredVisits.slice(0, 10) : filteredVisits;
  const hasMoreThan10 = isAllMode && filteredVisits.length > 10;

  const buildReportOptions = () =>
    buildMedicalRecordReportOptions({
      wbp: currentWbp,
      visits: filteredVisits,
      observasiEntries: filteredObservasi,
      diagnosisSummary: filteredDiagnoses,
      contagiousIllnesses: filteredContagious,
      resolvedPeriod,
      getResepByKunjunganId: (visitId) => store.getResepByKunjunganId(visitId),
      masterObatMap,
      dokterDefault: pengaturan.dokter_penanggung_jawab,
      klinikName: pengaturan.nama_klinik,
    });

  const handlePrint = () => {
    printIsolatedReport(buildReportOptions());
  };

  const handleExportPdf = async () => {
    try {
      await exportReportToPdf(buildReportOptions());
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyiapkan PDF Rekam Medis.', 'error');
    }
  };

  const handleExportWord = async () => {
    try {
      await exportReportToWord(buildReportOptions());
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyiapkan file Word Rekam Medis.', 'error');
    }
  };

  const handleResetFilter = () => {
    setFilterMode('all');
    setCustomStartDate('');
    setCustomEndDate('');
  };

  const renderVisitDiagnoses = (v: (typeof displayedVisits)[number]) => {
    return [
      { c: v.keluhan1, p: v.penyakit1, icd: v.icd10_1, j: v.jenis1 },
      { c: v.keluhan2, p: v.penyakit2, icd: v.icd10_2, j: v.jenis2 },
      { c: v.keluhan3, p: v.penyakit3, icd: v.icd10_3, j: v.jenis3 },
    ].filter((x) => (x.c && x.c.trim()) || (x.p && x.p.trim()));
  };

  const renderVisitPrescriptions = (visitId: string, fallbackTerapi?: string) => {
    const items = store.getResepByKunjunganId(visitId);
    if (items.length === 0) {
      return (
        <span className="text-slate-700 dark:text-slate-300 text-[11px]">
          {fallbackTerapi && fallbackTerapi.trim() ? fallbackTerapi : '-'}
        </span>
      );
    }
    return (
      <div className="space-y-1">
        {items.map((item) => {
          const namaObat = item.obat_nama || item.nama_obat || 'Obat';
          const satuan = item.satuan_pemberian || item.satuan_terkecil || item.satuan || 'satuan';
          const aturan =
            item.aturan_pakai ||
            (item.jumlah_per_minum && item.frekuensi_per_hari
              ? `${item.frekuensi_per_hari}x${item.jumlah_per_minum}`
              : '');
          return (
            <div
              key={item.id}
              className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-800 dark:text-slate-200"
            >
              <Pill className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="font-semibold">{namaObat}</span>
              <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/70">
                {formatDecimalId(Number(item.jumlah_diberikan), 2)} {satuan}
              </span>
              {aturan && <span className="text-[10px] text-slate-500 dark:text-slate-400">({aturan})</span>}
            </div>
          );
        })}
        {fallbackTerapi && fallbackTerapi.trim() && (
          <p className="text-[10px] text-slate-500 dark:text-slate-400 pt-0.5">{fallbackTerapi}</p>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto print:hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Rekam Medis ${currentWbp.nama}`}
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Toolbar */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/90 dark:bg-slate-900 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 border border-teal-200/70 dark:border-teal-800/70">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                Rekam Medis Rawat Jalan
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {currentWbp.nama} · Blok {currentWbp.blok || '-'} / Kamar {currentWbp.kamar || '-'} · F4 Siap Cetak
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="px-2.5 sm:px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Cetak Rekam Medis (Kertas F4 dengan Footer Tanda Tangan)"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>Cetak</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportPdf()}
              className="px-2.5 sm:px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Unduh PDF Rekam Medis (Kertas F4 dengan Footer Tanda Tangan)"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportWord()}
              className="px-2.5 sm:px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Unduh Word (.docx) Rekam Medis (Kertas F4 dengan Footer Tanda Tangan)"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Word</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              aria-label="Tutup Rekam Medis"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Official Kop Surat (Uniform across all Reports) */}
          <div className="bg-white rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-3 sm:px-5 sm:py-4">
            <KopSurat
              subTitle="KARTU REKAM MEDIS PASIEN RAWAT JALAN"
              periode={resolvedPeriod.label}
            />
          </div>

          {/* Identity Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  {currentWbp.nama}
                </h3>
                {currentWbp.perlu_dicek && (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800 font-semibold">
                    Perlu Verifikasi SIDB
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-300/60 dark:border-slate-700 shrink-0"
                style={{ backgroundColor: batchColor, color: batchTextColor }}
              >
                BPJS: {currentWbp.batch_bpjs || 'Belum masuk batch'}
              </span>
            </div>
          </div>

          {/* Demographic Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                Nomor Induk Kependudukan (NIK)
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {currentWbp.nik || '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                Nomor Registrasi Instansi
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {currentWbp.no_reg_instansi || '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                Tempat &amp; Tanggal Lahir
              </span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {currentWbp.tempat_lahir || '-'},{' '}
                <span className="font-mono tabular-nums">{currentWbp.tanggal_lahir || '-'}</span>
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                Usia / Jenis Kelamin
              </span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {usia > 0 ? `${usia} Tahun` : '-'} · {currentWbp.jenis_kelamin}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                Penempatan Blok / Kamar
              </span>
              <span className="font-semibold text-teal-700 dark:text-teal-400">
                {currentWbp.blok || '-'} / Kamar {currentWbp.kamar || '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                Status / Kategori
              </span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {currentWbp.kategori} · {currentWbp.jenis_kejahatan || '-'}
              </span>
            </div>
            {currentWbp.tgl_ekspirasi && (
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                  Tanggal Ekspirasi (Bebas)
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                  {currentWbp.tgl_ekspirasi}
                </span>{' '}
                <span
                  className={`text-[11px] font-semibold ${
                    ekspirasi.isExpired
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-teal-700 dark:text-teal-400'
                  }`}
                >
                  ({ekspirasi.label})
                </span>
              </div>
            )}
            {currentWbp.kendala_bpjs && (
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                  Kendala BPJS
                </span>
                <span className="font-medium text-amber-700 dark:text-amber-300">
                  {currentWbp.kendala_bpjs}
                </span>
              </div>
            )}
            {currentWbp.alamat && (
              <div className="sm:col-span-2 lg:col-span-3">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                  Alamat Asal
                </span>
                <span className="font-medium text-slate-800 dark:text-slate-200">{currentWbp.alamat}</span>
              </div>
            )}
          </div>

          {/* Filter Periode Rekam Medis (Default: Semua) */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/35 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Filter className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>Filter Periode Rekam Medis</span>
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  (Menyaring kunjungan, observasi &amp; diagnosa)
                </span>
              </div>

              {filterMode !== 'all' && (
                <button
                  type="button"
                  onClick={handleResetFilter}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset ke Semua</span>
                </button>
              )}
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              {/* Segmented Filter Mode */}
              <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 self-start">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    filterMode === 'all'
                      ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Semua
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('month')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    filterMode === 'month'
                      ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Per Bulan
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('custom')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    filterMode === 'custom'
                      ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Tanggal Custom
                </button>
              </div>

              {/* Month Picker Controls */}
              {filterMode === 'month' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <select
                      aria-label="Pilih Bulan"
                      value={filterMonth}
                      onChange={(e) => setFilterMonth(Number(e.target.value))}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      {INDO_MONTH_NAMES.map((name, idx) => (
                        <option key={name} value={idx + 1}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <select
                    aria-label="Pilih Tahun"
                    value={filterYear}
                    onChange={(e) => setFilterYear(Number(e.target.value))}
                    className="px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Custom Date Range Controls */}
              {filterMode === 'custom' && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="text-[11px] font-medium">Tanggal Awal:</span>
                    <input
                      type="date"
                      aria-label="Tanggal Awal"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </label>
                  <span className="text-slate-400 text-[11px]">s/d</span>
                  <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="text-[11px] font-medium">Tanggal Akhir:</span>
                    <input
                      type="date"
                      aria-label="Tanggal Akhir"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Clinical Summary KPIs */}
          <KpiStrip
            columns={4}
            items={
              isAllMode
                ? [
                    {
                      id: 'mr-total',
                      label: 'Total Kunjungan',
                      value: filteredVisits.length,
                      unit: 'kali',
                    },
                    {
                      id: 'mr-month',
                      label: 'Kunjungan Bulan Ini',
                      value: dossier.kunjunganBulanIni,
                      unit: 'kali',
                      tone: 'teal',
                    },
                    {
                      id: 'mr-7d',
                      label: '7 Hari Terakhir',
                      value: dossier.kunjungan7HariTerakhir,
                      unit: 'kali',
                      tone: 'indigo',
                    },
                    {
                      id: 'mr-prev',
                      label: 'Terakhir Sebelumnya',
                      value: dossier.previousVisitDaysAgo || 'Belum ada',
                    },
                  ]
                : [
                    {
                      id: 'mr-period-total',
                      label: 'Kunjungan Periode Ini',
                      value: filteredVisits.length,
                      unit: 'kali',
                      tone: 'teal',
                    },
                    {
                      id: 'mr-period-diag',
                      label: 'Jenis Diagnosa',
                      value: filteredDiagnoses.length,
                      unit: 'jenis',
                      tone: 'indigo',
                    },
                    {
                      id: 'mr-period-obs',
                      label: 'Sesi Observasi',
                      value: filteredObservasi.length,
                      unit: 'sesi',
                    },
                    {
                      id: 'mr-period-last',
                      label: 'Kunjungan Terakhir (Periode)',
                      value: filteredVisits[0]
                        ? formatVisitDateTimeLabel(filteredVisits[0].tanggal, filteredVisits[0].jam_kunjungan)
                        : 'Tidak ada',
                    },
                  ]
            }
          />

          {/* Contagious Notice */}
          {filteredContagious.length > 0 && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>
                <strong>
                  Kasus Menular ({resolvedPeriod.shortLabel} · {filteredContagious.length} jenis):
                </strong>{' '}
                {filteredContagious.join(', ')}.
              </span>
            </div>
          )}

          {/* Diagnosis Summary (Filtered Period) */}
          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2.5 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Diagnosa ({resolvedPeriod.shortLabel} · Berdasarkan Frekuensi)</span>
            </h4>
            {filteredDiagnoses.length > 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                {filteredDiagnoses.map((item) => (
                  <div
                    key={item.penyakit}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {item.penyakit}
                      </span>
                      {item.icd10 && item.icd10 !== 'CEK REFERENSI' && (
                        <span className="ml-2 font-mono text-[11px] text-teal-700 dark:text-teal-400">
                          {item.icd10}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-[11px] font-medium ${
                          item.jenis === 'Menular'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {item.jenis || 'Tidak Menular'}
                      </span>
                      <span className="font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
                        {item.count}x
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                Tidak ada diagnosa tercatat pada periode {resolvedPeriod.shortLabel}.
              </p>
            )}
          </div>

          {/* Clinical Observation History (Filtered Period) */}
          {filteredObservasi.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>
                  Riwayat Observasi Klinis &amp; Pemantauan Berkala ({filteredObservasi.length} sesi)
                  {activeObservasiCount > 0 ? ' · Sedang Aktif Dipantau' : ''}
                </span>
              </h4>
              <div className="space-y-3">
                {filteredObservasi.map(({ observasi: obs, logs }) => (
                  <div
                    key={obs.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {obs.alasan_observasi || obs.diagnosa_awal || 'Pemantauan Klinis'}
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                          obs.status === 'aktif'
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            : obs.hasil_akhir === 'Rujuk'
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                              : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {getObservasiStatusLabel(obs)} {obs.hasil_akhir ? `· ${obs.hasil_akhir}` : ''}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      Mulai {obs.tanggal_mulai} · {obs.jam_mulai} WITA · Durasi{' '}
                      {formatObservasiDuration(obs)} · {logs.length} entri pemantauan
                    </div>
                    {logs.length > 0 && (
                      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                            <tr>
                              <th className="py-1.5 px-2.5 border-b border-slate-200 dark:border-slate-700">
                                Waktu
                              </th>
                              <th className="py-1.5 px-2.5 border-b border-slate-200 dark:border-slate-700 text-center">
                                TTV
                              </th>
                              <th className="py-1.5 px-2.5 border-b border-slate-200 dark:border-slate-700">
                                Keluhan &amp; Perkembangan
                              </th>
                              <th className="py-1.5 px-2.5 border-b border-slate-200 dark:border-slate-700">
                                Pemakaian Obat
                              </th>
                              <th className="py-1.5 px-2.5 border-b border-slate-200 dark:border-slate-700">
                                Petugas
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {logs.map((log) => (
                              <tr key={log.id} className="align-top">
                                <td className="py-1.5 px-2.5 font-mono whitespace-nowrap text-slate-700 dark:text-slate-300">
                                  <div>{log.tanggal}</div>
                                  <div className="text-[10px] text-slate-400">{log.jam} WITA</div>
                                </td>
                                <td className="py-1.5 px-2.5 font-mono text-center whitespace-nowrap text-slate-800 dark:text-slate-200">
                                  {formatVitalSummary(log) || '—'}
                                </td>
                                <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300 space-y-0.5">
                                  {log.keluhan && (
                                    <div>
                                      <strong>Keluhan:</strong> {log.keluhan}
                                    </div>
                                  )}
                                  {log.perkembangan && (
                                    <div>
                                      <strong>Perkembangan:</strong> {log.perkembangan}
                                    </div>
                                  )}
                                  {!log.keluhan && !log.perkembangan && '—'}
                                </td>
                                <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300">
                                  {(() => {
                                    const medItems = normalizeObservasiResepItems(log, masterObatMap);
                                    if (medItems.length === 0) return '-';
                                    return (
                                      <div className="space-y-1">
                                        {medItems.map((item) => {
                                          const master = masterObatMap.get(item.obat_id);
                                          const labelNama =
                                            item.obat_nama ||
                                            (item.nama_obat
                                              ? `${item.nama_obat} ${item.kekuatan || ''}`.trim()
                                              : '') ||
                                            (master ? `${master.nama} ${master.kekuatan}`.trim() : 'Obat');
                                          const satuan =
                                            item.satuan_pemberian ||
                                            item.satuan_terkecil ||
                                            master?.satuan_terkecil ||
                                            item.satuan ||
                                            'satuan';
                                          return (
                                            <div
                                              key={item.id}
                                              className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-800 dark:text-slate-200"
                                            >
                                              <Pill className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
                                              <span className="font-semibold">{labelNama}</span>
                                              <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/70">
                                                {formatDecimalId(Number(item.jumlah_diberikan), 2)} {satuan}
                                              </span>
                                              {item.aturan_pakai && (
                                                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                                  ({item.aturan_pakai})
                                                </span>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    );
                                  })()}
                                </td>
                                <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                                  {log.petugas || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {obs.catatan_akhir && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                        <strong>Catatan Akhir ({obs.hasil_akhir}):</strong> {obs.catatan_akhir}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Visit History Section */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>
                    {isAllMode && !showAllVisits && hasMoreThan10
                      ? `Riwayat 10 Kunjungan Terakhir (${displayedVisits.length} dari ${filteredVisits.length})`
                      : `Riwayat Kunjungan (${filteredVisits.length} catatan · ${resolvedPeriod.shortLabel})`}
                  </span>
                </h4>
                {isLoadingArchive && (
                  <span className="text-[10px] text-slate-400 italic">Memuat arsip...</span>
                )}
                {archivedVisits.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                    <Archive className="w-3 h-3" />
                    <span>+{archivedVisits.length} riwayat arsip</span>
                  </span>
                )}
              </div>
              {hasMoreThan10 && (
                <button
                  type="button"
                  onClick={() => setShowAllVisits((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  {showAllVisits ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Tampilkan 10 Terakhir</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Tampilkan Semua ({filteredVisits.length})</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3 w-10 text-center">No</th>
                    <th className="py-2.5 px-3">Tanggal &amp; Jam</th>
                    <th className="py-2.5 px-3">Kamar</th>
                    <th className="py-2.5 px-3">Keluhan &amp; Diagnosa (ICD-10)</th>
                    <th className="py-2.5 px-3">Resep &amp; Terapi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {displayedVisits.length > 0 ? (
                    displayedVisits.map((v, idx) => {
                      const diags = renderVisitDiagnoses(v);
                      return (
                        <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
                          <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                            <div className="flex items-center gap-1.5">
                              <span>{v.tanggal}</span>
                              {v.arsip && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-sans text-[9px] font-semibold">
                                  Arsip {v.arsip_tahun || ''}
                                </span>
                              )}
                            </div>
                            {formatJamWita(v.jam_kunjungan) && (
                              <span className="block text-[11px] text-teal-700 dark:text-teal-400 mt-0.5">
                                {formatJamWita(v.jam_kunjungan)}
                              </span>
                            )}
                            <span className="block text-[10px] text-slate-400 font-sans">
                              {getRelativeTime(v.tanggal)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {v.kamar || '-'}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="space-y-1">
                              {diags.map((x, dIdx) => (
                                <div key={dIdx} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span className="font-medium text-slate-800 dark:text-slate-200">
                                    {x.c}
                                  </span>
                                  <span className="text-slate-400">→</span>
                                  <span className="text-slate-700 dark:text-slate-300">{x.p}</span>
                                  {x.icd && x.icd !== 'CEK REFERENSI' && (
                                    <span className="font-mono text-[10px] text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-1.5 py-0.5 rounded">
                                      {x.icd}
                                    </span>
                                  )}
                                  {x.j === 'Menular' && (
                                    <span className="text-[10px] px-1.5 py-0.5 bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-semibold rounded">
                                      Menular
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">{renderVisitPrescriptions(v.id, v.terapi)}</td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400 space-y-2">
                        <div>
                          {filterMode === 'all'
                            ? 'Belum ada riwayat kunjungan tercatat'
                            : `Tidak ada riwayat kunjungan pada periode ${resolvedPeriod.shortLabel}`}
                        </div>
                        {filterMode !== 'all' && (
                          <button
                            type="button"
                            onClick={handleResetFilter}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 hover:bg-teal-100"
                          >
                            Tampilkan Semua Riwayat
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="md:hidden space-y-2.5">
              {displayedVisits.length > 0 ? (
                displayedVisits.map((v, idx) => {
                  const diags = renderVisitDiagnoses(v);
                  return (
                    <div
                      key={v.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80 dark:border-slate-700/70">
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                          <span className="text-slate-400">#{idx + 1}</span>
                          <span>{formatVisitDateTimeLabel(v.tanggal, v.jam_kunjungan)}</span>
                          {v.arsip && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-sans text-[9px] font-semibold">
                              Arsip {v.arsip_tahun || ''}
                            </span>
                          )}
                          <span className="font-sans font-normal text-[11px] text-slate-500">
                            ({getRelativeTime(v.tanggal)})
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-600 dark:text-slate-300">
                          Kamar {v.kamar || '-'}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {diags.map((x, dIdx) => (
                          <div key={dIdx} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="font-medium text-slate-800 dark:text-slate-200">{x.c}</span>
                            <span className="text-slate-400">→</span>
                            <span className="text-slate-700 dark:text-slate-300">{x.p}</span>
                            {x.icd && x.icd !== 'CEK REFERENSI' && (
                              <span className="font-mono text-[10px] text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-1.5 py-0.5 rounded">
                                {x.icd}
                              </span>
                            )}
                            {x.j === 'Menular' && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-semibold rounded">
                                Menular
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="pt-1 border-t border-slate-200/60 dark:border-slate-800">
                        {renderVisitPrescriptions(v.id, v.terapi)}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-6 text-center text-xs text-slate-400 space-y-2">
                  <div>
                    {filterMode === 'all'
                      ? 'Belum ada riwayat kunjungan tercatat'
                      : `Tidak ada riwayat kunjungan pada periode ${resolvedPeriod.shortLabel}`}
                  </div>
                  {filterMode !== 'all' && (
                    <button
                      type="button"
                      onClick={handleResetFilter}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300"
                    >
                      Tampilkan Semua Riwayat
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
