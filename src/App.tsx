/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useState, useEffect } from 'react';
import Header from './components/Header';
import Sidebar, { TabKey } from './components/Sidebar';
import LoginView from './components/LoginView';
import AppFeedbackHost from './components/AppFeedbackHost';
import { AUTH_CHANGED_EVENT, getCurrentSession, logoutSession } from './lib/auth';
import { showToast } from './lib/feedback';
import { getTodayFormatted, store, useStoreSync } from './lib/storage';
import type { AppRole, WbpItem } from './types';

// Keep infrequently used, data-heavy screens out of the initial bundle.
const DailyInput = lazy(() => import('./components/DailyInput'));
const ObservasiPage = lazy(() => import('./components/ObservasiPage'));
const WbpDirectory = lazy(() => import('./components/WbpDirectory'));
const MonthlyRecap = lazy(() => import('./components/MonthlyRecap'));
const BpjsDashboard = lazy(() => import('./components/BpjsDashboard'));
const Dashboard = lazy(() => import('./components/Dashboard'));
const DashboardObat = lazy(() => import('./components/DashboardObat'));
const MasterObat = lazy(() => import('./components/MasterObat'));
const StokObat = lazy(() => import('./components/StokObat'));
const LaporanObat = lazy(() => import('./components/LaporanObat'));
const LaporanStockOpname = lazy(() => import('./components/LaporanStockOpname'));
const LaporanPage = lazy(() => import('./components/LaporanPage'));
const SettingsModal = lazy(() => import('./components/SettingsModal'));
const MedicalRecordModal = lazy(() => import('./components/MedicalRecordModal'));
const KamtibPortal = lazy(() => import('./components/kamtib/KamtibPortal'));

