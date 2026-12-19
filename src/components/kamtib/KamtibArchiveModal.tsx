/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Archive, X } from 'lucide-react';
import type { KamtibWbpItem, WbpArchiveReason } from '../../types';
import { archiveKamtibWbp, updateArchivedKamtibWbp } from '../../lib/kamtibApi';
import { getTodayDateIndoWita } from '../../lib/kamtibRoomUtils';
import { showToast } from '../../lib/feedback';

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

interface KamtibArchiveModalProps {
  open: boolean;
  mode: 'archive' | 'edit';
  targets: KamtibWbpItem[];
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

export default function KamtibArchiveModal({
  open,
  mode,
  targets,
  onClose,
  onSuccess,
}: KamtibArchiveModalProps) {
  const [alasan, setAlasan] = useState<WbpArchiveReason>('Bebas');
  const [tanggalIso, setTanggalIso] = useState('');
  const [catatan, setCatatan] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && targets[0]) {
      const t = targets[0];
      setAlasan(t.alasan_arsip === 'Pindah' ? 'Pindah' : 'Bebas');
      setTanggalIso(indoToIsoDate(t.tanggal_arsip || getTodayDateIndoWita()));
      setCatatan(t.catatan_arsip || '');
    } else {
      setAlasan('Bebas');
      setTanggalIso(indoToIsoDate(getTodayDateIndoWita()));
      setCatatan('');
    }
  }, [open, mode, targets]);

  if (!open || targets.length === 0) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCatatan = catatan.trim();
    if (!cleanCatatan) {
      showToast('Keterangan bebas atau pindah wajib diisi.', 'error');
      return;
    }
    const tanggalIndo = isoToIndoDate(tanggalIso) || getTodayDateIndoWita();
    setSaving(true);
    try {
      if (mode === 'edit' && targets[0]) {
        await updateArchivedKamtibWbp(targets[0].id, {
          alasan,
          tanggal: tanggalIndo,
          catatan: cleanCatatan,
        });
        showToast('Keterangan arsip berhasil diperbarui.', 'success');
      } else {
        await archiveKamtibWbp({
          wbpIds: targets.map((t) => t.id),
          alasan,
          tanggal: tanggalIndo,
          catatan: cleanCatatan,
        });
        showToast(
          `${targets.length} WBP dipindahkan ke Arsip ${alasan}. Total aktif di Klinik & Kamtib ikut disesuaikan.`,
          'success'
        );
      }
      await onSuccess();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan data arsip.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'edit' ? 'Edit Keterangan Arsip' : 'Arsipkan WBP Bebas / Pindah'}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Archive className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {mode === 'edit'
                  ? 'Edit Keterangan Arsip WBP'
                  : targets.length > 1
                  ? `Arsipkan ${targets.length} WBP (Bebas / Pindah)`
                  : 'Arsipkan WBP (Bebas / Pindah)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {targets.length === 1
                  ? targets[0].nama
                  : 'Data tidak dihapus, hanya dipisahkan ke Arsip Bebas/Pindah.'}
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
          <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 rounded-lg px-3 py-2.5 leading-relaxed">
            Data WBP akan dipisahkan ke menu <strong>Arsip Bebas/Pindah</strong> dan tidak lagi dihitung dalam total WBP aktif. Seluruh riwayat medis di Klinik tetap aman.
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Status Keluar
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['Bebas', 'Pindah'] as WbpArchiveReason[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setAlasan(opt)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                    alasan === opt
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-600 dark:border-amber-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Tanggal {alasan}
            </label>
            <input
              type="date"
              value={tanggalIso}
              onChange={(e) => setTanggalIso(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Keterangan <span className="text-rose-600">*</span>
            </label>
            <textarea
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder={
                alasan === 'Bebas'
                  ? 'Contoh: Bebas murni / PB / CB berdasarkan SK...'
                  : 'Contoh: Pindah ke Lapas Kelas IIA Mataram...'
              }
              className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 resize-none"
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
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-700 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Menyimpan...' : mode === 'edit' ? 'Simpan Perubahan' : 'Simpan ke Arsip'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
