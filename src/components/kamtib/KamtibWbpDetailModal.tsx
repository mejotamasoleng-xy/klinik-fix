/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  FileText,
  History,
  Printer,
  RotateCcw,
  Save,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import type {
  KamtibWbpItem,
  PelanggaranWbpItem,
  RiwayatPindahKamarItem,
} from '../../types';
import {
  buildRoomMoveSourceLabel,
  compareIsoDateIndoDesc,
  formatRoomDuration,
  formatRoomLocation,
  hasKamar11Warning,
  hasKamar7SentenceWarning,
  hasNonEmptySentenceDuration,
  isWbpArchived,
} from '../../lib/kamtibRoomUtils';
import { restoreArchivedKamtibWbp, saveKamar11Note } from '../../lib/kamtibApi';
import { confirmDialog, showToast } from '../../lib/feedback';
import { formatSentenceDurationDisplay } from '../../lib/sentenceDurationUtils';

type DetailTab = 'profil' | 'kamar' | 'pelanggaran';

interface KamtibWbpDetailModalProps {
  wbp: KamtibWbpItem | null;
  roomLogs: RiwayatPindahKamarItem[];
  violations: PelanggaranWbpItem[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onRequestMove: (w: KamtibWbpItem) => void;
  onRequestArchive: (w: KamtibWbpItem, mode: 'archive' | 'edit') => void;
  onRequestAddViolation: (w: KamtibWbpItem) => void;
}

export default function KamtibWbpDetailModal({
  wbp,
  roomLogs,
  violations,
  onClose,
  onUpdated,
  onRequestMove,
  onRequestArchive,
  onRequestAddViolation,
}: KamtibWbpDetailModalProps) {
  const [tab, setTab] = useState<DetailTab>('profil');
  const [note11, setNote11] = useState('');
  const [savingNote11, setSavingNote11] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!wbp) return;
    setTab('profil');
    setNote11(wbp.catatan_kamar_11 || '');
  }, [wbp?.id, wbp?.catatan_kamar_11]);

  const wbpRoomLogs = useMemo(() => {
    if (!wbp) return [];
    const nameLower = wbp.nama.trim().toLowerCase();
    return roomLogs
      .filter(
        (l) =>
          (l.wbp_id && l.wbp_id === wbp.id) ||
          (!l.wbp_id && wbp.nik && l.nik === wbp.nik) ||
          (!l.wbp_id && l.nama_wbp.trim().toLowerCase() === nameLower)
      )
      .sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)));
  }, [wbp, roomLogs]);

  const wbpViolations = useMemo(() => {
    if (!wbp) return [];
    const nameLower = wbp.nama.trim().toLowerCase();
    return violations
      .filter(
        (v) =>
          (v.wbp_id && v.wbp_id === wbp.id) ||
          (!v.wbp_id && v.nama_wbp.trim().toLowerCase() === nameLower)
      )
      .sort((a, b) => compareIsoDateIndoDesc(a.tanggal, b.tanggal));
  }, [wbp, violations]);

  if (!wbp) return null;

  const archived = isWbpArchived(wbp);
  const duration = formatRoomDuration(wbp.kamar_sejak);
  const k11Warn = hasKamar11Warning(wbp);
  const k7Warn = hasKamar7SentenceWarning(wbp);

  const k7Reasons: string[] = [];
  if (k7Warn) {
    if (String(wbp.kategori || '').toLowerCase().includes('narapidana')) {
      k7Reasons.push('Kategori tercatat Narapidana');
    }
    if (hasNonEmptySentenceDuration(wbp.lama_pidana)) {
      k7Reasons.push(`Lama pidana terisi (${formatSentenceDurationDisplay(wbp.lama_pidana)})`);
    }
    if (wbp.tgl_ekspirasi && wbp.tgl_ekspirasi.trim() && wbp.tgl_ekspirasi.trim() !== '-') {
      k7Reasons.push(`Tanggal ekspirasi terisi (${wbp.tgl_ekspirasi})`);
    }
  }

  const handleSaveKamar11Note = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNote11(true);
    try {
      await saveKamar11Note(wbp.id, note11.trim());
      await onUpdated();
      showToast('Keterangan Kamar 11 berhasil disimpan.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan keterangan Kamar 11.', 'error');
    } finally {
      setSavingNote11(false);
    }
  };

  const handleRestore = async () => {
    const ok = await confirmDialog({
      title: 'Pulihkan WBP ke Aktif?',
      message: `${wbp.nama} akan dikembalikan dari Arsip ${wbp.alasan_arsip || ''} ke daftar WBP aktif di Kamtib dan Klinik.`,
      confirmLabel: 'Pulihkan',
      cancelLabel: 'Batal',
    });
    if (!ok) return;
    setRestoring(true);
    try {
      await restoreArchivedKamtibWbp(wbp.id);
      await onUpdated();
      showToast(`${wbp.nama} berhasil dipulihkan ke daftar aktif.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal memulihkan WBP.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const infoRows: { label: string; value: string }[] = [
    { label: 'NIK', value: wbp.nik || '-' },
    { label: 'No. Reg Instansi', value: wbp.no_reg_instansi || '-' },
    { label: 'Jenis Kelamin', value: wbp.jenis_kelamin || '-' },
    {
      label: 'Tempat, Tgl Lahir',
      value: [wbp.tempat_lahir, wbp.tanggal_lahir].filter(Boolean).join(', ') || '-',
    },
    { label: 'Alamat', value: wbp.alamat || '-' },
    { label: 'Pekerjaan', value: wbp.pekerjaan || '-' },
    { label: 'Kategori', value: wbp.kategori || '-' },
    { label: 'Perkara / Kejahatan', value: wbp.jenis_kejahatan || '-' },
    { label: 'Lama Pidana', value: formatSentenceDurationDisplay(wbp.lama_pidana) },
    { label: 'Tanggal Masuk', value: wbp.tanggal_masuk || '-' },
    { label: 'Tanggal Ekspirasi', value: wbp.tgl_ekspirasi || '-' },
    { label: 'Lokasi Kamar', value: formatRoomLocation(wbp.blok, wbp.kamar) },
    {
      label: 'Lama di Kamar',
      value: duration.days === null ? '-' : `${duration.label} (sejak ${duration.sinceLabel})`,
    },
    { label: 'Status Data', value: archived ? `Arsip (${wbp.alasan_arsip || 'Keluar'})` : wbp.status_data || 'Aktif' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail WBP ${wbp.nama}`}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
              {wbp.nama}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              <span>NIK: {wbp.nik || '-'}</span>
              <span aria-hidden="true">·</span>
              <span>{formatRoomLocation(wbp.blok, wbp.kamar)}</span>
              {duration.days !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{duration.label}</span>
                </>
              )}
              {archived ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    Arsip: {wbp.alasan_arsip || 'Keluar'}
                  </span>
                </>
              ) : wbp.perlu_dicek ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    Perlu Dicek (SIDB)
                  </span>
                </>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Tutup detail WBP"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Actions Bar */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 shrink-0">
          {!archived && (
            <button
              type="button"
              onClick={() => onRequestMove(wbp)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-700 transition-colors"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Pindah Kamar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onRequestAddViolation(wbp)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Catat Pelanggaran</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void import('../../lib/kamtibReport').then((m) =>
                m.exportKamtibWbpDetailReport('pdf', wbp, wbpRoomLogs, wbpViolations)
              );
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void import('../../lib/kamtibReport').then((m) =>
                m.exportKamtibWbpDetailReport('word', wbp, wbpRoomLogs, wbpViolations)
              );
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Word</span>
          </button>
          {archived ? (
            <>
              <button
                type="button"
                onClick={() => onRequestArchive(wbp, 'edit')}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Edit Keterangan Arsip</span>
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleRestore()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{restoring ? 'Memulihkan...' : 'Pulihkan ke Aktif'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onRequestArchive(wbp, 'archive')}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-400 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Arsipkan (Bebas / Pindah)</span>
            </button>
          )}
        </div>

        {/* Sub-Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 shrink-0">
          {[
            { id: 'profil' as DetailTab, label: 'Informasi Diri', icon: User },
            { id: 'kamar' as DetailTab, label: `Riwayat Pindah (${wbpRoomLogs.length})`, icon: History },
            { id: 'pelanggaran' as DetailTab, label: `Pelanggaran (${wbpViolations.length})`, icon: ShieldAlert },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap ${
                  active
                    ? 'border-amber-600 text-amber-700 dark:text-amber-400'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === 'profil' && (
            <>
              {/* Peringatan Kamar 7 Sudah Ada Vonis */}
              {k7Warn && (
                <div className="border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-rose-800 dark:text-rose-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Peringatan Kamar 7: WBP Sudah Ada Vonis</span>
                  </div>
                  <p className="text-xs text-rose-700 dark:text-rose-200/90 leading-relaxed">
                    Terdeteksi masih menempati Kamar 7 dengan indikator: {k7Reasons.join(' · ')}. Mohon tinjau pemindahan kamar.
                  </p>
                </div>
              )}

              {/* Peringatan Kamar 11 >= 14 Hari + Editable Keterangan */}
              {k11Warn && (
                <div className="border border-amber-300 dark:border-amber-800/80 bg-amber-50/80 dark:bg-amber-950/30 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Peringatan Kamar 11: Sudah {duration.label} (sejak {duration.sinceLabel})
                    </span>
                  </div>
                  <form onSubmit={handleSaveKamar11Note} className="space-y-2">
                    <label className="block text-xs font-semibold text-amber-900 dark:text-amber-200">
                      Keterangan mengapa belum keluar dari Kamar 11
                    </label>
                    <textarea
                      value={note11}
                      onChange={(e) => setNote11(e.target.value)}
                      rows={2}
                      maxLength={500}
                      placeholder="Tuliskan alasan mengapa WBP masih di Kamar 11 meskipun sudah ≥ 14 hari..."
                      className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-amber-300 dark:border-amber-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 resize-none"
                    />
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                        {wbp.catatan_kamar_11_pada
                          ? `Terakhir dicatat: ${wbp.catatan_kamar_11_pada} oleh ${wbp.catatan_kamar_11_oleh || 'kamtib'}`
                          : 'Belum ada keterangan tercatat.'}
                      </span>
                      <button
                        type="submit"
                        disabled={savingNote11}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingNote11 ? 'Menyimpan...' : 'Simpan Keterangan'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Info Arsip jika WBP sudah Bebas / Pindah */}
              {archived && (
                <div className="border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 rounded-xl p-4 space-y-1 text-xs">
                  <div className="font-bold text-slate-900 dark:text-white">
                    Status Arsip: {wbp.alasan_arsip || 'Keluar'} ({wbp.tanggal_arsip || '-'})
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                    {wbp.catatan_arsip || 'Tidak ada keterangan tambahan.'}
                  </p>
                </div>
              )}

              {/* Biodata Grid */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
                {infoRows.map((row) => (
                  <div
                    key={row.label}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-1 py-2.5 text-xs"
                  >
                    <div className="text-slate-500 dark:text-slate-400 font-medium">
                      {row.label}
                    </div>
                    <div className="sm:col-span-2 text-slate-900 dark:text-slate-100 font-semibold tabular-nums">
                      {row.value}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'kamar' && (
            wbpRoomLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada riwayat perpindahan kamar yang tercatat untuk WBP ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">Waktu (WITA)</th>
                      <th className="py-2 px-3 font-semibold">Asal</th>
                      <th className="py-2 px-3 font-semibold">Tujuan</th>
                      <th className="py-2 px-3 font-semibold">Sumber</th>
                      <th className="py-2 pl-3 font-semibold">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {wbpRoomLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
                          {l.tanggal} · {l.jam}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                          {formatRoomLocation(l.blok_lama, l.kamar_lama)}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                          {formatRoomLocation(l.blok_baru, l.kamar_baru)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {buildRoomMoveSourceLabel(l.sumber)}
                        </td>
                        <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-400">
                          {l.catatan || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {tab === 'pelanggaran' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Catatan pelanggaran bersifat rahasia internal Kamtib.
                </p>
                <button
                  type="button"
                  onClick={() => onRequestAddViolation(wbp)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Tambah Pelanggaran</span>
                </button>
              </div>
              {wbpViolations.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada catatan pelanggaran untuk WBP ini.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
                  {wbpViolations.map((v) => (
                    <div key={v.id} className="py-3 space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="font-semibold text-rose-700 dark:text-rose-400">
                          {v.tanggal}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Dicatat oleh {v.petugas}</span>
                      </div>
                      <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {v.keterangan}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
