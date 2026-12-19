/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Pill,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { MasterObatItem, ResepObatItem } from '../types';
import {
  formatSetaraKotak,
  getEffectiveModePemakaian,
  isCairanInfusObat,
  isInjeksiObat,
  isSpuitObat,
  sortSpuitObatList,
  store,
} from '../lib/storage';
import {
  convertResepQtyToBaseStock,
  formatDecimalId,
  formatVialDanMl,
  isSuntikVialConfig,
  isVialSuntikCandidate,
  parseVialMlFromStrength,
  resolveEffectiveVialMl,
  roundQty,
} from '../lib/pharmacyVialUtils';
import { confirmDialog, showToast } from '../lib/feedback';

export interface ResepObatPickerHandle {
  openInjectionModal: (obat: MasterObatItem, existingModeOnly?: boolean) => void;
}

export interface ResepObatPickerProps {
  value: ResepObatItem[];
  onChange: (items: ResepObatItem[]) => void;
  masterObatList: MasterObatItem[];
  tanggal: string;
  editingOldQtyByObat?: Map<string, number>;
  kunjunganId?: string;
  headingTitle?: string;
  headingSubtitle?: string;
  showAturanPakai?: boolean;
  onClinicPackOpened?: (
    mutasiId: string,
    obat: MasterObatItem,
    sisaStok: number
  ) => void;
  onFeedback?: (message: string, tone?: 'info' | 'warning') => void;
}

export function formatResepSummary(
  items: ResepObatItem[],
  masterObatMap?: Map<string, MasterObatItem>
): string {
  return items
    .filter((i) => i.obat_id && Number(i.jumlah_diberikan) > 0)
    .map((item) => {
      const obat = masterObatMap?.get(item.obat_id);
      const labelNama =
        item.obat_nama ||
        (item.nama_obat ? `${item.nama_obat} ${item.kekuatan || ''}`.trim() : '') ||
        (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : 'Obat');
      const satuan =
        item.satuan_pemberian ||
        item.satuan_terkecil ||
        obat?.satuan_terkecil ||
        item.satuan ||
        'satuan';
      const aturan = item.aturan_pakai?.trim();
      return `${labelNama} (${formatDecimalId(Number(item.jumlah_diberikan), 2)} ${satuan}${aturan ? `, ${aturan}` : ''})`;
    })
    .join('; ');
}

export function findMissingSpuitInResep(
  items: ResepObatItem[],
  masterObatMap: Map<string, MasterObatItem>
): MasterObatItem | null {
  const validItems = items.filter(
    (r) => r.obat_id && Number(r.jumlah_diberikan) > 0
  );
  const firstInjeksiItem = validItems.find((r) =>
    isInjeksiObat(masterObatMap.get(r.obat_id))
  );
  if (!firstInjeksiItem) return null;
  const hasSpuit = validItems.some((r) =>
    isSpuitObat(masterObatMap.get(r.obat_id))
  );
  if (hasSpuit) return null;
  return masterObatMap.get(firstInjeksiItem.obat_id) ?? null;
}

