/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Download, Edit3, FileText, Printer, RotateCcw, Search } from 'lucide-react';
import type { KamtibWbpItem } from '../../types';
import { exportArchivedWbpToExcel, restoreArchivedKamtibWbp } from '../../lib/kamtibApi';
import { exportKamtibArchiveReport } from '../../lib/kamtibReport';
import {
  compareIsoDateIndoDesc,
  formatRoomLocation,
  isWbpArchived,
} from '../../lib/kamtibRoomUtils';
import { confirmDialog, showToast } from '../../lib/feedback';
import KpiStrip from '../ui/KpiStrip';

interface KamtibArchiveViewProps {
  wbpList: KamtibWbpItem[];
  loading: boolean;
  onUpdated: () => Promise<void>;
  onSelectWbp: (w: KamtibWbpItem) => void;
  onEditArchive: (w: KamtibWbpItem) => void;
}

export default function KamtibArchiveView({
  wbpList,
  loading,
  onUpdated,
  onSelectWbp,
  onEditArchive,
}: KamtibArchiveViewProps) {
  const [query, setQuery] = useState('');
  const [reasonFilter, setReasonFilter] = useState<'all' | 'Bebas' | 'Pindah'>('all');

  const archivedAll = useMemo(
    () => wbpList.filter((w) => isWbpArchived(w)),
    [wbpList]
  );

  const kpi = useMemo(() => {
    const bebas = archivedAll.filter((w) => w.alasan_arsip === 'Bebas').length;
    const pindah = archivedAll.filter((w) => w.alasan_arsip === 'Pindah').length;
    return { total: archivedAll.length, bebas, pindah };
  }, [archivedAll]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...archivedAll]
      .filter((w) => {
        if (reasonFilter !== 'all' && w.alasan_arsip !== reasonFilter) return false;
        if (q) {
          const hit =
            w.nama.toLowerCase().includes(q) ||
            (w.nik || '').toLowerCase().includes(q) ||
            (w.no_reg_instansi || '').toLowerCase().includes(q) ||
            (w.catatan_arsip || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => compareIsoDateIndoDesc(a.tanggal_arsip || '', b.tanggal_arsip || ''));
  }, [archivedAll, query, reasonFilter]);

  const handleRestore = async (w: KamtibWbpItem) => {
    const ok = await confirmDialog({
      title: 'Pulihkan ke Daftar WBP Aktif?',
      message: `${w.nama} akan dikembalikan dari Arsip ${w.alasan_arsip || ''} ke daftar WBP aktif di Kamtib dan Klinik.`,
      confirmLabel: 'Pulihkan',
      cancelLabel: 'Batal',
    });
    if (!ok) return;
    try {
      await restoreArchivedKamtibWbp(w.id);
      await onUpdated();
      showToast(`${w.nama} berhasil dipulihkan ke daftar aktif.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal memulihkan WBP.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Arsip WBP Bebas / Pindah
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            WBP yang tidak lagi ada saat Update SIDB otomatis dipindahkan ke sini tanpa dihapus. Mereka tidak dihitung pada total WBP aktif di Kamtib maupun Klinik.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const parts: string[] = [];
              if (reasonFilter !== 'all') parts.push(`Alasan: ${reasonFilter}`);
              if (query.trim()) parts.push(`Cari: "${query.trim()}"`);
              void exportKamtibArchiveReport('pdf', filtered, parts.join(' · ') || 'Semua Data');
            }}
            disabled={filtered.length === 0}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white disabled:opacity-40 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const parts: string[] = [];
              if (reasonFilter !== 'all') parts.push(`Alasan: ${reasonFilter}`);
              if (query.trim()) parts.push(`Cari: "${query.trim()}"`);
              void exportKamtibArchiveReport('word', filtered, parts.join(' · ') || 'Semua Data');
            }}
            disabled={filtered.length === 0}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Word</span>
          </button>
          <button
            type="button"
            onClick={() => exportArchivedWbpToExcel(filtered)}
            disabled={filtered.length === 0}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      <KpiStrip
        columns={3}
        items={[
          { id: 'ar-total', label: 'Total Arsip', value: kpi.total, unit: 'orang' },
          { id: 'ar-bebas', label: 'Status Bebas', value: kpi.bebas, unit: 'orang', tone: 'teal' },
          { id: 'ar-pindah', label: 'Status Pindah', value: kpi.pindah, unit: 'orang', tone: 'indigo' },
        ]}
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama, NIK, nomor registrasi, atau keterangan bebas/pindah..."
            className="w-full pl-9 pr-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
          {(['all', 'Bebas', 'Pindah'] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setReasonFilter(opt)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                reasonFilter === opt
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {opt === 'all' ? 'Semua' : opt}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading && archivedAll.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Memuat arsip WBP...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            {archivedAll.length === 0
              ? 'Belum ada WBP di Arsip Bebas/Pindah. Gunakan tombol Arsipkan pada WBP berstatus Perlu Dicek atau dari Detail WBP.'
              : 'Tidak ada data arsip yang sesuai filter pencarian.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-4 pr-3 font-semibold w-12">No</th>
                  <th className="py-3 px-3 font-semibold">Nama WBP</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-3 font-semibold">Kamar Terakhir</th>
                  <th className="py-3 px-3 font-semibold">Keterangan</th>
                  <th className="py-3 pl-3 pr-4 font-semibold text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((w, idx) => (
                  <tr
                    key={w.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 pl-4 pr-3 tabular-nums text-slate-400">{idx + 1}</td>
                    <td className="py-3 px-3">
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
                    <td className="py-3 px-3 whitespace-nowrap font-semibold text-slate-700 dark:text-slate-200">
                      {w.alasan_arsip || 'Keluar'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">
                      {w.tanggal_arsip || '-'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {formatRoomLocation(w.blok, w.kamar)}
                    </td>
                    <td className="py-3 px-3 max-w-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                      {w.catatan_arsip || '-'}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditArchive(w)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit keterangan arsip"
                          aria-label="Edit keterangan arsip"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRestore(w)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Pulihkan</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
