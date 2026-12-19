/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  FileText,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { exportKamtibViolationsReport } from '../../lib/kamtibReport';
import type { KamtibWbpItem, PelanggaranWbpItem } from '../../types';
import {
  createKamtibViolation,
  deleteKamtibViolation,
  exportViolationsToExcel,
  updateKamtibViolation,
} from '../../lib/kamtibApi';
import {
  compareIsoDateIndoDesc,
  formatRoomLocation,
  getTodayDateIndoWita,
  isWbpArchived,
} from '../../lib/kamtibRoomUtils';
import { confirmDialog, showToast } from '../../lib/feedback';
import KpiStrip from '../ui/KpiStrip';

function indoToIsoDate(indo: string): string {
  const parts = String(indo || '').trim().split('/');
  if (parts.length !== 3) return '';
  return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
}

function isoToIndoDate(iso: string): string {
  const parts = String(iso || '').trim().split('-');
  if (parts.length !== 3) return '';
  return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
}

interface KamtibViolationModalProps {
  open: boolean;
  wbpList: KamtibWbpItem[];
  preselectedWbp?: KamtibWbpItem | null;
  editing?: PelanggaranWbpItem | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function KamtibViolationModal({
  open,
  wbpList,
  preselectedWbp,
  editing,
  onClose,
  onSaved,
}: KamtibViolationModalProps) {
  const [wbpSearch, setWbpSearch] = useState('');
  const [selectedWbp, setSelectedWbp] = useState<KamtibWbpItem | null>(null);
  const [tanggalIso, setTanggalIso] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      const found = editing.wbp_id ? wbpList.find((w) => w.id === editing.wbp_id) || null : null;
      setSelectedWbp(found);
      setWbpSearch(editing.nama_wbp || '');
      setTanggalIso(indoToIsoDate(editing.tanggal || getTodayDateIndoWita()));
      setKeterangan(editing.keterangan || '');
    } else {
      setSelectedWbp(preselectedWbp || null);
      setWbpSearch(preselectedWbp ? preselectedWbp.nama : '');
      setTanggalIso(indoToIsoDate(getTodayDateIndoWita()));
      setKeterangan('');
    }
  }, [open, editing, preselectedWbp, wbpList]);

  const candidates = useMemo(() => {
    if (editing || selectedWbp) return [];
    const q = wbpSearch.trim().toLowerCase();
    const sorted = [...wbpList].sort((a, b) => {
      const archA = isWbpArchived(a) ? 1 : 0;
      const archB = isWbpArchived(b) ? 1 : 0;
      if (archA !== archB) return archA - archB;
      return a.nama.localeCompare(b.nama, 'id');
    });
    if (!q) return sorted.slice(0, 12);
    return sorted
      .filter(
        (w) =>
          w.nama.toLowerCase().includes(q) ||
          (w.nik || '').toLowerCase().includes(q) ||
          (w.kamar || '').toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [wbpList, wbpSearch, editing, selectedWbp]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tanggalIndo = isoToIndoDate(tanggalIso);
    const cleanKet = keterangan.trim();
    if (!tanggalIndo) {
      showToast('Pilih tanggal pelanggaran terlebih dahulu.', 'error');
      return;
    }
    if (!cleanKet) {
      showToast('Uraian pelanggaran wajib diisi.', 'error');
      return;
    }
    if (!editing && !selectedWbp) {
      showToast('Pilih WBP dari daftar pencarian terlebih dahulu.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateKamtibViolation(editing.id, {
          tanggal: tanggalIndo,
          keterangan: cleanKet,
        });
        showToast('Catatan pelanggaran berhasil diperbarui.', 'success');
      } else if (selectedWbp) {
        await createKamtibViolation({
          wbpId: selectedWbp.id,
          tanggal: tanggalIndo,
          keterangan: cleanKet,
        });
        showToast(`Pelanggaran untuk ${selectedWbp.nama} berhasil dicatat.`, 'success');
      }
      await onSaved();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan catatan pelanggaran.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Edit Pelanggaran WBP' : 'Catat Pelanggaran WBP'}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editing ? 'Edit Catatan Pelanggaran' : 'Catat Pelanggaran WBP'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Data pelanggaran tersimpan khusus untuk Kamtib (tidak tampil di Klinik).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* WBP Picker */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Nama WBP <span className="text-rose-600">*</span>
            </label>
            {editing ? (
              <div className="px-3 py-2 rounded-lg text-sm font-semibold bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white">
                {editing.nama_wbp}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-2 tabular-nums">
                  {editing.nik || ''}
                </span>
              </div>
            ) : selectedWbp ? (
              <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {selectedWbp.nama}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {selectedWbp.nik || '-'} · {formatRoomLocation(selectedWbp.blok, selectedWbp.kamar)}
                  </div>
                </div>
                {!preselectedWbp && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWbp(null);
                      setWbpSearch('');
                    }}
                    className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline shrink-0"
                  >
                    Ganti
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={wbpSearch}
                    onChange={(e) => setWbpSearch(e.target.value)}
                    placeholder="Ketik nama, NIK, atau kamar WBP..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                    autoFocus
                  />
                </div>
                <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                  {candidates.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      Tidak ditemukan WBP yang cocok.
                    </div>
                  ) : (
                    candidates.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => {
                          setSelectedWbp(w);
                          setWbpSearch(w.nama);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                          <span className="truncate">{w.nama}</span>
                          {isWbpArchived(w) && (
                            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 shrink-0">
                              Arsip: {w.alasan_arsip}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {w.nik || '-'} · {formatRoomLocation(w.blok, w.kamar)}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Date */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Tanggal Pelanggaran <span className="text-rose-600">*</span>
            </label>
            <input
              type="date"
              value={tanggalIso}
              onChange={(e) => setTanggalIso(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Uraian Pelanggaran <span className="text-rose-600">*</span>
            </label>
            <textarea
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Tuliskan jenis dan kronologi pelanggaran..."
              className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 resize-none"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Pelanggaran'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface KamtibViolationsProps {
  wbpList: KamtibWbpItem[];
  violations: PelanggaranWbpItem[];
  loading: boolean;
  onUpdated: () => Promise<void>;
  onSelectWbp: (w: KamtibWbpItem) => void;
  onOpenAdd: () => void;
  onOpenEdit: (v: PelanggaranWbpItem) => void;
}

export default function KamtibViolations({
  wbpList,
  violations,
  loading,
  onUpdated,
  onSelectWbp,
  onOpenAdd,
  onOpenEdit,
}: KamtibViolationsProps) {
  const [query, setQuery] = useState('');
  const [startIso, setStartIso] = useState('');
  const [endIso, setEndIso] = useState('');

  const wbpMap = useMemo(() => new Map(wbpList.map((w) => [w.id, w])), [wbpList]);

  const kpi = useMemo(() => {
    const todayParts = getTodayDateIndoWita().split('/');
    const monthKey = todayParts.length === 3 ? `${todayParts[1]}/${todayParts[2]}` : '';
    const thisMonth = violations.filter((v) => String(v.tanggal || '').endsWith(monthKey)).length;
    const uniqueWbp = new Set(violations.map((v) => v.wbp_id || v.nama_wbp.toLowerCase())).size;
    return { total: violations.length, thisMonth, uniqueWbp };
  }, [violations]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...violations]
      .filter((v) => {
        if (q) {
          const match =
            v.nama_wbp.toLowerCase().includes(q) ||
            (v.nik || '').toLowerCase().includes(q) ||
            v.keterangan.toLowerCase().includes(q);
          if (!match) return false;
        }
        if (startIso || endIso) {
          const key = indoToIsoDate(v.tanggal);
          if (startIso && key < startIso) return false;
          if (endIso && key > endIso) return false;
        }
        return true;
      })
      .sort((a, b) => compareIsoDateIndoDesc(a.tanggal, b.tanggal));
  }, [violations, query, startIso, endIso]);

  const handleDelete = async (v: PelanggaranWbpItem) => {
    const ok = await confirmDialog({
      title: 'Hapus Catatan Pelanggaran?',
      message: `Catatan pelanggaran ${v.nama_wbp} tanggal ${v.tanggal} akan dihapus.`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteKamtibViolation(v.id);
      await onUpdated();
      showToast('Catatan pelanggaran berhasil dihapus.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menghapus pelanggaran.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Pelanggaran WBP
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Catat dan pantau pelanggaran tata tertib WBP. Data ini bersifat internal dan hanya tampil di Portal Kamtib.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const parts: string[] = [];
              if (startIso || endIso) parts.push(`Periode: ${startIso || '...'} s/d ${endIso || '...'}`);
              if (query.trim()) parts.push(`Cari: "${query.trim()}"`);
              void exportKamtibViolationsReport('pdf', filtered, wbpMap, parts.join(' · ') || 'Semua Data');
            }}
            disabled={filtered.length === 0}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white disabled:opacity-40 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const parts: string[] = [];
              if (startIso || endIso) parts.push(`Periode: ${startIso || '...'} s/d ${endIso || '...'}`);
              if (query.trim()) parts.push(`Cari: "${query.trim()}"`);
              void exportKamtibViolationsReport('word', filtered, wbpMap, parts.join(' · ') || 'Semua Data');
            }}
            disabled={filtered.length === 0}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Word</span>
          </button>
          <button
            type="button"
            onClick={() => exportViolationsToExcel(filtered, wbpMap)}
            disabled={filtered.length === 0}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={onOpenAdd}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Catat Pelanggaran</span>
          </button>
        </div>
      </div>

      <KpiStrip
        columns={3}
        items={[
          { id: 'v-total', label: 'Total Catatan', value: kpi.total, unit: 'kasus', tone: kpi.total > 0 ? 'rose' : 'default' },
          { id: 'v-month', label: 'Bulan Ini', value: kpi.thisMonth, unit: 'kasus', tone: 'amber' },
          { id: 'v-wbp', label: 'WBP Tercatat', value: kpi.uniqueWbp, unit: 'orang' },
        ]}
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama WBP, NIK, atau uraian pelanggaran..."
            className="w-full pl-9 pr-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          />
        </div>
        <div className="md:col-span-3">
          <input
            type="date"
            value={startIso}
            onChange={(e) => setStartIso(e.target.value)}
            aria-label="Dari tanggal"
            className="w-full px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="md:col-span-3 flex items-center gap-2">
          <input
            type="date"
            value={endIso}
            onChange={(e) => setEndIso(e.target.value)}
            aria-label="Sampai tanggal"
            className="w-full px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
          />
          {(query || startIso || endIso) && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setStartIso('');
                setEndIso('');
              }}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading && violations.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Memuat catatan pelanggaran...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {violations.length === 0
                ? 'Belum ada catatan pelanggaran WBP.'
                : 'Tidak ada catatan pelanggaran yang sesuai filter pencarian.'}
            </p>
            {violations.length === 0 && (
              <button
                type="button"
                onClick={onOpenAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Pelanggaran Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-4 pr-3 font-semibold w-12">No</th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-3 font-semibold">Nama WBP</th>
                  <th className="py-3 px-3 font-semibold">Kamar</th>
                  <th className="py-3 px-3 font-semibold">Uraian Pelanggaran</th>
                  <th className="py-3 pl-3 pr-4 font-semibold text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((v, idx) => {
                  const targetWbp = v.wbp_id ? wbpMap.get(v.wbp_id) : undefined;
                  return (
                    <tr
                      key={v.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 pl-4 pr-3 tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                        {v.tanggal}
                      </td>
                      <td className="py-3 px-3">
                        {targetWbp ? (
                          <button
                            type="button"
                            onClick={() => onSelectWbp(targetWbp)}
                            className="font-semibold text-slate-900 dark:text-white hover:text-amber-700 dark:hover:text-amber-400 text-left"
                          >
                            {v.nama_wbp}
                          </button>
                        ) : (
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {v.nama_wbp}
                          </span>
                        )}
                        <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                          {v.nik || '-'}
                          {targetWbp && isWbpArchived(targetWbp) ? ` · Arsip (${targetWbp.alasan_arsip})` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {targetWbp ? formatRoomLocation(targetWbp.blok, targetWbp.kamar) : '-'}
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-200 max-w-md whitespace-pre-wrap leading-relaxed">
                        {v.keterangan}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenEdit(v)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Edit pelanggaran"
                            aria-label="Edit pelanggaran"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(v)}
                            className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                            title="Hapus pelanggaran"
                            aria-label="Hapus pelanggaran"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
