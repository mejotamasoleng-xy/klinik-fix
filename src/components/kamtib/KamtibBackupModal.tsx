/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  Upload,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import type {
  KamtibWbpItem,
  PelanggaranWbpItem,
  RiwayatPindahKamarItem,
  SidbUpdateHistory,
} from '../../types';
import {
  exportKamtibBackupToExcel,
  exportKamtibFullBackup,
  parseKamtibBackupFile,
  restoreKamtibFullBackup,
} from '../../lib/kamtibApi';
import type { KamtibBackupPayload, KamtibBackupSummary } from '../../lib/kamtibBackupUtils';
import { showToast } from '../../lib/feedback';

interface KamtibBackupModalProps {
  open: boolean;
  wbpList: KamtibWbpItem[];
  roomLogs: RiwayatPindahKamarItem[];
  violations: PelanggaranWbpItem[];
  sidbHistory: SidbUpdateHistory[];
  onClose: () => void;
  onRestored: () => Promise<void> | void;
}

export default function KamtibBackupModal({
  open,
  wbpList,
  roomLogs,
  violations,
  sidbHistory,
  onClose,
  onRestored,
}: KamtibBackupModalProps) {
  const [exportingJson, setExportingJson] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    fileName: string;
    payload: KamtibBackupPayload;
    summary: KamtibBackupSummary;
  } | null>(null);

  if (!open) return null;

  const activeCount = wbpList.filter((w) => w.status_arsip !== 'arsip').length;
  const archivedCount = wbpList.length - activeCount;

  const handleExportJson = async () => {
    if (exportingJson) return;
    setExportingJson(true);
    setErrorMsg(null);
    try {
      const payload = await exportKamtibFullBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BACKUP_MENYELURUH_KAMTIB_LAPAS_DOMPU_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Backup menyeluruh Kamtib (.json) berhasil diunduh.', 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengunduh backup JSON.');
    } finally {
      setExportingJson(false);
    }
  };

  const handleExportExcel = async () => {
    if (exportingExcel) return;
    setExportingExcel(true);
    setErrorMsg(null);
    try {
      const payload = await exportKamtibFullBackup();
      await exportKamtibBackupToExcel(payload);
      showToast('Backup menyeluruh Kamtib (.xlsx, 5 sheet) berhasil diunduh.', 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengunduh backup Excel.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleSelectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setParsing(true);
    setErrorMsg(null);
    setConfirmed(false);
    try {
      const parsed = await parseKamtibBackupFile(file);
      setPreview({ fileName: file.name, payload: parsed.payload, summary: parsed.summary });
    } catch (err: any) {
      setPreview(null);
      setErrorMsg(err?.message || 'Gagal membaca file cadangan Kamtib.');
    } finally {
      setParsing(false);
    }
  };

  const handleRestore = async () => {
    if (!preview || !confirmed || restoring) return;
    setRestoring(true);
    setErrorMsg(null);
    try {
      const res = await restoreKamtibFullBackup(preview.payload);
      showToast(
        `Pemulihan selesai: ${res.restored.wbpCount} WBP, ${res.restored.roomLogsCount} log kamar, ${res.restored.violationsCount} pelanggaran.`,
        'success'
      );
      setPreview(null);
      setConfirmed(false);
      await onRestored();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memulihkan cadangan Kamtib.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Backup dan Restore Kamtib"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
              <DatabaseBackup className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Backup & Restore Kamtib
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Mencakup data WBP, arsip, lama tinggal kamar, catatan Kamar 11, riwayat pindah kamar, pelanggaran, & riwayat SIDB.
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

        <div className="p-5 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Ringkasan Data Saat Ini */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">WBP Aktif / Arsip</div>
              <div className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {activeCount.toLocaleString('id-ID')} / {archivedCount.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Log Pindah Kamar</div>
              <div className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {roomLogs.length.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 col-span-2 sm:col-span-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Pelanggaran</div>
              <div className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {violations.length.toLocaleString('id-ID')}
              </div>
            </div>
          </div>

          {/* Unduh Backup */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              1. Unduh Cadangan Menyeluruh
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportJson}
                disabled={exportingJson}
                className="px-3.5 py-2.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-700 text-white disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>{exportingJson ? 'Menyiapkan…' : 'Unduh Backup JSON'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={exportingExcel}
                className="px-3.5 py-2.5 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{exportingExcel ? 'Menyiapkan…' : 'Unduh Backup Excel'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Riwayat SIDB saat ini: <span className="tabular-nums font-medium">{sidbHistory.length}</span> sesi. Data medis & BPJS Klinik tetap terpisah.
            </p>
          </div>

          {/* Pulihkan Backup */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              2. Pulihkan dari File Cadangan (JSON / Excel)
            </h4>

            <label className="w-full py-2.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-600 dark:hover:border-amber-500 bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer flex items-center justify-center gap-2 transition-colors">
              <Upload className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>{parsing ? 'Membaca file…' : 'Pilih File Cadangan Kamtib (.json / .xlsx)'}</span>
              <input
                type="file"
                accept=".json,.xlsx,.xls"
                onChange={handleSelectFile}
                disabled={parsing || restoring}
                className="hidden"
              />
            </label>

            {preview && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs">
                    <div className="font-bold text-slate-900 dark:text-white break-all">
                      {preview.fileName}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      Versi {preview.summary.version} · Diekspor: {preview.summary.exportedAt}
                    </div>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-700 dark:text-slate-200 tabular-nums">
                  <div>WBP Total: <strong>{preview.summary.wbpTotal}</strong></div>
                  <div>Aktif / Arsip: <strong>{preview.summary.wbpAktif} / {preview.summary.wbpArsip}</strong></div>
                  <div>Log Pindah: <strong>{preview.summary.roomLogs}</strong></div>
                  <div>Pelanggaran: <strong>{preview.summary.violations}</strong></div>
                  <div>Riwayat SIDB: <strong>{preview.summary.sidbHistory}</strong></div>
                </div>

                <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                  Pemulihan akan memperbarui data WBP Kamtib serta mengganti riwayat pindah kamar dan catatan pelanggaran sesuai file ini. Data medis, kunjungan, obat, dan BPJS Klinik <strong>tetap aman</strong>.
                </p>

                <label className="flex items-start gap-2 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                  />
                  <span>Saya telah memeriksa ringkasan di atas dan ingin memulihkan cadangan Kamtib ini.</span>
                </label>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreview(null);
                      setConfirmed(false);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={!confirmed || restoring}
                    onClick={handleRestore}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50"
                  >
                    {restoring ? 'Memulihkan…' : 'Pulihkan Sekarang'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
