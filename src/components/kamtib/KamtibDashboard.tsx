/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRightLeft,
  ChevronRight,
  FileText,
  Printer,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { KamtibWbpItem, PelanggaranWbpItem } from '../../types';
import {
  ROOM_PRESETS_BY_BLOK,
  compareIsoDateIndoDesc,
  determineBlokFromKamar,
  formatRoomDuration,
  formatRoomLocation,
  getTodayDateIndoWita,
  hasKamar11Warning,
  hasKamar7SentenceWarning,
  isWbpArchived,
  normalizeRoomText,
  sortRoomLabels,
} from '../../lib/kamtibRoomUtils';

type DrillMode =
  | null
  | { type: 'total' }
  | { type: 'blok'; blok: 'Blok Bawah' | 'Blok Atas' }
  | { type: 'perlu_dicek' }
  | { type: 'kamar11_warn' }
  | { type: 'kamar7_warn' }
  | { type: 'room'; blok: string; kamar: string };

interface KamtibDashboardProps {
  wbpList: KamtibWbpItem[];
  violations: PelanggaranWbpItem[];
  loading: boolean;
  onSelectWbp: (w: KamtibWbpItem) => void;
  onRequestMove: (w: KamtibWbpItem) => void;
  onRequestArchive: (w: KamtibWbpItem) => void;
  onOpenViolationsTab: () => void;
  onOpenAddViolation: () => void;
  onOpenArchiveTab: () => void;
}

