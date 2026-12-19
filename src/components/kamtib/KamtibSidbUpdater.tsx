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
import { parseFileInBrowser } from '../../lib/excelExport';
import { normalizeDateIndo, WITA_TIMEZONE } from '../../lib/storage';
import {
  determineBlokFromKamar,
  formatRoomLocation,
  isWbpArchived,
  normalizeRoomText,
} from '../../lib/kamtibRoomUtils';
import {
  detectSentenceDurationHeaders,
  formatSentenceDurationDisplay,
  normalizeSentenceDuration,
  resolveRowSentenceDuration,
} from '../../lib/sentenceDurationUtils';
import { applyKamtibSidb } from '../../lib/kamtibApi';
import { showToast } from '../../lib/feedback';
import type { KamtibWbpItem, SidbUpdateHistory } from '../../types';
import KpiStrip from '../ui/KpiStrip';

interface KamtibSidbUpdaterProps {
  wbpList: KamtibWbpItem[];
  sidbHistory: SidbUpdateHistory[];
  onUpdated: () => Promise<void>;
  onArchiveFlagged?: (targets: KamtibWbpItem[]) => void;
}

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
  { key: 'kamar', label: 'Kamar / Sel (WBP Lama)' },
  { key: 'blok', label: 'Blok (WBP Lama)' },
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
];

