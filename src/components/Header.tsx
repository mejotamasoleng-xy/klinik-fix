/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { Search, Sun, Moon, LogOut, Settings, X } from 'lucide-react';
import { store } from '../lib/storage';
import { WbpItem } from '../types';

interface HeaderProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  onSelectPatient: (wbp: WbpItem) => void;
  activeTabLabel: string;
}

export default function Header({
  darkMode,
  onToggleDarkMode,
  onOpenSettings,
  onLogout,
  onSelectPatient,
  activeTabLabel,
}: HeaderProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<WbpItem[]>([]);
  const [totalFoundCount, setTotalFoundCount] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mobileSearchOpen) {
      const timer = setTimeout(() => {
        mobileSearchInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [mobileSearchOpen]);

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
    if (!q.trim()) {
      setSearchResults([]);
      setTotalFoundCount(0);
      setShowResults(false);
      return;
    }
    const found = store.findWbpByNameOrNik(q);
    setTotalFoundCount(found.length);
    setSearchResults(found.slice(0, 10));
    setShowResults(true);
  };

  const handleSelect = (wbp: WbpItem) => {
    onSelectPatient(wbp);
    setSearchQuery('');
    setSearchResults([]);
    setTotalFoundCount(0);
    setShowResults(false);
    setMobileSearchOpen(false);
  };

  const renderSearchResultsDropdown = () => (
    <>
      {showResults && searchResults.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg py-1 z-50 max-h-80 overflow-y-auto">
          <div className="px-3.5 py-1.5 text-[11px] font-medium text-slate-400 border-b border-slate-100 dark:border-slate-800 tabular-nums">
            {totalFoundCount > searchResults.length
              ? `Menampilkan ${searchResults.length} teratas dari ${totalFoundCount} warga binaan`
              : `${totalFoundCount} warga binaan ditemukan`}
          </div>
          {searchResults.map((wbp) => (
            <button
              key={wbp.id}
              type="button"
              onClick={() => handleSelect(wbp)}
              className="w-full text-left px-3.5 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center justify-between gap-3 transition-colors border-b last:border-0 border-slate-100 dark:border-slate-800/80 min-h-[48px]"
            >
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 dark:text-white truncate">{wbp.nama}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 truncate tabular-nums">
                  <span className="font-mono">{wbp.nik || '-'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {wbp.blok} / Kamar {wbp.kamar}
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                {wbp.batch_bpjs || 'Belum batch'}
              </span>
            </button>
          ))}
        </div>
      )}

      {showResults && searchQuery.trim() && searchResults.length === 0 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-3.5 text-center text-xs text-slate-500 z-50">
          Warga Binaan tidak ditemukan
        </div>
      )}
    </>
  );

  return (
    <header className="no-print print:hidden sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/90 dark:border-slate-800/90">
      <div className="h-14 px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Contextual Breadcrumb (Logo shown only on <lg where sidebar is hidden) */}
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/logo.png"
            alt="Logo Klinik Pratama Lapas Kelas IIB Dompu"
            className="h-7 w-auto max-w-[104px] object-contain shrink-0 lg:hidden"
          />
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 min-w-0 text-xs sm:text-sm">
            <span className="hidden lg:inline font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              Klinik Pratama Dompu
            </span>
            <span className="hidden lg:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
              /
            </span>
            <span className="font-semibold text-slate-900 dark:text-white truncate">
              {activeTabLabel}
            </span>
          </nav>
        </div>

        {/* Zone 2: Desktop Global Patient Search */}
        <div className="relative hidden md:block flex-1 max-w-md">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              onFocus={() => searchQuery.trim() && setShowResults(true)}
              onBlur={() => setTimeout(() => setShowResults(false), 180)}
              placeholder="Cari rekam medis pasien (Nama / NIK / No Reg)..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 transition-colors"
            />
          </div>
          {renderSearchResultsDropdown()}
        </div>

        {/* Zone 3: Quiet Utilities & Logout */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            title="Cari Pasien (Nama / NIK / No Reg)"
            aria-label="Cari Pasien"
            className={`md:hidden inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg transition-colors ${
              mobileSearchOpen
                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
            aria-label={darkMode ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title="Pengaturan Sistem"
            aria-label="Pengaturan Sistem"
            className="hidden sm:inline-flex items-center justify-center min-h-[40px] min-w-[40px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>

          <div className="hidden sm:block h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={onLogout}
            title="Keluar dari Sistem"
            aria-label="Keluar dari Sistem"
            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </div>

      {mobileSearchOpen && (
        <div className="md:hidden px-3 pb-3 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-900 relative">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              ref={mobileSearchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              onFocus={() => searchQuery.trim() && setShowResults(true)}
              placeholder="Cari pasien (Nama / NIK / No Reg)..."
              className="w-full pl-10 pr-9 py-2.5 text-base bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white dark:focus:bg-slate-950 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600"
                aria-label="Bersihkan pencarian"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {renderSearchResultsDropdown()}
        </div>
      )}
    </header>
  );
}