export default function KamtibDashboard({
  wbpList,
  violations,
  loading,
  onSelectWbp,
  onRequestMove,
  onRequestArchive,
  onOpenViolationsTab,
  onOpenAddViolation,
  onOpenArchiveTab,
}: KamtibDashboardProps) {
  const [drill, setDrill] = useState<DrillMode>(null);
  const [drillPrevBlok, setDrillPrevBlok] = useState<'Blok Bawah' | 'Blok Atas' | null>(null);
  const [drillQuery, setDrillQuery] = useState('');

  const stats = useMemo(() => {
    const activeWbp = wbpList.filter((w) => !isWbpArchived(w));
    const archivedWbp = wbpList.filter((w) => isWbpArchived(w));
    const perluDicek = activeWbp.filter((w) => Boolean(w.perlu_dicek));
    const kamar11Warn = activeWbp.filter((w) => hasKamar11Warning(w));
    const kamar7Warn = activeWbp.filter((w) => hasKamar7SentenceWarning(w));

    const blokBawahMap = new Map<string, KamtibWbpItem[]>();
    const blokAtasMap = new Map<string, KamtibWbpItem[]>();
    const tanpaKamar: KamtibWbpItem[] = [];

    for (const r of ROOM_PRESETS_BY_BLOK['Blok Bawah']) blokBawahMap.set(r, []);
    for (const r of ROOM_PRESETS_BY_BLOK['Blok Atas']) blokAtasMap.set(r, []);

    let blokBawahCount = 0;
    let blokAtasCount = 0;

    for (const w of activeWbp) {
      const k = normalizeRoomText(w.kamar);
      const b = w.blok || determineBlokFromKamar(k);
      if (!k) {
        tanpaKamar.push(w);
        continue;
      }
      if (b === 'Blok Bawah') {
        blokBawahCount += 1;
        if (!blokBawahMap.has(k)) blokBawahMap.set(k, []);
        blokBawahMap.get(k)!.push(w);
      } else if (b === 'Blok Atas') {
        blokAtasCount += 1;
        if (!blokAtasMap.has(k)) blokAtasMap.set(k, []);
        blokAtasMap.get(k)!.push(w);
      } else {
        tanpaKamar.push(w);
      }
    }

    const todayParts = getTodayDateIndoWita().split('/');
    const currentMonthKey = todayParts.length === 3 ? `${todayParts[1]}/${todayParts[2]}` : '';
    const violationsThisMonth = violations.filter((v) =>
      String(v.tanggal || '').endsWith(currentMonthKey)
    ).length;

    const recentViolations = [...violations]
      .sort((a, b) => compareIsoDateIndoDesc(a.tanggal, b.tanggal))
      .slice(0, 6);

    return {
      activeWbp,
      archivedWbp,
      perluDicek,
      kamar11Warn,
      kamar7Warn,
      blokBawahCount,
      blokAtasCount,
      blokBawahRooms: sortRoomLabels(Array.from(blokBawahMap.keys())).map((room) => ({
        room,
        items: blokBawahMap.get(room) || [],
      })),
      blokAtasRooms: sortRoomLabels(Array.from(blokAtasMap.keys())).map((room) => ({
        room,
        items: blokAtasMap.get(room) || [],
      })),
      tanpaKamar,
      violationsThisMonth,
      recentViolations,
    };
  }, [wbpList, violations]);

  const wbpMap = useMemo(() => new Map(wbpList.map((w) => [w.id, w])), [wbpList]);

  const openDrill = (next: DrillMode, prevBlok: 'Blok Bawah' | 'Blok Atas' | null = null) => {
    setDrillQuery('');
    setDrillPrevBlok(prevBlok);
    setDrill(next);
  };

  const drillTitle = useMemo(() => {
    if (!drill) return '';
    switch (drill.type) {
      case 'total':
        return `Total WBP Aktif (${stats.activeWbp.length})`;
      case 'blok':
        return `Daftar Kamar · ${drill.blok}`;
      case 'perlu_dicek':
        return `WBP Perlu Dicek (${stats.perluDicek.length})`;
      case 'kamar11_warn':
        return `Peringatan Kamar 11 ≥ 14 Hari (${stats.kamar11Warn.length})`;
      case 'kamar7_warn':
        return `Peringatan Kamar 7 Sudah Ada Vonis (${stats.kamar7Warn.length})`;
      case 'room':
        return drill.kamar === '__EMPTY__'
          ? `WBP Belum Berkamar (${stats.tanpaKamar.length})`
          : `${drill.blok} · Kamar ${drill.kamar}`;
    }
  }, [drill, stats]);

  const drillList = useMemo((): KamtibWbpItem[] => {
    if (!drill || drill.type === 'blok') return [];
    let base: KamtibWbpItem[] = [];
    if (drill.type === 'total') base = stats.activeWbp;
    else if (drill.type === 'perlu_dicek') base = stats.perluDicek;
    else if (drill.type === 'kamar11_warn') base = stats.kamar11Warn;
    else if (drill.type === 'kamar7_warn') base = stats.kamar7Warn;
    else if (drill.type === 'room') {
      if (drill.kamar === '__EMPTY__') {
        base = stats.tanpaKamar;
      } else {
        const group =
          drill.blok === 'Blok Bawah' ? stats.blokBawahRooms : stats.blokAtasRooms;
        base = group.find((r) => r.room === drill.kamar)?.items || [];
      }
    }
    const q = drillQuery.trim().toLowerCase();
    if (!q) return [...base].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    return base
      .filter(
        (w) =>
          w.nama.toLowerCase().includes(q) ||
          (w.nik || '').toLowerCase().includes(q) ||
          (w.no_reg_instansi || '').toLowerCase().includes(q) ||
          normalizeRoomText(w.kamar).toLowerCase().includes(q)
      )
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [drill, drillQuery, stats]);

  const renderRoomGrid = (
    blok: 'Blok Bawah' | 'Blok Atas',
    rooms: { room: string; items: KamtibWbpItem[] }[],
    onPick: (room: string) => void
  ) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
      {rooms.map(({ room, items }) => {
        const has11 = room === '11' && items.some((w) => hasKamar11Warning(w));
        const warn11Count = room === '11' ? items.filter((w) => hasKamar11Warning(w)).length : 0;
        const has7 = room === '7' && items.some((w) => hasKamar7SentenceWarning(w));
        const warn7Count = room === '7' ? items.filter((w) => hasKamar7SentenceWarning(w)).length : 0;
        const tileTone = has7
          ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 hover:border-rose-500 active:bg-rose-100/60'
          : has11
          ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 hover:border-amber-500 active:bg-amber-100/60'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-500/70 hover:bg-slate-50 dark:hover:bg-slate-800/70 active:bg-slate-100';

        return (
          <button
            key={`${blok}-${room}`}
            type="button"
            onClick={() => onPick(room)}
            className={`text-left rounded-xl border p-3.5 transition-colors flex flex-col justify-between min-h-[96px] ${tileTone}`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                {room}
              </span>
              {(has7 || has11) && (
                <AlertTriangle
                  className={`w-3.5 h-3.5 shrink-0 ${
                    has7 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
              )}
            </div>
            <div className="mt-2.5">
              <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none tracking-tight">
                {items.length}
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 ml-1">
                  WBP
                </span>
              </div>
              {has7 ? (
                <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 mt-1.5 tabular-nums">
                  {warn7Count} sudah vonis
                </div>
              ) : has11 ? (
                <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 mt-1.5 tabular-nums">
                  {warn11Count} ≥ 14 hari
                </div>
              ) : (
                <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">
                  Ketuk lihat & cetak
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );

  if (loading && wbpList.length === 0) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-24 bg-slate-200/70 dark:bg-slate-800/70 rounded-xl" />
        <div className="h-64 bg-slate-200/70 dark:bg-slate-800/70 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Dashboard Kamtib
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pantau peta kamar, peringatan penempatan, dan catatan pelanggaran. Klik kartu atau kamar untuk melihat detail penghuni.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddViolation}
          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-700 transition-colors shrink-0"
        >
          <ShieldAlert className="w-4 h-4" />
          <span>Catat Pelanggaran</span>
        </button>
      </div>

      {/* 4 Clickable KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            id: 'total',
            label: 'Total WBP Aktif',
            value: stats.activeWbp.length,
            sub: 'Belum bebas / pindah',
            tone: 'text-slate-900 dark:text-white',
            onClick: () => openDrill({ type: 'total' }),
          },
          {
            id: 'bawah',
            label: 'Blok Bawah',
            value: stats.blokBawahCount,
            sub: `${stats.blokBawahRooms.length} kamar · klik lihat`,
            tone: 'text-indigo-700 dark:text-indigo-400',
            onClick: () => openDrill({ type: 'blok', blok: 'Blok Bawah' }),
          },
          {
            id: 'atas',
            label: 'Blok Atas',
            value: stats.blokAtasCount,
            sub: `${stats.blokAtasRooms.length} kamar · klik lihat`,
            tone: 'text-teal-700 dark:text-teal-400',
            onClick: () => openDrill({ type: 'blok', blok: 'Blok Atas' }),
          },
          {
            id: 'cek',
            label: 'Perlu Dicek',
            value: stats.perluDicek.length,
            sub: 'Siap diarsipkan bebas/pindah',
            tone:
              stats.perluDicek.length > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-900 dark:text-white',
            onClick: () => openDrill({ type: 'perlu_dicek' }),
          },
        ].map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={card.onClick}
            className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-500/70 dark:hover:border-amber-500/70 rounded-xl p-4 transition-colors group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {card.label}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-amber-600 transition-colors" />
            </div>
            <div className={`text-2xl font-bold mt-2 tabular-nums ${card.tone}`}>
              {card.value}
            </div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              {card.sub}
            </div>
          </button>
        ))}
      </div>

      {/* Peringatan Aktif & Ringkasan Sekunder */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => openDrill({ type: 'kamar11_warn' })}
          className={`text-left rounded-xl border p-3.5 transition-colors ${
            stats.kamar11Warn.length > 0
              ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 hover:border-amber-500'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400'
          }`}
        >
          <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            Kamar 11 (≥ 14 Hari)
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {stats.kamar11Warn.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Perlu keterangan alasan
          </div>
        </button>

        <button
          type="button"
          onClick={() => openDrill({ type: 'kamar7_warn' })}
          className={`text-left rounded-xl border p-3.5 transition-colors ${
            stats.kamar7Warn.length > 0
              ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 hover:border-rose-500'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400'
          }`}
        >
          <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
            Kamar 7 (Sudah Vonis)
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {stats.kamar7Warn.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Tinjau pemindahan kamar
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenViolationsTab}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 p-3.5 transition-colors"
        >
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Pelanggaran Bulan Ini
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {stats.violationsThisMonth}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Total tercatat: {violations.length}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenArchiveTab}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 p-3.5 transition-colors"
        >
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Arsip Bebas / Pindah
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {stats.archivedWbp.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Data tersimpan terpisah
          </div>
        </button>
      </div>

      {/* Peta Kamar (Blok Bawah & Blok Atas) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Peta Kamar Hunian (Blok Bawah &amp; Blok Atas)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Nama kamar sudah diseragamkan kapital (LANSIA, MAXIMUM, TAMPING). Klik kamar untuk melihat daftar penghuni.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-amber-700 dark:text-amber-400">Kuning: Kamar 11 ≥ 14 hari</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-rose-700 dark:text-rose-400">Merah: Kamar 7 sudah vonis</span>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Blok Bawah
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {stats.blokBawahCount} WBP
            </span>
          </div>
          {renderRoomGrid('Blok Bawah', stats.blokBawahRooms, (room) =>
            openDrill({ type: 'room', blok: 'Blok Bawah', kamar: room })
          )}
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Blok Atas
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {stats.blokAtasCount} WBP
            </span>
          </div>
          {renderRoomGrid('Blok Atas', stats.blokAtasRooms, (room) =>
            openDrill({ type: 'room', blok: 'Blok Atas', kamar: room })
          )}
        </div>

        {stats.tanpaKamar.length > 0 && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              Terdapat <strong className="text-slate-900 dark:text-white">{stats.tanpaKamar.length} WBP aktif</strong> yang belum memiliki nomor kamar.
            </div>
            <button
              type="button"
              onClick={() => openDrill({ type: 'room', blok: 'Belum Berkamar', kamar: '__EMPTY__' })}
              className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
            >
              Lihat Daftar
            </button>
          </div>
        )}
      </div>

      {/* Ringkasan Pelanggaran Terbaru */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Catatan Pelanggaran Terbaru
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Hanya terlihat oleh petugas Kamtib.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenViolationsTab}
            className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
          >
            Lihat Semua
          </button>
        </div>

        {stats.recentViolations.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada pelanggaran yang dicatat. Gunakan tombol <strong>Catat Pelanggaran</strong> untuk menambahkan catatan pertama.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {stats.recentViolations.map((v) => {
              const targetWbp = v.wbp_id ? wbpMap.get(v.wbp_id) : undefined;
              return (
                <div
                  key={v.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {targetWbp ? (
                        <button
                          type="button"
                          onClick={() => onSelectWbp(targetWbp)}
                          className="font-bold text-slate-900 dark:text-white hover:text-amber-700 dark:hover:text-amber-400 text-left"
                        >
                          {v.nama_wbp}
                        </button>
                      ) : (
                        <span className="font-bold text-slate-900 dark:text-white">
                          {v.nama_wbp}
                        </span>
                      )}
                      {targetWbp && (
                        <span className="text-slate-400 dark:text-slate-500">
                          {formatRoomLocation(targetWbp.blok, targetWbp.kamar)}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 line-clamp-2">
                      {v.keterangan}
                    </p>
                  </div>
                  <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 tabular-nums whitespace-nowrap shrink-0">
                    {v.tanggal}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Drill-down Modal */}
      {drill && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={drillTitle}
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl max-h-[86vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {drill.type === 'room' && drillPrevBlok && (
                  <button
                    type="button"
                    onClick={() => openDrill({ type: 'blok', blok: drillPrevBlok })}
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    title={`Kembali ke ${drillPrevBlok}`}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {drillTitle}
                </h3>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {(() => {
                  const exportItems =
                    drill.type === 'blok'
                      ? (drill.blok === 'Blok Bawah'
                          ? stats.blokBawahRooms
                          : stats.blokAtasRooms
                        ).flatMap((r) => r.items)
                      : drillList;
                  const exportParams = {
                    title:
                      drill.type === 'room'
                        ? drill.kamar === '__EMPTY__'
                          ? 'DAFTAR WBP BELUM MEMILIKI KAMAR'
                          : `DAFTAR PENGHUNI KAMAR ${drill.kamar}`
                        : drill.type === 'blok'
                        ? `DAFTAR PENGHUNI ${drill.blok.toUpperCase()}`
                        : drillTitle.toUpperCase(),
                    blok:
                      drill.type === 'blok'
                        ? drill.blok
                        : drill.type === 'room' && drill.kamar !== '__EMPTY__'
                        ? drill.blok
                        : undefined,
                    kamar:
                      drill.type === 'room' && drill.kamar !== '__EMPTY__'
                        ? drill.kamar
                        : undefined,
                    wbpList: exportItems,
                  };
                  return (
                    <>
                      <button
                        type="button"
                        disabled={exportItems.length === 0}
                        onClick={() => {
                          void import('../../lib/kamtibReport').then((m) =>
                            m.exportKamtibRoomReport('pdf', exportParams)
                          );
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500 disabled:opacity-40 text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        title="Cetak PDF berkop surat IMIPAS"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportItems.length === 0}
                        onClick={() => {
                          void import('../../lib/kamtibReport').then((m) =>
                            m.exportKamtibRoomReport('word', exportParams)
                          );
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        title="Unduh Word (.docx) berkop surat IMIPAS"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Word</span>
                      </button>
                    </>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setDrill(null)}
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  aria-label="Tutup modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {drill.type === 'blok' ? (
              <div className="flex-1 overflow-y-auto p-5">
                {renderRoomGrid(
                  drill.blok,
                  drill.blok === 'Blok Bawah' ? stats.blokBawahRooms : stats.blokAtasRooms,
                  (room) => openDrill({ type: 'room', blok: drill.blok, kamar: room }, drill.blok)
                )}
              </div>
            ) : (
              <>
                <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={drillQuery}
                      onChange={(e) => setDrillQuery(e.target.value)}
                      placeholder="Cari nama, NIK, nomor registrasi, atau kamar..."
                      className="w-full pl-9 pr-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                    />
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto px-4 sm:px-5 pb-5">
                  {drillList.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                      Tidak ada WBP yang cocok pada daftar ini.
                    </div>
                  ) : (
                    <>
                    {/* Mobile Cards */}
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {drillList.map((w) => {
                        const dur = formatRoomDuration(w.kamar_sejak);
                        const k11 = hasKamar11Warning(w);
                        const k7 = hasKamar7SentenceWarning(w);
                        return (
                          <div key={`m-${w.id}`} className="py-3.5 flex items-start justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => onSelectWbp(w)}
                              className="flex-1 min-w-0 text-left space-y-1"
                            >
                              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {w.nama}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {w.nik || '-'}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-300">
                                {formatRoomLocation(w.blok, w.kamar)}
                                {dur.days !== null ? ` · ${dur.label}` : ''}
                              </div>
                              {k7 ? (
                                <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                                  Sudah ada vonis
                                </div>
                              ) : k11 ? (
                                <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-400">
                                  {w.catatan_kamar_11 || '≥ 14 hari di Kamar 11'}
                                </div>
                              ) : w.perlu_dicek ? (
                                <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                  Perlu dicek (SIDB)
                                </div>
                              ) : null}
                            </button>
                            <div className="flex flex-col gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onRequestMove(w)}
                                className="min-h-[38px] inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span>Pindah</span>
                              </button>
                              {w.perlu_dicek && (
                                <button
                                  type="button"
                                  onClick={() => onRequestArchive(w)}
                                  className="min-h-[36px] inline-flex items-center justify-center gap-1 px-3 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 text-white"
                                >
                                  <Archive className="w-3 h-3" />
                                  <span>Arsip</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-2.5 pr-3 font-semibold">Nama WBP</th>
                            <th className="py-2.5 px-3 font-semibold">Kamar</th>
                            <th className="py-2.5 px-3 font-semibold">Lama di Kamar</th>
                            <th className="py-2.5 px-3 font-semibold">Keterangan / Peringatan</th>
                            <th className="py-2.5 pl-3 font-semibold text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {drillList.map((w) => {
                            const dur = formatRoomDuration(w.kamar_sejak);
                            const k11 = hasKamar11Warning(w);
                            const k7 = hasKamar7SentenceWarning(w);
                            return (
                              <tr
                                key={w.id}
                                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                              >
                                <td className="py-2.5 pr-3">
                                  <button
                                    type="button"
                                    onClick={() => onSelectWbp(w)}
                                    className="font-semibold text-slate-900 dark:text-white hover:text-amber-700 dark:hover:text-amber-400 text-left"
                                  >
                                    {w.nama}
                                  </button>
                                  <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                                    {w.nik || '-'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                                  {formatRoomLocation(w.blok, w.kamar)}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-400">
                                  {dur.label}
                                </td>
                                <td className="py-2.5 px-3">
                                  {k7 ? (
                                    <span className="font-semibold text-rose-700 dark:text-rose-400">
                                      Sudah ada vonis
                                    </span>
                                  ) : k11 ? (
                                    <span className="font-semibold text-amber-800 dark:text-amber-400">
                                      {w.catatan_kamar_11 ? w.catatan_kamar_11 : '≥ 14 hari (belum ada keterangan)'}
                                    </span>
                                  ) : w.perlu_dicek ? (
                                    <span className="font-semibold text-amber-700 dark:text-amber-400">
                                      Perlu dicek (SIDB)
                                    </span>
                                  ) : (
                                    <span className="text-slate-400 dark:text-slate-500">
                                      {w.kategori || '-'}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => onRequestMove(w)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <ArrowRightLeft className="w-3 h-3" />
                                      <span>Pindah</span>
                                    </button>
                                    {w.perlu_dicek && (
                                      <button
                                        type="button"
                                        onClick={() => onRequestArchive(w)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-600 text-white hover:bg-amber-700"
                                      >
                                        <Archive className="w-3 h-3" />
                                        <span>Arsipkan</span>
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
