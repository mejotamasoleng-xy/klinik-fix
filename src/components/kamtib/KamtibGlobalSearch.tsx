/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  Search,
  User,
  X,
} from 'lucide-react';
import type { KamtibWbpItem } from '../../types';
import {
  formatRoomDuration,
  formatRoomLocation,
  hasKamar11Warning,
  hasKamar7SentenceWarning,
  isWbpArchived,
  normalizeRoomText,
} from '../../lib/kamtibRoomUtils';

interface KamtibGlobalSearchProps {
  wbpList: KamtibWbpItem[];
  onSelectWbp: (w: KamtibWbpItem) => void;
  onRequestMove: (w: KamtibWbpItem) => void;
  onOpenArchiveTab: () => void;
}

export default function KamtibGlobalSearch({
  wbpList,
  onSelectWbp,
  onRequestMove,
  onOpenArchiveTab,
}: KamtibGlobalSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const deferredQuery = useDeferredValue(query);

  const indexedWbp = useMemo(
    () =>
      wbpList.map((w) => ({
        item: w,
        nama: (w.nama || '').toLowerCase(),
        nik: (w.nik || '').toLowerCase(),
        reg: (w.no_reg_instansi || '').toLowerCase(),
        kamar: normalizeRoomText(w.kamar || w.kamar_sidb).toLowerCase(),
        blok: (w.blok || '').toLowerCase(),
        perkara: (w.jenis_kejahatan || '').toLowerCase(),
        archived: isWbpArchived(w),
      })),
    [wbpList]
  );

  const matches = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return [];
    const normalizedRoomQ = normalizeRoomText(deferredQuery).toLowerCase();

    const hits: { item: KamtibWbpItem; score: number }[] = [];
    for (const entry of indexedWbp) {
      let score = 0;
      if (
        entry.kamar &&
        (entry.kamar === q || entry.kamar === normalizedRoomQ || `kamar ${entry.kamar}` === q)
      ) {
        score = 90;
      } else if (entry.nama.startsWith(q)) {
        score = 100;
      } else if (entry.nik && entry.nik.startsWith(q)) {
        score = 95;
      } else if (entry.nama.includes(q)) {
        score = 70;
      } else if (entry.nik.includes(q) || entry.reg.includes(q)) {
        score = 60;
      } else if (entry.kamar.includes(q) || entry.blok.includes(q)) {
        score = 45;
      } else if (entry.perkara.includes(q)) {
        score = 30;
      }

      if (score > 0) {
        if (!entry.archived) score += 5;
        hits.push({ item: entry.item, score });
      }
    }

    return hits
      .sort((a, b) => b.score - a.score || a.item.nama.localeCompare(b.item.nama, 'id'))
      .slice(0, 12)
      .map((h) => h.item);
  }, [indexedWbp, deferredQuery]);

  const showDropdown = open && query.trim().length > 0;

  return (
    <div ref={containerRef} className="relative mb-5">
      <div className="relative">
        <Search className="w-5 h-5 text-slate-400 dark:text-slate-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Cari cepat WBP: ketik nama, NIK, no. reg, atau nomor kamar (mis. 7, 11, LANSIA)…"
          aria-label="Pencarian besar data WBP"
          className="w-full min-h-[50px] sm:min-h-[54px] pl-12 pr-12 py-3 text-sm sm:text-[15px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 shadow-xs focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600 transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Hapus pencarian"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          role="listbox"
          aria-label="Hasil pencarian WBP"
          className="absolute left-0 right-0 mt-2 z-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden max-h-[68vh] overflow-y-auto"
        >
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              {matches.length > 0
                ? `Menampilkan ${matches.length} hasil teratas`
                : 'Tidak ada WBP yang cocok'}
            </span>
            <span className="hidden sm:inline">Tekan Esc untuk menutup</span>
          </div>

          {matches.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Coba kata kunci lain seperti nama lengkap, potongan NIK, nomor kamar, atau nama blok.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {matches.map((w) => {
                const archived = isWbpArchived(w);
                const dur = formatRoomDuration(w.kamar_sejak);
                const k7 = hasKamar7SentenceWarning(w);
                const k11 = hasKamar11Warning(w);
                return (
                  <li
                    key={w.id}
                    className="p-3.5 sm:px-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onSelectWbp(w);
                      }}
                      className="flex-1 min-w-0 text-left space-y-0.5"
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {w.nama}
                        </span>
                        {archived && (
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            · Arsip {w.alasan_arsip || 'Keluar'}
                          </span>
                        )}
                        {!archived && k7 && (
                          <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Kamar 7 Sudah Vonis
                          </span>
                        )}
                        {!archived && !k7 && k11 && (
                          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Kamar 11 ≥ 14 Hari
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono tabular-nums">{w.nik || '-'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {formatRoomLocation(w.blok, w.kamar)}
                        </span>
                        {!archived && dur.days !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{dur.label}</span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onSelectWbp(w);
                        }}
                        className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>Detail</span>
                      </button>
                      {archived ? (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onOpenArchiveTab();
                          }}
                          className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>Arsip</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onRequestMove(w);
                          }}
                          className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          <span>Pindah</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
