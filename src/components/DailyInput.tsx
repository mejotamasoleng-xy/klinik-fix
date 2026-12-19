/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Calendar,
  User,
  Plus,
  AlertTriangle,
  RotateCcw,
  CheckCircle,
  Stethoscope,
  Trash2,
  Edit2,
  Printer,
  ChevronRight,
  Flame,
  Shield,
  X,
  FileText,
  Search,
  RefreshCw,
  Zap,
  Activity,
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import ResepObatPicker, {
  findMissingSpuitInResep,
  formatResepSummary as formatResepSummaryItems,
  type ResepObatPickerHandle,
} from './ResepObatPicker';
import { getBatchBadgeColor } from '../lib/batchBpjsUtils';
import {
  CalculatedKunjungan,
  KunjunganItem,
  MasterObatItem,
  ObservasiItem,
  ReferensiItem,
  ResepObatItem,
  WbpItem,
} from '../types';
import {
  calculateUsia,
  compareVisitsDesc,
  dateToInputFormat,
  formatJamWita,
  formatVisitDateTimeLabel,
  getObservasiStatusLabel,
  getTodayFormatted,
  getWitaTodayDate,
  hasObservasiLogContent,
  inputFormatToDate,
  parseDate,
  store,
  useStoreSync,
} from '../lib/storage';
import {
  convertResepQtyToBaseStock,
  formatDecimalId,
  formatVialDanMl,
  roundQty,
} from '../lib/pharmacyVialUtils';
import { TOP_QUICK_CHIPS } from '../data/initialData';
import { confirmDialog, showToast } from '../lib/feedback';
import {
  matchesPreparedTextQuery,
  normalizeSearchText,
  prepareSearchQuery,
  searchWbpList,
} from '../lib/patientSearch';

interface DailyInputProps {
  onOpenMedicalRecord: (wbp: WbpItem) => void;
  onRefreshData?: () => void;
}