export default function App() {
  const storeVersion = useStoreSync();
  const initialSession = getCurrentSession();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => initialSession !== null);
  const [userRole, setUserRole] = useState<AppRole | null>(() => initialSession?.role || null);
  const [username, setUsername] = useState<string>(() => initialSession?.username || '');

  const [activeTab, setActiveTab] = useState<TabKey>('input');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('klinik_dompu_theme') === 'dark';
  });

  const [selectedPatientForRecord, setSelectedPatientForRecord] = useState<WbpItem | null>(null);

  const [counts, setCounts] = useState({
    todayVisits: 0,
    activeObservasi: 0,
    totalWbp: 0,
    pendingBpjs: 0,
    flaggedSidb: 0,
    lowStockObat: 0,
  });

  const isKlinikActive = isAuthenticated && userRole === 'klinik';
  const isKamtibActive = isAuthenticated && userRole === 'kamtib';

  const updateCounts = () => {
    const todayStr = getTodayFormatted();
    const visits = store.getCalculatedKunjungan(false);
    const wbps = store.getWbpList();
    const stokAlerts = store.getStokAlertsSummary();

    setCounts({
      todayVisits: visits.filter((k) => k.tanggal === todayStr).length,
      activeObservasi: store.getActiveObservasiCount(),
      totalWbp: wbps.length,
      pendingBpjs: wbps.filter((w) => w.batch_bpjs === 'Belum masuk batch').length,
      flaggedSidb: wbps.filter((w) => w.perlu_dicek).length,
      lowStockObat: stokAlerts.totalAlertCount,
    });
  };

  // Strict server-role check: never hydrate medical store for Kamtib users
  useEffect(() => {
    store.setAuthenticated(isKlinikActive);
    if (isKlinikActive) updateCounts();
  }, [isKlinikActive, activeTab, storeVersion]);

  // Dynamic browser tab title & favicon per portal role
  useEffect(() => {
    const iconHref = isKlinikActive ? '/logo.png' : '/assets/emblem_imipas_icon.png';
    if (isKamtibActive) {
      document.title = 'Keamanan dan Ketertiban Lapas Dompu';
    } else if (isKlinikActive) {
      document.title = 'Klinik Pratama Lapas Kelas IIB Dompu';
    } else {
      document.title = 'Lapas Dompu';
    }
    let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.rel = 'icon';
      favicon.type = 'image/png';
      document.head.appendChild(favicon);
    }
    if (favicon.getAttribute('href') !== iconHref) {
      favicon.setAttribute('href', iconHref);
      favicon.setAttribute('type', 'image/png');
    }
  }, [isKamtibActive, isKlinikActive]);

  // Verify authoritative session role with server on mount if authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    const session = getCurrentSession();
    if (!session?.token) return;
    let cancelled = false;
    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${session.token}` },
      cache: 'no-store',
    })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401) {
          logoutSession('Sesi telah berakhir. Silakan login kembali.');
          return;
        }
        if (res.ok) {
          const data = await res.json();
          const serverRole: AppRole = data.role === 'kamtib' ? 'kamtib' : 'klinik';
          setUserRole(serverRole);
          setUsername(data.username || session.username);
        }
      })
      .catch(() => {
        // Keep current session silently when offline
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  // Keep browser path aligned with strict portal separation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentPath = window.location.pathname;
    if (isKamtibActive && currentPath !== '/kamtib') {
      window.history.replaceState(null, '', '/kamtib');
    } else if (isKlinikActive && currentPath === '/kamtib') {
      window.history.replaceState(null, '', '/');
    } else if (!isAuthenticated && currentPath === '/kamtib') {
      window.history.replaceState(null, '', '/');
    }
  }, [isAuthenticated, isKamtibActive, isKlinikActive]);

  useEffect(() => {
    const onAuthChanged = (event: Event) => {
      const detail = (
        event as CustomEvent<{ isAuthenticated?: boolean; role?: AppRole; reason?: string }>
      ).detail;
      const nextAuth = Boolean(detail?.isAuthenticated);
      if (nextAuth) {
        const session = getCurrentSession();
        const nextRole: AppRole =
          detail?.role === 'kamtib' || session?.role === 'kamtib' ? 'kamtib' : 'klinik';
        setIsAuthenticated(true);
        setUserRole(nextRole);
        setUsername(session?.username || nextRole);
        if (nextRole === 'klinik') {
          setActiveTab('input');
          store.logAudit('Login Berhasil', 'Petugas berhasil masuk ke sistem klinik');
        }
      } else {
        setIsAuthenticated(false);
        setUserRole(null);
        setUsername('');
        setSelectedPatientForRecord(null);
        if (detail?.reason) {
          showToast(detail.reason, 'warning');
        }
      }
    };
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
  }, []);

  useEffect(() => {
    const savedTheme = localStorage.getItem('klinik_dompu_theme');
    if (savedTheme === 'dark' || savedTheme === 'light') {
      setDarkMode(savedTheme === 'dark');
    }
  }, [storeVersion]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('klinik_dompu_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const handleLogout = () => {
    if (userRole === 'klinik') {
      store.logAudit('Logout', 'Petugas keluar dari sistem klinik');
    }
    logoutSession();
    setIsAuthenticated(false);
    setUserRole(null);
    setUsername('');
    setSelectedPatientForRecord(null);
  };

  if (!isAuthenticated || !userRole) {
    return (
      <>
        <LoginView
          onLoginSuccess={(role) => {
            const session = getCurrentSession();
            setIsAuthenticated(true);
            setUserRole(role);
            setUsername(session?.username || role);
            if (role === 'klinik') {
              setActiveTab('input');
            }
          }}
        />
        <AppFeedbackHost />
      </>
    );
  }

  // Strictly isolated Kamtib Portal (no Klinik components or medical data mounted)
  if (isKamtibActive) {
    return (
      <>
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-xs text-slate-500">
              Memuat Portal Kamtib…
            </div>
          }
        >
          <KamtibPortal
            username={username || 'kamtib'}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((current) => !current)}
            onLogout={handleLogout}
          />
        </Suspense>
        <AppFeedbackHost />
      </>
    );
  }

  const freshSelectedPatient = selectedPatientForRecord
    ? store.getWbpById(selectedPatientForRecord.id) || selectedPatientForRecord
    : null;

  const tabLabels: Record<TabKey, string> = {
    input: 'Input Harian',
    observasi: 'Ruang Observasi',
    pasien: 'Data Pasien (WBP)',
    rekap: 'Rekap Bulanan',
    bpjs: 'Dashboard BPJS',
    dashboard: 'Ringkasan Klinik',
    laporan: 'Laporan Bulanan',
    dashboard_obat: 'Dashboard Obat',
    master_obat: 'Master Obat',
    stok_obat: 'Stok Obat',
    laporan_obat: 'Laporan Obat',
    laporan_opname: 'Laporan Stock Opname',
    pengaturan: 'Pengaturan Sistem',
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col antialiased">
      <Header
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((current) => !current)}
        onOpenSettings={() => setActiveTab('pengaturan')}
        onLogout={handleLogout}
        onSelectPatient={(wbp) => setSelectedPatientForRecord(wbp)}
        activeTabLabel={tabLabels[activeTab]}
      />

      <div className="flex-1 flex overflow-hidden">
        <Sidebar activeTab={activeTab} onTabChange={setActiveTab} counts={counts} />
        <main className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-6 lg:px-8 pb-24 lg:pb-10">
          <div className="max-w-[1440px] mx-auto">
            <Suspense fallback={<div className="p-10 text-center text-xs text-slate-500">Memuat halaman…</div>}>
              {activeTab === 'input' && (
                <DailyInput onOpenMedicalRecord={setSelectedPatientForRecord} onRefreshData={updateCounts} />
              )}
              {activeTab === 'observasi' && (
                <ObservasiPage onOpenMedicalRecord={setSelectedPatientForRecord} onRefreshData={updateCounts} />
              )}
              {activeTab === 'pasien' && <WbpDirectory onSelectWbp={setSelectedPatientForRecord} />}
              {activeTab === 'rekap' && <MonthlyRecap />}
              {activeTab === 'bpjs' && <BpjsDashboard />}
              {activeTab === 'dashboard' && (
                <Dashboard onNavigateToTab={setActiveTab} onSelectWbp={setSelectedPatientForRecord} />
              )}
              {activeTab === 'laporan' && <LaporanPage />}
              {activeTab === 'dashboard_obat' && (
                <DashboardObat onNavigateToTab={setActiveTab} />
              )}
              {activeTab === 'master_obat' && <MasterObat />}
              {activeTab === 'stok_obat' && <StokObat />}
              {activeTab === 'laporan_obat' && <LaporanObat />}
              {activeTab === 'laporan_opname' && <LaporanStockOpname />}
              {activeTab === 'pengaturan' && <SettingsModal />}
              {freshSelectedPatient && (
                <MedicalRecordModal wbp={freshSelectedPatient} onClose={() => setSelectedPatientForRecord(null)} />
              )}
            </Suspense>
          </div>
        </main>
      </div>

      <footer className="no-print print:hidden border-t border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 px-4 py-2.5 text-center text-[11px] text-slate-500 dark:text-slate-400">
        Made with <span aria-label="love">❤️</span> by Joshua · © 2026
      </footer>
      <AppFeedbackHost />
    </div>
  );
}
