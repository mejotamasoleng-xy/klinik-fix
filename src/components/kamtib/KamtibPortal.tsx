/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ArrowRightLeft,
  ShieldAlert,
  RefreshCw,
  History,
  Archive,
  Sun,
  Moon,
  LogOut,
  KeyRound,
  Shield,
  DatabaseBackup,
  X,
} from 'lucide-react';
import type {
  KamtibWbpItem,
  PelanggaranWbpItem,
  RiwayatPindahKamarItem,
  SidbUpdateHistory,
} from '../../types';
import {
  clearCachedKamtibState,
  fetchKamtibStateConditional,
  getKamtibClientId,
  moveKamtibRoom,
  readCachedKamtibState,
} from '../../lib/kamtibApi';
import { getAuthToken } from '../../lib/auth';
import {
  BLOK_OPTIONS,
  ROOM_PRESETS_BY_BLOK,
  determineBlokFromKamar,
  formatRoomLocation,
  normalizeRoomText,
} from '../../lib/kamtibRoomUtils';
import { showToast } from '../../lib/feedback';
import KamtibDashboard from './KamtibDashboard';
import KamtibWbpDetailModal from './KamtibWbpDetailModal';
import KamtibArchiveModal from './KamtibArchiveModal';
import KamtibPasswordModal from './KamtibPasswordModal';
import KamtibGlobalSearch from './KamtibGlobalSearch';

const KamtibRoomManager = lazy(() => import('./KamtibRoomManager'));
const KamtibSidbUpdater = lazy(() => import('./KamtibSidbUpdater'));
const KamtibRoomLogs = lazy(() => import('./KamtibRoomLogs'));
const KamtibViolations = lazy(() => import('./KamtibViolations'));
const KamtibViolationModal = lazy(() =>
  import('./KamtibViolations').then((m) => ({ default: m.KamtibViolationModal }))
);
const KamtibArchiveView = lazy(() => import('./KamtibArchiveView'));
const KamtibBackupModal = lazy(() => import('./KamtibBackupModal'));

type KamtibTab = 'dashboard' | 'kamar' | 'pelanggaran' | 'sidb' | 'riwayat' | 'arsip';

interface KamtibPortalProps {
  username: string;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => void;
}

