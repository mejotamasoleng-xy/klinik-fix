/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Package,
  Plus,
  Search,
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  ClipboardCheck,
  Upload,
  Download,
  History,
  ArrowDownLeft,
  RotateCcw,
  Edit2,
  Check,
  X,
  FileSpreadsheet,
  ArrowUpDown,
  Printer,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import PageHeader from './ui/PageHeader';
import KpiStrip from './ui/KpiStrip';
import { MasterObatItem, StokMutasiItem } from '../types';
import {
  store,
  formatSetaraKotak,
  getEffectiveModePemakaian,
  getTodayFormatted,
  getWitaDateParts,
  getWitaTodayIso,
  inputFormatToDate,
  parseDate,
  parseIsoDateBounds,
  DateRangePreset,
  getWitaPresetRange,
  detectActiveWitaPreset,
} from '../lib/storage';
import {
  combineVialAndMlToBase,
  formatDecimalId,
  formatVialDanMl,
  roundQty,
  splitBaseVialToParts,
} from '../lib/pharmacyVialUtils';
import { exportReportToPdf, printIsolatedReport, CleanReportOptions } from '../lib/pdfReport';
import { confirmDialog, showToast } from '../lib/feedback';

type StokTab = 'saldo' | 'riwayat';
type StokFilter = 'all' | 'safe' | 'low' | 'empty';
type StokSort = 'status_priority' | 'name_asc' | 'stock_asc' | 'stock_desc';

interface ExcelPreviewRow {
  rowNum: number;
  rawId: string;
  rawNama: string;
  rawKekuatan: string;
  obat?: MasterObatItem;
  stokFisik: number | null;
  stokMinimum: number | null;
  diff: number | null;
  minChanged: boolean;
  error?: string;
}

