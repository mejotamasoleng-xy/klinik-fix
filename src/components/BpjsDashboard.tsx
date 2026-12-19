/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  AlertTriangle,
  Download,
  FileDown,
  Printer,
  Edit2,
  Save,
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import KpiStrip from './ui/KpiStrip';
import { WbpItem } from '../types';
import { store, useStoreSync } from '../lib/storage';
import { exportDaftarPanggilBpjsToExcel } from '../lib/excelExport';
import {
  exportBpjsDaftarPanggilF4Pdf,
  getBpjsDaftarPanggilWbp,
  printBpjsDaftarPanggilF4,
} from '../lib/bpjsChecklistReport';
import { showToast } from '../lib/feedback';

export default function BpjsDashboard() {
  const storeVersion = useStoreSync();
  const [wbpList, setWbpList] = useState<WbpItem[]>(() => store.getWbpList());
  const [activeTab, setActiveTab] = useState<'ringkasan' | 'panggil' | 'semua'>('ringkasan');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editKendala, setEditKendala] = useState('');
  const [editDasarPbi, setEditDasarPbi] = useState('');
  const [editBatch, setEditBatch] = useState('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const reloadData = () => {
    setWbpList(store.getWbpList());
  };

  useEffect(() => {
    reloadData();
  }, [storeVersion]);

  const batches = store.getPengaturan().batches;

  // Breakdown metrics
  const totalWbp = wbpList.length;

  const countByBatch = useMemo(() => {
    const counts: Record<string, number> = {};
    batches.forEach((b) => {
      counts[b.nama] = 0;
    });
    counts['Belum masuk batch'] = 0;
    counts['Tidak masuk batch'] = 0;

    wbpList.forEach((w) => {
      counts[w.batch_bpjs] = (counts[w.batch_bpjs] || 0) + 1;
    });
    return counts;
  }, [wbpList, batches]);

  // Registered batches: Juli, Agustus, September, Oktober, November, etc. (excluding Belum & Tidak)
  const registeredCount = useMemo(() => {
    return wbpList.filter(
      (w) => w.batch_bpjs !== 'Belum masuk batch' && w.batch_bpjs !== 'Tidak masuk batch'
    ).length;
  }, [wbpList]);

  const pendingCount = countByBatch['Belum masuk batch'] || 0;
  const excludedCount = countByBatch['Tidak masuk batch'] || 0;
  const percentageRegistered = totalWbp > 0 ? ((registeredCount / totalWbp) * 100).toFixed(1) : '0';

  // WBP Belum Masuk Batch (Daftar Panggil, urut abjad A-Z)
  const daftarPanggil = useMemo(() => {
    return getBpjsDaftarPanggilWbp(wbpList);
  }, [wbpList]);

  // Kendala terbanyak breakdown
  const kendalaCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    wbpList.forEach((w) => {
      if (w.kendala_bpjs && w.kendala_bpjs.trim()) {
        const k = w.kendala_bpjs.trim();
        counts[k] = (counts[k] || 0) + 1;
      }
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [wbpList]);

  const handleStartInlineEdit = (w: WbpItem) => {
    setEditingId(w.id);
    setEditKendala(w.kendala_bpjs || '');
    setEditDasarPbi(w.dasar_pbi || '');
    setEditBatch(w.batch_bpjs);
  };

  const handleSaveInlineEdit = (wbpId: string) => {
    store.updateWbp(wbpId, {
      kendala_bpjs: editKendala.trim(),
      dasar_pbi: editDasarPbi.trim(),
      batch_bpjs: editBatch,
    });
    setEditingId(null);
    reloadData();
  };

  const handlePrintDaftarPanggil = () => {
    printBpjsDaftarPanggilF4(wbpList);
  };

  const handleDownloadPdfDaftarPanggil = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportBpjsDaftarPanggilF4Pdf(wbpList);
      showToast('PDF Daftar Panggil BPJS (F4) berhasil diunduh.', 'success');
    } catch {
      showToast('Gagal membuat file PDF Daftar Panggil BPJS.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportDaftarPanggil = () => {
    exportDaftarPanggilBpjsToExcel(wbpList);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Analisis & Laporan"
        title="Kepesertaan &amp; Pengalihan Faskes BPJS"
        description="Monitoring pengalihan faskes ke Klinik Pratama Lapas Dompu dan inventarisasi daftar panggil WBP."
        meta={
          <span className="font-mono tabular-nums">
            {registeredCount}/{totalWbp} teralihkan ({percentageRegistered}%)
          </span>
        }
        actions={
          <>
            <button
              type="button"
              onClick={handlePrintDaftarPanggil}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Cetak Daftar Panggil (F4)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdfDaftarPanggil}
              disabled={isExportingPdf}
              className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5 shrink-0" />
              <span>{isExportingPdf ? 'Menyiapkan PDF...' : 'Unduh PDF (F4)'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportDaftarPanggil}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Unduh Excel</span>
            </button>
          </>
        }
        toolbar={
          <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 border border-slate-200 dark:border-slate-700 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('ringkasan')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'ringkasan'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Ringkasan &amp; Analisis Batch
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('panggil')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeTab === 'panggil'
                  ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>Daftar Panggil WBP</span>
              <span className="font-mono tabular-nums text-[11px] font-semibold opacity-80">
                {pendingCount}
              </span>
            </button>
          </div>
        }
      />

      <KpiStrip
        columns={4}
        items={[
          {
            id: 'total',
            label: 'Total WBP aktif',
            value: totalWbp,
            unit: 'orang',
            hint: '100% populasi terdata',
          },
          {
            id: 'registered',
            label: 'Sudah masuk batch BPJS',
            value: registeredCount,
            unit: 'orang',
            tone: 'teal',
            hint: `${percentageRegistered}% telah teralihkan`,
          },
          {
            id: 'pending',
            label: 'Belum masuk batch',
            value: pendingCount,
            unit: 'orang',
            tone: pendingCount > 0 ? 'amber' : 'default',
            hint: 'Perlu dipanggil & didaftarkan',
            onClick: () => setActiveTab('panggil'),
            actionLabel: 'Lihat daftar →',
          },
          {
            id: 'excluded',
            label: 'Tidak masuk batch',
            value: excludedCount,
            unit: 'orang',
            hint: 'NIK ganda / bukan 16 digit',
          },
        ]}
      />

      {/* TAB CONTENT: RINGKASAN */}
      {activeTab === 'ringkasan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Batch Breakdown */}
          <div className="lg:col-span-7">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                  Rincian Jumlah WBP Berdasarkan Batch Pengalihan
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {batches.length} batch
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {batches.map((b) => {
                  const count = countByBatch[b.nama] || 0;
                  const pct = totalWbp > 0 ? ((count / totalWbp) * 100).toFixed(1) : '0';
                  return (
                    <div
                      key={b.nama}
                      className="px-5 py-3 flex items-center justify-between text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-3 h-3 rounded-sm border border-slate-400/60 shrink-0"
                          style={{ backgroundColor: b.warna }}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white">Batch {b.nama}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {b.keterangan || 'Pengalihan Faskes'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-3 font-mono tabular-nums">
                        <div className="font-bold text-slate-900 dark:text-white text-sm">
                          {count} WBP
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{pct}%</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Kendala Terbanyak */}
          <div className="lg:col-span-5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Inventarisasi Kendala BPJS</span>
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {kendalaCounts.length} kategori
                </span>
              </div>

              {kendalaCounts.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                  {kendalaCounts.map(([kendala, count]) => (
                    <div
                      key={kendala}
                      className="px-5 py-2.5 text-xs flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {kendala}
                      </span>
                      <span className="font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                        {count} WBP
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="p-6 text-xs text-slate-400 italic text-center">Belum ada kendala tercatat</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT: DAFTAR PANGGIL */}
      {activeTab === 'panggil' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Daftar Panggil WBP Belum Masuk Batch BPJS ({daftarPanggil.length} Orang)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Urut abjad A–Z untuk pemanggilan WBP ke ruang registrasi / pemeriksaan NIK
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Nama Warga Binaan</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">NIK</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Kamar / Blok</th>
                  <th className="py-2.5 px-3">Alamat Asal</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Kendala / Dasar PBI</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Aksi Cepat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {daftarPanggil.length > 0 ? (
                  daftarPanggil.map((w, idx) => {
                    const isEditing = editingId === w.id;
                    return (
                      <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 text-center text-slate-400 font-mono tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="font-bold text-slate-900 dark:text-white">{w.nama}</div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">{w.no_reg_instansi}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {w.nik || '-'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-semibold text-teal-800 dark:text-teal-300">
                            {w.blok} · Kamar {w.kamar}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                          {w.alamat || '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          {isEditing ? (
                            <div className="space-y-1">
                              <input
                                type="text"
                                value={editKendala}
                                onChange={(e) => setEditKendala(e.target.value)}
                                placeholder="Kendala BPJS..."
                                className="w-full px-2 py-1 text-xs border rounded bg-white dark:bg-slate-800"
                              />
                              <input
                                type="text"
                                value={editDasarPbi}
                                onChange={(e) => setEditDasarPbi(e.target.value)}
                                placeholder="Dasar PBI..."
                                className="w-full px-2 py-1 text-xs border rounded bg-white dark:bg-slate-800"
                              />
                              <select
                                value={editBatch}
                                onChange={(e) => setEditBatch(e.target.value)}
                                className="w-full px-2 py-1 text-xs border rounded bg-white dark:bg-slate-800"
                              >
                                {batches.map((b) => (
                                  <option key={b.nama} value={b.nama}>
                                    Pindahkan ke: {b.nama}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <div>
                              {w.kendala_bpjs ? (
                                <span className="text-amber-800 dark:text-amber-300 text-[11px] block">
                                  {w.kendala_bpjs}
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[11px] italic">Belum ada kendala</span>
                              )}
                              {w.dasar_pbi && (
                                <span className="text-teal-700 dark:text-teal-400 text-[11px] block">
                                  PBI: {w.dasar_pbi}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {isEditing ? (
                            <button
                              type="button"
                              onClick={() => handleSaveInlineEdit(w.id)}
                              className="px-2.5 py-1 bg-teal-700 hover:bg-teal-800 text-white rounded text-xs font-semibold flex items-center gap-1 ml-auto"
                            >
                              <Save className="w-3 h-3" />
                              <span>Simpan</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartInlineEdit(w)}
                              className="px-2 py-1 text-slate-600 hover:text-teal-700 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-xs flex items-center gap-1 ml-auto"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>Catat / Pindahkan</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Seluruh WBP telah terdaftar dalam Batch Pengalihan Faskes BPJS.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