export default function KamtibPortal({
  username,
  darkMode,
  onToggleDarkMode,
  onLogout,
}: KamtibPortalProps) {
  const initialCacheRef = useRef(readCachedKamtibState());
  const currentVersionRef = useRef<number | null>(initialCacheRef.current?.version ?? null);
  const [activeTab, setActiveTab] = useState<KamtibTab>('dashboard');
  const [wbpList, setWbpList] = useState<KamtibWbpItem[]>(() => initialCacheRef.current?.wbp || []);
  const [sidbHistory, setSidbUpdateHistory] = useState<SidbUpdateHistory[]>(
    () => initialCacheRef.current?.sidb_history || []
  );
  const [roomLogs, setRoomLogs] = useState<RiwayatPindahKamarItem[]>(
    () => initialCacheRef.current?.room_logs || []
  );
  const [violations, setViolations] = useState<PelanggaranWbpItem[]>(
    () => initialCacheRef.current?.violations || []
  );
  const [loading, setLoading] = useState<boolean>(() => !initialCacheRef.current);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);

  // Shared cross-tab modals
  const [detailWbpId, setDetailWbpId] = useState<string | null>(null);
  const [archiveModal, setArchiveModal] = useState<{
    open: boolean;
    mode: 'archive' | 'edit';
    targets: KamtibWbpItem[];
  }>({ open: false, mode: 'archive', targets: [] });
  const [violationModal, setViolationModal] = useState<{
    open: boolean;
    preselectedWbp?: KamtibWbpItem | null;
    editing?: PelanggaranWbpItem | null;
  }>({ open: false });

  // Quick single-move modal (used when moving from Dashboard or Detail WBP)
  const [quickMoveTarget, setQuickMoveTarget] = useState<KamtibWbpItem | null>(null);
  const [qmBlok, setQmBlok] = useState<string>('Blok Bawah');
  const [qmKamar, setQmKamar] = useState<string>('');
  const [qmNote, setQmNote] = useState<string>('');
  const [qmSaving, setQmSaving] = useState(false);

  const loadData = useCallback(async (silent = false, forceFresh = false) => {
    const hasExistingData = currentVersionRef.current !== null;
    if (!silent && !hasExistingData) setLoading(true);
    setRefreshing(true);
    try {
      const result = await fetchKamtibStateConditional(
        forceFresh ? null : currentVersionRef.current
      );
      if (!result.notModified) {
        const state = result.data;
        currentVersionRef.current = state.version;
        setWbpList(state.wbp || []);
        setSidbUpdateHistory(state.sidb_history || []);
        setRoomLogs(state.room_logs || []);
        setViolations(state.violations || []);
      }
    } catch (err: any) {
      if (!silent && !hasExistingData) {
        showToast(err?.message || 'Gagal memuat data Kamtib.', 'error');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(Boolean(initialCacheRef.current));
  }, [loadData]);

  // Scoped real-time SSE listener (wbp / sidb_history / kamar_log / pelanggaran_wbp only)
  useEffect(() => {
    const token = getAuthToken();
    if (!token || typeof EventSource === 'undefined') return;

    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const currentToken = getAuthToken();
      if (!currentToken) return;
      es = new EventSource(`/api/events?token=${encodeURIComponent(currentToken)}`);
      es.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg?.type === 'sync' && msg.sourceClientId !== getKamtibClientId()) {
            if (
              typeof msg.version === 'number' &&
              currentVersionRef.current !== null &&
              msg.version <= currentVersionRef.current
            ) {
              return;
            }
            void loadData(true);
          }
        } catch {
          // ignore malformed event
        }
      };
      es.onerror = () => {
        es?.close();
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      es?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [loadData]);

  const detailWbp = useMemo(
    () => (detailWbpId ? wbpList.find((w) => w.id === detailWbpId) || null : null),
    [detailWbpId, wbpList]
  );

  const openQuickMove = (w: KamtibWbpItem) => {
    const k = normalizeRoomText(w.kamar || w.kamar_sidb);
    setQmBlok(w.blok || determineBlokFromKamar(k) || 'Blok Bawah');
    setQmKamar('');
    setQmNote('');
    setQuickMoveTarget(w);
  };

  const handleQuickMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickMoveTarget) return;
    const nextKamar = normalizeRoomText(qmKamar);
    if (!nextKamar) {
      showToast('Pilih atau ketik kamar tujuan terlebih dahulu.', 'warning');
      return;
    }
    const nextBlok = qmBlok.trim() || determineBlokFromKamar(nextKamar);
    setQmSaving(true);
    try {
      await moveKamtibRoom({
        wbpId: quickMoveTarget.id,
        kamarBaru: nextKamar,
        blokBaru: nextBlok,
        catatan: qmNote.trim(),
      });
      await loadData(true);
      showToast(
        `${quickMoveTarget.nama} dipindahkan ke ${formatRoomLocation(nextBlok, nextKamar)}.`,
        'success'
      );
      setQuickMoveTarget(null);
    } catch (err: any) {
      showToast(err?.message || 'Gagal memindahkan kamar.', 'error');
    } finally {
      setQmSaving(false);
    }
  };

  const navItems: {
    id: KamtibTab;
    label: string;
    shortLabel: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Dashboard',
      desc: 'Peta kamar & peringatan',
      icon: LayoutDashboard,
    },
    {
      id: 'kamar',
      label: 'Kelola Kamar WBP',
      shortLabel: 'Kamar',
      desc: 'Pindah kamar satuan & massal',
      icon: ArrowRightLeft,
    },
    {
      id: 'pelanggaran',
      label: 'Pelanggaran WBP',
      shortLabel: 'Pelanggaran',
      desc: 'Catat & pantau disiplin',
      icon: ShieldAlert,
    },
    {
      id: 'sidb',
      label: 'Update Data SIDB',
      shortLabel: 'SIDB',
      desc: 'Impor Excel/CSV data WBP',
      icon: RefreshCw,
    },
    {
      id: 'riwayat',
      label: 'Riwayat Pindah',
      shortLabel: 'Riwayat',
      desc: 'Log perpindahan & ekspor',
      icon: History,
    },
    {
      id: 'arsip',
      label: 'Arsip Bebas / Pindah',
      shortLabel: 'Arsip',
      desc: 'WBP keluar (tanpa hapus)',
      icon: Archive,
    },
  ];

  const activeLabel = navItems.find((n) => n.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col antialiased">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/emblem_imipas_icon.png"
            alt="Logo IMIPAS"
            referrerPolicy="no-referrer"
            className="w-8 h-8 object-contain shrink-0 select-none"
            onError={(e) => {
              const img = e.currentTarget as HTMLImageElement;
              if (!img.dataset.fallbackTried) {
                img.dataset.fallbackTried = '1';
                img.src = '/assets/emblem_imipas_hd.png';
              }
            }}
          />
          <div className="min-w-0 flex items-center gap-2 text-sm">
            <span className="font-bold text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              Lapas Dompu
            </span>
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
            <span className="text-xs font-medium text-amber-700 dark:text-amber-400 hidden sm:inline whitespace-nowrap shrink-0">
              Kamtib
            </span>
            <span className="text-slate-300 dark:text-slate-700 hidden md:inline">/</span>
            <span className="text-xs text-slate-500 dark:text-slate-400 hidden md:inline truncate">
              {activeLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadData(false, true)}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={refreshing ? 'Menyegarkan data…' : 'Muat ulang data'}
            aria-label="Muat ulang data"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-amber-600' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setBackupModalOpen(true)}
            className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            title="Backup & Restore Kamtib"
            aria-label="Backup & Restore Kamtib"
          >
            <DatabaseBackup className="w-4 h-4" />
            <span className="hidden sm:inline">Backup</span>
          </button>
          <button
            type="button"
            onClick={() => setPasswordModalOpen(true)}
            className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            title="Ganti Kata Sandi"
          >
            <KeyRound className="w-4 h-4" />
            <span className="hidden sm:inline">Ganti Sandi</span>
          </button>
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              clearCachedKamtibState();
              onLogout();
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            title="Keluar"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5 text-slate-900 dark:text-white">
              <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-amber-600 text-white flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">Portal Kamtib</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Akun: {username}
                </div>
              </div>
            </div>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl flex items-start gap-3 transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-amber-600 dark:text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      isActive ? 'text-amber-400 dark:text-white' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{item.label}</div>
                    <div
                      className={`text-[11px] truncate ${
                        isActive ? 'text-slate-300 dark:text-amber-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500">
            Integrasi Hunian WBP · Sinkron Otomatis
          </div>
        </aside>

        {/* Content Viewport */}
        <main className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-6 sm:py-6 lg:px-8 pb-24 lg:pb-10">
          <div className="max-w-[1440px] mx-auto">
            <KamtibGlobalSearch
              wbpList={wbpList}
              onSelectWbp={(w) => setDetailWbpId(w.id)}
              onRequestMove={openQuickMove}
              onOpenArchiveTab={() => setActiveTab('arsip')}
            />
            {activeTab === 'dashboard' && (
              <KamtibDashboard
                wbpList={wbpList}
                violations={violations}
                loading={loading}
                onSelectWbp={(w) => setDetailWbpId(w.id)}
                onRequestMove={openQuickMove}
                onRequestArchive={(w) =>
                  setArchiveModal({ open: true, mode: 'archive', targets: [w] })
                }
                onOpenViolationsTab={() => setActiveTab('pelanggaran')}
                onOpenAddViolation={() => setViolationModal({ open: true })}
                onOpenArchiveTab={() => setActiveTab('arsip')}
              />
            )}
            <Suspense
              fallback={
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Memuat modul…
                </div>
              }
            >
              {activeTab === 'kamar' && (
                <KamtibRoomManager
                  wbpList={wbpList}
                  loading={loading}
                  onUpdated={() => loadData(true)}
                  onSelectWbp={(w) => setDetailWbpId(w.id)}
                  onRequestArchive={(targets) =>
                    setArchiveModal({ open: true, mode: 'archive', targets })
                  }
                />
              )}
              {activeTab === 'pelanggaran' && (
                <KamtibViolations
                  wbpList={wbpList}
                  violations={violations}
                  loading={loading}
                  onUpdated={() => loadData(true)}
                  onSelectWbp={(w) => setDetailWbpId(w.id)}
                  onOpenAdd={() => setViolationModal({ open: true })}
                  onOpenEdit={(v) => setViolationModal({ open: true, editing: v })}
                />
              )}
              {activeTab === 'sidb' && (
                <KamtibSidbUpdater
                  wbpList={wbpList}
                  sidbHistory={sidbHistory}
                  onUpdated={() => loadData(true)}
                  onArchiveFlagged={(targets) =>
                    setArchiveModal({ open: true, mode: 'archive', targets })
                  }
                />
              )}
              {activeTab === 'riwayat' && (
                <KamtibRoomLogs logs={roomLogs} loading={loading} />
              )}
              {activeTab === 'arsip' && (
                <KamtibArchiveView
                  wbpList={wbpList}
                  loading={loading}
                  onUpdated={() => loadData(true)}
                  onSelectWbp={(w) => setDetailWbpId(w.id)}
                  onEditArchive={(w) =>
                    setArchiveModal({ open: true, mode: 'edit', targets: [w] })
                  }
                />
              )}
            </Suspense>
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi Portal Kamtib"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 grid grid-cols-6 pb-[env(safe-area-inset-bottom)]"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[54px] py-2 px-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
                isActive
                  ? 'text-amber-700 dark:text-amber-400 bg-amber-50/70 dark:bg-amber-950/30'
                  : 'text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-slate-800'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="truncate max-w-full leading-tight">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <footer className="hidden lg:block border-t border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 px-4 py-2.5 text-center text-[11px] text-slate-500 dark:text-slate-400">
        Lembaga Pemasyarakatan Kelas IIB Dompu · Seksi Kamtib
      </footer>

      {/* Shared Modals */}
      <KamtibWbpDetailModal
        wbp={detailWbp}
        roomLogs={roomLogs}
        violations={violations}
        onClose={() => setDetailWbpId(null)}
        onUpdated={() => loadData(true)}
        onRequestMove={openQuickMove}
        onRequestArchive={(w, mode) =>
          setArchiveModal({ open: true, mode, targets: [w] })
        }
        onRequestAddViolation={(w) =>
          setViolationModal({ open: true, preselectedWbp: w })
        }
      />

      <KamtibArchiveModal
        open={archiveModal.open}
        mode={archiveModal.mode}
        targets={archiveModal.targets}
        onClose={() => setArchiveModal({ open: false, mode: 'archive', targets: [] })}
        onSuccess={() => loadData(true)}
      />

      {violationModal.open && (
        <Suspense fallback={null}>
          <KamtibViolationModal
            open={violationModal.open}
            wbpList={wbpList}
            preselectedWbp={violationModal.preselectedWbp}
            editing={violationModal.editing}
            onClose={() => setViolationModal({ open: false })}
            onSaved={() => loadData(true)}
          />
        </Suspense>
      )}

      <KamtibPasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />

      {backupModalOpen && (
        <Suspense fallback={null}>
          <KamtibBackupModal
            open={backupModalOpen}
            wbpList={wbpList}
            roomLogs={roomLogs}
            violations={violations}
            sidbHistory={sidbHistory}
            onClose={() => setBackupModalOpen(false)}
            onRestored={() => loadData(true, true)}
          />
        </Suspense>
      )}

      {/* Quick Move Room Modal (triggered from Dashboard / Detail WBP) */}
      {quickMoveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pindah Kamar WBP"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pindah Kamar WBP
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {quickMoveTarget.nama} · Saat ini: {formatRoomLocation(quickMoveTarget.blok, quickMoveTarget.kamar)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickMoveTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickMoveSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Blok Tujuan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {BLOK_OPTIONS.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => {
                        setQmBlok(b);
                        setQmKamar('');
                      }}
                      className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        qmBlok === b
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-600 dark:border-amber-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Kamar Tujuan
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {(ROOM_PRESETS_BY_BLOK[qmBlok] || []).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQmKamar(preset)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                        normalizeRoomText(qmKamar) === preset
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={qmKamar}
                  onChange={(e) => setQmKamar(e.target.value)}
                  placeholder="Atau ketik nama kamar (otomatis huruf kapital)…"
                  className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Catatan (opsional)
                </label>
                <input
                  type="text"
                  value={qmNote}
                  onChange={(e) => setQmNote(e.target.value)}
                  placeholder="Contoh: Pemindahan penyesuaian blok…"
                  className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setQuickMoveTarget(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={qmSaving}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-700 disabled:opacity-50"
                >
                  {qmSaving ? 'Menyimpan…' : 'Simpan Perpindahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
