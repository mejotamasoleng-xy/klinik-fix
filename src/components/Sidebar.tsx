/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ClipboardEdit,
  Users,
  FileSpreadsheet,
  ShieldAlert,
  LayoutDashboard,
  Settings,
  Pill,
  Package,
  FileText,
  FileCheck2,
  X,
  LayoutGrid,
  BarChart3,
  ClipboardCheck,
  Activity,
} from 'lucide-react';

export type TabKey =
  | 'input'
  | 'observasi'
  | 'pasien'
  | 'rekap'
  | 'bpjs'
  | 'dashboard'
  | 'laporan'
  | 'dashboard_obat'
  | 'master_obat'
  | 'stok_obat'
  | 'laporan_obat'
  | 'laporan_opname'
  | 'pengaturan';

interface SidebarProps {
  activeTab: TabKey;
  onTabChange: (tab: TabKey) => void;
  counts?: {
    todayVisits: number;
    activeObservasi?: number;
    totalWbp: number;
    pendingBpjs: number;
    flaggedSidb: number;
    lowStockObat?: number;
  };
}

export default function Sidebar({ activeTab, onTabChange, counts }: SidebarProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const menuGroups = [
    {
      groupTitle: 'Pelayanan Klinis',
      items: [
        {
          id: 'input' as TabKey,
          label: 'Input Harian',
          desc: 'Pencatatan rawat jalan & rekam medis',
          icon: ClipboardEdit,
          countText: counts?.todayVisits ? `${counts.todayVisits}` : undefined,
          highlightAmber: false,
        },
        {
          id: 'observasi' as TabKey,
          label: 'Ruang Observasi',
          desc: 'Pemantauan TTV & kondisi pasien',
          icon: Activity,
          countText: counts?.activeObservasi ? `${counts.activeObservasi}` : undefined,
          highlightAmber: Boolean(counts?.activeObservasi),
        },
        {
          id: 'pasien' as TabKey,
          label: 'Data Pasien (WBP)',
          desc: 'Direktori lengkap warga binaan',
          icon: Users,
          countText: counts?.totalWbp ? `${counts.totalWbp}` : undefined,
          highlightAmber: false,
        },
      ],
    },
    {
      groupTitle: 'Farmasi & Obat',
      items: [
        {
          id: 'dashboard_obat' as TabKey,
          label: 'Dashboard Obat',
          desc: 'Analitik pemakaian & stok kritis',
          icon: BarChart3,
        },
        {
          id: 'stok_obat' as TabKey,
          label: 'Stok Obat',
          desc: 'Saldo stok, masuk & opname',
          icon: Package,
          countText: counts?.lowStockObat ? `${counts.lowStockObat}` : undefined,
          highlightAmber: Boolean(counts?.lowStockObat),
        },
        {
          id: 'master_obat' as TabKey,
          label: 'Master Obat',
          desc: 'Katalog sediaan & isi kotak',
          icon: Pill,
        },
        {
          id: 'laporan_obat' as TabKey,
          label: 'Laporan Obat',
          desc: 'Pengeluaran obat & setara kotak',
          icon: FileText,
        },
        {
          id: 'laporan_opname' as TabKey,
          label: 'Laporan Stock Opname',
          desc: 'Berita acara opname & saldo fisik',
          icon: ClipboardCheck,
        },
      ],
    },
    {
      groupTitle: 'Analisis & Laporan',
      items: [
        {
          id: 'dashboard' as TabKey,
          label: 'Ringkasan Klinik',
          desc: 'Analitika klinis & surveilans',
          icon: LayoutDashboard,
        },
        {
          id: 'rekap' as TabKey,
          label: 'Rekap Bulanan',
          desc: '14 Kategori & 88 Penyakit',
          icon: FileSpreadsheet,
        },
        {
          id: 'laporan' as TabKey,
          label: 'Laporan Bulanan',
          desc: 'Template Word & kolase foto',
          icon: FileCheck2,
        },
        {
          id: 'bpjs' as TabKey,
          label: 'Dashboard BPJS',
          desc: 'Pengalihan Faskes & Daftar Panggil',
          icon: ShieldAlert,
          countText: counts?.pendingBpjs ? `${counts.pendingBpjs}` : undefined,
          highlightAmber: Boolean(counts?.pendingBpjs),
        },
      ],
    },
    {
      groupTitle: 'Administrasi',
      items: [
        {
          id: 'pengaturan' as TabKey,
          label: 'Pengaturan Sistem',
          desc: 'ICD-10, SIDB, arsip & akun',
          icon: Settings,
        },
      ],
    },
  ];

  const handleSelectTab = (tab: TabKey) => {
    onTabChange(tab);
    setMobileDrawerOpen(false);
  };

  const quickTabs: { id: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'input', label: 'Input', icon: ClipboardEdit },
    { id: 'observasi', label: 'Observasi', icon: Activity },
    { id: 'stok_obat', label: 'Stok Obat', icon: Package },
    { id: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard },
  ];

  const isDrawerTabActive = !quickTabs.some((t) => t.id === activeTab);

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="no-print print:hidden hidden lg:flex w-64 flex-col shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200/90 dark:border-slate-800 select-none">
        <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-center">
          <img
            src="/logo.png"
            alt="Logo Klinik Pratama Lapas Kelas IIB Dompu"
            className="h-9 w-auto max-w-[200px] object-contain"
          />
        </div>

        <nav aria-label="Menu Utama" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {menuGroups.map((group) => (
            <div key={group.groupTitle} className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {group.groupTitle}
              </div>

              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-teal-50/90 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>

                    {item.countText && (
                      <span
                        className={`text-[11px] font-mono tabular-nums shrink-0 ${
                          item.highlightAmber
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : isActive
                              ? 'text-teal-700 dark:text-teal-300 font-semibold'
                              : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.countText}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800/80 text-center">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Klinik Pratama Lapas Dompu
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            Kemenimipas RI · NTB
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi Utama"
        className="no-print print:hidden lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800/90 pb-safe"
      >
        <div className="grid grid-cols-5 items-stretch px-1">
          {quickTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`relative flex flex-col items-center justify-center min-h-[52px] py-1.5 px-1 text-[11px] transition-colors ${
                  isActive
                    ? 'text-teal-700 dark:text-teal-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 font-medium active:bg-slate-100 dark:active:bg-slate-800'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 w-8 h-0.5 bg-teal-600 dark:bg-teal-400 rounded-b-full" />
                )}
                <Icon className="w-[18px] h-[18px] mb-0.5" />
                <span className="truncate max-w-full leading-tight">{tab.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className={`relative flex flex-col items-center justify-center min-h-[52px] py-1.5 px-1 text-[11px] transition-colors ${
              isDrawerTabActive || mobileDrawerOpen
                ? 'text-teal-700 dark:text-teal-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400 font-medium active:bg-slate-100 dark:active:bg-slate-800'
            }`}
          >
            {isDrawerTabActive && (
              <span className="absolute top-0 w-8 h-0.5 bg-teal-600 dark:bg-teal-400 rounded-b-full" />
            )}
            <LayoutGrid className="w-[18px] h-[18px] mb-0.5" />
            <span className="leading-tight">Menu</span>
          </button>
        </div>
      </nav>

      {/* Mobile Bottom Sheet Menu Overlay */}
      {mobileDrawerOpen && (
        <div
          className="no-print print:hidden lg:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex flex-col justify-end"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-t-2xl px-4 pt-2.5 pb-6 max-h-[85vh] overflow-y-auto space-y-4 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />

            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <span className="font-semibold text-sm text-slate-900 dark:text-white block">
                  Menu Klinik Pratama
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih modul layanan atau laporan
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Tutup Menu"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {menuGroups.map((group) => (
                <div key={group.groupTitle} className="space-y-2">
                  <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 px-1">
                    {group.groupTitle}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectTab(item.id)}
                          className={`p-3 rounded-xl border text-left flex flex-col justify-between gap-2 min-h-[74px] transition-colors ${
                            isActive
                              ? 'bg-teal-50/90 dark:bg-teal-950/60 border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200'
                              : 'bg-slate-50/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                isActive ? 'text-teal-600 dark:text-teal-400' : 'text-slate-500'
                              }`}
                            />
                            {item.countText && (
                              <span
                                className={`text-[11px] font-mono tabular-nums font-semibold ${
                                  item.highlightAmber
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {item.countText}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-xs leading-snug">{item.label}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {item.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
