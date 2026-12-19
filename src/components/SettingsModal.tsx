/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  KeyRound,
  BookOpen,
  RefreshCw,
  UploadCloud,
  Clock,
  Palette,
  FileText,
  Trash2,
  Check,
  ShieldAlert,
  AlertCircle,
  Plus,
  Archive,
  RotateCcw,
  Download,
  FileSpreadsheet,
  Pill,
} from 'lucide-react';
import { formatDateTimeWita, formatJamWita, getWitaDateParts, store, useStoreSync } from '../lib/storage';
import { exportYearlyArchiveToExcel } from '../lib/excelExport';
import { confirmDialog, showToast } from '../lib/feedback';
import { ArchiveYearSummary, BatchConfig } from '../types';
import ReferencesManager from './ReferencesManager';
import SidbUpdater from './SidbUpdater';
import DataImporter from './DataImporter';
import PageHeader from './ui/PageHeader';
import {
  BATCH_MONTH_SUGGESTIONS,
  BATCH_YEAR_OPTIONS,
  formatBatchNameWithYear,
  isSystemBatchName,
} from '../lib/batchBpjsUtils';

export type SettingsSubTab =
  | 'keamanan'
  | 'referensi'
  | 'update_sidb'
  | 'impor_ekspor'
  | 'sering_berobat'
  | 'batch'
  | 'arsip'
  | 'audit'
  | 'sampah'
  | 'hapus_semua';

