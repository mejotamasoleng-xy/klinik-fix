/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  RefreshCw,
  Upload,
  CheckCircle,
  AlertTriangle,
  ArrowRight,
  Clock,
  Check,
} from 'lucide-react';
import { parseFileInBrowser } from '../lib/excelExport';
import { determineBlokByKamar, normalizeDateIndo, store, useStoreSync, WITA_TIMEZONE } from '../lib/storage';
import { showToast } from '../lib/feedback';
import { normalizeRoomText } from '../lib/kamtibRoomUtils';
import {
  detectSentenceDurationHeaders,
  formatSentenceDurationDisplay,
  normalizeSentenceDuration,
  resolveRowSentenceDuration,
} from '../lib/sentenceDurationUtils';
import { WbpItem } from '../types';
import KpiStrip from './ui/KpiStrip';

interface ColumnMapping {
  nama: string;
  nik: string;
  no_reg_instansi: string;
  jenis_kelamin: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  alamat: string;
  pekerjaan: string;
  jenis_kejahatan: string;
  kategori: string;
  lama_pidana_tahun: string;
  lama_pidana_bulan: string;
  lama_pidana: string;
  tanggal_masuk: string;
  tgl_ekspirasi: string;
  blok: string;
  kamar: string;
}

const MAPPING_LABELS: { key: keyof ColumnMapping; label: string; required?: boolean }[] = [
  { key: 'nama', label: 'Nama WBP', required: true },
  { key: 'nik', label: 'NIK' },
  { key: 'no_reg_instansi', label: 'No. Reg Instansi' },
  { key: 'jenis_kelamin', label: 'Jenis Kelamin' },
  { key: 'tempat_lahir', label: 'Tempat Lahir' },
  { key: 'tanggal_lahir', label: 'Tanggal Lahir' },
  { key: 'alamat', label: 'Alamat' },
  { key: 'pekerjaan', label: 'Pekerjaan' },
  { key: 'jenis_kejahatan', label: 'Jenis Kejahatan' },
  { key: 'kategori', label: 'Kategori' },
  { key: 'lama_pidana_tahun', label: 'Lama Pidana (Tahun)' },
  { key: 'lama_pidana_bulan', label: 'Lama Pidana (Bulan)' },
  { key: 'lama_pidana', label: 'Lama Pidana (Gabungan)' },
  { key: 'tanggal_masuk', label: 'Tanggal Masuk' },
  { key: 'tgl_ekspirasi', label: 'Tgl Ekspirasi' },
  { key: 'blok', label: 'Blok (WBP Lama)' },
  { key: 'kamar', label: 'Kamar / Sel (WBP Lama)' },
];

