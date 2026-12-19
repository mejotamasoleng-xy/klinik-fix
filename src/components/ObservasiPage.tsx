/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Edit2,
  FileDown,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  Hospital,
  Pill,
  Plus,
  Printer,
  Search,
  Stethoscope,
  Trash2,
  UserCheck,
  X,
  AlertTriangle,
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import ResepObatPicker, {
  findMissingSpuitInResep,
  type ResepObatPickerHandle,
} from './ResepObatPicker';
import {
  convertResepQtyToBaseStock,
  formatDecimalId,
  formatVialDanMl,
  roundQty,
} from '../lib/pharmacyVialUtils';
import {
  MasterObatItem,
  ObservasiHasilAkhir,
  ObservasiItem,
  ObservasiLogItem,
  ResepObatItem,
  WbpItem,
} from '../types';
import {
  OBSERVASI_HASIL_OPTIONS,
  dateToInputFormat,
  formatObservasiDuration,
  formatObservasiResepSummary,
  formatVitalSummary,
  getObservasiStatusLabel,
  getWitaDateIndo,
  hasObservasiLogContent,
  inputFormatToDate,
  normalizeObservasiResepItems,
  store,
  useStoreSync,
} from '../lib/storage';
import { getWitaTimeHHmm } from '../lib/visitTimeUtils';
import {
  matchesPreparedTextQuery,
  normalizeSearchText,
  prepareSearchQuery,
  searchWbpList,
} from '../lib/patientSearch';
import { exportObservasiPasienToExcel, exportRekapObservasiToExcel } from '../lib/excelExport';
import { exportReportToPdf, printIsolatedReport } from '../lib/pdfReport';
import { exportReportToWord } from '../lib/wordReport';
import {
  buildObservasiPatientReportOptions,
  buildObservasiRekapReportOptions,
} from '../lib/observasiReport';
import { confirmDialog, showToast } from '../lib/feedback';

interface ObservasiPageProps {
  onOpenMedicalRecord: (wbp: WbpItem) => void;
  onRefreshData?: () => void;
}

type StatusFilter = 'aktif' | 'selesai' | 'semua';

