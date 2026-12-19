/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Search,
  ArrowRightLeft,
  X,
  Check,
  Users,
  RotateCcw,
  AlertTriangle,
  Archive,
  FileText,
  Printer,
} from 'lucide-react';
import { exportKamtibRoomReport } from '../../lib/kamtibReport';
import type { KamtibWbpItem } from '../../types';
import {
  BLOK_OPTIONS,
  ROOM_PRESETS_BY_BLOK,
  determineBlokFromKamar,
  formatRoomDuration,
  formatRoomLocation,
  hasKamar11Warning,
  hasKamar7SentenceWarning,
  isWbpArchived,
  normalizeRoomText,
  sortRoomLabels,
} from '../../lib/kamtibRoomUtils';
import { moveKamtibRoom, moveKamtibRoomBulk } from '../../lib/kamtibApi';
import { showToast } from '../../lib/feedback';
import KpiStrip from '../ui/KpiStrip';

interface KamtibRoomManagerProps {
  wbpList: KamtibWbpItem[];
  loading: boolean;
  onUpdated: () => Promise<void>;
  onSelectWbp?: (w: KamtibWbpItem) => void;
  onRequestArchive?: (targets: KamtibWbpItem[]) => void;
}

const PAGE_SIZE = 30;

export default function KamtibRoomManager({
  wbpList,
  loading,
  onUpdated,
  onSelectWbp,
  onRequestArchive,
}: KamtibRoomManagerProps) {
  const [search, setSearch] = useState('');
  const [blokFilter, setBlokFilter] = useState('all');
  const [kamarFilter, setKamarFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'aktif' | 'perlu_dicek' | 'kosong' | 'warn_11' | 'warn_7'
  >('all');
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Move Modal (handles both single and bulk)
  const [moveModal, setMoveModal] = useState<{
    open: boolean;
    mode: 'single' | 'bulk';
    targetWbp?: KamtibWbpItem;
  }>({ open: false, mode: 'single' });
  const [destBlok, setDestBlok] = useState<string>('Blok Bawah');
  const [destKamar, setDestKamar] = useState<string>('');
  const [moveNote, setMoveNote] = useState<string>('');
  const [submittingMove, setSubmittingMove] = useState(false);

  const activeWbpList = useMemo(
    () => wbpList.filter((w) => !isWbpArchived(w)),
    [wbpList]
  );

  const kpiStats = useMemo(() => {
    let blokBawah = 0;
    let blokAtas = 0;
    let perluAtauKosong = 0;
    for (const w of activeWbpList) {
      const k = normalizeRoomText(w.kamar || w.kamar_sidb);
      const b = (w.blok || determineBlokFromKamar(k) || '').toLowerCase();
      if (b.includes('bawah')) blokBawah += 1;
      else if (b.includes('atas')) blokAtas += 1;
      if (!k || w.perlu_dicek) perluAtauKosong += 1;
    }
    return { total: activeWbpList.length, blokBawah, blokAtas, perluAtauKosong };
  }, [activeWbpList]);

  const availableRooms = useMemo(() => {
    const roomSet = new Set<string>();
    activeWbpList.forEach((w) => {
      const k = normalizeRoomText(w.kamar || w.kamar_sidb);
      if (k) roomSet.add(k);
    });
    return sortRoomLabels(Array.from(roomSet));
  }, [activeWbpList]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeWbpList.filter((w) => {
      const kamar = normalizeRoomText(w.kamar || w.kamar_sidb);
      const blok = (w.blok || determineBlokFromKamar(kamar) || '').trim();
      if (blokFilter !== 'all' && blok.toLowerCase() !== blokFilter.toLowerCase()) return false;
      if (kamarFilter !== 'all' && kamar !== kamarFilter) return false;
      if (statusFilter === 'perlu_dicek' && !w.perlu_dicek) return false;
      if (statusFilter === 'kosong' && Boolean(kamar)) return false;
      if (statusFilter === 'aktif' && Boolean(w.perlu_dicek)) return false;
      if (statusFilter === 'warn_11' && !hasKamar11Warning(w)) return false;
      if (statusFilter === 'warn_7' && !hasKamar7SentenceWarning(w)) return false;
      if (q) {
        const hay = [w.nama, w.nik, w.no_reg_instansi, kamar, blok, w.kategori].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeWbpList, search, blokFilter, kamarFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredList.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const pageAllSelected =
    pageItems.length > 0 && pageItems.every((w) => selectedIds.has(w.id));

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (pageAllSelected) {
        pageItems.forEach((w) => next.delete(w.id));
      } else {
        pageItems.forEach((w) => next.add(w.id));
      }
      return next;
    });
  };

  const openSingleMove = (w: KamtibWbpItem) => {
    const kamar = (w.kamar || w.kamar_sidb || '').trim();
    const blok = w.blok || determineBlokFromKamar(kamar) || 'Blok Bawah';
    setDestBlok(blok);
    setDestKamar('');
    setMoveNote('');
    setMoveModal({ open: true, mode: 'single', targetWbp: w });
  };

  const openBulkMove = () => {
    if (selectedIds.size === 0) return;
    setDestBlok('Blok Bawah');
    setDestKamar('');
    setMoveNote('');
    setMoveModal({ open: true, mode: 'bulk' });
  };

  const handleConfirmMove = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKamar = normalizeRoomText(destKamar);
    if (!cleanKamar) {
      showToast('Pilih atau ketik kamar tujuan terlebih dahulu.', 'warning');
      return;
    }
    const resolvedBlok = destBlok.trim() || determineBlokFromKamar(cleanKamar);

    setSubmittingMove(true);
    try {
      if (moveModal.mode === 'single' && moveModal.targetWbp) {
        await moveKamtibRoom({
          wbpId: moveModal.targetWbp.id,
          kamarBaru: cleanKamar,
          blokBaru: resolvedBlok,
          catatan: moveNote.trim(),
        });
        showToast(
          `${moveModal.targetWbp.nama} dipindahkan ke ${formatRoomLocation(resolvedBlok, cleanKamar)}.`,
          'success'
        );
      } else {
        const res = await moveKamtibRoomBulk({
          wbpIds: Array.from(selectedIds),
          kamarBaru: cleanKamar,
          blokBaru: resolvedBlok,
          catatan: moveNote.trim(),
        });
        showToast(
          `${res.movedCount} WBP dipindahkan ke ${formatRoomLocation(resolvedBlok, cleanKamar)}.`,
          'success'
        );
        setSelectedIds(new Set());
      }
      setMoveModal({ open: false, mode: 'single' });
      await onUpdated();
    } catch (err: any) {
      showToast(err?.message || 'Gagal memindahkan kamar.', 'error');
    } finally {
      setSubmittingMove(false);
    }
  };

  const hasFilter = Boolean(
    search || blokFilter !== 'all' || kamarFilter !== 'all' || statusFilter !== 'all'
  );

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            Kelola Kamar WBP
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Ubah penempatan blok dan kamar warga binaan. Perubahan langsung tersinkron ke Klinik tanpa mengubah riwayat kamar kunjungan lama.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(() => {
            const reportTitle =
              kamarFilter !== 'all'
                ? `DAFTAR PENGHUNI KAMAR ${kamarFilter}`
                : blokFilter !== 'all'
                ? `DAFTAR PENGHUNI ${blokFilter.toUpperCase()}`
                : statusFilter === 'warn_11'
                ? 'DAFTAR WBP KAMAR 11 (≥ 14 HARI)'
                : statusFilter === 'warn_7'
                ? 'DAFTAR WBP KAMAR 7 (SUDAH VONIS)'
                : statusFilter === 'kosong'
                ? 'DAFTAR WBP BELUM BERKAMAR'
                : 'DAFTAR HUNIAN WBP AKTIF';
            const reportParams = {
              title: reportTitle,
              blok: blokFilter !== 'all' ? blokFilter : undefined,
              kamar: kamarFilter !== 'all' ? kamarFilter : undefined,
              wbpList: filteredList,
            };
            return (
              <>
                <button
                  type="button"
                  disabled={filteredList.length === 0}
                  onClick={() => void exportKamtibRoomReport('pdf', reportParams)}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500 disabled:opacity-40 text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  disabled={filteredList.length === 0}
                  onClick={() => void exportKamtibRoomReport('word', reportParams)}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Word</span>
                </button>
              </>
            );
          })()}
        </div>
      </div>

      {/* KPI Strip */}
      <KpiStrip
        columns={4}
        items={[
          { id: 'k-total', label: 'Total WBP', value: kpiStats.total, unit: 'orang' },
          { id: 'k-bawah', label: 'Blok Bawah', value: kpiStats.blokBawah, unit: 'orang', tone: 'indigo' },
          { id: 'k-atas', label: 'Blok Atas', value: kpiStats.blokAtas, unit: 'orang', tone: 'teal' },
          {
            id: 'k-cek',
            label: 'Perlu Dicek / Kosong',
            value: kpiStats.perluAtauKosong,
            unit: 'orang',
            tone: kpiStats.perluAtauKosong > 0 ? 'amber' : 'default',
          },
        ]}
      />

      {/* Search & Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama WBP, NIK, no. reg, atau kamar…"
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Blok"
              value={blokFilter}
              onChange={(e) => {
                setBlokFilter(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[40px] px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
            >
              <option value="all">Semua Blok</option>
              {BLOK_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Kamar"
              value={kamarFilter}
              onChange={(e) => {
                setKamarFilter(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[40px] px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
            >
              <option value="all">Semua Kamar</option>
              {availableRooms.map((r) => (
                <option key={r} value={r}>
                  Kamar {r}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setPage(1);
              }}
              className="w-full min-h-[40px] px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
            >
              <option value="all">Semua Status Data</option>
              <option value="aktif">Aktif</option>
              <option value="perlu_dicek">Perlu Dicek (SIDB)</option>
              <option value="warn_11">Kamar 11 (≥ 14 Hari)</option>
              <option value="warn_7">Kamar 7 (Sudah Vonis)</option>
              <option value="kosong">Belum Berkamar</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Menampilkan {filteredList.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filteredList.length)} dari {filteredList.length} WBP
          </span>
          {hasFilter && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setBlokFilter('all');
                setKamarFilter('all');
                setStatusFilter('all');
                setPage(1);
              }}
              className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400 hover:underline"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Filter</span>
            </button>
          )}
        </div>
      </div>

      {/* Bulk Action Toolbar */}
      {selectedIds.size > 0 && (
        <div className="bg-slate-900 dark:bg-amber-950/80 border border-slate-800 dark:border-amber-800 text-white rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold flex items-center gap-2 tabular-nums">
            <Users className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{selectedIds.size} WBP dipilih</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
            >
              Batal Pilih
            </button>
            {onRequestArchive && (
              <button
                type="button"
                onClick={() => {
                  const targets = activeWbpList.filter((w) => selectedIds.has(w.id));
                  if (targets.length > 0) onRequestArchive(targets);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Arsipkan (Bebas/Pindah)</span>
              </button>
            )}
            <button
              type="button"
              onClick={openBulkMove}
              className="px-4 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Pindah Kamar Massal</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Data Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : pageItems.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <Users className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Tidak ada data WBP yang sesuai
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Coba ubah kata kunci pencarian atau reset filter blok/kamar.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 font-semibold">
                    <th className="py-3 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={pageAllSelected}
                        onChange={toggleSelectPage}
                        aria-label="Pilih semua WBP di halaman ini"
                        className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                      />
                    </th>
                    <th className="py-3 px-3">Nama WBP</th>
                    <th className="py-3 px-3">NIK / No. Reg</th>
                    <th className="py-3 px-3">Kategori</th>
                    <th className="py-3 px-3">Blok / Kamar Aktif</th>
                    <th className="py-3 px-3 whitespace-nowrap">Lama di Kamar</th>
                    <th className="py-3 px-3">Status / Peringatan</th>
                    <th className="py-3 px-4 text-right w-40">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {pageItems.map((w) => {
                    const checked = selectedIds.has(w.id);
                    const kamar = normalizeRoomText(w.kamar || w.kamar_sidb);
                    const blok = w.blok || determineBlokFromKamar(kamar);
                    const dur = formatRoomDuration(w.kamar_sejak);
                    const k11 = hasKamar11Warning(w);
                    const k7 = hasKamar7SentenceWarning(w);
                    return (
                      <tr
                        key={w.id}
                        className={`transition-colors ${
                          checked
                            ? 'bg-amber-50/70 dark:bg-amber-950/20'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectOne(w.id)}
                            aria-label={`Pilih ${w.nama}`}
                            className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          {onSelectWbp ? (
                            <button
                              type="button"
                              onClick={() => onSelectWbp(w)}
                              className="font-semibold text-slate-900 dark:text-white hover:text-amber-700 dark:hover:text-amber-400 text-left"
                            >
                              {w.nama}
                            </button>
                          ) : (
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {w.nama}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {w.jenis_kelamin}
                            {w.tgl_ekspirasi ? ` · Eks. ${w.tgl_ekspirasi}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          <div>{w.nik || '-'}</div>
                          <div className="text-[11px] text-slate-400">
                            {w.no_reg_instansi || '-'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {w.kategori || '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {kamar ? `Kamar ${kamar}` : 'Belum berkamar'}
                          </span>
                          {blok && (
                            <span className="text-slate-500 dark:text-slate-400">
                              {' '}
                              · {blok}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">
                          <div>{dur.label}</div>
                          {dur.days !== null && (
                            <div className="text-[11px] text-slate-400">sejak {dur.sinceLabel}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[11px]">
                          {k7 ? (
                            <span className="font-semibold text-rose-700 dark:text-rose-400 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              Sudah Vonis
                            </span>
                          ) : k11 ? (
                            <span className="font-semibold text-amber-800 dark:text-amber-400 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              ≥ 14 Hari
                            </span>
                          ) : w.perlu_dicek ? (
                            <span className="font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              Perlu Dicek
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              {w.sumber_update || 'Aktif'}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {w.perlu_dicek && onRequestArchive && (
                              <button
                                type="button"
                                onClick={() => onRequestArchive([w])}
                                className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg inline-flex items-center gap-1 transition-colors"
                                title="Arsipkan (Bebas / Pindah)"
                              >
                                <Archive className="w-3 h-3" />
                                <span>Arsip</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openSingleMove(w)}
                              className="px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800/80 rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Pindah</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {pageItems.map((w) => {
                const checked = selectedIds.has(w.id);
                const kamar = normalizeRoomText(w.kamar || w.kamar_sidb);
                const blok = w.blok || determineBlokFromKamar(kamar);
                const dur = formatRoomDuration(w.kamar_sejak);
                const k11 = hasKamar11Warning(w);
                const k7 = hasKamar7SentenceWarning(w);
                return (
                  <div
                    key={w.id}
                    className={`p-4 flex items-start gap-3 ${
                      checked ? 'bg-amber-50/60 dark:bg-amber-950/20' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelectOne(w.id)}
                      aria-label={`Pilih ${w.nama}`}
                      className="mt-1 w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-600 shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1 text-xs">
                      {onSelectWbp ? (
                        <button
                          type="button"
                          onClick={() => onSelectWbp(w)}
                          className="font-semibold text-slate-900 dark:text-white hover:text-amber-700 dark:hover:text-amber-400 text-left truncate block w-full"
                        >
                          {w.nama}
                        </button>
                      ) : (
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {w.nama}
                        </div>
                      )}
                      <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        {w.nik || '-'}
                      </div>
                      <div className="text-slate-700 dark:text-slate-200 font-medium">
                        {formatRoomLocation(blok, kamar)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Lama di kamar: {dur.label}
                        {dur.days !== null ? ` (sejak ${dur.sinceLabel})` : ''}
                      </div>
                      {(k7 || k11 || w.perlu_dicek) && (
                        <div
                          className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                            k7
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>
                            {k7 ? 'Sudah Vonis' : k11 ? 'Kamar 11 ≥ 14 Hari' : 'Perlu Dicek'}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openSingleMove(w)}
                        className="px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg whitespace-nowrap"
                      >
                        Pindah
                      </button>
                      {w.perlu_dicek && onRequestArchive && (
                        <button
                          type="button"
                          onClick={() => onRequestArchive([w])}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg whitespace-nowrap inline-flex items-center justify-center gap-1"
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

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 rounded-lg"
                >
                  Sebelumnya
                </button>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Halaman {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 rounded-lg"
                >
                  Berikutnya
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Move Room Modal (Single & Bulk) */}
      {moveModal.open && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingMove) {
              setMoveModal({ open: false, mode: 'single' });
            }
          }}
          role="dialog"
          aria-modal="true"
          aria-label={moveModal.mode === 'bulk' ? 'Pindah Kamar Massal' : 'Pindah Kamar WBP'}
        >
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {moveModal.mode === 'bulk'
                    ? `Pindah Kamar Massal (${selectedIds.size} WBP)`
                    : 'Pindah Kamar WBP'}
                </h3>
                {moveModal.mode === 'single' && moveModal.targetWbp && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {moveModal.targetWbp.nama} · Saat ini:{' '}
                    {formatRoomLocation(moveModal.targetWbp.blok, moveModal.targetWbp.kamar)}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={submittingMove}
                onClick={() => setMoveModal({ open: false, mode: 'single' })}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Tutup modal pindah kamar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmMove} className="p-5 space-y-4">
              {/* Blok Selector */}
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
                        setDestBlok(b);
                        setDestKamar('');
                      }}
                      className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                        destBlok === b
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-600 dark:border-amber-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              {/* Room Preset Buttons */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Pilih Cepat Kamar ({destBlok})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(ROOM_PRESETS_BY_BLOK[destBlok] || []).map((room) => (
                    <button
                      key={room}
                      type="button"
                      onClick={() => setDestKamar(room)}
                      className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-lg border transition-colors ${
                        destKamar.trim().toLowerCase() === room.toLowerCase()
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700'
                      }`}
                    >
                      {room}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Room Input */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Kamar Tujuan (atau ketik manual)
                </label>
                <input
                  type="text"
                  required
                  value={destKamar}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDestKamar(val);
                    const autoBlok = determineBlokFromKamar(val);
                    if (autoBlok) setDestBlok(autoBlok);
                  }}
                  placeholder="Contoh: 5, 11, TAMPING, LANSIA, atau nama sel lain"
                  className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
                />
              </div>

              {/* Optional Reason */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Catatan / Alasan Pemindahan (opsional)
                </label>
                <input
                  type="text"
                  value={moveNote}
                  onChange={(e) => setMoveNote(e.target.value)}
                  placeholder="Misal: Penyesuaian hunian blok, mutasi pengamanan…"
                  maxLength={300}
                  className="w-full min-h-[40px] px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={submittingMove}
                  onClick={() => setMoveModal({ open: false, mode: 'single' })}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingMove || !destKamar.trim()}
                  className="px-5 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{submittingMove ? 'Menyimpan…' : 'Simpan Perpindahan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