const ResepObatPicker = forwardRef<ResepObatPickerHandle, ResepObatPickerProps>(
  function ResepObatPicker(
    {
      value,
      onChange,
      masterObatList,
      tanggal,
      editingOldQtyByObat,
      kunjunganId = '',
      headingTitle = '3. Pemberian Obat (Dari Master Obat)',
      headingSubtitle = 'Pilih obat untuk menghitung pemakaian obat harian & bulanan otomatis',
      showAturanPakai = false,
      onClinicPackOpened,
      onFeedback,
    },
    ref
  ) {
    const [obatSearch, setObatSearch] = useState<string>('');
    const [showObatDropdown, setShowObatDropdown] = useState<boolean>(false);
    const [openingClinicObatId, setOpeningClinicObatId] = useState<string | null>(
      null
    );
    const [qtyDraftByRowKey, setQtyDraftByRowKey] = useState<
      Record<string, string>
    >({});
    const [spuitPickerState, setSpuitPickerState] = useState<{
      obat: MasterObatItem;
      doseUnit: 'ml' | 'kemasan';
      doseDraft: string;
      vialMlDraft: string;
      selectedSpuitId: string | null;
      existingModeOnly?: boolean;
      errorMsg?: string | null;
    } | null>(null);

    const oldQtyMap = useMemo(
      () => editingOldQtyByObat ?? new Map<string, number>(),
      [editingOldQtyByObat]
    );

    const activeObatList = useMemo(
      () => masterObatList.filter((o) => o.aktif),
      [masterObatList]
    );

    const masterObatMap = useMemo(() => {
      const map = new Map<string, MasterObatItem>();
      for (let i = 0; i < masterObatList.length; i++) {
        map.set(masterObatList[i].id, masterObatList[i]);
      }
      return map;
    }, [masterObatList]);

    const availableSpuitList = useMemo(
      () => sortSpuitObatList(activeObatList.filter((o) => isSpuitObat(o))),
      [activeObatList]
    );

    const hasInjeksiInResep = useMemo(
      () => value.some((r) => isInjeksiObat(masterObatMap.get(r.obat_id))),
      [value, masterObatMap]
    );

    const hasSpuitInResep = useMemo(
      () => value.some((r) => isSpuitObat(masterObatMap.get(r.obat_id))),
      [value, masterObatMap]
    );

    const obatSuggestions = useMemo(() => {
      if (!showObatDropdown) return [];
      const q = obatSearch.trim().toLowerCase();
      if (!q) return activeObatList.slice(0, 12);
      return activeObatList
        .filter(
          (o) =>
            o.nama.toLowerCase().includes(q) ||
            o.kekuatan.toLowerCase().includes(q) ||
            o.satuan_terkecil.toLowerCase().includes(q)
        )
        .slice(0, 12);
    }, [showObatDropdown, obatSearch, activeObatList]);

    const emitFeedback = (msg: string, tone: 'info' | 'warning' = 'info') => {
      if (onFeedback) {
        onFeedback(msg, tone);
      } else {
        showToast(msg, tone === 'warning' ? 'warning' : 'success');
      }
    };

    const buildResepItemFromObat = (
      targetObat: MasterObatItem,
      opts?: {
        isAutoBundle?: boolean;
        jumlahDiberikan?: number;
        satuanPemberian?: string;
      }
    ): ResepObatItem => {
      const mode = getEffectiveModePemakaian(targetObat);
      const effectiveVialMl = resolveEffectiveVialMl(targetObat);
      const isSuntikMl = isSuntikVialConfig({
        ...targetObat,
        isi_per_vial_ml: effectiveVialMl,
      });
      const satuanPemberian =
        opts?.satuanPemberian !== undefined
          ? opts.satuanPemberian || undefined
          : mode === 'tetes'
            ? 'tetes'
            : mode === 'oles'
              ? 'oles'
              : isSuntikMl
                ? 'ml'
                : undefined;
      const potongStok = mode === 'standar' || mode === 'suntik';
      const defaultQty =
        opts?.jumlahDiberikan && opts.jumlahDiberikan > 0
          ? opts.jumlahDiberikan
          : mode === 'tetes'
            ? 2
            : 1;

      return {
        id: `resep-tmp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        kunjungan_id: kunjunganId,
        obat_id: targetObat.id,
        jumlah_diberikan: defaultQty,
        satuan_pemberian: satuanPemberian,
        potong_stok: potongStok,
        is_manual_edited: true,
        is_auto_bundle: Boolean(opts?.isAutoBundle),
        nama_obat: targetObat.nama,
        obat_nama: `${targetObat.nama} ${targetObat.kekuatan}`.trim(),
        kekuatan: targetObat.kekuatan,
        obat_kekuatan: targetObat.kekuatan,
        satuan_terkecil: targetObat.satuan_terkecil,
        satuan: satuanPemberian || targetObat.satuan_terkecil,
        isi_per_kotak: targetObat.isi_per_kotak,
        isi_per_strip: targetObat.isi_per_strip ?? 0,
        isi_per_vial_ml: effectiveVialMl,
      };
    };

    const openInjectionDoseModal = (
      obat: MasterObatItem,
      existingModeOnly = false
    ) => {
      const isVialCandidate = isVialSuntikCandidate(obat);
      const detectedVialMl = resolveEffectiveVialMl(obat);
      const existingItem = value.find((r) => r.obat_id === obat.id);
      const existingIsMl =
        String(existingItem?.satuan_pemberian || '').trim().toLowerCase() ===
        'ml';
      const doseUnit: 'ml' | 'kemasan' = existingItem
        ? existingIsMl
          ? 'ml'
          : isVialCandidate && !existingItem.satuan_pemberian
            ? 'kemasan'
            : isVialCandidate
              ? 'ml'
              : 'kemasan'
        : isVialCandidate
          ? 'ml'
          : 'kemasan';
      const doseDraft = existingItem
        ? String(existingItem.jumlah_diberikan || 1)
        : '1';
      const availableSpuitsWithStock = availableSpuitList.filter((sp) => {
        const inResep =
          value.find((r) => r.obat_id === sp.id)?.jumlah_diberikan ?? 0;
        const eff = (sp.stok_saat_ini ?? 0) + (oldQtyMap.get(sp.id) ?? 0);
        return eff - inResep > 0;
      });
      const defaultSelectedSpuitId =
        hasSpuitInResep && !existingModeOnly
          ? 'keep_existing'
          : availableSpuitsWithStock.length === 1
            ? availableSpuitsWithStock[0].id
            : null;

      setSpuitPickerState({
        obat,
        doseUnit,
        doseDraft,
        vialMlDraft: detectedVialMl > 0 ? String(detectedVialMl) : '',
        selectedSpuitId: defaultSelectedSpuitId,
        existingModeOnly,
        errorMsg: null,
      });
    };

    useImperativeHandle(ref, () => ({
      openInjectionModal: openInjectionDoseModal,
    }));

    const handleAddObatToResep = (obat: MasterObatItem) => {
      const alreadyExists = value.some((r) => r.obat_id === obat.id);
      if (alreadyExists) {
        emitFeedback(
          `Obat "${obat.nama} ${obat.kekuatan}" sudah ada di daftar resep.`,
          'warning'
        );
        setObatSearch('');
        setShowObatDropdown(false);
        return;
      }

      if (isInjeksiObat(obat) || isVialSuntikCandidate(obat)) {
        openInjectionDoseModal(obat, false);
        setObatSearch('');
        setShowObatDropdown(false);
        return;
      }

      const next: ResepObatItem[] = [...value, buildResepItemFromObat(obat)];
      const autoAddedLabels: string[] = [];

      if (isCairanInfusObat(obat)) {
        const abocath = activeObatList.find((o) =>
          o.nama.toLowerCase().includes('abocath')
        );
        const infusSet = activeObatList.find((o) =>
          o.nama.toLowerCase().includes('infus set')
        );

        for (const comp of [abocath, infusSet]) {
          if (comp && !next.some((r) => r.obat_id === comp.id)) {
            next.push(buildResepItemFromObat(comp, { isAutoBundle: true }));
            autoAddedLabels.push(`${comp.nama} (1 ${comp.satuan_terkecil})`);
          }
        }
      }

      onChange(next);
      if (autoAddedLabels.length > 0) {
        emitFeedback(
          `Paket infus otomatis ditambahkan: ${autoAddedLabels.join(' & ')}.`,
          'info'
        );
      }
      setObatSearch('');
      setShowObatDropdown(false);
    };

    const handleConfirmInjectionModal = (overrideSpuitId?: string) => {
      if (!spuitPickerState) return;
      const targetObat = spuitPickerState.obat;
      const isVialCandidate = isVialSuntikCandidate(targetObat);

      let parsedVialMl = resolveEffectiveVialMl(targetObat);
      if (isVialCandidate) {
        const draftMl = Number(
          spuitPickerState.vialMlDraft.replace(',', '.')
        );
        if (!Number.isFinite(draftMl) || draftMl <= 0) {
          setSpuitPickerState((prev) =>
            prev
              ? {
                  ...prev,
                  errorMsg: `Isi kapasitas volume 1 ${targetObat.satuan_terkecil} (ml) terlebih dahulu.`,
                }
              : null
          );
          return;
        }
        parsedVialMl = roundQty(draftMl, 2);
      }

      const rawDose = Number(spuitPickerState.doseDraft.replace(',', '.'));
      if (!Number.isFinite(rawDose) || rawDose <= 0) {
        setSpuitPickerState((prev) =>
          prev ? { ...prev, errorMsg: 'Jumlah dosis harus lebih dari 0.' } : null
        );
        return;
      }
      const finalDose =
        isVialCandidate && spuitPickerState.doseUnit === 'ml'
          ? roundQty(rawDose, 2)
          : Math.max(1, Math.round(rawDose));

      const chosenSpuitId = overrideSpuitId ?? spuitPickerState.selectedSpuitId;
      if (!chosenSpuitId) {
        setSpuitPickerState((prev) =>
          prev
            ? {
                ...prev,
                errorMsg: 'Pilih ukuran Spuit pendamping terlebih dahulu.',
              }
            : null
        );
        return;
      }

      let chosenSpuit: MasterObatItem | null = null;
      if (chosenSpuitId === 'keep_existing') {
        if (!hasSpuitInResep) {
          setSpuitPickerState((prev) =>
            prev
              ? {
                  ...prev,
                  errorMsg:
                    'Belum ada Spuit di resep. Pilih salah satu ukuran Spuit.',
                }
              : null
          );
          return;
        }
      } else {
        chosenSpuit =
          availableSpuitList.find((s) => s.id === chosenSpuitId) ?? null;
        if (!chosenSpuit) {
          setSpuitPickerState((prev) =>
            prev
              ? { ...prev, errorMsg: 'Spuit yang dipilih tidak ditemukan.' }
              : null
          );
          return;
        }
        const inResepQty =
          value.find((r) => r.obat_id === chosenSpuit!.id)?.jumlah_diberikan ??
          0;
        const effectiveStok =
          (chosenSpuit.stok_saat_ini ?? 0) +
          (oldQtyMap.get(chosenSpuit.id) ?? 0);
        if (effectiveStok - inResepQty <= 0) {
          setSpuitPickerState((prev) =>
            prev
              ? {
                  ...prev,
                  errorMsg: `Stok ${chosenSpuit!.nama} ${chosenSpuit!.kekuatan} habis. Pilih ukuran spuit lain yang tersedia.`,
                }
              : null
          );
          return;
        }
      }

      let effectiveObat = targetObat;
      let savedVialMlNow = false;
      if (
        isVialCandidate &&
        parsedVialMl > 0 &&
        ((targetObat.isi_per_vial_ml ?? 0) !== parsedVialMl ||
          targetObat.mode_pemakaian !== 'suntik')
      ) {
        try {
          effectiveObat = store.updateObatVialConfig(
            targetObat.id,
            parsedVialMl
          );
          savedVialMlNow = (targetObat.isi_per_vial_ml ?? 0) <= 0;
        } catch (err: any) {
          setSpuitPickerState((prev) =>
            prev
              ? {
                  ...prev,
                  errorMsg: err?.message || 'Gagal menyimpan kapasitas vial.',
                }
              : null
          );
          return;
        }
      }

      const satuanPemberian = isVialCandidate
        ? spuitPickerState.doseUnit === 'ml'
          ? 'ml'
          : undefined
        : undefined;

      const existingInjectionIdx = value.findIndex(
        (r) => r.obat_id === effectiveObat.id
      );
      const next: ResepObatItem[] = [...value];
      if (existingInjectionIdx >= 0) {
        next[existingInjectionIdx] = {
          ...next[existingInjectionIdx],
          jumlah_diberikan: finalDose,
          satuan_pemberian: satuanPemberian,
          satuan: satuanPemberian || effectiveObat.satuan_terkecil,
          isi_per_vial_ml: effectiveObat.isi_per_vial_ml ?? parsedVialMl,
          potong_stok: true,
          is_manual_edited: true,
        };
      } else {
        next.push(
          buildResepItemFromObat(effectiveObat, {
            jumlahDiberikan: finalDose,
            satuanPemberian,
          })
        );
      }

      if (chosenSpuit) {
        const existingSpuitIdx = next.findIndex(
          (r) => r.obat_id === chosenSpuit!.id
        );
        if (existingSpuitIdx >= 0) {
          next[existingSpuitIdx] = {
            ...next[existingSpuitIdx],
            jumlah_diberikan:
              (Number(next[existingSpuitIdx].jumlah_diberikan) || 0) + 1,
          };
        } else {
          next.push(buildResepItemFromObat(chosenSpuit));
        }
      }

      onChange(next);
      setSpuitPickerState(null);

      const doseLabel = `${formatDecimalId(finalDose, 2)} ${satuanPemberian || effectiveObat.satuan_terkecil}`;
      const savedNote = savedVialMlNow
        ? ` (isi 1 ${effectiveObat.satuan_terkecil} = ${formatDecimalId(parsedVialMl)} ml disimpan ke Master Obat)`
        : '';
      if (chosenSpuit) {
        emitFeedback(
          `${effectiveObat.nama} ${effectiveObat.kekuatan} (${doseLabel}) & ${chosenSpuit.nama} ${chosenSpuit.kekuatan} ditambahkan${savedNote}.`,
          'info'
        );
      } else {
        emitFeedback(
          `${effectiveObat.nama} ${effectiveObat.kekuatan} (${doseLabel}) ditambahkan menggunakan spuit yang sudah ada${savedNote}.`,
          'info'
        );
      }
    };

    const handlePakaiKlinikKemasan = async (obat: MasterObatItem) => {
      const curStok = obat.stok_saat_ini ?? 0;
      const confirmed = await confirmDialog({
        title: `Buka 1 ${obat.satuan_terkecil} Baru di Klinik?`,
        message: `Saldo "${obat.nama} ${obat.kekuatan}" akan berkurang 1 ${obat.satuan_terkecil} (${curStok} → ${curStok - 1}). Jika salah klik, Anda bisa membatalkannya lewat tombol Urungkan atau menu Stok Obat → Riwayat Mutasi Stok.`,
        confirmLabel: `Ya, Kurangi 1 ${obat.satuan_terkecil}`,
        tone: 'warning',
      });
      if (!confirmed) return;

      setOpeningClinicObatId(obat.id);
      try {
        const result = await store.catatPemakaianKlinik({
          obat_id: obat.id,
          jumlah: 1,
          tanggal,
        });
        const sisa = result.obat.stok_saat_ini ?? 0;
        const min = result.obat.stok_minimum ?? 10;
        onClinicPackOpened?.(result.mutasi.id, result.obat, sisa);
        emitFeedback(
          `1 ${obat.satuan_terkecil} ${obat.nama} ${obat.kekuatan} dicatat dibuka di klinik. Sisa stok: ${sisa} ${obat.satuan_terkecil}.`,
          'info'
        );
        if (sisa <= min) {
          showToast(
            `Stok ${obat.nama} menipis/habis setelah dibuka (${sisa} ${obat.satuan_terkecil}).`,
            'warning'
          );
        }
      } catch (err: any) {
        showToast(
          err?.message || 'Gagal mencatat pemakaian kemasan klinik.',
          'error'
        );
      } finally {
        setOpeningClinicObatId(null);
      }
    };

    const handleUpdateResepItem = (
      idx: number,
      patch: Partial<ResepObatItem>
    ) => {
      const next = value.map((item, i) =>
        i === idx ? { ...item, ...patch } : item
      );
      onChange(next);
    };

    const handleRemoveResepItem = (idx: number) => {
      const next = value.filter((_, i) => i !== idx);
      onChange(next);
    };

    return (
      <>
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Pill className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  {headingTitle}
                </h3>
                {headingSubtitle && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {headingSubtitle}
                  </p>
                )}
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400 self-start sm:self-auto">
              {value.length} item dipilih
            </span>
          </div>

          {/* Picker Obat: Search + Select */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="sm:col-span-7 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={obatSearch}
                onChange={(e) => {
                  setObatSearch(e.target.value);
                  setShowObatDropdown(true);
                }}
                onFocus={() => setShowObatDropdown(true)}
                onBlur={() => setTimeout(() => setShowObatDropdown(false), 180)}
                placeholder="Ketik nama obat dari Master Obat (misal: Paracetamol, Amoxicillin)..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />

              {showObatDropdown && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl py-1 z-40 max-h-52 overflow-y-auto">
                  {obatSuggestions.map((o) => {
                    const selected = value.some((r) => r.obat_id === o.id);
                    const stok = o.stok_saat_ini ?? 0;
                    const minStok = o.stok_minimum ?? 10;
                    const isEmpty = stok <= 0;
                    const isLow = stok > 0 && stok <= minStok;
                    const effMode = getEffectiveModePemakaian(o);
                    const stokText =
                      (o.isi_per_vial_ml ?? 0) > 0
                        ? formatVialDanMl(
                            stok,
                            o.isi_per_vial_ml!,
                            o.satuan_terkecil
                          )
                        : `${formatDecimalId(stok, 2)} ${o.satuan_terkecil}`;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        disabled={selected}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleAddObatToResep(o);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 border-b last:border-0 border-slate-100 dark:border-slate-800 transition-colors ${
                          selected
                            ? 'opacity-50 cursor-not-allowed bg-slate-50 dark:bg-slate-800/40'
                            : 'hover:bg-teal-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {o.nama}
                          </span>{' '}
                          <span className="text-teal-700 dark:text-teal-400 font-semibold">
                            {o.kekuatan}
                          </span>
                          {(effMode === 'tetes' || effMode === 'oles') && (
                            <span className="ml-1.5 text-[10px] font-medium text-teal-700 dark:text-teal-400">
                              · Pakai di klinik ({effMode})
                            </span>
                          )}
                          {isVialSuntikCandidate(o) && (
                            <span className="ml-1.5 text-[10px] font-medium text-teal-700 dark:text-teal-400">
                              · Suntik per ml (
                              {resolveEffectiveVialMl(o) > 0
                                ? `1 ${o.satuan_terkecil} = ${formatDecimalId(resolveEffectiveVialMl(o))} ml`
                                : 'isi ml di popup'}
                              )
                            </span>
                          )}
                          {isInjeksiObat(o) && (
                            <span className="ml-1.5 text-[10px] font-medium text-teal-700 dark:text-teal-400">
                              · Wajib pilih Spuit
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono text-[10px]">
                          <span
                            className={`font-semibold ${
                              isEmpty
                                ? 'text-rose-600 dark:text-rose-400'
                                : isLow
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Stok: {stokText}
                          </span>
                          {selected && (
                            <span className="text-slate-400">
                              · Sudah dipilih
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                  {obatSuggestions.length === 0 && (
                    <div className="px-3 py-2 text-xs text-slate-400 text-center">
                      Obat tidak ditemukan di Master Obat aktif.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Direct Dropdown Selector */}
            <div className="sm:col-span-5">
              <select
                value=""
                onChange={(e) => {
                  const found = activeObatList.find(
                    (o) => o.id === e.target.value
                  );
                  if (found) handleAddObatToResep(found);
                }}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">
                  + Pilih Cepat dari Master Obat ({activeObatList.length})
                </option>
                {activeObatList.map((o) => {
                  const stok = o.stok_saat_ini ?? 0;
                  const minStok = o.stok_minimum ?? 10;
                  const tag =
                    stok <= 0
                      ? ' [Habis]'
                      : stok <= minStok
                        ? ' [Menipis]'
                        : '';
                  const stokLabel =
                    (o.isi_per_vial_ml ?? 0) > 0
                      ? formatVialDanMl(
                          stok,
                          o.isi_per_vial_ml!,
                          o.satuan_terkecil
                        )
                      : `${formatDecimalId(stok, 2)} ${o.satuan_terkecil}`;
                  return (
                    <option
                      key={o.id}
                      value={o.id}
                      disabled={value.some((r) => r.obat_id === o.id)}
                    >
                      {o.nama} {o.kekuatan} — Stok: {stokLabel}
                      {tag}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Selected Medicines List */}
          {value.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
              {value.map((item, idx) => {
                const obat = masterObatMap.get(item.obat_id);
                const rowKey = item.id || `${item.obat_id}-${idx}`;
                const namaObat =
                  item.obat_nama ||
                  (item.nama_obat
                    ? `${item.nama_obat} ${item.kekuatan || ''}`.trim()
                    : '') ||
                  (obat ? `${obat.nama} ${obat.kekuatan}`.trim() : 'Obat Master');
                const satuan =
                  item.satuan_terkecil || obat?.satuan_terkecil || 'tablet';
                const isiKotak =
                  item.isi_per_kotak || obat?.isi_per_kotak || 1;
                const isiStrip =
                  item.isi_per_strip ?? obat?.isi_per_strip ?? 0;
                const vialMl =
                  item.isi_per_vial_ml && item.isi_per_vial_ml > 0
                    ? item.isi_per_vial_ml
                    : resolveEffectiveVialMl(obat);
                const mode = obat
                  ? getEffectiveModePemakaian(obat)
                  : item.satuan_pemberian === 'tetes'
                    ? 'tetes'
                    : item.satuan_pemberian === 'oles'
                      ? 'oles'
                      : vialMl > 0
                        ? 'suntik'
                        : 'standar';
                const isClinicNonStock =
                  item.potong_stok === false ||
                  item.satuan_pemberian === 'tetes' ||
                  item.satuan_pemberian === 'oles';
                const canToggleSuntikUnit =
                  !isClinicNonStock &&
                  vialMl > 0 &&
                  satuan.trim().toLowerCase() !== 'ml' &&
                  (mode === 'suntik' ||
                    isVialSuntikCandidate(obat) ||
                    item.satuan_pemberian === 'ml');
                const displayUnit =
                  item.satuan_pemberian ||
                  (mode === 'tetes'
                    ? 'tetes'
                    : mode === 'oles'
                      ? 'oles'
                      : satuan);
                const isMlUnit = displayUnit.trim().toLowerCase() === 'ml';
                const currentQty = isMlUnit
                  ? roundQty(
                      Math.max(0.01, Number(item.jumlah_diberikan) || 1),
                      2
                    )
                  : Math.max(1, Math.round(Number(item.jumlah_diberikan) || 1));
                const deductedBaseQty = isClinicNonStock
                  ? 0
                  : convertResepQtyToBaseStock({
                      jumlahDiberikan: currentQty,
                      satuanPemberian: item.satuan_pemberian,
                      potongStok: item.potong_stok,
                      isiPerVialMl: vialMl,
                      satuanTerkecil: satuan,
                    });
                const baseStok =
                  (obat?.stok_saat_ini ?? 0) +
                  (oldQtyMap.get(item.obat_id) ?? 0);
                const minStok = obat?.stok_minimum ?? 10;
                const sisaStok = isClinicNonStock
                  ? (obat?.stok_saat_ini ?? 0)
                  : roundQty(baseStok - deductedBaseQty, 6);
                const draftValue = qtyDraftByRowKey[rowKey];
                const formatStockLabel = (val: number) =>
                  vialMl > 0
                    ? formatVialDanMl(val, vialMl, satuan)
                    : `${formatDecimalId(val, 2)} ${satuan}`;

                return (
                  <div
                    key={rowKey}
                    className="p-2.5 sm:px-3.5 sm:py-2.5 flex flex-col gap-1.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-400 shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                          {namaObat}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isClinicNonStock
                            ? '· Pemakaian di klinik (non-kemasan utuh)'
                            : isMlUnit && vialMl > 0
                              ? `· Potong ${formatDecimalId(deductedBaseQty, 4)} ${satuan} (1 ${satuan} = ${formatDecimalId(vialMl)} ml)`
                              : `· ${formatSetaraKotak(deductedBaseQty, isiKotak, satuan, isiStrip, vialMl)}`}
                        </span>
                        {item.is_auto_bundle && (
                          <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                            · Otomatis paket Cairan Infus
                          </span>
                        )}
                        {obat && isSpuitObat(obat) && hasInjeksiInResep && (
                          <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                            · Spuit pendamping injeksi
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Jumlah:
                          </span>
                          <div className="flex items-center rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => {
                                setQtyDraftByRowKey((prev) => {
                                  const next = { ...prev };
                                  delete next[rowKey];
                                  return next;
                                });
                                handleUpdateResepItem(idx, {
                                  jumlah_diberikan: isMlUnit
                                    ? roundQty(Math.max(0.1, currentQty - 0.5), 2)
                                    : Math.max(1, currentQty - 1),
                                });
                              }}
                              className="px-2 py-1 text-xs font-bold text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors whitespace-nowrap"
                              title={
                                isMlUnit ? 'Kurangi 0,5 ml' : 'Kurangi jumlah'
                              }
                            >
                              {isMlUnit ? '-0,5' : '-'}
                            </button>
                            <input
                              type="number"
                              min={isMlUnit ? '0.1' : '1'}
                              step={isMlUnit ? '0.1' : '1'}
                              value={
                                draftValue !== undefined
                                  ? draftValue
                                  : currentQty
                              }
                              onChange={(e) => {
                                const raw = e.target.value;
                                setQtyDraftByRowKey((prev) => ({
                                  ...prev,
                                  [rowKey]: raw,
                                }));
                                const parsed = Number(raw);
                                if (
                                  raw !== '' &&
                                  Number.isFinite(parsed) &&
                                  parsed > 0
                                ) {
                                  handleUpdateResepItem(idx, {
                                    jumlah_diberikan: isMlUnit
                                      ? roundQty(parsed, 2)
                                      : Math.max(1, Math.round(parsed)),
                                  });
                                }
                              }}
                              onBlur={() => {
                                setQtyDraftByRowKey((prev) => {
                                  const next = { ...prev };
                                  delete next[rowKey];
                                  return next;
                                });
                                if (draftValue !== undefined) {
                                  const parsed = Number(draftValue);
                                  if (!Number.isFinite(parsed) || parsed <= 0) {
                                    handleUpdateResepItem(idx, {
                                      jumlah_diberikan: 1,
                                    });
                                  }
                                }
                              }}
                              className="w-14 px-1 py-1 text-xs text-center font-mono tabular-nums font-bold bg-transparent text-teal-900 dark:text-teal-200 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setQtyDraftByRowKey((prev) => {
                                  const next = { ...prev };
                                  delete next[rowKey];
                                  return next;
                                });
                                handleUpdateResepItem(idx, {
                                  jumlah_diberikan: isMlUnit
                                    ? roundQty(currentQty + 0.5, 2)
                                    : currentQty + 1,
                                });
                              }}
                              className="px-2 py-1 text-xs font-bold text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors whitespace-nowrap"
                              title={
                                isMlUnit ? 'Tambah 0,5 ml' : 'Tambah jumlah'
                              }
                            >
                              {isMlUnit ? '+0,5' : '+'}
                            </button>
                          </div>

                          {canToggleSuntikUnit ? (
                            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isMlUnit) return;
                                  setQtyDraftByRowKey((prev) => {
                                    const next = { ...prev };
                                    delete next[rowKey];
                                    return next;
                                  });
                                  handleUpdateResepItem(idx, {
                                    satuan_pemberian: 'ml',
                                    satuan: 'ml',
                                    jumlah_diberikan: 1,
                                  });
                                }}
                                className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                                  isMlUnit
                                    ? 'bg-teal-700 text-white'
                                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                ml
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isMlUnit) return;
                                  setQtyDraftByRowKey((prev) => {
                                    const next = { ...prev };
                                    delete next[rowKey];
                                    return next;
                                  });
                                  handleUpdateResepItem(idx, {
                                    satuan_pemberian: undefined,
                                    satuan,
                                    jumlah_diberikan: 1,
                                  });
                                }}
                                className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                                  !isMlUnit
                                    ? 'bg-teal-700 text-white'
                                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                {satuan}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                              {displayUnit}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveResepItem(idx)}
                          title="Hapus obat ini"
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {showAturanPakai && (
                      <div className="pl-5 flex flex-col sm:flex-row sm:items-center gap-1.5">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          Aturan / Dosis:
                        </span>
                        <input
                          type="text"
                          value={item.aturan_pakai || ''}
                          onChange={(e) =>
                            handleUpdateResepItem(idx, {
                              aturan_pakai: e.target.value,
                            })
                          }
                          placeholder="Opsional (mis. 2x1, 20 tpm, dr. Jaga)"
                          className="flex-1 px-2.5 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-teal-600"
                        />
                      </div>
                    )}

                    {obat && (
                      <div className="pl-5 text-[11px] flex flex-wrap items-center justify-between gap-2">
                        {isClinicNonStock ? (
                          <>
                            <span
                              className={`font-mono tabular-nums ${
                                (obat.stok_saat_ini ?? 0) <= 0
                                  ? 'font-medium text-rose-600 dark:text-rose-400'
                                  : (obat.stok_saat_ini ?? 0) <= minStok
                                    ? 'font-medium text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              Stok klinik:{' '}
                              {formatDecimalId(obat.stok_saat_ini ?? 0, 2)}{' '}
                              {satuan} · Tidak memotong kemasan per{' '}
                              {displayUnit}
                            </span>
                            <button
                              type="button"
                              disabled={openingClinicObatId === obat.id}
                              onClick={() => void handlePakaiKlinikKemasan(obat)}
                              className="px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200/80 dark:border-amber-800/80 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                            >
                              {openingClinicObatId === obat.id
                                ? 'Mencatat...'
                                : `Buka 1 ${satuan} baru (-1)`}
                            </button>
                          </>
                        ) : sisaStok < -1e-6 ? (
                          <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>
                              Stok akan minus ({formatStockLabel(baseStok)} →{' '}
                              {formatStockLabel(sisaStok)}) · Lakukan Stok
                              Opname/Masuk
                            </span>
                          </span>
                        ) : Math.abs(sisaStok) <= 1e-6 ? (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>
                              Stok akan habis setelah resep ini (
                              {formatStockLabel(baseStok)} → 0 {satuan})
                            </span>
                          </span>
                        ) : sisaStok <= minStok ? (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>
                              Stok menipis: sisa {formatStockLabel(sisaStok)}{' '}
                              (batas min. {formatDecimalId(minStok, 2)} {satuan}
                              )
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            Stok tersedia: {formatStockLabel(baseStok)} → sisa{' '}
                            {formatStockLabel(sisaStok)}
                          </span>
                        )}
                      </div>
                    )}

                    {obat && isInjeksiObat(obat) && !hasSpuitInResep && (
                      <div className="pl-5 text-[11px] flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>
                            Obat injeksi wajib disertai Spuit yang tersedia
                            sebelum disimpan.
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => openInjectionDoseModal(obat, true)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          + Pilih Spuit
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* MODAL ATUR DOSIS SUNTIK & PILIH SPUIT UNTUK OBAT INJEKSI / VIAL */}
        {spuitPickerState &&
          (() => {
            const targetObat = spuitPickerState.obat;
            const isVialCandidate = isVialSuntikCandidate(targetObat);
            const satuanKemasan = targetObat.satuan_terkecil || 'vial';
            const storedMl = Number(targetObat.isi_per_vial_ml ?? 0);
            const parsedFromKekuatan = parseVialMlFromStrength(
              targetObat.kekuatan,
              targetObat.nama
            );
            const needsOneTimeCapacity = isVialCandidate && storedMl <= 0;
            const draftVialMlNum = roundQty(
              Number(spuitPickerState.vialMlDraft.replace(',', '.')) || 0,
              2
            );
            const effectiveVialMl = isVialCandidate
              ? draftVialMlNum > 0
                ? draftVialMlNum
                : storedMl
              : 0;
            const isMlMode =
              isVialCandidate && spuitPickerState.doseUnit === 'ml';
            const parsedDoseNum =
              Number(spuitPickerState.doseDraft.replace(',', '.')) || 0;
            const previewDeductBase = isVialCandidate
              ? isMlMode
                ? effectiveVialMl > 0
                  ? roundQty(parsedDoseNum / effectiveVialMl, 6)
                  : 0
                : roundQty(parsedDoseNum, 6)
              : roundQty(parsedDoseNum, 6);
            const currentStockBase =
              (targetObat.stok_saat_ini ?? 0) +
              (oldQtyMap.get(targetObat.id) ?? 0);
            const remainingStockAfter = roundQty(
              currentStockBase - previewDeductBase,
              6
            );
            const canKeepExisting =
              hasSpuitInResep && !value.some((r) => r.obat_id === targetObat.id);
            const currentStockText =
              effectiveVialMl > 0
                ? formatVialDanMl(
                    currentStockBase,
                    effectiveVialMl,
                    satuanKemasan
                  )
                : `${formatDecimalId(currentStockBase, 2)} ${satuanKemasan}`;

            return (
              <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                  {/* Header */}
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                        <Pill className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                        <span>
                          {isVialCandidate
                            ? 'Atur Dosis Suntik & Pilih Spuit'
                            : 'Pilih Spuit untuk Obat Injeksi'}
                        </span>
                      </h3>
                      <div className="mt-1 text-xs text-slate-700 dark:text-slate-200 font-semibold">
                        {targetObat.nama} {targetObat.kekuatan}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        Stok saat ini: {currentStockText}
                        {effectiveVialMl > 0 &&
                          ` · 1 ${satuanKemasan} = ${formatDecimalId(effectiveVialMl)} ml`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSpuitPickerState(null)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
                      title="Tutup"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Error banner */}
                  {spuitPickerState.errorMsg && (
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{spuitPickerState.errorMsg}</span>
                    </div>
                  )}

                  {/* Kapasitas Vial Satu Kali bila belum tersimpan di Master Obat */}
                  {needsOneTimeCapacity && (
                    <div
                      className={`p-3 rounded-lg border space-y-2 ${
                        parsedFromKekuatan > 0
                          ? 'bg-teal-50/60 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800'
                          : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          Isi Volume 1 {satuanKemasan} (ml){' '}
                          <span className="text-rose-500">*</span>
                        </label>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          Disimpan ke Master Obat
                        </span>
                      </div>
                      <div className="relative">
                        <input
                          type="number"
                          min="0.1"
                          step="0.1"
                          autoFocus={parsedFromKekuatan <= 0}
                          placeholder="Contoh: 10"
                          value={spuitPickerState.vialMlDraft}
                          onChange={(e) =>
                            setSpuitPickerState((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    vialMlDraft: e.target.value,
                                    errorMsg: null,
                                  }
                                : null
                            )
                          }
                          className="w-full px-3 py-2 pr-12 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums font-bold focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                        <span className="absolute right-3 top-2 text-xs text-slate-400">
                          ml
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {parsedFromKekuatan > 0
                          ? `Terdeteksi otomatis ${formatDecimalId(parsedFromKekuatan)} ml dari kekuatan "${targetObat.kekuatan}". Nilai ini akan disimpan otomatis ke Master Obat.`
                          : `Obat ${satuanKemasan} ini belum memiliki isi ml. Isi satu kali di sini agar selanjutnya langsung otomatis.`}
                      </p>
                    </div>
                  )}

                  {/* Input Dosis Suntik */}
                  {isVialCandidate && (
                    <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          Dosis yang Disuntikkan
                        </span>
                        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setSpuitPickerState((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      doseUnit: 'ml',
                                      doseDraft: '1',
                                      errorMsg: null,
                                    }
                                  : null
                              )
                            }
                            className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                              isMlMode
                                ? 'bg-teal-700 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            ml
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSpuitPickerState((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      doseUnit: 'kemasan',
                                      doseDraft: '1',
                                      errorMsg: null,
                                    }
                                  : null
                              )
                            }
                            className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                              !isMlMode
                                ? 'bg-teal-700 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {satuanKemasan}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex-1 flex items-center rounded-lg border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => {
                              const step = isMlMode ? 0.5 : 1;
                              const minVal = isMlMode ? 0.1 : 1;
                              const nextVal = isMlMode
                                ? roundQty(
                                    Math.max(minVal, parsedDoseNum - step),
                                    2
                                  )
                                : Math.max(1, Math.round(parsedDoseNum - step));
                              setSpuitPickerState((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      doseDraft: String(nextVal),
                                      errorMsg: null,
                                    }
                                  : null
                              );
                            }}
                            className="px-3 py-2 text-xs font-bold text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors whitespace-nowrap"
                          >
                            {isMlMode ? '-0,5' : '-1'}
                          </button>
                          <input
                            type="number"
                            min={isMlMode ? '0.1' : '1'}
                            step={isMlMode ? '0.1' : '1'}
                            autoFocus={
                              !needsOneTimeCapacity || parsedFromKekuatan > 0
                            }
                            value={spuitPickerState.doseDraft}
                            onChange={(e) =>
                              setSpuitPickerState((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      doseDraft: e.target.value,
                                      errorMsg: null,
                                    }
                                  : null
                              )
                            }
                            className="w-full px-2 py-2 text-sm text-center font-mono tabular-nums font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const step = isMlMode ? 0.5 : 1;
                              const nextVal = isMlMode
                                ? roundQty(parsedDoseNum + step, 2)
                                : Math.max(1, Math.round(parsedDoseNum + step));
                              setSpuitPickerState((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      doseDraft: String(nextVal),
                                      errorMsg: null,
                                    }
                                  : null
                              );
                            }}
                            className="px-3 py-2 text-xs font-bold text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors whitespace-nowrap"
                          >
                            {isMlMode ? '+0,5' : '+1'}
                          </button>
                        </div>
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 w-10 text-center shrink-0">
                          {isMlMode ? 'ml' : satuanKemasan}
                        </span>
                      </div>

                      {isMlMode && (
                        <div className="flex flex-wrap gap-1.5">
                          {[0.5, 1, 1.5, 2, 3, 5].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                setSpuitPickerState((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        doseDraft: String(preset),
                                        errorMsg: null,
                                      }
                                    : null
                                )
                              }
                              className={`px-2 py-1 text-[11px] font-mono tabular-nums font-semibold rounded-md border transition-colors whitespace-nowrap ${
                                Math.abs(parsedDoseNum - preset) < 1e-4
                                  ? 'bg-teal-700 text-white border-teal-700'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                              }`}
                            >
                              {formatDecimalId(preset)} ml
                            </button>
                          ))}
                        </div>
                      )}

                      {parsedDoseNum > 0 && effectiveVialMl > 0 && (
                        <div
                          className={`text-[11px] font-mono tabular-nums pt-1 border-t border-slate-200/80 dark:border-slate-800 ${
                            remainingStockAfter < -1e-6
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : remainingStockAfter <= 0
                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Potong {formatDecimalId(previewDeductBase, 4)}{' '}
                          {satuanKemasan} · Sisa stok:{' '}
                          {formatVialDanMl(
                            remainingStockAfter,
                            effectiveVialMl,
                            satuanKemasan
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pilihan Spuit */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Pilih Spuit Pendamping{' '}
                      <span className="text-rose-500">*</span>
                    </div>

                    {availableSpuitList.length === 0 ? (
                      <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 space-y-1">
                        <div className="font-semibold">
                          Belum ada item Spuit aktif di Master Obat.
                        </div>
                        <p>
                          Tambahkan Spuit (1 ml, 3 ml, 5 ml, 10 ml) melalui menu
                          Master Obat terlebih dahulu.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {availableSpuitList.every((sp) => {
                          const inResep =
                            value.find((r) => r.obat_id === sp.id)
                              ?.jumlah_diberikan ?? 0;
                          const eff =
                            (sp.stok_saat_ini ?? 0) +
                            (oldQtyMap.get(sp.id) ?? 0);
                          return eff - inResep <= 0;
                        }) && (
                          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              Stok seluruh ukuran Spuit sedang habis atau sudah
                              terpakai di resep ini. Tambah stok masuk di menu
                              Stok Obat bila diperlukan.
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2">
                          {canKeepExisting && (
                            <button
                              type="button"
                              onClick={() =>
                                setSpuitPickerState((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        selectedSpuitId: 'keep_existing',
                                        errorMsg: null,
                                      }
                                    : null
                                )
                              }
                              className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                                spuitPickerState.selectedSpuitId ===
                                'keep_existing'
                                  ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 ring-1 ring-teal-500'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                              }`}
                            >
                              <div>
                                <div className="text-xs font-bold text-teal-800 dark:text-teal-300">
                                  Pakai spuit yang sudah ada di resep
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  Tanpa menambah +1 spuit baru
                                </div>
                              </div>
                              {spuitPickerState.selectedSpuitId ===
                                'keep_existing' && (
                                <CheckCircle className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                              )}
                            </button>
                          )}

                          {availableSpuitList.map((spuit) => {
                            const inResepQty =
                              value.find((r) => r.obat_id === spuit.id)
                                ?.jumlah_diberikan ?? 0;
                            const effectiveStok =
                              (spuit.stok_saat_ini ?? 0) +
                              (oldQtyMap.get(spuit.id) ?? 0);
                            const remaining = effectiveStok - inResepQty;
                            const disabled = remaining <= 0;
                            const minStok = spuit.stok_minimum ?? 1;
                            const isSelected =
                              spuitPickerState.selectedSpuitId === spuit.id;

                            return (
                              <button
                                key={spuit.id}
                                type="button"
                                disabled={disabled}
                                onClick={() =>
                                  setSpuitPickerState((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          selectedSpuitId: spuit.id,
                                          errorMsg: null,
                                        }
                                      : null
                                  )
                                }
                                onDoubleClick={() => {
                                  if (!disabled)
                                    handleConfirmInjectionModal(spuit.id);
                                }}
                                className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                                  disabled
                                    ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 opacity-55 cursor-not-allowed'
                                    : isSelected
                                      ? 'bg-teal-50/70 dark:bg-teal-950/40 border-teal-600 dark:border-teal-500 ring-1 ring-teal-500 cursor-pointer'
                                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-teal-400 cursor-pointer'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                    <span>
                                      {spuit.nama} {spuit.kekuatan}
                                    </span>
                                    {isSelected && (
                                      <CheckCircle className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {inResepQty > 0
                                      ? `Sudah ada ${inResepQty} ${spuit.satuan_terkecil} di resep · +1 ${spuit.satuan_terkecil}`
                                      : `Tambahkan 1 ${spuit.satuan_terkecil} ke resep`}
                                  </div>
                                </div>
                                <div className="text-right shrink-0 font-mono tabular-nums">
                                  <span
                                    className={`text-xs font-semibold ${
                                      remaining <= 0
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : remaining <= minStok
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-teal-700 dark:text-teal-400'
                                    }`}
                                  >
                                    {remaining <= 0
                                      ? 'Habis'
                                      : `${remaining} ${spuit.satuan_terkecil}`}
                                  </span>
                                  <div className="text-[10px] text-slate-400">
                                    {remaining <= 0
                                      ? 'Tidak tersedia'
                                      : 'Tersedia'}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Footer */}
                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setSpuitPickerState(null)}
                      className="px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmInjectionModal()}
                      className="px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg shadow-xs transition-colors whitespace-nowrap"
                    >
                      {spuitPickerState.existingModeOnly
                        ? 'Simpan Dosis & Spuit'
                        : 'Tambahkan ke Resep'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
      </>
    );
  }
);

export default ResepObatPicker;
