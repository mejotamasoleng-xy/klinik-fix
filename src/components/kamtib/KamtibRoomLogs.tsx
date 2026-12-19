/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Search, Download, ArrowRight, History, RotateCcw, Printer, FileText } from 'lucide-react';
import type { RiwayatPindahKamarItem } from '../../types';
import { buildRoomMoveSourceLabel, formatRoomLocation } from '../../lib/kamtibRoomUtils';
import { exportRoomLogsToExcel } from '../../lib/kamtibApi';
import { exportKamtibRoomLogsReport } from '../../lib/kamtibReport';
import { showToast } from '../../lib/feedback';

interface KamtibRoomLogsProps {
  logs: RiwayatPindahKamarItem[];
  loading: boolean;
}

function parseIndoDateMs(dStr: string): number | null {
  if (!dStr) return null;
  const parts = dStr.split('/').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const d = new Date(parts[2], parts[1] - 1, parts[0]);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function parseIsoStartEnd(iso: string, endOfDay = false): number | null {
  if (!iso) return null;
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const d = endOfDay
    ? new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999)
    : new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export default function KamtibRoomLogs({ logs, loading }: KamtibRoomLogsProps) {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const startMs = parseIsoStartEnd(startDate, false);
    const endMs = parseIsoStartEnd(endDate, true);

    return logs.filter((item) => {
      if (sourceFilter !== 'all' && item.sumber !== sourceFilter) return false;
      if (q) {
        const haystack = [
          item.nama_wbp,
          item.nik,
          item.kamar_lama,
          item.kamar_baru,
          item.blok_lama,
          item.blok_baru,
          item.catatan,
          item.petugas,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (startMs !== null || endMs !== null) {
        const itemMs = parseIndoDateMs(item.tanggal);
        if (itemMs === null) return false;
        if (startMs !== null && itemMs < startMs) return false;
        if (endMs !== null && itemMs > endMs) return false;
      }
      return true;
    });
  }, [logs, search, sourceFilter, startDate, endDate]);

  const hasFilters = Boolean(search || sourceFilter !== 'all' || startDate || endDate);

  const handleExport = () => {
    if (filteredLogs.length === 0) {
      showToast('Tidak ada data riwayat untuk diekspor.', 'warning');
      return;
    }
    exportRoomLogsToExcel(filteredLogs);
    showToast(`Berhasil mengekspor ${filteredLogs.length} baris riwayat.`, 'success');
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            Riwayat Pindah Kamar
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {filteredLogs.length} dari {logs.length} catatan perpindahan kamar WBP
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const parts: string[] = [];
              if (sourceFilter !== 'all') parts.push(`Sumber: ${buildRoomMoveSourceLabel(sourceFilter)}`);
              if (startDate || endDate) parts.push(`Periode: ${startDate || '...'} s/d ${endDate || '...'}`);
              if (search.trim()) parts.push(`Cari: "${search.trim()}"`);
              void exportKamtibRoomLogsReport('pdf', filteredLogs, parts.join(' · ') || 'Semua Data');
            }}
            disabled={filteredLogs.length === 0}
            className="min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500 disabled:opacity-40 text-white rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const parts: string[] = [];
              if (sourceFilter !== 'all') parts.push(`Sumber: ${buildRoomMoveSourceLabel(sourceFilter)}`);
              if (startDate || endDate) parts.push(`Periode: ${startDate || '...'} s/d ${endDate || '...'}`);
              if (search.trim()) parts.push(`Cari: "${search.trim()}"`);
              void exportKamtibRoomLogsReport('word', filteredLogs, parts.join(' · ') || 'Semua Data');
            }}
            disabled={filteredLogs.length === 0}
            className="min-h-[40px] px-3.5 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Word</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={filteredLogs.length === 0}
            className="min-h-[40px] px-3.5 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama WBP, NIK, kamar, atau catatan…"
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>

          <div className="md:col-span-3 flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-x-auto">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'manual', label: 'Manual' },
              { id: 'massal', label: 'Massal' },
              { id: 'sidb', label: 'SIDB' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceFilter(tab.id)}
                className={`flex-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  sourceFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="md:col-span-4 flex items-center gap-2">
            <input
              type="date"
              aria-label="Tanggal Awal Log"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
            <span className="text-xs text-slate-400 shrink-0">s/d</span>
            <input
              type="date"
              aria-label="Tanggal Akhir Log"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>
        </div>

        {hasFilters && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSourceFilter('all');
                setStartDate('');
                setEndDate('');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Filter</span>
            </button>
          </div>
        )}
      </div>

      {/* Log Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <History className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {logs.length === 0
                ? 'Belum ada riwayat perpindahan kamar'
                : 'Tidak ada catatan yang cocok dengan filter'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {logs.length === 0
                ? 'Setiap pemindahan kamar satuan, massal, atau perubahan kamar dari impor SIDB akan otomatis tercatat di sini.'
                : 'Ubah kata kunci pencarian, sumber, atau rentang tanggal untuk melihat catatan lain.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 font-semibold">
                    <th className="py-3 px-4 w-36">Waktu (WITA)</th>
                    <th className="py-3 px-4">Nama WBP</th>
                    <th className="py-3 px-4">Perpindahan Kamar</th>
                    <th className="py-3 px-4 w-28">Sumber</th>
                    <th className="py-3 px-4">Catatan</th>
                    <th className="py-3 px-4 w-24">Petugas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredLogs.map((log) => (
                    <tr
                      key={log.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 align-top font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                        <div>{log.tanggal}</div>
                        <div className="text-[11px] text-slate-400">{log.jam} WITA</div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {log.nama_wbp}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                          {log.nik || '-'}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="flex flex-wrap items-center gap-1.5 text-slate-700 dark:text-slate-200">
                          <span className="text-slate-500 dark:text-slate-400">
                            {formatRoomLocation(log.blok_lama, log.kamar_lama)}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {formatRoomLocation(log.blok_baru, log.kamar_baru)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top whitespace-nowrap text-slate-600 dark:text-slate-300 font-medium">
                        {buildRoomMoveSourceLabel(log.sumber)}
                      </td>
                      <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-400 max-w-xs">
                        {log.catatan || '-'}
                      </td>
                      <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {log.petugas}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLogs.map((log) => (
                <div key={log.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {log.nama_wbp}
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                      {log.tanggal} · {log.jam}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                    <span>{formatRoomLocation(log.blok_lama, log.kamar_lama)}</span>
                    <ArrowRight className="w-3 h-3 text-amber-600 shrink-0" />
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {formatRoomLocation(log.blok_baru, log.kamar_baru)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                    <span>{buildRoomMoveSourceLabel(log.sumber)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Oleh {log.petugas}</span>
                    {log.catatan && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{log.catatan}</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
