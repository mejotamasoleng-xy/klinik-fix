/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Package,
  Pill,
  Plus,
  Search,
  TrendingUp,
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import KpiStrip from './ui/KpiStrip';
import type { TabKey } from './Sidebar';
import {
  DateRangePreset,
  detectActiveWitaPreset,
  formatSetaraKotak,
  getEffectiveModePemakaian,
  getWitaDateParts,
  getWitaPresetRange,
  isCairanInfusObat,
  isInjeksiObat,
  isSpuitObat,
  parseDate,
  parseIsoDateBounds,
  store,
  useStoreSync,
} from '../lib/storage';
import {
  convertResepQtyToBaseStock,
  formatDecimalId,
  formatVialDanMl,
} from '../lib/pharmacyVialUtils';
import { MasterObatItem } from '../types';

interface DashboardObatProps {
  onNavigateToTab?: (tab: TabKey) => void;
}

const PRESET_OPTIONS: { id: DateRangePreset; label: string }[] = [
  { id: 'today', label: 'Hari ini' },
  { id: 'last_7_days', label: '7 Hari' },
  { id: 'this_month', label: 'Bulan ini' },
  { id: 'last_month', label: 'Bulan lalu' },
];

export default function DashboardObat({
  onNavigateToTab,
}: DashboardObatProps) {
  const storeVersion = useStoreSync();

  const defaultRange = useMemo(() => getWitaPresetRange('this_month'), []);
  const [startDate, setStartDate] = useState<string>(defaultRange.start);
  const [endDate, setEndDate] = useState<string>(defaultRange.end);
  const [usageSearch, setUsageSearch] = useState<string>('');
  const [usageSort, setUsageSort] = useState<'qty' | 'resep'>('qty');

  const activePreset = useMemo(
    () =>
      detectActiveWitaPreset(
        startDate,
        endDate,
        PRESET_OPTIONS.map((p) => p.id)
      ),
    [startDate, endDate]
  );

  const handleSelectPreset = (preset: DateRangePreset) => {
    const range = getWitaPresetRange(preset);
    setStartDate(range.start);
    setEndDate(range.end);
  };

  const coveredYears = useMemo(() => {
    const witaYear = getWitaDateParts().year;
    const sy = parseInt((startDate || '').split('-')[0], 10);
    const ey = parseInt((endDate || '').split('-')[0], 10);
    if (!Number.isNaN(sy) && !Number.isNaN(ey)) {
      const minY = Math.min(sy, ey);
      const maxY = Math.max(sy, ey);
      const ys: number[] = [];
      for (let y = minY; y <= maxY && ys.length <= 10; y++) ys.push(y);
      return ys.length > 0 ? ys : [witaYear];
    }
    return [witaYear];
  }, [startDate, endDate]);

  useEffect(() => {
    const missingYears = coveredYears.filter(
      (y) => store.hasArchivedDataForYear(y) && !store.isArchiveYearLoaded(y)
    );
    if (missingYears.length === 0) return;
    void Promise.all(missingYears.map((y) => store.ensureArchiveYearLoaded(y)));
  }, [coveredYears, storeVersion]);

  const masterObatList = useMemo(() => store.getMasterObatList(false), [storeVersion]);
  const mutasiList = useMemo(
    () => store.getStokMutasiListForYears(coveredYears),
    [coveredYears, storeVersion]
  );
  const stockSummary = useMemo(() => store.getStokAlertsSummary(), [storeVersion]);
  const obsMedData = useMemo(
    () => store.getObservasiMedicineReportData(coveredYears),
    [coveredYears, storeVersion]
  );
  const allVisits = useMemo(
    () => [...store.getCalculatedKunjunganForYears(coveredYears, false), ...obsMedData.syntheticVisits],
    [coveredYears, storeVersion, obsMedData]
  );
  const allResep = useMemo(
    () => [...store.getResepObatListForYears(coveredYears), ...obsMedData.resepEntries],
    [coveredYears, storeVersion, obsMedData]
  );

  const activeObatList = useMemo(
    () => masterObatList.filter((o) => o.aktif),
    [masterObatList]
  );

  const masterObatMap = useMemo(() => {
    const map = new Map<string, MasterObatItem>();
    for (const o of masterObatList) map.set(o.id, o);
    return map;
  }, [masterObatList]);

  const clinicModeCount = useMemo(
    () =>
      activeObatList.filter((o) => {
        const m = getEffectiveModePemakaian(o);
        return m === 'tetes' || m === 'oles';
      }).length,
    [activeObatList]
  );

  const periodRangeMs = useMemo(
    () => parseIsoDateBounds(startDate, endDate),
    [startDate, endDate]
  );

  const visitMapInPeriod = useMemo(() => {
    const map = new Map<string, (typeof allVisits)[number]>();
    for (const v of allVisits) {
      const d = parseDate(v.tanggal);
      if (!d) continue;
      const ms = d.getTime();
      if (periodRangeMs.startMs !== null && ms < periodRangeMs.startMs) continue;
      if (periodRangeMs.endMs !== null && ms > periodRangeMs.endMs) continue;
      map.set(v.id, v);
    }
    return map;
  }, [allVisits, periodRangeMs]);

  const periodResep = useMemo(
    () =>
      allResep.filter(
        (r) =>
          r.kunjungan_id &&
          visitMapInPeriod.has(r.kunjungan_id) &&
          Number(r.jumlah_diberikan) > 0
      ),
    [allResep, visitMapInPeriod]
  );

  const periodUniquePatients = useMemo(() => {
    const set = new Set<string>();
    for (const r of periodResep) {
      const v = visitMapInPeriod.get(r.kunjungan_id);
      if (v) {
        const key = store.getCanonicalPatientKey(v) || v.nama;
        if (key) set.add(key);
      }
    }
    return set.size;
  }, [periodResep, visitMapInPeriod]);

  const usageRanking = useMemo(() => {
    const grouped = new Map<
      string,
      {
        obatId: string;
        namaLengkap: string;
        satuan: string;
        isClinicMode: boolean;
        totalKeluar: number;
        resepCount: number;
        patients: Set<string>;
        isiPerKotak: number;
        isiPerStrip: number;
        isiPerVialMl: number;
        currentStock: number | undefined;
        stockUnit: string;
      }
    >();

    for (const r of periodResep) {
      const v = visitMapInPeriod.get(r.kunjungan_id);
      if (!v) continue;
      const obat = masterObatMap.get(r.obat_id);
      const namaLengkap = r.obat_nama || (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : 'Obat');
      const satuan =
        r.satuan_pemberian || r.satuan_terkecil || obat?.satuan_terkecil || 'pcs';
      const isClinicMode =
        r.potong_stok === false || satuan === 'tetes' || satuan === 'oles';
      const key = `${r.obat_id}___${satuan}`;

      const patientKey = store.getCanonicalPatientKey(v) || v.nama;
      const cur = grouped.get(key);
      if (cur) {
        cur.totalKeluar += Number(r.jumlah_diberikan) || 0;
        cur.resepCount += 1;
        if (patientKey) cur.patients.add(patientKey);
      } else {
        grouped.set(key, {
          obatId: r.obat_id,
          namaLengkap,
          satuan,
          isClinicMode,
          totalKeluar: Number(r.jumlah_diberikan) || 0,
          resepCount: 1,
          patients: new Set(patientKey ? [patientKey] : []),
          isiPerKotak: r.isi_per_kotak || obat?.isi_per_kotak || 1,
          isiPerStrip: r.isi_per_strip ?? obat?.isi_per_strip ?? 0,
          isiPerVialMl: r.isi_per_vial_ml ?? obat?.isi_per_vial_ml ?? 0,
          currentStock: obat?.stok_saat_ini,
          stockUnit: obat?.satuan_terkecil || satuan,
        });
      }
    }

    const q = usageSearch.trim().toLowerCase();
    return Array.from(grouped.values())
      .filter((item) => !q || item.namaLengkap.toLowerCase().includes(q))
      .sort((a, b) => {
        if (usageSort === 'resep') {
          return b.resepCount - a.resepCount || b.totalKeluar - a.totalKeluar;
        }
        return b.totalKeluar - a.totalKeluar || b.resepCount - a.resepCount;
      });
  }, [periodResep, visitMapInPeriod, masterObatMap, usageSearch, usageSort]);

  const maxUsageMetric = useMemo(() => {
    if (usageRanking.length === 0) return 1;
    return Math.max(
      1,
      ...usageRanking.map((u) => (usageSort === 'resep' ? u.resepCount : u.totalKeluar))
    );
  }, [usageRanking, usageSort]);

  const criticalRestockList = useMemo(() => {
    return activeObatList
      .filter((o) => {
        const stok = o.stok_saat_ini ?? 0;
        const min = o.stok_minimum ?? 10;
        return stok <= min;
      })
      .sort((a, b) => {
        const aStok = a.stok_saat_ini ?? 0;
        const bStok = b.stok_saat_ini ?? 0;
        const aEmpty = aStok <= 0 ? 0 : 1;
        const bEmpty = bStok <= 0 ? 0 : 1;
        if (aEmpty !== bEmpty) return aEmpty - bEmpty;
        const aRatio = aStok / Math.max(1, a.stok_minimum ?? 10);
        const bRatio = bStok / Math.max(1, b.stok_minimum ?? 10);
        if (aRatio !== bRatio) return aRatio - bRatio;
        return a.nama.localeCompare(b.nama, 'id');
      });
  }, [activeObatList]);

  const periodMutasi = useMemo(() => {
    return mutasiList.filter((m) => {
      const d = parseDate(m.tanggal);
      if (!d) return false;
      const ms = d.getTime();
      if (periodRangeMs.startMs !== null && ms < periodRangeMs.startMs) return false;
      if (periodRangeMs.endMs !== null && ms > periodRangeMs.endMs) return false;
      return true;
    });
  }, [mutasiList, periodRangeMs]);

  const mutasiBreakdown = useMemo(() => {
    let masuk = 0;
    let opname = 0;
    let klinik = 0;
    for (const m of periodMutasi) {
      if (m.tipe === 'masuk') masuk += 1;
      else if (m.tipe === 'opname') opname += 1;
      else if (m.tipe === 'pakai_klinik') klinik += 1;
    }
    return { total: periodMutasi.length, masuk, opname, klinik };
  }, [periodMutasi]);

  const dailyDispensingTrend = useMemo(() => {
    const byDate = new Map<
      string,
      { tanggal: string; ms: number; itemCount: number; visits: Set<string> }
    >();
    for (const r of periodResep) {
      const v = visitMapInPeriod.get(r.kunjungan_id);
      if (!v) continue;
      const d = parseDate(v.tanggal);
      if (!d) continue;
      const cur = byDate.get(v.tanggal);
      if (cur) {
        cur.itemCount += 1;
        cur.visits.add(v.id);
      } else {
        byDate.set(v.tanggal, {
          tanggal: v.tanggal,
          ms: d.getTime(),
          itemCount: 1,
          visits: new Set([v.id]),
        });
      }
    }
    const sorted = Array.from(byDate.values()).sort((a, b) => a.ms - b.ms);
    return sorted.slice(-14);
  }, [periodResep, visitMapInPeriod]);

  const maxDailyItems = useMemo(
    () => Math.max(1, ...dailyDispensingTrend.map((d) => d.itemCount)),
    [dailyDispensingTrend]
  );

  const categoryComposition = useMemo(() => {
    const groups = [
      { id: 'oral', label: 'Tablet, Kapsul & Sirup', count: 0, alertCount: 0 },
      { id: 'injeksi', label: 'Obat Injeksi & Spuit', count: 0, alertCount: 0 },
      { id: 'infus', label: 'Cairan Infus & BHP', count: 0, alertCount: 0 },
      { id: 'klinik', label: 'Tetes & Salep Klinik', count: 0, alertCount: 0 },
    ];

    for (const o of activeObatList) {
      const isAlert = (o.stok_saat_ini ?? 0) <= (o.stok_minimum ?? 10);
      const nameLower = (o.nama || '').toLowerCase();
      let bucketIdx = 0;

      const effMode = getEffectiveModePemakaian(o);
      if (effMode === 'tetes' || effMode === 'oles') {
        bucketIdx = 3;
      } else if (
        isCairanInfusObat(o) ||
        nameLower.includes('abocath') ||
        nameLower.includes('infus set') ||
        nameLower.includes('needle') ||
        nameLower.includes('kasa')
      ) {
        bucketIdx = 2;
      } else if (isInjeksiObat(o) || isSpuitObat(o) || effMode === 'suntik') {
        bucketIdx = 1;
      }

      groups[bucketIdx].count += 1;
      if (isAlert) groups[bucketIdx].alertCount += 1;
    }

    return groups;
  }, [activeObatList]);

  const readablePeriod = useMemo(() => {
    if (!startDate || !endDate) return 'Semua Periode';
    const fmt = (iso: string) => {
      const [y, m, d] = iso.split('-');
      const months = [
        'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
        'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
      ];
      return `${Number(d)} ${months[Number(m) - 1] || ''} ${y}`;
    };
    return startDate === endDate ? fmt(startDate) : `${fmt(startDate)} – ${fmt(endDate)}`;
  }, [startDate, endDate]);

  return (
    <div className="space-y-6">
      {/* Level 1: Unified Farmasi Header + Cross-Menu Strip + Period Toolbar */}
      <PageHeader
        eyebrow="Farmasi & Obat"
        title="Dashboard Obat & Persediaan"
        description="Pusat kendali pemakaian obat harian, prioritas pengadaan stok kritis, serta ringkasan aktivitas mutasi farmasi."
        meta={
          <span>
            Periode <strong className="font-semibold text-slate-700 dark:text-slate-200">{readablePeriod}</strong>
          </span>
        }
        actions={
          onNavigateToTab ? (
            <>
              <button
                type="button"
                onClick={() => onNavigateToTab('laporan_opname')}
                className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Laporan Stock Opname</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateToTab('stok_obat')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Package className="w-3.5 h-3.5" />
                <span>Kelola Stok Obat</span>
              </button>
            </>
          ) : undefined
        }
        toolbar={
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                Periode:
              </span>
              {PRESET_OPTIONS.map((preset) => {
                const isActive = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 border ${
                      isActive
                        ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold border-teal-200 dark:border-teal-800'
                        : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Rentang:</span>
              <input
                type="date"
                aria-label="Dari tanggal"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              />
              <span className="text-slate-400">s/d</span>
              <input
                type="date"
                aria-label="Sampai tanggal"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              />
            </div>
          </div>
        }
      />

      {/* Level 2: 4-Metric Farmasi KPI Strip */}
      <KpiStrip
        columns={4}
        items={[
          {
            id: 'sediaan-aktif',
            label: 'Sediaan Obat Aktif',
            value: activeObatList.length,
            unit: 'item',
            tone: 'default',
            icon: <Pill className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
            hint: `${activeObatList.length - clinicModeCount} potong stok · ${clinicModeCount} tetes/oles klinik`,
            onClick: onNavigateToTab ? () => onNavigateToTab('master_obat') : undefined,
            actionLabel: onNavigateToTab ? 'Buka Master →' : undefined,
          },
          {
            id: 'stok-kritis',
            label: 'Perlu Restock',
            value: stockSummary.totalAlertCount,
            unit: 'item',
            tone:
              stockSummary.emptyCount > 0
                ? 'rose'
                : stockSummary.lowCount > 0
                  ? 'amber'
                  : 'teal',
            icon:
              stockSummary.emptyCount > 0 ? (
                <AlertOctagon className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              ),
            hint:
              stockSummary.totalAlertCount > 0
                ? `${stockSummary.emptyCount} habis/minus · ${stockSummary.lowCount} menipis`
                : 'Semua stok di atas batas minimum',
            onClick: onNavigateToTab ? () => onNavigateToTab('stok_obat') : undefined,
            actionLabel: onNavigateToTab ? 'Kelola Stok →' : undefined,
          },
          {
            id: 'pengeluaran-periode',
            label: 'Item Resep Periode',
            value: periodResep.length,
            unit: 'baris resep',
            tone: 'teal',
            icon: <Activity className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
            hint: `${usageRanking.length} jenis sediaan · ${periodUniquePatients} pasien unik`,
            onClick: onNavigateToTab ? () => onNavigateToTab('laporan_obat') : undefined,
            actionLabel: onNavigateToTab ? 'Lihat Laporan →' : undefined,
          },
          {
            id: 'mutasi-periode',
            label: 'Mutasi Stok Periode',
            value: mutasiBreakdown.total,
            unit: 'catatan',
            tone: 'indigo',
            icon: <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
            hint: `${mutasiBreakdown.masuk} masuk · ${mutasiBreakdown.opname} opname · ${mutasiBreakdown.klinik} klinik`,
            onClick: onNavigateToTab ? () => onNavigateToTab('laporan_opname') : undefined,
            actionLabel: onNavigateToTab ? 'Laporan Opname →' : undefined,
          },
        ]}
      />

      {/* Level 3: Primary Split Analytics Grid (7:5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Top Dispensed Medicines */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                Pemakaian Obat Terbanyak ({readablePeriod})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Klik nama obat untuk meninjau rincian harian di Laporan Obat
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setUsageSort('qty')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    usageSort === 'qty'
                      ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 font-semibold shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Volume Keluar
                </button>
                <button
                  type="button"
                  onClick={() => setUsageSort('resep')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    usageSort === 'resep'
                      ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 font-semibold shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Frekuensi Resep
                </button>
              </div>
            </div>
          </div>

          <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={usageSearch}
                onChange={(e) => setUsageSearch(e.target.value)}
                placeholder="Saring nama obat keluar..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              />
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {usageRanking.length} sediaan terpakai
            </span>
          </div>

          <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800/80">
            {usageRanking.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-2">
                <Pill className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Belum ada pemakaian obat pada periode ini
                </div>
                <p className="text-[11px] text-slate-400">
                  Ubah rentang tanggal di atas atau catat resep melalui Input Harian.
                </p>
              </div>
            ) : (
              usageRanking.slice(0, 8).map((item, idx) => {
                const metricVal = usageSort === 'resep' ? item.resepCount : item.totalKeluar;
                const pct = Math.max(4, Math.round((metricVal / maxUsageMetric) * 100));
                const isMlVialUsage =
                  !item.isClinicMode &&
                  item.satuan.toLowerCase() === 'ml' &&
                  item.isiPerVialMl > 0 &&
                  item.stockUnit.toLowerCase() !== 'ml';
                const equiv = item.isClinicMode
                  ? 'Pemakaian klinik (tidak potong botol/tube)'
                  : isMlVialUsage
                    ? formatVialDanMl(
                        convertResepQtyToBaseStock({
                          jumlahDiberikan: item.totalKeluar,
                          satuanPemberian: item.satuan,
                          potongStok: true,
                          isiPerVialMl: item.isiPerVialMl,
                          satuanTerkecil: item.stockUnit,
                        }),
                        item.isiPerVialMl,
                        item.stockUnit
                      )
                    : formatSetaraKotak(
                        item.totalKeluar,
                        item.isiPerKotak,
                        item.satuan,
                        item.isiPerStrip,
                        item.isiPerVialMl
                      );
                const stockLabel =
                  item.currentStock !== undefined
                    ? item.isiPerVialMl > 0 && item.stockUnit.toLowerCase() !== 'ml'
                      ? formatVialDanMl(item.currentStock, item.isiPerVialMl, item.stockUnit)
                      : `${formatDecimalId(item.currentStock, 2)} ${item.stockUnit}`
                    : '';

                return (
                  <div
                    key={`${item.obatId}-${item.satuan}`}
                    className="px-5 py-3"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[11px] text-slate-400 w-5 shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors">
                          {item.namaLengkap}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2 shrink-0 font-mono tabular-nums">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {formatDecimalId(item.totalKeluar, 2)} {item.satuan}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          · {item.resepCount}x
                        </span>
                      </div>
                    </div>

                    <div className="pl-7 mt-1.5 space-y-1">
                      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-teal-600 dark:bg-teal-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          {equiv} · {item.patients.size} pasien
                        </span>
                        {item.currentStock !== undefined && (
                          <span className="font-mono">
                            Sisa stok: {stockLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {usageRanking.length > 0 && (
            <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                Menampilkan {Math.min(8, usageRanking.length)} teratas dari {usageRanking.length} sediaan
              </span>
              {onNavigateToTab && (
                <button
                  type="button"
                  onClick={() => onNavigateToTab('laporan_obat')}
                  className="font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>Buka Laporan Obat</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </section>

        {/* Right: Critical Stock & Restock Priority Queue */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                Prioritas Restock &amp; Stok Kritis
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Obat habis, minus, atau berada di bawah batas minimum
              </p>
            </div>
            {onNavigateToTab && (
              <button
                type="button"
                onClick={() => onNavigateToTab('stok_obat')}
                className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
              >
                Buka Stok Obat →
              </button>
            )}
          </div>

          <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800/80">
            {criticalRestockList.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Semua persediaan obat aman
                </div>
                <p className="text-[11px] text-slate-400">
                  Tidak ada sediaan aktif yang berada di bawah batas stok minimum.
                </p>
              </div>
            ) : (
              criticalRestockList.slice(0, 8).map((o) => {
                const stok = o.stok_saat_ini ?? 0;
                const min = o.stok_minimum ?? 10;
                const isEmpty = stok <= 0;
                return (
                  <div
                    key={o.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {isEmpty ? (
                          <AlertOctagon className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {o.nama} {o.kekuatan}
                        </span>
                      </div>
                      <div className="pl-5 text-[11px] mt-0.5 tabular-nums flex flex-wrap items-center gap-x-2">
                        <span
                          className={`font-mono font-semibold ${
                            isEmpty
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          Saldo:{' '}
                          {(o.isi_per_vial_ml ?? 0) > 0 && o.satuan_terkecil.toLowerCase() !== 'ml'
                            ? formatVialDanMl(stok, o.isi_per_vial_ml!, o.satuan_terkecil)
                            : `${formatDecimalId(stok, 2)} ${o.satuan_terkecil}`}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          Min. {formatDecimalId(min, 2)} {o.satuan_terkecil}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                        isEmpty
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {isEmpty ? 'Habis' : 'Menipis'}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {criticalRestockList.length > 8 && (
            <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                +{criticalRestockList.length - 8} item kritis lainnya
              </span>
              {onNavigateToTab && (
                <button
                  type="button"
                  onClick={() => onNavigateToTab('stok_obat')}
                  className="font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>Kelola di Stok Obat</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Level 4: Daily Trend + Category Composition + Recent Stock Mutations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7: Daily Dispensing Trend & Category Summary */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Tren Pengeluaran Obat Harian</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Jumlah baris resep per hari (maksimal 14 hari aktif terakhir dalam periode)
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {dailyDispensingTrend.length} hari aktif
            </span>
          </div>

          {dailyDispensingTrend.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Belum ada aktivitas pengeluaran resep pada rentang tanggal ini.
            </div>
          ) : (
            <div className="flex items-end gap-2 h-40 pt-4 pb-1 border-b border-slate-100 dark:border-slate-800 overflow-x-auto">
              {dailyDispensingTrend.map((day) => {
                const heightPct = Math.max(10, Math.round((day.itemCount / maxDailyItems) * 100));
                const shortDate = day.tanggal.slice(0, 5);
                return (
                  <div
                    key={day.tanggal}
                    className="flex-1 min-w-[34px] flex flex-col items-center justify-end h-full gap-1.5 group"
                    title={`${day.tanggal}: ${day.itemCount} item obat · ${day.visits.size} kunjungan`}
                  >
                    <span className="text-[10px] font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300">
                      {day.itemCount}
                    </span>
                    <div className="w-full max-w-[28px] flex-1 flex items-end">
                      <div
                        className="w-full rounded-t-md bg-teal-600/85 dark:bg-teal-500/85 group-hover:bg-teal-700 dark:group-hover:bg-teal-400 transition-colors"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                      {shortDate}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Category Composition Summary */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Komposisi Sediaan Aktif
              </h3>
              {onNavigateToTab && (
                <button
                  type="button"
                  onClick={() => onNavigateToTab('master_obat')}
                  className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                >
                  Buka Master Obat →
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {categoryComposition.map((cat) => (
                <div
                  key={cat.id}
                  className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40"
                >
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                    {cat.label}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="text-base font-bold font-mono text-slate-900 dark:text-white">
                      {cat.count}
                    </span>
                    {cat.alertCount > 0 ? (
                      <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        {cat.alertCount} kritis
                      </span>
                    ) : (
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                        Aman
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right 5: Recent Stock Mutations Feed */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                Mutasi Stok Terbaru
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Stok masuk, penyesuaian opname &amp; pemakaian kemasan klinik
              </p>
            </div>
            {onNavigateToTab && (
              <button
                type="button"
                onClick={() => onNavigateToTab('stok_obat')}
                className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
              >
                Buka Stok Obat →
              </button>
            )}
          </div>

          <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800/80">
            {mutasiList.length === 0 ? (
              <div className="py-12 px-6 text-center text-xs text-slate-400">
                Belum ada riwayat mutasi stok obat.
              </div>
            ) : (
              mutasiList.slice(0, 6).map((m) => (
                <div key={m.id} className="px-5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {m.tipe === 'masuk' ? (
                        <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : m.tipe === 'pakai_klinik' ? (
                        <Package className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : (
                        <ClipboardCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {m.obat_nama}
                      </span>
                    </div>
                    <div className="pl-5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      <span className="font-mono">{m.tanggal}</span>
                      <span> · </span>
                      <span>
                        {m.tipe === 'masuk'
                          ? 'Stok Masuk'
                          : m.tipe === 'pakai_klinik'
                            ? 'Pakai Klinik'
                            : 'Stok Opname'}
                      </span>
                      {m.keterangan && (
                        <>
                          <span> · </span>
                          <span className="truncate">{m.keterangan}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div
                      className={`text-xs font-bold ${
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
                      {m.satuan_terkecil}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {formatDecimalId(m.saldo_sebelum, 4)} → {formatDecimalId(m.saldo_sesudah, 4)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex items-center justify-between text-xs">
            {onNavigateToTab ? (
              <button
                type="button"
                onClick={() => onNavigateToTab('laporan_opname')}
                className="font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Buka Laporan Stock Opname</span>
              </button>
            ) : (
              <span className="text-slate-500">Mutasi Stok Terkini</span>
            )}
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {mutasiList.length} total mutasi
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