export default function ObservasiPage({ onOpenMedicalRecord, onRefreshData }: ObservasiPageProps) {
  const storeVersion = useStoreSync();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('aktif');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');

  // Log entry form (for selected observation)
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [logTanggal, setLogTanggal] = useState<string>(getWitaDateIndo());
  const [logJam, setLogJam] = useState<string>(getWitaTimeHHmm());
  const [logTd, setLogTd] = useState('');
  const [logSuhu, setLogSuhu] = useState('');
  const [logNadi, setLogNadi] = useState('');
  const [logRr, setLogRr] = useState('');
  const [logSpo2, setLogSpo2] = useState('');
  const [logKeluhan, setLogKeluhan] = useState('');
  const [logPerkembangan, setLogPerkembangan] = useState('');
  const [logResepItems, setLogResepItems] = useState<ResepObatItem[]>([]);
  const [logPetugas, setLogPetugas] = useState('');
  const [showAddPostLogForClosed, setShowAddPostLogForClosed] = useState(false);

  const logPickerRef = useRef<ResepObatPickerHandle>(null);
  const newPickerRef = useRef<ResepObatPickerHandle>(null);

  // Edit info of selected session
  const [isEditingSessionInfo, setIsEditingSessionInfo] = useState(false);
  const [editAlasan, setEditAlasan] = useState('');
  const [editDiagnosa, setEditDiagnosa] = useState('');
  const [editKamar, setEditKamar] = useState('');
  const [editTanggalMulai, setEditTanggalMulai] = useState('');
  const [editJamMulai, setEditJamMulai] = useState('');

  // Modal: Tambah Observasi Langsung
  const [showAddModal, setShowAddModal] = useState(false);
  const [newNama, setNewNama] = useState('');
  const [newSelectedWbp, setNewSelectedWbp] = useState<WbpItem | null>(null);
  const [showNewWbpSuggestions, setShowNewWbpSuggestions] = useState(false);
  const [newKamar, setNewKamar] = useState('');
  const [newTanggalMulai, setNewTanggalMulai] = useState(getWitaDateIndo());
  const [newJamMulai, setNewJamMulai] = useState(getWitaTimeHHmm());
  const [newAlasan, setNewAlasan] = useState('');
  const [newDiagnosa, setNewDiagnosa] = useState('');
  const [newPetugas, setNewPetugas] = useState('');
  const [newTd, setNewTd] = useState('');
  const [newSuhu, setNewSuhu] = useState('');
  const [newNadi, setNewNadi] = useState('');
  const [newRr, setNewRr] = useState('');
  const [newSpo2, setNewSpo2] = useState('');
  const [newKeluhanAwal, setNewKeluhanAwal] = useState('');
  const [newPerkembanganAwal, setNewPerkembanganAwal] = useState('');
  const [newResepItems, setNewResepItems] = useState<ResepObatItem[]>([]);

  // Modal: Selesai Observasi
  const [finishTarget, setFinishTarget] = useState<ObservasiItem | null>(null);
  const [finishHasil, setFinishHasil] = useState<ObservasiHasilAkhir>('Membaik');
  const [finishCatatan, setFinishCatatan] = useState('');
  const [finishTanggal, setFinishTanggal] = useState(getWitaDateIndo());
  const [finishJam, setFinishJam] = useState(getWitaTimeHHmm());
  const [finishPetugas, setFinishPetugas] = useState('');

  const pengaturan = store.getPengaturan();
  const defaultPetugas =
    pengaturan.perawat_pemeriksa || pengaturan.dokter_penanggung_jawab || 'Petugas Klinik';

  const wbpList = useMemo(() => store.getWbpList(), [storeVersion]);
  const masterObatList = useMemo(() => store.getMasterObatList(false), [storeVersion]);
  const masterObatMap = useMemo(() => {
    const map = new Map<string, MasterObatItem>();
    for (let i = 0; i < masterObatList.length; i++) {
      map.set(masterObatList[i].id, masterObatList[i]);
    }
    return map;
  }, [masterObatList]);
  const allObservasi = useMemo(() => store.getObservasiList(false), [storeVersion]);
  const allLogs = useMemo(() => store.getAllObservasiLogs(), [storeVersion]);

  const logsByObsId = useMemo(() => {
    const map = new Map<string, ObservasiLogItem[]>();
    for (const log of allLogs) {
      let arr = map.get(log.observasi_id);
      if (!arr) {
        arr = [];
        map.set(log.observasi_id, arr);
      }
      arr.push(log);
    }
    return map;
  }, [allLogs]);

  const activeCount = useMemo(
    () => allObservasi.filter((o) => o.status === 'aktif').length,
    [allObservasi]
  );
  const completedCount = useMemo(
    () => allObservasi.filter((o) => o.status === 'selesai').length,
    [allObservasi]
  );

  const filteredObservasi = useMemo(() => {
    const prepared = prepareSearchQuery(searchQuery);
    return allObservasi.filter((obs) => {
      if (statusFilter === 'aktif' && obs.status !== 'aktif') return false;
      if (statusFilter === 'selesai' && obs.status !== 'selesai') return false;
      if (!prepared.norm && !prepared.compact) return true;
      const haystack = normalizeSearchText(
        [
          obs.nama,
          obs.nik,
          obs.kamar,
          obs.alasan_observasi,
          obs.diagnosa_awal,
          obs.hasil_akhir,
        ]
          .filter(Boolean)
          .join(' ')
      );
      return matchesPreparedTextQuery(haystack, prepared);
    });
  }, [allObservasi, statusFilter, searchQuery]);

  useEffect(() => {
    if (filteredObservasi.length === 0) {
      if (selectedId) setSelectedId('');
      return;
    }
    if (!filteredObservasi.some((o) => o.id === selectedId)) {
      setSelectedId(filteredObservasi[0].id);
    }
  }, [filteredObservasi, selectedId]);

  const selectedObs = useMemo(
    () => filteredObservasi.find((o) => o.id === selectedId) || allObservasi.find((o) => o.id === selectedId) || null,
    [filteredObservasi, allObservasi, selectedId]
  );

  const selectedLogs = useMemo(
    () => (selectedObs ? logsByObsId.get(selectedObs.id) || [] : []),
    [selectedObs, logsByObsId]
  );

  const latestLog = selectedLogs[0];

  const matchedSelectedWbp = useMemo(() => {
    if (!selectedObs) return null;
    if (selectedObs.wbp_id) {
      const byId = wbpList.find((w) => w.id === selectedObs.wbp_id);
      if (byId) return byId;
    }
    const cleanNik = (selectedObs.nik || '').trim().toLowerCase();
    if (cleanNik) {
      const byNik = wbpList.find((w) => (w.nik || '').trim().toLowerCase() === cleanNik);
      if (byNik) return byNik;
    }
    const cleanNama = selectedObs.nama.trim().toLowerCase();
    return wbpList.find((w) => w.nama.trim().toLowerCase() === cleanNama) || null;
  }, [selectedObs, wbpList]);

  const editingLogOldQtyByObat = useMemo(() => {
    const map = new Map<string, number>();
    if (!editingLogId) return map;
    const oldLog = selectedLogs.find((l) => l.id === editingLogId);
    if (!oldLog) return map;
    const oldItems = normalizeObservasiResepItems(oldLog, masterObatMap);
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
  }, [editingLogId, selectedLogs, masterObatMap]);

  const notifyLowStockAlerts = (items: ResepObatItem[]) => {
    if (items.length === 0) return;
    const lowAlerts: string[] = [];
    for (const item of items) {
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
        `Peringatan stok menipis/habis setelah pemakaian: ${lowAlerts.slice(0, 3).join(', ')}${
          lowAlerts.length > 3 ? ` (+${lowAlerts.length - 3} lainnya)` : ''
        }`,
        'warning'
      );
    }
  };

  useEffect(() => {
    setEditingLogId(null);
    setShowAddPostLogForClosed(false);
    setIsEditingSessionInfo(false);
    setLogTanggal(getWitaDateIndo());
    setLogJam(getWitaTimeHHmm());
    setLogTd('');
    setLogSuhu('');
    setLogNadi('');
    setLogRr('');
    setLogSpo2('');
    setLogKeluhan('');
    setLogPerkembangan('');
    setLogResepItems([]);
    setLogPetugas(defaultPetugas);
  }, [selectedObs?.id, defaultPetugas]);

  const newWbpSuggestions = useMemo(() => {
    if (!showNewWbpSuggestions) return [];
    return searchWbpList(wbpList, newNama, { limit: 8 });
  }, [wbpList, newNama, showNewWbpSuggestions]);

  const duplicateActiveForNewPatient = useMemo(() => {
    if (!showAddModal) return undefined;
    if (!newSelectedWbp && newNama.trim().length < 2) return undefined;
    return store.getActiveObservasiForPatient({
      wbpId: newSelectedWbp?.id,
      nik: newSelectedWbp?.nik,
      nama: newSelectedWbp?.nama || newNama,
    });
  }, [showAddModal, newSelectedWbp, newNama, storeVersion]);

  const resetAddModalForm = () => {
    setNewNama('');
    setNewSelectedWbp(null);
    setShowNewWbpSuggestions(false);
    setNewKamar('');
    setNewTanggalMulai(getWitaDateIndo());
    setNewJamMulai(getWitaTimeHHmm());
    setNewAlasan('');
    setNewDiagnosa('');
    setNewPetugas(defaultPetugas);
    setNewTd('');
    setNewSuhu('');
    setNewNadi('');
    setNewRr('');
    setNewSpo2('');
    setNewKeluhanAwal('');
    setNewPerkembanganAwal('');
    setNewResepItems([]);
  };

  const handleOpenAddModal = () => {
    resetAddModalForm();
    setShowAddModal(true);
  };

  const handleCreateObservasi = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (newSelectedWbp?.nama || newNama).trim();
    if (!cleanName) {
      showToast('Nama pasien wajib diisi.', 'warning');
      return;
    }

    const validNewResep = newResepItems.filter((r) => r.obat_id && Number(r.jumlah_diberikan) > 0);
    const missingSpuitObat = findMissingSpuitInResep(validNewResep, masterObatMap);
    if (missingSpuitObat) {
      showToast('Obat injeksi wajib disertai Spuit yang tersedia. Silakan pilih Spuit terlebih dahulu.', 'warning');
      newPickerRef.current?.openInjectionModal(missingSpuitObat, true);
      return;
    }

    try {
      const initialCandidate = {
        tekanan_darah: newTd,
        suhu: newSuhu,
        nadi: newNadi,
        pernapasan: newRr,
        spo2: newSpo2,
        keluhan: newKeluhanAwal,
        perkembangan: newPerkembanganAwal,
        resep_items: validNewResep,
        petugas: newPetugas,
        tanggal: newTanggalMulai,
        jam: newJamMulai,
      };
      const res = store.startObservasi(
        {
          wbp_id: newSelectedWbp?.id,
          nama: cleanName,
          nik: newSelectedWbp?.nik || '',
          kamar: newKamar || newSelectedWbp?.kamar || '',
          tanggal_mulai: newTanggalMulai,
          jam_mulai: newJamMulai,
          alasan_observasi: newAlasan,
          diagnosa_awal: newDiagnosa,
          petugas_mulai: newPetugas,
        },
        hasObservasiLogContent(initialCandidate) ? initialCandidate : undefined
      );
      setShowAddModal(false);
      setStatusFilter('aktif');
      setSelectedId(res.observasi.id);
      onRefreshData?.();
      showToast(`${res.observasi.nama} dimasukkan ke Ruang Observasi.`, 'success');
      notifyLowStockAlerts(validNewResep);
    } catch (err: any) {
      showToast(err?.message || 'Gagal memulai observasi pasien.', 'error');
    }
  };

  const handleStartEditSessionInfo = () => {
    if (!selectedObs) return;
    setEditAlasan(selectedObs.alasan_observasi || '');
    setEditDiagnosa(selectedObs.diagnosa_awal || '');
    setEditKamar(selectedObs.kamar || '');
    setEditTanggalMulai(selectedObs.tanggal_mulai || getWitaDateIndo());
    setEditJamMulai(selectedObs.jam_mulai || getWitaTimeHHmm());
    setIsEditingSessionInfo(true);
  };

  const handleSaveSessionInfo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedObs) return;
    try {
      store.updateObservasiInfo(selectedObs.id, {
        alasan_observasi: editAlasan,
        diagnosa_awal: editDiagnosa,
        kamar: editKamar,
        tanggal_mulai: editTanggalMulai,
        jam_mulai: editJamMulai,
      });
      setIsEditingSessionInfo(false);
      showToast('Informasi sesi observasi diperbarui.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal memperbarui info observasi.', 'error');
    }
  };

  const resetLogForm = () => {
    setEditingLogId(null);
    setLogTanggal(getWitaDateIndo());
    setLogJam(getWitaTimeHHmm());
    setLogTd('');
    setLogSuhu('');
    setLogNadi('');
    setLogRr('');
    setLogSpo2('');
    setLogKeluhan('');
    setLogPerkembangan('');
    setLogResepItems([]);
    setLogPetugas(defaultPetugas);
  };

  const handleSubmitLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedObs) return;

    const validResep = logResepItems.filter((r) => r.obat_id && Number(r.jumlah_diberikan) > 0);
    const missingSpuitObat = findMissingSpuitInResep(validResep, masterObatMap);
    if (missingSpuitObat) {
      showToast('Obat injeksi wajib disertai Spuit yang tersedia. Silakan pilih Spuit terlebih dahulu.', 'warning');
      logPickerRef.current?.openInjectionModal(missingSpuitObat, true);
      return;
    }

    const payload = {
      tanggal: logTanggal,
      jam: logJam,
      tekanan_darah: logTd,
      suhu: logSuhu,
      nadi: logNadi,
      pernapasan: logRr,
      spo2: logSpo2,
      keluhan: logKeluhan,
      perkembangan: logPerkembangan,
      resep_items: validResep,
      petugas: logPetugas,
    };

    try {
      if (editingLogId) {
        store.updateObservasiLog(editingLogId, payload);
        showToast('Catatan pemantauan diperbarui.', 'success');
      } else {
        store.addObservasiLog(selectedObs.id, payload);
        showToast('Pemantauan berkala berhasil dicatat.', 'success');
      }
      resetLogForm();
      setShowAddPostLogForClosed(false);
      onRefreshData?.();
      notifyLowStockAlerts(validResep);
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan catatan pemantauan.', 'warning');
    }
  };

  const handleStartEditLog = (log: ObservasiLogItem) => {
    setEditingLogId(log.id);
    setLogTanggal(log.tanggal || getWitaDateIndo());
    setLogJam(log.jam || getWitaTimeHHmm());
    setLogTd(log.tekanan_darah || '');
    setLogSuhu(log.suhu !== undefined && log.suhu !== null ? String(log.suhu) : '');
    setLogNadi(log.nadi !== undefined && log.nadi !== null ? String(log.nadi) : '');
    setLogRr(log.pernapasan !== undefined && log.pernapasan !== null ? String(log.pernapasan) : '');
    setLogSpo2(log.spo2 !== undefined && log.spo2 !== null ? String(log.spo2) : '');
    setLogKeluhan(log.keluhan || '');
    setLogPerkembangan(log.perkembangan || '');
    setLogResepItems(normalizeObservasiResepItems(log, masterObatMap));
    setLogPetugas(log.petugas || defaultPetugas);
    setShowAddPostLogForClosed(true);
  };

  const handleDeleteLog = async (log: ObservasiLogItem) => {
    const ok = await confirmDialog({
      title: 'Hapus Catatan Pemantauan',
      message: `Hapus entri pemantauan tanggal ${log.tanggal} pukul ${log.jam} WITA?`,
      confirmLabel: 'Hapus Entri',
      tone: 'danger',
    });
    if (!ok) return;
    store.deleteObservasiLog(log.id);
    if (editingLogId === log.id) {
      resetLogForm();
    }
    onRefreshData?.();
    showToast('Catatan pemantauan dihapus.', 'success');
  };

  const handleOpenFinishModal = (obs: ObservasiItem) => {
    setFinishTarget(obs);
    setFinishHasil('Membaik');
    setFinishCatatan('');
    setFinishTanggal(getWitaDateIndo());
    setFinishJam(getWitaTimeHHmm());
    setFinishPetugas(pengaturan.dokter_penanggung_jawab || defaultPetugas);
  };

  const handleConfirmFinish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!finishTarget) return;
    try {
      const finished = store.finishObservasi(finishTarget.id, {
        hasil_akhir: finishHasil,
        catatan_akhir: finishCatatan,
        tanggal_selesai: finishTanggal,
        jam_selesai: finishJam,
        petugas_selesai: finishPetugas,
      });
      setFinishTarget(null);
      onRefreshData?.();
      showToast(
        `Observasi ${finished.nama} ditutup (${finished.hasil_akhir}).`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal menutup observasi.', 'error');
    }
  };

  const handleDeleteObservasi = async (obs: ObservasiItem) => {
    const ok = await confirmDialog({
      title: 'Hapus Sesi Observasi',
      message: `Hapus seluruh data observasi pasien "${obs.nama}" beserta ${
        (logsByObsId.get(obs.id) || []).length
      } catatan pemantauannya? Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus Sesi',
      tone: 'danger',
    });
    if (!ok) return;
    store.deleteObservasi(obs.id);
    onRefreshData?.();
    showToast(`Sesi observasi ${obs.nama} dihapus.`, 'success');
  };

  const getStatusFilterLabel = () =>
    statusFilter === 'aktif'
      ? 'Sedang Dipantau'
      : statusFilter === 'selesai'
        ? 'Selesai'
        : 'Semua';

  const handlePrintPatientReport = () => {
    if (!selectedObs) return;
    printIsolatedReport(
      buildObservasiPatientReportOptions({
        obs: selectedObs,
        logs: selectedLogs,
        masterObatMap,
        dokterDefault: pengaturan.dokter_penanggung_jawab,
        klinikName: pengaturan.nama_klinik,
      })
    );
  };

  const handlePdfPatientReport = async () => {
    if (!selectedObs) return;
    try {
      await exportReportToPdf(
        buildObservasiPatientReportOptions({
          obs: selectedObs,
          logs: selectedLogs,
          masterObatMap,
          dokterDefault: pengaturan.dokter_penanggung_jawab,
          klinikName: pengaturan.nama_klinik,
        })
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyiapkan PDF lembar observasi.', 'error');
    }
  };

  const handleWordPatientReport = async () => {
    if (!selectedObs) return;
    try {
      await exportReportToWord(
        buildObservasiPatientReportOptions({
          obs: selectedObs,
          logs: selectedLogs,
          masterObatMap,
          dokterDefault: pengaturan.dokter_penanggung_jawab,
          klinikName: pengaturan.nama_klinik,
        })
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyiapkan dokumen Word lembar observasi.', 'error');
    }
  };

  const handlePrintRekapReport = () => {
    printIsolatedReport(
      buildObservasiRekapReportOptions({
        items: filteredObservasi,
        allLogs,
        filterLabel: getStatusFilterLabel(),
        masterObatMap,
        dokterDefault: pengaturan.dokter_penanggung_jawab,
        klinikName: pengaturan.nama_klinik,
      })
    );
  };

  const handlePdfRekapReport = async () => {
    try {
      await exportReportToPdf(
        buildObservasiRekapReportOptions({
          items: filteredObservasi,
          allLogs,
          filterLabel: getStatusFilterLabel(),
          masterObatMap,
          dokterDefault: pengaturan.dokter_penanggung_jawab,
          klinikName: pengaturan.nama_klinik,
        })
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyiapkan PDF rekap observasi.', 'error');
    }
  };

  const handleWordRekapReport = async () => {
    try {
      await exportReportToWord(
        buildObservasiRekapReportOptions({
          items: filteredObservasi,
          allLogs,
          filterLabel: getStatusFilterLabel(),
          masterObatMap,
          dokterDefault: pengaturan.dokter_penanggung_jawab,
          klinikName: pengaturan.nama_klinik,
        })
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyiapkan dokumen Word rekap observasi.', 'error');
    }
  };

  const getStatusTextColor = (obs: ObservasiItem) => {
    if (obs.status === 'aktif') return 'text-amber-700 dark:text-amber-400';
    if (obs.hasil_akhir === 'Rujuk') return 'text-rose-700 dark:text-rose-400';
    if (obs.hasil_akhir === 'Rawat Jalan') return 'text-sky-700 dark:text-sky-400';
    return 'text-emerald-700 dark:text-emerald-400';
  };

  const hasilMeta: Record<ObservasiHasilAkhir, { desc: string; border: string; activeBg: string }> = {
    Membaik: {
      desc: 'Kondisi stabil, keluhan teratasi & kembali ke blok hunian',
      border: 'border-emerald-300 dark:border-emerald-800',
      activeBg: 'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200',
    },
    'Rawat Jalan': {
      desc: 'Observasi selesai, dilanjutkan kontrol & obat rawat jalan',
      border: 'border-sky-300 dark:border-sky-800',
      activeBg: 'bg-sky-50/90 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200',
    },
    Rujuk: {
      desc: 'Memerlukan penanganan lanjutan di RS / Faskes rujukan',
      border: 'border-rose-300 dark:border-rose-800',
      activeBg: 'bg-rose-50/90 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200',
    },
  };

  const canShowLogForm =
    Boolean(selectedObs) &&
    (selectedObs!.status === 'aktif' || showAddPostLogForClosed || editingLogId !== null);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Pelayanan Klinis"
        title="Ruang Observasi Pasien"
        meta={
          <span>
            {activeCount} sedang dipantau · {completedCount} selesai · {allLogs.length} catatan TTV
          </span>
        }
        description="Pemantauan berkala tanda vital, keluhan pasien, dan perkembangan kondisi hingga dinyatakan Membaik, Rawat Jalan, atau Rujuk."
        actions={
          <>
            <button
              type="button"
              onClick={handlePrintRekapReport}
              className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Cetak A4 rekap observasi dengan Kop IMIPAS & editor tanda tangan"
            >
              <Printer className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Cetak A4</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePdfRekapReport()}
              className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Ekspor PDF Portrait rekap observasi"
            >
              <FileDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void handleWordRekapReport()}
              className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Ekspor Word (.docx) Portrait rekap observasi"
            >
              <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Word</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportRekapObservasiToExcel(filteredObservasi, allLogs, getStatusFilterLabel());
                showToast('Rekap observasi Excel berhasil diunduh.', 'success');
              }}
              className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Observasi</span>
            </button>
          </>
        }
        toolbar={
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama pasien, NIK, kamar, alasan, atau diagnosa..."
                className="w-full pl-8 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-0.5 self-start sm:self-auto">
              {(
                [
                  { id: 'aktif' as StatusFilter, label: `Sedang Dipantau (${activeCount})` },
                  { id: 'selesai' as StatusFilter, label: `Riwayat Selesai (${completedCount})` },
                  { id: 'semua' as StatusFilter, label: `Semua (${allObservasi.length})` },
                ] as const
              ).map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        }
      />

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Daftar Pasien ({filteredObservasi.length})</span>
            </h2>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">Pilih pasien</span>
          </div>

          {filteredObservasi.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
              {filteredObservasi.map((obs) => {
                const logs = logsByObsId.get(obs.id) || [];
                const latest = logs[0];
                const vitalsStr = formatVitalSummary(latest);
                const isSelected = selectedObs?.id === obs.id;

                return (
                  <button
                    key={obs.id}
                    type="button"
                    onClick={() => setSelectedId(obs.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors space-y-1.5 ${
                      isSelected
                        ? 'bg-teal-50/80 dark:bg-teal-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {obs.nama}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                          Kamar {obs.kamar || '-'} · {obs.tanggal_mulai} {obs.jam_mulai}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold shrink-0 inline-flex items-center gap-1.5 ${getStatusTextColor(obs)}`}
                      >
                        {obs.status === 'aktif' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                        )}
                        <span>{getObservasiStatusLabel(obs)}</span>
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {obs.alasan_observasi || obs.diagnosa_awal || 'Pemantauan klinis berkala'}
                    </p>

                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums truncate">
                        {vitalsStr || 'Belum ada TTV tercatat'}
                      </span>
                      <span className="font-mono tabular-nums shrink-0 text-slate-400 dark:text-slate-500">
                        {formatObservasiDuration(obs)} · {logs.length} log
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-8 text-center space-y-2.5">
              <HeartPulse className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {statusFilter === 'aktif'
                  ? 'Tidak ada pasien yang sedang diobservasi'
                  : 'Belum ada data observasi sesuai filter'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Centang "Masuk Observasi" saat mencatat kunjungan di Input Harian atau klik tombol Tambah Observasi di atas.
              </p>
              <button
                type="button"
                onClick={handleOpenAddModal}
                className="mt-1 px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Observasi</span>
              </button>
            </div>
          )}
        </section>

        {/* Right Detail */}
        <section className="lg:col-span-8 space-y-5 min-w-0">
          {selectedObs ? (
            <>
              {/* Patient Header & Actions */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {matchedSelectedWbp ? (
                        <button
                          type="button"
                          onClick={() => onOpenMedicalRecord(matchedSelectedWbp)}
                          className="text-base sm:text-lg font-bold text-slate-900 dark:text-white hover:text-teal-700 dark:hover:text-teal-400 text-left underline decoration-dotted underline-offset-4"
                          title="Buka Kartu Rekam Medis Pasien"
                        >
                          {selectedObs.nama}
                        </button>
                      ) : (
                        <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                          {selectedObs.nama}
                        </h2>
                      )}
                      <span
                        className={`text-xs font-semibold inline-flex items-center gap-1.5 ${getStatusTextColor(selectedObs)}`}
                      >
                        {selectedObs.status === 'aktif' && (
                          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                        )}
                        <span>{getObservasiStatusLabel(selectedObs)}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span>NIK {selectedObs.nik || '-'}</span>
                      <span>·</span>
                      <span>Kamar {selectedObs.kamar || '-'}</span>
                      <span>·</span>
                      <span>
                        Mulai {selectedObs.tanggal_mulai} · {selectedObs.jam_mulai} WITA
                      </span>
                      <span>·</span>
                      <span className="text-slate-700 dark:text-slate-300 font-semibold">
                        Durasi {formatObservasiDuration(selectedObs)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handlePrintPatientReport}
                      className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      title="Cetak A4 lembar observasi pasien"
                    >
                      <Printer className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>Cetak A4</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePdfPatientReport()}
                      className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      title="Ekspor PDF Portrait lembar observasi pasien"
                    >
                      <FileDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleWordPatientReport()}
                      className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      title="Ekspor Word (.docx) Portrait lembar observasi pasien"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Word</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportObservasiPasienToExcel(selectedObs, selectedLogs);
                        showToast('Lembar observasi pasien diekspor ke Excel.', 'success');
                      }}
                      className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Excel</span>
                    </button>
                    {selectedObs.status === 'aktif' && (
                      <button
                        type="button"
                        onClick={() => handleOpenFinishModal(selectedObs)}
                        className="px-3.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Selesai Observasi</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteObservasi(selectedObs)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors shrink-0"
                      title="Hapus sesi observasi"
                      aria-label="Hapus sesi observasi"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Alasan & Diagnosa Awal / Outcome */}
                {!isEditingSessionInfo ? (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                    <div className="space-y-1 min-w-0">
                      <div>
                        <span className="text-slate-400 dark:text-slate-500">Alasan observasi: </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {selectedObs.alasan_observasi || '-'}
                        </span>
                        {selectedObs.diagnosa_awal && (
                          <span className="text-slate-500 dark:text-slate-400">
                            {' '}
                            · Diagnosa awal: {selectedObs.diagnosa_awal}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Petugas mulai: {selectedObs.petugas_mulai || '-'}
                        {selectedObs.status === 'selesai' && (
                          <>
                            {' '}
                            · Ditutup {selectedObs.tanggal_selesai || '-'} {selectedObs.jam_selesai || ''} WITA
                            oleh {selectedObs.petugas_selesai || '-'}
                          </>
                        )}
                      </div>
                      {selectedObs.status === 'selesai' && selectedObs.catatan_akhir && (
                        <div className="mt-1.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                          <span className="font-semibold">Catatan Akhir ({selectedObs.hasil_akhir}): </span>
                          <span>{selectedObs.catatan_akhir}</span>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleStartEditSessionInfo}
                      className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>Ubah Info Sesi</span>
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSaveSessionInfo}
                    className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Alasan Observasi
                        </label>
                        <input
                          type="text"
                          value={editAlasan}
                          onChange={(e) => setEditAlasan(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Diagnosa Awal
                        </label>
                        <input
                          type="text"
                          value={editDiagnosa}
                          onChange={(e) => setEditDiagnosa(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Kamar
                        </label>
                        <input
                          type="text"
                          value={editKamar}
                          onChange={(e) => setEditKamar(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Tanggal Mulai
                        </label>
                        <input
                          type="date"
                          value={dateToInputFormat(editTanggalMulai)}
                          onChange={(e) => setEditTanggalMulai(inputFormatToDate(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Jam Mulai (WITA)
                        </label>
                        <input
                          type="time"
                          value={editJamMulai}
                          onChange={(e) => setEditJamMulai(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingSessionInfo(false)}
                        className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg"
                      >
                        Simpan Info
                      </button>
                    </div>
                  </form>
                )}

                {/* TTV Terakhir Strip */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Tanda Vital Terakhir
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                      {latestLog ? `${latestLog.tanggal} · ${latestLog.jam} WITA` : 'Belum ada pemantauan'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800 overflow-hidden bg-slate-50/50 dark:bg-slate-800/30">
                    <div className="p-2.5">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Tekanan Darah</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                        {latestLog?.tekanan_darah || '—'}
                        {latestLog?.tekanan_darah && (
                          <span className="text-[10px] font-normal text-slate-400 ml-1">mmHg</span>
                        )}
                      </div>
                    </div>
                    <div className="p-2.5">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Suhu Tubuh</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                        {typeof latestLog?.suhu === 'number'
                          ? `${String(latestLog.suhu).replace('.', ',')}`
                          : '—'}
                        {typeof latestLog?.suhu === 'number' && (
                          <span className="text-[10px] font-normal text-slate-400 ml-0.5">°C</span>
                        )}
                      </div>
                    </div>
                    <div className="p-2.5">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Nadi</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                        {typeof latestLog?.nadi === 'number' ? latestLog.nadi : '—'}
                        {typeof latestLog?.nadi === 'number' && (
                          <span className="text-[10px] font-normal text-slate-400 ml-1">x/mnt</span>
                        )}
                      </div>
                    </div>
                    <div className="p-2.5">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Pernapasan (RR)</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                        {typeof latestLog?.pernapasan === 'number' ? latestLog.pernapasan : '—'}
                        {typeof latestLog?.pernapasan === 'number' && (
                          <span className="text-[10px] font-normal text-slate-400 ml-1">x/mnt</span>
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 col-span-2 sm:col-span-1">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">SpO₂</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                        {typeof latestLog?.spo2 === 'number' ? `${latestLog.spo2}%` : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Catat Pemantauan Berkala Form */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Stethoscope className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      {editingLogId ? 'Ubah Catatan Pemantauan Berkala' : 'Catat Pemantauan Berkala'}
                    </h3>
                  </div>

                  {selectedObs.status === 'selesai' && !canShowLogForm && (
                    <button
                      type="button"
                      onClick={() => setShowAddPostLogForClosed(true)}
                      className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Catatan Susulan</span>
                    </button>
                  )}
                </div>

                {canShowLogForm ? (
                  <form onSubmit={handleSubmitLog} className="space-y-3.5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Tanggal
                        </label>
                        <input
                          type="date"
                          value={dateToInputFormat(logTanggal)}
                          onChange={(e) => setLogTanggal(inputFormatToDate(e.target.value))}
                          className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Jam (WITA)
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="time"
                            value={logJam}
                            onChange={(e) => setLogJam(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setLogTanggal(getWitaDateIndo());
                              setLogJam(getWitaTimeHHmm());
                            }}
                            className="px-2 py-2 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 shrink-0"
                            title="Setel ke waktu WITA sekarang"
                          >
                            Kini
                          </button>
                        </div>
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Petugas Pemeriksa
                        </label>
                        <input
                          type="text"
                          value={logPetugas}
                          onChange={(e) => setLogPetugas(e.target.value)}
                          placeholder="Nama perawat / dokter"
                          className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    {/* 5 Vital Inputs */}
                    <div>
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        Tanda Vital (TTV)
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        <div>
                          <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                            TD (mmHg)
                          </label>
                          <input
                            type="text"
                            value={logTd}
                            onChange={(e) => setLogTd(e.target.value)}
                            placeholder="120/80"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                            Suhu (°C)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={30}
                            max={45}
                            value={logSuhu}
                            onChange={(e) => setLogSuhu(e.target.value)}
                            placeholder="36.8"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                            Nadi (x/mnt)
                          </label>
                          <input
                            type="number"
                            min={20}
                            max={260}
                            value={logNadi}
                            onChange={(e) => setLogNadi(e.target.value)}
                            placeholder="82"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                            Pernapasan (x/mnt)
                          </label>
                          <input
                            type="number"
                            min={5}
                            max={80}
                            value={logRr}
                            onChange={(e) => setLogRr(e.target.value)}
                            placeholder="20"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                            SpO₂ (%)
                          </label>
                          <input
                            type="number"
                            min={40}
                            max={100}
                            value={logSpo2}
                            onChange={(e) => setLogSpo2(e.target.value)}
                            placeholder="98"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Pemakaian Obat / Terapi Saat Pemantauan (Sama dengan Input Harian) */}
                    <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                      <ResepObatPicker
                        ref={logPickerRef}
                        value={logResepItems}
                        onChange={setLogResepItems}
                        masterObatList={masterObatList}
                        tanggal={logTanggal}
                        editingOldQtyByObat={editingLogOldQtyByObat}
                        headingTitle="Pemakaian Obat / Terapi Saat Pemantauan (Opsional)"
                        headingSubtitle="Multi-obat, paket infus otomatis, salep/tetes klinik, serta dosis suntik & spuit"
                        showAturanPakai
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Keluhan Pasien
                        </label>
                        <textarea
                          rows={2}
                          value={logKeluhan}
                          onChange={(e) => setLogKeluhan(e.target.value)}
                          placeholder="Contoh: Pusing berkurang, mual masih ada..."
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Catatan Perkembangan / Tindakan
                        </label>
                        <textarea
                          rows={2}
                          value={logPerkembangan}
                          onChange={(e) => setLogPerkembangan(e.target.value)}
                          placeholder="Contoh: Kompres hangat, cairan infus lancar, pasien kooperatif..."
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {(editingLogId || selectedObs.status === 'selesai') && (
                        <button
                          type="button"
                          onClick={() => {
                            resetLogForm();
                            setShowAddPostLogForClosed(false);
                          }}
                          className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                        >
                          Batal
                        </button>
                      )}
                      <button
                        type="submit"
                        className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{editingLogId ? 'Simpan Perubahan' : 'Simpan Pemantauan'}</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sesi observasi telah ditutup ({getObservasiStatusLabel(selectedObs)}). Klik{' '}
                    <strong>Ubah</strong> pada riwayat atau <strong>Tambah Catatan Susulan</strong> jika perlu melengkapi catatan.
                  </p>
                )}
              </div>

              {/* Chronological Log Timeline */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
                <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>Riwayat Pemantauan Kronologis ({selectedLogs.length} entri)</span>
                  </h3>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">Terbaru di atas</span>
                </div>

                {selectedLogs.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedLogs.map((log) => (
                      <div key={log.id} className="p-4 sm:px-5 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                              {log.tanggal} · {log.jam} WITA
                            </span>
                            <span className="text-slate-300 dark:text-slate-700">|</span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Petugas: {log.petugas || '-'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleStartEditLog(log)}
                              className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>Ubah</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteLog(log)}
                              className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </div>

                        {formatVitalSummary(log) && (
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 font-mono tabular-nums text-[11px]">
                            <div>
                              <span className="text-slate-400 font-sans block text-[10px]">TD</span>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {log.tekanan_darah || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 font-sans block text-[10px]">Suhu</span>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {typeof log.suhu === 'number'
                                  ? `${String(log.suhu).replace('.', ',')} °C`
                                  : '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 font-sans block text-[10px]">Nadi</span>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {typeof log.nadi === 'number' ? `${log.nadi} x/mnt` : '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 font-sans block text-[10px]">RR</span>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {typeof log.pernapasan === 'number' ? `${log.pernapasan} x/mnt` : '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 font-sans block text-[10px]">SpO₂</span>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {typeof log.spo2 === 'number' ? `${log.spo2}%` : '—'}
                              </span>
                            </div>
                          </div>
                        )}

                        {(() => {
                          const medItems = normalizeObservasiResepItems(log, masterObatMap);
                          if (medItems.length === 0) return null;
                          return (
                            <div className="p-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800/80 text-xs flex items-start gap-2">
                              <Pill className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                              <div className="space-y-0.5 min-w-0 flex-1">
                                <div className="text-[11px] font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                                  {formatObservasiResepSummary(medItems, masterObatMap)}
                                </div>
                                {medItems.some((m) => m.potong_stok === false || m.is_auto_bundle) && (
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                    {medItems
                                      .filter((m) => m.potong_stok === false || m.is_auto_bundle)
                                      .map((m) =>
                                        m.potong_stok === false
                                          ? `${m.obat_nama || m.nama_obat || 'Obat'} (pemakaian klinik)`
                                          : `${m.obat_nama || m.nama_obat || 'Obat'} (paket infus)`
                                      )
                                      .join(' · ')}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                              Keluhan Pasien
                            </div>
                            <p className="text-slate-800 dark:text-slate-200 mt-0.5 leading-relaxed">
                              {log.keluhan || '-'}
                            </p>
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                              Catatan Perkembangan
                            </div>
                            <p className="text-slate-800 dark:text-slate-200 mt-0.5 leading-relaxed">
                              {log.perkembangan || '-'}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 text-center text-xs text-slate-400 dark:text-slate-500">
                    Belum ada catatan TTV atau perkembangan pasien untuk sesi ini. Gunakan formulir di atas untuk mencatat pemantauan pertama.
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 p-10 text-center space-y-2">
              <Activity className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                Belum Ada Pasien Dipilih
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Pilih pasien dari daftar di sebelah kiri untuk memantau Tanda Vital (TTV), keluhan pasien, dan perkembangan, atau mulai observasi baru.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Modal: Tambah Observasi Langsung */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto print:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddModal(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Tambah Pasien Observasi"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Mulai Observasi Pasien Langsung
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Tutup modal tambah observasi"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateObservasi} className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="relative">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Pasien (Cari WBP atau ketik nama) *
                </label>
                <input
                  type="text"
                  required
                  value={newNama}
                  onFocus={() => setShowNewWbpSuggestions(true)}
                  onChange={(e) => {
                    setNewNama(e.target.value);
                    setNewSelectedWbp(null);
                    setShowNewWbpSuggestions(true);
                  }}
                  placeholder="Ketik nama atau NIK warga binaan..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
                {showNewWbpSuggestions && newWbpSuggestions.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {newWbpSuggestions.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => {
                          setNewSelectedWbp(w);
                          setNewNama(w.nama);
                          setNewKamar(w.kamar || '');
                          setShowNewWbpSuggestions(false);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-teal-50 dark:hover:bg-teal-950/40 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">{w.nama}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            NIK: {w.nik || '-'} · {w.blok || '-'} / Kamar {w.kamar || '-'}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {duplicateActiveForNewPatient && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">
                        Pasien sudah aktif dipantau sejak {duplicateActiveForNewPatient.tanggal_mulai}{' '}
                        {duplicateActiveForNewPatient.jam_mulai} WITA
                      </div>
                      <div className="text-[11px] opacity-90 mt-0.5">
                        Lanjutkan pencatatan TTV pada sesi aktif tersebut agar tidak terjadi duplikasi.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddModal(false);
                      setStatusFilter('aktif');
                      setSelectedId(duplicateActiveForNewPatient.id);
                    }}
                    className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-semibold shrink-0"
                  >
                    Lihat Sesi
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Kamar / Sel</label>
                  <input
                    type="text"
                    value={newKamar}
                    onChange={(e) => setNewKamar(e.target.value)}
                    placeholder="Misal: A-04"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    value={dateToInputFormat(newTanggalMulai)}
                    onChange={(e) => setNewTanggalMulai(inputFormatToDate(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Jam Mulai (WITA)
                  </label>
                  <input
                    type="time"
                    value={newJamMulai}
                    onChange={(e) => setNewJamMulai(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Alasan / Indikasi Observasi
                  </label>
                  <input
                    type="text"
                    value={newAlasan}
                    onChange={(e) => setNewAlasan(e.target.value)}
                    placeholder="Contoh: Demam tinggi 39°C, lemas, pantau tiap 2 jam"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Diagnosa Awal / Petugas
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newDiagnosa}
                      onChange={(e) => setNewDiagnosa(e.target.value)}
                      placeholder="Diagnosa awal"
                      className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={newPetugas}
                      onChange={(e) => setNewPetugas(e.target.value)}
                      placeholder="Petugas"
                      className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Tanda Vital &amp; Kondisi Awal (Opsional)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={newTd}
                    onChange={(e) => setNewTd(e.target.value)}
                    placeholder="TD (120/80)"
                    className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={newSuhu}
                    onChange={(e) => setNewSuhu(e.target.value)}
                    placeholder="Suhu (°C)"
                    className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    value={newNadi}
                    onChange={(e) => setNewNadi(e.target.value)}
                    placeholder="Nadi"
                    className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    value={newRr}
                    onChange={(e) => setNewRr(e.target.value)}
                    placeholder="RR"
                    className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    value={newSpo2}
                    onChange={(e) => setNewSpo2(e.target.value)}
                    placeholder="SpO2 (%)"
                    className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={newKeluhanAwal}
                    onChange={(e) => setNewKeluhanAwal(e.target.value)}
                    placeholder="Keluhan saat mulai observasi"
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={newPerkembanganAwal}
                    onChange={(e) => setNewPerkembanganAwal(e.target.value)}
                    placeholder="Tindakan / catatan awal"
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <ResepObatPicker
                  ref={newPickerRef}
                  value={newResepItems}
                  onChange={setNewResepItems}
                  masterObatList={masterObatList}
                  tanggal={newTanggalMulai}
                  headingTitle="Pemakaian Obat Awal (Opsional)"
                  headingSubtitle="Sama persis dengan Input Harian (multi-obat, paket infus, salep/tetes, suntik & spuit)"
                  showAturanPakai
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={Boolean(duplicateActiveForNewPatient)}
                  className="px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
                >
                  Mulai Pemantauan Observasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Selesai Observasi */}
      {finishTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto print:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFinishTarget(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Tutup Sesi Observasi"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Selesai Observasi Pasien
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFinishTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmFinish} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="font-bold text-slate-900 dark:text-white">{finishTarget.nama}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  Mulai {finishTarget.tanggal_mulai} {finishTarget.jam_mulai} WITA · Durasi{' '}
                  {formatObservasiDuration(finishTarget)}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Pilih Hasil Akhir Observasi *
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {OBSERVASI_HASIL_OPTIONS.map((opt) => {
                    const active = finishHasil === opt;
                    const meta = hasilMeta[opt];
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setFinishHasil(opt)}
                        className={`p-3 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 ${
                          active
                            ? `${meta.border} ${meta.activeBg}`
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div>
                          <div className="font-bold text-xs flex items-center gap-1.5">
                            {opt === 'Rujuk' && <Hospital className="w-3.5 h-3.5 text-rose-600" />}
                            <span>{opt}</span>
                          </div>
                          <div className="text-[11px] opacity-80 mt-0.5">{meta.desc}</div>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full border shrink-0 mt-0.5 flex items-center justify-center ${
                            active
                              ? 'border-teal-600 bg-teal-600 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Selesai
                  </label>
                  <input
                    type="date"
                    value={dateToInputFormat(finishTanggal)}
                    onChange={(e) => setFinishTanggal(inputFormatToDate(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Jam Selesai (WITA)
                  </label>
                  <input
                    type="time"
                    value={finishJam}
                    onChange={(e) => setFinishJam(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Petugas / Dokter Penutup
                </label>
                <input
                  type="text"
                  value={finishPetugas}
                  onChange={(e) => setFinishPetugas(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Akhir / Rencana Tindak Lanjut
                </label>
                <textarea
                  rows={2}
                  value={finishCatatan}
                  onChange={(e) => setFinishCatatan(e.target.value)}
                  placeholder="Contoh: TD stabil 120/80, suhu turun 36.7°C, pasien kembali ke kamar."
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFinishTarget(null)}
                  className="px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg"
                >
                  Tutup Observasi ({finishHasil})
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
