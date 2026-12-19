/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as XLSX from 'xlsx';
import {
  CalculatedKunjungan,
  MasterObatItem,
  ObservasiItem,
  ObservasiLogItem,
  PenyakitItem,
  WbpItem,
} from '../types';
import { determineBlokByKamar, formatLongDateWita, getWitaTodayIso, normalizeDateIndo, store } from './storage';
import { getBpjsDaftarPanggilWbp } from './bpjsChecklistReport';
import {
  formatVisitDateTimeLabel,
  normalizeJamKunjungan,
} from './visitTimeUtils';
import {
  compareObservasiLogsAsc,
  compareObservasiLogsDesc,
  formatObservasiDuration,
  formatObservasiResepSummary,
  getObservasiStatusLabel,
  normalizeObservasiHasil,
  normalizeObservasiJam,
  parseVitalNumber,
  sanitizeObservasiResepItems,
} from './observasiUtils';
import { formatObservasiTtvCell } from './observasiReport';
import {
  normalizeBatchBpjsName,
  normalizeBatchConfigs,
} from './batchBpjsUtils';
import { normalizeSentenceDuration } from './sentenceDurationUtils';

export function exportTableToExcel(data: any[], fileName: string, sheetName = 'Data') {
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${fileName}.xlsx`);
}

export function exportRekapBulananToExcel(
  bulanTahun: string,
  patients: {
    nama: string;
    kamar: string;
    blok: string;
    jumlahKunjungan: number;
    counts: Record<string, number>;
    totalMenular: number;
    totalTidakMenular: number;
    totalSemua: number;
  }[],
  penyakitList: PenyakitItem[],
  totalsPerPenyakit: Record<string, number>,
  grandTotalMenular: number,
  grandTotalTidakMenular: number,
  grandTotalSemua: number
) {
  // Build structured 2D array for clean Excel formatting
  const rows: any[][] = [];

  // Title headers
  rows.push([`LAPORAN REKAPITULASI PENYAKIT RAWAT JALAN KLINIK LAPAS KELAS IIB DOMPU`]);
  rows.push([`PERIODE: ${bulanTahun.toUpperCase()}`]);
  rows.push([]);

  // Column header row:
  const headerRow = ['NO', 'NAMA WARGA BINAAN', 'BLOK/KAMAR', 'JUMLAH KUNJUNGAN'];
  penyakitList.forEach((p) => {
    headerRow.push(`${p.penyakit} [${p.jenis.toUpperCase()}]`);
  });
  headerRow.push('TOTAL KASUS MENULAR', 'TOTAL KASUS TDK MENULAR', 'TOTAL SEMUA KASUS');
  rows.push(headerRow);

  // Patient rows (Each row = 1 unique patient)
  patients.forEach((p, idx) => {
    const row: any[] = [
      idx + 1,
      p.nama,
      `${p.blok || ''} ${p.kamar ? `Kamar ${p.kamar}` : ''}`.trim(),
      p.jumlahKunjungan,
    ];
    penyakitList.forEach((pen) => {
      row.push(p.counts[pen.penyakit] ? 1 : '');
    });
    row.push(p.totalMenular > 0 ? p.totalMenular : '');
    row.push(p.totalTidakMenular > 0 ? p.totalTidakMenular : '');
    row.push(p.totalSemua > 0 ? p.totalSemua : '');
    rows.push(row);
  });

  // Total summary row: TOTAL KASUS
  const totalKunjunganSemua = patients.reduce((acc, p) => acc + p.jumlahKunjungan, 0);
  const totalRow: any[] = ['TOTAL KASUS', 'JUMLAH KASUS KELUHAN', '', totalKunjunganSemua > 0 ? totalKunjunganSemua : ''];
  penyakitList.forEach((pen) => {
    const val = totalsPerPenyakit[pen.penyakit] || 0;
    totalRow.push(val > 0 ? val : '');
  });
  totalRow.push(grandTotalMenular > 0 ? grandTotalMenular : '');
  totalRow.push(grandTotalTidakMenular > 0 ? grandTotalTidakMenular : '');
  totalRow.push(grandTotalSemua > 0 ? grandTotalSemua : '');
  rows.push(totalRow);

  // Pasien Unik per penyakit row
  const unikRow: any[] = ['PASIEN UNIK', `${patients.length} ORANG BERBEDA`, '', ''];
  penyakitList.forEach((pen) => {
    const countUnik = patients.filter((p) => (p.counts[pen.penyakit] || 0) > 0).length;
    unikRow.push(countUnik > 0 ? countUnik : '');
  });
  rows.push(unikRow);

  // Footnote definitions
  rows.push([]);
  rows.push(['CATATAN DEFINISI RESMI KLINIS:']);
  rows.push(['1. KUNJUNGAN = Jumlah baris kedatangan pasien di Input Harian (berapa kali pasien datang berobat).']);
  rows.push(['2. PASIEN UNIK = Jumlah orang berbeda dari DATA_WBP yang berobat (tiap orang dihitung 1 kali per periode).']);
  rows.push(['3. REKAP PENYAKIT = Dihitung unik per pasien per bulan (meskipun kunjungan sakit untuk penyakit yang sama >1 kali dalam bulan tersebut, tetap ditulis 1).']);
  rows.push(['4. Kunjungan per pasien = Total Kunjungan dibagi Pasien Unik.']);

  // Blank rows before signature space
  rows.push([]);
  rows.push(['', '', '', '', 'Dompu, ' + formatLongDateWita()]);
  rows.push(['', '', '', '', 'Dokter Penanggung Jawab / Petugas Medis']);
  rows.push([]);
  rows.push([]);
  rows.push(['', '', '', '', '(.......................................................)']);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Penyakit');
  XLSX.writeFile(wb, `REKAP_PENYAKIT_${bulanTahun.replace(/\s+/g, '_')}.xlsx`);
}

export function exportDaftarPanggilBpjsToExcel(wbpList: WbpItem[]) {
  const filtered = getBpjsDaftarPanggilWbp(wbpList);
  const mapped = filtered.map((w, idx) => ({
    'No': idx + 1,
    'Nama WBP': w.nama,
    'NIK': w.nik || '-',
    'No Reg Instansi': w.no_reg_instansi || '-',
    'Blok': w.blok || '-',
    'Kamar': w.kamar || '-',
    'Alamat Asal': w.alamat || '-',
    'Tempat, Tgl Lahir': `${w.tempat_lahir || ''}, ${w.tanggal_lahir || ''}`,
    'Status Data': w.status_data || 'Aktif',
    'Kendala BPJS': w.kendala_bpjs || '',
    'Dasar Pendaftaran PBI': w.dasar_pbi || '',
  }));

  const ws = XLSX.utils.json_to_sheet(mapped);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Daftar Panggil BPJS');
  XLSX.writeFile(wb, `DAFTAR_PANGGIL_BPJS_BELUM_MASUK_BATCH_${getWitaTodayIso()}.xlsx`);
}

export function exportFormPenyakitMenularNtb(
  bulanTahun: string,
  visits: CalculatedKunjungan[]
) {
  // Unique patients with Ispa, Scabies, Diare in this month
  const targetIllnesses = ['ISPA', 'SCABIES', 'DIARE/KONSTIPASI', 'FLU', 'TBC'];
  const patientMap = new Map<string, { wbp?: WbpItem; nama: string; illnesses: Set<string>; tanggalKunjungan: string }>();

  visits.forEach((v) => {
    const p1 = (v.penyakit1 || '').toUpperCase();
    const p2 = (v.penyakit2 || '').toUpperCase();
    const p3 = (v.penyakit3 || '').toUpperCase();

    const matches = targetIllnesses.filter((t) => p1.includes(t) || p2.includes(t) || p3.includes(t));
    if (matches.length > 0) {
      const key = v.wbp_id || v.nama.trim().toLowerCase();
      if (!patientMap.has(key)) {
        patientMap.set(key, {
          wbp: v.wbp,
          nama: v.nama,
          illnesses: new Set(),
          tanggalKunjungan: formatVisitDateTimeLabel(v.tanggal, v.jam_kunjungan),
        });
      }
      matches.forEach((m) => patientMap.get(key)!.illnesses.add(m));
    }
  });

  const exportData = Array.from(patientMap.values()).map((item, idx) => ({
    'No': idx + 1,
    'Nama WBP': item.nama,
    'NIK': item.wbp?.nik || '-',
    'No Reg': item.wbp?.no_reg_instansi || '-',
    'Jenis Kelamin': item.wbp?.jenis_kelamin || 'Laki-laki',
    'Tanggal Lahir': item.wbp?.tanggal_lahir || '-',
    'Tanggal Masuk': item.wbp?.tanggal_masuk || '-',
    'Blok / Kamar': `${item.wbp?.blok || ''} / ${item.wbp?.kamar || ''}`,
    'Penyakit Menular Terdeteksi': Array.from(item.illnesses).join(', '),
    'Tanggal Berobat Terakhir': item.tanggalKunjungan,
  }));

  const ws = XLSX.utils.json_to_sheet(exportData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'LP Dompu - Menular');
  XLSX.writeFile(wb, `FORM_PENYAKIT_MENULAR_NTB_LP_DOMPU_${bulanTahun.replace(/\s+/g, '_')}.xlsx`);
}

export function buildComprehensiveBackupWorkbook(backupData: {
  exported_at?: string;
  version?: string;
  wbp: WbpItem[];
  kunjungan: any[];
  referensi: any[];
  penyakit: PenyakitItem[];
  pengaturan: any;
  sidb_history: any[];
  audit_logs: any[];
  master_obat?: any[];
  resep_obat?: any[];
  stok_obat_mutasi?: any[];
  observasi?: any[];
  observasi_logs?: any[];
  riwayat_pindah_kamar?: any[];
  pelanggaran_wbp?: any[];
  preferences?: {
    theme?: string;
    signature_defaults?: any;
    kamtib_signature_defaults?: any;
    laporan_fields?: any;
  };
}): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const EXCEL_CHUNK_SIZE = 30000;
  const safeStr = (v: any) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return s.length > 32000 ? s.slice(0, 32000) : s;
  };
  const pushChunkedSettingRows = (rows: { Kunci: string; Nilai: string }[], key: string, rawJson: string) => {
    if (!rawJson) {
      rows.push({ Kunci: key, Nilai: '' });
      return;
    }
    if (rawJson.length <= EXCEL_CHUNK_SIZE) {
      rows.push({ Kunci: key, Nilai: rawJson });
      return;
    }
    const partCount = Math.ceil(rawJson.length / EXCEL_CHUNK_SIZE);
    rows.push({ Kunci: `${key}__parts`, Nilai: String(partCount) });
    for (let i = 0; i < partCount; i++) {
      rows.push({
        Kunci: `${key}__part_${i + 1}`,
        Nilai: rawJson.slice(i * EXCEL_CHUNK_SIZE, (i + 1) * EXCEL_CHUNK_SIZE),
      });
    }
  };

  const kunjunganList = backupData.kunjungan || [];
  const mutasiList = backupData.stok_obat_mutasi || [];
  const observasiList = backupData.observasi || [];
  const observasiLogsList = backupData.observasi_logs || [];
  const roomLogsList = backupData.riwayat_pindah_kamar || [];
  const violationList = backupData.pelanggaran_wbp || [];
  const batchList = Array.isArray(backupData.pengaturan?.batches) ? backupData.pengaturan.batches : [];

  // 1. RINGKASAN_BACKUP
  const summaryRows = [
    { Bagian: 'Nama Aplikasi', Keterangan: 'Klinik Pratama Lapas Kelas IIB Dompu', Jumlah_Data: '' },
    { Bagian: 'Versi Cadangan', Keterangan: backupData.version || '2.3', Jumlah_Data: '' },
    { Bagian: 'Waktu Ekspor', Keterangan: backupData.exported_at || new Date().toISOString(), Jumlah_Data: '' },
    { Bagian: 'DATA_WBP', Keterangan: 'Seluruh master data warga binaan (termasuk BPJS, arsip, lama tinggal & catatan Kamar 11)', Jumlah_Data: backupData.wbp?.length || 0 },
    { Bagian: 'INPUT_HARIAN (Aktif)', Keterangan: 'Catatan kunjungan pelayanan medis aktif', Jumlah_Data: kunjunganList.filter((k) => !k.dihapus && !k.arsip).length },
    { Bagian: 'ARSIP_KUNJUNGAN', Keterangan: 'Catatan kunjungan tahun-tahun yang diarsipkan', Jumlah_Data: kunjunganList.filter((k) => Boolean(k.arsip) && !k.dihapus).length },
    { Bagian: 'KOTAK_SAMPAH_KUNJUNGAN', Keterangan: 'Catatan kunjungan yang dihapus lunak', Jumlah_Data: kunjunganList.filter((k) => Boolean(k.dihapus)).length },
    { Bagian: 'OBSERVASI_PASIEN (Aktif & Selesai)', Keterangan: 'Sesi pemantauan observasi pasien (tidak dihapus)', Jumlah_Data: observasiList.filter((o) => !o.dihapus).length },
    { Bagian: 'OBSERVASI_DIHAPUS', Keterangan: 'Sesi observasi yang dihapus lunak', Jumlah_Data: observasiList.filter((o) => Boolean(o.dihapus)).length },
    { Bagian: 'CATATAN_OBSERVASI', Keterangan: 'Log berkala tanda vital (TTV), keluhan, perkembangan & multi-obat', Jumlah_Data: observasiLogsList.length },
    { Bagian: 'REFERENSI_ICD10', Keterangan: 'Kamus pemetaan keluhan ke penyakit & ICD-10', Jumlah_Data: backupData.referensi?.length || 0 },
    { Bagian: 'DAFTAR_PENYAKIT', Keterangan: 'Master kategori dan jenis penyakit', Jumlah_Data: backupData.penyakit?.length || 0 },
    { Bagian: 'MASTER_OBAT', Keterangan: 'Daftar master obat, kekuatan sediaan, isi vial ml, stok aktif, batas minimum & mode', Jumlah_Data: backupData.master_obat?.length || 0 },
    { Bagian: 'RESEP_OBAT', Keterangan: 'Catatan pengeluaran, satuan pemberian, potong stok & dosis obat per kunjungan', Jumlah_Data: backupData.resep_obat?.length || 0 },
    { Bagian: 'MUTASI_STOK', Keterangan: 'Riwayat stok masuk, stok opname & pemakaian klinik (aktif + arsip)', Jumlah_Data: mutasiList.length },
    { Bagian: 'BATCH_BPJS', Keterangan: 'Konfigurasi nama, warna, dan keterangan Batch BPJS', Jumlah_Data: batchList.length },
    { Bagian: 'PENGATURAN_SISTEM', Keterangan: 'Konfigurasi klinik, tanda tangan Klinik & Kamtib, template laporan & preferensi', Jumlah_Data: '' },
    { Bagian: 'RIWAYAT_SIDB', Keterangan: 'Riwayat pembaruan file SIDB', Jumlah_Data: backupData.sidb_history?.length || 0 },
    { Bagian: 'RIWAYAT_PINDAH_KAMAR', Keterangan: 'Riwayat perpindahan kamar hunian WBP', Jumlah_Data: roomLogsList.length },
    { Bagian: 'PELANGGARAN_WBP', Keterangan: 'Catatan pelanggaran disiplin WBP (Kamtib)', Jumlah_Data: violationList.length },
    { Bagian: 'AUDIT_LOG', Keterangan: 'Riwayat aktivitas petugas lintas perangkat (penuh tanpa batas)', Jumlah_Data: backupData.audit_logs?.length || 0 },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'RINGKASAN_BACKUP');

  // 2. DATA_WBP (All 30+ fields)
  const wbpRows = (backupData.wbp || []).map((w, idx) => ({
    No: w.no ?? idx + 1,
    ID: safeStr(w.id),
    NIK: safeStr(w.nik),
    'No Reg Instansi': safeStr(w.no_reg_instansi),
    Nama: safeStr(w.nama),
    'Jenis Kelamin': safeStr(w.jenis_kelamin),
    'Tempat Lahir': safeStr(w.tempat_lahir),
    'Tanggal Lahir': safeStr(w.tanggal_lahir),
    Alamat: safeStr(w.alamat),
    'Nama Ayah': safeStr(w.nama_ayah),
    'Nama Ibu': safeStr(w.nama_ibu),
    Pekerjaan: safeStr(w.pekerjaan),
    'Jenis Kejahatan': safeStr(w.jenis_kejahatan),
    Kategori: safeStr(w.kategori),
    'Lama Pidana': safeStr(w.lama_pidana),
    'Tanggal Masuk': safeStr(w.tanggal_masuk),
    'Tgl Ekspirasi': safeStr(w.tgl_ekspirasi),
    Blok: safeStr(w.blok),
    Kamar: safeStr(w.kamar),
    'Kamar asli (data SIDB)': safeStr(w.kamar_sidb),
    'Lokasi Sel': safeStr(w.lokasi_sel),
    'Tgl Surat Penahanan': safeStr(w.tgl_surat_penahanan),
    'Nomor Surat Penahanan': safeStr(w.nomor_surat_penahanan),
    'Status Data': safeStr(w.status_data),
    'Batch Pengalihan Faskes BPJS': safeStr(w.batch_bpjs),
    'Status Skrining': safeStr(w.status_skrining),
    'Kendala / Catatan BPJS': safeStr(w.kendala_bpjs),
    'Dasar Pendaftaran PBI': safeStr(w.dasar_pbi),
    'Catatan Penggabungan': safeStr(w.catatan_penggabungan),
    'Perlu Dicek SIDB': w.perlu_dicek ? 'Ya' : 'Tidak',
    'Status Arsip': safeStr(w.status_arsip === 'arsip' ? 'arsip' : 'aktif'),
    'Alasan Arsip': safeStr(w.alasan_arsip),
    'Tanggal Arsip': safeStr(w.tanggal_arsip),
    'Catatan Arsip': safeStr(w.catatan_arsip),
    'Kamar Sejak': safeStr(w.kamar_sejak),
    'Catatan Kamar 11': safeStr(w.catatan_kamar_11),
    'Catatan Kamar 11 Pada': safeStr(w.catatan_kamar_11_pada),
    'Catatan Kamar 11 Oleh': safeStr(w.catatan_kamar_11_oleh),
    'Sumber Update': safeStr(w.sumber_update),
    'Terakhir Diperbarui': safeStr(w.terakhir_diperbarui),
    'Dibuat Pada': safeStr(w.dibuat_pada),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(wbpRows.length > 0 ? wbpRows : [{ Info: 'Tidak ada data WBP' }]),
    'DATA_WBP'
  );

  // 3. INPUT_HARIAN (All active + soft-deleted kunjungan)
  const kunjunganRows = (backupData.kunjungan || []).map((k, idx) => ({
    No: idx + 1,
    ID: safeStr(k.id),
    Tanggal: safeStr(k.tanggal),
    'Jam Kunjungan': normalizeJamKunjungan(k.jam_kunjungan),
    'WBP ID': safeStr(k.wbp_id),
    Nama: safeStr(k.nama),
    NIK: safeStr(k.nik),
    Kamar: safeStr(k.kamar),
    'Keluhan 1': safeStr(k.keluhan1),
    'Keluhan 2': safeStr(k.keluhan2),
    'Keluhan 3': safeStr(k.keluhan3),
    'Penyakit 1': safeStr(k.penyakit1),
    'Jenis 1': safeStr(k.jenis1),
    'Penyakit 2': safeStr(k.penyakit2),
    'Jenis 2': safeStr(k.jenis2),
    'Penyakit 3': safeStr(k.penyakit3),
    'Jenis 3': safeStr(k.jenis3),
    Terapi: safeStr(k.terapi),
    'Dokter Pemeriksa': safeStr(k.dokter_pemeriksa),
    Perawat: safeStr(k.perawat),
    Catatan: safeStr(k.catatan),
    Status: k.dihapus ? 'Dihapus (Kotak Sampah)' : 'Aktif',
    Arsip: k.arsip ? 'Ya' : 'Tidak',
    'Tahun Arsip': k.arsip_tahun ?? '',
    'Dibuat Pada': safeStr(k.dibuat_pada),
    'Diubah Pada': safeStr(k.diubah_pada),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(kunjunganRows.length > 0 ? kunjunganRows : [{ Info: 'Tidak ada data kunjungan' }]),
    'INPUT_HARIAN'
  );

  // 4. REFERENSI_ICD10
  const refRows = (backupData.referensi || []).map((r, idx) => ({
    No: idx + 1,
    ID: safeStr(r.id),
    Keluhan: safeStr(r.keluhan),
    'Masuk ke kolom penyakit': safeStr(r.masuk_penyakit),
    Catatan: safeStr(r.catatan),
    'Kode ICD-10': safeStr(r.kode_icd10),
    'Nama ICD-10': safeStr(r.nama_icd10),
    'Jenis (Menular/Tidak Menular)': safeStr(r.jenis),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(refRows.length > 0 ? refRows : [{ Info: 'Tidak ada data referensi' }]),
    'REFERENSI_ICD10'
  );

  // 5. DAFTAR_PENYAKIT
  const penyakitRows = (backupData.penyakit || []).map((p, idx) => ({
    No: p.urutan ?? idx + 1,
    ID: safeStr(p.id),
    Kategori: safeStr(p.kategori),
    Penyakit: safeStr(p.penyakit),
    Jenis: safeStr(p.jenis),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(penyakitRows.length > 0 ? penyakitRows : [{ Info: 'Tidak ada daftar penyakit' }]),
    'DAFTAR_PENYAKIT'
  );

  // 6. MASTER_OBAT
  const masterObatMap = new Map<string, any>();
  (backupData.master_obat || []).forEach((o: any) => masterObatMap.set(o.id, o));
  const masterObatRows = (backupData.master_obat || []).map((o: any, idx: number) => ({
    No: idx + 1,
    ID: safeStr(o.id),
    'Nama Obat': safeStr(o.nama),
    'Kekuatan / Sediaan': safeStr(o.kekuatan),
    'Satuan Terkecil': safeStr(o.satuan_terkecil),
    'Isi Per Kotak': Number(o.isi_per_kotak ?? 1),
    'Isi Per Strip': Number(o.isi_per_strip ?? 0),
    'Isi Per Vial (ml)': Number(o.isi_per_vial_ml ?? 0),
    'Stok Saat Ini': Number(o.stok_saat_ini ?? 0),
    'Stok Minimum': Number(o.stok_minimum ?? 10),
    'Mode Pemakaian': safeStr(o.mode_pemakaian || 'standar'),
    Aktif: o.aktif === false ? 'Nonaktif' : 'Aktif',
    'Dibuat Pada': safeStr(o.dibuat_pada),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(masterObatRows.length > 0 ? masterObatRows : [{ Info: 'Tidak ada data master obat' }]),
    'MASTER_OBAT'
  );

  // 7. RESEP_OBAT
  const resepRows = (backupData.resep_obat || []).map((r: any, idx: number) => {
    const obat = masterObatMap.get(r.obat_id);
    return {
      No: idx + 1,
      ID: safeStr(r.id),
      'Kunjungan ID': safeStr(r.kunjungan_id),
      'Obat ID': safeStr(r.obat_id),
      'Nama Obat': obat ? `${obat.nama} ${obat.kekuatan}`.trim() : safeStr(r.obat_nama || r.nama_obat || ''),
      'Jumlah per Minum': r.jumlah_per_minum ?? '',
      'Frekuensi per Hari': r.frekuensi_per_hari ?? '',
      'Lama (Hari)': r.lama_hari ?? '',
      'Jumlah Diberikan': Number(r.jumlah_diberikan ?? 1),
      Satuan: safeStr(r.satuan_pemberian || (obat ? obat.satuan_terkecil : r.satuan_terkecil) || ''),
      'Potong Stok': r.potong_stok === false ? 'Tidak' : 'Ya',
      'Aturan Pakai': safeStr(r.aturan_pakai),
      Catatan: safeStr(r.catatan),
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(resepRows.length > 0 ? resepRows : [{ Info: 'Tidak ada data resep obat' }]),
    'RESEP_OBAT'
  );

  // 8. MUTASI_STOK (Stok Masuk, Opname & Pemakaian Klinik)
  const mutasiRows = mutasiList.map((m: any, idx: number) => {
    const obat = masterObatMap.get(m.obat_id);
    return {
      No: idx + 1,
      ID: safeStr(m.id),
      'Obat ID': safeStr(m.obat_id),
      'Nama Obat': obat ? `${obat.nama} ${obat.kekuatan}`.trim() : safeStr(m.obat_nama || ''),
      Tipe: safeStr(m.tipe || 'masuk'),
      'Jumlah Perubahan': Number(m.jumlah_perubahan ?? 0),
      'Saldo Sebelum': Number(m.saldo_sebelum ?? 0),
      'Saldo Sesudah': Number(m.saldo_sesudah ?? 0),
      Tanggal: safeStr(m.tanggal),
      Keterangan: safeStr(m.keterangan),
      Arsip: m.arsip ? 'Ya' : 'Tidak',
      'Tahun Arsip': m.arsip_tahun ?? '',
      'Dibuat Pada': safeStr(m.dibuat_pada),
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(mutasiRows.length > 0 ? mutasiRows : [{ Info: 'Tidak ada riwayat mutasi stok' }]),
    'MUTASI_STOK'
  );

  // 9. BATCH_BPJS (dedicated readable & lossless sheet)
  const batchRows = batchList.map((b: any, idx: number) => ({
    No: idx + 1,
    'Nama Batch': safeStr(b.nama),
    Warna: safeStr(b.warna),
    Keterangan: safeStr(b.keterangan),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(batchRows.length > 0 ? batchRows : [{ Info: 'Belum ada konfigurasi batch BPJS' }]),
    'BATCH_BPJS'
  );

  // 10. PENGATURAN_SISTEM (chunked rows prevent silent 32k Excel cell truncation)
  const peng = backupData.pengaturan || {};
  const settingsRows: { Kunci: string; Nilai: string }[] = [
    { Kunci: 'batas_sering_berobat_kali', Nilai: safeStr(peng.batas_sering_berobat_kali ?? 7) },
    { Kunci: 'periode_sering_hari', Nilai: safeStr(peng.periode_sering_hari ?? 7) },
    { Kunci: 'nama_klinik', Nilai: safeStr(peng.nama_klinik || 'Klinik Pratama Lapas Kelas IIB Dompu') },
    { Kunci: 'dokter_penanggung_jawab', Nilai: safeStr(peng.dokter_penanggung_jawab || '') },
    { Kunci: 'perawat_pemeriksa', Nilai: safeStr(peng.perawat_pemeriksa || '') },
    { Kunci: 'preferensi_tema', Nilai: safeStr(backupData.preferences?.theme || 'light') },
  ];
  pushChunkedSettingRows(
    settingsRows,
    'signature_defaults_json',
    backupData.preferences?.signature_defaults ? JSON.stringify(backupData.preferences.signature_defaults) : ''
  );
  pushChunkedSettingRows(
    settingsRows,
    'kamtib_signature_defaults_json',
    backupData.preferences?.kamtib_signature_defaults
      ? JSON.stringify(backupData.preferences.kamtib_signature_defaults)
      : ''
  );
  pushChunkedSettingRows(
    settingsRows,
    'laporan_fields_json',
    backupData.preferences?.laporan_fields ? JSON.stringify(backupData.preferences.laporan_fields) : ''
  );
  pushChunkedSettingRows(settingsRows, 'batches_json', JSON.stringify(batchList));
  batchList.forEach((b: any, idx: number) => {
    settingsRows.push({
      Kunci: `batch_${idx + 1}`,
      Nilai: `${b.nama} (${b.warna})`,
    });
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(settingsRows), 'PENGATURAN_SISTEM');

  // 9. RIWAYAT_SIDB
  const sidbRows = (backupData.sidb_history || []).map((s, idx) => ({
    No: idx + 1,
    ID: safeStr(s.id),
    Tanggal: safeStr(s.tanggal),
    'Nama File': safeStr(s.nama_file),
    'Total Baris': s.total_baris ?? 0,
    'WBP Baru': s.wbp_baru ?? 0,
    'WBP Diperbarui': s.wbp_diperbarui ?? 0,
    'Ditandai Cek': s.wbp_ditandai_cek ?? 0,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(sidbRows.length > 0 ? sidbRows : [{ Info: 'Belum ada riwayat update SIDB' }]),
    'RIWAYAT_SIDB'
  );

  // 10. AUDIT_LOG
  const auditRows = (backupData.audit_logs || []).map((a, idx) => ({
    No: idx + 1,
    ID: safeStr(a.id),
    Waktu: safeStr(a.waktu),
    Aksi: safeStr(a.aksi),
    Rincian: safeStr(a.rincian),
    Perangkat: safeStr(a.perangkat),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(auditRows.length > 0 ? auditRows : [{ Info: 'Belum ada audit log' }]),
    'AUDIT_LOG'
  );

  // 11. OBSERVASI_PASIEN
  const observasiRows = observasiList.map((o: any, idx: number) => ({
    No: idx + 1,
    ID: safeStr(o.id),
    'WBP ID': safeStr(o.wbp_id),
    'Kunjungan ID': safeStr(o.kunjungan_id),
    Nama: safeStr(o.nama),
    NIK: safeStr(o.nik),
    Kamar: safeStr(o.kamar),
    'Tanggal Mulai': safeStr(o.tanggal_mulai),
    'Jam Mulai': safeStr(o.jam_mulai),
    'Alasan Observasi': safeStr(o.alasan_observasi),
    'Diagnosa Awal': safeStr(o.diagnosa_awal),
    Status: safeStr(o.status || 'aktif'),
    'Hasil Akhir': safeStr(o.hasil_akhir),
    'Catatan Akhir': safeStr(o.catatan_akhir),
    'Tanggal Selesai': safeStr(o.tanggal_selesai),
    'Jam Selesai': safeStr(o.jam_selesai),
    'Petugas Mulai': safeStr(o.petugas_mulai),
    'Petugas Selesai': safeStr(o.petugas_selesai),
    Dihapus: o.dihapus ? 'Ya' : 'Tidak',
    'Dibuat Pada': safeStr(o.dibuat_pada),
    'Diubah Pada': safeStr(o.diubah_pada),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(observasiRows.length > 0 ? observasiRows : [{ Info: 'Belum ada data observasi pasien' }]),
    'OBSERVASI_PASIEN'
  );

  // 12. CATATAN_OBSERVASI
  const obsMap = new Map<string, any>();
  observasiList.forEach((o: any) => obsMap.set(o.id, o));
  const backupObatMap = new Map<string, MasterObatItem>();
  (backupData.master_obat || []).forEach((m: any) => {
    if (m?.id) backupObatMap.set(m.id, m);
  });
  const observasiLogRows = observasiLogsList.map((l: any, idx: number) => ({
    No: idx + 1,
    ID: safeStr(l.id),
    'Observasi ID': safeStr(l.observasi_id),
    'Nama Pasien': safeStr(obsMap.get(l.observasi_id)?.nama || ''),
    Tanggal: safeStr(l.tanggal),
    Jam: safeStr(l.jam),
    'Tekanan Darah': safeStr(l.tekanan_darah),
    'Suhu (°C)': l.suhu ?? '',
    'Nadi (x/mnt)': l.nadi ?? '',
    'Pernapasan (x/mnt)': l.pernapasan ?? '',
    'SpO2 (%)': l.spo2 ?? '',
    Keluhan: safeStr(l.keluhan),
    Perkembangan: safeStr(l.perkembangan),
    'Pemakaian Obat': formatObservasiResepSummary(l, backupObatMap),
    'Obat ID': safeStr(l.obat_id),
    'Jumlah Obat': l.jumlah_obat ?? '',
    'Satuan Obat': safeStr(l.satuan_obat),
    'Aturan Obat': safeStr(l.aturan_obat),
    'Resep Items JSON':
      Array.isArray(l.resep_items) && l.resep_items.length > 0
        ? safeStr(JSON.stringify(l.resep_items))
        : '',
    Petugas: safeStr(l.petugas),
    'Dibuat Pada': safeStr(l.dibuat_pada),
    'Diubah Pada': safeStr(l.diubah_pada),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(observasiLogRows.length > 0 ? observasiLogRows : [{ Info: 'Belum ada catatan pemantauan observasi' }]),
    'CATATAN_OBSERVASI'
  );

  // 13. RIWAYAT_PINDAH_KAMAR
  const roomLogRows = roomLogsList.map((l: any, idx: number) => ({
    No: idx + 1,
    ID: safeStr(l.id),
    'WBP ID': safeStr(l.wbp_id),
    'Nama WBP': safeStr(l.nama_wbp),
    NIK: safeStr(l.nik),
    'Blok Lama': safeStr(l.blok_lama),
    'Kamar Lama': safeStr(l.kamar_lama),
    'Blok Baru': safeStr(l.blok_baru),
    'Kamar Baru': safeStr(l.kamar_baru),
    Sumber: safeStr(l.sumber),
    Catatan: safeStr(l.catatan),
    Petugas: safeStr(l.petugas),
    Tanggal: safeStr(l.tanggal),
    Jam: safeStr(l.jam),
    Waktu: safeStr(l.waktu),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(roomLogRows.length > 0 ? roomLogRows : [{ Info: 'Belum ada riwayat pindah kamar' }]),
    'RIWAYAT_PINDAH_KAMAR'
  );

  // 16. PELANGGARAN_WBP (Kamtib violations included in full unified system backup)
  const violationRows = violationList.map((v: any, idx: number) => ({
    No: idx + 1,
    ID: safeStr(v.id),
    'WBP ID': safeStr(v.wbp_id),
    'Nama WBP': safeStr(v.nama_wbp),
    NIK: safeStr(v.nik),
    Tanggal: safeStr(v.tanggal),
    Keterangan: safeStr(v.keterangan),
    Petugas: safeStr(v.petugas),
    'Dibuat Pada': safeStr(v.dibuat_pada),
    'Diubah Pada': safeStr(v.diubah_pada),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(violationRows.length > 0 ? violationRows : [{ Info: 'Belum ada catatan pelanggaran' }]),
    'PELANGGARAN_WBP'
  );

  return wb;
}

export function exportComprehensiveBackupToExcel(
  backupData: Parameters<typeof buildComprehensiveBackupWorkbook>[0]
) {
  const wb = buildComprehensiveBackupWorkbook(backupData);
  const dateTag = getWitaTodayIso();
  XLSX.writeFile(wb, `BACKUP_EXCEL_MENYELURUH_KLINIK_DOMPU_${dateTag}.xlsx`);
}

export function parseComprehensiveExcelWorkbook(workbook: XLSX.WorkBook): any {
  const readSheet = (name: string): any[] => {
    const ws = workbook.Sheets[name];
    if (!ws) return [];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false }) as any[];
    return rows.filter((r) => !('Info' in r && Object.keys(r).length === 1));
  };

  const summary = readSheet('RINGKASAN_BACKUP');
  const versionRow = summary.find((r) => r.Bagian === 'Versi Cadangan');
  const timeRow = summary.find((r) => r.Bagian === 'Waktu Ekspor');

  const wbp = readSheet('DATA_WBP')
    .filter((r) => String(r.Nama || r.nama || '').trim() !== '')
    .map((r, idx) => {
      const kamar = String(r.Kamar || '').trim();
      const kamarSidb = String(r['Kamar asli (data SIDB)'] || r.Kamar || '').trim();
      const rawBlok = String(r.Blok || '').trim();
      return {
        id: String(r.ID || r.id || `wbp-xls-${Date.now()}-${idx}`),
        no: Number(r.No || idx + 1),
        nik: String(r.NIK || r.nik || ''),
        no_reg_instansi: String(r['No Reg Instansi'] || r.no_reg_instansi || ''),
        nama: String(r.Nama || r.nama || '').trim(),
        jenis_kelamin: String(r['Jenis Kelamin'] || 'Laki-laki') === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
        tempat_lahir: String(r['Tempat Lahir'] || ''),
        tanggal_lahir: normalizeDateIndo(r['Tanggal Lahir'] || ''),
        alamat: String(r.Alamat || ''),
        nama_ayah: String(r['Nama Ayah'] || ''),
        nama_ibu: String(r['Nama Ibu'] || ''),
        pekerjaan: String(r.Pekerjaan || ''),
        jenis_kejahatan: String(r['Jenis Kejahatan'] || ''),
        kategori: String(r.Kategori || 'Narapidana'),
        lama_pidana: normalizeSentenceDuration(String(r['Lama Pidana'] || '')),
        tanggal_masuk: normalizeDateIndo(r['Tanggal Masuk'] || ''),
        tgl_ekspirasi: normalizeDateIndo(r['Tgl Ekspirasi'] || ''),
        blok: rawBlok || determineBlokByKamar(kamar || kamarSidb),
        kamar,
        kamar_sidb: kamarSidb,
        lokasi_sel: String(r['Lokasi Sel'] || ''),
        tgl_surat_penahanan: normalizeDateIndo(r['Tgl Surat Penahanan'] || ''),
        nomor_surat_penahanan: String(r['Nomor Surat Penahanan'] || ''),
        status_data: String(r['Status Data'] || 'Aktif'),
        batch_bpjs: normalizeBatchBpjsName(String(r['Batch Pengalihan Faskes BPJS'] || 'Belum masuk batch')),
        status_skrining: String(r['Status Skrining'] || ''),
        kendala_bpjs: String(r['Kendala / Catatan BPJS'] || ''),
        dasar_pbi: String(r['Dasar Pendaftaran PBI'] || ''),
        catatan_penggabungan: String(r['Catatan Penggabungan'] || ''),
        perlu_dicek: String(r['Perlu Dicek SIDB'] || '').toLowerCase() === 'ya',
        status_arsip: String(r['Status Arsip'] || '').trim().toLowerCase() === 'arsip' ? 'arsip' : 'aktif',
        alasan_arsip: String(r['Alasan Arsip'] || '').trim(),
        tanggal_arsip: normalizeDateIndo(r['Tanggal Arsip'] || ''),
        catatan_arsip: String(r['Catatan Arsip'] || ''),
        kamar_sejak: String(r['Kamar Sejak'] || ''),
        ...(Object.prototype.hasOwnProperty.call(r, 'Catatan Kamar 11')
          ? {
              catatan_kamar_11: String(r['Catatan Kamar 11'] || ''),
              catatan_kamar_11_pada: String(r['Catatan Kamar 11 Pada'] || ''),
              catatan_kamar_11_oleh: String(r['Catatan Kamar 11 Oleh'] || ''),
            }
          : {}),
        sumber_update: String(r['Sumber Update'] || ''),
        terakhir_diperbarui: String(r['Terakhir Diperbarui'] || ''),
        dibuat_pada: String(r['Dibuat Pada'] || ''),
      };
    });

  const kunjungan = readSheet('INPUT_HARIAN')
    .filter((r) => String(r.Nama || r.nama || '').trim() !== '')
    .map((r, idx) => ({
      id: String(r.ID || r.id || `k-xls-${Date.now()}-${idx}`),
      tanggal: normalizeDateIndo(r.Tanggal || r.tanggal || ''),
      jam_kunjungan:
        normalizeJamKunjungan(r['Jam Kunjungan'] ?? r['Jam'] ?? r.jam_kunjungan ?? r.jam) || undefined,
      wbp_id: String(r['WBP ID'] || r.wbp_id || ''),
      nama: String(r.Nama || r.nama || '').trim(),
      nik: String(r.NIK || r.nik || ''),
      kamar: String(r.Kamar || r.kamar || ''),
      keluhan1: String(r['Keluhan 1'] || r.keluhan1 || ''),
      keluhan2: String(r['Keluhan 2'] || r.keluhan2 || ''),
      keluhan3: String(r['Keluhan 3'] || r.keluhan3 || ''),
      penyakit1: String(r['Penyakit 1'] || r.penyakit1 || ''),
      jenis1: r['Jenis 1'] || undefined,
      penyakit2: String(r['Penyakit 2'] || r.penyakit2 || ''),
      jenis2: r['Jenis 2'] || undefined,
      penyakit3: String(r['Penyakit 3'] || r.penyakit3 || ''),
      jenis3: r['Jenis 3'] || undefined,
      terapi: String(r.Terapi || r.terapi || ''),
      dokter_pemeriksa: String(r['Dokter Pemeriksa'] || ''),
      perawat: String(r.Perawat || ''),
      catatan: String(r.Catatan || ''),
      dihapus: String(r.Status || '').toLowerCase().includes('hapus') || String(r.Status || '').toLowerCase().includes('sampah'),
      arsip: String(r.Arsip || '').trim().toLowerCase() === 'ya',
      arsip_tahun: r['Tahun Arsip'] ? Number(r['Tahun Arsip']) || undefined : undefined,
      dibuat_pada: String(r['Dibuat Pada'] || new Date().toISOString()),
      diubah_pada: r['Diubah Pada'] ? String(r['Diubah Pada']) : undefined,
    }));

        const referensi = readSheet('REFERENSI_ICD10')
          .filter((r) => String(r.Keluhan || r.keluhan || '').trim() !== '')
          .map((r, idx) => ({
            id: String(r.ID || r.id || `ref-xls-${Date.now()}-${idx}`),
            keluhan: String(r.Keluhan || r.keluhan || '').trim(),
            masuk_penyakit: String(r['Masuk ke kolom penyakit'] || r.masuk_penyakit || ''),
            catatan: String(r.Catatan || r.catatan || ''),
            kode_icd10: String(r['Kode ICD-10'] || r.kode_icd10 || ''),
            nama_icd10: String(r['Nama ICD-10'] || r.nama_icd10 || ''),
            jenis:
              String(r['Jenis (Menular/Tidak Menular)'] || r.jenis || '').toLowerCase() === 'menular'
                ? 'Menular'
                : 'Tidak Menular',
          }));

        const penyakit = readSheet('DAFTAR_PENYAKIT')
          .filter((r) => String(r.Penyakit || r.penyakit || '').trim() !== '')
          .map((r, idx) => ({
            id: String(r.ID || r.id || `pen-xls-${Date.now()}-${idx}`),
            urutan: Number(r.No || idx + 1),
            kategori: String(r.Kategori || 'LAIN - LAIN').trim(),
            penyakit: String(r.Penyakit || '').trim(),
            jenis: String(r.Jenis || '').toLowerCase() === 'menular' ? 'Menular' : 'Tidak Menular',
          }));

        const hasMasterObatSheet = Boolean(workbook.Sheets['MASTER_OBAT']);
        const master_obat = hasMasterObatSheet
          ? readSheet('MASTER_OBAT')
              .filter((r) => String(r['Nama Obat'] || r.Nama || r.nama || '').trim() !== '')
              .map((r, idx) => {
                const rawStok = r['Stok Saat Ini'] ?? r['Stok'] ?? r.stok_saat_ini;
                const rawMin = r['Stok Minimum'] ?? r['Batas Minimum'] ?? r.stok_minimum;
                const rawVialMl = r['Isi Per Vial (ml)'] ?? r['Isi per Vial (ml)'] ?? r.isi_per_vial_ml;
                const rawMode = String(r['Mode Pemakaian'] || r.mode_pemakaian || '').trim().toLowerCase();
                const parsedMode =
                  rawMode === 'tetes' || rawMode === 'oles' || rawMode === 'standar' || rawMode === 'suntik'
                    ? rawMode
                    : undefined;
                return {
                  id: String(r.ID || r.id || `obat-xls-${Date.now()}-${idx}`),
                  nama: String(r['Nama Obat'] || r.Nama || r.nama || '').trim(),
                  kekuatan: String(r['Kekuatan / Sediaan'] || r.Kekuatan || r.kekuatan || '').trim(),
                  satuan_terkecil: String(r['Satuan Terkecil'] || r.Satuan || r.satuan_terkecil || 'tablet').trim().toLowerCase(),
                  isi_per_kotak: Math.max(1, Math.round(Number(r['Isi Per Kotak'] || r.isi_per_kotak || 1))),
                  isi_per_strip: Math.max(0, Math.round(Number(r['Isi Per Strip'] ?? r.isi_per_strip ?? 0))),
                  ...(rawVialMl !== undefined && rawVialMl !== '' && Number.isFinite(Number(rawVialMl))
                    ? { isi_per_vial_ml: Math.max(0, Math.round(Number(rawVialMl) * 10000) / 10000) }
                    : {}),
                  ...(rawStok !== undefined && rawStok !== '' && Number.isFinite(Number(rawStok))
                    ? { stok_saat_ini: Math.round(Number(rawStok) * 1000000) / 1000000 }
                    : {}),
                  ...(rawMin !== undefined && rawMin !== '' && Number.isFinite(Number(rawMin))
                    ? { stok_minimum: Math.max(0, Math.round(Number(rawMin) * 1000000) / 1000000) }
                    : {}),
                  ...(parsedMode ? { mode_pemakaian: parsedMode } : {}),
                  aktif: String(r.Aktif ?? r.Status ?? 'Aktif').toLowerCase() !== 'nonaktif',
                  dibuat_pada: String(r['Dibuat Pada'] || new Date().toISOString()),
                };
              })
          : undefined;

        const hasResepSheet = Boolean(workbook.Sheets['RESEP_OBAT']);
        const resep_obat = hasResepSheet
          ? readSheet('RESEP_OBAT')
              .filter((r) => String(r['Kunjungan ID'] || r.kunjungan_id || '').trim() !== '' && String(r['Obat ID'] || r.obat_id || '').trim() !== '')
              .map((r, idx) => {
                const rawSatuan = String(r.Satuan || r.satuan_pemberian || '').trim();
                const rawPotong = String(r['Potong Stok'] ?? r.potong_stok ?? 'Ya').trim().toLowerCase();
                const parsedQty = Number(r['Jumlah Diberikan'] || 1);
                return {
                  id: String(r.ID || r.id || `resep-xls-${Date.now()}-${idx}`),
                  kunjungan_id: String(r['Kunjungan ID'] || r.kunjungan_id || '').trim(),
                  obat_id: String(r['Obat ID'] || r.obat_id || '').trim(),
                  jumlah_per_minum: r['Jumlah per Minum'] !== '' ? Number(r['Jumlah per Minum']) : undefined,
                  frekuensi_per_hari: r['Frekuensi per Hari'] !== '' ? Number(r['Frekuensi per Hari']) : undefined,
                  lama_hari: r['Lama (Hari)'] !== '' ? Number(r['Lama (Hari)']) : undefined,
                  jumlah_diberikan:
                    Number.isFinite(parsedQty) && parsedQty > 0
                      ? Math.round(parsedQty * 10000) / 10000
                      : 1,
                  ...(rawSatuan ? { satuan_pemberian: rawSatuan } : {}),
                  potong_stok: rawPotong !== 'tidak' && rawPotong !== 'false' && rawPotong !== '0',
                  aturan_pakai: r['Aturan Pakai'] ? String(r['Aturan Pakai']) : undefined,
                  catatan: r.Catatan ? String(r.Catatan) : undefined,
                };
              })
          : undefined;

        const hasMutasiSheet = Boolean(workbook.Sheets['MUTASI_STOK']);
        const stok_obat_mutasi = hasMutasiSheet
          ? readSheet('MUTASI_STOK')
              .filter((r) => String(r['Obat ID'] || r.obat_id || '').trim() !== '' && String(r.Tanggal || r.tanggal || '').trim() !== '')
              .map((r, idx) => {
                const rawTipe = String(r.Tipe || r.tipe || 'masuk').trim().toLowerCase();
                const tipe =
                  rawTipe === 'opname' ? 'opname' : rawTipe === 'pakai_klinik' ? 'pakai_klinik' : 'masuk';
                return {
                  id: String(r.ID || r.id || `mutasi-xls-${Date.now()}-${idx}`),
                  obat_id: String(r['Obat ID'] || r.obat_id || '').trim(),
                  tipe,
                  jumlah_perubahan: Math.round(Number(r['Jumlah Perubahan'] ?? r.jumlah_perubahan ?? 0) * 1000000) / 1000000,
                  saldo_sebelum: Math.round(Number(r['Saldo Sebelum'] ?? r.saldo_sebelum ?? 0) * 1000000) / 1000000,
                  saldo_sesudah: Math.round(Number(r['Saldo Sesudah'] ?? r.saldo_sesudah ?? 0) * 1000000) / 1000000,
                  tanggal: normalizeDateIndo(r.Tanggal || r.tanggal || ''),
                  keterangan: r.Keterangan ? String(r.Keterangan) : undefined,
                  arsip: String(r.Arsip || '').trim().toLowerCase() === 'ya',
                  arsip_tahun: r['Tahun Arsip'] ? Number(r['Tahun Arsip']) || undefined : undefined,
                  dibuat_pada: r['Dibuat Pada'] ? String(r['Dibuat Pada']) : undefined,
                };
              })
          : undefined;

        const readChunkedSetting = (map: Map<string, string>, key: string): string => {
          const partsRaw = map.get(`${key}__parts`);
          if (partsRaw) {
            const count = Number(partsRaw);
            if (Number.isInteger(count) && count > 0) {
              let combined = '';
              for (let i = 1; i <= count; i++) {
                combined += map.get(`${key}__part_${i}`) ?? '';
              }
              return combined;
            }
          }
          if (map.has(`${key}__part_1`)) {
            let combined = '';
            let i = 1;
            while (map.has(`${key}__part_${i}`)) {
              combined += map.get(`${key}__part_${i}`) ?? '';
              i++;
            }
            return combined;
          }
          return map.get(key) ?? '';
        };

        const settingsSheet = readSheet('PENGATURAN_SISTEM');
        const settingsMap = new Map<string, string>();
        const fallbackBatches: { nama: string; warna: string; keterangan?: string }[] = [];
        settingsSheet.forEach((r) => {
          const k = String(r.Kunci || '').trim();
          const v = String(r.Nilai ?? '');
          if (k) settingsMap.set(k, v);
          if (/^batch_\d+$/i.test(k)) {
            const match = v.match(/^(.*?)\s*\((#[0-9A-Fa-f]{3,8})\)$/);
            if (match) {
              fallbackBatches.push({ nama: match[1].trim(), warna: match[2].trim() });
            }
          }
        });

        const hasBatchSheet = Boolean(workbook.Sheets['BATCH_BPJS']);
        const batchesFromSheet = hasBatchSheet
          ? readSheet('BATCH_BPJS')
              .filter((r) => String(r['Nama Batch'] || r.nama || '').trim() !== '')
              .map((r) => ({
                nama: String(r['Nama Batch'] || r.nama || '').trim(),
                warna: String(r.Warna || r.warna || '#E2E8F0').trim(),
                ...(String(r.Keterangan || r.keterangan || '').trim()
                  ? { keterangan: String(r.Keterangan || r.keterangan || '').trim() }
                  : {}),
              }))
          : [];

        let parsedBatches: { nama: string; warna: string; keterangan?: string }[] =
          batchesFromSheet.length > 0 ? batchesFromSheet : fallbackBatches;
        if (batchesFromSheet.length === 0) {
          const batchesJson = readChunkedSetting(settingsMap, 'batches_json');
          if (batchesJson) {
            try {
              const arr = JSON.parse(batchesJson);
              if (Array.isArray(arr)) parsedBatches = arr;
            } catch {
              // fallback
            }
          }
        }

        let signatureDefaults: any = undefined;
        const sigJson = readChunkedSetting(settingsMap, 'signature_defaults_json');
        if (sigJson) {
          try {
            signatureDefaults = JSON.parse(sigJson);
          } catch {
            signatureDefaults = undefined;
          }
        }

        let kamtibSignatureDefaults: any = undefined;
        const kamtibSigJson = readChunkedSetting(settingsMap, 'kamtib_signature_defaults_json');
        if (kamtibSigJson) {
          try {
            kamtibSignatureDefaults = JSON.parse(kamtibSigJson);
          } catch {
            kamtibSignatureDefaults = undefined;
          }
        }

        let laporanFields: any = undefined;
        const lapJson = readChunkedSetting(settingsMap, 'laporan_fields_json');
        if (lapJson) {
          try {
            laporanFields = JSON.parse(lapJson);
          } catch {
            laporanFields = undefined;
          }
        }

        const pengaturan: any = {};
        if (settingsMap.has('batas_sering_berobat_kali')) {
          pengaturan.batas_sering_berobat_kali = Number(settingsMap.get('batas_sering_berobat_kali')) || 7;
        }
        if (settingsMap.has('periode_sering_hari')) {
          pengaturan.periode_sering_hari = Number(settingsMap.get('periode_sering_hari')) || 7;
        }
        if (settingsMap.has('nama_klinik')) {
          pengaturan.nama_klinik = settingsMap.get('nama_klinik');
        }
        if (settingsMap.has('dokter_penanggung_jawab')) {
          pengaturan.dokter_penanggung_jawab = settingsMap.get('dokter_penanggung_jawab');
        }
        if (settingsMap.has('perawat_pemeriksa')) {
          pengaturan.perawat_pemeriksa = settingsMap.get('perawat_pemeriksa');
        }
        if (parsedBatches.length > 0) {
          pengaturan.batches = normalizeBatchConfigs(parsedBatches);
        }

        const sidb_history = readSheet('RIWAYAT_SIDB')
          .filter((r) => String(r['Nama File'] || r.nama_file || '').trim() !== '')
          .map((r, idx) => ({
            id: String(r.ID || r.id || `sidb-xls-${Date.now()}-${idx}`),
            tanggal: String(r.Tanggal || ''),
            nama_file: String(r['Nama File'] || ''),
            total_baris: Number(r['Total Baris'] || 0),
            wbp_baru: Number(r['WBP Baru'] || 0),
            wbp_diperbarui: Number(r['WBP Diperbarui'] || 0),
            wbp_ditandai_cek: Number(r['Ditandai Cek'] || 0),
          }));

        const audit_logs = readSheet('AUDIT_LOG')
          .filter((r) => String(r.Aksi || r.aksi || '').trim() !== '')
          .map((r, idx) => ({
            id: String(r.ID || r.id || `aud-xls-${Date.now()}-${idx}`),
            waktu: String(r.Waktu || ''),
            aksi: String(r.Aksi || ''),
            rincian: String(r.Rincian || ''),
            perangkat: String(r.Perangkat || ''),
          }));

        const hasObsSheet = Boolean(workbook.Sheets['OBSERVASI_PASIEN']);
        const observasi = hasObsSheet
          ? readSheet('OBSERVASI_PASIEN')
              .filter((r) => String(r.Nama || r.nama || '').trim() !== '')
              .map((r, idx) => ({
                id: String(r.ID || r.id || `obs-xls-${Date.now()}-${idx}`),
                wbp_id: r['WBP ID'] ? String(r['WBP ID']) : undefined,
                kunjungan_id: r['Kunjungan ID'] ? String(r['Kunjungan ID']) : undefined,
                nama: String(r.Nama || r.nama || '').trim(),
                nik: String(r.NIK || r.nik || ''),
                kamar: String(r.Kamar || r.kamar || ''),
                tanggal_mulai: normalizeDateIndo(r['Tanggal Mulai'] || r.tanggal_mulai || ''),
                jam_mulai: normalizeObservasiJam(r['Jam Mulai'] || r.jam_mulai, false) || '00:00',
                alasan_observasi: String(r['Alasan Observasi'] || r.alasan_observasi || ''),
                diagnosa_awal: String(r['Diagnosa Awal'] || r.diagnosa_awal || ''),
                status: String(r.Status || r.status || '').toLowerCase() === 'selesai' ? 'selesai' : 'aktif',
                hasil_akhir: normalizeObservasiHasil(r['Hasil Akhir'] || r.hasil_akhir),
                catatan_akhir: r['Catatan Akhir'] ? String(r['Catatan Akhir']) : undefined,
                tanggal_selesai: r['Tanggal Selesai'] ? normalizeDateIndo(r['Tanggal Selesai']) : undefined,
                jam_selesai: r['Jam Selesai'] ? normalizeObservasiJam(r['Jam Selesai'], false) || undefined : undefined,
                petugas_mulai: r['Petugas Mulai'] ? String(r['Petugas Mulai']) : undefined,
                petugas_selesai: r['Petugas Selesai'] ? String(r['Petugas Selesai']) : undefined,
                dihapus: String(r.Dihapus || '').toLowerCase() === 'ya',
                dibuat_pada: String(r['Dibuat Pada'] || new Date().toISOString()),
                diubah_pada: r['Diubah Pada'] ? String(r['Diubah Pada']) : undefined,
              }))
          : undefined;

        const hasObsLogsSheet = Boolean(workbook.Sheets['CATATAN_OBSERVASI']);
        const observasi_logs = hasObsLogsSheet
          ? readSheet('CATATAN_OBSERVASI')
              .filter((r) => String(r['Observasi ID'] || r.observasi_id || '').trim() !== '')
              .map((r, idx) => {
                const id = String(r.ID || r.id || `obslog-xls-${Date.now()}-${idx}`);
                const legacyObatId = r['Obat ID'] || r.obat_id ? String(r['Obat ID'] || r.obat_id).trim() : undefined;
                const legacyJumlahRaw = r['Jumlah Obat'] ?? r.jumlah_obat;
                const legacyJumlah =
                  legacyJumlahRaw !== '' && legacyJumlahRaw !== undefined && Number.isFinite(Number(legacyJumlahRaw))
                    ? Number(legacyJumlahRaw)
                    : undefined;
                const legacySatuan = r['Satuan Obat'] || r.satuan_obat ? String(r['Satuan Obat'] || r.satuan_obat).trim() : undefined;
                const legacyAturan = r['Aturan Obat'] || r.aturan_obat ? String(r['Aturan Obat'] || r.aturan_obat).trim() : undefined;

                let parsedResepItems: unknown = r.resep_items;
                const rawJson = r['Resep Items JSON'] ?? r.resep_items_json;
                if (!parsedResepItems && typeof rawJson === 'string' && rawJson.trim()) {
                  try {
                    parsedResepItems = JSON.parse(rawJson.trim());
                  } catch {
                    parsedResepItems = undefined;
                  }
                }

                const sanitizedItems = sanitizeObservasiResepItems(parsedResepItems, {
                  id,
                  obat_id: legacyObatId,
                  jumlah_obat: legacyJumlah,
                  satuan_obat: legacySatuan,
                  aturan_obat: legacyAturan,
                });
                const firstItem = sanitizedItems[0];

                return {
                  id,
                  observasi_id: String(r['Observasi ID'] || r.observasi_id || '').trim(),
                  tanggal: normalizeDateIndo(r.Tanggal || r.tanggal || ''),
                  jam: normalizeObservasiJam(r.Jam || r.jam, false) || '00:00',
                  tekanan_darah: r['Tekanan Darah'] ? String(r['Tekanan Darah']) : undefined,
                  suhu: parseVitalNumber(r['Suhu (°C)'], { min: 30, max: 45, integer: false }),
                  nadi: parseVitalNumber(r['Nadi (x/mnt)'], { min: 20, max: 260, integer: true }),
                  pernapasan: parseVitalNumber(r['Pernapasan (x/mnt)'], { min: 5, max: 80, integer: true }),
                  spo2: parseVitalNumber(r['SpO2 (%)'], { min: 40, max: 100, integer: true }),
                  keluhan: r.Keluhan ? String(r.Keluhan) : undefined,
                  perkembangan: r.Perkembangan ? String(r.Perkembangan) : undefined,
                  resep_items: sanitizedItems.length > 0 ? sanitizedItems : undefined,
                  obat_id: firstItem?.obat_id || legacyObatId,
                  jumlah_obat: firstItem?.jumlah_diberikan ?? legacyJumlah,
                  satuan_obat:
                    firstItem?.satuan_pemberian || firstItem?.satuan_terkecil || firstItem?.satuan || legacySatuan,
                  aturan_obat: firstItem?.aturan_pakai || legacyAturan,
                  petugas: r.Petugas ? String(r.Petugas) : undefined,
                  dibuat_pada: String(r['Dibuat Pada'] || new Date().toISOString()),
                  diubah_pada: r['Diubah Pada'] ? String(r['Diubah Pada']) : undefined,
                };
              })
          : undefined;

  const hasRoomLogSheet = Boolean(workbook.Sheets['RIWAYAT_PINDAH_KAMAR']);
  const riwayat_pindah_kamar = hasRoomLogSheet
    ? readSheet('RIWAYAT_PINDAH_KAMAR')
        .filter((r) => String(r.ID || r.id || '').trim() !== '')
        .map((r) => ({
          id: String(r.ID || r.id).trim(),
          wbp_id: String(r['WBP ID'] || r.wbp_id || '').trim() || null,
          nama_wbp: String(r['Nama WBP'] || r.nama_wbp || '').trim(),
          nik: String(r.NIK || r.nik || '').trim(),
          blok_lama: String(r['Blok Lama'] || r.blok_lama || '').trim(),
          kamar_lama: String(r['Kamar Lama'] || r.kamar_lama || '').trim(),
          blok_baru: String(r['Blok Baru'] || r.blok_baru || '').trim(),
          kamar_baru: String(r['Kamar Baru'] || r.kamar_baru || '').trim(),
          sumber: String(r.Sumber || r.sumber || 'manual').trim(),
          catatan: String(r.Catatan || r.catatan || '').trim(),
          petugas: String(r.Petugas || r.petugas || 'kamtib').trim(),
          tanggal: normalizeDateIndo(r.Tanggal || r.tanggal || ''),
          jam: String(r.Jam || r.jam || '').trim(),
          waktu: String(r.Waktu || r.waktu || '').trim(),
        }))
    : undefined;

  const hasViolationSheet = Boolean(workbook.Sheets['PELANGGARAN_WBP']);
  const pelanggaran_wbp = hasViolationSheet
    ? readSheet('PELANGGARAN_WBP')
        .filter((r) => String(r.ID || r.id || '').trim() !== '' && String(r.Keterangan || r.keterangan || '').trim() !== '')
        .map((r) => ({
          id: String(r.ID || r.id).trim(),
          wbp_id: String(r['WBP ID'] || r.wbp_id || '').trim() || null,
          nama_wbp: String(r['Nama WBP'] || r.nama_wbp || '').trim(),
          nik: String(r.NIK || r.nik || '').trim(),
          tanggal: normalizeDateIndo(r.Tanggal || r.tanggal || ''),
          keterangan: String(r.Keterangan || r.keterangan || '').trim(),
          petugas: String(r.Petugas || r.petugas || 'kamtib').trim(),
          dibuat_pada: String(r['Dibuat Pada'] || r.dibuat_pada || new Date().toISOString()).trim(),
          diubah_pada: String(r['Diubah Pada'] || r.diubah_pada || '').trim(),
        }))
    : undefined;

  return {
    version: versionRow ? String(versionRow.Keterangan || '2.3') : '2.3',
    app_name: 'Klinik Pratama Lapas Kelas IIB Dompu',
    exported_at: timeRow ? String(timeRow.Keterangan || new Date().toISOString()) : new Date().toISOString(),
    wbp,
    kunjungan,
    referensi,
    penyakit,
    ...(master_obat !== undefined ? { master_obat } : {}),
    ...(resep_obat !== undefined ? { resep_obat } : {}),
    ...(stok_obat_mutasi !== undefined ? { stok_obat_mutasi } : {}),
    ...(observasi !== undefined ? { observasi } : {}),
    ...(observasi_logs !== undefined ? { observasi_logs } : {}),
    ...(riwayat_pindah_kamar !== undefined ? { riwayat_pindah_kamar } : {}),
    ...(pelanggaran_wbp !== undefined ? { pelanggaran_wbp } : {}),
    pengaturan,
    sidb_history,
    audit_logs,
    preferences: {
      theme: settingsMap.get('preferensi_tema') || 'light',
      ...(signatureDefaults ? { signature_defaults: signatureDefaults } : {}),
      ...(kamtibSignatureDefaults ? { kamtib_signature_defaults: kamtibSignatureDefaults } : {}),
      ...(laporanFields ? { laporan_fields: laporanFields } : {}),
    },
  };
}

export function parseComprehensiveExcelBackup(file: File): Promise<any> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary', cellDates: false, raw: false });
        resolve(parseComprehensiveExcelWorkbook(workbook));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (err) => reject(err);
    reader.readAsBinaryString(file);
  });
}

export function exportYearlyArchiveToExcel(archiveData: {
  year: number;
  exported_at?: string;
  kunjungan: any[];
  resep_obat: any[];
  stok_obat_mutasi: any[];
  master_obat?: any[];
}) {
  const wb = XLSX.utils.book_new();
  const safeStr = (v: any) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return s.length > 32000 ? s.slice(0, 32000) : s;
  };
  const obatMap = new Map<string, any>();
  (archiveData.master_obat || []).forEach((o: any) => obatMap.set(o.id, o));

  const summaryRows = [
    { Bagian: 'Tahun Arsip', Keterangan: String(archiveData.year), Jumlah: '' },
    { Bagian: 'Waktu Ekspor', Keterangan: archiveData.exported_at || new Date().toISOString(), Jumlah: '' },
    { Bagian: 'Kunjungan Medis', Keterangan: 'Total kunjungan pada tahun tersebut', Jumlah: archiveData.kunjungan.length },
    { Bagian: 'Resep Obat', Keterangan: 'Total baris resep terkait kunjungan tahun tersebut', Jumlah: archiveData.resep_obat.length },
    { Bagian: 'Mutasi Stok & Opname', Keterangan: 'Total catatan mutasi stok masuk, opname, dan pakai klinik', Jumlah: archiveData.stok_obat_mutasi.length },
    { Bagian: 'Master Obat Referensi', Keterangan: 'Referensi daftar obat saat paket arsip dibuat', Jumlah: archiveData.master_obat?.length || 0 },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'RINGKASAN_ARSIP');

  const kunjunganRows = archiveData.kunjungan.map((k, idx) => ({
    No: idx + 1,
    ID: safeStr(k.id),
    Tanggal: safeStr(k.tanggal),
    'Jam Kunjungan': normalizeJamKunjungan(k.jam_kunjungan),
    'WBP ID': safeStr(k.wbp_id),
    Nama: safeStr(k.nama),
    NIK: safeStr(k.nik),
    Kamar: safeStr(k.kamar),
    'Keluhan 1': safeStr(k.keluhan1),
    'Keluhan 2': safeStr(k.keluhan2),
    'Keluhan 3': safeStr(k.keluhan3),
    'Penyakit 1': safeStr(k.penyakit1),
    'Jenis 1': safeStr(k.jenis1),
    'Penyakit 2': safeStr(k.penyakit2),
    'Jenis 2': safeStr(k.jenis2),
    'Penyakit 3': safeStr(k.penyakit3),
    'Jenis 3': safeStr(k.jenis3),
    Terapi: safeStr(k.terapi),
    'Dokter Pemeriksa': safeStr(k.dokter_pemeriksa),
    Perawat: safeStr(k.perawat),
    Catatan: safeStr(k.catatan),
    Status: k.arsip ? 'Diarsipkan' : 'Aktif',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(kunjunganRows.length > 0 ? kunjunganRows : [{ Info: 'Tidak ada kunjungan tahun ini' }]),
    `KUNJUNGAN_${archiveData.year}`
  );

  const resepRows = archiveData.resep_obat.map((r, idx) => {
    const obat = obatMap.get(r.obat_id);
    return {
      No: idx + 1,
      ID: safeStr(r.id),
      'Kunjungan ID': safeStr(r.kunjungan_id),
      'Obat ID': safeStr(r.obat_id),
      'Nama Obat': obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '',
      'Jumlah per Minum': r.jumlah_per_minum ?? '',
      'Frekuensi per Hari': r.frekuensi_per_hari ?? '',
      'Lama (Hari)': r.lama_hari ?? '',
      'Jumlah Diberikan': Number(r.jumlah_diberikan ?? 1),
      Satuan: safeStr(r.satuan_pemberian || obat?.satuan_terkecil || ''),
      'Potong Stok': r.potong_stok === false ? 'Tidak' : 'Ya',
      'Aturan Pakai': safeStr(r.aturan_pakai),
      Catatan: safeStr(r.catatan),
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(resepRows.length > 0 ? resepRows : [{ Info: 'Tidak ada resep obat tahun ini' }]),
    `RESEP_OBAT_${archiveData.year}`
  );

  const mutasiRows = archiveData.stok_obat_mutasi.map((m, idx) => {
    const obat = obatMap.get(m.obat_id);
    return {
      No: idx + 1,
      ID: safeStr(m.id),
      'Obat ID': safeStr(m.obat_id),
      'Nama Obat': obat ? `${obat.nama} ${obat.kekuatan}`.trim() : '',
      Tipe: safeStr(m.tipe),
      'Jumlah Perubahan': Number(m.jumlah_perubahan ?? 0),
      'Saldo Sebelum': Number(m.saldo_sebelum ?? 0),
      'Saldo Sesudah': Number(m.saldo_sesudah ?? 0),
      Tanggal: safeStr(m.tanggal),
      Keterangan: safeStr(m.keterangan),
      Status: m.arsip ? 'Diarsipkan' : 'Aktif',
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(mutasiRows.length > 0 ? mutasiRows : [{ Info: 'Tidak ada mutasi stok tahun ini' }]),
    `MUTASI_STOK_${archiveData.year}`
  );

  if (archiveData.master_obat && archiveData.master_obat.length > 0) {
    const obatRows = archiveData.master_obat.map((o, idx) => ({
      No: idx + 1,
      ID: safeStr(o.id),
      'Nama Obat': safeStr(o.nama),
      'Kekuatan / Sediaan': safeStr(o.kekuatan),
      'Satuan Terkecil': safeStr(o.satuan_terkecil),
      'Isi Per Kotak': Number(o.isi_per_kotak ?? 1),
      'Isi Per Strip': Number(o.isi_per_strip ?? 0),
      'Stok Saat Ini': Number(o.stok_saat_ini ?? 0),
      'Stok Minimum': Number(o.stok_minimum ?? 10),
      'Mode Pemakaian': safeStr(o.mode_pemakaian || 'standar'),
      Aktif: o.aktif === false ? 'Nonaktif' : 'Aktif',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(obatRows), 'MASTER_OBAT');
  }

  XLSX.writeFile(wb, `ARSIP_TAHUN_${archiveData.year}_KLINIK_DOMPU.xlsx`);
}

export function exportObservasiPasienToExcel(obs: ObservasiItem, logs: ObservasiLogItem[]) {
  const wb = XLSX.utils.book_new();
  const sortedAsc = [...logs].sort(compareObservasiLogsAsc);

  const infoRows: any[][] = [
    ['LEMBAR PEMANTAUAN OBSERVASI PASIEN - KLINIK PRATAMA LAPAS KELAS IIB DOMPU'],
    [],
    ['Nama Pasien', obs.nama, 'NIK', obs.nik || '-'],
    ['Kamar / Sel', obs.kamar || '-', 'Status Observasi', getObservasiStatusLabel(obs)],
    [
      'Mulai Observasi',
      `${obs.tanggal_mulai} · ${obs.jam_mulai} WITA`,
      'Selesai Observasi',
      obs.status === 'selesai' && obs.tanggal_selesai
        ? `${obs.tanggal_selesai} · ${obs.jam_selesai || '-'} WITA`
        : 'Masih Aktif Dipantau',
    ],
    ['Durasi Pemantauan', formatObservasiDuration(obs), 'Petugas Mulai', obs.petugas_mulai || '-'],
    ['Alasan Observasi', obs.alasan_observasi || '-', 'Diagnosa Awal', obs.diagnosa_awal || '-'],
    ...(obs.status === 'selesai'
      ? [
          ['Hasil Akhir', obs.hasil_akhir || '-', 'Petugas Penutup', obs.petugas_selesai || '-'],
          ['Catatan Akhir', obs.catatan_akhir || '-', '', ''],
        ]
      : []),
    [],
    [
      'NO',
      'TANGGAL',
      'JAM (WITA)',
      'TTV',
      'KELUHAN PASIEN',
      'CATATAN PERKEMBANGAN / TINDAKAN',
      'PEMAKAIAN OBAT',
      'PETUGAS',
    ],
    ...(sortedAsc.length > 0
      ? (() => {
          const masterObatMap = store.getMasterObatMap();
          return sortedAsc.map((log, idx) => [
            idx + 1,
            log.tanggal,
            log.jam,
            formatObservasiTtvCell(log),
            log.keluhan || '-',
            log.perkembangan || '-',
            formatObservasiResepSummary(log, masterObatMap) || '-',
            log.petugas || '-',
          ]);
        })()
      : [['-', '-', '-', '—', 'Belum ada catatan pemantauan berkala', '-', '-', '-']]),
    [],
    ['', '', '', '', '', `Dompu, ${formatLongDateWita()}`],
    ['', '', '', '', '', 'Dokter / Petugas Perawatan Klinik Pratama'],
    [],
    [],
    ['', '', '', '', '', '(.......................................................)'],
  ];

  const ws = XLSX.utils.aoa_to_sheet(infoRows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 13 },
    { wch: 12 },
    { wch: 28 },
    { wch: 24 },
    { wch: 28 },
    { wch: 30 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Lembar Observasi');
  const safeName = (obs.nama || 'pasien')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
  XLSX.writeFile(wb, `LEMBAR_OBSERVASI_${safeName}_${getWitaTodayIso()}.xlsx`);
}

export function exportRekapObservasiToExcel(
  items: ObservasiItem[],
  allLogs: ObservasiLogItem[],
  filterLabel = 'Semua'
) {
  const wb = XLSX.utils.book_new();
  const logsByObsId = new Map<string, ObservasiLogItem[]>();
  allLogs.forEach((l) => {
    const arr = logsByObsId.get(l.observasi_id) || [];
    arr.push(l);
    logsByObsId.set(l.observasi_id, arr);
  });

  const summaryRows = items.map((obs, idx) => {
    const logs = (logsByObsId.get(obs.id) || []).sort(compareObservasiLogsDesc);
    const latest = logs[0];
    return {
      No: idx + 1,
      'Nama Pasien': obs.nama,
      NIK: obs.nik || '-',
      Kamar: obs.kamar || '-',
      'Status Observasi': getObservasiStatusLabel(obs),
      'Tanggal Mulai': obs.tanggal_mulai,
      'Jam Mulai (WITA)': obs.jam_mulai,
      'Tanggal Selesai': obs.tanggal_selesai || '-',
      'Jam Selesai (WITA)': obs.jam_selesai || '-',
      Durasi: formatObservasiDuration(obs),
      'Alasan Observasi': obs.alasan_observasi || '-',
      'Diagnosa Awal': obs.diagnosa_awal || '-',
      'Jumlah Catatan': logs.length,
      'TTV Terakhir': formatObservasiTtvCell(latest),
      'Hasil Akhir': obs.hasil_akhir || '-',
      'Catatan Akhir': obs.catatan_akhir || '-',
      'Petugas Mulai': obs.petugas_mulai || '-',
      'Petugas Selesai': obs.petugas_selesai || '-',
    };
  });

  const wsDaftar = XLSX.utils.json_to_sheet(
    summaryRows.length > 0
      ? summaryRows
      : [{ Info: `Tidak ada data observasi (${filterLabel})` }]
  );
  wsDaftar['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 18 },
    { wch: 12 },
    { wch: 18 },
    { wch: 13 },
    { wch: 14 },
    { wch: 13 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 22 },
    { wch: 12 },
    { wch: 28 },
    { wch: 14 },
    { wch: 24 },
    { wch: 18 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDaftar, 'DAFTAR_OBSERVASI');

  const obsById = new Map<string, ObservasiItem>(items.map((o) => [o.id, o]));
  const masterObatMap = store.getMasterObatMap();
  const detailLogs = allLogs
    .filter((l) => obsById.has(l.observasi_id))
    .sort(compareObservasiLogsDesc)
    .map((l, idx) => {
      const obs = obsById.get(l.observasi_id);
      return {
        No: idx + 1,
        'Nama Pasien': obs?.nama || '-',
        Kamar: obs?.kamar || '-',
        Status: obs ? getObservasiStatusLabel(obs) : '-',
        Tanggal: l.tanggal,
        'Jam (WITA)': l.jam,
        TTV: formatObservasiTtvCell(l),
        Keluhan: l.keluhan || '-',
        Perkembangan: l.perkembangan || '-',
        'Pemakaian Obat': formatObservasiResepSummary(l, masterObatMap) || '-',
        Petugas: l.petugas || '-',
      };
    });

  const wsLogs = XLSX.utils.json_to_sheet(
    detailLogs.length > 0 ? detailLogs : [{ Info: 'Belum ada log pemantauan berkala' }]
  );
  wsLogs['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 12 },
    { wch: 16 },
    { wch: 13 },
    { wch: 11 },
    { wch: 28 },
    { wch: 24 },
    { wch: 26 },
    { wch: 30 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, wsLogs, 'RIWAYAT_PEMANTAUAN');

  XLSX.writeFile(wb, `REKAP_OBSERVASI_KLINIK_DOMPU_${getWitaTodayIso()}.xlsx`);
}

export function parseFileInBrowser(file: File): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        // cellDates: false ensures date text strings like "01/10/2026" remain as string "01/10/2026" and are not flipped by US MM/DD/YYYY logic
        const workbook = XLSX.read(data, { type: 'binary', cellDates: false, raw: false });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const json = XLSX.utils.sheet_to_json(worksheet, { defval: '', raw: false });
        resolve(json);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (err) => reject(err);
    reader.readAsBinaryString(file);
  });
}