export default function SettingsModal() {
  const storeVersion = useStoreSync();
  const [activeTab, setActiveTab] = useState<SettingsSubTab>('keamanan');

  // Keamanan: Ganti Password
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passMsg, setPassMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Sering Berobat
  const pengaturan = store.getPengaturan();
  const [batasKali, setBatasKali] = useState(pengaturan.batas_sering_berobat_kali);
  const [periodeHari, setPeriodeHari] = useState(pengaturan.periode_sering_hari);
  const [seringMsg, setSeringMsg] = useState(false);

  // Batches
  const [batches, setBatches] = useState<BatchConfig[]>(pengaturan.batches);
  const [newBatchName, setNewBatchName] = useState('');
  const [newBatchYear, setNewBatchYear] = useState<number>(() => getWitaDateParts().year || 2026);
  const [newBatchColor, setNewBatchColor] = useState('#F9CB9C');

  // Keep form settings synced if updated from another device
  useEffect(() => {
    const latest = store.getPengaturan();
    setBatasKali(latest.batas_sering_berobat_kali);
    setPeriodeHari(latest.periode_sering_hari);
    setBatches(latest.batches);
  }, [storeVersion]);

  // Soft Deleted Visits (Trash bin) & Audit logs & Archive
  const deletedVisitsCount = store.getRawKunjungan().filter((k) => k.dihapus).length;
  const deletedVisits =
    activeTab === 'sampah' ? store.getCalculatedKunjungan(true).filter((k) => k.dihapus) : [];
  const auditLogs = store.getAuditLogs();
  const archiveYears = store.getArchiveYearSummaries();
  const currentYearWita = getWitaDateParts().year;
  const [archiveBusyYear, setArchiveBusyYear] = useState<number | null>(null);
  const [downloadArchiveBusyKey, setDownloadArchiveBusyKey] = useState<string | null>(null);
  const [isLoadingArchiveYears, setIsLoadingArchiveYears] = useState(false);
  const [resetStockWithMutasiClear, setResetStockWithMutasiClear] = useState(false);

  useEffect(() => {
    if (activeTab !== 'arsip') return;
    let active = true;
    setIsLoadingArchiveYears(true);
    void store.fetchArchiveYears().finally(() => {
      if (active) setIsLoadingArchiveYears(false);
    });
    return () => {
      active = false;
    };
  }, [activeTab]);

  // Handle Change Password
  const [isChangingPass, setIsChangingPass] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);

    if (!currentPass) {
      setPassMsg({ type: 'error', text: 'Kata sandi saat ini wajib diisi.' });
      return;
    }

    if (newPass.length < 6) {
      setPassMsg({ type: 'error', text: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }

    if (newPass !== confirmPass) {
      setPassMsg({ type: 'error', text: 'Konfirmasi kata sandi tidak cocok.' });
      return;
    }

    setIsChangingPass(true);
    try {
      const result = await store.changePassword(currentPass, newPass);
      if (result.success) {
        setPassMsg({ type: 'success', text: result.message });
        showToast(result.message, 'success');
        setCurrentPass('');
        setNewPass('');
        setConfirmPass('');
      } else {
        setPassMsg({ type: 'error', text: result.message });
      }
    } finally {
      setIsChangingPass(false);
    }
  };

  // Handle Save Sering Berobat
  const handleSaveSering = (e: React.FormEvent) => {
    e.preventDefault();
    const clampedBatas = Math.max(1, Math.min(50, Math.round(Number(batasKali) || 7)));
    const clampedPeriode = Math.max(1, Math.min(90, Math.round(Number(periodeHari) || 7)));
    setBatasKali(clampedBatas);
    setPeriodeHari(clampedPeriode);
    store.updatePengaturan({
      batas_sering_berobat_kali: clampedBatas,
      periode_sering_hari: clampedPeriode,
    });
    setSeringMsg(true);
    setTimeout(() => setSeringMsg(false), 2500);
  };

  // Handle Add Batch
  const handleAddBatch = (e: React.FormEvent) => {
    e.preventDefault();
    const formattedName = formatBatchNameWithYear(newBatchName, newBatchYear);
    if (!formattedName) {
      showToast('Nama batch BPJS wajib diisi (misal: Januari).', 'warning');
      return;
    }
    const duplicate = batches.some((b) => b.nama.toLowerCase() === formattedName.toLowerCase());
    if (duplicate) {
      showToast(`Batch BPJS "${formattedName}" sudah tersedia.`, 'warning');
      return;
    }
    const updated = [...batches, { nama: formattedName, warna: newBatchColor }];
    setBatches(updated);
    store.updatePengaturan({ batches: updated });
    setNewBatchName('');
    showToast(`Batch BPJS "${formattedName}" berhasil ditambahkan.`, 'success');
  };

  const handleDeleteBatch = (nama: string) => {
    const updated = batches.filter((b) => b.nama !== nama);
    setBatches(updated);
    store.updatePengaturan({ batches: updated });
  };

  const handleRestoreVisit = (id: string) => {
    store.restoreKunjungan(id);
  };

  const handlePermanentDelete = async (id: string) => {
    const linkedObs = store.getObservasiByKunjunganId(id, true);
    const ok = await confirmDialog({
      title: 'Hapus Permanen Kunjungan',
      message: linkedObs
        ? 'Data kunjungan beserta sesi observasi & pemakaian obat yang terhubung tidak dapat dipulihkan kembali setelah dihapus permanen. Lanjutkan?'
        : 'Data kunjungan yang dihapus permanen tidak dapat dipulihkan kembali. Lanjutkan?',
      confirmLabel: 'Hapus Permanen',
      tone: 'danger',
    });
    if (ok) {
      store.permanentDeleteKunjungan(id);
      showToast('Data kunjungan dihapus permanen.', 'success');
    }
  };

  // State for data clearance feedback
  const [clearActionMsg, setClearActionMsg] = useState<string | null>(null);

  const handleClearAllVisits = async () => {
    const ok = await confirmDialog({
      title: 'Hapus Semua Riwayat Kunjungan',
      message: 'Apakah Anda yakin ingin MENGHAPUS SEMUA data kunjungan harian beserta resep obat, sesi observasi, dan log observasi terkait (stok obat otomatis dipulihkan)? Data identitas WBP akan tetap tersimpan.',
      confirmLabel: 'Hapus Semua Kunjungan',
      tone: 'warning',
    });
    if (ok) {
      await store.clearAllKunjungan();
      const msg = 'Semua catatan kunjungan harian beserta resep & observasi terkait berhasil dibersihkan di server dan semua perangkat.';
      setClearActionMsg(msg);
      showToast(msg, 'success');
    }
  };

  const handleClearAllWbp = async () => {
    const ok = await confirmDialog({
      title: 'Hapus Seluruh Data WBP',
      message: 'Apakah Anda yakin ingin MENGHAPUS SEMUA data WBP beserta seluruh riwayat kunjungan, resep obat, sesi observasi, dan log observasi terkait? Tindakan ini tidak dapat dibatalkan.',
      confirmLabel: 'Hapus Semua WBP',
      tone: 'danger',
    });
    if (ok) {
      await store.clearAllWbp();
      const msg = 'Seluruh data WBP beserta kunjungan, resep, dan observasi terkait berhasil dihapus di server dan semua perangkat.';
      setClearActionMsg(msg);
      showToast(msg, 'success');
    }
  };

  const handleClearStokMutasi = async () => {
    const mutasiCount = store.getStokMutasiList().length;
    const ok = await confirmDialog({
      title: resetStockWithMutasiClear
        ? 'Hapus Mutasi Stok & Nolkan Saldo Obat'
        : 'Hapus Riwayat Mutasi Stok & Opname',
      message: resetStockWithMutasiClear
        ? `Sebanyak ${mutasiCount.toLocaleString('id-ID')} riwayat mutasi stok & opname akan dihapus PERMANEN dan saldo stok saat ini pada seluruh Master Obat akan disetel ulang ke 0. Master daftar obat dan resep kunjungan tetap tersimpan.`
        : `Sebanyak ${mutasiCount.toLocaleString('id-ID')} riwayat mutasi stok & opname akan dihapus PERMANEN. Saldo stok saat ini pada Master Obat tidak berubah.`,
      confirmLabel: resetStockWithMutasiClear ? 'Hapus & Nolkan Stok' : 'Hapus Riwayat Mutasi',
      tone: resetStockWithMutasiClear ? 'danger' : 'warning',
    });
    if (ok) {
      await store.clearStokMutasi(resetStockWithMutasiClear);
      const msg = resetStockWithMutasiClear
        ? 'Riwayat mutasi stok berhasil dihapus dan saldo stok obat disetel ke 0 di semua perangkat.'
        : 'Riwayat mutasi stok & opname berhasil dihapus (saldo stok Master Obat tetap terjaga).';
      setClearActionMsg(msg);
      showToast(msg, 'success');
    }
  };

  const handleClearAllFarmasi = async () => {
    const obatCount = store.getMasterObatList().length;
    const resepCount = store.getResepObatList().length;
    const mutasiCount = store.getStokMutasiList().length;
    const ok = await confirmDialog({
      title: 'Hapus Seluruh Data Farmasi',
      message: `Tindakan ini akan MENGHAPUS PERMANEN ${obatCount.toLocaleString('id-ID')} Master Obat, ${resepCount.toLocaleString('id-ID')} Resep Obat, dan ${mutasiCount.toLocaleString('id-ID')} Riwayat Mutasi Stok di server dan semua perangkat. Data WBP dan Kunjungan Medis tetap aman.`,
      confirmLabel: 'Hapus Semua Data Farmasi',
      tone: 'danger',
    });
    if (ok) {
      await store.clearAllFarmasi();
      const msg = 'Seluruh data Farmasi (Master Obat, Resep Obat, dan Mutasi Stok) berhasil dihapus di server dan semua perangkat.';
      setClearActionMsg(msg);
      showToast(msg, 'success');
    }
  };

  const handleFactoryReset = async () => {
    const ok = await confirmDialog({
      title: 'Reset Data Pabrik',
      message: 'Ini akan mengembalikan data klinik ke data awal pabrik (contoh bawaan). Kata sandi Klinik yang sudah diubah serta data Kamtib (pelanggaran & riwayat pindah kamar) tetap dipertahankan. Lanjutkan?',
      confirmLabel: 'Reset Sekarang',
      tone: 'danger',
    });
    if (ok) {
      await store.resetAllData();
      const msg = 'Sistem berhasil di-reset ke konfigurasi awal di server dan semua perangkat.';
      setClearActionMsg(msg);
      showToast(msg, 'success');
    }
  };

  const handleArchiveYear = async (row: ArchiveYearSummary) => {
    const { year, activeCount, deletedCount } = row;
    const mutasiActive = row.mutasiActiveCount || 0;
    const isCurrentYear = year === currentYearWita;
    const totalKunjungan = activeCount + deletedCount;
    const ok = await confirmDialog({
      title: `Arsipkan Data Tahun ${year}`,
      message: isCurrentYear
        ? `Tahun ${year} adalah tahun berjalan saat ini. Sebanyak ${totalKunjungan} kunjungan dan ${mutasiActive} mutasi stok akan dipindahkan ke arsip (saldo Master Obat saat ini tidak berubah). Data tetap muncul di Rekam Medis, Rekap Bulanan, Laporan Obat, dan Backup. Lanjutkan?`
        : `Sebanyak ${totalKunjungan} catatan kunjungan dan ${mutasiActive} riwayat mutasi stok tahun ${year} akan dipindahkan ke arsip agar tampilan harian tetap ringan (saldo Master Obat saat ini tetap utuh). Data dapat dilihat kembali atau dipulihkan kapan saja. Lanjutkan?`,
      confirmLabel: `Arsipkan Tahun ${year}`,
      tone: isCurrentYear ? 'warning' : 'primary',
    });
    if (!ok) return;

    setArchiveBusyYear(year);
    try {
      const res = await store.archiveYear(year, 'all');
      if (res.success) {
        showToast(
          `Berhasil mengarsipkan ${res.archivedCount} kunjungan & ${res.archivedMutasiCount} mutasi stok tahun ${year}.`,
          'success'
        );
      } else {
        showToast(res.message || `Gagal mengarsipkan tahun ${year}.`, 'error');
      }
    } finally {
      setArchiveBusyYear(null);
    }
  };

  const handleRestoreArchiveYear = async (row: ArchiveYearSummary) => {
    const { year, archivedCount } = row;
    const mutasiArchived = row.mutasiArchivedCount || 0;
    const ok = await confirmDialog({
      title: `Pulihkan Arsip Tahun ${year}`,
      message: `Sebanyak ${archivedCount} kunjungan dan ${mutasiArchived} mutasi stok arsip tahun ${year} akan dikembalikan ke daftar aktif (Input Harian, Dashboard & Kartu Stok). Lanjutkan?`,
      confirmLabel: `Pulihkan Tahun ${year}`,
      tone: 'primary',
    });
    if (!ok) return;

    setArchiveBusyYear(year);
    try {
      const res = await store.restoreArchiveYear(year, 'all');
      if (res.success) {
        showToast(
          `Berhasil memulihkan ${res.restoredCount} kunjungan & ${res.restoredMutasiCount} mutasi stok tahun ${year} ke data aktif.`,
          'success'
        );
      } else {
        showToast(res.message || `Gagal memulihkan arsip tahun ${year}.`, 'error');
      }
    } finally {
      setArchiveBusyYear(null);
    }
  };

  const handleDownloadYearArchive = async (year: number, format: 'json' | 'xlsx') => {
    const key = `${year}-${format}`;
    setDownloadArchiveBusyKey(key);
    try {
      const pkg = await store.fetchArchiveYearPackage(year);
      if (format === 'json') {
        const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `ARSIP_TAHUN_${year}_KLINIK_DOMPU.json`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else {
        exportYearlyArchiveToExcel(pkg);
      }
      showToast(
        `Paket arsip tahun ${year} (${format.toUpperCase()}) berhasil diunduh: ${pkg.kunjungan.length} kunjungan, ${pkg.resep_obat.length} resep, ${pkg.stok_obat_mutasi.length} mutasi stok.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || `Gagal mengunduh paket arsip tahun ${year}.`, 'error');
    } finally {
      setDownloadArchiveBusyKey(null);
    }
  };

  const totalArchivedVisits = archiveYears.reduce((sum, row) => sum + row.archivedCount, 0);
  const totalArchivedMutasi = archiveYears.reduce((sum, row) => sum + (row.mutasiArchivedCount || 0), 0);
  const totalArchivedAll = totalArchivedVisits + totalArchivedMutasi;

  const tabGroups: {
    groupLabel: string;
    items: { id: SettingsSubTab; label: string; icon: any; count?: number; danger?: boolean }[];
  }[] = [
    {
      groupLabel: 'Keamanan & Preferensi',
      items: [
        { id: 'keamanan', label: 'Ganti Kata Sandi', icon: KeyRound },
        { id: 'sering_berobat', label: 'Batas Sering Berobat', icon: Clock },
        { id: 'batch', label: 'Daftar Batch BPJS', icon: Palette },
      ],
    },
    {
      groupLabel: 'Master & Sinkronisasi',
      items: [
        { id: 'referensi', label: 'Referensi ICD-10', icon: BookOpen },
        { id: 'update_sidb', label: 'Update WBP (SIDB)', icon: RefreshCw },
        { id: 'impor_ekspor', label: 'Impor & Ekspor Cadangan', icon: UploadCloud },
      ],
    },
    {
      groupLabel: 'Arsip & Riwayat',
      items: [
        { id: 'arsip', label: 'Arsip Data Tahunan', icon: Archive, count: totalArchivedAll },
        { id: 'audit', label: 'Riwayat Audit Log', icon: FileText, count: auditLogs.length },
        { id: 'sampah', label: 'Kotak Sampah', icon: Trash2, count: deletedVisitsCount },
      ],
    },
    {
      groupLabel: 'Zona Berbahaya',
      items: [
        { id: 'hapus_semua', label: 'Hapus & Bersihkan Data', icon: Trash2, danger: true },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administrasi"
        title="Pengaturan Sistem & Master Data"
        meta={
          <span className="tabular-nums">
            {totalArchivedAll.toLocaleString('id-ID')} arsip · {auditLogs.length.toLocaleString('id-ID')} log · {deletedVisitsCount.toLocaleString('id-ID')} sampah
          </span>
        }
        description="Kelola kredensial akun, kamus keluhan ICD-10, sinkronisasi SIDB, arsip tahunan, cadangan data, dan preferensi klinis."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 p-3 space-y-4 lg:sticky lg:top-20">
          {tabGroups.map((group) => (
            <div key={group.groupLabel} className="space-y-1">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                {group.groupLabel}
              </div>
              <div className="space-y-0.5">
                {group.items.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`w-full px-2.5 py-2 rounded-lg text-xs transition-colors flex items-center justify-between gap-2 text-left ${
                        isActive
                          ? tab.danger
                            ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-semibold border border-rose-200/80 dark:border-rose-900'
                            : 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 font-semibold border border-teal-200/80 dark:border-teal-800/70'
                          : tab.danger
                            ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/30 font-medium border border-transparent'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70 font-medium border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive
                              ? tab.danger
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-teal-700 dark:text-teal-400'
                              : tab.danger
                                ? 'text-rose-500 dark:text-rose-400'
                                : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{tab.label}</span>
                      </span>
                      {tab.count !== undefined && tab.count > 0 && (
                        <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        <div className="lg:col-span-9 min-w-0 space-y-6">

      {/* SUB-TAB 1: GANTI KATA SANDI */}
      {activeTab === 'keamanan' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 max-w-lg shadow-xs space-y-4">
          <div className="p-3 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/60 text-xs text-teal-900 dark:text-teal-200 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Keamanan Akun Klinik Bersama</p>
              <p className="text-[11px] text-teal-700 dark:text-teal-400 mt-0.5">
                Semua petugas menggunakan akun bersama ini. Ganti kata sandi secara berkala demi menjaga keamanan rekam medis warga binaan.
              </p>
            </div>
          </div>

          {passMsg && (
            <div
              className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                passMsg.type === 'success'
                  ? 'bg-teal-100 text-teal-900 border border-teal-200'
                  : 'bg-rose-100 text-rose-900 border border-rose-200'
              }`}
            >
              {passMsg.type === 'success' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              <span>{passMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Kata Sandi Saat Ini *
              </label>
              <input
                type="password"
                required
                value={currentPass}
                onChange={(e) => setCurrentPass(e.target.value)}
                placeholder="Masukkan kata sandi lama"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Kata Sandi Baru *
              </label>
              <input
                type="password"
                required
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Ulangi Kata Sandi Baru *
              </label>
              <input
                type="password"
                required
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="Konfirmasi kata sandi baru"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={isChangingPass}
              className="w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-semibold text-xs rounded-lg transition-colors shadow-xs"
            >
              {isChangingPass ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
            </button>
          </form>
        </div>
      )}

      {/* SUB-TAB 2: REFERENSI ICD-10 & KAMUS KELUHAN (MOVED HERE) */}
      {activeTab === 'referensi' && <ReferencesManager />}

      {/* SUB-TAB 3: UPDATE WBP DARI SIDB (MOVED HERE) */}
      {activeTab === 'update_sidb' && <SidbUpdater />}

      {/* SUB-TAB 4: IMPOR & EKSPOR CADANGAN (MOVED HERE) */}
      {activeTab === 'impor_ekspor' && <DataImporter />}

      {/* SUB-TAB 5: BATAS SERING BEROBAT */}
      {activeTab === 'sering_berobat' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 max-w-lg shadow-xs space-y-4">
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Ambang Batas "Sering Berobat"
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Warga binaan yang berobat melebihi frekuensi ini akan ditandai dengan peringatan khusus pada formulir dan rekap klinis.
            </p>
          </div>

          {seringMsg && (
            <div className="p-3 rounded-lg bg-teal-100 text-teal-900 text-xs flex items-center gap-2">
              <Check className="w-4 h-4" />
              <span>Pengaturan ambang batas berhasil disimpan.</span>
            </div>
          )}

          <form onSubmit={handleSaveSering} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Batas Jumlah Kunjungan (Kali)
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={batasKali}
                  onChange={(e) => setBatasKali(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Periode Rentang Waktu (Hari)
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={periodeHari}
                  onChange={(e) => setPeriodeHari(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-400 italic">
              Standar klinis Lapas: 7 kali dalam rentang 7 hari terakhir.
            </p>

            <button
              type="submit"
              className="py-2 px-5 bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs rounded-lg shadow-xs"
            >
              Simpan Pengaturan
            </button>
          </form>
        </div>
      )}

      {/* SUB-TAB 6: BATCH BPJS & WARNA PENANDA */}
      {activeTab === 'batch' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Daftar Batch BPJS & Warna Penanda
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Warna ini digunakan secara konsisten pada DATA_WBP, Input Harian, dan Dashboard BPJS.
            </p>
          </div>

          <div className="space-y-2">
            {batches.map((b) => (
              <div
                key={b.nama}
                className="p-3 rounded-lg border flex items-center justify-between text-xs"
                style={{
                  backgroundColor: `${b.warna}22`,
                  borderColor: `${b.warna}88`,
                }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-4 h-4 rounded border shrink-0"
                    style={{ backgroundColor: b.warna, borderColor: '#64748B' }}
                  />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{b.nama}</span>
                    <span className="font-mono text-slate-400 text-[11px] ml-2">({b.warna})</span>
                  </div>
                </div>

                {!isSystemBatchName(b.nama) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteBatch(b.nama)}
                    className="text-slate-400 hover:text-rose-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Add Batch Form */}
          <form onSubmit={handleAddBatch} className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[200px]">
                <input
                  type="text"
                  list="bpjs-month-suggestions"
                  placeholder="Nama Bulan / Batch (misal: Januari)"
                  value={newBatchName}
                  onChange={(e) => setNewBatchName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
                <datalist id="bpjs-month-suggestions">
                  {BATCH_MONTH_SUGGESTIONS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
              <select
                value={newBatchYear}
                onChange={(e) => setNewBatchYear(Number(e.target.value))}
                aria-label="Tahun Batch BPJS"
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white"
              >
                {BATCH_YEAR_OPTIONS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
              <input
                type="color"
                value={newBatchColor}
                onChange={(e) => setNewBatchColor(e.target.value)}
                title="Warna penanda batch"
                className="w-10 h-8 rounded border border-slate-300 cursor-pointer"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Batch</span>
              </button>
            </div>
            {newBatchName.trim() && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Format tersimpan:{' '}
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {formatBatchNameWithYear(newBatchName, newBatchYear)}
                </span>
              </p>
            )}
          </form>
        </div>
      )}

      {/* SUB-TAB 7: ARSIP KUNJUNGAN & MUTASI STOK PER TAHUN */}
      {activeTab === 'arsip' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Archive className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Arsip Kunjungan & Mutasi Stok per Tahun
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Arsipkan kunjungan serta riwayat mutasi stok tahun sebelumnya agar muat awal tetap cepat tanpa menghapus data, dan unduh paket arsip per tahun (JSON / Excel).
              </p>
            </div>
            <button
              type="button"
              disabled={isLoadingArchiveYears}
              onClick={() => {
                setIsLoadingArchiveYears(true);
                void store.fetchArchiveYears().finally(() => setIsLoadingArchiveYears(false));
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingArchiveYears ? 'animate-spin' : ''}`} />
              <span>Muat Ulang Ringkasan</span>
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/60 text-xs text-teal-900 dark:text-teal-200 space-y-1">
            <div className="font-semibold">Dampak Pengarsipan Tahunan:</div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-teal-800 dark:text-teal-300">
              <li>Kunjungan dan mutasi stok yang diarsipkan tidak dimuat pada sinkronisasi awal sehingga tabel Input Harian &amp; Riwayat Stok aktif tetap ringan.</li>
              <li>Saldo <strong>stok saat ini</strong> pada Master Obat <strong>tidak berubah</strong> saat mutasi stok diarsipkan atau dipulihkan.</li>
              <li>Riwayat pasien di <strong>Rekam Medis</strong>, laporan <strong>Rekap Bulanan</strong>, <strong>Laporan Obat</strong>, serta <strong>Backup Penuh JSON/Excel</strong> tetap menyertakan seluruh data arsip secara otomatis.</li>
            </ul>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-4 whitespace-nowrap">Tahun</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Kunjungan (Aktif / Sampah / Arsip)</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Mutasi Stok (Aktif / Arsip)</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi &amp; Unduh Paket</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {archiveYears.length > 0 ? (
                  archiveYears.map((row) => {
                    const isBusy = archiveBusyYear === row.year;
                    const isCurrentYear = row.year === currentYearWita;
                    const mutasiActive = row.mutasiActiveCount || 0;
                    const mutasiArchived = row.mutasiArchivedCount || 0;
                    const archivableTotal = row.activeCount + row.deletedCount + mutasiActive;
                    const archivedTotal = row.archivedCount + mutasiArchived;
                    const isDownloadingJson = downloadArchiveBusyKey === `${row.year}-json`;
                    const isDownloadingXlsx = downloadArchiveBusyKey === `${row.year}-xlsx`;
                    return (
                      <tr key={row.year} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white font-mono tabular-nums whitespace-nowrap">
                          <span>{row.year}</span>
                          {isCurrentYear && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-sans text-[10px] font-semibold">
                              Tahun Berjalan
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="text-slate-800 dark:text-slate-200">{row.activeCount.toLocaleString('id-ID')}</span>
                          <span className="text-slate-400 mx-1">/</span>
                          <span className="text-slate-500 dark:text-slate-400">{row.deletedCount.toLocaleString('id-ID')}</span>
                          <span className="text-slate-400 mx-1">/</span>
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">{row.archivedCount.toLocaleString('id-ID')}</span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="text-slate-800 dark:text-slate-200">{mutasiActive.toLocaleString('id-ID')}</span>
                          <span className="text-slate-400 mx-1">/</span>
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">{mutasiArchived.toLocaleString('id-ID')}</span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {archivableTotal > 0 && (
                              <button
                                type="button"
                                disabled={archiveBusyYear !== null || downloadArchiveBusyKey !== null}
                                onClick={() => void handleArchiveYear(row)}
                                className="px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                              >
                                <Archive className="w-3.5 h-3.5 shrink-0" />
                                <span>{isBusy ? 'Memproses...' : 'Arsipkan'}</span>
                              </button>
                            )}
                            {archivedTotal > 0 && (
                              <button
                                type="button"
                                disabled={archiveBusyYear !== null || downloadArchiveBusyKey !== null}
                                onClick={() => void handleRestoreArchiveYear(row)}
                                className="px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50 text-indigo-800 dark:text-indigo-200 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                              >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                <span>{isBusy ? 'Memproses...' : 'Pulihkan'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={archiveBusyYear !== null || downloadArchiveBusyKey !== null}
                              onClick={() => void handleDownloadYearArchive(row.year, 'json')}
                              title={`Unduh Paket Arsip JSON Tahun ${row.year}`}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                            >
                              <Download className="w-3.5 h-3.5 shrink-0" />
                              <span>{isDownloadingJson ? 'Unduh...' : 'JSON'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={archiveBusyYear !== null || downloadArchiveBusyKey !== null}
                              onClick={() => void handleDownloadYearArchive(row.year, 'xlsx')}
                              title={`Unduh Paket Arsip Excel Tahun ${row.year}`}
                              className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 disabled:opacity-50 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                              <span>{isDownloadingXlsx ? 'Unduh...' : 'Excel'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      {isLoadingArchiveYears ? 'Memuat ringkasan tahun kunjungan & mutasi...' : 'Belum ada catatan kunjungan atau mutasi stok.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 8: AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Riwayat Perubahan & Audit Log Petugas ({auditLogs.length} Entri)
            </h3>
          </div>

          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 font-semibold border-b">
                <tr>
                  <th className="py-2 px-3 w-40">Waktu</th>
                  <th className="py-2 px-3 w-36">Aksi</th>
                  <th className="py-2 px-3">Rincian Perubahan</th>
                  <th className="py-2 px-3 w-32">Perangkat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.length > 0 ? (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {formatDateTimeWita(log.waktu)}
                      </td>
                      <td className="py-2 px-3 font-bold text-teal-800 dark:text-teal-300">
                        {log.aksi}
                      </td>
                      <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                        {log.rincian}
                      </td>
                      <td className="py-2 px-3 text-slate-400 text-[11px]">
                        {log.perangkat || '-'}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Belum ada riwayat aktivitas tercatat
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 8: KOTAK SAMPAH (SOFT DELETED) */}
      {activeTab === 'sampah' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Kotak Sampah Kunjungan (Bisa Dipulihkan)
            </h3>
            <p className="text-xs text-slate-500">
              Kunjungan yang terhapus secara lunak (beserta sesi observasi yang terhubung) dapat dikembalikan sewaktu-waktu tanpa kehilangan riwayat.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 font-semibold border-b">
                <tr>
                  <th className="py-2 px-3">Tanggal &amp; Jam</th>
                  <th className="py-2 px-4">Nama Pasien</th>
                  <th className="py-2 px-3">Keluhan</th>
                  <th className="py-2 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {deletedVisits.length > 0 ? (
                  deletedVisits.map((v) => {
                    const linkedObs = store.getObservasiByKunjunganId(v.id, true);
                    return (
                      <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                          <div>{v.tanggal}</div>
                          {formatJamWita(v.jam_kunjungan) && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatJamWita(v.jam_kunjungan)}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-4 font-bold">
                          <div>{v.nama}</div>
                          {linkedObs && (
                            <div className="text-[11px] font-normal text-amber-700 dark:text-amber-400 mt-0.5">
                              Termasuk sesi observasi ({linkedObs.tanggal_mulai}) — ikut dipulihkan/dihapus
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                          {[v.keluhan1, v.keluhan2, v.keluhan3].filter(Boolean).join(', ')}
                        </td>
                        <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleRestoreVisit(v.id)}
                            className="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded text-[11px] font-semibold"
                          >
                            Pulihkan
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePermanentDelete(v.id)}
                            className="px-2 py-1 text-rose-600 hover:underline text-[11px]"
                          >
                            Hapus Permanen
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Kotak sampah kosong. Tidak ada kunjungan yang dihapus.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 9: HAPUS SEMUA & BERSIHKAN DATA */}
      {activeTab === 'hapus_semua' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-rose-200 dark:border-rose-950/80 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-start gap-2.5">
              <Trash2 className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  Menu Hapus & Bersihkan Data Sistem
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Gunakan menu ini jika Anda ingin mengosongkan data lama sebelum mengimpor file baru yang bersih, atau mereset data uji coba.
                </p>
              </div>
            </div>

            {clearActionMsg && (
              <div className="p-3 rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 text-teal-900 dark:text-teal-200 text-xs flex items-center gap-2">
                <Check className="w-4 h-4 text-teal-600 shrink-0" />
                <span>{clearActionMsg}</span>
              </div>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {/* Opsi 1: Hapus Semua Kunjungan */}
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h4 className="font-semibold text-xs text-slate-900 dark:text-white">
                  Hapus Semua Riwayat Kunjungan Harian ({store.getRawKunjungan().length.toLocaleString('id-ID')} catatan)
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
                  Mengosongkan seluruh baris kunjungan harian beserta resep obat, sesi observasi, dan log observasi terkait (stok obat dipulihkan otomatis). Seluruh master data WBP, NIK, dan kamar tetap aman.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearAllVisits}
                className="px-4 py-2 bg-white hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-xs font-semibold rounded-lg shrink-0 transition-colors"
              >
                Hapus Semua Kunjungan
              </button>
            </div>

            {/* Opsi 2: Hapus Semua WBP */}
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h4 className="font-semibold text-xs text-slate-900 dark:text-white">
                  Hapus Semua Data Pasien WBP (<span className="font-mono tabular-nums">{store.getWbpList().length.toLocaleString('id-ID')}</span> orang)
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
                  Mengosongkan direktori warga binaan beserta kunjungan, resep obat, sesi observasi, dan log observasi terkait agar dapat diganti total dengan file DATA_WBP yang baru.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearAllWbp}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg shrink-0 whitespace-nowrap transition-colors"
              >
                Hapus Semua WBP
              </button>
            </div>

            {/* Opsi 3: Hapus Riwayat Mutasi Stok & Opname */}
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <Pill className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <h4 className="font-semibold text-xs text-slate-900 dark:text-white">
                    Hapus Riwayat Mutasi Stok &amp; Opname (<span className="font-mono tabular-nums">{store.getStokMutasiList().length.toLocaleString('id-ID')}</span> catatan aktif)
                  </h4>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl">
                  Membersihkan seluruh log stok masuk, stock opname, dan pemakaian klinik tanpa menghapus daftar Master Obat atau Resep Kunjungan.
                </p>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={resetStockWithMutasiClear}
                    onChange={(e) => setResetStockWithMutasiClear(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-rose-600 focus:ring-rose-500"
                  />
                  <span>Sekalian nolkan saldo stok saat ini pada seluruh Master Obat</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => void handleClearStokMutasi()}
                className="px-4 py-2 bg-white hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-xs font-semibold rounded-lg shrink-0 whitespace-nowrap transition-colors"
              >
                {resetStockWithMutasiClear ? 'Hapus Mutasi & Nolkan Stok' : 'Hapus Riwayat Mutasi'}
              </button>
            </div>

            {/* Opsi 4: Hapus Semua Data Farmasi */}
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h4 className="font-semibold text-xs text-slate-900 dark:text-white">
                  Hapus Seluruh Data Farmasi (<span className="font-mono tabular-nums">{store.getMasterObatList().length.toLocaleString('id-ID')}</span> obat · <span className="font-mono tabular-nums">{store.getResepObatList().length.toLocaleString('id-ID')}</span> resep)
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
                  Mengosongkan seluruh Master Obat, Resep Obat kunjungan, dan Riwayat Mutasi Stok untuk memulai stok farmasi baru dari nol. Data WBP dan catatan kunjungan tetap aman.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleClearAllFarmasi()}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg shrink-0 whitespace-nowrap transition-colors"
              >
                Hapus Semua Farmasi
              </button>
            </div>

            {/* Opsi 5: Factory Reset */}
            <div className="p-5 bg-rose-50/30 dark:bg-rose-950/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h4 className="font-semibold text-xs text-rose-800 dark:text-rose-300">
                  Reset Total Sistem ke Bawaan Awal (Factory Reset)
                </h4>
                <p className="text-xs text-rose-700/80 dark:text-rose-400 mt-1 max-w-xl">
                  Mengembalikan data klinik ke data percontohan standar bawaan. Kata sandi Klinik serta data Kamtib (pelanggaran &amp; riwayat pindah kamar) tetap dipertahankan.
                </p>
              </div>
              <button
                type="button"
                onClick={handleFactoryReset}
                className="px-4 py-2 bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg shrink-0 whitespace-nowrap transition-colors"
              >
                Reset ke Pengaturan Awal
              </button>
            </div>
          </div>
        </div>
      )}
        </div>
      </div>
    </div>
  );
}