export default function DailyInput({ onOpenMedicalRecord, onRefreshData }: DailyInputProps) {
  const storeVersion = useStoreSync();
  // Form fields
  const [tanggal, setTanggal] = useState<string>(getTodayFormatted());
  const [namaInput, setNamaInput] = useState<string>('');
  const [selectedWbp, setSelectedWbp] = useState<WbpItem | null>(null);
  const [keluhan1, setKeluhan1] = useState<string>('');
  const [keluhan2, setKeluhan2] = useState<string>('');
  const [keluhan3, setKeluhan3] = useState<string>('');
  const [kamar, setKamar] = useState<string>('');
  const [terapi, setTerapi] = useState<string>('');
  const [terapiManualTouched, setTerapiManualTouched] = useState<boolean>(false);
  const [resepItems, setResepItems] = useState<ResepObatItem[]>([]);
  // Observation trigger fields
  const [masukObservasi, setMasukObservasi] = useState<boolean>(false);
  const [obsAlasan, setObsAlasan] = useState<string>('');
  const [obsTd, setObsTd] = useState<string>('');
  const [obsSuhu, setObsSuhu] = useState<string>('');
  const [obsNadi, setObsNadi] = useState<string>('');
  const [obsRr, setObsRr] = useState<string>('');
  const [obsSpo2, setObsSpo2] = useState<string>('');
  const [obsCatatanAwal, setObsCatatanAwal] = useState<string>('');

  // UI States
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState<number>(0);
  const [editingVisitId, setEditingVisitId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [activeComplaintDropdown, setActiveComplaintDropdown] = useState<1 | 2 | 3 | null>(null);
  const [showQuickChips, setShowQuickChips] = useState<boolean>(false);
  const [undoItem, setUndoItem] = useState<{ id: string; action: 'save' | 'delete' | 'pakai_klinik'; data?: KunjunganItem } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // New Complaint modal state (Inline Referensi Adder)
  const [inlineRefModal, setInlineRefModal] = useState<{ open: boolean; targetSlot: 1 | 2 | 3; initialQuery: string }>({
    open: false,
    targetSlot: 1,
    initialQuery: '',
  });
  const [newKeluhanName, setNewKeluhanName] = useState('');
  const [newMasukPenyakit, setNewMasukPenyakit] = useState('');
  const [newKodeIcd10, setNewKodeIcd10] = useState('');
  const [newNamaIcd10, setNewNamaIcd10] = useState('');
  const [newJenis, setNewJenis] = useState<'Menular' | 'Tidak Menular'>('Tidak Menular');
  const [inlineRefError, setInlineRefError] = useState<string | null>(null);

  // Table filter state
  const [tableFilterDate, setTableFilterDate] = useState<string>(getTodayFormatted());
  const [tableSearch, setTableSearch] = useState<string>('');
  const [tableStatusFilter, setTableStatusFilter] = useState<'all' | 'menular' | 'attention' | 'resep'>('all');

  // Refs for keyboard navigation
  const namaInputRef = useRef<HTMLInputElement>(null);
  const keluhan1InputRef = useRef<HTMLInputElement>(null);
  const terapiInputRef = useRef<HTMLInputElement>(null);
  const resepPickerRef = useRef<ResepObatPickerHandle>(null);

  // Data cache
  const [allKunjungan, setAllKunjungan] = useState<CalculatedKunjungan[]>([]);
  const [referensiList, setReferensiList] = useState<ReferensiItem[]>([]);
  const [wbpList, setWbpList] = useState<WbpItem[]>([]);
  const [masterObatList, setMasterObatList] = useState<MasterObatItem[]>([]);
  const [allResepList, setAllResepList] = useState<ResepObatItem[]>([]);
  const [observasiList, setObservasiList] = useState<ObservasiItem[]>([]);
  const [pengaturan, setPengaturan] = useState(store.getPengaturan());

  const reloadData = () => {
    setAllKunjungan(store.getCalculatedKunjungan(false));
    setReferensiList(store.getReferensi());
    setWbpList(store.getWbpList());
    setMasterObatList(store.getMasterObatList(false));
    setAllResepList(store.getResepObatList());
    setObservasiList(store.getObservasiList(false));
    setPengaturan(store.getPengaturan());
  };

  useEffect(() => {
    reloadData();
  }, [storeVersion]);

  const [showAllLimit, setShowAllLimit] = useState<number>(100);

  useEffect(() => {
    setShowAllLimit(100);
  }, [tableFilterDate, tableSearch, tableStatusFilter]);

  const masterObatMap = useMemo(() => {
    const map = new Map<string, MasterObatItem>();
    for (let i = 0; i < masterObatList.length; i++) {
      map.set(masterObatList[i].id, masterObatList[i]);
    }
    return map;
  }, [masterObatList]);

  const resepByKunjunganId = useMemo(() => {
    const map = new Map<string, ResepObatItem[]>();
    allResepList.forEach((r) => {
      if (!r.kunjungan_id) return;
      if (!map.has(r.kunjungan_id)) map.set(r.kunjungan_id, []);
      map.get(r.kunjungan_id)!.push(r);
    });
    return map;
  }, [allResepList]);

  const observasiByKunjunganId = useMemo(() => {
    const map = new Map<string, ObservasiItem>();
    observasiList.forEach((o) => {
      if (o.kunjungan_id && !map.has(o.kunjungan_id)) {
        map.set(o.kunjungan_id, o);
      }
    });
    return map;
  }, [observasiList]);

  const existingActiveObservasi = useMemo(() => {
    if (!selectedWbp && !namaInput.trim()) return undefined;
    return store.getActiveObservasiForPatient({
      wbpId: selectedWbp?.id,
      nik: selectedWbp?.nik,
      nama: selectedWbp ? selectedWbp.nama : namaInput,
    });
  }, [selectedWbp, namaInput, storeVersion]);

  const editingVisitObservasi = useMemo(
    () => (editingVisitId ? observasiByKunjunganId.get(editingVisitId) : undefined),
    [editingVisitId, observasiByKunjunganId]
  );

  const otherActiveObservasi = useMemo(() => {
    if (!existingActiveObservasi) return undefined;
    if (editingVisitObservasi && existingActiveObservasi.id === editingVisitObservasi.id) {
      return undefined;
    }
    return existingActiveObservasi;
  }, [existingActiveObservasi, editingVisitObservasi]);

  const editingOldQtyByObat = useMemo(() => {
    const map = new Map<string, number>();
    if (!editingVisitId) return map;
    const oldItems = resepByKunjunganId.get(editingVisitId) || [];
    for (const r of oldItems) {
      if (r.potong_stok === false) continue;
      const obat = masterObatMap.get(r.obat_id);
      const baseQty = convertResepQtyToBaseStock({
        jumlahDiberikan: r.jumlah_diberikan || 0,
        satuanPemberian: r.satuan_pemberian,
        potongStok: r.potong_stok,
        isiPerVialMl: r.isi_per_vial_ml ?? obat?.isi_per_vial_ml ?? 0,
        satuanTerkecil: r.satuan_terkecil ?? obat?.satuan_terkecil,
      });
      map.set(r.obat_id, roundQty((map.get(r.obat_id) ?? 0) + baseQty, 6));
    }
    return map;
  }, [editingVisitId, resepByKunjunganId, masterObatMap]);

  const formatResepSummary = (items: ResepObatItem[]): string =>
    formatResepSummaryItems(items, masterObatMap);

  const syncTerapiFromResep = (items: ResepObatItem[], force = false) => {
    if (!force && terapiManualTouched) return;
    setTerapi(formatResepSummary(items));
  };



  // Pre-indexed visit lookups & searchable text (built once per allKunjungan change, never per keystroke)
  const visitCheckIndex = useMemo(() => {
    const byWbpId = new Map<string, { id: string; tanggal: string; timeMs: number }[]>();
    const byCleanName = new Map<string, { id: string; tanggal: string; timeMs: number }[]>();
    const createdMsByVisitId = new Map<string, number>();
    const searchTextByVisitId = new Map<string, string>();

    for (let i = 0; i < allKunjungan.length; i++) {
      const k = allKunjungan[i];
      const visitDate = parseDate(k.tanggal);
      const timeMs = visitDate ? visitDate.getTime() : 0;
      const entry = { id: k.id, tanggal: k.tanggal, timeMs };

      if (k.wbp_id) {
        let arr = byWbpId.get(k.wbp_id);
        if (!arr) {
          arr = [];
          byWbpId.set(k.wbp_id, arr);
        }
        arr.push(entry);
      }

      const cleanName = normalizeSearchText(k.nama);
      if (cleanName) {
        let arr = byCleanName.get(cleanName);
        if (!arr) {
          arr = [];
          byCleanName.set(cleanName, arr);
        }
        arr.push(entry);
      }

      createdMsByVisitId.set(k.id, k.dibuat_pada ? Date.parse(k.dibuat_pada) || 0 : 0);
      searchTextByVisitId.set(
        k.id,
        normalizeSearchText(
          [
            k.nama,
            k.nik,
            k.kamar,
            k.wbp?.blok,
            k.wbp?.no_reg_instansi,
            k.keluhan1,
            k.keluhan2,
            k.keluhan3,
            k.penyakit1,
            k.penyakit2,
            k.penyakit3,
            k.icd10_1,
            k.icd10_2,
            k.icd10_3,
            k.terapi,
            k.jam_kunjungan,
          ]
            .filter(Boolean)
            .join(' ')
        )
      );
    }

    return {
      byWbpId,
      byCleanName,
      createdMsByVisitId,
      searchTextByVisitId,
    };
  }, [allKunjungan]);

  const wbpByNormName = useMemo(() => {
    const map = new Map<string, WbpItem>();
    for (let i = 0; i < wbpList.length; i++) {
      const key = normalizeSearchText(wbpList[i].nama);
      if (key && !map.has(key)) {
        map.set(key, wbpList[i]);
      }
    }
    return map;
  }, [wbpList]);

  // Filter today's or selected date's visits (uses pre-indexed search text & pre-parsed timestamps)
  const baseFilteredVisits = useMemo(() => {
    const pq = prepareSearchQuery(tableSearch);
    const hasQuery = Boolean(pq.norm);

    return allKunjungan
      .filter((k) => {
        if (tableFilterDate && k.tanggal !== tableFilterDate) return false;
        if (!hasQuery) return true;
        const haystack = visitCheckIndex.searchTextByVisitId.get(k.id) || '';
        return matchesPreparedTextQuery(haystack, pq);
      })
      .sort(compareVisitsDesc);
  }, [allKunjungan, visitCheckIndex, tableFilterDate, tableSearch]);

  const tableSummaryCounts = useMemo(() => {
    let menular = 0;
    let attention = 0;
    let resep = 0;
    for (let i = 0; i < baseFilteredVisits.length; i++) {
      const k = baseFilteredVisits[i];
      if (k.jenis1 === 'Menular' || k.jenis2 === 'Menular' || k.jenis3 === 'Menular') {
        menular += 1;
      }
      const hasUnmapped =
        (Boolean(k.keluhan1) && k.penyakit1 === 'CEK REFERENSI') ||
        (Boolean(k.keluhan2) && k.penyakit2 === 'CEK REFERENSI') ||
        (Boolean(k.keluhan3) && k.penyakit3 === 'CEK REFERENSI');
      if (k.is_duplicate || k.is_frequent || k.status_wbp === 'TIDAK DITEMUKAN' || hasUnmapped) {
        attention += 1;
      }
      if ((resepByKunjunganId.get(k.id)?.length || 0) > 0 || Boolean(k.terapi?.trim())) {
        resep += 1;
      }
    }
    return {
      total: baseFilteredVisits.length,
      menular,
      attention,
      resep,
    };
  }, [baseFilteredVisits, resepByKunjunganId]);

  const filteredVisits = useMemo(() => {
    if (tableStatusFilter === 'all') return baseFilteredVisits;
    return baseFilteredVisits.filter((k) => {
      if (tableStatusFilter === 'menular') {
        return k.jenis1 === 'Menular' || k.jenis2 === 'Menular' || k.jenis3 === 'Menular';
      }
      if (tableStatusFilter === 'attention') {
        const hasUnmapped =
          (Boolean(k.keluhan1) && k.penyakit1 === 'CEK REFERENSI') ||
          (Boolean(k.keluhan2) && k.penyakit2 === 'CEK REFERENSI') ||
          (Boolean(k.keluhan3) && k.penyakit3 === 'CEK REFERENSI');
        return k.is_duplicate || k.is_frequent || k.status_wbp === 'TIDAK DITEMUKAN' || hasUnmapped;
      }
      if (tableStatusFilter === 'resep') {
        return (resepByKunjunganId.get(k.id)?.length || 0) > 0 || Boolean(k.terapi?.trim());
      }
      return true;
    });
  }, [baseFilteredVisits, tableStatusFilter, resepByKunjunganId]);

  const displayedVisits = useMemo(() => {
    if (tableFilterDate) return filteredVisits;
    return filteredVisits.slice(0, showAllLimit);
  }, [filteredVisits, tableFilterDate, showAllLimit]);

  // Ranked patient autocomplete suggestions (memoized with pre-indexed WeakMap)
  const searchSuggestions = useMemo(() => {
    if (!namaInput.trim()) return [];
    return searchWbpList(wbpList, namaInput, { limit: 12 });
  }, [wbpList, namaInput]);

  useEffect(() => {
    setActiveSuggestionIdx(0);
  }, [namaInput, wbpList]);

  // Handle typing name
  const handleNamaChange = (val: string) => {
    setNamaInput(val);
    setActiveSuggestionIdx(0);
    if (!val.trim()) {
      setSelectedWbp(null);
      setShowSuggestions(false);
      return;
    }
    if (selectedWbp && val.trim() !== selectedWbp.nama.trim()) {
      setSelectedWbp(null);
    }
    setShowSuggestions(true);
  };

  const handleSelectWbp = (w: WbpItem) => {
    setSelectedWbp(w);
    setNamaInput(w.nama);
    setShowSuggestions(false);
    setActiveSuggestionIdx(0);
    // Autofill Room with current room
    setKamar(w.kamar || w.kamar_sidb || '');
    // Focus to complaint
    setTimeout(() => {
      keluhan1InputRef.current?.focus();
    }, 100);
  };

  // Pre-save validations (O(1) lookup via visitCheckIndex instead of scanning all visits per keystroke)
  const isDuplicateWarning = useMemo(() => {
    if (!selectedWbp && !namaInput.trim()) return false;
    const cleanName = normalizeSearchText(namaInput);
    const idCandidates = selectedWbp ? visitCheckIndex.byWbpId.get(selectedWbp.id) || [] : [];
    for (let i = 0; i < idCandidates.length; i++) {
      if (idCandidates[i].tanggal === tanggal && idCandidates[i].id !== editingVisitId) {
        return true;
      }
    }
    const nameCandidates = cleanName ? visitCheckIndex.byCleanName.get(cleanName) || [] : [];
    for (let i = 0; i < nameCandidates.length; i++) {
      if (nameCandidates[i].tanggal === tanggal && nameCandidates[i].id !== editingVisitId) {
        return true;
      }
    }
    return false;
  }, [visitCheckIndex, tanggal, editingVisitId, selectedWbp, namaInput]);

  const frequentWarning = useMemo(() => {
    const cleanName = normalizeSearchText(namaInput);
    const patient = selectedWbp || (cleanName ? wbpByNormName.get(cleanName) : undefined);
    if (!patient) return null;
    const patientCleanName = normalizeSearchText(patient.nama);
    const targetDate = parseDate(tanggal) || getWitaTodayDate();
    const targetMs = targetDate.getTime();
    const limitDays = pengaturan.periode_sering_hari || 7;
    const limitCount = pengaturan.batas_sering_berobat_kali || 7;
    const windowStart = targetMs - limitDays * 24 * 60 * 60 * 1000;

    const seenVisitIds = new Set<string>();
    const idCandidates = visitCheckIndex.byWbpId.get(patient.id) || [];
    const nameCandidates = patientCleanName ? visitCheckIndex.byCleanName.get(patientCleanName) || [] : [];

    let count = 0;
    const checkCandidateList = (list: { id: string; tanggal: string; timeMs: number }[]) => {
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        if (entry.id === editingVisitId || seenVisitIds.has(entry.id)) continue;
        seenVisitIds.add(entry.id);
        if (entry.timeMs >= windowStart && entry.timeMs <= targetMs) {
          count += 1;
        }
      }
    };

    checkCandidateList(idCandidates);
    checkCandidateList(nameCandidates);

    if (count >= limitCount) {
      return { count, days: limitDays };
    }
    return null;
  }, [visitCheckIndex, wbpByNormName, tanggal, editingVisitId, selectedWbp, namaInput, pengaturan]);

  // Check if any selected complaint is Contagious (Menular)
  const contagiousAlert = useMemo(() => {
    const complaints = [keluhan1, keluhan2, keluhan3].filter(Boolean);
    const contagiousFound: string[] = [];
    complaints.forEach((c) => {
      const resolved = store.resolveComplaint(c);
      if (resolved.jenis === 'Menular') {
        contagiousFound.push(`${c} (${resolved.penyakit})`);
      }
    });
    return contagiousFound.length > 0 ? contagiousFound : null;
  }, [keluhan1, keluhan2, keluhan3, storeVersion]);

  // Handle Quick Chips
  const handleQuickChip = (chip: string) => {
    if (!keluhan1) {
      setKeluhan1(chip);
    } else if (!keluhan2) {
      setKeluhan2(chip);
    } else if (!keluhan3) {
      setKeluhan3(chip);
    } else {
      setKeluhan1(chip);
    }
  };

  // Submit visit
  const handleSaveVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!namaInput.trim()) {
      showToast('Nama pasien wajib diisi.', 'warning');
      namaInputRef.current?.focus();
      return;
    }
    if (!keluhan1.trim()) {
      showToast('Keluhan 1 wajib diisi.', 'warning');
      keluhan1InputRef.current?.focus();
      return;
    }

    const validResep = resepItems.filter((r) => r.obat_id && Number(r.jumlah_diberikan) > 0);
    const missingSpuitObat = findMissingSpuitInResep(validResep, masterObatMap);
    if (missingSpuitObat) {
      showToast('Obat injeksi wajib disertai Spuit yang tersedia. Silakan pilih Spuit terlebih dahulu.', 'warning');
      resepPickerRef.current?.openInjectionModal(missingSpuitObat, true);
      return;
    }

    if (editingVisitId && editingVisitObservasi && !masukObservasi) {
      const obsLogsCount = store.getObservasiLogsByObservasiId(editingVisitObservasi.id).length;
      const confirmedUnlink = await confirmDialog({
        title: 'Hapus Sesi Observasi Terkait?',
        message: `Centang Masuk Observasi dilepas untuk kunjungan ${namaInput.trim()}. Jika disimpan, sesi observasi (${getObservasiStatusLabel(editingVisitObservasi)})${obsLogsCount > 0 ? ` beserta ${obsLogsCount} catatan pemantauan & pemakaian obatnya` : ''} akan dihapus dan seluruh stok obat terkait akan dikembalikan. Lanjutkan simpan perubahan?`,
        confirmLabel: 'Ya, Simpan & Hapus Observasi',
        tone: 'danger',
      });
      if (!confirmedUnlink) {
        return;
      }
    }

    setSaveStatus('saving');

    const wbpIdToSave = selectedWbp ? selectedWbp.id : '';
    const finalTerapi = terapi.trim() || formatResepSummary(validResep);
    const patientNamaFinal = selectedWbp ? selectedWbp.nama : namaInput.trim();
    const resolvedK1 = store.resolveComplaint(keluhan1.trim());
    const diagnosaAwal =
      resolvedK1.penyakit && resolvedK1.penyakit !== 'CEK REFERENSI' ? resolvedK1.penyakit : '';

    const buildObservasiInitialLog = () => {
      const candidate = {
        tekanan_darah: obsTd.trim() || undefined,
        suhu: obsSuhu.trim() || undefined,
        nadi: obsNadi.trim() || undefined,
        pernapasan: obsRr.trim() || undefined,
        spo2: obsSpo2.trim() || undefined,
        keluhan: [keluhan1, keluhan2, keluhan3]
          .map((s) => s.trim())
          .filter(Boolean)
          .join(', '),
        perkembangan: obsCatatanAwal.trim() || undefined,
      };
      const hasVitalsOrNote =
        Boolean(obsTd.trim() || obsSuhu.trim() || obsNadi.trim() || obsRr.trim() || obsSpo2.trim() || obsCatatanAwal.trim());
      return hasVitalsOrNote && hasObservasiLogContent(candidate) ? candidate : undefined;
    };

    if (editingVisitId) {
      const updated = store.updateKunjungan(editingVisitId, {
        tanggal,
        wbp_id: wbpIdToSave,
        nama: patientNamaFinal,
        nik: selectedWbp ? (selectedWbp.nik || '') : '',
        keluhan1: keluhan1.trim(),
        keluhan2: keluhan2.trim(),
        keluhan3: keluhan3.trim(),
        kamar: kamar.trim(),
        terapi: finalTerapi,
      });
      if (updated) {
        store.saveResepForKunjungan(editingVisitId, validResep);
        let obsStartedMsg = '';
        if (editingVisitObservasi && !masukObservasi) {
          store.deleteObservasi(editingVisitObservasi.id);
          obsStartedMsg = ' Sesi observasi terkait dihapus dan stok obat dipulihkan.';
        } else if (masukObservasi && !otherActiveObservasi && !editingVisitObservasi) {
          try {
            store.startObservasi(
              {
                wbp_id: wbpIdToSave || undefined,
                kunjungan_id: editingVisitId,
                nama: patientNamaFinal,
                nik: selectedWbp?.nik || updated.nik,
                kamar: kamar.trim(),
                tanggal_mulai: tanggal,
                jam_mulai: updated.jam_kunjungan,
                alasan_observasi: obsAlasan.trim() || diagnosaAwal || keluhan1.trim(),
                diagnosa_awal: diagnosaAwal,
              },
              buildObservasiInitialLog()
            );
            obsStartedMsg = ' Pasien dimasukkan ke Ruang Observasi.';
          } catch (obsErr: any) {
            showToast(obsErr?.message || 'Gagal memulai observasi pasien.', 'warning');
          }
        }
        setToastMessage(`Kunjungan pasien ${namaInput} berhasil diperbarui.${obsStartedMsg}`);
        setEditingVisitId(null);
      }
    } else {
      const liveWbpForRoom = selectedWbp ? store.getWbpById(selectedWbp.id) || selectedWbp : null;
      const roomSnapshot = liveWbpForRoom
        ? String(liveWbpForRoom.kamar || liveWbpForRoom.kamar_sidb || '').trim()
        : '';

      const saved = store.addKunjungan({
        tanggal,
        wbp_id: wbpIdToSave,
        nama: patientNamaFinal,
        keluhan1: keluhan1.trim(),
        keluhan2: keluhan2.trim(),
        keluhan3: keluhan3.trim(),
        kamar: roomSnapshot,
        terapi: finalTerapi,
      });

      if (validResep.length > 0) {
        store.saveResepForKunjungan(saved.id, validResep);
      }

      let obsStartedMsg = '';
      if (masukObservasi) {
        if (existingActiveObservasi) {
          showToast(
            `Pasien ${patientNamaFinal} sudah aktif di Ruang Observasi (${existingActiveObservasi.alasan_observasi}).`,
            'warning'
          );
        } else {
          try {
            store.startObservasi(
              {
                wbp_id: wbpIdToSave || undefined,
                kunjungan_id: saved.id,
                nama: saved.nama,
                nik: selectedWbp?.nik || saved.nik,
                kamar: roomSnapshot,
                tanggal_mulai: tanggal,
                jam_mulai: saved.jam_kunjungan,
                alasan_observasi: obsAlasan.trim() || diagnosaAwal || keluhan1.trim(),
                diagnosa_awal: diagnosaAwal,
              },
              buildObservasiInitialLog()
            );
            obsStartedMsg = ' · Masuk Ruang Observasi';
          } catch (obsErr: any) {
            showToast(obsErr?.message || 'Gagal memulai observasi pasien.', 'warning');
          }
        }
      }

      setUndoItem({ id: saved.id, action: 'save' });
      const savedJam = formatJamWita(saved.jam_kunjungan);
      setToastMessage(
        savedJam
          ? `Kunjungan ${saved.nama} tersimpan (${savedJam})${obsStartedMsg}.`
          : `Kunjungan ${saved.nama} tersimpan${obsStartedMsg}.`
      );
    }

    if (validResep.length > 0) {
      const lowAlerts: string[] = [];
      for (const item of validResep) {
        if (item.potong_stok === false) continue;
        const latestObat = store.getMasterObatById(item.obat_id);
        if (!latestObat) continue;
        const sisa = latestObat.stok_saat_ini ?? 0;
        const min = latestObat.stok_minimum ?? 10;
        const sisaText =
          (latestObat.isi_per_vial_ml ?? 0) > 0
            ? formatVialDanMl(sisa, latestObat.isi_per_vial_ml!, latestObat.satuan_terkecil)
            : `${formatDecimalId(sisa, 2)} ${latestObat.satuan_terkecil}`;
        if (sisa <= 0) {
          lowAlerts.push(`${latestObat.nama} (habis/minus: ${sisaText})`);
        } else if (sisa <= min) {
          lowAlerts.push(`${latestObat.nama} (sisa ${sisaText})`);
        }
      }
      if (lowAlerts.length > 0) {
        showToast(
          `Peringatan stok menipis/habis setelah resep: ${lowAlerts.slice(0, 3).join(', ')}${
            lowAlerts.length > 3 ? ` (+${lowAlerts.length - 3} lainnya)` : ''
          }`,
          'warning'
        );
      }
    }

    // Reset Form & Return focus to name
    setNamaInput('');
    setSelectedWbp(null);
    setKeluhan1('');
    setKeluhan2('');
    setKeluhan3('');
    setKamar('');
    setTerapi('');
    setTerapiManualTouched(false);
    setResepItems([]);
    setMasukObservasi(false);
    setObsAlasan('');
    setObsTd('');
    setObsSuhu('');
    setObsNadi('');
    setObsRr('');
    setObsSpo2('');
    setObsCatatanAwal('');
    setSaveStatus('saved');
    reloadData();
    onRefreshData?.();

    setTimeout(() => {
      namaInputRef.current?.focus();
      setSaveStatus('idle');
    }, 200);
  };

  const handleEditVisit = (visit: CalculatedKunjungan) => {
    setEditingVisitId(visit.id);
    setTanggal(visit.tanggal);
    setNamaInput(visit.nama);
    const matched = wbpList.find((w) => w.id === visit.wbp_id || w.nama.toLowerCase() === visit.nama.toLowerCase());
    setSelectedWbp(matched || null);
    setKeluhan1(visit.keluhan1 || '');
    setKeluhan2(visit.keluhan2 || '');
    setKeluhan3(visit.keluhan3 || '');
    setKamar(visit.kamar || '');
    setTerapi(visit.terapi || '');
    const existingResep = store.getResepByKunjunganId(visit.id);
    setResepItems(existingResep);
    const generated = formatResepSummary(existingResep);
    setTerapiManualTouched(Boolean(visit.terapi && visit.terapi.trim() !== generated.trim()));
    const linkedObs = observasiByKunjunganId.get(visit.id) || store.getObservasiByKunjunganId(visit.id, false);
    setMasukObservasi(Boolean(linkedObs));
    setObsAlasan(linkedObs?.alasan_observasi || '');
    setObsTd('');
    setObsSuhu('');
    setObsNadi('');
    setObsRr('');
    setObsSpo2('');
    setObsCatatanAwal('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    namaInputRef.current?.focus();
  };

  const handleDeleteVisit = async (visit: CalculatedKunjungan) => {
    const linkedObs = observasiByKunjunganId.get(visit.id) || store.getObservasiByKunjunganId(visit.id, false);
    const visitResep = resepByKunjunganId.get(visit.id) || [];
    const obsLogsCount = linkedObs ? store.getObservasiLogsByObservasiId(linkedObs.id).length : 0;

    let message = `Hapus kunjungan pasien ${visit.nama} pada tanggal ${visit.tanggal}? Data masih dapat dipulihkan dari Kotak Sampah.`;
    if (linkedObs) {
      message = `Hapus kunjungan pasien ${visit.nama} (${visit.tanggal})? Kunjungan ini terhubung dengan sesi Observasi (${getObservasiStatusLabel(linkedObs)})${obsLogsCount > 0 ? ` dengan ${obsLogsCount} catatan pemantauan` : ''}. Jika dihapus, sesi observasi ikut terhapus (dipindah ke Kotak Sampah) dan seluruh pemakaian obat di kunjungan maupun observasi akan dipulihkan stoknya otomatis.`;
    } else if (visitResep.length > 0) {
      message = `Hapus kunjungan pasien ${visit.nama} pada tanggal ${visit.tanggal}? Pemakaian ${visitResep.length} item obat pada resep ini akan dikembalikan ke stok gudang otomatis (masih dapat dipulihkan dari Kotak Sampah).`;
    }

    const ok = await confirmDialog({
      title: linkedObs ? 'Hapus Kunjungan & Sesi Observasi' : 'Hapus Kunjungan Pasien',
      message,
      confirmLabel: linkedObs ? 'Hapus Kunjungan & Observasi' : 'Hapus',
      tone: 'danger',
    });
    if (ok) {
      store.softDeleteKunjungan(visit.id);
      setUndoItem({ id: visit.id, action: 'delete' });
      setToastMessage(
        linkedObs
          ? `Kunjungan & sesi observasi ${visit.nama} dihapus (stok obat dipulihkan).`
          : `Kunjungan ${visit.nama} dihapus.`
      );
      reloadData();
      onRefreshData?.();
    }
  };

  const handleUndo = async () => {
    if (!undoItem) return;
    if (undoItem.action === 'save') {
      store.permanentDeleteKunjungan(undoItem.id);
      setToastMessage('Penyimpanan kunjungan berhasil dibatalkan.');
    } else if (undoItem.action === 'delete') {
      store.restoreKunjungan(undoItem.id);
      setToastMessage('Kunjungan berhasil dipulihkan kembali.');
    } else if (undoItem.action === 'pakai_klinik') {
      try {
        await store.batalStokMasuk(undoItem.id);
        setToastMessage('Pemakaian 1 kemasan di klinik dibatalkan, saldo stok dikembalikan.');
      } catch (err: any) {
        showToast(err?.message || 'Gagal membatalkan pemakaian kemasan klinik.', 'error');
        return;
      }
    }
    setUndoItem(null);
    reloadData();
    onRefreshData?.();
  };

  // Open inline modal to add complaint to referensi
  const handleOpenInlineRef = (slot: 1 | 2 | 3, query: string) => {
    setInlineRefModal({ open: true, targetSlot: slot, initialQuery: query });
    setNewKeluhanName(query);
    setNewMasukPenyakit(query);
    setNewKodeIcd10('');
    setNewNamaIcd10('');
    setNewJenis('Tidak Menular');
    setInlineRefError(null);
  };

  const handleSaveInlineRef = (e: React.FormEvent) => {
    e.preventDefault();
    setInlineRefError(null);
    const cleanKeluhan = newKeluhanName.trim();
    const cleanPenyakit = newMasukPenyakit.trim();
    if (!cleanKeluhan || !cleanPenyakit) {
      setInlineRefError('Nama keluhan dan penyakit wajib diisi.');
      return;
    }

    const existing = referensiList.find(
      (r) => r.keluhan.trim().toLowerCase() === cleanKeluhan.toLowerCase()
    );
    if (existing) {
      if (inlineRefModal.targetSlot === 1) setKeluhan1(existing.keluhan);
      if (inlineRefModal.targetSlot === 2) setKeluhan2(existing.keluhan);
      if (inlineRefModal.targetSlot === 3) setKeluhan3(existing.keluhan);
      setInlineRefModal({ open: false, targetSlot: 1, initialQuery: '' });
      setToastMessage(
        `Keluhan "${existing.keluhan}" sudah terdaftar (${existing.masuk_penyakit} / ${existing.kode_icd10 || '-'}).`
      );
      return;
    }

    try {
      const added = store.addReferensi({
        keluhan: cleanKeluhan,
        masuk_penyakit: cleanPenyakit,
        kode_icd10: newKodeIcd10.trim() || 'R69',
        nama_icd10: newNamaIcd10.trim() || cleanPenyakit,
        jenis: newJenis,
      });

      if (inlineRefModal.targetSlot === 1) setKeluhan1(added.keluhan);
      if (inlineRefModal.targetSlot === 2) setKeluhan2(added.keluhan);
      if (inlineRefModal.targetSlot === 3) setKeluhan3(added.keluhan);

      setInlineRefModal({ open: false, targetSlot: 1, initialQuery: '' });
      reloadData();
    } catch (err: any) {
      setInlineRefError(err?.message || 'Gagal menambahkan referensi keluhan.');
    }
  };

  // Selected Patient Clinical Record preview (memoized so typing complaints/therapy doesn't recompute)
  const patientMedicalSummary = useMemo(
    () => (selectedWbp ? store.getPatientMedicalRecord(selectedWbp.id) : null),
    [selectedWbp, storeVersion]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pelayanan Klinis"
        title="Input Harian Pelayanan Medis"
        description="Catat kunjungan pasien, keluhan dengan pemetaan ICD-10 otomatis, serta resep obat harian."
        meta={
          <>
            <span>Tanggal aktif {tanggal}</span>
            <span> · </span>
            <span className="font-mono">{tableSummaryCounts.total} kunjungan tercatat</span>
          </>
        }
      />

      {/* Toast Notification with Undo */}
      {toastMessage && (
        <div className="fixed top-20 right-4 z-50 bg-slate-900 text-white px-4 py-3 rounded-lg shadow-xl border border-slate-700 flex items-center gap-3 animate-in fade-in duration-200">
          <CheckCircle className="w-4 h-4 text-teal-400 shrink-0" />
          <span className="text-xs">{toastMessage}</span>
          {undoItem && (
            <button
              type="button"
              onClick={() => void handleUndo()}
              className="ml-2 px-2 py-1 bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold rounded flex items-center gap-1 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Urungkan</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white ml-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Grid: Form on Left, Medical Record on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Form & Quick Chips */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                  {editingVisitId ? 'Ubah Data Kunjungan Pasien' : '1. Identitas Pasien & Tanggal Layanan'}
                </h2>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Gunakan Tab / Enter untuk navigasi cepat
              </span>
            </div>

            {/* LIVE PRE-SAVE WARNINGS */}
            <div className="space-y-2 mb-4">
              {isDuplicateWarning && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/80 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    <strong>Peringatan DUPLIKAT:</strong> Pasien ini sudah tercatat berkunjung pada tanggal {tanggal}.
                  </span>
                </div>
              )}

              {frequentWarning && (
                <div className="p-3 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-300 dark:border-purple-800/80 text-purple-900 dark:text-purple-200 text-xs flex items-center gap-2 font-medium">
                  <Flame className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                  <span>
                    <strong>Peringatan SERING BEROBAT:</strong> Pasien sudah berobat {frequentWarning.count} kali dalam{' '}
                    {frequentWarning.days} hari terakhir.
                  </span>
                </div>
              )}

              {contagiousAlert && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800/80 text-rose-900 dark:text-rose-200 text-xs flex items-center gap-2 font-medium">
                  <Shield className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>
                    <strong>Penyakit Menular Terdeteksi:</strong> {contagiousAlert.join(', ')}. Periksa kebersihan dan
                    kondisi kamar/blok sekitar ({selectedWbp?.blok || '-'}, Kamar {kamar || selectedWbp?.kamar || '-'}).
                  </span>
                </div>
              )}
            </div>

            {/* Form */}
            <form onSubmit={(e) => { void handleSaveVisit(e); }} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Tanggal */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Layanan
                  </label>
                  <div className="relative">
                    <input
                      type="date"
                      value={dateToInputFormat(tanggal)}
                      onChange={(e) => setTanggal(inputFormatToDate(e.target.value))}
                      required
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                {/* Nama Pasien (Search-as-you-type) */}
                <div className="sm:col-span-2 relative">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                    <span>Nama Pasien (WBP) *</span>
                    {selectedWbp && (
                      <span className="text-[11px] font-normal text-teal-600 dark:text-teal-400">
                        {selectedWbp.kategori} · Usia {calculateUsia(selectedWbp.tanggal_lahir)} thn
                      </span>
                    )}
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      ref={namaInputRef}
                      type="text"
                      required
                      value={namaInput}
                      onChange={(e) => handleNamaChange(e.target.value)}
                      onFocus={() => namaInput.trim() && !selectedWbp && setShowSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                      onKeyDown={(e) => {
                        if (!showSuggestions || searchSuggestions.length === 0) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setActiveSuggestionIdx((prev) => (prev + 1) % searchSuggestions.length);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setActiveSuggestionIdx((prev) =>
                            prev <= 0 ? searchSuggestions.length - 1 : prev - 1
                          );
                        } else if (e.key === 'Enter' && !selectedWbp) {
                          const target = searchSuggestions[activeSuggestionIdx] || searchSuggestions[0];
                          if (target) {
                            e.preventDefault();
                            handleSelectWbp(target);
                          }
                        } else if (e.key === 'Escape') {
                          setShowSuggestions(false);
                        }
                      }}
                      placeholder="Ketik nama, NIK, No. Reg, atau kamar..."
                      className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 font-medium"
                    />
                    {namaInput && (
                      <button
                        type="button"
                        onClick={() => handleNamaChange('')}
                        title="Bersihkan nama pasien"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Suggestions dropdown */}
                  {showSuggestions && namaInput.trim() && searchSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl py-1 z-30 max-h-64 overflow-y-auto">
                      {searchSuggestions.map((w, idx) => {
                        const last4Nik = w.nik ? w.nik.slice(-4) : '----';
                        const isActive = idx === activeSuggestionIdx;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectWbp(w);
                            }}
                            onMouseEnter={() => setActiveSuggestionIdx(idx)}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors border-b last:border-0 border-slate-100 dark:border-slate-800 ${
                              isActive
                                ? 'bg-teal-50/90 dark:bg-teal-950/50'
                                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="font-bold text-slate-900 dark:text-white truncate">{w.nama}</div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                NIK: ...{last4Nik} · {w.blok} (Kamar {w.kamar})
                                {w.no_reg_instansi ? ` · ${w.no_reg_instansi}` : ''}
                              </div>
                            </div>
                            <span
                              className="px-2 py-0.5 text-[10px] font-semibold rounded shrink-0"
                              style={{
                                backgroundColor: getBatchBadgeColor(w.batch_bpjs, pengaturan.batches, '#E2E8F0'),
                                color: '#1E293B',
                              }}
                            >
                              {w.batch_bpjs}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {showSuggestions && namaInput.trim() && !selectedWbp && searchSuggestions.length === 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl px-3 py-2.5 z-30 text-[11px] text-slate-500 dark:text-slate-400">
                      Nama tidak ditemukan di direktori WBP — dapat langsung disimpan sebagai pasien manual.
                    </div>
                  )}
                </div>
              </div>

              {/* Keluhan Section Header with Optional Quick Helper */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Stethoscope className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>2. Keluhan &amp; Pemetaan ICD-10 (1–3 Keluhan)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowQuickChips(!showQuickChips)}
                    className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:text-teal-800 inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-teal-200 dark:border-teal-800/60 bg-teal-50/50 dark:bg-teal-950/30 transition-colors"
                  >
                    <Zap className="w-3 h-3" />
                    <span>{showQuickChips ? 'Tutup Pilihan Cepat' : 'Pilihan Cepat Populer'}</span>
                  </button>
                </div>

                {/* Collapsible Quick Chips (Only visible when requested) */}
                {showQuickChips && (
                  <div className="mb-3 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap gap-1.5">
                    {TOP_QUICK_CHIPS.map((chip) => {
                      const res = store.resolveComplaint(chip);
                      const isMenular = res.jenis === 'Menular';
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => {
                            handleQuickChip(chip);
                            setShowQuickChips(false);
                          }}
                          className={`px-2 py-0.5 text-xs rounded border transition-all flex items-center gap-1 ${
                            isMenular
                              ? 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100 dark:bg-rose-950/40 dark:border-rose-900/60 dark:text-rose-300'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <span>+ {chip}</span>
                          {isMenular && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Keluhan 1, 2, 3 Grid with Compact Floating Autocomplete */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Keluhan 1 */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Keluhan 1 *
                    </label>
                    {keluhan1 && (
                      <span className="text-[10px] text-teal-700 dark:text-teal-400 font-semibold truncate max-w-[130px]">
                        {store.resolveComplaint(keluhan1).penyakit || 'CEK REFERENSI'}
                      </span>
                    )}
                  </div>
                  <input
                    ref={keluhan1InputRef}
                    type="text"
                    required
                    value={keluhan1}
                    onChange={(e) => {
                      setKeluhan1(e.target.value);
                      setActiveComplaintDropdown(1);
                    }}
                    onFocus={() => {
                      if (keluhan1.trim().length >= 1) setActiveComplaintDropdown(1);
                    }}
                    onBlur={() => setTimeout(() => setActiveComplaintDropdown(null), 200)}
                    placeholder="Ketik keluhan 1..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600 font-medium"
                  />

                  {/* Sleek Floating Suggestions (Max 5 items, only on typing) */}
                  {activeComplaintDropdown === 1 && keluhan1.trim().length >= 1 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl py-1 z-40 max-h-44 overflow-y-auto">
                      {referensiList
                        .filter(
                          (r) =>
                            r.keluhan.toLowerCase().includes(keluhan1.trim().toLowerCase()) ||
                            r.masuk_penyakit.toLowerCase().includes(keluhan1.trim().toLowerCase())
                        )
                        .slice(0, 5)
                        .map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setKeluhan1(r.keluhan);
                              setActiveComplaintDropdown(null);
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs hover:bg-teal-50 dark:hover:bg-slate-800 flex items-center justify-between border-b last:border-0 border-slate-100 dark:border-slate-800 transition-colors"
                          >
                            <span className="font-semibold text-slate-800 dark:text-slate-200">{r.keluhan}</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                                r.jenis === 'Menular'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {r.masuk_penyakit}{r.jenis === 'Menular' ? ' · Menular' : ''}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}

                  {keluhan1 && store.resolveComplaint(keluhan1).penyakit === 'CEK REFERENSI' && (
                    <button
                      type="button"
                      onClick={() => handleOpenInlineRef(1, keluhan1)}
                      className="mt-1 text-[11px] text-rose-600 dark:text-rose-400 font-semibold hover:underline block"
                    >
                      + Tambah "{keluhan1}" ke Referensi ICD-10
                    </button>
                  )}
                </div>

                {/* Keluhan 2 */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Keluhan 2
                    </label>
                    {keluhan2 && (
                      <span className="text-[10px] text-teal-700 dark:text-teal-400 font-semibold truncate max-w-[130px]">
                        {store.resolveComplaint(keluhan2).penyakit || 'CEK REFERENSI'}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={keluhan2}
                    onChange={(e) => {
                      setKeluhan2(e.target.value);
                      setActiveComplaintDropdown(2);
                    }}
                    onFocus={() => {
                      if (keluhan2.trim().length >= 1) setActiveComplaintDropdown(2);
                    }}
                    onBlur={() => setTimeout(() => setActiveComplaintDropdown(null), 200)}
                    placeholder="Opsional (misal: pilek)"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600 font-medium"
                  />

                  {/* Sleek Floating Suggestions */}
                  {activeComplaintDropdown === 2 && keluhan2.trim().length >= 1 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl py-1 z-40 max-h-44 overflow-y-auto">
                      {referensiList
                        .filter(
                          (r) =>
                            r.keluhan.toLowerCase().includes(keluhan2.trim().toLowerCase()) ||
                            r.masuk_penyakit.toLowerCase().includes(keluhan2.trim().toLowerCase())
                        )
                        .slice(0, 5)
                        .map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setKeluhan2(r.keluhan);
                              setActiveComplaintDropdown(null);
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs hover:bg-teal-50 dark:hover:bg-slate-800 flex items-center justify-between border-b last:border-0 border-slate-100 dark:border-slate-800 transition-colors"
                          >
                            <span className="font-semibold text-slate-800 dark:text-slate-200">{r.keluhan}</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                                r.jenis === 'Menular'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {r.masuk_penyakit}{r.jenis === 'Menular' ? ' · Menular' : ''}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}

                  {keluhan2 && store.resolveComplaint(keluhan2).penyakit === 'CEK REFERENSI' && (
                    <button
                      type="button"
                      onClick={() => handleOpenInlineRef(2, keluhan2)}
                      className="mt-1 text-[11px] text-rose-600 dark:text-rose-400 font-semibold hover:underline block"
                    >
                      + Tambah "{keluhan2}" ke Referensi
                    </button>
                  )}
                </div>

                {/* Keluhan 3 */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Keluhan 3
                    </label>
                    {keluhan3 && (
                      <span className="text-[10px] text-teal-700 dark:text-teal-400 font-semibold truncate max-w-[130px]">
                        {store.resolveComplaint(keluhan3).penyakit || 'CEK REFERENSI'}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={keluhan3}
                    onChange={(e) => {
                      setKeluhan3(e.target.value);
                      setActiveComplaintDropdown(3);
                    }}
                    onFocus={() => {
                      if (keluhan3.trim().length >= 1) setActiveComplaintDropdown(3);
                    }}
                    onBlur={() => setTimeout(() => setActiveComplaintDropdown(null), 200)}
                    placeholder="Opsional (misal: demam)"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600 font-medium"
                  />

                  {/* Sleek Floating Suggestions */}
                  {activeComplaintDropdown === 3 && keluhan3.trim().length >= 1 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl py-1 z-40 max-h-44 overflow-y-auto">
                      {referensiList
                        .filter(
                          (r) =>
                            r.keluhan.toLowerCase().includes(keluhan3.trim().toLowerCase()) ||
                            r.masuk_penyakit.toLowerCase().includes(keluhan3.trim().toLowerCase())
                        )
                        .slice(0, 5)
                        .map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setKeluhan3(r.keluhan);
                              setActiveComplaintDropdown(null);
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs hover:bg-teal-50 dark:hover:bg-slate-800 flex items-center justify-between border-b last:border-0 border-slate-100 dark:border-slate-800 transition-colors"
                          >
                            <span className="font-semibold text-slate-800 dark:text-slate-200">{r.keluhan}</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                                r.jenis === 'Menular'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {r.masuk_penyakit}{r.jenis === 'Menular' ? ' · Menular' : ''}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}

                  {keluhan3 && store.resolveComplaint(keluhan3).penyakit === 'CEK REFERENSI' && (
                    <button
                      type="button"
                      onClick={() => handleOpenInlineRef(3, keluhan3)}
                      className="mt-1 text-[11px] text-rose-600 dark:text-rose-400 font-semibold hover:underline block"
                    >
                      + Tambah "{keluhan3}" ke Referensi
                    </button>
                  )}
                </div>
              </div>

              {/* Ringkasan Terapi */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Ringkasan Terapi &amp; Tindakan (Otomatis / Catatan Tambahan)
                    </label>
                    {resepItems.length > 0 && terapiManualTouched && (
                      <button
                        type="button"
                        onClick={() => {
                          setTerapiManualTouched(false);
                          syncTerapiFromResep(resepItems, true);
                        }}
                        className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Sinkronkan dari Obat</span>
                      </button>
                    )}
                  </div>
                  <input
                    ref={terapiInputRef}
                    type="text"
                    value={terapi}
                    onChange={(e) => {
                      setTerapi(e.target.value);
                      setTerapiManualTouched(true);
                    }}
                    placeholder="Otomatis terisi saat memilih obat di bawah, atau ketik tindakan..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              {/* RESEP OBAT TERSTRUKTUR (DARI MASTER OBAT) */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <ResepObatPicker
                  ref={resepPickerRef}
                  value={resepItems}
                  onChange={(next) => {
                    setResepItems(next);
                    syncTerapiFromResep(next);
                  }}
                  masterObatList={masterObatList}
                  tanggal={tanggal}
                  editingOldQtyByObat={editingOldQtyByObat}
                  kunjunganId={editingVisitId || ''}
                  onClinicPackOpened={(mutasiId, obat, sisaStok) => {
                    setUndoItem({ id: mutasiId, action: 'pakai_klinik' });
                    setToastMessage(
                      `1 ${obat.satuan_terkecil} ${obat.nama} ${obat.kekuatan} dicatat dibuka di klinik. Sisa stok: ${sisaStok} ${obat.satuan_terkecil}.`
                    );
                  }}
                  onFeedback={(msg, tone) => {
                    if (tone === 'warning') {
                      setToastMessage(msg);
                    } else {
                      setUndoItem(null);
                      setToastMessage(msg);
                    }
                  }}
                />
              </div>

              {/* 4. MASUK OBSERVASI (PEMANTAUAN KLINIS BERKALA) */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 p-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="inline-flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={masukObservasi}
                        disabled={Boolean(otherActiveObservasi)}
                        onChange={(e) => setMasukObservasi(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-teal-700 focus:ring-teal-600 disabled:opacity-50"
                      />
                      <div>
                        <span className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                          <span>Masuk Observasi (Pantau Berkala)</span>
                        </span>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Centang bila pasien perlu pemantauan Tanda Vital &amp; perkembangan berkelanjutan di Ruang Observasi.
                        </p>
                      </div>
                    </label>
                  </div>

                  {editingVisitObservasi ? (
                    masukObservasi ? (
                      <div className="text-xs text-teal-800 dark:text-teal-300 bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-md px-3 py-2">
                        Kunjungan ini terhubung dengan sesi Observasi (
                        <strong>{getObservasiStatusLabel(editingVisitObservasi)}</strong>). Kelola catatan TTV &amp; perkembangan di menu{' '}
                        <strong>Pelayanan Klinis → Ruang Observasi</strong>. Lepas centang jika ingin menghapus sesi observasi terkait saat menyimpan.
                      </div>
                    ) : (
                      <div className="text-xs text-rose-800 dark:text-rose-300 bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md px-3 py-2 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                        <span>
                          Centang Masuk Observasi dilepas. Saat disimpan (setelah konfirmasi), sesi observasi{' '}
                          <strong>{getObservasiStatusLabel(editingVisitObservasi)}</strong> beserta seluruh catatan TTV dan pemakaian obatnya akan dihapus dan stok obat dikembalikan.
                        </span>
                      </div>
                    )
                  ) : otherActiveObservasi ? (
                    <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md px-3 py-2 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                      <span>
                        Pasien ini sedang berstatus <strong>Aktif Dipantau</strong> di Ruang Observasi sejak{' '}
                        <span className="font-mono tabular-nums">
                          {otherActiveObservasi.tanggal_mulai} {otherActiveObservasi.jam_mulai} WITA
                        </span>{' '}
                        ({otherActiveObservasi.alasan_observasi}). Catat pemantauan lanjutan di tab{' '}
                        <strong>Ruang Observasi</strong>.
                      </span>
                    </div>
                  ) : null}

                  {masukObservasi && !otherActiveObservasi && !editingVisitObservasi && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Alasan / Indikasi Observasi
                          </label>
                          <input
                            type="text"
                            value={obsAlasan}
                            onChange={(e) => setObsAlasan(e.target.value)}
                            placeholder="Kosongkan untuk pakai diagnosa / keluhan 1"
                            className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Catatan Awal Pemantauan (Opsional)
                          </label>
                          <input
                            type="text"
                            value={obsCatatanAwal}
                            onChange={(e) => setObsCatatanAwal(e.target.value)}
                            placeholder="Misal: Kondisi lemah, istirahat di bed observasi"
                            className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                          Tanda Vital Awal (Opsional — dapat dilengkapi berkala di tab Observasi)
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                              TD (mmHg)
                            </label>
                            <input
                              type="text"
                              value={obsTd}
                              onChange={(e) => setObsTd(e.target.value)}
                              placeholder="120/80"
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                              Suhu (°C)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={obsSuhu}
                              onChange={(e) => setObsSuhu(e.target.value)}
                              placeholder="37.5"
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                              Nadi (x/mnt)
                            </label>
                            <input
                              type="number"
                              min={20}
                              max={260}
                              value={obsNadi}
                              onChange={(e) => setObsNadi(e.target.value)}
                              placeholder="84"
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                              RR (x/mnt)
                            </label>
                            <input
                              type="number"
                              min={5}
                              max={80}
                              value={obsRr}
                              onChange={(e) => setObsRr(e.target.value)}
                              placeholder="20"
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                              SpO₂ (%)
                            </label>
                            <input
                              type="number"
                              min={40}
                              max={100}
                              value={obsSpo2}
                              onChange={(e) => setObsSpo2(e.target.value)}
                              placeholder="98"
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                {editingVisitId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingVisitId(null);
                      setNamaInput('');
                      setSelectedWbp(null);
                      setKeluhan1('');
                      setKeluhan2('');
                      setKeluhan3('');
                      setKamar('');
                      setTerapi('');
                      setTerapiManualTouched(false);
                      setResepItems([]);
                      setMasukObservasi(false);
                      setObsAlasan('');
                      setObsTd('');
                      setObsSuhu('');
                      setObsNadi('');
                      setObsRr('');
                      setObsSpo2('');
                      setObsCatatanAwal('');
                    }}
                    className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                  >
                    Batal Ubah
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saveStatus === 'saving'}
                  className="px-6 py-2.5 bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs rounded-lg transition-colors shadow-sm flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingVisitId ? 'Simpan Pembaruan' : 'Simpan Kunjungan (Enter)'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right Column: Instant Patient Medical Record Drawer/Panel */}
        <div className="lg:col-span-5 xl:col-span-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs sticky top-20">
            {selectedWbp && patientMedicalSummary ? (() => {
              const liveSelectedWbp = store.getWbpById(selectedWbp.id) || selectedWbp;
              return (
              <div className="space-y-4">
                <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800 gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                      {liveSelectedWbp.nama}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      NIK: {liveSelectedWbp.nik || '-'} · Usia {calculateUsia(liveSelectedWbp.tanggal_lahir)} thn
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {liveSelectedWbp.blok} / Kamar {liveSelectedWbp.kamar}
                    </p>
                  </div>
                  <span
                    className="px-2 py-0.5 text-[10px] font-semibold rounded border shrink-0"
                    style={{
                      backgroundColor: getBatchBadgeColor(liveSelectedWbp.batch_bpjs, pengaturan.batches, '#E2E8F0'),
                      color: '#1E293B',
                    }}
                  >
                    BPJS: {liveSelectedWbp.batch_bpjs}
                  </span>
                </div>

                {/* Quick Clinical Dossier Stats */}
                <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 border-y border-slate-100 dark:border-slate-800 py-3 text-center">
                  <div className="px-2">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Total Berobat</div>
                    <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5 font-mono tabular-nums">
                      {patientMedicalSummary.totalVisits}x
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-[11px] text-teal-700 dark:text-teal-400 font-medium">Bulan Ini</div>
                    <div className="text-base font-bold text-teal-700 dark:text-teal-300 mt-0.5 font-mono tabular-nums">
                      {patientMedicalSummary.thisMonthVisitsCount}x
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Sebelumnya</div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-1">
                      {patientMedicalSummary.previousVisitDaysAgo || 'Baru'}
                    </div>
                  </div>
                </div>

                {/* Contagious Summary This Month */}
                {patientMedicalSummary.contagiousIllnessesThisMonth.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-800 dark:text-rose-200">
                    <div className="font-semibold flex items-center gap-1.5 text-[11px]">
                      <Shield className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                      <span>Kasus Menular Bulan Ini ({patientMedicalSummary.contagiousIllnessesThisMonth.length}):</span>
                    </div>
                    <p className="mt-1 text-[11px] font-medium">
                      {patientMedicalSummary.contagiousIllnessesThisMonth.join(', ')}
                    </p>
                  </div>
                )}

                {existingActiveObservasi && (
                  <div className="p-2.5 rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/70 text-xs text-teal-900 dark:text-teal-200">
                    <div className="font-semibold flex items-center gap-1.5 text-[11px]">
                      <Activity className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                      <span>Sedang Aktif Observasi</span>
                    </div>
                    <p className="mt-1 text-[11px] text-teal-800 dark:text-teal-300">
                      Sejak{' '}
                      <span className="font-mono tabular-nums">
                        {existingActiveObservasi.tanggal_mulai} {existingActiveObservasi.jam_mulai} WITA
                      </span>{' '}
                      · {existingActiveObservasi.alasan_observasi}
                    </p>
                  </div>
                )}

                {/* Sakit Apa Saja Bulan Ini */}
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Sakit Bulan Ini (Frekuensi)
                  </div>
                  {patientMedicalSummary.sortedIllnesses.length > 0 ? (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-32 overflow-y-auto">
                      {patientMedicalSummary.sortedIllnesses.map((item) => (
                        <div
                          key={item.penyakit}
                          className="flex items-center justify-between text-xs py-1.5"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {item.penyakit}
                            </span>
                            {item.jenis === 'Menular' && (
                              <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                                · Menular
                              </span>
                            )}
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400 shrink-0 ml-2">
                            {item.count}x
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic">Belum ada catatan penyakit di bulan ini</p>
                  )}
                </div>

                {/* 10 Kedatangan Terakhir */}
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                    Riwayat 10 Kunjungan Terakhir
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto pr-1">
                    {patientMedicalSummary.last10Visits.map((v) => (
                      <div key={v.id} className="py-2 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                            {formatVisitDateTimeLabel(v.tanggal, v.jam_kunjungan)}
                          </span>
                          <span>Kamar {v.kamar || '-'}</span>
                        </div>
                        <div className="text-xs text-slate-800 dark:text-slate-200 font-medium mt-0.5">
                          {[v.keluhan1, v.keluhan2, v.keluhan3].filter(Boolean).join(', ')}
                        </div>
                        {v.terapi && (
                          <div className="text-[11px] text-teal-700 dark:text-teal-400 mt-0.5 truncate">
                            Rx: {v.terapi}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* View Full Dossier / Print */}
                <div>
                  <button
                    type="button"
                    onClick={() => onOpenMedicalRecord(liveSelectedWbp)}
                    className="w-full py-2 px-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>Buka Rekam Medis Lengkap & Cetak</span>
                  </button>
                </div>
              </div>
              );
            })() : (
              <div className="text-center py-12 text-slate-400">
                <Stethoscope className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-700 mb-2" />
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Panel Rekam Medis Otomatis
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 max-w-xs mx-auto">
                  Pilih atau cari nama warga binaan di formulir sebelah kiri untuk melihat riwayat kunjungan 10 kedatangan terakhir.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* TODAY'S VISITS TABLE (Bottom section) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Table Toolbar */}
        <div className="px-4 py-3.5 sm:px-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                  Daftar Kunjungan Pasien
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <strong className="font-semibold text-slate-800 dark:text-slate-200">
                    {tableSummaryCounts.total}
                  </strong>{' '}
                  kunjungan
                  {tableSummaryCounts.menular > 0 && (
                    <>
                      {' · '}
                      <span className="text-rose-600 dark:text-rose-400 font-medium">
                        {tableSummaryCounts.menular} menular
                      </span>
                    </>
                  )}
                  {tableSummaryCounts.attention > 0 && (
                    <>
                      {' · '}
                      <span className="text-amber-700 dark:text-amber-400 font-medium">
                        {tableSummaryCounts.attention} perlu perhatian
                      </span>
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tableFilterDate
                  ? `Menampilkan catatan berobat tanggal ${tableFilterDate}`
                  : 'Menampilkan seluruh riwayat kunjungan terbaru'}
              </p>
            </div>

            {/* Date & Search Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setTableFilterDate(getTodayFormatted())}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    tableFilterDate === getTodayFormatted()
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setTableFilterDate('')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    tableFilterDate === ''
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Semua Tanggal
                </button>
              </div>

              <div className="relative flex items-center">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  type="date"
                  aria-label="Filter tanggal kunjungan"
                  value={dateToInputFormat(tableFilterDate)}
                  onChange={(e) => setTableFilterDate(inputFormatToDate(e.target.value))}
                  className="pl-8 pr-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                />
              </div>

              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Cari nama, NIK, keluhan, ICD..."
                  className="w-full sm:w-56 pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                />
                {tableSearch && (
                  <button
                    type="button"
                    onClick={() => setTableSearch('')}
                    title="Hapus pencarian"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Segmented Status Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Semua', count: tableSummaryCounts.total },
                  { id: 'menular', label: 'Menular', count: tableSummaryCounts.menular },
                  { id: 'attention', label: 'Perlu Perhatian', count: tableSummaryCounts.attention },
                  { id: 'resep', label: 'Ada Terapi', count: tableSummaryCounts.resep },
                ] as const
              ).map((tab) => {
                const isActive = tableStatusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTableStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors tabular-nums ${
                      isActive
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}{' '}
                    <span
                      className={`ml-1 ${
                        isActive ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {editingVisitId && (
              <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                Sedang mengubah 1 data kunjungan di formulir atas
              </span>
            )}
          </div>
        </div>

        {/* Desktop Data Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pl-4 pr-2 w-12 text-center">No</th>
                <th className="py-2.5 px-3 w-32 whitespace-nowrap">Tanggal &amp; Jam</th>
                <th className="py-2.5 px-3 min-w-[210px]">Pasien (WBP)</th>
                <th className="py-2.5 px-3 min-w-[290px]">Keluhan &amp; Diagnosa (ICD-10)</th>
                <th className="py-2.5 px-3 min-w-[210px]">Terapi &amp; Obat</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                <th className="py-2.5 pl-3 pr-4 w-28 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {displayedVisits.length > 0 ? (
                displayedVisits.map((v, idx) => {
                  const rowResep = resepByKunjunganId.get(v.id) || [];
                  const autoTerapi = rowResep.length > 0 ? formatResepSummary(rowResep) : '';
                  const hasCustomTerapiNote = Boolean(
                    v.terapi && v.terapi.trim() && v.terapi.trim() !== autoTerapi.trim()
                  );
                  const isEditingRow = editingVisitId === v.id;
                  const complaintItems = [
                    v.keluhan1
                      ? {
                          slot: 1 as const,
                          keluhan: v.keluhan1,
                          penyakit: v.penyakit1,
                          icd10: v.icd10_1,
                          jenis: v.jenis1,
                        }
                      : null,
                    v.keluhan2
                      ? {
                          slot: 2 as const,
                          keluhan: v.keluhan2,
                          penyakit: v.penyakit2,
                          icd10: v.icd10_2,
                          jenis: v.jenis2,
                        }
                      : null,
                    v.keluhan3
                      ? {
                          slot: 3 as const,
                          keluhan: v.keluhan3,
                          penyakit: v.penyakit3,
                          icd10: v.icd10_3,
                          jenis: v.jenis3,
                        }
                      : null,
                  ].filter((item): item is NonNullable<typeof item> => item !== null);

                  const lokasiText = [v.wbp?.blok, v.kamar || v.wbp?.kamar ? `Kamar ${v.kamar || v.wbp?.kamar}` : null]
                    .filter(Boolean)
                    .join(' / ');
                  const nikText = v.wbp?.nik || v.nik;

                  return (
                    <tr
                      key={v.id}
                      className={`align-top transition-colors ${
                        isEditingRow
                          ? 'bg-teal-50/70 dark:bg-teal-950/25'
                          : 'bg-white dark:bg-slate-900 hover:bg-slate-50/90 dark:hover:bg-slate-800/45'
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2 text-center font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{v.tanggal}</div>
                        {formatJamWita(v.jam_kunjungan) && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {formatJamWita(v.jam_kunjungan)}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {v.wbp ? (
                            <button
                              type="button"
                              onClick={() => onOpenMedicalRecord(v.wbp!)}
                              title="Buka rekam medis pasien"
                              className="font-semibold text-slate-900 dark:text-white hover:text-teal-700 dark:hover:text-teal-400 text-left transition-colors"
                            >
                              {v.nama}
                            </button>
                          ) : (
                            <span className="font-semibold text-slate-900 dark:text-white">{v.nama}</span>
                          )}
                          {isEditingRow && (
                            <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                              · Diedit
                            </span>
                          )}
                        </div>

                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-relaxed">
                          {nikText && <span className="font-mono">NIK {nikText}</span>}
                          {nikText && lokasiText && <span> · </span>}
                          {lokasiText && <span>{lokasiText}</span>}
                          {(nikText || lokasiText) && v.batch_bpjs && <span> · </span>}
                          {v.batch_bpjs && <span>BPJS {v.batch_bpjs}</span>}
                        </div>

                        {v.status_wbp === 'TIDAK DITEMUKAN' && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>Tidak ditemukan di master WBP</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <div className="space-y-1.5">
                          {complaintItems.map((c) => {
                            const isUnmapped = c.penyakit === 'CEK REFERENSI';
                            const isContagious = c.jenis === 'Menular';
                            return (
                              <div key={c.slot} className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug">
                                <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                                  {c.slot}.
                                </span>
                                <span className="font-medium text-slate-900 dark:text-slate-100">
                                  {c.keluhan}
                                </span>
                                <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
                                  →
                                </span>
                                {isUnmapped ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenInlineRef(c.slot, c.keluhan)}
                                    title="Klik untuk memetakan keluhan ini ke referensi ICD-10"
                                    className="font-semibold text-rose-600 dark:text-rose-400 hover:underline text-left"
                                  >
                                    Belum terpetakan (+ Referensi)
                                  </button>
                                ) : (
                                  <span className="font-medium text-slate-700 dark:text-slate-300">
                                    {c.penyakit}
                                  </span>
                                )}
                                {c.icd10 && c.icd10 !== 'CEK REFERENSI' && (
                                  <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">
                                    [{c.icd10}]
                                  </span>
                                )}
                                {isContagious && (
                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                    <Shield className="w-3 h-3 shrink-0" />
                                    <span>Menular</span>
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        {rowResep.length > 0 || v.terapi ? (
                          <div className="space-y-1 leading-snug">
                            {rowResep.map((r) => (
                              <div
                                key={r.id}
                                className="flex items-baseline justify-between gap-2 text-slate-800 dark:text-slate-200"
                              >
                                <span className="font-medium">{r.obat_nama || r.nama_obat}</span>
                                <span className="font-mono tabular-nums text-[11px] font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap">
                                  {formatDecimalId(Number(r.jumlah_diberikan), 2)}{' '}
                                  {r.satuan_pemberian || r.satuan_terkecil || r.satuan || 'pcs'}
                                </span>
                              </div>
                            ))}
                            {(rowResep.length === 0 ? Boolean(v.terapi?.trim()) : hasCustomTerapiNote) && (
                              <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                                {v.terapi}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-600">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {(() => {
                          const linkedObs = observasiByKunjunganId.get(v.id);
                          const hasAlert =
                            v.is_duplicate ||
                            v.is_frequent ||
                            Boolean(linkedObs);
                          if (!hasAlert) {
                            return <span className="text-xs text-slate-400 dark:text-slate-500">Normal</span>;
                          }
                          return (
                            <div className="space-y-1">
                              {linkedObs && (
                                <div
                                  className={`flex items-center gap-1 text-[11px] font-semibold ${
                                    linkedObs.status === 'aktif'
                                      ? 'text-teal-700 dark:text-teal-400'
                                      : linkedObs.hasil_akhir === 'Rujuk'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  <Activity className="w-3.5 h-3.5 shrink-0" />
                                  <span>{getObservasiStatusLabel(linkedObs)}</span>
                                </div>
                              )}
                              {v.is_duplicate && (
                                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                  <span>Duplikat hari sama</span>
                                </div>
                              )}
                              {v.is_frequent && (
                                <div className="flex items-center gap-1 text-[11px] font-semibold text-violet-700 dark:text-violet-400 tabular-nums">
                                  <Flame className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    Sering ({v.frequent_count}x/{v.frequent_days}hr)
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {v.wbp && (
                            <button
                              type="button"
                              onClick={() => onOpenMedicalRecord(v.wbp!)}
                              title="Rekam Medis Pasien"
                              aria-label={`Rekam medis ${v.nama}`}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEditVisit(v)}
                            title="Ubah Kunjungan"
                            aria-label={`Ubah kunjungan ${v.nama}`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 rounded-md transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVisit(v)}
                            title="Hapus Kunjungan"
                            aria-label={`Hapus kunjungan ${v.nama}`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Tidak ada kunjungan yang cocok dengan filter saat ini
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {tableSearch
                        ? `Tidak ditemukan data untuk kata kunci "${tableSearch}".`
                        : `Belum ada kunjungan tercatat${tableFilterDate ? ` pada tanggal ${tableFilterDate}` : ''}.`}
                    </p>
                    {(tableSearch || tableStatusFilter !== 'all' || tableFilterDate) && (
                      <div className="mt-3 flex items-center justify-center gap-2">
                        {(tableSearch || tableStatusFilter !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setTableSearch('');
                              setTableStatusFilter('all');
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                          >
                            Reset Pencarian &amp; Filter
                          </button>
                        )}
                        {tableFilterDate && (
                          <button
                            type="button"
                            onClick={() => setTableFilterDate('')}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-teal-700 hover:bg-teal-800 text-white transition-colors"
                          >
                            Tampilkan Semua Tanggal
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Compact List View */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {displayedVisits.length > 0 ? (
            displayedVisits.map((v, idx) => {
              const rowResep = resepByKunjunganId.get(v.id) || [];
              const autoTerapi = rowResep.length > 0 ? formatResepSummary(rowResep) : '';
              const hasCustomTerapiNote = Boolean(
                v.terapi && v.terapi.trim() && v.terapi.trim() !== autoTerapi.trim()
              );
              const lokasiText = [v.wbp?.blok, v.kamar || v.wbp?.kamar ? `Kamar ${v.kamar || v.wbp?.kamar}` : null]
                .filter(Boolean)
                .join(' / ');

              return (
                <div
                  key={v.id}
                  className={`p-4 space-y-2.5 text-xs ${
                    editingVisitId === v.id ? 'bg-teal-50/70 dark:bg-teal-950/25' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums text-[11px] text-slate-400">#{idx + 1}</span>
                        {v.wbp ? (
                          <button
                            type="button"
                            onClick={() => onOpenMedicalRecord(v.wbp!)}
                            className="font-semibold text-sm text-slate-900 dark:text-white hover:text-teal-700 dark:hover:text-teal-400 truncate text-left"
                          >
                            {v.nama}
                          </button>
                        ) : (
                          <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {v.nama}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        <span className="font-mono">
                          {formatVisitDateTimeLabel(v.tanggal, v.jam_kunjungan)}
                        </span>
                        {lokasiText && <span> · {lokasiText}</span>}
                        {v.batch_bpjs && <span> · BPJS {v.batch_bpjs}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditVisit(v)}
                        title="Ubah Kunjungan"
                        className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 rounded-md"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteVisit(v)}
                        title="Hapus Kunjungan"
                        className="p-1.5 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Complaints */}
                  <div className="space-y-1 text-xs">
                    {[
                      { slot: 1 as const, keluhan: v.keluhan1, penyakit: v.penyakit1, icd10: v.icd10_1, jenis: v.jenis1 },
                      { slot: 2 as const, keluhan: v.keluhan2, penyakit: v.penyakit2, icd10: v.icd10_2, jenis: v.jenis2 },
                      { slot: 3 as const, keluhan: v.keluhan3, penyakit: v.penyakit3, icd10: v.icd10_3, jenis: v.jenis3 },
                    ]
                      .filter((c) => Boolean(c.keluhan))
                      .map((c) => (
                        <div key={c.slot} className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                          <span className="font-medium text-slate-900 dark:text-slate-100">{c.keluhan}</span>
                          <span className="text-slate-400">→</span>
                          <span
                            className={
                              c.penyakit === 'CEK REFERENSI'
                                ? 'font-semibold text-rose-600 dark:text-rose-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }
                          >
                            {c.penyakit}
                          </span>
                          {c.icd10 && c.icd10 !== 'CEK REFERENSI' && (
                            <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">
                              [{c.icd10}]
                            </span>
                          )}
                          {c.jenis === 'Menular' && (
                            <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                              · Menular
                            </span>
                          )}
                        </div>
                      ))}
                  </div>

                  {/* Therapy & Alerts */}
                  {(rowResep.length > 0 || v.terapi || v.is_duplicate || v.is_frequent || v.status_wbp === 'TIDAK DITEMUKAN') && (
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/80 space-y-1 text-[11px]">
                      {rowResep.map((r) => (
                        <div key={r.id} className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                          <span>{r.obat_nama || r.nama_obat}</span>
                          <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                            {formatDecimalId(Number(r.jumlah_diberikan), 2)}{' '}
                            {r.satuan_pemberian || r.satuan_terkecil || r.satuan || 'pcs'}
                          </span>
                        </div>
                      ))}
                      {(rowResep.length === 0 ? Boolean(v.terapi?.trim()) : hasCustomTerapiNote) && (
                        <div className="text-slate-500 dark:text-slate-400">Terapi: {v.terapi}</div>
                      )}
                      {(v.is_duplicate || v.is_frequent || v.status_wbp === 'TIDAK DITEMUKAN' || observasiByKunjunganId.has(v.id)) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                          {observasiByKunjunganId.get(v.id) && (
                            <span className="font-semibold text-teal-700 dark:text-teal-400">
                              Observasi: {getObservasiStatusLabel(observasiByKunjunganId.get(v.id)!)}
                            </span>
                          )}
                          {v.is_duplicate && (
                            <span className="font-semibold text-amber-700 dark:text-amber-400">
                              Duplikat hari sama
                            </span>
                          )}
                          {v.is_frequent && (
                            <span className="font-semibold text-violet-700 dark:text-violet-400 tabular-nums">
                              Sering ({v.frequent_count}x/{v.frequent_days}hr)
                            </span>
                          )}
                          {v.status_wbp === 'TIDAK DITEMUKAN' && (
                            <span className="font-semibold text-rose-600 dark:text-rose-400">
                              WBP tidak ditemukan
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
              Tidak ada kunjungan yang cocok dengan filter saat ini.
            </div>
          )}
        </div>

        {!tableFilterDate && filteredVisits.length > displayedVisits.length && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              Menampilkan <strong className="font-mono text-slate-900 dark:text-white">{displayedVisits.length}</strong> dari{' '}
              <strong className="font-mono text-slate-900 dark:text-white">{filteredVisits.length}</strong> riwayat kunjungan
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAllLimit((prev) => prev + 100)}
                className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold transition-colors"
              >
                Tampilkan 100 Lagi
              </button>
              <button
                type="button"
                onClick={() => setShowAllLimit(filteredVisits.length)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold transition-colors"
              >
                Tampilkan Semua
              </button>
            </div>
          </div>
        )}
      </div>

      {/* MODAL INLINE REFERENSI ADDER */}
      {inlineRefModal.open && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-teal-600" />
                <span>Tambah Keluhan ke Referensi ICD-10</span>
              </h3>
              <button
                type="button"
                onClick={() => setInlineRefModal({ open: false, targetSlot: 1, initialQuery: '' })}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveInlineRef} className="space-y-3">
              {inlineRefError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {inlineRefError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Keluhan Pasien *
                </label>
                <input
                  type="text"
                  required
                  value={newKeluhanName}
                  onChange={(e) => {
                    setNewKeluhanName(e.target.value);
                    if (inlineRefError) setInlineRefError(null);
                  }}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Masuk ke Penyakit (Kolom Rekap) *
                </label>
                <input
                  type="text"
                  required
                  value={newMasukPenyakit}
                  onChange={(e) => setNewMasukPenyakit(e.target.value)}
                  placeholder="Contoh: ISPA, Gastritis, Scabies..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kode ICD-10
                  </label>
                  <input
                    type="text"
                    value={newKodeIcd10}
                    onChange={(e) => setNewKodeIcd10(e.target.value)}
                    placeholder="Contoh: J06.9"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Jenis Penyakit *
                  </label>
                  <select
                    value={newJenis}
                    onChange={(e) => setNewJenis(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  >
                    <option value="Tidak Menular">Tidak Menular</option>
                    <option value="Menular">Menular</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Resmi Diagnosa ICD-10
                </label>
                <input
                  type="text"
                  value={newNamaIcd10}
                  onChange={(e) => setNewNamaIcd10(e.target.value)}
                  placeholder="Contoh: Infeksi saluran napas atas akut"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setInlineRefModal({ open: false, targetSlot: 1, initialQuery: '' })}
                  className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 rounded"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  Simpan ke Referensi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
