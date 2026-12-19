/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle,
  GitMerge,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { determineBlokByKamar, normalizeDateIndo, store } from '../lib/storage';
import { normalizeRoomText } from '../lib/kamtibRoomUtils';
import {
  analyzeWbpRowMatch,
  computeWbpSelectiveMergePlan,
  DetectedWbpColumn,
  detectWbpFileColumns,
  extractNormalizedWbpFieldValue,
  WBP_IMPORT_COLUMNS,
  WBP_IMPORT_GROUPS,
  WbpImportFieldKey,
  WbpImportGroupId,
  WbpRowMatchOverride,
} from '../lib/wbpSelectiveImport';
import { confirmDialog, showToast } from '../lib/feedback';
import { searchWbpList } from '../lib/patientSearch';
import { WbpItem } from '../types';

interface WbpSelectiveImporterProps {
  previewRows: Record<string, any>[];
  previewHeaders: string[];
  existingWbp: WbpItem[];
  onCancel: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

type MatchFilterTab = 'review' | 'new' | 'exact' | 'all';

export default function WbpSelectiveImporter({
  previewRows,
  previewHeaders,
  existingWbp,
  onCancel,
  onSuccess,
  onError,
}: WbpSelectiveImporterProps) {
  const autoDetected = useMemo(
    () => detectWbpFileColumns(previewHeaders, previewRows),
    [previewHeaders, previewRows]
  );

  // Allow optional manual header overrides if a spreadsheet uses unusual column names
  const [headerOverrides, setHeaderOverrides] = useState<Partial<Record<WbpImportFieldKey, string>>>({});
  const [showHeaderMapping, setShowHeaderMapping] = useState(false);

  const detectedColumns = useMemo(() => {
    const merged = { ...autoDetected } as Record<WbpImportFieldKey, DetectedWbpColumn>;
    for (const col of WBP_IMPORT_COLUMNS) {
      const override = headerOverrides[col.key];
      if (override !== undefined) {
        const headerName = override || null;
        merged[col.key] = {
          key: col.key,
          headerName,
          hasNonEmptyValue: headerName
            ? previewRows.some((r) => String(r[headerName] ?? '').trim() !== '')
            : false,
        };
      }
    }
    return merged;
  }, [autoDetected, headerOverrides, previewRows]);

  // Select all columns detected in the uploaded file by default
  const [selectedColumns, setSelectedColumns] = useState<Set<WbpImportFieldKey>>(() => {
    const initial = new Set<WbpImportFieldKey>();
    for (const col of WBP_IMPORT_COLUMNS) {
      if (autoDetected[col.key]?.headerName) {
        initial.add(col.key);
      }
    }
    return initial;
  });

  const [importMode, setImportMode] = useState<'selective' | 'replace'>('selective');
  const [rowOverrides, setRowOverrides] = useState<Record<number, WbpRowMatchOverride>>({});
  const [overwriteDecisions, setOverwriteDecisions] = useState<Record<string, boolean>>({});
  const [manualSearchByRow, setManualSearchByRow] = useState<Record<number, string>>({});
  const [showAllMatchRows, setShowAllMatchRows] = useState(false);
  const [showAllConflictRows, setShowAllConflictRows] = useState(false);
  const [matchSearch, setMatchSearch] = useState('');
  const [conflictSearch, setConflictSearch] = useState('');
  const [conflictColumnFilter, setConflictColumnFilter] = useState<string>('ALL');
  const [isApplying, setIsApplying] = useState(false);

  // Multi-signal match analysis (NIK + Nama + Alamat)
  const analyses = useMemo(
    () =>
      previewRows.map((row, idx) =>
        analyzeWbpRowMatch(idx, row, detectedColumns, existingWbp)
      ),
    [previewRows, detectedColumns, existingWbp]
  );

  const reviewCount = useMemo(
    () => analyses.filter((a) => a.status === 'review').length,
    [analyses]
  );
  const exactCount = useMemo(
    () => analyses.filter((a) => a.status === 'exact').length,
    [analyses]
  );
  const newCount = useMemo(
    () => analyses.filter((a) => a.status === 'new').length,
    [analyses]
  );

  const [matchTab, setMatchTab] = useState<MatchFilterTab>(() =>
    analyses.some((a) => a.status === 'review') ? 'review' : 'all'
  );

  const mergePlan = useMemo(
    () =>
      computeWbpSelectiveMergePlan({
        rows: previewRows,
        analyses,
        detected: detectedColumns,
        selectedColumns,
        existingList: existingWbp,
        rowOverrides,
        overwriteDecisions,
        determineBlokFn: determineBlokByKamar,
        normalizeDateFn: normalizeDateIndo,
      }),
    [
      previewRows,
      analyses,
      detectedColumns,
      selectedColumns,
      existingWbp,
      rowOverrides,
      overwriteDecisions,
    ]
  );

  const availableColumnsCount = useMemo(
    () => WBP_IMPORT_COLUMNS.filter((c) => Boolean(detectedColumns[c.key]?.headerName)).length,
    [detectedColumns]
  );

  const toggleColumn = (key: WbpImportFieldKey) => {
    setSelectedColumns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleGroup = (groupId: WbpImportGroupId) => {
    const groupCols = WBP_IMPORT_COLUMNS.filter(
      (c) => c.group === groupId && Boolean(detectedColumns[c.key]?.headerName)
    );
    if (groupCols.length === 0) return;
    const allSelected = groupCols.every((c) => selectedColumns.has(c.key));
    setSelectedColumns((prev) => {
      const next = new Set(prev);
      for (const c of groupCols) {
        if (allSelected) next.delete(c.key);
        else next.add(c.key);
      }
      return next;
    });
  };

  const applyPreset = (preset: 'all' | 'identitas_lokasi' | 'bpjs_only' | 'none') => {
    const next = new Set<WbpImportFieldKey>();
    if (preset === 'all') {
      WBP_IMPORT_COLUMNS.forEach((c) => {
        if (detectedColumns[c.key]?.headerName) next.add(c.key);
      });
    } else if (preset === 'identitas_lokasi') {
      WBP_IMPORT_COLUMNS.forEach((c) => {
        if ((c.group === 'identitas' || c.group === 'lokasi') && detectedColumns[c.key]?.headerName) {
          next.add(c.key);
        }
      });
    } else if (preset === 'bpjs_only') {
      WBP_IMPORT_COLUMNS.forEach((c) => {
        if (c.group === 'bpjs' && detectedColumns[c.key]?.headerName) {
          next.add(c.key);
        }
      });
    }
    setSelectedColumns(next);
  };

  const setColumnConflictOverwrite = (field: WbpImportFieldKey, approve: boolean) => {
    setOverwriteDecisions((prev) => {
      const next = { ...prev };
      for (const c of mergePlan.conflicts) {
        if (c.field === field) {
          next[c.key] = approve;
        }
      }
      return next;
    });
  };

  const setAllFilteredConflicts = (approve: boolean, keys: string[]) => {
    setOverwriteDecisions((prev) => {
      const next = { ...prev };
      for (const k of keys) next[k] = approve;
      return next;
    });
  };

  const existingById = useMemo(
    () => new Map(existingWbp.map((w) => [w.id, w])),
    [existingWbp]
  );

  const filteredAnalyses = useMemo(() => {
    const q = matchSearch.trim().toLowerCase();
    return analyses.filter((a) => {
      const override = rowOverrides[a.rowIndex];
      if (matchTab === 'review' && a.status !== 'review') return false;
      if (matchTab === 'new') {
        const effectiveIsNew =
          override?.action === 'new' ||
          (override?.action !== 'matched' && override?.action !== 'skip' && a.status === 'new');
        if (!effectiveIsNew) return false;
      }
      if (matchTab === 'exact' && a.status !== 'exact') return false;

      if (!q) return true;
      const target =
        override?.action === 'matched' && override.targetWbpId
          ? existingById.get(override.targetWbpId)
          : a.suggestedWbp;
      return (
        a.fileNama.toLowerCase().includes(q) ||
        a.fileNik.toLowerCase().includes(q) ||
        a.fileAlamat.toLowerCase().includes(q) ||
        (target?.nama || '').toLowerCase().includes(q) ||
        (target?.nik || '').toLowerCase().includes(q) ||
        (target?.alamat || '').toLowerCase().includes(q)
      );
    });
  }, [analyses, matchTab, matchSearch, rowOverrides, existingById]);

  const conflictSummaryByColumn = useMemo(() => {
    const map = new Map<
      WbpImportFieldKey,
      { field: WbpImportFieldKey; label: string; total: number; approved: number }
    >();
    for (const c of mergePlan.conflicts) {
      const prev = map.get(c.field) || {
        field: c.field,
        label: c.fieldLabel,
        total: 0,
        approved: 0,
      };
      prev.total += 1;
      if (overwriteDecisions[c.key]) prev.approved += 1;
      map.set(c.field, prev);
    }
    return Array.from(map.values());
  }, [mergePlan.conflicts, overwriteDecisions]);

  const filteredConflicts = useMemo(() => {
    const q = conflictSearch.trim().toLowerCase();
    return mergePlan.conflicts.filter((c) => {
      if (conflictColumnFilter !== 'ALL' && c.field !== conflictColumnFilter) return false;
      if (!q) return true;
      return (
        c.wbpNama.toLowerCase().includes(q) ||
        c.wbpNik.toLowerCase().includes(q) ||
        c.fieldLabel.toLowerCase().includes(q) ||
        c.appValue.toLowerCase().includes(q) ||
        c.fileValue.toLowerCase().includes(q)
      );
    });
  }, [mergePlan.conflicts, conflictSearch, conflictColumnFilter]);

  const handleApplyImport = async () => {
    if (isApplying) return;
    if (selectedColumns.size === 0) {
      showToast('Pilih minimal 1 kolom WBP untuk diimpor.', 'warning');
      return;
    }

    setIsApplying(true);
    onError('');
    try {
      if (importMode === 'replace') {
        const ok = await confirmDialog({
          title: 'Konfirmasi Timpa Semua Data WBP',
          message: `Mode Timpa Semua akan MENGHAPUS seluruh ${existingWbp.length.toLocaleString('id-ID')} WBP beserta Kunjungan, Resep Obat, Observasi, dan Observasi Logs terkait lalu menggantinya dengan ${previewRows.length.toLocaleString('id-ID')} baris dari file menggunakan hanya ${selectedColumns.size} kolom yang dipilih. Lanjutkan?`,
          confirmLabel: 'Timpa Semua Data WBP',
          tone: 'danger',
        });
        if (!ok) {
          setIsApplying(false);
          return;
        }

        const nowIso = new Date().toISOString();
        const mapped: WbpItem[] = previewRows
          .map((row, idx) => {
            const pick = (field: WbpImportFieldKey, fallback = '') =>
              selectedColumns.has(field)
                ? extractNormalizedWbpFieldValue(row, detectedColumns, field, normalizeDateIndo) ||
                  fallback
                : fallback;
            const nama =
              pick('nama') ||
              String(row[detectedColumns.nama.headerName || 'Nama'] || '').trim();
            if (!nama) return null;
            const kamar = normalizeRoomText(pick('kamar'));
            const kamarSidb = normalizeRoomText(pick('kamar_sidb') || kamar);
            const effectiveRoom = (kamar || kamarSidb).trim();
            const jk = pick('jenis_kelamin', 'Laki-laki');
            return {
              id: String(row.ID || row.id || `wbp-imp-${Date.now()}-${idx}`),
              no: Number(row.No || idx + 1),
              nik: pick('nik'),
              no_reg_instansi: pick('no_reg_instansi'),
              nama,
              jenis_kelamin: jk === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
              tempat_lahir: pick('tempat_lahir'),
              tanggal_lahir: pick('tanggal_lahir'),
              alamat: pick('alamat'),
              nama_ayah: pick('nama_ayah'),
              nama_ibu: pick('nama_ibu'),
              pekerjaan: pick('pekerjaan'),
              jenis_kejahatan: pick('jenis_kejahatan'),
              kategori: pick('kategori', 'Narapidana'),
              lama_pidana: pick('lama_pidana'),
              tanggal_masuk: pick('tanggal_masuk'),
              tgl_ekspirasi: pick('tgl_ekspirasi'),
              blok: determineBlokByKamar(effectiveRoom),
              kamar: effectiveRoom,
              kamar_sidb: kamarSidb,
              lokasi_sel: pick('lokasi_sel'),
              tgl_surat_penahanan: pick('tgl_surat_penahanan'),
              nomor_surat_penahanan: pick('nomor_surat_penahanan'),
              status_data: pick('status_data', 'Aktif'),
              batch_bpjs: pick('batch_bpjs', 'Belum masuk batch'),
              status_skrining: pick('status_skrining'),
              kendala_bpjs: pick('kendala_bpjs'),
              dasar_pbi: pick('dasar_pbi'),
              catatan_penggabungan: pick('catatan_penggabungan'),
              sumber_update: 'Impor Selektif (Timpa)',
              dibuat_pada: nowIso,
              terakhir_diperbarui: nowIso,
            } as WbpItem;
          })
          .filter(Boolean) as WbpItem[];

        await store.bulkImportWbp(mapped, true);
        onSuccess(
          `Berhasil menimpa master WBP dengan ${mapped.length.toLocaleString('id-ID')} baris menggunakan ${selectedColumns.size} kolom terpilih.`
        );
        return;
      }

      // Selective Merge mode
      const { newItems, updatedItems, autoFills, selectedOverwriteCount, skippedRowsCount } = mergePlan;
      if (newItems.length === 0 && updatedItems.length === 0) {
        showToast(
          'Tidak ada perubahan yang diterapkan (semua nilai sudah sama atau konflik belum dicentang untuk ditimpa).',
          'info'
        );
        setIsApplying(false);
        return;
      }

      const selectedColNames = Array.from(selectedColumns)
        .map((k) => WBP_IMPORT_COLUMNS.find((c) => c.key === k)?.label || k)
        .slice(0, 6)
        .join(', ');
      const extraColsNote =
        selectedColumns.size > 6 ? ` (+${selectedColumns.size - 6} kolom lainnya)` : '';

      const summaryText = `Impor selektif WBP (${selectedColNames}${extraColsNote}): +${newItems.length} WBP baru, ${updatedItems.length} WBP diperbarui (${autoFills.length} auto-isi kosong, ${selectedOverwriteCount} konflik ditimpa, ${skippedRowsCount} dilewati)`;

      await store.bulkImportWbpSelective({
        newItems,
        updatedItems,
        summaryText,
      });

      onSuccess(
        `Berhasil menerapkan impor selektif WBP: +${newItems.length} WBP baru, ${updatedItems.length} WBP diperbarui (${autoFills.length} kolom kosong diisi otomatis, ${selectedOverwriteCount} kolom konflik ditimpa).`
      );
    } catch (err: any) {
      onError('Gagal menerapkan impor WBP: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setIsApplying(false);
    }
  };

  const visibleAnalyses = showAllMatchRows ? filteredAnalyses : filteredAnalyses.slice(0, 35);
  const visibleConflicts = showAllConflictRows ? filteredConflicts : filteredConflicts.slice(0, 50);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <GitMerge className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>Impor Data WBP Selektif &amp; Verifikasi Identitas</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {previewRows.length.toLocaleString('id-ID')} baris file · {availableColumnsCount} dari {WBP_IMPORT_COLUMNS.length} kolom sistem terdeteksi · {existingWbp.length.toLocaleString('id-ID')} WBP tersimpan saat ini
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg inline-flex items-center gap-1 self-start whitespace-nowrap shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Batal</span>
        </button>
      </div>

      {/* Import Mode Selector */}
      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Cakupan File &amp; Mode Penggabungan
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {importMode === 'selective'
              ? 'Cocok untuk file tambahan maupun file penuh. WBP lama yang tidak ada di file tetap aman, kolom kosong terisi otomatis, dan data yang sudah ada tidak tertimpa tanpa centang Anda.'
              : 'PERINGATAN: Menghapus seluruh WBP beserta Kunjungan, Resep Obat, Observasi, dan Observasi Logs terkait di database lalu menggantinya hanya dengan baris dari file ini (tetap hanya mengambil kolom yang Anda centang).'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setImportMode('selective')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              importMode === 'selective'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Gabung Selektif (Rekomendasi)</span>
          </button>
          <button
            type="button"
            onClick={() => setImportMode('replace')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              importMode === 'replace'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-700 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Timpa Semua Data (Replace)</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: PRESET GRUP & CENTANG PER KOLOM */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">
              1. Pilih Bagian (Preset Grup) &amp; Kolom yang Mau Diimpor ({selectedColumns.size} kolom aktif)
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Hanya kolom yang dicentang yang akan dimasukkan ke database. Klik kartu grup untuk mencentang/melepas satu bagian sekaligus.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('all')}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Semua Tersedia
            </button>
            <button
              type="button"
              onClick={() => applyPreset('identitas_lokasi')}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Identitas + Kamar
            </button>
            <button
              type="button"
              onClick={() => applyPreset('bpjs_only')}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              BPJS Saja
            </button>
            <button
              type="button"
              onClick={() => applyPreset('none')}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Kosongkan
            </button>
            <button
              type="button"
              onClick={() => setShowHeaderMapping((v) => !v)}
              className={`px-2.5 py-1 rounded border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                showHeaderMapping
                  ? 'border-teal-500 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-200'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Atur Pasangan Header</span>
            </button>
          </div>
        </div>

        {/* 4 Group Preset Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {WBP_IMPORT_GROUPS.map((group) => {
            const cols = WBP_IMPORT_COLUMNS.filter((c) => c.group === group.id);
            const availableCols = cols.filter((c) => Boolean(detectedColumns[c.key]?.headerName));
            const selectedCount = availableCols.filter((c) => selectedColumns.has(c.key)).length;
            const allChecked = availableCols.length > 0 && selectedCount === availableCols.length;
            const partialChecked = selectedCount > 0 && selectedCount < availableCols.length;

            return (
              <button
                key={group.id}
                type="button"
                disabled={availableCols.length === 0}
                onClick={() => toggleGroup(group.id)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  availableCols.length === 0
                    ? 'border-slate-200/70 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900 opacity-50 cursor-not-allowed'
                    : allChecked
                      ? 'border-teal-500/70 bg-teal-50/60 dark:bg-teal-950/30 dark:border-teal-800'
                      : partialChecked
                        ? 'border-amber-400/70 bg-amber-50/40 dark:bg-amber-950/20 dark:border-amber-800/70'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {group.label}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                    {selectedCount}/{availableCols.length}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                  {group.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Per-Column Checkboxes grouped cleanly */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 bg-slate-50/40 dark:bg-slate-800/20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {WBP_IMPORT_COLUMNS.map((col) => {
            const detected = detectedColumns[col.key];
            const hasHeader = Boolean(detected?.headerName);
            const checked = selectedColumns.has(col.key);

            return (
              <div
                key={col.key}
                className={`p-2 rounded-lg border text-xs transition-colors flex flex-col gap-1.5 ${
                  !hasHeader && !showHeaderMapping
                    ? 'border-slate-200/60 dark:border-slate-800/60 bg-slate-100/60 dark:bg-slate-900/40 opacity-60'
                    : checked
                      ? 'border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900'
                      : 'border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60'
                }`}
              >
                <label
                  className={`flex items-start gap-2 ${
                    hasHeader ? 'cursor-pointer' : 'cursor-not-allowed'
                  } select-none`}
                >
                  <input
                    type="checkbox"
                    disabled={!hasHeader}
                    checked={checked}
                    onChange={() => toggleColumn(col.key)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-teal-700 focus:ring-teal-500"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {col.label}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {detected?.headerName
                        ? `File: "${detected.headerName}"${detected.hasNonEmptyValue ? '' : ' (kosong semua)'}`
                        : 'Tidak ditemukan di header file'}
                    </div>
                  </div>
                </label>

                {showHeaderMapping && (
                  <select
                    value={detected?.headerName || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHeaderOverrides((prev) => ({ ...prev, [col.key]: val }));
                      if (val) {
                        setSelectedColumns((prev) => {
                          const next = new Set(prev);
                          next.add(col.key);
                          return next;
                        });
                      } else {
                        setSelectedColumns((prev) => {
                          const next = new Set(prev);
                          next.delete(col.key);
                          return next;
                        });
                      }
                    }}
                    className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                  >
                    <option value="">-- Abaikan (Tidak diimpor) --</option>
                    {previewHeaders.map((h) => (
                      <option key={h} value={h}>
                        Kolom file: {h}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 2 & 3 (ONLY FOR SELECTIVE MERGE MODE) */}
      {importMode === 'selective' && (
        <>
          {/* SECTION 2: PENCOCOKAN IDENTITAS (NIK, NAMA, ALAMAT) */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  2. Tinjau Pencocokan Identitas (NIK, Nama &amp; Alamat)
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Periksa baris dengan perubahan NIK, koreksi nama, atau perbedaan alamat agar tidak tertukar atau terduplikasi.
                </p>
              </div>
              <div className="relative w-full md:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={matchSearch}
                  onChange={(e) => setMatchSearch(e.target.value)}
                  placeholder="Cari nama, NIK, atau alamat..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Segmented Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
              {(
                [
                  { id: 'review', label: 'Perlu Tinjauan', count: reviewCount },
                  { id: 'new', label: 'WBP Baru', count: newCount },
                  { id: 'exact', label: 'Cocok Pasti', count: exactCount },
                  { id: 'all', label: 'Semua Baris', count: analyses.length },
                ] as { id: MatchFilterTab; label: string; count: number }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMatchTab(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                    matchTab === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-75">
                    ({tab.count})
                  </span>
                </button>
              ))}
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {visibleAnalyses.length > 0 ? (
                visibleAnalyses.map((a) => {
                  const override = rowOverrides[a.rowIndex];
                  const effectiveAction: 'matched' | 'new' | 'skip' = override
                    ? override.action
                    : a.status === 'new'
                      ? 'new'
                      : 'matched';

                  const targetWbp =
                    effectiveAction === 'matched'
                      ? (override?.targetWbpId
                          ? existingById.get(override.targetWbpId)
                          : a.suggestedWbp) || null
                      : null;

                  const searchFilter = (manualSearchByRow[a.rowIndex] || '').trim();
                  const manualPool = searchFilter
                    ? searchWbpList(existingWbp, searchFilter, { limit: 25, includeExtendedFields: true })
                    : [
                        ...a.candidates.map((c) => c.wbp),
                        ...existingWbp
                          .filter((w) => !a.candidates.some((c) => c.wbp.id === w.id))
                          .slice(0, 15),
                      ];

                  return (
                    <div
                      key={a.rowIndex}
                      className={`p-3.5 text-xs space-y-2.5 ${
                        effectiveAction === 'skip'
                          ? 'bg-slate-50/70 dark:bg-slate-900/50 opacity-60'
                          : a.status === 'review' && effectiveAction === 'matched'
                            ? 'bg-amber-50/30 dark:bg-amber-950/10'
                            : 'bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono tabular-nums font-bold text-slate-500">
                            Baris #{a.rowIndex + 2}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          {effectiveAction === 'skip' ? (
                            <span className="font-semibold text-slate-500">Dilewati</span>
                          ) : effectiveAction === 'new' ? (
                            <span className="font-semibold text-teal-700 dark:text-teal-400 inline-flex items-center gap-1">
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>WBP Baru</span>
                            </span>
                          ) : a.status === 'review' ? (
                            <span className="font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5" />
                              <span>Perlu Verifikasi</span>
                            </span>
                          ) : (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Cocok Pasti</span>
                            </span>
                          )}
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-slate-600 dark:text-slate-300">{a.reason}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setRowOverrides((prev) => ({
                                ...prev,
                                [a.rowIndex]: {
                                  action: 'matched',
                                  targetWbpId: targetWbp?.id || a.suggestedWbp?.id || existingWbp[0]?.id,
                                },
                              }))
                            }
                            disabled={!targetWbp && !a.suggestedWbp && existingWbp.length === 0}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold border whitespace-nowrap ${
                              effectiveAction === 'matched'
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            Gabung ke WBP Lama
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRowOverrides((prev) => ({
                                ...prev,
                                [a.rowIndex]: { action: 'new' },
                              }))
                            }
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold border whitespace-nowrap ${
                              effectiveAction === 'new'
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            Jadikan WBP Baru
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRowOverrides((prev) => ({
                                ...prev,
                                [a.rowIndex]: { action: 'skip' },
                              }))
                            }
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold border whitespace-nowrap ${
                              effectiveAction === 'skip'
                                ? 'bg-slate-700 text-white border-slate-700'
                                : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            Lewati
                          </button>
                        </div>
                      </div>

                      {/* Side-by-side File vs System Comparison (NIK, Nama, Alamat) */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Data dari File Unggahan
                          </div>
                          <div className="font-bold text-slate-900 dark:text-white">
                            {a.fileNama || '(Nama kosong)'}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                            <div>
                              NIK: <span className="font-mono tabular-nums">{a.fileNik || '(kosong)'}</span>
                              {a.fileNoReg ? (
                                <>
                                  {' · '}No Reg: <span className="font-mono">{a.fileNoReg}</span>
                                </>
                              ) : null}
                            </div>
                            <div className="break-words">Alamat: {a.fileAlamat || '(kosong)'}</div>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              Target WBP di Sistem
                            </span>
                          </div>
                          {effectiveAction === 'matched' && targetWbp ? (
                            <>
                              <div className="font-bold text-slate-900 dark:text-white">
                                {targetWbp.nama}
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                                <div>
                                  NIK:{' '}
                                  <span className="font-mono tabular-nums">
                                    {targetWbp.nik || '(kosong)'}
                                  </span>
                                  {targetWbp.no_reg_instansi ? (
                                    <>
                                      {' · '}No Reg:{' '}
                                      <span className="font-mono">{targetWbp.no_reg_instansi}</span>
                                    </>
                                  ) : null}
                                </div>
                                <div className="break-words">
                                  Alamat: {targetWbp.alamat || '(kosong)'}
                                </div>
                              </div>
                            </>
                          ) : effectiveAction === 'new' ? (
                            <div className="text-[11px] text-teal-700 dark:text-teal-300 py-2">
                              Baris ini akan dibuat sebagai data WBP baru pada database sistem.
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500 py-2">
                              Baris ini dilewati dan tidak akan diubah maupun ditambahkan.
                            </div>
                          )}

                          {effectiveAction === 'matched' && existingWbp.length > 0 && (
                            <div className="pt-1 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1">
                              <input
                                type="text"
                                value={manualSearchByRow[a.rowIndex] || ''}
                                onChange={(e) =>
                                  setManualSearchByRow((prev) => ({
                                    ...prev,
                                    [a.rowIndex]: e.target.value,
                                  }))
                                }
                                placeholder="Cari kandidat WBP lain (nama/NIK/alamat)..."
                                className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                              />
                              <select
                                value={targetWbp?.id || ''}
                                onChange={(e) =>
                                  setRowOverrides((prev) => ({
                                    ...prev,
                                    [a.rowIndex]: {
                                      action: 'matched',
                                      targetWbpId: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                              >
                                {targetWbp && !manualPool.some((w) => w.id === targetWbp.id) && (
                                  <option value={targetWbp.id}>
                                    {targetWbp.nama} — NIK: {targetWbp.nik || '-'} —{' '}
                                    {targetWbp.alamat || '-'}
                                  </option>
                                )}
                                {manualPool.map((w) => (
                                  <option key={w.id} value={w.id}>
                                    {w.nama} — NIK: {w.nik || '-'} — {w.alamat || '-'}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  Tidak ada baris pada filter ini.
                </div>
              )}
            </div>

            {filteredAnalyses.length > 35 && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setShowAllMatchRows((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {showAllMatchRows
                    ? 'Tampilkan lebih ringkas (35 baris)'
                    : `Tampilkan semua ${filteredAnalyses.length.toLocaleString('id-ID')} baris`}
                </button>
              </div>
            )}
          </div>

          {/* SECTION 3: PENYELESAIAN KONFLIK DATA & AUTO-ISI */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  3. Aturan Nilai Kosong &amp; Centang Kolom yang Ingin Ditimpa
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Kolom yang masih kosong di aplikasi terisi otomatis ({mergePlan.autoFills.length.toLocaleString('id-ID')} sel). Nilai yang sudah terisi dan berbeda di bawah ini <strong>tetap memakai data aplikasi</strong> kecuali Anda centang untuk ditimpa.
                </p>
              </div>
            </div>

            {/* Live Stats Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-50/40 dark:bg-slate-800/30">
              <div className="p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">WBP Baru Ditambah</div>
                <div className="text-sm font-bold font-mono tabular-nums text-teal-700 dark:text-teal-300 mt-0.5">
                  +{mergePlan.newItems.length.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Auto-Isi Kolom Kosong</div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {mergePlan.autoFills.length.toLocaleString('id-ID')} sel
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Konflik Terpilih Timpa</div>
                <div className="text-sm font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 mt-0.5">
                  {mergePlan.selectedOverwriteCount.toLocaleString('id-ID')} /{' '}
                  {mergePlan.conflicts.length.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Total WBP Diperbarui</div>
                <div className="text-sm font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300 mt-0.5">
                  {mergePlan.updatedItems.length.toLocaleString('id-ID')} orang
                </div>
              </div>
            </div>

            {mergePlan.conflicts.length > 0 ? (
              <div className="space-y-3">
                {/* Per-column fast conflict toggles */}
                <div className="flex flex-wrap gap-2">
                  {conflictSummaryByColumn.map((cs) => (
                    <div
                      key={cs.field}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] flex items-center gap-2"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {cs.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        ({cs.approved}/{cs.total})
                      </span>
                      <button
                        type="button"
                        onClick={() => setColumnConflictOverwrite(cs.field, true)}
                        className="text-teal-700 dark:text-teal-300 hover:underline font-semibold whitespace-nowrap"
                      >
                        Timpa Semua
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setColumnConflictOverwrite(cs.field, false)}
                        className="text-slate-500 hover:underline whitespace-nowrap"
                      >
                        Pakai App
                      </button>
                    </div>
                  ))}
                </div>

                {/* Filter & Bulk Conflict Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={conflictSearch}
                        onChange={(e) => setConflictSearch(e.target.value)}
                        placeholder="Cari konflik nama/kolom/isi..."
                        className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <select
                      value={conflictColumnFilter}
                      onChange={(e) => setConflictColumnFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
                    >
                      <option value="ALL">Semua Kolom Konflik</option>
                      {conflictSummaryByColumn.map((cs) => (
                        <option key={cs.field} value={cs.field}>
                          {cs.label} ({cs.total})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAllFilteredConflicts(
                          true,
                          filteredConflicts.map((c) => c.key)
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 text-teal-800 dark:text-teal-200 text-[11px] font-semibold whitespace-nowrap"
                    >
                      Centang Semua Tampil
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAllFilteredConflicts(
                          false,
                          filteredConflicts.map((c) => c.key)
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-semibold whitespace-nowrap"
                    >
                      Lepas Semua Tampil
                    </button>
                  </div>
                </div>

                {/* Conflicts Table */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-700 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3 w-28 whitespace-nowrap">Timpa?</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">WBP</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Kolom</th>
                        <th className="py-2.5 px-3">Nilai di Aplikasi (Saat Ini)</th>
                        <th className="py-2.5 px-3">Nilai di File Baru</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {visibleConflicts.map((c) => {
                        const checked = Boolean(overwriteDecisions[c.key]);
                        return (
                          <tr
                            key={c.key}
                            onClick={() =>
                              setOverwriteDecisions((prev) => ({ ...prev, [c.key]: !checked }))
                            }
                            className={`cursor-pointer transition-colors ${
                              checked
                                ? 'bg-amber-50/60 dark:bg-amber-950/20'
                                : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td
                              className="py-2 px-3 whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setOverwriteDecisions((prev) => ({
                                      ...prev,
                                      [c.key]: e.target.checked,
                                    }))
                                  }
                                  className="rounded border-slate-300 dark:border-slate-600 text-amber-600 focus:ring-amber-500"
                                />
                                <span
                                  className={`text-[11px] font-semibold ${
                                    checked
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {checked ? 'Timpa' : 'Tetap App'}
                                </span>
                              </label>
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {c.wbpNama}
                              </div>
                              <div className="text-[10px] font-mono tabular-nums text-slate-400">
                                {c.wbpNik}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {c.fieldLabel}
                            </td>
                            <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                              <span className={checked ? 'line-through opacity-60' : 'font-medium'}>
                                {c.appValue}
                              </span>
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={
                                  checked
                                    ? 'font-semibold text-amber-800 dark:text-amber-300'
                                    : 'text-slate-500 dark:text-slate-400'
                                }
                              >
                                {c.fileValue}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {filteredConflicts.length > 50 && (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setShowAllConflictRows((v) => !v)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {showAllConflictRows
                        ? 'Tampilkan lebih ringkas (50 konflik)'
                        : `Tampilkan semua ${filteredConflicts.length.toLocaleString('id-ID')} konflik`}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/60 text-xs text-teal-800 dark:text-teal-200 flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-teal-600 shrink-0" />
                <span>
                  Tidak ada perbedaan konflik pada kolom yang dipilih — seluruh data yang sudah ada di aplikasi aman dan kolom kosong akan terisi otomatis.
                </span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Footer Execute Bar */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
          {importMode === 'replace' ? (
            <span className="text-rose-700 dark:text-rose-400 font-semibold">
              Mode Timpa Total: mengganti seluruh data WBP dengan {previewRows.length.toLocaleString('id-ID')} baris ({selectedColumns.size} kolom terpilih)
            </span>
          ) : (
            <span>
              Siap diterapkan: <strong>+{mergePlan.newItems.length.toLocaleString('id-ID')} WBP baru</strong> ·{' '}
              <strong>{mergePlan.updatedItems.length.toLocaleString('id-ID')} WBP diperbarui</strong>{' '}
              ({mergePlan.autoFills.length.toLocaleString('id-ID')} auto-isi,{' '}
              {mergePlan.selectedOverwriteCount.toLocaleString('id-ID')} timpa konflik)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isApplying || selectedColumns.size === 0}
            onClick={() => void handleApplyImport()}
            className={`px-5 py-2 text-white text-xs font-semibold rounded-lg shadow-xs inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap ${
              importMode === 'replace'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-teal-700 hover:bg-teal-800'
            }`}
          >
            <Check className="w-4 h-4" />
            <span>
              {isApplying
                ? 'Menyimpan ke Cloud SQL...'
                : importMode === 'replace'
                  ? 'Konfirmasi Timpa Semua WBP'
                  : 'Terapkan Impor Selektif ke Cloud SQL'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