export default function KamtibSidbUpdater({
  wbpList,
  sidbHistory,
  onUpdated,
  onArchiveFlagged,
}: KamtibSidbUpdaterProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [file, setFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<any[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [isApplying, setIsApplying] = useState(false);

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

  const [diffResult, setDiffResult] = useState<{
    newWbp: Partial<KamtibWbpItem>[];
    updatedWbp: {
      existing: KamtibWbpItem;
      updated: Partial<KamtibWbpItem>;
      roomChanged: boolean;
      diffs: { field: string; oldVal: string; newVal: string }[];
    }[];
    missingWbp: KamtibWbpItem[];
  }>({ newWbp: [], updatedWbp: [], missingWbp: [] });

  const [appliedSummary, setAppliedSummary] = useState<{
    nama_file: string;
    total_baris: number;
    added: number;
    updated: number;
    flagged: number;
    archived: number;
    loggedRooms: number;
  } | null>(null);
  const [confirmMassArchive, setConfirmMassArchive] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;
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

  const calculateDiff = () => {
    const newItems: Partial<KamtibWbpItem>[] = [];
    const updatedItems: {
      existing: KamtibWbpItem;
      updated: Partial<KamtibWbpItem>;
      roomChanged: boolean;
      diffs: { field: string; oldVal: string; newVal: string }[];
    }[] = [];
    const matchedIds = new Set<string>();

    const witaShortDate = new Date().toLocaleDateString('id-ID', {
      timeZone: WITA_TIMEZONE,
      day: 'numeric',
      month: 'short',
    });

    parsedRows.forEach((row, idx) => {
      const rowNama = String(row[mapping.nama] || '').trim();
      const rowNik = String(row[mapping.nik] || '').trim();
      if (!rowNama && !rowNik) return;

      let matched = wbpList.find((w) => w.nik && rowNik && w.nik.trim() === rowNik);
      if (!matched) {
        matched = wbpList.find((w) => w.nama.trim().toLowerCase() === rowNama.toLowerCase());
      }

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

      if (matched) {
        matchedIds.add(matched.id);
        const diffs: { field: string; oldVal: string; newVal: string }[] = [];
        const checkField = (oldVal: any, newVal: any, label: string) => {
          if (newVal !== undefined && newVal !== null && String(newVal).trim() !== '' && String(oldVal || '') !== String(newVal)) {
            diffs.push({ field: label, oldVal: String(oldVal || '(kosong)'), newVal: String(newVal) });
          }
        };

        const rawJk = cleanCell(mapping.jenis_kelamin, '');
        const nextJk: 'Laki-laki' | 'Perempuan' = rawJk
          ? rawJk.toLowerCase().includes('perempuan') || rawJk.toLowerCase() === 'p'
            ? 'Perempuan'
            : 'Laki-laki'
          : matched.jenis_kelamin;

        const nextNoReg = cleanCell(mapping.no_reg_instansi, matched.no_reg_instansi);
        const nextTempatLahir = cleanCell(mapping.tempat_lahir, matched.tempat_lahir);
        const nextTanggalLahir = cleanDateCell(mapping.tanggal_lahir, matched.tanggal_lahir);
        const nextAlamat = cleanCell(mapping.alamat, matched.alamat);
        const nextPekerjaan = cleanCell(mapping.pekerjaan, matched.pekerjaan || '');
        const nextJenisKejahatan = cleanCell(mapping.jenis_kejahatan, matched.jenis_kejahatan);
        const nextKategori = cleanCell(mapping.kategori, matched.kategori) || 'Narapidana';
        const durationResolved = resolveRowSentenceDuration(
          row,
          {
            combinedCol: mapping.lama_pidana,
            tahunCol: mapping.lama_pidana_tahun,
            bulanCol: mapping.lama_pidana_bulan,
          },
          matched.lama_pidana || ''
        );
        const nextLamaPidana = durationResolved.value;
        const prevLamaPidanaNorm = normalizeSentenceDuration(matched.lama_pidana || '');
        const nextTanggalMasuk = cleanDateCell(mapping.tanggal_masuk, matched.tanggal_masuk || '');
        const nextTglEkspirasi = cleanDateCell(mapping.tgl_ekspirasi, matched.tgl_ekspirasi || '');
        const nextKamar = normalizeRoomText(cleanCell(mapping.kamar, matched.kamar || matched.kamar_sidb || ''));
        const rawBlok = cleanCell(mapping.blok, '');
        const nextBlok = rawBlok || determineBlokFromKamar(nextKamar) || matched.blok || '';

        const prevKamar = normalizeRoomText(matched.kamar || matched.kamar_sidb);
        const prevBlok = (matched.blok || determineBlokFromKamar(prevKamar) || '').trim();
        const roomChanged =
          Boolean(nextKamar) &&
          (prevKamar.toLowerCase() !== nextKamar.toLowerCase() ||
            prevBlok.toLowerCase() !== nextBlok.toLowerCase());

        checkField(matched.nama, rowNama, 'Nama');
        checkField(matched.no_reg_instansi, nextNoReg, 'No Reg');
        checkField(matched.jenis_kelamin, nextJk, 'Jenis Kelamin');
        checkField(matched.tempat_lahir, nextTempatLahir, 'Tempat Lahir');
        checkField(matched.tanggal_lahir, nextTanggalLahir, 'Tanggal Lahir');
        checkField(matched.alamat, nextAlamat, 'Alamat');
        checkField(matched.pekerjaan, nextPekerjaan, 'Pekerjaan');
        checkField(matched.jenis_kejahatan, nextJenisKejahatan, 'Jenis Kejahatan');
        checkField(matched.kategori, nextKategori, 'Kategori');
        if (durationResolved.hasInput && prevLamaPidanaNorm !== nextLamaPidana) {
          diffs.push({
            field: 'Lama Pidana',
            oldVal: formatSentenceDurationDisplay(matched.lama_pidana),
            newVal: formatSentenceDurationDisplay(nextLamaPidana),
          });
        }
        checkField(matched.tanggal_masuk, nextTanggalMasuk, 'Tgl Masuk');
        checkField(matched.tgl_ekspirasi, nextTglEkspirasi, 'Tgl Ekspirasi');
        checkField(prevBlok, nextBlok, 'Blok');
        checkField(prevKamar, nextKamar, 'Kamar');

        if (diffs.length > 0) {
          updatedItems.push({
            existing: matched,
            roomChanged,
            diffs,
            updated: {
              id: matched.id,
              nama: rowNama || matched.nama,
              nik: rowNik || matched.nik,
              no_reg_instansi: nextNoReg,
              jenis_kelamin: nextJk,
              tempat_lahir: nextTempatLahir,
              tanggal_lahir: nextTanggalLahir,
              alamat: nextAlamat,
              pekerjaan: nextPekerjaan,
              jenis_kejahatan: nextJenisKejahatan,
              kategori: nextKategori,
              lama_pidana: nextLamaPidana,
              tanggal_masuk: nextTanggalMasuk,
              tgl_ekspirasi: nextTglEkspirasi,
              blok: nextBlok,
              kamar: nextKamar,
              kamar_sidb: nextKamar,
              status_data: `Aktif (update ${witaShortDate})`,
            },
          });
        }
      } else {
        // Brand new WBP from SIDB automatically enters Kamar 11 (Blok Atas)
        const autoKamarBaru = '11';
        const autoBlokBaru = determineBlokFromKamar(autoKamarBaru) || 'Blok Atas';
        const rawJkNew = cleanCell(mapping.jenis_kelamin, '').toLowerCase();
        const durationResolved = resolveRowSentenceDuration(
          row,
          {
            combinedCol: mapping.lama_pidana,
            tahunCol: mapping.lama_pidana_tahun,
            bulanCol: mapping.lama_pidana_bulan,
          },
          ''
        );
        newItems.push({
          id: `wbp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          no: wbpList.length + newItems.length + 1,
          nama: rowNama,
          nik: rowNik,
          no_reg_instansi: cleanCell(mapping.no_reg_instansi, ''),
          jenis_kelamin: rawJkNew.includes('perempuan') || rawJkNew === 'p' ? 'Perempuan' : 'Laki-laki',
          tempat_lahir: cleanCell(mapping.tempat_lahir, ''),
          tanggal_lahir: cleanDateCell(mapping.tanggal_lahir, ''),
          alamat: cleanCell(mapping.alamat, ''),
          pekerjaan: cleanCell(mapping.pekerjaan, ''),
          jenis_kejahatan: cleanCell(mapping.jenis_kejahatan, ''),
          kategori: cleanCell(mapping.kategori, 'Narapidana'),
          lama_pidana: durationResolved.value,
          tanggal_masuk: cleanDateCell(mapping.tanggal_masuk, ''),
          tgl_ekspirasi: cleanDateCell(mapping.tgl_ekspirasi, ''),
          blok: autoBlokBaru,
          kamar: autoKamarBaru,
          kamar_sidb: autoKamarBaru,
          status_data: `Aktif (data baru ${witaShortDate})`,
        });
      }
    });

    const missingItems = wbpList.filter((w) => !matchedIds.has(w.id) && !isWbpArchived(w));
    setConfirmMassArchive(false);
    setDiffResult({ newWbp: newItems, updatedWbp: updatedItems, missingWbp: missingItems });
    setStep(3);
  };

  const handleApply = async () => {
    if (isApplying) return;
    setIsApplying(true);
    try {
      const fileName = file?.name || 'SIDB_Update.xlsx';
      const res = await applyKamtibSidb({
        newWbp: diffResult.newWbp,
        updatedWbp: diffResult.updatedWbp.map((u) => u.updated),
        missingIds: diffResult.missingWbp.map((m) => m.id),
        history: {
          nama_file: fileName,
          total_baris: parsedRows.length,
          wbp_baru: diffResult.newWbp.length,
          wbp_diperbarui: diffResult.updatedWbp.length,
          wbp_ditandai_cek: diffResult.missingWbp.length,
        },
      });
      setAppliedSummary({
        nama_file: fileName,
        total_baris: parsedRows.length,
        added: res.added,
        updated: res.updated,
        flagged: res.flagged,
        archived: res.archived ?? diffResult.missingWbp.length,
        loggedRooms: res.loggedRooms,
      });
      await onUpdated();
      setStep(4);
      const archivedCount = res.archived ?? diffResult.missingWbp.length;
      showToast(
        archivedCount > 0
          ? `SIDB diperbarui (${res.added} baru ke Kamar 11, ${archivedCount} otomatis masuk Arsip Bebas/Pindah).`
          : res.added > 0
            ? `SIDB diperbarui. ${res.added} WBP baru otomatis masuk Kamar 11 (Blok Atas).`
            : 'Data WBP SIDB berhasil diperbarui dan disinkronkan ke Klinik.',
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
  };

  const flaggedInDb = wbpList.filter((w) => w.perlu_dicek && !isWbpArchived(w));
  const flaggedInDbCount = flaggedInDb.length;
  const roomChangesCount = diffResult.updatedWbp.filter((u) => u.roomChanged).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            Update Data WBP (SIDB)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Unggah berkas Excel/CSV SIDB terbaru. Nama kamar diseragamkan kapital, dan WBP yang tidak ada di file akan otomatis masuk Arsip Bebas/Pindah tanpa dihapus.
          </p>
        </div>

        {flaggedInDbCount > 0 && step === 1 && onArchiveFlagged && (
          <button
            type="button"
            onClick={() => onArchiveFlagged(flaggedInDb)}
            className="self-start sm:self-auto px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 border border-amber-200 dark:border-amber-800 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Arsipkan {flaggedInDbCount} Perlu Dicek</span>
          </button>
        )}
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { num: 1, label: '1. Unggah File' },
          { num: 2, label: '2. Petakan Kolom' },
          { num: 3, label: '3. Tinjau Perubahan' },
          { num: 4, label: '4. Selesai' },
        ].map((s) => (
          <div
            key={s.num}
            className={`px-3 py-2 rounded-lg text-xs font-semibold text-center border transition-colors ${
              step === s.num
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-600 dark:border-amber-600'
                : step > s.num
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-white text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800'
            }`}
          >
            {s.label}
          </div>
        ))}
      </div>

      {/* Step 1: Upload */}
      {step === 1 && (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 sm:p-12 text-center space-y-4">
          <Upload className="w-10 h-10 mx-auto text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Pilih berkas SIDB (.xlsx, .xls, atau .csv)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Sistem akan mencocokkan NIK atau nama secara otomatis dan menampilkan pratinjau perubahan sebelum diterapkan.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors">
            <Upload className="w-4 h-4" />
            <span>Pilih File SIDB</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => void handleFileUpload(e)}
              className="sr-only"
            />
          </label>
        </div>
      )}

      {/* Step 2: Column Mapping */}
      {step === 2 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Pemetaan Kolom ({file?.name})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Terbaca {parsedRows.length} baris data · Pastikan kolom Nama dan Kamar sesuai
              </p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
            >
              Ganti File
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {MAPPING_LABELS.map((item) => (
              <div key={item.key}>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {item.label} {item.required ? '*' : ''}
                </label>
                <select
                  value={mapping[item.key]}
                  onChange={(e) =>
                    setMapping((prev) => ({ ...prev, [item.key]: e.target.value }))
                  }
                  className="w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
                >
                  <option value="">-- Abaikan --</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleReset}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={calculateDiff}
              disabled={!mapping.nama}
              className="px-5 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white rounded-lg inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Tinjau Perubahan</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Diff Preview */}
      {step === 3 && (
        <div className="space-y-4">
          <KpiStrip
            columns={4}
            items={[
              { id: 'sidb-new', label: 'WBP Baru', value: diffResult.newWbp.length, tone: 'teal' },
              { id: 'sidb-upd', label: 'WBP Diperbarui', value: diffResult.updatedWbp.length, tone: 'indigo' },
              { id: 'sidb-room', label: 'Pindah Kamar', value: roomChangesCount, tone: 'amber' },
              { id: 'sidb-miss', label: 'Otomatis Diarsipkan', value: diffResult.missingWbp.length },
            ]}
          />

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <p>
                Data BPJS dan rekam medis Klinik tidak tertimpa. WBP aktif yang tidak ada pada file ini akan <strong>otomatis dipindahkan ke Arsip Bebas/Pindah</strong> (tanpa dihapus) dan alasan maupun keterangannya tetap bisa diubah kapan saja.
              </p>
            </div>

            {diffResult.updatedWbp.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Preview Perubahan ({diffResult.updatedWbp.length} WBP)
                </h4>
                <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {diffResult.updatedWbp.slice(0, 60).map((u) => (
                    <div key={u.existing.id} className="p-3 space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                        <span>{u.existing.nama}</span>
                        {u.roomChanged && (
                          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            · Perubahan kamar akan dicatat ke log
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                        {u.diffs.map((d, idx) => (
                          <div key={idx}>
                            {d.field}: <span className="line-through">{d.oldVal}</span>{' '}
                            <span aria-hidden="true">→</span>{' '}
                            <span className="font-semibold text-slate-800 dark:text-slate-200">{d.newVal}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                  {diffResult.updatedWbp.length > 60 && (
                    <div className="p-3 text-center text-[11px] text-slate-500">
                      … dan {diffResult.updatedWbp.length - 60} WBP lainnya
                    </div>
                  )}
                </div>
              </div>
            )}

            {diffResult.newWbp.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  WBP Baru ({diffResult.newWbp.length}) — Otomatis Masuk Kamar 11 (Blok Atas)
                </h4>
                <div className="max-h-48 overflow-y-auto border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20 rounded-lg divide-y divide-emerald-100 dark:divide-emerald-900/40 text-xs">
                  {diffResult.newWbp.slice(0, 40).map((w, i) => (
                    <div key={i} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-medium text-slate-900 dark:text-white">{w.nama}</span>
                        <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">
                          Pidana: {formatSentenceDurationDisplay(w.lama_pidana)}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                        Otomatis → {formatRoomLocation(w.blok, w.kamar)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {diffResult.missingWbp.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-amber-800 dark:text-amber-300">
                  Akan Otomatis Masuk Arsip Bebas/Pindah ({diffResult.missingWbp.length} WBP)
                </h4>
                <div className="max-h-40 overflow-y-auto border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 rounded-lg divide-y divide-amber-100 dark:divide-amber-900/40 text-xs">
                  {diffResult.missingWbp.slice(0, 40).map((w) => (
                    <div key={w.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 dark:text-white truncate">{w.nama}</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {formatRoomLocation(w.blok, w.kamar)}
                      </span>
                    </div>
                  ))}
                  {diffResult.missingWbp.length > 40 && (
                    <div className="p-2.5 text-center text-[11px] text-slate-500">
                      … dan {diffResult.missingWbp.length - 40} WBP lainnya
                    </div>
                  )}
                </div>
                {(() => {
                  const activeCount = wbpList.filter((w) => !isWbpArchived(w)).length;
                  const isMassive =
                    activeCount > 0 && diffResult.missingWbp.length / activeCount > 0.5;
                  if (!isMassive) return null;
                  return (
                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmMassArchive}
                        onChange={(e) => setConfirmMassArchive(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-rose-300 text-rose-600 focus:ring-rose-600 shrink-0"
                      />
                      <span>
                        <strong>Peringatan:</strong> Lebih dari 50% WBP aktif ({diffResult.missingWbp.length} dari {activeCount}) tidak ada di file ini. Pastikan file SIDB yang diunggah lengkap sebelum mengarsipkan otomatis.
                      </span>
                    </label>
                  );
                })()}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={isApplying}
                className="px-4 py-2.5 min-h-[40px] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => void handleApply()}
                disabled={
                  isApplying ||
                  (() => {
                    const activeCount = wbpList.filter((w) => !isWbpArchived(w)).length;
                    return (
                      activeCount > 0 &&
                      diffResult.missingWbp.length / activeCount > 0.5 &&
                      !confirmMassArchive
                    );
                  })()
                }
                className="px-5 py-2.5 min-h-[40px] text-xs font-semibold bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white rounded-lg inline-flex items-center gap-1.5 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isApplying ? 'Menyimpan…' : 'Terapkan Pembaruan SIDB'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Done */}
      {step === 4 && appliedSummary && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-4">
          <CheckCircle className="w-12 h-12 mx-auto text-emerald-600 dark:text-emerald-400" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Pembaruan SIDB Berhasil Disimpan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {appliedSummary.nama_file} · {appliedSummary.total_baris} baris diproses
            </p>
          </div>
          <div className="max-w-lg mx-auto grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {appliedSummary.added}
              </div>
              <div className="text-slate-500 dark:text-slate-400">Baru</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {appliedSummary.updated}
              </div>
              <div className="text-slate-500 dark:text-slate-400">Diperbarui</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {appliedSummary.loggedRooms}
              </div>
              <div className="text-slate-500 dark:text-slate-400">Pindah Kamar</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
              <div className="font-mono text-lg font-bold tabular-nums text-rose-700 dark:text-rose-400">
                {appliedSummary.archived}
              </div>
              <div className="text-slate-500 dark:text-slate-400">Otomatis Arsip</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="px-5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white rounded-lg inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Unggah File SIDB Lain</span>
          </button>
        </div>
      )}

      {/* History Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Riwayat Update SIDB
          </h3>
        </div>
        {sidbHistory.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada riwayat pembaruan SIDB.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 font-semibold">
                  <th className="py-2.5 px-4">Tanggal</th>
                  <th className="py-2.5 px-4">Nama File</th>
                  <th className="py-2.5 px-4 text-right">Baris</th>
                  <th className="py-2.5 px-4 text-right">Baru</th>
                  <th className="py-2.5 px-4 text-right">Diperbarui</th>
                  <th className="py-2.5 px-4 text-right">Perlu Dicek</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sidbHistory.slice(0, 15).map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {new Date(h.tanggal).toLocaleString('id-ID', {
                        timeZone: WITA_TIMEZONE,
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">
                      {h.nama_file}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{h.total_baris}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {h.wbp_baru}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{h.wbp_diperbarui}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {h.wbp_ditandai_cek}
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