export default function StokObat() {
  const [dataVersion, setDataVersion] = useState(0);
  useEffect(() => {
    return store.subscribe(() => setDataVersion((v) => v + 1));
  }, []);

  const [activeTab, setActiveTab] = useState<StokTab>('saldo');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StokFilter>('all');
  const [sortBy, setSortBy] = useState<StokSort>('status_priority');
  const [showInactive, setShowInactive] = useState(false);

  // Riwayat filter
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'all' | 'masuk' | 'opname' | 'pakai_klinik'>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [historyStartDate, setHistoryStartDate] = useState('');
  const [historyEndDate, setHistoryEndDate] = useState('');
  const [pakaiKlinikLoadingId, setPakaiKlinikLoadingId] = useState<string | null>(null);
  const [lastPakaiKlinikUndo, setLastPakaiKlinikUndo] = useState<{
    mutasiId: string;
    label: string;
    satuan: string;
  } | null>(null);

  // Inline Minimum Editor
  const [editingMinId, setEditingMinId] = useState<string | null>(null);
  const [editingMinVal, setEditingMinVal] = useState<string>('');
  const [savingMinId, setSavingMinId] = useState<string | null>(null);

  // Modal: Catat Stok Masuk
  const [masukModalOpen, setMasukModalOpen] = useState(false);
  const [masukObatId, setMasukObatId] = useState('');
  const [masukSatuanMode, setMasukSatuanMode] = useState<'satuan' | 'kotak' | 'ml'>('satuan');
  const [masukJumlah, setMasukJumlah] = useState<string>('');
  const [masukTanggal, setMasukTanggal] = useState<string>(getWitaTodayIso());
  const [masukKeterangan, setMasukKeterangan] = useState('');
  const [masukSubmitting, setMasukSubmitting] = useState(false);

  // Modal: Stok Opname Massal
  const [opnameModalOpen, setOpnameModalOpen] = useState(false);
  const [opnameTanggal, setOpnameTanggal] = useState<string>(getWitaTodayIso());
  const [opnameKeterangan, setOpnameKeterangan] = useState('Stok Opname Berkala');
  const [opnameSearch, setOpnameSearch] = useState('');
  const [opnameOnlyChanged, setOpnameOnlyChanged] = useState(false);
  const [opnameDraftFisik, setOpnameDraftFisik] = useState<Record<string, string>>({});
  const [opnameDraftMin, setOpnameDraftMin] = useState<Record<string, string>>({});
  const [opnameSubmitting, setOpnameSubmitting] = useState(false);

  // Modal: Impor Excel Stok Opname
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [excelTanggal, setExcelTanggal] = useState<string>(getWitaTodayIso());
  const [excelKeterangan, setExcelKeterangan] = useState('Stok Opname via Impor Excel');
  const [excelFileName, setExcelFileName] = useState('');
  const [excelPreviewRows, setExcelPreviewRows] = useState<ExcelPreviewRow[]>([]);
  const [excelSubmitting, setExcelSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const obatList = useMemo(() => store.getMasterObatList(), [dataVersion]);
  const obatByIdMap = useMemo(() => new Map(obatList.map((o) => [o.id, o])), [obatList]);
  const activeObatList = useMemo(
    () =>
      obatList
        .filter((o) => o.aktif)
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    [obatList]
  );
  const historyCoveredYears = useMemo(() => {
    const witaYear = getWitaDateParts().year;
    if (!historyStartDate && !historyEndDate) {
      const years = new Set<number>([witaYear]);
      store.getArchiveYearSummaries().forEach((y) => years.add(y.year));
      return Array.from(years);
    }
    const sy = parseInt((historyStartDate || '').split('-')[0], 10);
    const ey = parseInt((historyEndDate || '').split('-')[0], 10);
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
  }, [historyStartDate, historyEndDate, dataVersion]);

  useEffect(() => {
    if (activeTab !== 'riwayat') return;
    const missingYears = historyCoveredYears.filter(
      (y) => store.hasArchivedDataForYear(y) && !store.isArchiveYearLoaded(y)
    );
    if (missingYears.length === 0) return;
    void Promise.all(missingYears.map((y) => store.ensureArchiveYearLoaded(y)));
  }, [activeTab, historyCoveredYears, dataVersion]);

  const mutasiList = useMemo(
    () =>
      activeTab === 'riwayat'
        ? store.getStokMutasiListForYears(historyCoveredYears)
        : store.getStokMutasiList(),
    [activeTab, historyCoveredYears, dataVersion]
  );
  const summary = useMemo(() => store.getStokAlertsSummary(), [dataVersion]);

  const getStockStatus = (o: MasterObatItem): 'empty' | 'low' | 'safe' => {
    const stok = o.stok_saat_ini ?? 0;
    const min = o.stok_minimum ?? 10;
    if (stok <= 0) return 'empty';
    if (stok <= min) return 'low';
    return 'safe';
  };

  const filteredObatList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = obatList.filter((o) => {
      if (!showInactive && !o.aktif) return false;
      if (q) {
        const match =
          o.nama.toLowerCase().includes(q) ||
          o.kekuatan.toLowerCase().includes(q) ||
          o.satuan_terkecil.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (statusFilter !== 'all') {
        if (getStockStatus(o) !== statusFilter) return false;
      }
      return true;
    });

    const statusRank = { empty: 0, low: 1, safe: 2 };
    return filtered.sort((a, b) => {
      if (sortBy === 'status_priority') {
        const rDiff = statusRank[getStockStatus(a)] - statusRank[getStockStatus(b)];
        if (rDiff !== 0) return rDiff;
        return a.nama.localeCompare(b.nama, 'id');
      }
      if (sortBy === 'stock_asc') {
        return (a.stok_saat_ini ?? 0) - (b.stok_saat_ini ?? 0);
      }
      if (sortBy === 'stock_desc') {
        return (b.stok_saat_ini ?? 0) - (a.stok_saat_ini ?? 0);
      }
      return a.nama.localeCompare(b.nama, 'id');
    });
  }, [obatList, showInactive, searchTerm, statusFilter, sortBy]);

  const filteredMutasi = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const { startMs, endMs } = parseIsoDateBounds(historyStartDate, historyEndDate);
    return mutasiList.filter((m) => {
      if (historyTypeFilter !== 'all' && m.tipe !== historyTypeFilter) return false;
      if (startMs !== null || endMs !== null) {
        const d = parseDate(m.tanggal);
        if (!d) return false;
        const ms = d.getTime();
        if (startMs !== null && ms < startMs) return false;
        if (endMs !== null && ms > endMs) return false;
      }
      if (!q) return true;
      return (
        (m.obat_nama || '').toLowerCase().includes(q) ||
        (m.keterangan || '').toLowerCase().includes(q) ||
        (m.tanggal || '').toLowerCase().includes(q)
      );
    });
  }, [mutasiList, historyTypeFilter, historySearch, historyStartDate, historyEndDate]);

  const activeHistoryPreset = useMemo(
    () =>
      detectActiveWitaPreset(historyStartDate, historyEndDate, [
        'today',
        'this_month',
        'last_month',
      ]),
    [historyStartDate, historyEndDate]
  );

  const handleHistoryDatePreset = (preset: 'all' | Extract<DateRangePreset, 'today' | 'this_month' | 'last_month'>) => {
    if (preset === 'all') {
      setHistoryStartDate('');
      setHistoryEndDate('');
      return;
    }
    const range = getWitaPresetRange(preset);
    setHistoryStartDate(range.start);
    setHistoryEndDate(range.end);
  };

  const opnameHistoryRows = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const { startMs, endMs } = parseIsoDateBounds(historyStartDate, historyEndDate);
    return mutasiList.filter((m) => {
      if (m.tipe !== 'opname') return false;
      if (startMs !== null || endMs !== null) {
        const d = parseDate(m.tanggal);
        if (!d) return false;
        const ms = d.getTime();
        if (startMs !== null && ms < startMs) return false;
        if (endMs !== null && ms > endMs) return false;
      }
      if (!q) return true;
      return (
        (m.obat_nama || '').toLowerCase().includes(q) ||
        (m.keterangan || '').toLowerCase().includes(q) ||
        (m.tanggal || '').toLowerCase().includes(q)
      );
    });
  }, [mutasiList, historySearch, historyStartDate, historyEndDate]);

  const opnameSummaryStats = useMemo(() => {
    let plusTotal = 0;
    let minusTotal = 0;
    for (const m of opnameHistoryRows) {
      if (m.jumlah_perubahan > 0) plusTotal += m.jumlah_perubahan;
      if (m.jumlah_perubahan < 0) minusTotal += Math.abs(m.jumlah_perubahan);
    }
    return {
      count: opnameHistoryRows.length,
      plusTotal,
      minusTotal,
    };
  }, [opnameHistoryRows]);

  // Open Catat Stok Masuk modal
  const openMasukModal = (preselectedId?: string) => {
    const defaultId = preselectedId || activeObatList[0]?.id || '';
    setMasukObatId(defaultId);
    setMasukSatuanMode('satuan');
    setMasukJumlah('');
    setMasukTanggal(getWitaTodayIso());
    setMasukKeterangan('');
    setMasukModalOpen(true);
  };

  const selectedMasukObat = useMemo(
    () => obatList.find((o) => o.id === masukObatId) || null,
    [obatList, masukObatId]
  );

  const masukComputedQty = useMemo(() => {
    const rawNum = Number(masukJumlah);
    if (!Number.isFinite(rawNum) || rawNum <= 0 || !selectedMasukObat) return 0;
    const vialMl = Number(selectedMasukObat.isi_per_vial_ml ?? 0);
    if (masukSatuanMode === 'kotak') {
      return Math.round(rawNum) * Math.max(1, selectedMasukObat.isi_per_kotak || 1);
    }
    if (masukSatuanMode === 'ml' && vialMl > 0) {
      return roundQty(rawNum / vialMl, 6);
    }
    return vialMl > 0 ? roundQty(rawNum, 4) : Math.round(rawNum);
  }, [masukJumlah, masukSatuanMode, selectedMasukObat]);

  const handleSubmitMasuk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMasukObat) {
      showToast('Pilih obat terlebih dahulu.', 'warning');
      return;
    }
    const rawNum = Number(masukJumlah);
    const vialMl = Number(selectedMasukObat.isi_per_vial_ml ?? 0);
    const jumlahVal =
      masukSatuanMode === 'kotak'
        ? Math.round(rawNum)
        : masukSatuanMode === 'ml' || vialMl > 0
          ? roundQty(rawNum, 4)
          : Math.round(rawNum);
    if (!Number.isFinite(jumlahVal) || jumlahVal <= 0 || masukComputedQty <= 0) {
      showToast('Masukkan jumlah stok masuk lebih dari 0.', 'warning');
      return;
    }
    setMasukSubmitting(true);
    try {
      await store.catatStokMasuk({
        obat_id: selectedMasukObat.id,
        jumlah: jumlahVal,
        satuan_mode: masukSatuanMode,
        tanggal: inputFormatToDate(masukTanggal),
        keterangan: masukKeterangan.trim() || undefined,
      });
      const addedText =
        vialMl > 0
          ? formatVialDanMl(masukComputedQty, vialMl, selectedMasukObat.satuan_terkecil)
          : `${formatDecimalId(masukComputedQty, 2)} ${selectedMasukObat.satuan_terkecil}`;
      showToast(
        `Stok masuk ${selectedMasukObat.nama} (+${addedText}) berhasil dicatat.`,
        'success'
      );
      setMasukModalOpen(false);
    } catch (err: any) {
      showToast(err?.message || 'Gagal mencatat stok masuk.', 'error');
    } finally {
      setMasukSubmitting(false);
    }
  };

  // Inline Minimum Threshold save
  const handleSaveInlineMin = async (obat: MasterObatItem) => {
    const parsed = roundQty(Number(editingMinVal), 2);
    if (!Number.isFinite(parsed) || parsed < 0) {
      showToast('Batas minimum harus angka 0 atau lebih.', 'warning');
      return;
    }
    setSavingMinId(obat.id);
    try {
      await store.updateStokMinimum(obat.id, parsed);
      setEditingMinId(null);
      showToast(
        `Batas minimum ${obat.nama} diperbarui menjadi ${formatDecimalId(parsed, 2)} ${obat.satuan_terkecil}.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal memperbarui batas minimum.', 'error');
    } finally {
      setSavingMinId(null);
    }
  };

  // Open Stok Opname Massal modal
  const openOpnameModal = (focusObatId?: string) => {
    const fisikInit: Record<string, string> = {};
    const minInit: Record<string, string> = {};
    for (const o of activeObatList) {
      fisikInit[o.id] = String(Math.max(0, o.stok_saat_ini ?? 0));
      minInit[o.id] = String(o.stok_minimum ?? 10);
    }
    setOpnameDraftFisik(fisikInit);
    setOpnameDraftMin(minInit);
    setOpnameTanggal(getWitaTodayIso());
    setOpnameKeterangan('Stok Opname Berkala');
    setOpnameOnlyChanged(false);
    if (focusObatId) {
      const target = activeObatList.find((o) => o.id === focusObatId);
      setOpnameSearch(target ? target.nama : '');
    } else {
      setOpnameSearch('');
    }
    setOpnameModalOpen(true);
  };

  const opnameChangedEntries = useMemo(() => {
    const list: Array<{ obat: MasterObatItem; fisik: number; min: number; diff: number; minChanged: boolean }> = [];
    for (const o of activeObatList) {
      const rawFisik = opnameDraftFisik[o.id];
      const rawMin = opnameDraftMin[o.id];
      const fisik = rawFisik === '' || rawFisik === undefined ? NaN : roundQty(Number(rawFisik), 6);
      const min =
        rawMin === '' || rawMin === undefined
          ? (o.stok_minimum ?? 10)
          : roundQty(Number(rawMin), 2);
      if (!Number.isFinite(fisik) || fisik < 0 || !Number.isFinite(min) || min < 0) continue;
      const curStok = o.stok_saat_ini ?? 0;
      const curMin = o.stok_minimum ?? 10;
      const diff = roundQty(fisik - curStok, 6);
      const minChanged = Math.abs(min - curMin) > 1e-4;
      if (Math.abs(diff) > 1e-5 || minChanged) {
        list.push({ obat: o, fisik, min, diff, minChanged });
      }
    }
    return list;
  }, [activeObatList, opnameDraftFisik, opnameDraftMin]);

  const opnameFilteredObat = useMemo(() => {
    const q = opnameSearch.trim().toLowerCase();
    const changedSet = new Set(opnameChangedEntries.map((c) => c.obat.id));
    return activeObatList.filter((o) => {
      if (opnameOnlyChanged && !changedSet.has(o.id)) return false;
      if (!q) return true;
      return o.nama.toLowerCase().includes(q) || o.kekuatan.toLowerCase().includes(q);
    });
  }, [activeObatList, opnameSearch, opnameOnlyChanged, opnameChangedEntries]);

  const handleSubmitOpname = async () => {
    if (opnameChangedEntries.length === 0) {
      showToast('Belum ada perubahan stok fisik atau batas minimum.', 'info');
      return;
    }
    setOpnameSubmitting(true);
    try {
      const res = await store.simpanStokOpname({
        entries: opnameChangedEntries.map((c) => ({
          obat_id: c.obat.id,
          stok_fisik: c.fisik,
          stok_minimum: c.min,
        })),
        tanggal: inputFormatToDate(opnameTanggal),
        keterangan: opnameKeterangan.trim() || 'Stok Opname Berkala',
      });
      showToast(
        `Stok opname tersimpan: ${res.updatedCount} obat diperbarui (${res.mutasiCount} penyesuaian saldo).`,
        'success'
      );
      setOpnameModalOpen(false);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan stok opname.', 'error');
    } finally {
      setOpnameSubmitting(false);
    }
  };

  // Excel Template Download & Upload Parser
  const handleDownloadTemplateExcel = () => {
    const rows = activeObatList.map((o, idx) => ({
      No: idx + 1,
      'ID Obat': o.id,
      'Nama Obat': o.nama,
      Kekuatan: o.kekuatan,
      Satuan: o.satuan_terkecil,
      'Isi per Kotak': o.isi_per_kotak,
      'Saldo Sistem': o.stok_saat_ini ?? 0,
      'Stok Fisik': Math.max(0, o.stok_saat_ini ?? 0),
      'Batas Minimum': o.stok_minimum ?? 10,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 24 },
      { wch: 28 },
      { wch: 16 },
      { wch: 10 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 15 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template Stok Opname');
    XLSX.writeFile(wb, `Template_Stok_Opname_${getWitaTodayIso()}.xlsx`);
    showToast('Template Excel stok opname berhasil diunduh.', 'success');
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(firstSheet, { defval: '' });

      const obatById = new Map(obatList.map((o) => [o.id.trim(), o]));
      const obatByNameKey = new Map(
        obatList.map((o) => [
          `${o.nama.trim().toLowerCase().replace(/\s+/g, ' ')}_${o.kekuatan.trim().toLowerCase().replace(/\s+/g, ' ')}`,
          o,
        ])
      );

      const preview: ExcelPreviewRow[] = rawRows.map((row, idx) => {
        const getVal = (keys: string[]) => {
          for (const k of Object.keys(row)) {
            const norm = k.trim().toLowerCase();
            if (keys.includes(norm)) return row[k];
          }
          return undefined;
        };

        const rawId = String(getVal(['id obat', 'id_obat', 'obat_id', 'id']) ?? '').trim();
        const rawNama = String(getVal(['nama obat', 'nama_obat', 'nama']) ?? '').trim();
        const rawKekuatan = String(getVal(['kekuatan', 'sediaan', 'dosis']) ?? '').trim();
        const rawFisik = getVal(['stok fisik', 'stok_fisik', 'fisik', 'stok aktual', 'stok']);
        const rawMin = getVal(['batas minimum', 'stok minimum', 'stok_minimum', 'minimum', 'min']);

        let matched = rawId ? obatById.get(rawId) : undefined;
        if (!matched && rawNama) {
          const nameKey = `${rawNama.toLowerCase().replace(/\s+/g, ' ')}_${rawKekuatan
            .toLowerCase()
            .replace(/\s+/g, ' ')}`;
          matched = obatByNameKey.get(nameKey);
          if (!matched) {
            matched = obatList.find(
              (o) => o.nama.trim().toLowerCase() === rawNama.toLowerCase()
            );
          }
        }

        if (!matched) {
          return {
            rowNum: idx + 2,
            rawId,
            rawNama,
            rawKekuatan,
            stokFisik: null,
            stokMinimum: null,
            diff: null,
            minChanged: false,
            error: 'Obat tidak cocok di Master Obat',
          };
        }

        if (rawFisik === '' || rawFisik === undefined || rawFisik === null) {
          return {
            rowNum: idx + 2,
            rawId,
            rawNama: matched.nama,
            rawKekuatan: matched.kekuatan,
            obat: matched,
            stokFisik: null,
            stokMinimum: null,
            diff: null,
            minChanged: false,
            error: 'Kolom Stok Fisik kosong (dilewati)',
          };
        }

        const parsedFisik = roundQty(Number(rawFisik), 6);
        if (!Number.isFinite(parsedFisik) || parsedFisik < 0) {
          return {
            rowNum: idx + 2,
            rawId,
            rawNama: matched.nama,
            rawKekuatan: matched.kekuatan,
            obat: matched,
            stokFisik: null,
            stokMinimum: null,
            diff: null,
            minChanged: false,
            error: 'Stok Fisik harus angka >= 0',
          };
        }

        const curMin = matched.stok_minimum ?? 10;
        let parsedMin = curMin;
        if (rawMin !== '' && rawMin !== undefined && rawMin !== null) {
          const minNum = roundQty(Number(rawMin), 2);
          if (!Number.isFinite(minNum) || minNum < 0) {
            return {
              rowNum: idx + 2,
              rawId,
              rawNama: matched.nama,
              rawKekuatan: matched.kekuatan,
              obat: matched,
              stokFisik: parsedFisik,
              stokMinimum: null,
              diff: null,
              minChanged: false,
              error: 'Batas Minimum tidak valid',
            };
          }
          parsedMin = minNum;
        }

        const curStok = matched.stok_saat_ini ?? 0;
        return {
          rowNum: idx + 2,
          rawId,
          rawNama: matched.nama,
          rawKekuatan: matched.kekuatan,
          obat: matched,
          stokFisik: parsedFisik,
          stokMinimum: parsedMin,
          diff: roundQty(parsedFisik - curStok, 6),
          minChanged: Math.abs(parsedMin - curMin) > 1e-4,
        };
      });

      setExcelPreviewRows(preview);
    } catch (err: any) {
      showToast(err?.message || 'Gagal membaca file Excel.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const excelValidChanges = useMemo(
    () =>
      excelPreviewRows.filter(
        (r) =>
          !r.error &&
          r.obat &&
          r.stokFisik !== null &&
          (Math.abs(r.diff ?? 0) > 1e-5 || r.minChanged)
      ),
    [excelPreviewRows]
  );

  const handleApplyExcelOpname = async () => {
    if (excelValidChanges.length === 0) {
      showToast('Tidak ada baris dengan perubahan stok atau batas minimum.', 'info');
      return;
    }
    setExcelSubmitting(true);
    try {
      const res = await store.simpanStokOpname({
        entries: excelValidChanges.map((r) => ({
          obat_id: r.obat!.id,
          stok_fisik: r.stokFisik!,
          stok_minimum: r.stokMinimum ?? undefined,
        })),
        tanggal: inputFormatToDate(excelTanggal),
        keterangan: excelKeterangan.trim() || `Stok Opname Excel (${excelFileName || 'impor'})`,
      });
      showToast(
        `Impor Excel berhasil: ${res.updatedCount} obat diperbarui (${res.mutasiCount} penyesuaian stok).`,
        'success'
      );
      setExcelModalOpen(false);
      setExcelPreviewRows([]);
      setExcelFileName('');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menerapkan stok opname dari Excel.', 'error');
    } finally {
      setExcelSubmitting(false);
    }
  };

  const handlePakaiKlinik = async (o: MasterObatItem) => {
    const curStok = o.stok_saat_ini ?? 0;
    const confirmed = await confirmDialog({
      title: `Catat Pemakaian 1 ${o.satuan_terkecil} di Klinik?`,
      message: `Saldo "${o.nama} ${o.kekuatan}" akan berkurang 1 ${o.satuan_terkecil} (${curStok} → ${curStok - 1}). Jika salah klik, masih dapat dibatalkan dari tombol Urungkan atau tab Riwayat Mutasi Stok.`,
      confirmLabel: `Ya, Kurangi 1 ${o.satuan_terkecil}`,
      tone: 'warning',
    });
    if (!confirmed) return;

    setPakaiKlinikLoadingId(o.id);
    try {
      const res = await store.catatPemakaianKlinik({
        obat_id: o.id,
        jumlah: 1,
        tanggal: getTodayFormatted(),
      });
      const sisa = res.obat.stok_saat_ini ?? 0;
      const min = res.obat.stok_minimum ?? 10;
      setLastPakaiKlinikUndo({
        mutasiId: res.mutasi.id,
        label: `${o.nama} ${o.kekuatan}`.trim(),
        satuan: o.satuan_terkecil,
      });
      showToast(
        `1 ${o.satuan_terkecil} ${o.nama} ${o.kekuatan} dicatat dibuka/dipakai di klinik. Sisa: ${sisa} ${o.satuan_terkecil}.`,
        sisa <= min ? 'warning' : 'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal mencatat pemakaian kemasan klinik.', 'error');
    } finally {
      setPakaiKlinikLoadingId(null);
    }
  };

  const handleQuickUndoPakaiKlinik = async () => {
    if (!lastPakaiKlinikUndo) return;
    const target = lastPakaiKlinikUndo;
    try {
      await store.batalStokMasuk(target.mutasiId);
      setLastPakaiKlinikUndo(null);
      showToast(
        `Pemakaian 1 ${target.satuan} ${target.label} dibatalkan, saldo stok dikembalikan.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal membatalkan pemakaian kemasan klinik.', 'error');
    }
  };

  const handleBatalStokMasuk = async (mutasi: StokMutasiItem) => {
    const isPakaiKlinik = mutasi.tipe === 'pakai_klinik';
    const ok = await confirmDialog({
      title: isPakaiKlinik ? 'Batalkan Pemakaian Kemasan Klinik' : 'Batalkan Pencatatan Stok Masuk',
      message: isPakaiKlinik
        ? `Batalkan entri pemakaian klinik "${mutasi.obat_nama}" sebesar ${Math.abs(mutasi.jumlah_perubahan)} ${mutasi.satuan_terkecil || 'satuan'}? Saldo stok obat akan dikembalikan (+${Math.abs(mutasi.jumlah_perubahan)}).`
        : `Batalkan entri stok masuk "${mutasi.obat_nama}" sebesar +${mutasi.jumlah_perubahan} ${mutasi.satuan_terkecil || 'satuan'}? Saldo stok obat akan dikurangi kembali sejumlah tersebut.`,
      confirmLabel: 'Ya, Batalkan',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await store.batalStokMasuk(mutasi.id);
      if (lastPakaiKlinikUndo?.mutasiId === mutasi.id) {
        setLastPakaiKlinikUndo(null);
      }
      showToast(
        isPakaiKlinik
          ? 'Entri pemakaian kemasan klinik berhasil dibatalkan dan saldo dikembalikan.'
          : 'Entri stok masuk berhasil dibatalkan dan saldo disesuaikan.',
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal membatalkan entri mutasi stok.', 'error');
    }
  };

  const exportStokExcel = () => {
    const rows = filteredObatList.map((o, i) => {
      const status = getStockStatus(o);
      const statusLabel = status === 'empty' ? 'Habis / Minus' : status === 'low' ? 'Menipis' : 'Aman';
      const stok = o.stok_saat_ini ?? 0;
      return {
        No: i + 1,
        'Nama Obat': o.nama,
        Kekuatan: o.kekuatan,
        'Saldo Stok': stok,
        Satuan: o.satuan_terkecil,
        'Setara Kemasan':
          stok > 0
            ? formatSetaraKotak(
                stok,
                o.isi_per_kotak,
                o.satuan_terkecil,
                o.isi_per_strip ?? 0,
                o.isi_per_vial_ml ?? 0
              )
            : `${formatDecimalId(stok, 2)} ${o.satuan_terkecil}`,
        'Batas Minimum': o.stok_minimum ?? 10,
        Status: statusLabel,
        'Status Katalog': o.aktif ? 'Aktif' : 'Nonaktif',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 28 },
      { wch: 16 },
      { wch: 12 },
      { wch: 10 },
      { wch: 24 },
      { wch: 14 },
      { wch: 14 },
      { wch: 12 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Saldo Stok Obat');
    XLSX.writeFile(wb, `Saldo_Stok_Obat_${getWitaTodayIso()}.xlsx`);
    showToast('Laporan saldo stok berhasil diekspor ke Excel.', 'success');
  };

  const getOpnamePeriodeLabel = (): string => {
    if (!historyStartDate && !historyEndDate) return 'Semua Periode Riwayat Opname';
    if (historyStartDate && historyEndDate) {
      const s = inputFormatToDate(historyStartDate);
      const e = inputFormatToDate(historyEndDate);
      return s === e ? s : `${s} s/d ${e}`;
    }
    if (historyStartDate) return `Mulai ${inputFormatToDate(historyStartDate)}`;
    return `Sampai ${inputFormatToDate(historyEndDate)}`;
  };

  const getOpnameReportOptions = (): CleanReportOptions => {
    const periodeLabel = getOpnamePeriodeLabel();
    const obatMap = new Map(obatList.map((o) => [o.id, o]));

    return {
      title: 'LAPORAN & BERITA ACARA STOCK OPNAME OBAT',
      subtitle: 'KLINIK PRATAMA LAPAS KELAS IIB DOMPU',
      periode: `Periode: ${periodeLabel}`,
      orientation: 'landscape',
      fileName: `Laporan_Stock_Opname_${getWitaTodayIso()}.pdf`,
      infoGrid: [
        { label: 'Periode Opname', value: periodeLabel },
        { label: 'Jumlah Penyesuaian Opname', value: `${opnameSummaryStats.count} catatan` },
        {
          label: 'Total Selisih Penyesuaian',
          value: `+${opnameSummaryStats.plusTotal.toLocaleString('id-ID')} / -${opnameSummaryStats.minusTotal.toLocaleString('id-ID')} unit`,
        },
        { label: 'Total Obat Aktif Saat Ini', value: `${activeObatList.length} item (${summary.lowCount} menipis, ${summary.emptyCount} habis)` },
      ],
      tables: [
        {
          sectionTitle: '1. Rincian Penyesuaian Stock Opname',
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
          rows: opnameHistoryRows.map((m, idx) => {
            const obat = obatMap.get(m.obat_id);
            const satuan = m.satuan_terkecil || obat?.satuan_terkecil || 'unit';
            const setaraFisik = obat
              ? formatSetaraKotak(
                  Math.max(0, m.saldo_sesudah),
                  obat.isi_per_kotak,
                  satuan,
                  obat.isi_per_strip ?? 0,
                  obat.isi_per_vial_ml ?? 0
                )
              : `${formatDecimalId(m.saldo_sesudah, 2)} ${satuan}`;
            return [
              idx + 1,
              m.tanggal,
              m.obat_nama || (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '-'),
              satuan,
              m.saldo_sebelum.toLocaleString('id-ID'),
              m.saldo_sesudah.toLocaleString('id-ID'),
              m.jumlah_perubahan > 0
                ? `+${m.jumlah_perubahan.toLocaleString('id-ID')}`
                : m.jumlah_perubahan.toLocaleString('id-ID'),
              setaraFisik,
              m.keterangan || 'Stok Opname',
            ];
          }),
          alignCenterCols: [0, 1, 3],
          alignRightCols: [4, 5, 6],
          emptyMessage: `Tidak ada catatan penyesuaian Stock Opname pada filter "${periodeLabel}". Lihat lampiran saldo fisik di bawah.`,
        },
        {
          sectionTitle: '2. Lampiran Saldo Persediaan Obat Aktif Saat Ini',
          headers: [
            'No',
            'Nama Obat',
            'Kekuatan',
            'Saldo Saat Ini',
            'Satuan',
            'Setara Kemasan',
            'Batas Minimum',
            'Status',
          ],
          rows: activeObatList.map((o, idx) => {
            const stok = o.stok_saat_ini ?? 0;
            const status = getStockStatus(o);
            const statusText =
              status === 'empty' ? (stok < 0 ? 'Minus' : 'Habis') : status === 'low' ? 'Menipis' : 'Aman';
            return [
              idx + 1,
              o.nama,
              o.kekuatan,
              stok.toLocaleString('id-ID'),
              o.satuan_terkecil,
              stok > 0
                ? formatSetaraKotak(
                    stok,
                    o.isi_per_kotak,
                    o.satuan_terkecil,
                    o.isi_per_strip ?? 0,
                    o.isi_per_vial_ml ?? 0
                  )
                : `${formatDecimalId(stok, 2)} ${o.satuan_terkecil}`,
              (o.stok_minimum ?? 10).toLocaleString('id-ID'),
              statusText,
            ];
          }),
          alignCenterCols: [0, 4, 7],
          alignRightCols: [3, 6],
          emptyMessage: 'Belum ada data obat aktif.',
        },
      ],
      notes: [
        '1. Kolom Saldo Sistem menunjukkan saldo tercatat sesaat sebelum penyesuaian Stock Opname.',
        '2. Kolom Stok Fisik menunjukkan jumlah aktual hasil pemeriksaan fisik di ruang farmasi klinik.',
        '3. Lampiran 2 menyajikan posisi saldo akhir seluruh obat aktif hingga laporan ini dicetak.',
      ],
      signature: {
        showLeft: true,
        leftTitle: 'Mengetahui,',
        leftRole: 'Kepala Lembaga Pemasyarakatan Kelas IIB Dompu',
        rightRole: 'Petugas Farmasi / Dokter Penanggung Jawab Klinik',
        rightNip: 'Klinik Pratama Lapas Kelas IIB Dompu',
      },
    };
  };

  const exportOpnameExcel = () => {
    const obatMap = new Map(obatList.map((o) => [o.id, o]));
    const wb = XLSX.utils.book_new();

    const opnameRows = opnameHistoryRows.map((m, idx) => {
      const obat = obatMap.get(m.obat_id);
      const satuan = m.satuan_terkecil || obat?.satuan_terkecil || 'unit';
      return {
        No: idx + 1,
        Tanggal: m.tanggal,
        'Nama Obat': m.obat_nama || (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '-'),
        Satuan: satuan,
        'Saldo Sistem (Sebelum)': m.saldo_sebelum,
        'Stok Fisik (Sesudah)': m.saldo_sesudah,
        'Selisih (+/-)': m.jumlah_perubahan,
        'Setara Kemasan (Fisik)': obat
          ? formatSetaraKotak(
              Math.max(0, m.saldo_sesudah),
              obat.isi_per_kotak,
              satuan,
              obat.isi_per_strip ?? 0,
              obat.isi_per_vial_ml ?? 0
            )
          : `${formatDecimalId(m.saldo_sesudah, 2)} ${satuan}`,
        Keterangan: m.keterangan || 'Stok Opname',
      };
    });

    const wsOpname = XLSX.utils.json_to_sheet(
      opnameRows.length > 0
        ? opnameRows
        : [
            {
              No: '-',
              Tanggal: '-',
              'Nama Obat': `Tidak ada penyesuaian opname pada periode ${getOpnamePeriodeLabel()}`,
              Satuan: '-',
              'Saldo Sistem (Sebelum)': 0,
              'Stok Fisik (Sesudah)': 0,
              'Selisih (+/-)': 0,
              'Setara Kemasan (Fisik)': '-',
              Keterangan: '-',
            },
          ]
    );
    wsOpname['!cols'] = [
      { wch: 5 },
      { wch: 13 },
      { wch: 30 },
      { wch: 10 },
      { wch: 20 },
      { wch: 20 },
      { wch: 14 },
      { wch: 24 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, wsOpname, 'Laporan Stock Opname');

    const saldoSnapshotRows = activeObatList.map((o, idx) => {
      const stok = o.stok_saat_ini ?? 0;
      const status = getStockStatus(o);
      return {
        No: idx + 1,
        'Nama Obat': o.nama,
        Kekuatan: o.kekuatan,
        'Saldo Saat Ini': stok,
        Satuan: o.satuan_terkecil,
        'Setara Kemasan':
          stok > 0
            ? formatSetaraKotak(
                stok,
                o.isi_per_kotak,
                o.satuan_terkecil,
                o.isi_per_strip ?? 0,
                o.isi_per_vial_ml ?? 0
              )
            : `${formatDecimalId(stok, 2)} ${o.satuan_terkecil}`,
        'Batas Minimum': o.stok_minimum ?? 10,
        Status: status === 'empty' ? (stok < 0 ? 'Minus' : 'Habis') : status === 'low' ? 'Menipis' : 'Aman',
      };
    });
    const wsSaldo = XLSX.utils.json_to_sheet(saldoSnapshotRows);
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
    showToast('Laporan Stock Opname berhasil diekspor ke Excel.', 'success');
  };

  const renderStatusCell = (o: MasterObatItem) => {
    const status = getStockStatus(o);
    const stok = o.stok_saat_ini ?? 0;
    if (status === 'empty') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
          <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
          <span>{stok < 0 ? 'Minus' : 'Habis'}</span>
        </span>
      );
    }
    if (status === 'low') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Menipis</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Aman</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Farmasi & Obat"
        title="Stok Obat"
        description="Pantau saldo persediaan obat harian, catat penerimaan stok masuk, dan perbarui stok fisik lewat Stok Opname atau impor Excel."
        meta={
          <>
            <span className="font-mono tabular-nums">{summary.totalActive} obat aktif</span>
            <span> · </span>
            <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {summary.lowCount} menipis
            </span>
            <span> · </span>
            <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
              {summary.emptyCount} habis
            </span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              onClick={exportStokExcel}
              className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor Saldo</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setExcelTanggal(getWitaTodayIso());
                setExcelKeterangan('Stok Opname via Impor Excel');
                setExcelPreviewRows([]);
                setExcelFileName('');
                setExcelModalOpen(true);
              }}
              className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Impor Excel</span>
            </button>
            <button
              type="button"
              onClick={() => openOpnameModal()}
              className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Stok Opname</span>
            </button>
            <button
              type="button"
              onClick={() => openMasukModal()}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors shadow-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Catat Stok Masuk</span>
            </button>
          </>
        }
      />

      <KpiStrip
        items={[
          {
            id: 'all',
            label: 'Total Obat Aktif',
            value: summary.totalActive,
            unit: 'item',
            hint: 'Tersedia untuk peresepan',
            icon: <Package className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
            tone: 'default',
            actionLabel: statusFilter === 'all' ? 'Aktif' : 'Lihat semua',
            onClick: () => {
              setActiveTab('saldo');
              setStatusFilter('all');
            },
          },
          {
            id: 'safe',
            label: 'Stok Aman',
            value: summary.safeCount,
            unit: 'item',
            hint: 'Saldo di atas batas minimum',
            icon: <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
            tone: 'teal',
            actionLabel: statusFilter === 'safe' ? 'Aktif' : 'Filter',
            onClick: () => {
              setActiveTab('saldo');
              setStatusFilter('safe');
            },
          },
          {
            id: 'low',
            label: 'Stok Menipis',
            value: summary.lowCount,
            unit: 'item',
            hint: 'Saldo ≤ batas minimum',
            icon: <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
            tone: 'amber',
            actionLabel: statusFilter === 'low' ? 'Aktif' : 'Perlu cek',
            onClick: () => {
              setActiveTab('saldo');
              setStatusFilter('low');
            },
          },
          {
            id: 'empty',
            label: 'Stok Habis / Minus',
            value: summary.emptyCount,
            unit: 'item',
            hint: 'Saldo ≤ 0 · Perlu stok masuk',
            icon: <AlertOctagon className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
            tone: 'rose',
            actionLabel: statusFilter === 'empty' ? 'Aktif' : 'Tindak lanjuti',
            onClick: () => {
              setActiveTab('saldo');
              setStatusFilter('empty');
            },
          },
        ]}
      />

      {/* Primary Section Tabs (max 2) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('saldo')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
              activeTab === 'saldo'
                ? 'border-teal-600 text-teal-700 dark:text-teal-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Saldo Stok Saat Ini</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('riwayat')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
              activeTab === 'riwayat'
                ? 'border-teal-600 text-teal-700 dark:text-teal-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Riwayat Mutasi Stok</span>
            <span className="font-mono tabular-nums text-[11px] text-slate-400">
              ({mutasiList.length})
            </span>
          </button>
        </div>
      </div>

      {activeTab === 'saldo' ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
          {lastPakaiKlinikUndo && (
            <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-amber-900 dark:text-amber-200">
                Baru dicatat buka/pakai <strong>1 {lastPakaiKlinikUndo.satuan}</strong>{' '}
                <strong>{lastPakaiKlinikUndo.label}</strong> di klinik. Salah klik?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleQuickUndoPakaiKlinik()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Urungkan (+1 {lastPakaiKlinikUndo.satuan})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLastPakaiKlinikUndo(null)}
                  className="p-1 text-amber-700/70 hover:text-amber-900 dark:text-amber-300/70 dark:hover:text-amber-100 rounded"
                  title="Tutup"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          {/* Toolbar */}
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama obat, kekuatan, atau satuan..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'safe', label: 'Aman' },
                    { id: 'low', label: 'Menipis' },
                    { id: 'empty', label: 'Habis' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      statusFilter === f.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as StokSort)}
                  className="text-xs bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none"
                >
                  <option value="status_priority">Prioritas Pengadaan</option>
                  <option value="name_asc">Nama (A–Z)</option>
                  <option value="stock_asc">Saldo Terendah</option>
                  <option value="stock_desc">Saldo Tertinggi</option>
                </select>
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 px-2 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                <span>Tampilkan nonaktif</span>
              </label>
            </div>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-4 w-12">No</th>
                  <th className="py-3 px-4">Nama Obat & Sediaan</th>
                  <th className="py-3 px-4">Saldo Stok Saat Ini</th>
                  <th className="py-3 px-4">Setara Kemasan</th>
                  <th className="py-3 px-4">Batas Minimum</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filteredObatList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      Tidak ada obat yang sesuai filter pencarian.
                    </td>
                  </tr>
                ) : (
                  filteredObatList.map((o, idx) => {
                    const stok = o.stok_saat_ini ?? 0;
                    const min = o.stok_minimum ?? 10;
                    const status = getStockStatus(o);
                    const isEditingMin = editingMinId === o.id;

                    return (
                      <tr
                        key={o.id}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                          !o.aktif ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {o.nama}{' '}
                            <span className="font-medium text-teal-700 dark:text-teal-400">
                              {o.kekuatan}
                            </span>
                            {!o.aktif && (
                              <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                                · Nonaktif
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            1 kotak = {o.isi_per_kotak} {o.satuan_terkecil}
                            {o.isi_per_strip && o.isi_per_strip > 1
                              ? ` · 1 strip = ${o.isi_per_strip} ${o.satuan_terkecil}`
                              : ''}
                            {(o.isi_per_vial_ml ?? 0) > 0
                              ? ` · 1 ${o.satuan_terkecil} = ${formatDecimalId(o.isi_per_vial_ml!)} ml`
                              : ''}
                            {getEffectiveModePemakaian(o) !== 'standar'
                              ? getEffectiveModePemakaian(o) === 'suntik'
                                ? ' · Suntik per ml'
                                : ` · Pemakaian klinik (${getEffectiveModePemakaian(o)})`
                              : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {(o.isi_per_vial_ml ?? 0) > 0 && o.satuan_terkecil.toLowerCase() !== 'ml' ? (
                            <div>
                              <div
                                className={`font-mono tabular-nums text-sm font-bold ${
                                  status === 'empty'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : status === 'low'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                {formatVialDanMl(stok, o.isi_per_vial_ml!, o.satuan_terkecil)}
                              </div>
                              <div className="font-mono tabular-nums text-[10px] text-slate-400">
                                ({formatDecimalId(stok * o.isi_per_vial_ml!, 2)} ml · {formatDecimalId(stok, 4)}{' '}
                                {o.satuan_terkecil})
                              </div>
                            </div>
                          ) : (
                            <>
                              <span
                                className={`font-mono tabular-nums text-sm font-bold ${
                                  status === 'empty'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : status === 'low'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                {formatDecimalId(stok, 2)}
                              </span>{' '}
                              <span className="text-slate-500 dark:text-slate-400">
                                {o.satuan_terkecil}
                              </span>
                            </>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                          {stok > 0
                            ? formatSetaraKotak(
                                stok,
                                o.isi_per_kotak,
                                o.satuan_terkecil,
                                o.isi_per_strip ?? 0,
                                o.isi_per_vial_ml ?? 0
                              )
                            : stok < 0
                              ? `Defisit ${formatDecimalId(Math.abs(stok), 2)} ${o.satuan_terkecil}`
                              : `0 ${o.satuan_terkecil}`}
                        </td>
                        <td className="py-3 px-4">
                          {isEditingMin ? (
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={editingMinVal}
                                onChange={(e) => setEditingMinVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleSaveInlineMin(o);
                                  if (e.key === 'Escape') setEditingMinId(null);
                                }}
                                autoFocus
                                className="w-16 px-2 py-1 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-teal-500 rounded text-slate-900 dark:text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={savingMinId === o.id}
                                onClick={() => void handleSaveInlineMin(o)}
                                className="p-1 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded"
                                title="Simpan batas minimum"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingMinId(null)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded"
                                title="Batal"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMinId(o.id);
                                setEditingMinVal(String(min));
                              }}
                              className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 group"
                              title="Klik untuk ubah batas minimum"
                            >
                              <span>
                                {formatDecimalId(min, 2)} {o.satuan_terkecil}
                              </span>
                              <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4">{renderStatusCell(o)}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {(getEffectiveModePemakaian(o) === 'tetes' ||
                              getEffectiveModePemakaian(o) === 'oles') && (
                              <button
                                type="button"
                                disabled={pakaiKlinikLoadingId === o.id}
                                onClick={() => void handlePakaiKlinik(o)}
                                title={`Catat 1 ${o.satuan_terkecil} baru dibuka/dipakai di klinik`}
                                className="px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200/80 dark:border-amber-800/80 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                              >
                                {pakaiKlinikLoadingId === o.id ? '...' : `-1 ${o.satuan_terkecil}`}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openMasukModal(o.id)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/50 border border-teal-200/80 dark:border-teal-800/80 rounded-md transition-colors whitespace-nowrap shrink-0"
                            >
                              + Masuk
                            </button>
                            <button
                              type="button"
                              onClick={() => openOpnameModal(o.id)}
                              className="px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                            >
                              Opname
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filteredObatList.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Tidak ada obat yang sesuai filter.
              </div>
            ) : (
              filteredObatList.map((o) => {
                const stok = o.stok_saat_ini ?? 0;
                const min = o.stok_minimum ?? 10;
                const status = getStockStatus(o);
                const hasVialMl = (o.isi_per_vial_ml ?? 0) > 0 && o.satuan_terkecil.toLowerCase() !== 'ml';
                return (
                  <div key={o.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-xs text-slate-900 dark:text-white">
                          {o.nama}{' '}
                          <span className="text-teal-700 dark:text-teal-400">{o.kekuatan}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                          {stok > 0
                            ? formatSetaraKotak(
                                stok,
                                o.isi_per_kotak,
                                o.satuan_terkecil,
                                o.isi_per_strip ?? 0,
                                o.isi_per_vial_ml ?? 0
                              )
                            : `0 ${o.satuan_terkecil}`}
                          {' · '}Min: {formatDecimalId(min, 2)}
                          {getEffectiveModePemakaian(o) !== 'standar'
                            ? getEffectiveModePemakaian(o) === 'suntik'
                              ? ' · Suntik per ml'
                              : ` · Klinik (${getEffectiveModePemakaian(o)})`
                            : ''}
                        </div>
                      </div>
                      {renderStatusCell(o)}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                        <span
                          className={
                            status === 'empty'
                              ? 'text-rose-600 dark:text-rose-400'
                              : status === 'low'
                                ? 'text-amber-600 dark:text-amber-400'
                                : ''
                          }
                        >
                          {hasVialMl
                            ? formatVialDanMl(stok, o.isi_per_vial_ml!, o.satuan_terkecil)
                            : formatDecimalId(stok, 2)}
                        </span>{' '}
                        {!hasVialMl && (
                          <span className="text-xs font-normal text-slate-500">
                            {o.satuan_terkecil}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(getEffectiveModePemakaian(o) === 'tetes' ||
                          getEffectiveModePemakaian(o) === 'oles') && (
                          <button
                            type="button"
                            disabled={pakaiKlinikLoadingId === o.id}
                            onClick={() => void handlePakaiKlinik(o)}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md whitespace-nowrap disabled:opacity-50"
                          >
                            {pakaiKlinikLoadingId === o.id ? '...' : `-1 ${o.satuan_terkecil}`}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openMasukModal(o.id)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-md whitespace-nowrap"
                        >
                          + Masuk
                        </button>
                        <button
                          type="button"
                          onClick={() => openOpnameModal(o.id)}
                          className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md whitespace-nowrap"
                        >
                          Opname
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* Tab 2: Riwayat Stok Masuk, Opname & Ekspor Laporan Stock Opname */
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
          {/* Laporan Stock Opname Action Bar */}
          <div className="px-4 py-3.5 bg-slate-50/80 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ClipboardCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Laporan Stock Opname &amp; Berita Acara</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {opnameSummaryStats.count} catatan opname pada filter saat ini
                {opnameSummaryStats.count > 0 && (
                  <>
                    {' · '}
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      +{opnameSummaryStats.plusTotal.toLocaleString('id-ID')}
                    </span>
                    {' / '}
                    <span className="font-mono text-rose-600 dark:text-rose-400">
                      -{opnameSummaryStats.minusTotal.toLocaleString('id-ID')}
                    </span>
                  </>
                )}
                {' · '}
                <span>Disertai lampiran saldo aktif &amp; blok tanda tangan</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={exportOpnameExcel}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Excel Opname</span>
              </button>
              <button
                type="button"
                onClick={() => void exportReportToPdf(getOpnameReportOptions())}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Unduh PDF Opname</span>
              </button>
              <button
                type="button"
                onClick={() => printIsolatedReport(getOpnameReportOptions())}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Laporan Opname</span>
              </button>
            </div>
          </div>

          <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Cari nama obat, tanggal, atau keterangan..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950 overflow-x-auto max-w-full">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'masuk', label: 'Stok Masuk' },
                    { id: 'opname', label: 'Stok Opname' },
                    { id: 'pakai_klinik', label: 'Pakai Klinik' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setHistoryTypeFilter(t.id)}
                    className={`px-3 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      historyTypeFilter === t.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-semibold'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Filter Tanggal Mutasi & Pintasan Akurat */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                  Periode:
                </span>
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'today', label: 'Hari ini' },
                    { id: 'this_month', label: 'Bulan ini' },
                    { id: 'last_month', label: 'Bulan lalu' },
                  ] as const
                ).map((p) => {
                  const isAllActive = p.id === 'all' && !historyStartDate && !historyEndDate;
                  const isPresetActive = p.id !== 'all' && activeHistoryPreset === p.id;
                  const active = isAllActive || isPresetActive;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleHistoryDatePreset(p.id)}
                      className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold border-teal-200 dark:border-teal-800'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label="Mutasi dari tanggal"
                  value={historyStartDate}
                  onChange={(e) => setHistoryStartDate(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-mono tabular-nums focus:outline-none"
                />
                <span className="text-slate-400">s/d</span>
                <input
                  type="date"
                  aria-label="Mutasi sampai tanggal"
                  value={historyEndDate}
                  onChange={(e) => setHistoryEndDate(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-mono tabular-nums focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Jenis</th>
                  <th className="py-3 px-4">Nama Obat</th>
                  <th className="py-3 px-4">Perubahan</th>
                  <th className="py-3 px-4">Saldo Sebelum → Sesudah</th>
                  <th className="py-3 px-4">Keterangan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filteredMutasi.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      Belum ada riwayat pencatatan stok masuk atau stok opname.
                    </td>
                  </tr>
                ) : (
                  filteredMutasi.map((m) => {
                    const matchedObat = obatByIdMap.get(m.obat_id);
                    const vialMl = Number(matchedObat?.isi_per_vial_ml ?? 0);
                    const unit = m.satuan_terkecil || matchedObat?.satuan_terkecil || 'satuan';
                    const hasVialMl = vialMl > 0 && unit.toLowerCase() !== 'ml';
                    const formatAmt = (val: number) =>
                      hasVialMl
                        ? formatVialDanMl(val, vialMl, unit)
                        : `${formatDecimalId(val, 4)} ${unit}`;
                    return (
                      <tr
                        key={m.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {m.tanggal}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {m.tipe === 'masuk' ? (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                              <span>Stok Masuk</span>
                            </span>
                          ) : m.tipe === 'pakai_klinik' ? (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
                              <Package className="w-3.5 h-3.5" />
                              <span>Pakai Klinik</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-teal-700 dark:text-teal-400">
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              <span>Stok Opname</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                          {m.obat_nama}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums font-bold whitespace-nowrap">
                          <span
                            className={
                              m.jumlah_perubahan > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : m.jumlah_perubahan < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-500'
                            }
                          >
                            {m.jumlah_perubahan > 0 ? `+${formatAmt(m.jumlah_perubahan)}` : formatAmt(m.jumlah_perubahan)}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatAmt(m.saldo_sebelum)} →{' '}
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {formatAmt(m.saldo_sesudah)}
                          </span>
                        </td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                        {m.keterangan || '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {m.tipe === 'masuk' || m.tipe === 'pakai_klinik' ? (
                          <button
                            type="button"
                            onClick={() => void handleBatalStokMasuk(m)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Batalkan</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: CATAT STOK MASUK */}
      {masukModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !masukSubmitting && setMasukModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-lg shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Catat Stok Masuk
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Tambahkan stok obat baru dari pengadaan atau droping.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !masukSubmitting && setMasukModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitMasuk} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Pilih Obat
                </label>
                <select
                  value={masukObatId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setMasukObatId(nextId);
                    const nextObat = obatByIdMap.get(nextId);
                    if (
                      masukSatuanMode === 'ml' &&
                      (!(nextObat?.isi_per_vial_ml && nextObat.isi_per_vial_ml > 0) ||
                        nextObat.satuan_terkecil.toLowerCase() === 'ml')
                    ) {
                      setMasukSatuanMode('satuan');
                    }
                  }}
                  required
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {activeObatList.map((o) => {
                    const stok = o.stok_saat_ini ?? 0;
                    const saldoStr =
                      (o.isi_per_vial_ml ?? 0) > 0 && o.satuan_terkecil.toLowerCase() !== 'ml'
                        ? formatVialDanMl(stok, o.isi_per_vial_ml!, o.satuan_terkecil)
                        : `${formatDecimalId(stok, 2)} ${o.satuan_terkecil}`;
                    return (
                      <option key={o.id} value={o.id}>
                        {o.nama} {o.kekuatan} (Saldo: {saldoStr})
                      </option>
                    );
                  })}
                </select>
              </div>

              {selectedMasukObat && (() => {
                const vialMl = Number(selectedMasukObat.isi_per_vial_ml ?? 0);
                const hasMlOption = vialMl > 0 && selectedMasukObat.satuan_terkecil.toLowerCase() !== 'ml';
                const allowDecimal = masukSatuanMode === 'ml' || (masukSatuanMode === 'satuan' && hasMlOption);
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Satuan Input
                      </label>
                      <div
                        className={`grid ${hasMlOption ? 'grid-cols-3' : 'grid-cols-2'} rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950`}
                      >
                        <button
                          type="button"
                          onClick={() => setMasukSatuanMode('satuan')}
                          className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            masukSatuanMode === 'satuan'
                              ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          {selectedMasukObat.satuan_terkecil}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMasukSatuanMode('kotak')}
                          className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            masukSatuanMode === 'kotak'
                              ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          Kotak ({selectedMasukObat.isi_per_kotak})
                        </button>
                        {hasMlOption && (
                          <button
                            type="button"
                            onClick={() => setMasukSatuanMode('ml')}
                            className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              masukSatuanMode === 'ml'
                                ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                                : 'text-slate-500'
                            }`}
                          >
                            ml
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Jumlah (
                        {masukSatuanMode === 'kotak'
                          ? 'kotak'
                          : masukSatuanMode === 'ml'
                            ? 'ml'
                            : selectedMasukObat.satuan_terkecil}
                        )
                      </label>
                      <input
                        type="number"
                        min={allowDecimal ? '0.1' : '1'}
                        step={allowDecimal ? '0.1' : '1'}
                        required
                        value={masukJumlah}
                        onChange={(e) => setMasukJumlah(e.target.value)}
                        placeholder={masukSatuanMode === 'ml' ? 'Contoh: 5 atau 10' : 'Contoh: 10'}
                        className="w-full px-3 py-2 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Tanggal Masuk
                  </label>
                  <input
                    type="date"
                    required
                    value={masukTanggal}
                    onChange={(e) => setMasukTanggal(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Sumber / Keterangan
                  </label>
                  <input
                    type="text"
                    value={masukKeterangan}
                    onChange={(e) => setMasukKeterangan(e.target.value)}
                    placeholder="Misal: Droping Dinkes / Pengadaan"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              {selectedMasukObat && (() => {
                const curStok = selectedMasukObat.stok_saat_ini ?? 0;
                const vialMl = Number(selectedMasukObat.isi_per_vial_ml ?? 0);
                const hasMl = vialMl > 0 && selectedMasukObat.satuan_terkecil.toLowerCase() !== 'ml';
                const fmtSaldo = (v: number) =>
                  hasMl
                    ? formatVialDanMl(v, vialMl, selectedMasukObat.satuan_terkecil, { includeBracketTotalMl: true })
                    : `${formatDecimalId(v, 2)} ${selectedMasukObat.satuan_terkecil}`;
                return (
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>Saldo saat ini</span>
                      <span className="font-mono tabular-nums">{fmtSaldo(curStok)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                      <span>Penambahan stok masuk</span>
                      <span className="font-mono tabular-nums">+{fmtSaldo(masukComputedQty)}</span>
                    </div>
                    <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 flex justify-between font-bold text-slate-900 dark:text-white">
                      <span>Saldo setelah masuk</span>
                      <span className="font-mono tabular-nums">
                        {fmtSaldo(roundQty(curStok + masukComputedQty, 6))}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={masukSubmitting}
                  onClick={() => setMasukModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={masukSubmitting || masukComputedQty <= 0}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors"
                >
                  {masukSubmitting ? 'Menyimpan...' : 'Simpan Stok Masuk'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: STOK OPNAME MASSAL */}
      {opnameModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !opnameSubmitting && setOpnameModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Stok Opname Massal
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Sesuaikan saldo stok awal atau hasil hitung fisik di lemari obat sekaligus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !opnameSubmitting && setOpnameModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
              <div className="sm:col-span-4 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={opnameSearch}
                  onChange={(e) => setOpnameSearch(e.target.value)}
                  placeholder="Filter nama obat..."
                  className="w-full pl-8 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  type="date"
                  value={opnameTanggal}
                  onChange={(e) => setOpnameTanggal(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="sm:col-span-5 flex items-center gap-2">
                <input
                  type="text"
                  value={opnameKeterangan}
                  onChange={(e) => setOpnameKeterangan(e.target.value)}
                  placeholder="Catatan stok opname..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={opnameOnlyChanged}
                  onChange={(e) => setOpnameOnlyChanged(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                <span>Hanya tampilkan baris yang berubah ({opnameChangedEntries.length})</span>
              </label>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                Menampilkan {opnameFilteredObat.length} obat aktif
              </span>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                  <tr>
                    <th className="py-2.5 px-4">Nama Obat & Sediaan</th>
                    <th className="py-2.5 px-3 text-right">Saldo Sistem</th>
                    <th className="py-2.5 px-3 w-36">Stok Fisik</th>
                    <th className="py-2.5 px-3 w-28">Batas Min.</th>
                    <th className="py-2.5 px-4 text-right">Selisih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {opnameFilteredObat.map((o) => {
                    const curStok = o.stok_saat_ini ?? 0;
                    const draftF = opnameDraftFisik[o.id] ?? '';
                    const parsedF = draftF === '' ? NaN : roundQty(Number(draftF), 6);
                    const diff = Number.isFinite(parsedF) ? roundQty(parsedF - curStok, 6) : 0;
                    const vialMl = Number(o.isi_per_vial_ml ?? 0);
                    const hasVialMl = vialMl > 0 && o.satuan_terkecil.toLowerCase() !== 'ml';
                    const vialParts = hasVialMl
                      ? splitBaseVialToParts(Number.isFinite(parsedF) ? parsedF : 0, vialMl)
                      : null;

                    return (
                      <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {o.nama}{' '}
                            <span className="text-teal-700 dark:text-teal-400">{o.kekuatan}</span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Satuan: {o.satuan_terkecil} · 1 kotak = {o.isi_per_kotak}
                            {hasVialMl ? ` · 1 ${o.satuan_terkecil} = ${formatDecimalId(vialMl)} ml` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {hasVialMl
                            ? formatVialDanMl(curStok, vialMl, o.satuan_terkecil)
                            : `${formatDecimalId(curStok, 2)} ${o.satuan_terkecil}`}
                        </td>
                        <td className="py-2.5 px-3">
                          {hasVialMl && vialParts ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                title={`Jumlah ${o.satuan_terkecil} utuh`}
                                value={vialParts.wholeVial}
                                onChange={(e) => {
                                  const nextWhole = Math.max(0, parseInt(e.target.value, 10) || 0);
                                  const combined = combineVialAndMlToBase(nextWhole, vialParts.remMl, vialMl);
                                  setOpnameDraftFisik((prev) => ({ ...prev, [o.id]: String(combined) }));
                                }}
                                className="w-14 px-2 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 text-center"
                              />
                              <span className="text-[10px] text-slate-400">{o.satuan_terkecil}</span>
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                title="Sisa ml"
                                value={vialParts.remMl}
                                onChange={(e) => {
                                  const nextMl = Math.max(0, Number(e.target.value) || 0);
                                  const combined = combineVialAndMlToBase(vialParts.wholeVial, nextMl, vialMl);
                                  setOpnameDraftFisik((prev) => ({ ...prev, [o.id]: String(combined) }));
                                }}
                                className="w-16 px-2 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 text-center"
                              />
                              <span className="text-[10px] text-slate-400">ml</span>
                            </div>
                          ) : (
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={draftF}
                              onChange={(e) =>
                                setOpnameDraftFisik((prev) => ({ ...prev, [o.id]: e.target.value }))
                              }
                              className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={opnameDraftMin[o.id] ?? String(o.stok_minimum ?? 10)}
                            onChange={(e) =>
                              setOpnameDraftMin((prev) => ({ ...prev, [o.id]: e.target.value }))
                            }
                            className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                          />
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {Math.abs(diff) <= 1e-5 ? (
                            <span className="text-slate-400 font-normal">Sesuai</span>
                          ) : (
                            <span
                              className={
                                diff > 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }
                            >
                              {hasVialMl
                                ? `${diff > 0 ? '+' : ''}${formatVialDanMl(diff, vialMl, o.satuan_terkecil)}`
                                : diff > 0
                                  ? `+${formatDecimalId(diff, 2)}`
                                  : formatDecimalId(diff, 2)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/60">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                <strong className="font-mono tabular-nums">{opnameChangedEntries.length}</strong>{' '}
                obat memiliki perubahan
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={opnameSubmitting}
                  onClick={() => setOpnameModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={opnameSubmitting || opnameChangedEntries.length === 0}
                  onClick={() => void handleSubmitOpname()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors"
                >
                  {opnameSubmitting ? 'Menyimpan...' : 'Simpan Stok Opname'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: IMPOR EXCEL STOK OPNAME */}
      {excelModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !excelSubmitting && setExcelModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Impor Excel Stok Awal / Stok Opname
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Unduh template resmi yang sudah berisi daftar obat, isi kolom Stok Fisik di Excel, lalu unggah kembali.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !excelSubmitting && setExcelModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <span>1. Unduh Template Excel</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Berisi {activeObatList.length} obat aktif lengkap dengan ID, satuan, dan saldo sistem terakhir.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadTemplateExcel}
                    className="self-start px-3.5 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 border border-teal-200 dark:border-teal-800 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Template (.xlsx)</span>
                  </button>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Upload className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <span>2. Unggah File Excel Hasil Hitung</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {excelFileName
                        ? `File terpilih: ${excelFileName}`
                        : 'Mendukung format .xlsx, .xls, atau .csv'}
                    </p>
                  </div>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleExcelFileSelected}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Pilih File Excel</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Stok Opname
                  </label>
                  <input
                    type="date"
                    value={excelTanggal}
                    onChange={(e) => setExcelTanggal(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Keterangan
                  </label>
                  <input
                    type="text"
                    value={excelKeterangan}
                    onChange={(e) => setExcelKeterangan(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              {excelPreviewRows.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Pratinjau Impor ({excelPreviewRows.length} baris dibaca)
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-teal-700 dark:text-teal-400 font-semibold">
                      {excelValidChanges.length} obat siap diperbarui
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                        <tr>
                          <th className="py-2 px-3">Baris</th>
                          <th className="py-2 px-3">Obat</th>
                          <th className="py-2 px-3 text-right">Saldo Sistem</th>
                          <th className="py-2 px-3 text-right">Stok Fisik</th>
                          <th className="py-2 px-3 text-right">Selisih</th>
                          <th className="py-2 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {excelPreviewRows.map((r) => (
                          <tr key={r.rowNum}>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-400">
                              {r.rowNum}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">
                              {r.obat ? `${r.obat.nama} ${r.obat.kekuatan}` : `${r.rawNama} ${r.rawKekuatan}`}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                              {r.obat ? r.obat.stok_saat_ini ?? 0 : '-'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                              {r.stokFisik !== null ? r.stokFisik : '-'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                              {r.diff !== null ? (
                                <span
                                  className={
                                    r.diff > 0
                                      ? 'text-emerald-600'
                                      : r.diff < 0
                                        ? 'text-rose-600'
                                        : 'text-slate-400'
                                  }
                                >
                                  {r.diff > 0 ? `+${r.diff}` : r.diff}
                                </span>
                              ) : (
                                '-'
                              )}
                            </td>
                            <td className="py-2 px-3 text-[11px]">
                              {r.error ? (
                                <span className="text-rose-600 dark:text-rose-400">{r.error}</span>
                              ) : (r.diff ?? 0) !== 0 || r.minChanged ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                  Akan diperbarui
                                </span>
                              ) : (
                                <span className="text-slate-400">Tidak berubah</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-slate-950/60">
              <button
                type="button"
                disabled={excelSubmitting}
                onClick={() => setExcelModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={excelSubmitting || excelValidChanges.length === 0}
                onClick={() => void handleApplyExcelOpname()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors"
              >
                {excelSubmitting
                  ? 'Menerapkan...'
                  : `Terapkan Perubahan (${excelValidChanges.length} obat)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