export default function SidbUpdater() {
  useStoreSync();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [file, setFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<any[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [isApplying, setIsApplying] = useState(false);
  const [confirmMassArchive, setConfirmMassArchive] = useState(false);

  // Column mapping state
  const [mapping, setMapping] = useState<ColumnMapping>({
    nama: 'Nama',
    nik: 'NIK',
    no_reg_instansi: 'No Reg Instansi',
    jenis_kelamin: 'Jenis Kelamin',
    tempat_lahir: 'Tempat Lahir',
    tanggal_lahir: 'Tanggal Lahir',
    alamat: 'Alamat',
    pekerjaan: 'Pekerjaan',
    jenis_kejahatan: 'Jenis Kejahatan',
    kategori: 'Kategori',
    lama_pidana_tahun: '',
    lama_pidana_bulan: '',
    lama_pidana: '',
    tanggal_masuk: 'Tanggal Masuk',
    tgl_ekspirasi: 'Tgl Ekspirasi',
    blok: 'Blok',
    kamar: 'Kamar',
  });

  // Diff results
  const [diffResult, setDiffResult] = useState<{
    newWbp: WbpItem[];
    updatedWbp: { existing: WbpItem; updated: WbpItem; diffs: { field: string; oldVal: any; newVal: any }[] }[];
    missingWbp: WbpItem[];
  }>({ newWbp: [], updatedWbp: [], missingWbp: [] });

  const [appliedSummary, setAppliedSummary] = useState<{
    nama_file: string;
    total_baris: number;
    added: number;
    updated: number;
    archived: number;
    loggedRooms: number;
  } | null>(null);
  const history = store.getSidbHistory();
  const activeWbpCount = store.getWbpList().length;

  // Step 1: Upload File
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;
    e.target.value = '';
    setFile(uploadedFile);

    try {
      const rows = await parseFileInBrowser(uploadedFile);
      if (rows.length === 0) {
        showToast('File kosong atau tidak dapat dibaca.', 'warning');
        return;
      }
      setParsedRows(rows);
      const keys = Object.keys(rows[0]);
      setHeaders(keys);

      // Auto-detect mappings based on header names (separating Tahun & Bulan)
      const durationHeaders = detectSentenceDurationHeaders(keys);
      const autoMap: ColumnMapping = {
        ...mapping,
        lama_pidana_tahun: durationHeaders.tahunHeader,
        lama_pidana_bulan: durationHeaders.bulanHeader,
        lama_pidana: durationHeaders.combinedHeader,
      };
      keys.forEach((k) => {
        const lower = k.toLowerCase();
        if (lower.includes('nama') && !lower.includes('ayah') && !lower.includes('ibu')) autoMap.nama = k;
        if (lower.includes('nik') || lower.includes('ktp')) autoMap.nik = k;
        if (lower.includes('reg')) autoMap.no_reg_instansi = k;
        if (lower.includes('kelamin') || lower.includes('gender')) autoMap.jenis_kelamin = k;
        if (lower.includes('tempat') && lower.includes('lahir')) autoMap.tempat_lahir = k;
        if ((lower.includes('tgl') || lower.includes('tanggal')) && lower.includes('lahir')) autoMap.tanggal_lahir = k;
        if (lower.includes('alamat') || lower.includes('domisili')) autoMap.alamat = k;
        if (lower.includes('pekerjaan')) autoMap.pekerjaan = k;
        if (lower.includes('kejahatan') || lower.includes('pasal') || lower.includes('tindak')) autoMap.jenis_kejahatan = k;
        if (lower.includes('kategori')) autoMap.kategori = k;
        if (lower.includes('masuk')) autoMap.tanggal_masuk = k;
        if (lower.includes('ekspirasi') || lower.includes('bebas')) autoMap.tgl_ekspirasi = k;
        if (lower.includes('blok')) autoMap.blok = k;
        if (lower.includes('kamar') || lower.includes('sel')) autoMap.kamar = k;
      });

      setMapping(autoMap);
      setStep(2);
    } catch (err: any) {
      showToast('Gagal memproses file: ' + (err?.message || 'Format tidak valid'), 'error');
    }
  };

  // Step 2 -> 3: Calculate Diff
  const calculateDiff = () => {
    const existingList = store.getAllWbpList();
    const activeList = store.getWbpList();
    const newItems: WbpItem[] = [];
    const updatedItems: { existing: WbpItem; updated: WbpItem; diffs: { field: string; oldVal: any; newVal: any }[] }[] = [];
    const matchedExistingIds = new Set<string>();

    const witaShortDate = new Date().toLocaleDateString('id-ID', {
      timeZone: WITA_TIMEZONE,
      day: 'numeric',
      month: 'short',
    });

    parsedRows.forEach((row, idx) => {
      const rowNama = String(row[mapping.nama] || '').trim();
      const rowNik = String(row[mapping.nik] || '').trim();
      if (!rowNama && !rowNik) return;

      // Match strategy: NIK match OR exact name match (including archived WBP so returning inmates restore cleanly)
      let matched = existingList.find((w) => w.nik && rowNik && w.nik.trim() === rowNik);
      if (!matched) {
        matched = existingList.find((w) => w.nama.trim().toLowerCase() === rowNama.toLowerCase());
      }

      if (matched) {
        matchedExistingIds.add(matched.id);
        const diffs: { field: string; oldVal: any; newVal: any }[] = [];

        const checkField = (fieldKey: keyof WbpItem, newVal: any, label: string) => {
          const oldVal = matched![fieldKey];
          if (newVal !== undefined && newVal !== null && String(newVal).trim() !== '' && String(oldVal || '') !== String(newVal)) {
            diffs.push({ field: label, oldVal: oldVal || '(kosong)', newVal });
          }
        };

        const cleanCell = (col: string, fallback = '') => {
          const val = row[col];
          return val !== undefined && val !== null && String(val).trim() !== ''
            ? String(val).trim()
            : fallback;
        };
        const cleanDateCell = (col: string, fallback = '') => {
          const raw = cleanCell(col, '');
          return raw ? normalizeDateIndo(raw) : fallback;
        };
        const rawJk = cleanCell(mapping.jenis_kelamin, '');
        const normalizedJk: 'Laki-laki' | 'Perempuan' = rawJk
          ? rawJk.toLowerCase().includes('perempuan') || rawJk.toLowerCase() === 'p'
            ? 'Perempuan'
            : 'Laki-laki'
          : matched.jenis_kelamin;

        const nextNoReg = cleanCell(mapping.no_reg_instansi, matched.no_reg_instansi);
        const nextTempatLahir = cleanCell(mapping.tempat_lahir, matched.tempat_lahir);
        const nextTanggalLahir = cleanDateCell(mapping.tanggal_lahir, matched.tanggal_lahir);
        const nextAlamat = cleanCell(mapping.alamat, matched.alamat);
        const nextPekerjaan = cleanCell(mapping.pekerjaan, matched.pekerjaan);
        const nextJenisKejahatan = cleanCell(mapping.jenis_kejahatan, matched.jenis_kejahatan);
        const nextKategori = (cleanCell(mapping.kategori, matched.kategori) || 'Narapidana') as any;
        const durationResolved = resolveRowSentenceDuration(
          row,
          {
            combinedCol: mapping.lama_pidana,
            tahunCol: mapping.lama_pidana_tahun,
            bulanCol: mapping.lama_pidana_bulan,
          },
          matched.lama_pidana
        );
        const nextLamaPidana = durationResolved.value;
        const prevLamaPidanaNorm = normalizeSentenceDuration(matched.lama_pidana);
        const nextTanggalMasuk = cleanDateCell(mapping.tanggal_masuk, matched.tanggal_masuk);
        const nextTglEkspirasi = cleanDateCell(mapping.tgl_ekspirasi, matched.tgl_ekspirasi);
        const newKamarSidb = normalizeRoomText(cleanCell(mapping.kamar, matched.kamar_sidb || ''));
        const targetRoom = newKamarSidb || normalizeRoomText(matched.kamar || '');
        const rawBlok = cleanCell(mapping.blok, '');
        const newBlok = rawBlok || determineBlokByKamar(targetRoom);

        checkField('nama', rowNama, 'Nama');
        checkField('no_reg_instansi', nextNoReg, 'No Reg Instansi');
        checkField('jenis_kelamin', normalizedJk, 'Jenis Kelamin');
        checkField('tempat_lahir', nextTempatLahir, 'Tempat Lahir');
        checkField('tanggal_lahir', nextTanggalLahir, 'Tanggal Lahir');
        checkField('alamat', nextAlamat, 'Alamat');
        checkField('pekerjaan', nextPekerjaan, 'Pekerjaan');
        checkField('jenis_kejahatan', nextJenisKejahatan, 'Jenis Kejahatan');
        checkField('kategori', nextKategori, 'Kategori');
        if (durationResolved.hasInput && prevLamaPidanaNorm !== nextLamaPidana) {
          diffs.push({
            field: 'Lama Pidana',
            oldVal: formatSentenceDurationDisplay(matched.lama_pidana),
            newVal: formatSentenceDurationDisplay(nextLamaPidana),
          });
        }
        checkField('tanggal_masuk', nextTanggalMasuk, 'Tanggal Masuk');
        checkField('tgl_ekspirasi', nextTglEkspirasi, 'Tgl Ekspirasi');
        checkField('blok', newBlok, 'Blok');
        checkField('kamar', targetRoom, 'Kamar');
        checkField('kamar_sidb', newKamarSidb, 'Kamar SIDB');

        const updated: WbpItem = {
          ...matched,
          nama: rowNama || matched.nama,
          no_reg_instansi: nextNoReg,
          jenis_kelamin: normalizedJk,
          tempat_lahir: nextTempatLahir,
          tanggal_lahir: nextTanggalLahir,
          alamat: nextAlamat,
          pekerjaan: nextPekerjaan,
          jenis_kejahatan: nextJenisKejahatan,
          kategori: nextKategori,
          lama_pidana: nextLamaPidana,
          tanggal_masuk: nextTanggalMasuk,
          tgl_ekspirasi: nextTglEkspirasi,
          blok: newBlok,
          kamar: targetRoom,
          kamar_sidb: newKamarSidb,
          status_data: `Aktif (update ${witaShortDate})`,
          perlu_dicek: false,
          status_arsip: 'aktif',
        };

        if (diffs.length > 0 || matched.status_arsip === 'arsip') {
          updatedItems.push({ existing: matched, updated, diffs });
        }
      } else {
        // Brand new WBP from SIDB automatically enters Kamar 11 (Blok Atas)
        const autoKamarBaru = '11';
        const rawJkNew = row[mapping.jenis_kelamin] ? String(row[mapping.jenis_kelamin]).trim().toLowerCase() : '';
        const durationResolved = resolveRowSentenceDuration(
          row,
          {
            combinedCol: mapping.lama_pidana,
            tahunCol: mapping.lama_pidana_tahun,
            bulanCol: mapping.lama_pidana_bulan,
          },
          ''
        );
        const newItem: WbpItem = {
          id: `wbp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          no: existingList.length + newItems.length + 1,
          nama: rowNama,
          nik: rowNik,
          no_reg_instansi: row[mapping.no_reg_instansi] ? String(row[mapping.no_reg_instansi]).trim() : '',
          jenis_kelamin: (rawJkNew.includes('perempuan') || rawJkNew === 'p' ? 'Perempuan' : 'Laki-laki') as any,
          tempat_lahir: row[mapping.tempat_lahir] ? String(row[mapping.tempat_lahir]).trim() : '',
          tanggal_lahir: row[mapping.tanggal_lahir] ? normalizeDateIndo(row[mapping.tanggal_lahir]) : '',
          alamat: row[mapping.alamat] ? String(row[mapping.alamat]).trim() : '',
          pekerjaan: row[mapping.pekerjaan] ? String(row[mapping.pekerjaan]).trim() : '',
          jenis_kejahatan: row[mapping.jenis_kejahatan] ? String(row[mapping.jenis_kejahatan]).trim() : '',
          kategori: (row[mapping.kategori] ? String(row[mapping.kategori]).trim() : 'Narapidana') as any,
          lama_pidana: durationResolved.value,
          tanggal_masuk: row[mapping.tanggal_masuk] ? normalizeDateIndo(row[mapping.tanggal_masuk]) : '',
          tgl_ekspirasi: row[mapping.tgl_ekspirasi] ? normalizeDateIndo(row[mapping.tgl_ekspirasi]) : '',
          blok: determineBlokByKamar(autoKamarBaru),
          kamar: autoKamarBaru,
          kamar_sidb: autoKamarBaru,
          kamar_sejak: new Date().toISOString(),
          status_data: `Aktif (data baru ${witaShortDate})`,
          batch_bpjs: 'Belum masuk batch',
          status_skrining: '',
          kendala_bpjs: '',
          dasar_pbi: '',
          status_arsip: 'aktif',
        };
        newItems.push(newItem);
      }
    });

    // Only active WBP missing from the latest SIDB file will be auto-archived (Bebas/Pindah)
    const missingItems = activeList.filter((w) => !matchedExistingIds.has(w.id));

    setConfirmMassArchive(false);
    setDiffResult({
      newWbp: newItems,
      updatedWbp: updatedItems,
      missingWbp: missingItems,
    });
    setStep(3);
  };

  // Step 4: Apply Updates atomically via /api/wbp/sidb-apply
  const handleApply = async () => {
    if (isApplying) return;
    setIsApplying(true);
    try {
      const fileName = file?.name || 'Pencarian Kompleks.xls';
      const summary = {
        tanggal: new Date().toISOString(),
        nama_file: fileName,
        total_baris: parsedRows.length,
        wbp_baru: diffResult.newWbp.length,
        wbp_diperbarui: diffResult.updatedWbp.length,
        wbp_ditandai_cek: diffResult.missingWbp.length,
      };
      const result = await store.applySidbUpdates({
        newWbp: diffResult.newWbp,
        updatedWbp: diffResult.updatedWbp.map((u) => u.updated),
        missingIds: diffResult.missingWbp.map((m) => m.id),
        history: summary,
      });
      setAppliedSummary({
        nama_file: fileName,
        total_baris: parsedRows.length,
        added: result?.added ?? diffResult.newWbp.length,
        updated: result?.updated ?? diffResult.updatedWbp.length,
        archived: result?.archived ?? diffResult.missingWbp.length,
        loggedRooms: result?.loggedRooms ?? 0,
      });
      setStep(4);
      const archivedCount = result?.archived ?? diffResult.missingWbp.length;
      showToast(
        archivedCount > 0
          ? `SIDB diperbarui (${result?.added ?? diffResult.newWbp.length} baru ke Kamar 11, ${archivedCount} otomatis masuk Arsip Bebas/Pindah).`
          : (result?.added ?? diffResult.newWbp.length) > 0
            ? `SIDB diperbarui. ${result?.added ?? diffResult.newWbp.length} WBP baru otomatis masuk Kamar 11 (Blok Atas).`
            : 'Data WBP SIDB berhasil diperbarui.',
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal menerapkan pembaruan SIDB.', 'error');
    } finally {
      setIsApplying(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setFile(null);
    setParsedRows([]);
    setDiffResult({ newWbp: [], updatedWbp: [], missingWbp: [] });
    setAppliedSummary(null);
    setConfirmMassArchive(false);
  };

  const isMassiveArchive = activeWbpCount > 0 && diffResult.missingWbp.length / activeWbpCount > 0.5;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <RefreshCw className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Pembaruan WBP dari Database SIDB (Pencarian Kompleks)
          </h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Perbarui data warga binaan tanpa menghilangkan data BPJS atau riwayat medis. WBP baru otomatis masuk Kamar 11 dan WBP yang tidak ada di file otomatis masuk Arsip Bebas/Pindah.
        </p>

        {/* Stepper Wizard Indicator */}
        <div className="flex items-center justify-between max-w-xl mx-auto mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs font-semibold">
          <div className={`flex items-center gap-2 ${step >= 1 ? 'text-teal-700 font-bold' : 'text-slate-400'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${step >= 1 ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-600'}`}>
              1
            </span>
            <span>Unggah File</span>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-300" />
          <div className={`flex items-center gap-2 ${step >= 2 ? 'text-teal-700 font-bold' : 'text-slate-400'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${step >= 2 ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-600'}`}>
              2
            </span>
            <span>Cek Pemetaan</span>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-300" />
          <div className={`flex items-center gap-2 ${step >= 3 ? 'text-teal-700 font-bold' : 'text-slate-400'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${step >= 3 ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-600'}`}>
              3
            </span>
            <span>Pratinjau Perubahan</span>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-300" />
          <div className={`flex items-center gap-2 ${step === 4 ? 'text-teal-700 font-bold' : 'text-slate-400'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${step === 4 ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-600'}`}>
              4
            </span>
            <span>Terapkan</span>
          </div>
        </div>
      </div>

      {/* STEP 1: UPLOAD */}
      {step === 1 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <div className="max-w-md mx-auto border-2 border-dashed border-teal-300 dark:border-teal-800 rounded-xl p-8 hover:bg-teal-50/20 transition-colors">
            <Upload className="w-12 h-12 text-teal-600 mx-auto mb-3" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Unggah File Ekspor SIDB (.xls / .xlsx / .csv)
            </h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Pilih file &quot;Pencarian Kompleks_&lt;tanggal&gt;.xls&quot; terbaru yang diunduh dari aplikasi SIDB Lapas.
            </p>

            <label className="inline-block px-5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg cursor-pointer shadow-sm transition-colors">
              <span>Pilih File dari Komputer / HP</span>
              <input
                type="file"
                accept=".xls,.xlsx,.csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          {/* Previous Updates History */}
          {history.length > 0 && (
            <div className="max-w-2xl mx-auto text-left pt-6 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-slate-400" />
                <span>Riwayat Pembaruan SIDB Sebelumnya:</span>
              </h4>
              <div className="space-y-1.5">
                {history.slice(0, 4).map((h) => (
                  <div
                    key={h.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs flex items-center justify-between"
                  >
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">{h.nama_file}</div>
                      <div className="text-[11px] text-slate-400">
                        {new Date(h.tanggal).toLocaleDateString('id-ID', {
                          timeZone: WITA_TIMEZONE,
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <div className="text-right text-[11px]">
                      <span className="font-bold text-teal-700">+{h.wbp_baru} baru</span> ·{' '}
                      <span className="text-slate-600">{h.wbp_diperbarui} diperbarui</span> ·{' '}
                      <span className="text-amber-700">{h.wbp_ditandai_cek} arsip</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: COLUMN MAPPING */}
      {step === 2 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Verifikasi Pemetaan Kolom File SIDB
              </h3>
              <p className="text-xs text-slate-500">
                File: {file?.name} ({parsedRows.length} baris data ditemukan)
              </p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              Ganti File
            </button>
          </div>

          <div className="p-3 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/60 text-[11px] text-teal-900 dark:text-teal-200">
            Jika file memiliki kolom <strong>Lama Pidana (Tahun)</strong> dan <strong>Lama Pidana (Bulan)</strong> terpisah, keduanya otomatis digabung ringkas (contoh: <strong>2 Thn 6 Bln</strong>). WBP baru otomatis masuk <strong>Kamar 11 (Blok Atas)</strong>.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {MAPPING_LABELS.map((item) => (
              <div key={item.key} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {item.label} {item.required ? '*' : ''}
                </label>
                <select
                  value={mapping[item.key]}
                  onChange={(e) => setMapping({ ...mapping, [item.key]: e.target.value })}
                  className="w-full px-2 py-1 text-xs border rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="">-- Lewati Kolom --</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Kembali
            </button>
            <button
              type="button"
              onClick={calculateDiff}
              disabled={!mapping.nama}
              className="px-5 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
            >
              <span>Lanjut ke Pratinjau Perubahan</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: PREVIEW DIFF */}
      {step === 3 && (
        <div className="space-y-6">
          <KpiStrip
            columns={3}
            items={[
              {
                id: 'sidb-new',
                label: 'WBP Baru Masuk',
                value: `+${diffResult.newWbp.length}`,
                unit: 'orang',
                tone: 'teal',
                hint: 'Otomatis masuk Kamar 11 (Blok Atas) & "Belum masuk batch" BPJS',
              },
              {
                id: 'sidb-upd',
                label: 'WBP Diperbarui',
                value: diffResult.updatedWbp.length,
                unit: 'orang',
                tone: 'indigo',
                hint: 'Nama, No Reg, Lama Pidana, Ekspirasi, atau Kamar SIDB',
              },
              {
                id: 'sidb-miss',
                label: 'Otomatis Diarsipkan',
                value: diffResult.missingWbp.length,
                unit: 'orang',
                tone: diffResult.missingWbp.length > 0 ? 'amber' : 'default',
                hint: 'Masuk Arsip Bebas/Pindah (tanpa dihapus permanen)',
              },
            ]}
          />

          {/* New WBP Preview */}
          {diffResult.newWbp.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-teal-200 dark:border-teal-900/60 p-5 shadow-xs space-y-2">
              <h4 className="text-xs font-bold text-teal-900 dark:text-teal-300 uppercase tracking-wider">
                WBP Baru ({diffResult.newWbp.length}) — Otomatis Masuk Kamar 11 (Blok Atas)
              </h4>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {diffResult.newWbp.slice(0, 50).map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between gap-2 p-2 rounded bg-teal-50/50 dark:bg-teal-950/20 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 dark:text-white">{w.nama}</span>
                      <span className="text-[11px] text-slate-500 ml-2">
                        Pidana: {formatSentenceDurationDisplay(w.lama_pidana)}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                      Blok Atas / Kamar 11
                    </span>
                  </div>
                ))}
                {diffResult.newWbp.length > 50 && (
                  <div className="p-2 text-center text-[11px] text-slate-500">
                    … dan {diffResult.newWbp.length - 50} WBP baru lainnya
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Detailed Differences List */}
          {diffResult.updatedWbp.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-3">
                Rincian Perubahan Kolom (Data Lama vs Data Baru SIDB):
              </h4>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {diffResult.updatedWbp.slice(0, 60).map((u) => (
                  <div key={u.existing.id} className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-xs">
                    <div className="font-bold text-slate-900 dark:text-white mb-1">
                      {u.existing.nama} (NIK: {u.existing.nik || '-'})
                    </div>
                    <div className="space-y-0.5 text-[11px]">
                      {u.diffs.map((d, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <span className="text-slate-400 font-medium">{d.field}:</span>
                          <span className="text-rose-600 line-through">{String(d.oldVal)}</span>
                          <span className="text-slate-400">→</span>
                          <span className="text-teal-700 font-bold">{String(d.newVal)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {diffResult.updatedWbp.length > 60 && (
                  <div className="p-2 text-center text-[11px] text-slate-500">
                    … dan {diffResult.updatedWbp.length - 60} WBP diperbarui lainnya
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Auto-Archive Missing WBP List */}
          {diffResult.missingWbp.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-900/60 p-5 shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-xs font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Otomatis Masuk Arsip Bebas/Pindah ({diffResult.missingWbp.length})</span>
                </h4>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                WBP aktif berikut tidak ada di file SIDB terbaru dan akan dipindahkan otomatis ke <strong>Arsip Bebas/Pindah</strong> tanpa menghapus riwayat medis maupun data BPJS.
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {diffResult.missingWbp.slice(0, 50).map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between p-2 rounded bg-amber-50/50 dark:bg-amber-950/20 text-xs"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{m.nama}</span>
                      <span className="text-[11px] text-slate-500 ml-2">
                        NIK: {m.nik || '-'} · {m.blok || '-'} (Kamar {m.kamar || '-'})
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                      Arsip Otomatis
                    </span>
                  </div>
                ))}
                {diffResult.missingWbp.length > 50 && (
                  <div className="p-2 text-center text-[11px] text-slate-500">
                    … dan {diffResult.missingWbp.length - 50} WBP lainnya
                  </div>
                )}
              </div>

              {isMassiveArchive && (
                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmMassArchive}
                    onChange={(e) => setConfirmMassArchive(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-rose-300 text-rose-600 focus:ring-rose-600 shrink-0"
                  />
                  <span>
                    <strong>Peringatan:</strong> Lebih dari 50% WBP aktif ({diffResult.missingWbp.length} dari {activeWbpCount}) tidak ada di file ini. Pastikan file SIDB yang diunggah lengkap sebelum mengarsipkan otomatis.
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Confirm Apply */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-300">
              Data lama hanya akan diperbarui setelah Anda menekan tombol di samping.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-200 rounded-lg"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={isApplying || (isMassiveArchive && !confirmMassArchive)}
                onClick={() => void handleApply()}
                className="px-6 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold rounded-lg shadow-sm flex items-center gap-2"
              >
                <Check className="w-4 h-4" />
                <span>{isApplying ? 'Menyimpan ke Cloud SQL...' : 'Terapkan Pembaruan Sekarang'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: SUCCESS SUMMARY */}
      {step === 4 && appliedSummary && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center mx-auto">
            <CheckCircle className="w-10 h-10" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            Pembaruan WBP Berhasil Diterapkan!
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Seluruh data identitas telah disinkronkan dengan file &quot;{appliedSummary.nama_file}&quot;. Data riwayat kunjungan dan BPJS tetap aman.
          </p>

          <div className="max-w-lg mx-auto grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="font-mono text-lg font-bold tabular-nums text-teal-700 dark:text-teal-400">
                {appliedSummary.added}
              </div>
              <div className="text-slate-500 dark:text-slate-400">Baru (Kamar 11)</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {appliedSummary.updated}
              </div>
              <div className="text-slate-500 dark:text-slate-400">Diperbarui</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="font-mono text-lg font-bold tabular-nums text-indigo-700 dark:text-indigo-400">
                {appliedSummary.loggedRooms}
              </div>
              <div className="text-slate-500 dark:text-slate-400">Pindah Kamar</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {appliedSummary.archived}
              </div>
              <div className="text-slate-500 dark:text-slate-400">Otomatis Arsip</div>
            </div>
          </div>

          <div className="flex items-center justify-center gap-3 pt-4">
            <button
              type="button"
              onClick={handleReset}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg"
            >
              Pembaruan File Baru
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
