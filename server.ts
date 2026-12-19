/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import * as dotenv from 'dotenv';
import { checkDatabaseHealth } from './src/db/index.ts';
import {
  isVialSuntikCandidate,
  resolveEffectiveVialMl,
  roundQty,
} from './src/lib/pharmacyVialUtils.ts';
import {
  OBSERVASI_HASIL_OPTIONS,
  getWitaDateIndo,
  hasObservasiLogContent,
  normalizeObservasiHasil,
  normalizeObservasiJam,
  normalizeObservasiResepItems,
  parseVitalNumber,
  sanitizeObservasiResepItems,
} from './src/lib/observasiUtils.ts';
import {
  normalizeBatchBpjsName,
  normalizeBatchConfigs,
} from './src/lib/batchBpjsUtils.ts';
import {
  getAllWbp,
  getAllKamtibWbp,
  getWbpByIdFromDb,
  upsertWbpSingle,
  upsertWbpBatch,
  deleteWbpById,
  clearAllWbpFromDb,
  getAllKunjungan,
  getKunjunganByIdFromDb,
  getActiveKunjungan,
  getArchiveYearSummary,
  archiveKunjunganByYear,
  restoreArchivedKunjunganByYear,
  getArchivedKunjunganByYear,
  getArchivedKunjunganForPatient,
  insertKunjungan,
  updateKunjunganById,
  insertKunjunganBatch,
  clearAllKunjunganFromDb,
  softDeleteKunjungan,
  restoreKunjunganById,
  permanentDeleteKunjunganById,
  getAllPenyakit,
  upsertPenyakit,
  getAllReferensi,
  upsertReferensi,
  deleteReferensiById,
  updateReferensiPenyakitCascade,
  getSetting,
  setSetting,
  getAuditLogs,
  addAuditLog,
  getSidbHistoryList,
  addSidbHistoryEntry,
  seedPenyakitIfEmpty,
  seedReferensiIfEmpty,
  seedWbpIfEmpty,
  seedKunjunganIfEmpty,
  seedMasterObatIfEmpty,
  getAllMasterObat,
  upsertMasterObat,
  deleteMasterObatById,
  getAllResepObat,
  getActiveResepObat,
  replaceResepForKunjungan,
  replaceReferensiBatch,
  replacePenyakitBatch,
  replaceMasterObatBatch,
  getStokMutasiList,
  clearStokMutasiFromDb,
  clearAllFarmasiFromDb,
  catatStokMasuk,
  catatPemakaianKlinik,
  simpanStokOpnameBatch,
  updateStokMinimumObat,
  batalStokMasukById,
  inferModePemakaian,
  restoreAllTables,
  getSharedSyncVersion,
  touchSharedSyncVersion,
  getAllObservasi,
  getAllObservasiLogs,
  upsertObservasiSingle,
  deleteObservasiById,
  upsertObservasiLogSingle,
  deleteObservasiLogById,
  ensureDatabaseSchema,
  migrateLegacy2026BatchesInDb,
  getAppUserByUsername,
  upsertAppUser,
  updateAppUserPassword,
  getAllRiwayatPindahKamar,
  getWbpByIds,
  updateWbpRoomsWithLogs,
  applyKamtibSidbUpdatesInDb,
  deleteFlaggedWbpByIds,
  insertRiwayatPindahKamarBatch,
  archiveWbpInDb,
  updateArchivedWbpNoteInDb,
  restoreArchivedWbpInDb,
  updateKamar11NoteInDb,
  getAllPelanggaranWbp,
  insertPelanggaranWbp,
  updatePelanggaranWbp,
  deletePelanggaranWbpById,
  restoreKamtibBackupInDb,
  type WbpInsert,
  type KunjunganInsert,
  type ReferensiInsert,
  type PenyakitInsert,
  type SidbHistoryInsert,
  type AuditLogInsert,
  type MasterObatInsert,
  type ResepObatInsert,
  type StokMutasiInsert,
  type ObservasiInsert,
  type ObservasiLogInsert,
  type KamtibSidbSafeUpdate,
  type RiwayatPindahKamarInsert,
  type PelanggaranWbpInsert,
} from './src/db/queries.ts';
import {
  constantTimeEquals,
  createSessionToken,
  hashPasswordScrypt,
  hashPasswordSha256,
  requireAuth,
  requireRole,
  verifyPasswordScrypt,
  type AppRole,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { normalizeSentenceDuration } from './src/lib/sentenceDurationUtils.ts';
import {
  determineBlokFromKamar,
  formatWitaLogTimestamp,
  normalizeRoomText,
  resolveBlokValue,
} from './src/lib/kamtibRoomUtils.ts';
import {
  INITIAL_KUNJUNGAN,
  INITIAL_MASTER_OBAT,
  INITIAL_PENGATURAN,
  INITIAL_PENYAKIT,
  INITIAL_REFERENSI,
  INITIAL_WBP,
} from './src/data/initialData.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);

// Built-in gzip compression for large JSON APIs and static text/JS/CSS responses
app.use((req, res, next) => {
  if (req.method === 'HEAD' || req.path === '/api/events') return next();
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(acceptEncoding)) return next();

  const chunks: Buffer[] = [];
  let buffering = true;

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  const isCompressible = () => {
    if (res.statusCode === 204 || res.statusCode === 304) return false;
    if (res.getHeader('Content-Encoding')) return false;
    const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
    if (!ct || ct.includes('text/event-stream')) return false;
    return (
      ct.includes('application/json') ||
      ct.includes('text/') ||
      ct.includes('javascript') ||
      ct.includes('xml') ||
      ct.includes('svg')
    );
  };

  const flushRaw = () => {
    buffering = false;
    for (const c of chunks) {
      origWrite(c);
    }
    chunks.length = 0;
  };

  (res as any).write = (chunk: any, encoding?: any, cb?: any) => {
    if (!buffering) {
      return origWrite(chunk, encoding, cb);
    }
    if (!isCompressible()) {
      flushRaw();
      return origWrite(chunk, encoding, cb);
    }
    if (chunk) {
      chunks.push(
        Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(chunk, typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
      );
    }
    if (typeof encoding === 'function') encoding();
    else if (typeof cb === 'function') cb();
    return true;
  };

  (res as any).end = (chunk?: any, encoding?: any, cb?: any) => {
    if (typeof chunk === 'function') {
      cb = chunk;
      chunk = undefined;
    } else if (typeof encoding === 'function') {
      cb = encoding;
      encoding = undefined;
    }

    if (!buffering) {
      return origEnd(chunk, encoding, cb);
    }
    buffering = false;

    if (chunk) {
      chunks.push(
        Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(chunk, typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
      );
    }

    if (chunks.length === 0) {
      return encoding ? origEnd(encoding, cb) : origEnd(cb);
    }

    const body = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    chunks.length = 0;

    if (!isCompressible() || body.length < 1024) {
      return encoding ? origEnd(body, encoding, cb) : origEnd(body, cb);
    }

    zlib.gzip(body, (err, compressed) => {
      if (res.headersSent || res.writableEnded || res.destroyed) {
        return;
      }
      if (err || !compressed || compressed.length >= body.length) {
        return origEnd(body, cb);
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      return origEnd(compressed, cb);
    });

    return res;
  };

  next();
});

app.use(express.json({ limit: '50mb' }));

// Prevent proxies / mobile browsers from caching live API responses
app.use('/api', (req, res, next) => {
  if (req.path !== '/events') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

// ============================================================================
// REAL-TIME MULTI-DEVICE BROADCAST (SSE + DB-SHARED VERSION)
// ============================================================================
let syncVersion = Date.now();
interface SseClientEntry {
  res: express.Response;
  role: AppRole;
}
const sseClients = new Set<SseClientEntry>();
const KAMTIB_SYNC_SCOPES = new Set(['wbp', 'sidb_history', 'kamar_log', 'pelanggaran_wbp', 'full_restore']);
const KAMTIB_ONLY_SCOPES = new Set(['pelanggaran_wbp']);

const SSE_KEEPALIVE_MS = 25000;
const SSE_MAX_LIFETIME_MS = 210000;

let kamtibStateCache: { version: number; json: string; etag: string } | null = null;
let klinikStateCache: { version: number; json: string; etag: string } | null = null;

async function broadcastSync(scope: string, sourceClientId?: string) {
  syncVersion = await touchSharedSyncVersion(scope);
  if (KAMTIB_SYNC_SCOPES.has(scope)) {
    kamtibStateCache = null;
  }
  if (!KAMTIB_ONLY_SCOPES.has(scope)) {
    klinikStateCache = null;
  }
  const payload = JSON.stringify({
    type: 'sync',
    version: syncVersion,
    scope,
    sourceClientId: sourceClientId || null,
    timestamp: new Date().toISOString(),
  });
  for (const client of sseClients) {
    if (client.res.writableEnded || client.res.destroyed) {
      sseClients.delete(client);
      continue;
    }
    if (client.role === 'kamtib' && !KAMTIB_SYNC_SCOPES.has(scope)) {
      continue;
    }
    if (client.role === 'klinik' && KAMTIB_ONLY_SCOPES.has(scope)) {
      continue;
    }
    try {
      client.res.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

app.get('/api/events', requireAuth, (req: AuthRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const clientEntry: SseClientEntry = {
    res,
    role: req.user?.role === 'kamtib' ? 'kamtib' : 'klinik',
  };
  sseClients.add(clientEntry);
  res.write(
    `data: ${JSON.stringify({ type: 'connected', version: syncVersion, timestamp: new Date().toISOString() })}\n\n`
  );

  let cleanedUp = false;
  let keepAlive: ReturnType<typeof setInterval> | null = null;
  let maxLifetimeTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (keepAlive) {
      clearInterval(keepAlive);
      keepAlive = null;
    }
    if (maxLifetimeTimer) {
      clearTimeout(maxLifetimeTimer);
      maxLifetimeTimer = null;
    }
    sseClients.delete(clientEntry);
  };

  keepAlive = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      cleanup();
      return;
    }
    try {
      res.write(`: ping\n\n`);
    } catch {
      cleanup();
    }
  }, SSE_KEEPALIVE_MS);

  // Gracefully recycle SSE stream before Cloud Run request timeout (300s) to prevent truncated response errors
  maxLifetimeTimer = setTimeout(() => {
    cleanup();
    if (!res.writableEnded && !res.destroyed) {
      try {
        res.write(`: reconnect\n\n`);
        res.end();
      } catch {
        // ignore
      }
    }
  }, SSE_MAX_LIFETIME_MS);

  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);
});

// ============================================================================
// DATA MAPPERS (DB <-> API/Frontend Canonical Shapes)
// ============================================================================
function mapWbpFromClient(w: any): WbpInsert {
  return {
    id: String(w.id),
    no: w.no !== undefined && w.no !== null ? Number(w.no) : null,
    nik: w.nik ?? '',
    noRegInstansi: w.no_reg_instansi ?? w.noRegInstansi ?? '',
    nama: String(w.nama || ''),
    jenisKelamin: w.jenis_kelamin ?? w.jenisKelamin ?? 'Laki-laki',
    tempatLahir: w.tempat_lahir ?? w.tempatLahir ?? '',
    tanggalLahir: w.tanggal_lahir ?? w.tanggalLahir ?? '',
    alamat: w.alamat ?? '',
    namaAyah: w.nama_ayah ?? w.namaAyah ?? '',
    namaIbu: w.nama_ibu ?? w.namaIbu ?? '',
    pekerjaan: w.pekerjaan ?? '',
    jenisKejahatan: w.jenis_kejahatan ?? w.jenisKejahatan ?? '',
    kategori: w.kategori ?? 'Narapidana',
    lamaPidana: normalizeSentenceDuration(w.lama_pidana ?? w.lamaPidana ?? ''),
    tanggalMasuk: w.tanggal_masuk ?? w.tanggalMasuk ?? '',
    tglEkspirasi: w.tgl_ekspirasi ?? w.tglEkspirasi ?? '',
    blok: resolveBlokValue(w.blok, normalizeRoomText(w.kamar ?? w.kamar_sidb ?? w.kamarSidb)),
    kamar: normalizeRoomText(w.kamar),
    kamarSidb: normalizeRoomText(w.kamar_sidb ?? w.kamarSidb ?? w.kamar),
    lokasiSel: w.lokasi_sel ?? w.lokasiSel ?? '',
    tglSuratPenahanan: w.tgl_surat_penahanan ?? w.tglSuratPenahanan ?? '',
    nomorSuratPenahanan: w.nomor_surat_penahanan ?? w.nomorSuratPenahanan ?? '',
    statusData: w.status_data ?? w.statusData ?? 'Aktif',
    batchBpjs: normalizeBatchBpjsName(w.batch_bpjs ?? w.batchBpjs),
    statusSkrining: w.status_skrining ?? w.statusSkrining ?? '',
    kendalaBpjs: w.kendala_bpjs ?? w.kendalaBpjs ?? '',
    dasarPbi: w.dasar_pbi ?? w.dasarPbi ?? '',
    catatanPenggabungan: w.catatan_penggabungan ?? w.catatanPenggabungan ?? '',
    perluDicek: Boolean(w.perlu_dicek ?? w.perluDicek ?? false),
    statusArsip: (w.status_arsip ?? w.statusArsip) === 'arsip' ? 'arsip' : 'aktif',
    alasanArsip: w.alasan_arsip ?? w.alasanArsip ?? '',
    tanggalArsip: w.tanggal_arsip ?? w.tanggalArsip ?? '',
    catatanArsip: w.catatan_arsip ?? w.catatanArsip ?? '',
    kamarSejak: w.kamar_sejak ?? w.kamarSejak ?? '',
    catatanKamar11: w.catatan_kamar_11 ?? w.catatanKamar11 ?? '',
    catatanKamar11Pada: w.catatan_kamar_11_pada ?? w.catatanKamar11Pada ?? '',
    catatanKamar11Oleh: w.catatan_kamar_11_oleh ?? w.catatanKamar11Oleh ?? '',
    sumberUpdate: w.sumber_update ?? w.sumberUpdate ?? '',
    terakhirDiperbarui: w.terakhir_diperbarui ?? w.terakhirDiperbarui ?? '',
    dibuatPada: w.dibuat_pada ?? w.dibuatPada ?? '',
  };
}

function mapWbpToClient(dw: any, idx: number) {
  return {
    id: dw.id,
    no: dw.no ?? idx + 1,
    nik: dw.nik || '',
    no_reg_instansi: dw.noRegInstansi || '',
    nama: dw.nama,
    jenis_kelamin: dw.jenisKelamin || 'Laki-laki',
    tempat_lahir: dw.tempatLahir || '',
    tanggal_lahir: dw.tanggalLahir || '',
    alamat: dw.alamat || '',
    nama_ayah: dw.namaAyah || '',
    nama_ibu: dw.namaIbu || '',
    pekerjaan: dw.pekerjaan || '',
    jenis_kejahatan: dw.jenisKejahatan || '',
    kategori: dw.kategori || 'Narapidana',
    lama_pidana: dw.lamaPidana || '',
    tanggal_masuk: dw.tanggalMasuk || '',
    tgl_ekspirasi: dw.tglEkspirasi || '',
    blok: dw.blok || determineBlokFromKamar(dw.kamar),
    kamar: normalizeRoomText(dw.kamar),
    kamar_sidb: normalizeRoomText(dw.kamarSidb || dw.kamar),
    lokasi_sel: dw.lokasiSel || '',
    tgl_surat_penahanan: dw.tglSuratPenahanan || '',
    nomor_surat_penahanan: dw.nomorSuratPenahanan || '',
    status_data: dw.statusData || 'Aktif',
    batch_bpjs: normalizeBatchBpjsName(dw.batchBpjs),
    status_skrining: dw.statusSkrining || '',
    kendala_bpjs: dw.kendalaBpjs || '',
    dasar_pbi: dw.dasarPbi || '',
    catatan_penggabungan: dw.catatanPenggabungan || '',
    perlu_dicek: Boolean(dw.perluDicek),
    status_arsip: dw.statusArsip === 'arsip' ? 'arsip' : 'aktif',
    alasan_arsip: dw.alasanArsip || '',
    tanggal_arsip: dw.tanggalArsip || '',
    catatan_arsip: dw.catatanArsip || '',
    kamar_sejak: dw.kamarSejak || '',
    sumber_update: dw.sumberUpdate || '',
    terakhir_diperbarui: dw.terakhirDiperbarui || '',
    dibuat_pada: dw.dibuatPada || (dw.createdAt ? new Date(dw.createdAt).toISOString() : ''),
  };
}

function mapKamtibWbpToClient(dw: any, idx: number) {
  const kamarNorm = normalizeRoomText(dw.kamar);
  const kamarSidbNorm = normalizeRoomText(dw.kamarSidb || dw.kamar);
  return {
    id: dw.id,
    no: dw.no ?? idx + 1,
    nik: dw.nik || '',
    no_reg_instansi: dw.noRegInstansi || '',
    nama: dw.nama,
    jenis_kelamin: dw.jenisKelamin || 'Laki-laki',
    tempat_lahir: dw.tempatLahir || '',
    tanggal_lahir: dw.tanggalLahir || '',
    alamat: dw.alamat || '',
    pekerjaan: dw.pekerjaan || '',
    jenis_kejahatan: dw.jenisKejahatan || '',
    kategori: dw.kategori || 'Narapidana',
    lama_pidana: dw.lamaPidana || '',
    tanggal_masuk: dw.tanggalMasuk || '',
    tgl_ekspirasi: dw.tglEkspirasi || '',
    blok: dw.blok || determineBlokFromKamar(kamarNorm),
    kamar: kamarNorm,
    kamar_sidb: kamarSidbNorm,
    lokasi_sel: dw.lokasiSel || '',
    status_data: dw.statusData || 'Aktif',
    perlu_dicek: Boolean(dw.perluDicek),
    status_arsip: dw.statusArsip === 'arsip' ? 'arsip' : 'aktif',
    alasan_arsip: dw.alasanArsip || '',
    tanggal_arsip: dw.tanggalArsip || '',
    catatan_arsip: dw.catatanArsip || '',
    kamar_sejak: dw.kamarSejak || '',
    catatan_kamar_11: dw.catatanKamar11 || '',
    catatan_kamar_11_pada: dw.catatanKamar11Pada || '',
    catatan_kamar_11_oleh: dw.catatanKamar11Oleh || '',
    sumber_update: dw.sumberUpdate || '',
    terakhir_diperbarui: dw.terakhirDiperbarui || '',
    dibuat_pada: dw.dibuatPada || (dw.createdAt ? new Date(dw.createdAt).toISOString() : ''),
  };
}

function mapRoomLogToClient(row: any) {
  return {
    id: row.id,
    wbp_id: row.wbpId || null,
    nama_wbp: row.namaWbp || '',
    nik: row.nik || '',
    blok_lama: row.blokLama || '',
    kamar_lama: normalizeRoomText(row.kamarLama),
    blok_baru: row.blokBaru || '',
    kamar_baru: normalizeRoomText(row.kamarBaru),
    sumber: row.sumber || 'manual',
    catatan: row.catatan || '',
    petugas: row.petugas || 'kamtib',
    tanggal: row.tanggal || '',
    jam: row.jam || '',
    waktu: row.waktu || (row.createdAt ? new Date(row.createdAt).toISOString() : ''),
  };
}

function mapViolationToClient(row: any) {
  return {
    id: row.id,
    wbp_id: row.wbpId || null,
    nama_wbp: row.namaWbp || '',
    nik: row.nik || '',
    tanggal: row.tanggal || '',
    keterangan: row.keterangan || '',
    petugas: row.petugas || 'kamtib',
    dibuat_pada: row.dibuatPada || (row.createdAt ? new Date(row.createdAt).toISOString() : ''),
    diubah_pada: row.diubahPada || '',
  };
}

function mapKunjunganFromClient(k: any): KunjunganInsert {
  const rawJam = k.jam_kunjungan ?? k.jamKunjungan;
  return {
    id: String(k.id),
    tanggal: String(k.tanggal || ''),
    jamKunjungan: typeof rawJam === 'string' && rawJam.trim() ? rawJam.trim() : null,
    wbpId: k.wbp_id ?? k.wbpId ?? null,
    nama: String(k.nama || ''),
    nik: k.nik ?? '',
    kamar: k.kamar ?? '',
    keluhan1: k.keluhan1 ?? '',
    keluhan2: k.keluhan2 ?? '',
    keluhan3: k.keluhan3 ?? '',
    penyakit1: k.penyakit1 ?? '',
    jenis1: k.jenis1 ?? '',
    penyakit2: k.penyakit2 ?? '',
    jenis2: k.jenis2 ?? '',
    penyakit3: k.penyakit3 ?? '',
    jenis3: k.jenis3 ?? '',
    terapi: k.terapi ?? '',
    dokterPemeriksa: k.dokter_pemeriksa ?? k.dokterPemeriksa ?? '',
    perawat: k.perawat ?? '',
    catatan: k.catatan ?? '',
    dihapus: Boolean(k.dihapus ?? false),
    arsip: Boolean(k.arsip ?? false),
    arsipTahun:
      k.arsip_tahun !== undefined && k.arsip_tahun !== null && k.arsip_tahun !== ''
        ? Number(k.arsip_tahun)
        : k.arsipTahun !== undefined && k.arsipTahun !== null && k.arsipTahun !== ''
        ? Number(k.arsipTahun)
        : null,
    dibuatPada: k.dibuat_pada ?? k.dibuatPada ?? new Date().toISOString(),
    diubahPada: k.diubah_pada ?? k.diubahPada ?? null,
  };
}

function mapKunjunganToClient(dk: any) {
  return {
    id: dk.id,
    tanggal: dk.tanggal,
    jam_kunjungan: dk.jamKunjungan || '',
    wbp_id: dk.wbpId || '',
    nama: dk.nama,
    nik: dk.nik || '',
    kamar: dk.kamar || '',
    keluhan1: dk.keluhan1 || '',
    keluhan2: dk.keluhan2 || '',
    keluhan3: dk.keluhan3 || '',
    penyakit1: dk.penyakit1 || '',
    jenis1: dk.jenis1 || undefined,
    penyakit2: dk.penyakit2 || '',
    jenis2: dk.jenis2 || undefined,
    penyakit3: dk.penyakit3 || '',
    jenis3: dk.jenis3 || undefined,
    terapi: dk.terapi || '',
    dokter_pemeriksa: dk.dokterPemeriksa || '',
    perawat: dk.perawat || '',
    catatan: dk.catatan || '',
    dihapus: Boolean(dk.dihapus),
    arsip: Boolean(dk.arsip),
    arsip_tahun: dk.arsipTahun ?? undefined,
    dibuat_pada: dk.dibuatPada || (dk.createdAt ? new Date(dk.createdAt).toISOString() : new Date().toISOString()),
    diubah_pada: dk.diubahPada || undefined,
  };
}

function mapReferensiFromClient(r: any): ReferensiInsert {
  return {
    id: String(r.id),
    keluhan: String(r.keluhan || ''),
    masukPenyakit: r.masuk_penyakit ?? r.masukPenyakit ?? '',
    kodeIcd10: r.kode_icd10 ?? r.kodeIcd10 ?? '',
    namaIcd10: r.nama_icd10 ?? r.namaIcd10 ?? '',
    jenis: r.jenis ?? 'Tidak Menular',
    catatan: r.catatan ?? '',
  };
}

function mapReferensiToClient(r: any) {
  return {
    id: r.id,
    keluhan: r.keluhan,
    masuk_penyakit: r.masukPenyakit || '',
    kode_icd10: r.kodeIcd10 || '',
    nama_icd10: r.namaIcd10 || '',
    jenis: r.jenis || 'Tidak Menular',
    catatan: r.catatan || '',
  };
}

function mapPenyakitFromClient(p: any, idx: number): PenyakitInsert {
  return {
    id: String(p.id),
    kategori: String(p.kategori || ''),
    penyakit: String(p.penyakit || ''),
    jenis: String(p.jenis || 'Tidak Menular'),
    urutan: p.urutan !== undefined ? Number(p.urutan) : idx + 1,
  };
}

function mapPenyakitToClient(p: any) {
  return {
    id: p.id,
    kategori: p.kategori,
    penyakit: p.penyakit,
    jenis: p.jenis,
    urutan: p.urutan,
  };
}

function mapSidbFromClient(h: any): SidbHistoryInsert {
  return {
    id: String(h.id),
    tanggal: String(h.tanggal || new Date().toISOString()),
    namaFile: String(h.nama_file ?? h.namaFile ?? ''),
    totalBaris: Number(h.total_baris ?? h.totalBaris ?? 0),
    wbpBaru: Number(h.wbp_baru ?? h.wbpBaru ?? 0),
    wbpDiperbarui: Number(h.wbp_diperbarui ?? h.wbpDiperbarui ?? 0),
    wbpDitandaiCek: Number(h.wbp_ditandai_cek ?? h.wbpDitandaiCek ?? 0),
  };
}

function mapSidbToClient(h: any) {
  return {
    id: h.id,
    tanggal: h.tanggal,
    nama_file: h.namaFile,
    total_baris: h.totalBaris ?? 0,
    wbp_baru: h.wbpBaru ?? 0,
    wbp_diperbarui: h.wbpDiperbarui ?? 0,
    wbp_ditandai_cek: h.wbpDitandaiCek ?? 0,
  };
}

function mapAuditToClient(a: any) {
  return {
    id: a.id,
    waktu: a.waktu,
    aksi: a.aksi,
    rincian: a.rincian,
    perangkat: a.perangkat || '',
  };
}

function normalizeModePemakaian(
  raw: unknown,
  nama: string,
  satuanTerkecil: string,
  kekuatan = ''
): 'standar' | 'tetes' | 'oles' | 'suntik' {
  const inferred = inferModePemakaian(nama, satuanTerkecil, kekuatan);
  if (raw === 'tetes' || raw === 'oles' || raw === 'suntik') return raw;
  if (raw === 'standar') {
    return isVialSuntikCandidate({ nama, kekuatan, satuanTerkecil, modePemakaian: raw })
      ? 'suntik'
      : 'standar';
  }
  return inferred;
}

function mapMasterObatFromClient(o: any): MasterObatInsert {
  const nama = String(o.nama || '');
  const kekuatan = String(o.kekuatan || '');
  const satuanTerkecil = String(o.satuan_terkecil ?? o.satuanTerkecil ?? 'tablet');
  const modePemakaian = normalizeModePemakaian(
    o.mode_pemakaian ?? o.modePemakaian,
    nama,
    satuanTerkecil,
    kekuatan
  );
  const rawVialMl = o.isi_per_vial_ml ?? o.isiPerVialMl;
  const parsedVialMl =
    rawVialMl !== undefined && rawVialMl !== null && rawVialMl !== ''
      ? Math.max(0, roundQty(Number(rawVialMl), 4))
      : 0;
  const effectiveVialMl =
    Number.isFinite(parsedVialMl) && parsedVialMl > 0
      ? parsedVialMl
      : resolveEffectiveVialMl({
          nama,
          kekuatan,
          satuanTerkecil,
          modePemakaian,
          isiPerVialMl: 0,
        });
  const mapped: MasterObatInsert = {
    id: String(o.id),
    nama,
    kekuatan,
    satuanTerkecil,
    isiPerKotak: Math.max(1, Math.round(Number(o.isi_per_kotak ?? o.isiPerKotak ?? 1))),
    isiPerStrip: Math.max(0, Math.round(Number(o.isi_per_strip ?? o.isiPerStrip ?? 0))),
    isiPerVialMl: effectiveVialMl,
    modePemakaian,
    aktif: o.aktif ?? true,
  };
  const rawStok = o.stok_saat_ini ?? o.stokSaatIni;
  if (rawStok !== undefined && rawStok !== null && rawStok !== '') {
    const parsed = roundQty(Number(rawStok), 6);
    if (Number.isFinite(parsed)) mapped.stokSaatIni = parsed;
  }
  const rawMin = o.stok_minimum ?? o.stokMinimum;
  if (rawMin !== undefined && rawMin !== null && rawMin !== '') {
    const parsedMin = Math.max(0, roundQty(Number(rawMin), 6));
    if (Number.isFinite(parsedMin)) mapped.stokMinimum = parsedMin;
  }
  return mapped;
}

function mapMasterObatToClient(o: any) {
  const satuanTerkecil = o.satuanTerkecil || 'tablet';
  const kekuatan = o.kekuatan || '';
  const nama = o.nama || '';
  const mode_pemakaian = normalizeModePemakaian(
    o.modePemakaian,
    nama,
    satuanTerkecil,
    kekuatan
  );
  const isi_per_vial_ml = resolveEffectiveVialMl({
    nama,
    kekuatan,
    satuanTerkecil,
    modePemakaian: mode_pemakaian,
    isiPerVialMl: o.isiPerVialMl ?? 0,
  });
  return {
    id: o.id,
    nama,
    kekuatan,
    satuan_terkecil: satuanTerkecil,
    isi_per_kotak: o.isiPerKotak ?? 1,
    isi_per_strip: o.isiPerStrip ?? 0,
    isi_per_vial_ml,
    stok_saat_ini: roundQty(o.stokSaatIni ?? 0, 6),
    stok_minimum: roundQty(o.stokMinimum ?? 10, 6),
    mode_pemakaian,
    aktif: o.aktif ?? true,
    dibuat_pada: o.createdAt ? new Date(o.createdAt).toISOString() : undefined,
  };
}

function normalizeMutasiTipe(raw: unknown): 'masuk' | 'opname' | 'pakai_klinik' {
  if (raw === 'opname') return 'opname';
  if (raw === 'pakai_klinik') return 'pakai_klinik';
  return 'masuk';
}

function mapStokMutasiFromClient(m: any): StokMutasiInsert {
  const rawArsipTahun = m.arsip_tahun ?? m.arsipTahun;
  const parsedArsipTahun =
    rawArsipTahun !== undefined && rawArsipTahun !== null && rawArsipTahun !== ''
      ? Number(rawArsipTahun)
      : null;
  return {
    id: String(m.id),
    obatId: String(m.obat_id ?? m.obatId ?? ''),
    tipe: normalizeMutasiTipe(m.tipe),
    jumlahPerubahan: roundQty(Number(m.jumlah_perubahan ?? m.jumlahPerubahan ?? 0), 6),
    saldoSebelum: roundQty(Number(m.saldo_sebelum ?? m.saldoSebelum ?? 0), 6),
    saldoSesudah: roundQty(Number(m.saldo_sesudah ?? m.saldoSesudah ?? 0), 6),
    tanggal: String(m.tanggal || ''),
    keterangan: m.keterangan ?? null,
    arsip: Boolean(m.arsip ?? false),
    arsipTahun: parsedArsipTahun && Number.isFinite(parsedArsipTahun) ? parsedArsipTahun : null,
  };
}

function mapStokMutasiToClient(m: any) {
  return {
    id: m.id,
    obat_id: m.obatId,
    tipe: normalizeMutasiTipe(m.tipe),
    jumlah_perubahan: roundQty(m.jumlahPerubahan ?? 0, 6),
    saldo_sebelum: roundQty(m.saldoSebelum ?? 0, 6),
    saldo_sesudah: roundQty(m.saldoSesudah ?? 0, 6),
    tanggal: m.tanggal,
    keterangan: m.keterangan || undefined,
    arsip: Boolean(m.arsip),
    arsip_tahun: m.arsipTahun ?? undefined,
    dibuat_pada: m.createdAt ? new Date(m.createdAt).toISOString() : undefined,
  };
}

function mapResepObatFromClient(r: any, kunjunganIdOverride?: string): ResepObatInsert {
  const rawSatuanPemberian = r.satuan_pemberian ?? r.satuanPemberian;
  const rawPotongStok = r.potong_stok ?? r.potongStok;
  const rawJumlah = Number(r.jumlah_diberikan ?? r.jumlahDiberikan ?? 1);
  const safeJumlah = Number.isFinite(rawJumlah) && rawJumlah > 0 ? roundQty(rawJumlah, 4) : 1;
  return {
    id: String(r.id),
    kunjunganId: String(kunjunganIdOverride ?? r.kunjungan_id ?? r.kunjunganId ?? ''),
    obatId: String(r.obat_id ?? r.obatId ?? ''),
    jumlahPerMinum:
      r.jumlah_per_minum !== undefined && r.jumlah_per_minum !== null && r.jumlah_per_minum !== ''
        ? String(r.jumlah_per_minum)
        : null,
    frekuensiPerHari:
      r.frekuensi_per_hari !== undefined && r.frekuensi_per_hari !== null && r.frekuensi_per_hari !== ''
        ? Number(r.frekuensi_per_hari)
        : null,
    lamaHari:
      r.lama_hari !== undefined && r.lama_hari !== null && r.lama_hari !== ''
        ? Number(r.lama_hari)
        : null,
    jumlahDiberikan: safeJumlah,
    satuanPemberian:
      typeof rawSatuanPemberian === 'string' && rawSatuanPemberian.trim()
        ? rawSatuanPemberian.trim()
        : null,
    potongStok: rawPotongStok === undefined || rawPotongStok === null ? true : Boolean(rawPotongStok),
    aturanPakai: r.aturan_pakai ?? r.aturanPakai ?? null,
    catatan: r.catatan ?? null,
  };
}

function mapResepObatToClient(r: any) {
  const numMinum = r.jumlahPerMinum !== null && r.jumlahPerMinum !== undefined && r.jumlahPerMinum !== ''
    ? Number(r.jumlahPerMinum)
    : undefined;
  return {
    id: r.id,
    kunjungan_id: r.kunjunganId,
    obat_id: r.obatId,
    jumlah_per_minum: numMinum !== undefined && !isNaN(numMinum) ? numMinum : undefined,
    frekuensi_per_hari: r.frekuensiPerHari ?? undefined,
    lama_hari: r.lamaHari ?? undefined,
    jumlah_diberikan: r.jumlahDiberikan,
    satuan_pemberian: r.satuanPemberian || undefined,
    potong_stok: r.potongStok !== false,
    aturan_pakai: r.aturanPakai || undefined,
    catatan: r.catatan || undefined,
  };
}

function mapObservasiFromClient(o: any): ObservasiInsert {
  const status = o.status === 'selesai' ? 'selesai' : 'aktif';
  const rawHasil = normalizeObservasiHasil(o.hasil_akhir ?? o.hasilAkhir);
  return {
    id: String(o.id),
    wbpId: o.wbp_id ?? o.wbpId ? String(o.wbp_id ?? o.wbpId) : null,
    kunjunganId: o.kunjungan_id ?? o.kunjunganId ? String(o.kunjungan_id ?? o.kunjunganId) : null,
    nama: String(o.nama || '').trim(),
    nik: o.nik ? String(o.nik).trim() : '',
    kamar: o.kamar ? String(o.kamar).trim() : '',
    tanggalMulai: String(o.tanggal_mulai ?? o.tanggalMulai ?? getWitaDateIndo()),
    jamMulai: normalizeObservasiJam(o.jam_mulai ?? o.jamMulai, true),
    alasanObservasi: String(o.alasan_observasi ?? o.alasanObservasi ?? '').trim(),
    diagnosaAwal: o.diagnosa_awal ?? o.diagnosaAwal ? String(o.diagnosa_awal ?? o.diagnosaAwal).trim() : '',
    status,
    hasilAkhir: status === 'selesai' ? rawHasil ?? null : null,
    catatanAkhir: o.catatan_akhir ?? o.catatanAkhir ? String(o.catatan_akhir ?? o.catatanAkhir).trim() : null,
    tanggalSelesai:
      status === 'selesai' && (o.tanggal_selesai ?? o.tanggalSelesai)
        ? String(o.tanggal_selesai ?? o.tanggalSelesai)
        : null,
    jamSelesai:
      status === 'selesai' && (o.jam_selesai ?? o.jamSelesai)
        ? normalizeObservasiJam(o.jam_selesai ?? o.jamSelesai, false) || null
        : null,
    petugasMulai: o.petugas_mulai ?? o.petugasMulai ? String(o.petugas_mulai ?? o.petugasMulai).trim() : '',
    petugasSelesai:
      o.petugas_selesai ?? o.petugasSelesai ? String(o.petugas_selesai ?? o.petugasSelesai).trim() : null,
    dihapus: Boolean(o.dihapus ?? false),
    dibuatPada: String(o.dibuat_pada ?? o.dibuatPada ?? new Date().toISOString()),
    diubahPada: o.diubah_pada ?? o.diubahPada ? String(o.diubah_pada ?? o.diubahPada) : null,
  };
}

function mapObservasiToClient(o: any) {
  const status = o.status === 'selesai' ? 'selesai' : 'aktif';
  return {
    id: o.id,
    wbp_id: o.wbpId || undefined,
    kunjungan_id: o.kunjunganId || undefined,
    nama: o.nama || '',
    nik: o.nik || '',
    kamar: o.kamar || '',
    tanggal_mulai: o.tanggalMulai || '',
    jam_mulai: o.jamMulai || '',
    alasan_observasi: o.alasanObservasi || '',
    diagnosa_awal: o.diagnosaAwal || '',
    status,
    hasil_akhir: normalizeObservasiHasil(o.hasilAkhir),
    catatan_akhir: o.catatanAkhir || undefined,
    tanggal_selesai: o.tanggalSelesai || undefined,
    jam_selesai: o.jamSelesai || undefined,
    petugas_mulai: o.petugasMulai || '',
    petugas_selesai: o.petugasSelesai || undefined,
    dihapus: Boolean(o.dihapus),
    dibuat_pada: o.dibuatPada || (o.createdAt ? new Date(o.createdAt).toISOString() : new Date().toISOString()),
    diubah_pada: o.diubahPada || undefined,
  };
}

function mapObservasiLogFromClient(l: any, observasiIdOverride?: string): ObservasiLogInsert {
  const td = typeof (l.tekanan_darah ?? l.tekananDarah) === 'string'
    ? String(l.tekanan_darah ?? l.tekananDarah).trim()
    : '';
  const suhu = parseVitalNumber(l.suhu, { min: 30, max: 45, integer: false });
  const nadi = parseVitalNumber(l.nadi, { min: 20, max: 260, integer: true });
  const pernapasan = parseVitalNumber(l.pernapasan, { min: 5, max: 80, integer: true });
  const spo2 = parseVitalNumber(l.spo2, { min: 40, max: 100, integer: true });
  const keluhan = typeof l.keluhan === 'string' ? l.keluhan.trim() : '';
  const perkembangan = typeof l.perkembangan === 'string' ? l.perkembangan.trim() : '';

  const logId = String(l.id);
  const sanitizedItems = sanitizeObservasiResepItems(l.resep_items ?? l.resepItems, {
    id: logId,
    obat_id: l.obat_id ?? l.obatId,
    jumlah_obat: l.jumlah_obat ?? l.jumlahObat,
    satuan_obat: l.satuan_obat ?? l.satuanObat,
    aturan_obat: l.aturan_obat ?? l.aturanObat,
  }).map((item, idx) => ({
    ...item,
    id: item.id || `obsresep-${logId}-${idx}`,
    kunjungan_id: logId,
  }));

  const firstItem = sanitizedItems[0];
  const legacySatuan = firstItem
    ? firstItem.satuan_pemberian || firstItem.satuan_terkecil || firstItem.satuan || null
    : null;

  return {
    id: logId,
    observasiId: String(observasiIdOverride ?? l.observasi_id ?? l.observasiId ?? ''),
    tanggal: String(l.tanggal || getWitaDateIndo()),
    jam: normalizeObservasiJam(l.jam, true),
    tekananDarah: td || null,
    suhu: suhu ?? null,
    nadi: nadi ?? null,
    pernapasan: pernapasan ?? null,
    spo2: spo2 ?? null,
    keluhan: keluhan || null,
    perkembangan: perkembangan || null,
    obatId: firstItem ? firstItem.obat_id : null,
    jumlahObat: firstItem ? firstItem.jumlah_diberikan : null,
    satuanObat: firstItem ? legacySatuan : null,
    aturanObat: firstItem?.aturan_pakai || null,
    resepItems: sanitizedItems.length > 0 ? sanitizedItems : null,
    petugas: typeof l.petugas === 'string' && l.petugas.trim() ? l.petugas.trim() : null,
    dibuatPada: String(l.dibuat_pada ?? l.dibuatPada ?? new Date().toISOString()),
    diubahPada: l.diubah_pada ?? l.diubahPada ? String(l.diubah_pada ?? l.diubahPada) : null,
  };
}

function mapObservasiLogToClient(l: any) {
  const legacyObatId = l.obatId || undefined;
  const legacyJumlah =
    l.jumlahObat !== null && l.jumlahObat !== undefined ? Number(l.jumlahObat) : undefined;
  const legacySatuan = l.satuanObat || undefined;
  const legacyAturan = l.aturanObat || undefined;
  const normalizedItems = normalizeObservasiResepItems({
    id: l.id,
    obat_id: legacyObatId,
    jumlah_obat: legacyJumlah,
    satuan_obat: legacySatuan,
    aturan_obat: legacyAturan,
    resep_items: Array.isArray(l.resepItems) ? l.resepItems : undefined,
  });

  return {
    id: l.id,
    observasi_id: l.observasiId,
    tanggal: l.tanggal || '',
    jam: l.jam || '',
    tekanan_darah: l.tekananDarah || undefined,
    suhu: l.suhu !== null && l.suhu !== undefined ? Number(l.suhu) : undefined,
    nadi: l.nadi !== null && l.nadi !== undefined ? Number(l.nadi) : undefined,
    pernapasan: l.pernapasan !== null && l.pernapasan !== undefined ? Number(l.pernapasan) : undefined,
    spo2: l.spo2 !== null && l.spo2 !== undefined ? Number(l.spo2) : undefined,
    keluhan: l.keluhan || undefined,
    perkembangan: l.perkembangan || undefined,
    obat_id: legacyObatId,
    jumlah_obat: legacyJumlah,
    satuan_obat: legacySatuan,
    aturan_obat: legacyAturan,
    resep_items: normalizedItems.length > 0 ? normalizedItems : undefined,
    petugas: l.petugas || undefined,
    dibuat_pada: l.dibuatPada || (l.createdAt ? new Date(l.createdAt).toISOString() : new Date().toISOString()),
    diubah_pada: l.diubahPada || undefined,
  };
}

// ============================================================================
// INITIAL SEEDING (ONLY ONCE ON FRESH DB, LAZY ON REQUEST)
// ============================================================================
let seedCompleted = false;
let seedInFlight: Promise<void> | null = null;

async function runSeedOnce() {
  await ensureDatabaseSchema();
  const [seededFlag, existingSettings] = await Promise.all([
    getSetting('seeded_v1'),
    getSetting('app_settings'),
  ]);

  if (seededFlag) {
    if (!existingSettings) {
      await setSetting('app_settings', INITIAL_PENGATURAN);
    } else {
      await migrateLegacy2026BatchesInDb();
    }
    syncVersion = await getSharedSyncVersion();
    seedCompleted = true;
    return;
  }

  await Promise.all([
    seedPenyakitIfEmpty(INITIAL_PENYAKIT.map((p, idx) => mapPenyakitFromClient(p, idx))),
    seedReferensiIfEmpty(INITIAL_REFERENSI.map(mapReferensiFromClient)),
    seedMasterObatIfEmpty(INITIAL_MASTER_OBAT.map(mapMasterObatFromClient)),
  ]);
  await seedWbpIfEmpty(INITIAL_WBP.map(mapWbpFromClient));
  await seedKunjunganIfEmpty(INITIAL_KUNJUNGAN.map(mapKunjunganFromClient));
  if (!existingSettings) {
    await setSetting('app_settings', INITIAL_PENGATURAN);
  } else {
    await migrateLegacy2026BatchesInDb();
  }
  await setSetting('seeded_v1', true);

  if (process.env.KAMTIB_INITIAL_PASSWORD && process.env.KAMTIB_INITIAL_PASSWORD.trim().length >= 6) {
    const existingKamtib = await getAppUserByUsername('kamtib');
    if (!existingKamtib) {
      await upsertAppUser({
        username: 'kamtib',
        role: 'kamtib',
        displayName: 'Petugas Kamtib',
        passwordHash: hashPasswordScrypt(process.env.KAMTIB_INITIAL_PASSWORD.trim()),
        active: true,
      });
    }
  }

  syncVersion = await getSharedSyncVersion();
  seedCompleted = true;
}

async function ensureSeeded() {
  if (seedCompleted) return;
  if (!seedInFlight) {
    seedInFlight = runSeedOnce().finally(() => {
      seedInFlight = null;
    });
  }
  await seedInFlight;
}

async function buildFullSnapshot(options?: { includeArchived?: boolean; unlimited?: boolean }) {
  const includeArchived = Boolean(options?.includeArchived);
  const unlimited = Boolean(options?.unlimited);
  await ensureSeeded();
  const appSettings = await getSetting('app_settings');
  const sharedVersion = await getSharedSyncVersion();
  const [
    wbpRows,
    kunjunganRows,
    referensiRows,
    penyakitRows,
    sidbRows,
    auditRows,
    obatRows,
    resepRows,
    stokMutasiRows,
    observasiRows,
    observasiLogRows,
    archiveYears,
  ] = await Promise.all([
    getAllWbp(),
    includeArchived ? getAllKunjungan() : getActiveKunjungan(),
    getAllReferensi(),
    getAllPenyakit(),
    getSidbHistoryList(),
    getAuditLogs(unlimited ? null : 500),
    getAllMasterObat(),
    includeArchived ? getAllResepObat() : getActiveResepObat(),
    getStokMutasiList(unlimited ? null : 500, { includeArchived }),
    getAllObservasi(),
    getAllObservasiLogs(),
    getArchiveYearSummary(),
  ]);

  syncVersion = sharedVersion;

  const mergedSettings =
    appSettings && typeof appSettings === 'object'
      ? { ...INITIAL_PENGATURAN, ...appSettings }
      : { ...INITIAL_PENGATURAN };
  const safePengaturan = sanitizeAppSettings(mergedSettings);

  return {
    version: sharedVersion,
    wbp: wbpRows.map(mapWbpToClient),
    kunjungan: kunjunganRows.map(mapKunjunganToClient),
    referensi: referensiRows.map(mapReferensiToClient),
    penyakit: penyakitRows.map(mapPenyakitToClient),
    pengaturan: safePengaturan,
    sidb_history: sidbRows.map(mapSidbToClient),
    audit_logs: auditRows.map(mapAuditToClient),
    master_obat: obatRows.map(mapMasterObatToClient),
    resep_obat: resepRows.map(mapResepObatToClient),
    stok_obat_mutasi: stokMutasiRows.map(mapStokMutasiToClient),
    observasi: observasiRows.map(mapObservasiToClient),
    observasi_logs: observasiLogRows.map(mapObservasiLogToClient),
    archive_years: archiveYears,
  };
}

function sanitizeAppSettings(raw: any) {
  const merged = raw && typeof raw === 'object' ? { ...INITIAL_PENGATURAN, ...raw } : { ...INITIAL_PENGATURAN };
  const { password_hash: _hiddenHash, ...safe } = merged as any;
  safe.batches = normalizeBatchConfigs(safe.batches);
  return safe;
}

// ============================================================================
// HEALTH, VERSION & FULL SNAPSHOT ENDPOINTS
// ============================================================================
app.get('/api/health', async (_req, res) => {
  try {
    const dbHealth = await checkDatabaseHealth();
    const version =
      dbHealth.mode === 'memory' || dbHealth.connected
        ? await getSharedSyncVersion()
        : syncVersion;
    res.status(dbHealth.mode === 'cloudsql' && !dbHealth.connected ? 503 : 200).json({
      ok: dbHealth.mode === 'memory' || dbHealth.connected,
      database: dbHealth.mode,
      connected: dbHealth.connected,
      version,
      timestamp: new Date().toISOString(),
      ...(dbHealth.error ? { error: dbHealth.error } : {}),
    });
  } catch (err: any) {
    res.status(503).json({
      ok: false,
      database: 'cloudsql',
      connected: false,
      version: syncVersion,
      timestamp: new Date().toISOString(),
      error: err?.message || 'Health check failed',
    });
  }
});

// ============================================================================
// AUTHENTICATION ENDPOINTS
// ============================================================================
const loginAttemptsByIp = new Map<string, { count: number; lockedUntil: number }>();

app.post('/api/auth/login', async (req, res) => {
  try {
    await ensureSeeded();
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    const record = loginAttemptsByIp.get(ip) || { count: 0, lockedUntil: 0 };

    if (record.lockedUntil > now) {
      const remainingSec = Math.ceil((record.lockedUntil - now) / 1000);
      return res.status(429).json({
        error: `Terlalu banyak percobaan gagal. Silakan tunggu ${remainingSec} detik sebelum mencoba kembali.`,
      });
    }

    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    const rememberMe = Boolean(req.body?.rememberMe);

    if (!username || !password) {
      return res.status(400).json({ error: 'Username dan password wajib diisi.' });
    }

    let matchedRole: AppRole | null = null;
    let displayName = username;

    // 1. Check role-isolated app_users table first (kamtib or other registered accounts)
    const appUser = await getAppUserByUsername(username);
    if (appUser && appUser.active) {
      const isValidScrypt = verifyPasswordScrypt(password, appUser.passwordHash);
      if (isValidScrypt) {
        matchedRole = appUser.role === 'kamtib' ? 'kamtib' : 'klinik';
        displayName = appUser.displayName || appUser.username;
      }
    } else if (username === 'klinik') {
      // 2. Preserve legacy Klinik account stored in pengaturan_app
      const storedSettings = (await getSetting('app_settings')) as Record<string, any> | null;
      const expectedHash =
        typeof storedSettings?.password_hash === 'string' && storedSettings.password_hash.length === 64
          ? storedSettings.password_hash
          : INITIAL_PENGATURAN.password_hash;

      if (constantTimeEquals(hashPasswordSha256(password), expectedHash)) {
        matchedRole = 'klinik';
        displayName = 'Petugas Klinik';
      }
    }

    if (!matchedRole) {
      const nextCount = record.count + 1;
      const lockedUntil = nextCount >= 5 ? now + 60 * 1000 : 0;
      loginAttemptsByIp.set(ip, { count: nextCount, lockedUntil });
      if (lockedUntil > now) {
        return res.status(429).json({
          error: 'Salah password 5 kali berturut-turut. Akses ditahan selama 1 menit demi keamanan.',
        });
      }
      return res.status(401).json({ error: 'Kombinasi username atau password tidak sesuai.' });
    }

    loginAttemptsByIp.delete(ip);
    const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const { token, expiresAt } = await createSessionToken(username, ttlMs, matchedRole);

    res.json({
      success: true,
      username,
      role: matchedRole,
      displayName,
      token,
      expiresAt,
      rememberMe,
    });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal memproses login' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({
    username: req.user!.sub,
    role: req.user!.role,
  });
});

app.post('/api/auth/password', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

    if (!currentPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'Kata sandi baru minimal harus 6 karakter.' });
    }

    const storedSettings = ((await getSetting('app_settings')) as Record<string, any> | null) || {
      ...INITIAL_PENGATURAN,
    };
    const expectedHash =
      typeof storedSettings.password_hash === 'string' && storedSettings.password_hash.length === 64
        ? storedSettings.password_hash
        : INITIAL_PENGATURAN.password_hash;

    if (!constantTimeEquals(hashPasswordSha256(currentPassword), expectedHash)) {
      return res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
    }

    const nextHash = hashPasswordSha256(newPassword);
    await setSetting('app_settings', {
      ...INITIAL_PENGATURAN,
      ...storedSettings,
      password_hash: nextHash,
    });
    await broadcastSync('pengaturan', clientId);

    res.json({ success: true, message: 'Kata sandi berhasil diperbarui!' });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal mengubah kata sandi' });
  }
});

// ============================================================================
// KAMTIB PORTAL ENDPOINTS (ROLE-ISOLATED: role === 'kamtib')
// ============================================================================
app.get('/api/kamtib/state', requireAuth, requireRole('kamtib'), async (req, res) => {
  try {
    await ensureSeeded();
    const sharedVersion = await getSharedSyncVersion();
    syncVersion = sharedVersion;
    const etag = `W/"kamtib-${sharedVersion}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, no-cache');

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    if (kamtibStateCache && kamtibStateCache.version === sharedVersion) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(kamtibStateCache.json);
    }

    const [wbpRows, sidbRows, roomLogRows, violationRows] = await Promise.all([
      getAllKamtibWbp(),
      getSidbHistoryList(),
      getAllRiwayatPindahKamar(2000),
      getAllPelanggaranWbp(2000),
    ]);
    const payloadJson = JSON.stringify({
      version: sharedVersion,
      wbp: wbpRows.map(mapKamtibWbpToClient),
      sidb_history: sidbRows.map(mapSidbToClient),
      room_logs: roomLogRows.map(mapRoomLogToClient),
      violations: violationRows.map(mapViolationToClient),
    });
    kamtibStateCache = { version: sharedVersion, json: payloadJson, etag };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(payloadJson);
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal memuat data Kamtib' });
  }
});

app.get('/api/kamtib/room-logs', requireAuth, requireRole('kamtib'), async (_req, res) => {
  try {
    await ensureSeeded();
    const rows = await getAllRiwayatPindahKamar(2000);
    res.json(rows.map(mapRoomLogToClient));
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal memuat riwayat pindah kamar' });
  }
});

app.post('/api/kamtib/move-room', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const wbpId = typeof req.body?.wbpId === 'string' ? req.body.wbpId.trim() : '';
    const kamarBaru = normalizeRoomText(req.body?.kamarBaru);
    const blokBaru = resolveBlokValue(req.body?.blokBaru, kamarBaru);
    const catatan = typeof req.body?.catatan === 'string' ? req.body.catatan.trim().slice(0, 300) : '';

    if (!wbpId || !kamarBaru) {
      return res.status(400).json({ error: 'WBP dan kamar tujuan wajib diisi.' });
    }

    const existingList = await getWbpByIds([wbpId]);
    const existing = existingList[0];
    if (!existing) {
      return res.status(404).json({ error: 'Data WBP tidak ditemukan.' });
    }

    const kamarLama = normalizeRoomText(existing.kamar || existing.kamarSidb);
    const blokLama = (existing.blok || determineBlokFromKamar(kamarLama) || '').trim();
    if (kamarLama === kamarBaru && blokLama.toLowerCase() === blokBaru.toLowerCase()) {
      return res.status(400).json({ error: 'Kamar dan blok tujuan sama dengan lokasi saat ini.' });
    }

    const ts = formatWitaLogTimestamp(new Date());
    const logEntry: RiwayatPindahKamarInsert = {
      id: `rmv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      wbpId: existing.id,
      namaWbp: existing.nama,
      nik: existing.nik || '',
      blokLama,
      kamarLama,
      blokBaru,
      kamarBaru,
      sumber: 'manual',
      catatan,
      petugas: req.user?.sub || 'kamtib',
      tanggal: ts.tanggal,
      jam: ts.jam,
      waktu: ts.waktu,
    };

    const updatedRows = await updateWbpRoomsWithLogs({
      updates: [
        {
          id: existing.id,
          blok: blokBaru,
          kamar: kamarBaru,
          kamarSidb: kamarBaru,
          kamarSejak: ts.waktu,
          resetCatatanKamar11: kamarLama === '11' && kamarBaru !== '11',
          sumberUpdate: 'Kamtib Manual',
          terakhirDiperbarui: ts.waktu,
        },
      ],
      logs: [logEntry],
    });

    await broadcastSync('wbp', clientId);
    res.json({
      success: true,
      wbp: updatedRows[0] ? mapKamtibWbpToClient(updatedRows[0], 0) : null,
      log: mapRoomLogToClient(logEntry),
    });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal memindahkan kamar WBP' });
  }
});

app.post('/api/kamtib/move-room/bulk', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const rawIds = Array.isArray(req.body?.wbpIds) ? req.body.wbpIds : [];
    const wbpIds: string[] = Array.from(
      new Set<string>(rawIds.map((id: any) => String(id || '').trim()).filter(Boolean))
    );
    const kamarBaru = normalizeRoomText(req.body?.kamarBaru);
    const blokBaru = resolveBlokValue(req.body?.blokBaru, kamarBaru);
    const catatan = typeof req.body?.catatan === 'string' ? req.body.catatan.trim().slice(0, 300) : '';

    if (wbpIds.length === 0 || !kamarBaru) {
      return res.status(400).json({ error: 'Pilih minimal 1 WBP dan isi kamar tujuan.' });
    }
    if (wbpIds.length > 500) {
      return res.status(400).json({ error: 'Maksimal 500 WBP per sekali pindah massal.' });
    }

    const existingList = await getWbpByIds(wbpIds);
    const ts = formatWitaLogTimestamp(new Date());
    const updates: {
      id: string;
      blok: string;
      kamar: string;
      kamarSidb: string;
      kamarSejak: string;
      resetCatatanKamar11?: boolean;
      sumberUpdate: string;
      terakhirDiperbarui: string;
    }[] = [];
    const logs: RiwayatPindahKamarInsert[] = [];

    for (let i = 0; i < existingList.length; i++) {
      const existing = existingList[i];
      const kamarLama = normalizeRoomText(existing.kamar || existing.kamarSidb);
      const blokLama = (existing.blok || determineBlokFromKamar(kamarLama) || '').trim();
      if (kamarLama === kamarBaru && blokLama.toLowerCase() === blokBaru.toLowerCase()) {
        continue;
      }
      updates.push({
        id: existing.id,
        blok: blokBaru,
        kamar: kamarBaru,
        kamarSidb: kamarBaru,
        kamarSejak: ts.waktu,
        resetCatatanKamar11: kamarLama === '11' && kamarBaru !== '11',
        sumberUpdate: 'Kamtib Massal',
        terakhirDiperbarui: ts.waktu,
      });
      logs.push({
        id: `rmv-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        wbpId: existing.id,
        namaWbp: existing.nama,
        nik: existing.nik || '',
        blokLama,
        kamarLama,
        blokBaru,
        kamarBaru,
        sumber: 'massal',
        catatan,
        petugas: req.user?.sub || 'kamtib',
        tanggal: ts.tanggal,
        jam: ts.jam,
        waktu: ts.waktu,
      });
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'Semua WBP terpilih sudah berada di kamar tujuan tersebut.' });
    }

    const updatedRows = await updateWbpRoomsWithLogs({ updates, logs });
    await broadcastSync('wbp', clientId);

    res.json({
      success: true,
      movedCount: updatedRows.length,
      wbp: updatedRows.map(mapKamtibWbpToClient),
      logs: logs.map(mapRoomLogToClient),
    });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal melakukan pindah kamar massal' });
  }
});

async function handleSidbApplyRequest(
  req: AuthRequest,
  res: express.Response,
  sourceLabel: 'SIDB Kamtib' | 'SIDB'
) {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const rawNew = Array.isArray(req.body?.newWbp) ? req.body.newWbp : [];
    const rawUpdated = Array.isArray(req.body?.updatedWbp) ? req.body.updatedWbp : [];
    const rawMissingIds = Array.isArray(req.body?.missingIds) ? req.body.missingIds : [];
    const historyPayload = req.body?.history || {};
    const fileName = String(historyPayload.nama_file || 'SIDB_Update.xlsx').trim().slice(0, 160);

    const ts = formatWitaLogTimestamp(new Date());
    const nowIso = ts.waktu;
    const petugas = req.user?.sub || (sourceLabel === 'SIDB' ? 'klinik' : 'kamtib');

    const newRecords: WbpInsert[] = rawNew
      .filter((w: any) => w && String(w.nama || '').trim())
      .map((w: any, idx: number) => {
        // Every brand-new WBP arriving via SIDB automatically enters Kamar 11 (Blok Atas)
        const kamar = '11';
        const blok = resolveBlokValue('', kamar);
        return {
          id: String(w.id || `wbp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`),
          no: w.no !== undefined && w.no !== null ? Number(w.no) : null,
          nik: String(w.nik || '').trim(),
          noRegInstansi: String(w.no_reg_instansi || '').trim(),
          nama: String(w.nama || '').trim(),
          jenisKelamin: String(w.jenis_kelamin || 'Laki-laki').trim(),
          tempatLahir: String(w.tempat_lahir || '').trim(),
          tanggalLahir: String(w.tanggal_lahir || '').trim(),
          alamat: String(w.alamat || '').trim(),
          pekerjaan: String(w.pekerjaan || '').trim(),
          jenisKejahatan: String(w.jenis_kejahatan || '').trim(),
          kategori: String(w.kategori || 'Narapidana').trim(),
          lamaPidana: normalizeSentenceDuration(w.lama_pidana),
          tanggalMasuk: String(w.tanggal_masuk || '').trim(),
          tglEkspirasi: String(w.tgl_ekspirasi || '').trim(),
          blok,
          kamar,
          kamarSidb: kamar,
          lokasiSel: String(w.lokasi_sel || '').trim(),
          statusData: String(w.status_data || 'Aktif').trim(),
          batchBpjs: 'Belum masuk batch',
          statusSkrining: '',
          kendalaBpjs: '',
          dasarPbi: '',
          perluDicek: false,
          statusArsip: 'aktif',
          alasanArsip: '',
          tanggalArsip: '',
          catatanArsip: '',
          kamarSejak: nowIso,
          catatanKamar11: '',
          catatanKamar11Pada: '',
          catatanKamar11Oleh: '',
          sumberUpdate: sourceLabel,
          terakhirDiperbarui: nowIso,
          dibuatPada: nowIso,
        };
      });

    const updatedIds = rawUpdated
      .map((w: any) => String(w?.id || '').trim())
      .filter(Boolean);
    const existingRows = await getWbpByIds(updatedIds);
    const existingMap = new Map(existingRows.map((r) => [r.id, r]));

    const updatedRecords: KamtibSidbSafeUpdate[] = [];
    const roomLogs: RiwayatPindahKamarInsert[] = [];

    for (let i = 0; i < rawUpdated.length; i++) {
      const w = rawUpdated[i];
      const id = String(w?.id || '').trim();
      const existing = existingMap.get(id);
      if (!existing) continue;

      const nextKamar = normalizeRoomText(w.kamar || w.kamar_sidb || existing.kamar || existing.kamarSidb);
      const nextBlok = resolveBlokValue(w.blok, nextKamar);
      const prevKamar = normalizeRoomText(existing.kamar || existing.kamarSidb);
      const prevBlok = (existing.blok || determineBlokFromKamar(prevKamar) || '').trim();
      const roomChanged = Boolean(nextKamar) && (prevKamar !== nextKamar || prevBlok.toLowerCase() !== nextBlok.toLowerCase());

      updatedRecords.push({
        id: existing.id,
        nama: String(w.nama || existing.nama).trim(),
        nik: w.nik !== undefined ? String(w.nik || '').trim() : existing.nik || '',
        noRegInstansi:
          w.no_reg_instansi !== undefined ? String(w.no_reg_instansi || '').trim() : existing.noRegInstansi || '',
        jenisKelamin:
          w.jenis_kelamin !== undefined ? String(w.jenis_kelamin || '').trim() : existing.jenisKelamin || 'Laki-laki',
        tempatLahir:
          w.tempat_lahir !== undefined ? String(w.tempat_lahir || '').trim() : existing.tempatLahir || '',
        tanggalLahir:
          w.tanggal_lahir !== undefined ? String(w.tanggal_lahir || '').trim() : existing.tanggalLahir || '',
        alamat: w.alamat !== undefined ? String(w.alamat || '').trim() : existing.alamat || '',
        pekerjaan: w.pekerjaan !== undefined ? String(w.pekerjaan || '').trim() : existing.pekerjaan || '',
        jenisKejahatan:
          w.jenis_kejahatan !== undefined ? String(w.jenis_kejahatan || '').trim() : existing.jenisKejahatan || '',
        kategori: w.kategori !== undefined ? String(w.kategori || '').trim() : existing.kategori || 'Narapidana',
        lamaPidana:
          w.lama_pidana !== undefined
            ? normalizeSentenceDuration(w.lama_pidana)
            : normalizeSentenceDuration(existing.lamaPidana),
        tanggalMasuk:
          w.tanggal_masuk !== undefined ? String(w.tanggal_masuk || '').trim() : existing.tanggalMasuk || '',
        tglEkspirasi:
          w.tgl_ekspirasi !== undefined ? String(w.tgl_ekspirasi || '').trim() : existing.tglEkspirasi || '',
        blok: nextBlok,
        kamar: nextKamar,
        kamarSidb: nextKamar,
        ...(roomChanged ? { kamarSejak: nowIso } : {}),
        resetCatatanKamar11: roomChanged && prevKamar === '11' && nextKamar !== '11',
        statusData: String(w.status_data || existing.statusData || 'Aktif').trim(),
        perluDicek: false,
        sumberUpdate: sourceLabel,
        terakhirDiperbarui: nowIso,
      });

      if (roomChanged) {
        roomLogs.push({
          id: `rmv-sidb-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          wbpId: existing.id,
          namaWbp: String(w.nama || existing.nama).trim(),
          nik: existing.nik || '',
          blokLama: prevBlok,
          kamarLama: prevKamar,
          blokBaru: nextBlok,
          kamarBaru: nextKamar,
          sumber: 'sidb',
          catatan: `Update ${sourceLabel}: ${fileName}`,
          petugas,
          tanggal: ts.tanggal,
          jam: ts.jam,
          waktu: nowIso,
        });
      }
    }

    const missingIds = rawMissingIds.map((id: any) => String(id || '').trim()).filter(Boolean);
    const historyEntry: SidbHistoryInsert = {
      id: `sidb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tanggal: nowIso,
      namaFile: fileName,
      totalBaris: Number(historyPayload.total_baris) || 0,
      wbpBaru: newRecords.length,
      wbpDiperbarui: updatedRecords.length,
      wbpDitandaiCek: missingIds.length,
    };

    const result = await applyKamtibSidbUpdatesInDb({
      newRecords,
      updatedRecords,
      missingIds,
      historyEntry,
      roomLogs,
      autoArchive: {
        alasanArsip: 'Bebas',
        tanggalArsip: ts.tanggal,
        catatanArsip: `Otomatis: tidak ditemukan pada pembaruan ${sourceLabel} "${fileName}" (${ts.tanggal} ${ts.jam} WITA)`,
        terakhirDiperbarui: nowIso,
      },
    });

    await broadcastSync('wbp', clientId);
    res.json({
      success: true,
      ...result,
      history: mapSidbToClient(historyEntry),
    });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal menerapkan pembaruan SIDB' });
  }
}

app.post('/api/kamtib/sidb-apply', requireAuth, requireRole('kamtib'), (req: AuthRequest, res) => {
  void handleSidbApplyRequest(req, res, 'SIDB Kamtib');
});

app.delete('/api/kamtib/wbp/flagged', requireAuth, requireRole('kamtib'), async (req, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = rawIds.map((id: any) => String(id || '').trim()).filter(Boolean);
    if (ids.length === 0) {
      return res.status(400).json({ error: 'Tidak ada WBP terpilih untuk dihapus.' });
    }
    const deletedCount = await deleteFlaggedWbpByIds(ids);
    await broadcastSync('wbp', clientId);
    res.json({ success: true, deletedCount });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal menghapus WBP perlu dicek' });
  }
});

app.post('/api/kamtib/password', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const username = req.user?.sub || 'kamtib';
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

    if (!currentPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'Kata sandi baru minimal harus 6 karakter.' });
    }

    const user = await getAppUserByUsername(username);
    if (!user || !verifyPasswordScrypt(currentPassword, user.passwordHash)) {
      return res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
    }

    const nextHash = hashPasswordScrypt(newPassword);
    await updateAppUserPassword(username, nextHash);
    res.json({ success: true, message: 'Kata sandi Kamtib berhasil diperbarui!' });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal mengubah kata sandi Kamtib' });
  }
});

// Arsip WBP Bebas / Pindah (tanpa menghapus data)
app.post('/api/kamtib/archive', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const rawIds = Array.isArray(req.body?.wbpIds)
      ? req.body.wbpIds
      : typeof req.body?.wbpId === 'string'
      ? [req.body.wbpId]
      : [];
    const wbpIds: string[] = Array.from(
      new Set<string>(rawIds.map((id: any) => String(id || '').trim()).filter(Boolean))
    );
    const alasanRaw = String(req.body?.alasan || '').trim();
    const alasanArsip: 'Bebas' | 'Pindah' | null =
      alasanRaw === 'Bebas' || alasanRaw === 'Pindah' ? alasanRaw : null;
    const ts = formatWitaLogTimestamp(new Date());
    const tanggalArsip = String(req.body?.tanggal || ts.tanggal).trim().slice(0, 20);
    const catatanArsip = String(req.body?.catatan || '').trim().slice(0, 500);

    if (wbpIds.length === 0) {
      return res.status(400).json({ error: 'Pilih minimal 1 WBP untuk dipindahkan ke arsip.' });
    }
    if (!alasanArsip) {
      return res.status(400).json({ error: 'Pilih alasan arsip (Bebas atau Pindah).' });
    }
    if (!catatanArsip) {
      return res.status(400).json({ error: 'Keterangan bebas/pindah wajib diisi.' });
    }

    const archivedRows = await archiveWbpInDb({
      wbpIds,
      alasanArsip,
      tanggalArsip,
      catatanArsip,
      terakhirDiperbarui: ts.waktu,
    });

    await broadcastSync('wbp', clientId);
    res.json({
      success: true,
      archivedCount: archivedRows.length,
      wbp: archivedRows.map(mapKamtibWbpToClient),
    });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal mengarsipkan WBP' });
  }
});

app.put('/api/kamtib/archive/:wbpId', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const wbpId = String(req.params.wbpId || '').trim();
    const alasanRaw = String(req.body?.alasan || '').trim();
    const alasanArsip: 'Bebas' | 'Pindah' | null =
      alasanRaw === 'Bebas' || alasanRaw === 'Pindah' ? alasanRaw : null;
    const ts = formatWitaLogTimestamp(new Date());
    const tanggalArsip = String(req.body?.tanggal || ts.tanggal).trim().slice(0, 20);
    const catatanArsip = String(req.body?.catatan || '').trim().slice(0, 500);

    if (!wbpId || !alasanArsip || !catatanArsip) {
      return res.status(400).json({ error: 'Alasan dan keterangan arsip wajib diisi.' });
    }

    const updated = await updateArchivedWbpNoteInDb({
      wbpId,
      alasanArsip,
      tanggalArsip,
      catatanArsip,
      terakhirDiperbarui: ts.waktu,
    });
    if (!updated) {
      return res.status(404).json({ error: 'Data WBP arsip tidak ditemukan.' });
    }

    await broadcastSync('wbp', clientId);
    res.json({ success: true, wbp: mapKamtibWbpToClient(updated, 0) });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal memperbarui keterangan arsip' });
  }
});

app.post('/api/kamtib/restore', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const wbpId = String(req.body?.wbpId || '').trim();
    if (!wbpId) {
      return res.status(400).json({ error: 'ID WBP wajib diisi.' });
    }
    const ts = formatWitaLogTimestamp(new Date());
    const updated = await restoreArchivedWbpInDb({ wbpId, terakhirDiperbarui: ts.waktu });
    if (!updated) {
      return res.status(404).json({ error: 'Data WBP tidak ditemukan.' });
    }
    await broadcastSync('wbp', clientId);
    res.json({ success: true, wbp: mapKamtibWbpToClient(updated, 0) });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal memulihkan WBP ke aktif' });
  }
});

// Keterangan khusus Kamar 11 (>= 14 hari belum keluar)
app.put('/api/kamtib/kamar11-note/:wbpId', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const wbpId = String(req.params.wbpId || '').trim();
    const catatan = String(req.body?.catatan || '').trim().slice(0, 500);
    if (!wbpId) {
      return res.status(400).json({ error: 'ID WBP wajib diisi.' });
    }
    const ts = formatWitaLogTimestamp(new Date());
    const updated = await updateKamar11NoteInDb({
      wbpId,
      catatanKamar11: catatan,
      catatanKamar11Pada: catatan ? `${ts.tanggal} ${ts.jam}` : '',
      catatanKamar11Oleh: catatan ? req.user?.sub || 'kamtib' : '',
    });
    if (!updated) {
      return res.status(404).json({ error: 'Data WBP tidak ditemukan.' });
    }
    await broadcastSync('wbp', clientId);
    res.json({ success: true, wbp: mapKamtibWbpToClient(updated, 0) });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal menyimpan keterangan Kamar 11' });
  }
});

// Pelanggaran WBP (Khusus Kamtib - Diblokir total untuk role klinik)
app.get('/api/kamtib/violations', requireAuth, requireRole('kamtib'), async (_req, res) => {
  try {
    await ensureSeeded();
    const rows = await getAllPelanggaranWbp(2000);
    res.json(rows.map(mapViolationToClient));
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal memuat catatan pelanggaran' });
  }
});

app.post('/api/kamtib/violations', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const wbpId = typeof req.body?.wbpId === 'string' ? req.body.wbpId.trim() : '';
    const ts = formatWitaLogTimestamp(new Date());
    const tanggal = String(req.body?.tanggal || ts.tanggal).trim().slice(0, 20);
    const keterangan = String(req.body?.keterangan || '').trim().slice(0, 1000);

    if (!wbpId) {
      return res.status(400).json({ error: 'Pilih WBP terlebih dahulu.' });
    }
    if (!tanggal || !keterangan) {
      return res.status(400).json({ error: 'Tanggal dan uraian pelanggaran wajib diisi.' });
    }

    const found = (await getWbpByIds([wbpId]))[0];
    if (!found) {
      return res.status(404).json({ error: 'Data WBP tidak ditemukan.' });
    }

    const saved = await insertPelanggaranWbp({
      id: `plg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      wbpId: found.id,
      namaWbp: found.nama,
      nik: found.nik || '',
      tanggal,
      keterangan,
      petugas: req.user?.sub || 'kamtib',
      dibuatPada: ts.waktu,
      diubahPada: '',
    });

    await broadcastSync('pelanggaran_wbp', clientId);
    res.status(201).json({ success: true, violation: mapViolationToClient(saved) });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal menyimpan catatan pelanggaran' });
  }
});

app.put('/api/kamtib/violations/:id', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const id = String(req.params.id || '').trim();
    const tanggal = String(req.body?.tanggal || '').trim().slice(0, 20);
    const keterangan = String(req.body?.keterangan || '').trim().slice(0, 1000);

    if (!id || !tanggal || !keterangan) {
      return res.status(400).json({ error: 'Tanggal dan uraian pelanggaran wajib diisi.' });
    }
    const ts = formatWitaLogTimestamp(new Date());
    const updated = await updatePelanggaranWbp(id, {
      tanggal,
      keterangan,
      diubahPada: ts.waktu,
    });
    if (!updated) {
      return res.status(404).json({ error: 'Catatan pelanggaran tidak ditemukan.' });
    }
    await broadcastSync('pelanggaran_wbp', clientId);
    res.json({ success: true, violation: mapViolationToClient(updated) });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal memperbarui catatan pelanggaran' });
  }
});

app.delete('/api/kamtib/violations/:id', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const clientId = req.headers['x-client-id'] as string | undefined;
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'ID pelanggaran wajib diisi.' });
    }
    const deleted = await deletePelanggaranWbpById(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Catatan pelanggaran tidak ditemukan.' });
    }
    await broadcastSync('pelanggaran_wbp', clientId);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal menghapus catatan pelanggaran' });
  }
});

// Role-isolated Kamtib Full Backup & Restore (preserves Klinik medical & BPJS data)
app.get('/api/kamtib/backup/export', requireAuth, requireRole('kamtib'), async (_req, res) => {
  try {
    await ensureSeeded();
    const [wbpRows, sidbRows, roomLogRows, violationRows] = await Promise.all([
      getAllKamtibWbp(),
      getSidbHistoryList(),
      getAllRiwayatPindahKamar(null),
      getAllPelanggaranWbp(null),
    ]);
    const wbpClient = wbpRows.map(mapKamtibWbpToClient);
    const roomLogsClient = roomLogRows.map(mapRoomLogToClient);
    const violationsClient = violationRows.map(mapViolationToClient);
    const sidbClient = sidbRows.map(mapSidbToClient);

    res.json({
      version: 'kamtib-1.0',
      portal: 'kamtib',
      app_name: 'Keamanan dan Ketertiban Lapas Kelas IIB Dompu',
      exported_at: new Date().toISOString(),
      counts: {
        wbp: wbpClient.length,
        wbp_aktif: wbpClient.filter((w) => w.status_arsip !== 'arsip').length,
        wbp_arsip: wbpClient.filter((w) => w.status_arsip === 'arsip').length,
        riwayat_pindah_kamar: roomLogsClient.length,
        pelanggaran_wbp: violationsClient.length,
        sidb_history: sidbClient.length,
      },
      wbp: wbpClient,
      riwayat_pindah_kamar: roomLogsClient,
      pelanggaran_wbp: violationsClient,
      sidb_history: sidbClient,
    });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal mengekspor cadangan Kamtib' });
  }
});

app.post('/api/kamtib/backup/restore', requireAuth, requireRole('kamtib'), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const data = req.body;
    const clientId = req.headers['x-client-id'] as string | undefined;
    if (!data || typeof data !== 'object') {
      return res.status(400).json({ error: 'Format cadangan Kamtib tidak valid.' });
    }
    const rawWbp = Array.isArray(data.wbp) ? data.wbp : [];
    const rawRoomLogs = Array.isArray(data.riwayat_pindah_kamar)
      ? data.riwayat_pindah_kamar
      : Array.isArray(data.room_logs)
      ? data.room_logs
      : null;
    const rawViolations = Array.isArray(data.pelanggaran_wbp)
      ? data.pelanggaran_wbp
      : Array.isArray(data.violations)
      ? data.violations
      : null;
    if (rawWbp.length === 0 && rawRoomLogs === null && rawViolations === null) {
      return res.status(400).json({
        error: 'File cadangan tidak mengandung data Kamtib (WBP, riwayat pindah kamar, atau pelanggaran).',
      });
    }

    const wbpRows: WbpInsert[] = rawWbp
      .filter((w: any) => w && String(w.id || '').trim() && String(w.nama || '').trim())
      .map(mapWbpFromClient);

    const roomLogRows: RiwayatPindahKamarInsert[] = (rawRoomLogs || [])
      .filter((l: any) => l && String(l.id || '').trim())
      .map((l: any) => {
        const kamarLama = normalizeRoomText(l.kamar_lama ?? l.kamarLama);
        const kamarBaru = normalizeRoomText(l.kamar_baru ?? l.kamarBaru);
        return {
          id: String(l.id).trim(),
          wbpId: l.wbp_id || l.wbpId ? String(l.wbp_id ?? l.wbpId).trim() : null,
          namaWbp: String(l.nama_wbp ?? l.namaWbp ?? '').trim() || 'WBP',
          nik: String(l.nik ?? '').trim(),
          blokLama: String(l.blok_lama ?? l.blokLama ?? '').trim(),
          kamarLama,
          blokBaru: String(l.blok_baru ?? l.blokBaru ?? '').trim(),
          kamarBaru,
          sumber: String(l.sumber || 'manual').trim(),
          catatan: String(l.catatan ?? '').trim(),
          petugas: String(l.petugas || req.user?.sub || 'kamtib').trim(),
          tanggal: String(l.tanggal || '').trim(),
          jam: String(l.jam || '').trim(),
          waktu: String(l.waktu || new Date().toISOString()).trim(),
        };
      });

    const violationRows: PelanggaranWbpInsert[] = (rawViolations || [])
      .filter((v: any) => v && String(v.id || '').trim() && String(v.keterangan || '').trim())
      .map((v: any) => ({
        id: String(v.id).trim(),
        wbpId: v.wbp_id || v.wbpId ? String(v.wbp_id ?? v.wbpId).trim() : null,
        namaWbp: String(v.nama_wbp ?? v.namaWbp ?? '').trim() || 'WBP',
        nik: String(v.nik ?? '').trim(),
        tanggal: String(v.tanggal || '').trim(),
        keterangan: String(v.keterangan).trim(),
        petugas: String(v.petugas || req.user?.sub || 'kamtib').trim(),
        dibuatPada: String(v.dibuat_pada ?? v.dibuatPada ?? new Date().toISOString()).trim(),
        diubahPada: String(v.diubah_pada ?? v.diubahPada ?? '').trim(),
      }));

    const sidbRows: SidbHistoryInsert[] | undefined = Array.isArray(data.sidb_history)
      ? data.sidb_history.map(mapSidbFromClient)
      : undefined;

    const restored = await restoreKamtibBackupInDb({
      wbp: wbpRows,
      roomLogs: roomLogRows,
      violations: violationRows,
      sidbHistory: sidbRows,
    });

    await broadcastSync('wbp', clientId);
    res.json({ success: true, version: syncVersion, restored });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Gagal memulihkan cadangan Kamtib' });
  }
});

app.get('/api/sync/version', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const version = await getSharedSyncVersion();
    syncVersion = version;
    res.json({ version });
  } catch (error: any) {
    res.status(503).json({ error: error.message });
  }
});

app.get('/api/sync/state', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    await ensureSeeded();
    const sharedVersion = await getSharedSyncVersion();
    syncVersion = sharedVersion;
    const etag = `W/"klinik-${sharedVersion}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, no-cache');

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    if (klinikStateCache && klinikStateCache.version === sharedVersion) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(klinikStateCache.json);
    }

    const snapshot = await buildFullSnapshot();
    const payloadJson = JSON.stringify(snapshot);
    klinikStateCache = { version: snapshot.version, json: payloadJson, etag: `W/"klinik-${snapshot.version}"` };
    res.setHeader('ETag', klinikStateCache.etag);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(payloadJson);
  } catch (error: any) {
    res.status(503).json({ error: error.message });
  }
});

app.get('/api/backup/export', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const [snapshot, rawWbpRows, roomLogRows, violationRows] = await Promise.all([
      buildFullSnapshot({ includeArchived: true, unlimited: true }),
      getAllWbp(),
      getAllRiwayatPindahKamar(null),
      getAllPelanggaranWbp(null),
    ]);
    // Attach Kamar 11 notes exclusively inside backup export so full backups remain lossless
    const k11Map = new Map(
      rawWbpRows.map((dw) => [
        dw.id,
        {
          catatan_kamar_11: dw.catatanKamar11 || '',
          catatan_kamar_11_pada: dw.catatanKamar11Pada || '',
          catatan_kamar_11_oleh: dw.catatanKamar11Oleh || '',
        },
      ])
    );
    const wbpWithNotes = snapshot.wbp.map((w: any) => ({
      ...w,
      ...(k11Map.get(w.id) || {
        catatan_kamar_11: '',
        catatan_kamar_11_pada: '',
        catatan_kamar_11_oleh: '',
      }),
    }));
    const roomLogsClient = roomLogRows.map(mapRoomLogToClient);
    const violationsClient = violationRows.map(mapViolationToClient);

    res.json({
      version: '2.3',
      app_name: 'Klinik Pratama Lapas Kelas IIB Dompu',
      exported_at: new Date().toISOString(),
      counts: {
        wbp: wbpWithNotes.length,
        kunjungan_total: snapshot.kunjungan.length,
        kunjungan_aktif: snapshot.kunjungan.filter((k: any) => !k.dihapus && !k.arsip).length,
        kunjungan_arsip: snapshot.kunjungan.filter((k: any) => Boolean(k.arsip) && !k.dihapus).length,
        kunjungan_sampah: snapshot.kunjungan.filter((k: any) => Boolean(k.dihapus)).length,
        referensi: snapshot.referensi.length,
        penyakit: snapshot.penyakit.length,
        master_obat: snapshot.master_obat.length,
        resep_obat: snapshot.resep_obat.length,
        stok_obat_mutasi: snapshot.stok_obat_mutasi.length,
        stok_mutasi_arsip: snapshot.stok_obat_mutasi.filter((m: any) => Boolean(m.arsip)).length,
        sidb_history: snapshot.sidb_history.length,
        audit_logs: snapshot.audit_logs.length,
        observasi: snapshot.observasi.length,
        observasi_aktif: snapshot.observasi.filter((o: any) => !o.dihapus && o.status === 'aktif').length,
        observasi_selesai: snapshot.observasi.filter((o: any) => !o.dihapus && o.status === 'selesai').length,
        observasi_dihapus: snapshot.observasi.filter((o: any) => Boolean(o.dihapus)).length,
        observasi_logs: snapshot.observasi_logs.length,
        batches: Array.isArray(snapshot.pengaturan?.batches) ? snapshot.pengaturan.batches.length : 0,
        riwayat_pindah_kamar: roomLogsClient.length,
        pelanggaran_wbp: violationsClient.length,
      },
      wbp: wbpWithNotes,
      kunjungan: snapshot.kunjungan,
      referensi: snapshot.referensi,
      penyakit: snapshot.penyakit,
      pengaturan: snapshot.pengaturan,
      sidb_history: snapshot.sidb_history,
      audit_logs: snapshot.audit_logs,
      master_obat: snapshot.master_obat,
      resep_obat: snapshot.resep_obat,
      stok_obat_mutasi: snapshot.stok_obat_mutasi,
      observasi: snapshot.observasi,
      observasi_logs: snapshot.observasi_logs,
      riwayat_pindah_kamar: roomLogsClient,
      pelanggaran_wbp: violationsClient,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/backup/restore', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const data = req.body;
    const clientId = req.headers['x-client-id'] as string | undefined;
    if (!data || typeof data !== 'object') {
      return res.status(400).json({ error: 'Format cadangan tidak valid' });
    }

    const rawWbpList = Array.isArray(data.wbp) ? data.wbp : [];
    const hasCatatanKamar11InPayload = rawWbpList.some(
      (w: any) => w && (w.catatan_kamar_11 !== undefined || w.catatanKamar11 !== undefined)
    );
    const wbpRows: WbpInsert[] = rawWbpList.map(mapWbpFromClient);
    const wbpIdSet = new Set(wbpRows.map((w) => w.id));
    const kunjunganRows: KunjunganInsert[] = Array.isArray(data.kunjungan)
      ? data.kunjungan.map((k: any) => {
          const mapped = mapKunjunganFromClient(k);
          if (mapped.wbpId && !wbpIdSet.has(mapped.wbpId)) {
            mapped.wbpId = null;
          }
          return mapped;
        })
      : [];
    const kunjunganIdSet = new Set(kunjunganRows.map((k) => k.id));
    const referensiRows: ReferensiInsert[] = Array.isArray(data.referensi)
      ? data.referensi.map(mapReferensiFromClient)
      : INITIAL_REFERENSI.map(mapReferensiFromClient);
    const penyakitRows: PenyakitInsert[] = Array.isArray(data.penyakit)
      ? data.penyakit.map((p: any, idx: number) => mapPenyakitFromClient(p, idx))
      : INITIAL_PENYAKIT.map((p, idx) => mapPenyakitFromClient(p, idx));
    const sidbRows: SidbHistoryInsert[] = Array.isArray(data.sidb_history)
      ? data.sidb_history.map(mapSidbFromClient)
      : [];
    const auditRows: AuditLogInsert[] = Array.isArray(data.audit_logs)
      ? data.audit_logs.map((a: any) => ({
          id: String(a.id),
          waktu: String(a.waktu || new Date().toISOString()),
          aksi: String(a.aksi || 'Log'),
          rincian: String(a.rincian || ''),
          perangkat: a.perangkat ?? '',
        }))
      : [];
    const masterObatRows: MasterObatInsert[] | undefined = Array.isArray(data.master_obat)
      ? data.master_obat.map(mapMasterObatFromClient)
      : undefined;
    const validObatIdSet = new Set(
      (masterObatRows ?? (await getAllMasterObat())).map((o) => o.id)
    );
    const resepObatRows: ResepObatInsert[] | undefined = Array.isArray(data.resep_obat)
      ? data.resep_obat
          .map((r: any) => mapResepObatFromClient(r))
          .filter((r: ResepObatInsert) => kunjunganIdSet.has(r.kunjunganId) && validObatIdSet.has(r.obatId))
      : undefined;
    const stokMutasiRows: StokMutasiInsert[] | undefined = Array.isArray(data.stok_obat_mutasi)
      ? data.stok_obat_mutasi
          .map(mapStokMutasiFromClient)
          .filter((m: StokMutasiInsert) => validObatIdSet.has(m.obatId))
      : undefined;
    const observasiRows: ObservasiInsert[] = Array.isArray(data.observasi)
      ? data.observasi.map((o: any) => {
          const mapped = mapObservasiFromClient(o);
          if (mapped.wbpId && !wbpIdSet.has(mapped.wbpId)) {
            mapped.wbpId = null;
          }
          return mapped;
        })
      : [];
    const observasiIdSet = new Set(observasiRows.map((o) => o.id));
    const observasiLogRows: ObservasiLogInsert[] = Array.isArray(data.observasi_logs)
      ? data.observasi_logs
          .map((l: any) => mapObservasiLogFromClient(l))
          .filter((l: ObservasiLogInsert) => observasiIdSet.has(l.observasiId))
      : [];

    const riwayatPindahKamarRows: RiwayatPindahKamarInsert[] | undefined = Array.isArray(
      data.riwayat_pindah_kamar
    )
      ? data.riwayat_pindah_kamar
          .filter((l: any) => l && String(l.id || '').trim())
          .map((l: any) => {
            const rawId = l.wbp_id || l.wbpId ? String(l.wbp_id ?? l.wbpId).trim() : null;
            return {
              id: String(l.id).trim(),
              wbpId: rawId && wbpIdSet.has(rawId) ? rawId : null,
              namaWbp: String(l.nama_wbp ?? l.namaWbp ?? '').trim() || 'WBP',
              nik: String(l.nik ?? '').trim(),
              blokLama: String(l.blok_lama ?? l.blokLama ?? '').trim(),
              kamarLama: normalizeRoomText(l.kamar_lama ?? l.kamarLama),
              blokBaru: String(l.blok_baru ?? l.blokBaru ?? '').trim(),
              kamarBaru: normalizeRoomText(l.kamar_baru ?? l.kamarBaru),
              sumber: String(l.sumber || 'manual').trim(),
              catatan: String(l.catatan ?? '').trim(),
              petugas: String(l.petugas || 'kamtib').trim(),
              tanggal: String(l.tanggal || '').trim(),
              jam: String(l.jam || '').trim(),
              waktu: String(l.waktu || new Date().toISOString()).trim(),
            };
          })
      : undefined;

    const pelanggaranWbpRows: PelanggaranWbpInsert[] | undefined = Array.isArray(data.pelanggaran_wbp)
      ? data.pelanggaran_wbp
          .filter((v: any) => v && String(v.id || '').trim() && String(v.keterangan || '').trim())
          .map((v: any) => {
            const rawId = v.wbp_id || v.wbpId ? String(v.wbp_id ?? v.wbpId).trim() : null;
            return {
              id: String(v.id).trim(),
              wbpId: rawId && wbpIdSet.has(rawId) ? rawId : null,
              namaWbp: String(v.nama_wbp ?? v.namaWbp ?? '').trim() || 'WBP',
              nik: String(v.nik ?? '').trim(),
              tanggal: String(v.tanggal || '').trim(),
              keterangan: String(v.keterangan).trim(),
              petugas: String(v.petugas || 'kamtib').trim(),
              dibuatPada: String(v.dibuat_pada ?? v.dibuatPada ?? new Date().toISOString()).trim(),
              diubahPada: String(v.diubah_pada ?? v.diubahPada ?? '').trim(),
            };
          })
      : undefined;

    const existingSettings = (await getSetting('app_settings')) as Record<string, any> | null;
    const incomingSettings = data.pengaturan && typeof data.pengaturan === 'object' ? data.pengaturan : {};
    const preservedHash =
      typeof incomingSettings.password_hash === 'string' && incomingSettings.password_hash.length === 64
        ? incomingSettings.password_hash
        : typeof existingSettings?.password_hash === 'string' && existingSettings.password_hash.length === 64
        ? existingSettings.password_hash
        : INITIAL_PENGATURAN.password_hash;

    const restoredSettingsRaw = {
      ...INITIAL_PENGATURAN,
      ...incomingSettings,
      password_hash: preservedHash,
    };
    restoredSettingsRaw.batches = normalizeBatchConfigs(restoredSettingsRaw.batches);

    await restoreAllTables({
      wbp: wbpRows,
      kunjungan: kunjunganRows,
      referensi: referensiRows,
      penyakit: penyakitRows,
      pengaturan: restoredSettingsRaw,
      sidbHistory: sidbRows,
      auditLogs: auditRows,
      masterObat: masterObatRows,
      resepObat: resepObatRows,
      stokObatMutasi: stokMutasiRows,
      observasi: observasiRows,
      observasiLogs: observasiLogRows,
      riwayatPindahKamar: riwayatPindahKamarRows,
      pelanggaranWbp: pelanggaranWbpRows,
      hasCatatanKamar11InPayload,
    });

    await broadcastSync('full_restore', clientId);
    res.json({ success: true, version: syncVersion });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/system/factory-reset', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const existingSettings = (await getSetting('app_settings')) as Record<string, any> | null;
    const preservedHash =
      typeof existingSettings?.password_hash === 'string' && existingSettings.password_hash.length === 64
        ? existingSettings.password_hash
        : INITIAL_PENGATURAN.password_hash;
    await restoreAllTables({
      wbp: INITIAL_WBP.map(mapWbpFromClient),
      kunjungan: INITIAL_KUNJUNGAN.map(mapKunjunganFromClient),
      referensi: INITIAL_REFERENSI.map(mapReferensiFromClient),
      penyakit: INITIAL_PENYAKIT.map((p, idx) => mapPenyakitFromClient(p, idx)),
      pengaturan: { ...INITIAL_PENGATURAN, password_hash: preservedHash },
      sidbHistory: [],
      auditLogs: [],
      masterObat: INITIAL_MASTER_OBAT.map(mapMasterObatFromClient),
      resepObat: [],
      stokObatMutasi: [],
      observasi: [],
      observasiLogs: [],
    });
    await broadcastSync('factory_reset', clientId);
    res.json({ success: true, version: syncVersion });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// WBP ENDPOINTS
// ============================================================================
app.get('/api/wbp', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const list = await getAllWbp();
    res.json(list.map(mapWbpToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/wbp', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const saved = await upsertWbpSingle(mapWbpFromClient(req.body));
    await broadcastSync('wbp', clientId);
    res.json(mapWbpToClient(saved, 0));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/wbp/:id', requireAuth, requireRole('klinik'), async (req: AuthRequest, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const prev = await getWbpByIdFromDb(req.params.id);
    const mapped = mapWbpFromClient({ ...req.body, id: req.params.id });
    if (prev) {
      // Preserve Kamtib-owned archive, tenure, and Kamar 11 note fields when Klinik edits a WBP
      if (req.body?.status_arsip === undefined) mapped.statusArsip = prev.statusArsip || 'aktif';
      if (req.body?.alasan_arsip === undefined) mapped.alasanArsip = prev.alasanArsip || '';
      if (req.body?.tanggal_arsip === undefined) mapped.tanggalArsip = prev.tanggalArsip || '';
      if (req.body?.catatan_arsip === undefined) mapped.catatanArsip = prev.catatanArsip || '';
      if (req.body?.catatan_kamar_11 === undefined) mapped.catatanKamar11 = prev.catatanKamar11 || '';
      if (req.body?.catatan_kamar_11_pada === undefined) mapped.catatanKamar11Pada = prev.catatanKamar11Pada || '';
      if (req.body?.catatan_kamar_11_oleh === undefined) mapped.catatanKamar11Oleh = prev.catatanKamar11Oleh || '';
      const prevKamar = normalizeRoomText(prev.kamar || prev.kamarSidb);
      const nextKamar = normalizeRoomText(mapped.kamar || mapped.kamarSidb);
      if (prevKamar !== nextKamar && nextKamar) {
        mapped.kamarSejak = new Date().toISOString();
      } else if (req.body?.kamar_sejak === undefined) {
        mapped.kamarSejak = prev.kamarSejak || '';
      }
    }
    const saved = await upsertWbpSingle(mapped);
    if (prev) {
      const prevKamar = normalizeRoomText(prev.kamar || prev.kamarSidb);
      const prevBlok = (prev.blok || determineBlokFromKamar(prevKamar) || '').trim();
      const nextKamar = normalizeRoomText(saved.kamar || saved.kamarSidb);
      const nextBlok = (saved.blok || determineBlokFromKamar(nextKamar) || '').trim();
      if (
        nextKamar &&
        (prevKamar !== nextKamar || prevBlok.toLowerCase() !== nextBlok.toLowerCase())
      ) {
        const ts = formatWitaLogTimestamp(new Date());
        await insertRiwayatPindahKamarBatch([
          {
            id: `rmv-kln-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            wbpId: saved.id,
            namaWbp: saved.nama,
            nik: saved.nik || '',
            blokLama: prevBlok,
            kamarLama: prevKamar,
            blokBaru: nextBlok,
            kamarBaru: nextKamar,
            sumber: 'klinik',
            catatan: 'Perubahan kamar dari Portal Klinik',
            petugas: req.user?.sub || 'klinik',
            tanggal: ts.tanggal,
            jam: ts.jam,
            waktu: ts.waktu,
          },
        ]);
      }
    }
    await broadcastSync('wbp', clientId);
    res.json(mapWbpToClient(saved, 0));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/wbp/all', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await clearAllWbpFromDb();
    await broadcastSync('wbp', clientId);
    res.json({ message: 'All WBP deleted', count: result.length });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/wbp/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await deleteWbpById(req.params.id);
    await broadcastSync('wbp', clientId);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/wbp/sidb-apply', requireAuth, requireRole('klinik'), (req: AuthRequest, res) => {
  void handleSidbApplyRequest(req, res, 'SIDB');
});

app.post('/api/wbp/batch', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const items = Array.isArray(req.body) ? req.body.map(mapWbpFromClient) : [];
    const result = await upsertWbpBatch(items);
    await broadcastSync('wbp', clientId);
    res.json(result.map(mapWbpToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// ARCHIVE KUNJUNGAN PER TAHUN ENDPOINTS
// ============================================================================
app.get('/api/archive/years', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const years = await getArchiveYearSummary();
    res.json({ years });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/archive/year/:year', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const year = parseInt(req.params.year, 10);
    if (Number.isNaN(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ error: 'Tahun arsip tidak valid.' });
    }
    const rawScope = req.body?.scope ?? req.query?.scope;
    const scope: 'all' | 'kunjungan' | 'mutasi' =
      rawScope === 'kunjungan' || rawScope === 'mutasi' ? rawScope : 'all';
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await archiveKunjunganByYear(year, scope);
    const years = await getArchiveYearSummary();
    await broadcastSync('archive', clientId);
    res.json({ success: true, ...result, years });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/archive/year/:year/restore', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const year = parseInt(req.params.year, 10);
    if (Number.isNaN(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ error: 'Tahun arsip tidak valid.' });
    }
    const rawScope = req.body?.scope ?? req.query?.scope;
    const scope: 'all' | 'kunjungan' | 'mutasi' =
      rawScope === 'kunjungan' || rawScope === 'mutasi' ? rawScope : 'all';
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await restoreArchivedKunjunganByYear(year, scope);
    const years = await getArchiveYearSummary();
    await broadcastSync('archive', clientId);
    res.json({ success: true, ...result, years });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/archive/year/:year', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const year = parseInt(req.params.year, 10);
    if (Number.isNaN(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ error: 'Tahun arsip tidak valid.' });
    }
    const isPackage = req.query.package === '1' || req.query.package === 'true';
    const data = await getArchivedKunjunganByYear(year, { includeActive: isPackage });
    const masterObatPayload = isPackage ? (await getAllMasterObat()).map(mapMasterObatToClient) : undefined;
    res.json({
      year,
      exported_at: new Date().toISOString(),
      kunjungan: data.kunjungan.map(mapKunjunganToClient),
      resep_obat: data.resep.map(mapResepObatToClient),
      stok_obat_mutasi: data.stokMutasi.map(mapStokMutasiToClient),
      ...(masterObatPayload ? { master_obat: masterObatPayload } : {}),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/archive/patient', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const wbpId = typeof req.query.wbpId === 'string' ? req.query.wbpId : undefined;
    const nik = typeof req.query.nik === 'string' ? req.query.nik : undefined;
    const nama = typeof req.query.nama === 'string' ? req.query.nama : undefined;
    const data = await getArchivedKunjunganForPatient({ wbpId, nik, nama });
    res.json({
      kunjungan: data.kunjungan.map(mapKunjunganToClient),
      resep_obat: data.resep.map(mapResepObatToClient),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// KUNJUNGAN ENDPOINTS
// ============================================================================
app.get('/api/kunjungan', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const includeArchived = String(req.query.includeArchived || '') === 'true';
    const list = includeArchived ? await getAllKunjungan() : await getActiveKunjungan();
    res.json(list.map(mapKunjunganToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/kunjungan', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const payload = mapKunjunganFromClient(req.body);
    if (payload.wbpId === '') payload.wbpId = null;
    const result = await insertKunjungan(payload);
    await broadcastSync('kunjungan', clientId);
    res.json(mapKunjunganToClient(result));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/kunjungan/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const payload = mapKunjunganFromClient({ ...req.body, id: req.params.id });
    if (payload.wbpId === '') payload.wbpId = null;
    const result = await updateKunjunganById(req.params.id, {
      ...payload,
      diubahPada: new Date().toISOString(),
    });
    await broadcastSync('kunjungan', clientId);
    res.json(result ? mapKunjunganToClient(result) : null);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/kunjungan/batch', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const items = Array.isArray(req.body)
      ? req.body.map((k) => {
          const mapped = mapKunjunganFromClient(k);
          if (mapped.wbpId === '') mapped.wbpId = null;
          return mapped;
        })
      : [];
    const result = await insertKunjunganBatch(items);
    await broadcastSync('kunjungan', clientId);
    res.json(result.map(mapKunjunganToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/kunjungan/all', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await clearAllKunjunganFromDb();
    await broadcastSync('kunjungan', clientId);
    res.json({ message: 'All visits deleted', count: result.length });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.patch('/api/kunjungan/:id/restore', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await restoreKunjunganById(req.params.id);
    await broadcastSync('kunjungan', clientId);
    res.json(result.map(mapKunjunganToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/kunjungan/:id/permanent', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await permanentDeleteKunjunganById(req.params.id);
    await broadcastSync('kunjungan', clientId);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/kunjungan/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await softDeleteKunjungan(req.params.id);
    await broadcastSync('kunjungan', clientId);
    res.json(result.map(mapKunjunganToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// PENYAKIT & REFERENSI ICD-10 ENDPOINTS
// ============================================================================
app.get('/api/penyakit', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const list = await getAllPenyakit();
    res.json(list.map(mapPenyakitToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/penyakit', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const saved = await upsertPenyakit(mapPenyakitFromClient(req.body, 0));
    await broadcastSync('penyakit', clientId);
    res.json(mapPenyakitToClient(saved));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/penyakit/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const allBefore = await getAllPenyakit();
    const prev = allBefore.find((p) => p.id === req.params.id);
    const saved = await upsertPenyakit(mapPenyakitFromClient({ ...req.body, id: req.params.id }, 0));
    const oldName = prev?.penyakit || req.body?.penyakit;
    const nextName = saved.penyakit;
    if (oldName) {
      await updateReferensiPenyakitCascade(oldName, {
        nextName: nextName && oldName.trim().toLowerCase() !== nextName.trim().toLowerCase() ? nextName : undefined,
        jenis: req.body.jenis || undefined,
      });
    }
    await broadcastSync('penyakit', clientId);
    res.json(mapPenyakitToClient(saved));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/penyakit/batch', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const bodyItems = Array.isArray(req.body) ? req.body : Array.isArray(req.body?.items) ? req.body.items : [];
    const replaceAll = Boolean(!Array.isArray(req.body) && req.body?.replaceAll);
    const mapped = bodyItems.map((p: any, idx: number) => mapPenyakitFromClient(p, idx));
    const saved = await replacePenyakitBatch(mapped, replaceAll);
    await broadcastSync('penyakit', clientId);
    res.json(saved.map(mapPenyakitToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/referensi', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const list = await getAllReferensi();
    res.json(list.map(mapReferensiToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/referensi/batch', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const bodyItems = Array.isArray(req.body) ? req.body : Array.isArray(req.body?.items) ? req.body.items : [];
    const replaceAll = Boolean(!Array.isArray(req.body) && req.body?.replaceAll);
    const mapped = bodyItems.map(mapReferensiFromClient);
    const saved = await replaceReferensiBatch(mapped, replaceAll);
    await broadcastSync('referensi', clientId);
    res.json(saved.map(mapReferensiToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/referensi', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const saved = await upsertReferensi(mapReferensiFromClient(req.body));
    await broadcastSync('referensi', clientId);
    res.json(mapReferensiToClient(saved));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/referensi/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const saved = await upsertReferensi(mapReferensiFromClient({ ...req.body, id: req.params.id }));
    await broadcastSync('referensi', clientId);
    res.json(mapReferensiToClient(saved));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/referensi/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await deleteReferensiById(req.params.id);
    await broadcastSync('referensi', clientId);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// PENGATURAN, SIDB HISTORY & AUDIT LOG ENDPOINTS
// ============================================================================
app.get('/api/pengaturan/:key', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const value = await getSetting(req.params.key);
    if (req.params.key === 'app_settings') {
      return res.json(sanitizeAppSettings(value));
    }
    res.json(value);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/pengaturan/:key', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    let payloadToSave = req.body;
    if (req.params.key === 'app_settings') {
      const existing = (await getSetting('app_settings')) as Record<string, any> | null;
      const incoming = req.body && typeof req.body === 'object' ? { ...req.body } : {};
      delete incoming.password_hash;
      const existingHash =
        typeof existing?.password_hash === 'string' && existing.password_hash.length === 64
          ? existing.password_hash
          : INITIAL_PENGATURAN.password_hash;
      const mergedToSave = {
        ...INITIAL_PENGATURAN,
        ...(existing || {}),
        ...incoming,
        password_hash: existingHash,
      };
      mergedToSave.batches = normalizeBatchConfigs(mergedToSave.batches);
      payloadToSave = mergedToSave;
    }
    const result = await setSetting(req.params.key, payloadToSave);
    await broadcastSync('pengaturan', clientId);
    res.json(req.params.key === 'app_settings' ? sanitizeAppSettings(result) : result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/sidb-history', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const list = await getSidbHistoryList();
    res.json(list.map(mapSidbToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/sidb-history', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const saved = await addSidbHistoryEntry(mapSidbFromClient(req.body));
    await broadcastSync('sidb_history', clientId);
    res.json(saved ? mapSidbToClient(saved) : null);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/audit', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const list = await getAuditLogs(500);
    res.json(list.map(mapAuditToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/audit', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await addAuditLog(req.body);
    await broadcastSync('audit', clientId);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// MASTER OBAT & RESEP OBAT ENDPOINTS
// ============================================================================
app.get('/api/obat', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const list = await getAllMasterObat();
    res.json(list.map(mapMasterObatToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/obat/batch', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const bodyItems = Array.isArray(req.body) ? req.body : Array.isArray(req.body?.items) ? req.body.items : [];
    const replaceAll = Boolean(!Array.isArray(req.body) && req.body?.replaceAll);
    const mapped = bodyItems.map(mapMasterObatFromClient);
    const saved = await replaceMasterObatBatch(mapped, replaceAll);
    await broadcastSync('obat', clientId);
    res.json(saved.map(mapMasterObatToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/obat', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const saved = await upsertMasterObat(mapMasterObatFromClient(req.body));
    await broadcastSync('obat', clientId);
    res.json(mapMasterObatToClient(saved));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/obat/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await deleteMasterObatById(req.params.id);
    await broadcastSync('obat', clientId);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/resep', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const list = await getAllResepObat();
    res.json(list.map(mapResepObatToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/resep/kunjungan/:kunjunganId', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const items = Array.isArray(req.body)
      ? req.body.map((r: any) => mapResepObatFromClient(r, req.params.kunjunganId))
      : [];
    const saved = await replaceResepForKunjungan(req.params.kunjunganId, items);
    await broadcastSync('resep', clientId);
    res.json(saved.map(mapResepObatToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// STOK OBAT & MUTASI (MASUK & STOK OPNAME) ENDPOINTS
// ============================================================================
app.get('/api/stok-obat/mutasi', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const limitParam = parseInt(String(req.query.limit || '500'), 10);
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 5000) : 500;
    const includeArchived = req.query.includeArchived === 'true' || req.query.includeArchived === '1';
    const list = await getStokMutasiList(limit, { includeArchived });
    res.json(list.map(mapStokMutasiToClient));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/farmasi/mutasi', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const resetStock = req.query.resetStock === 'true' || req.query.resetStock === '1';
    const result = await clearStokMutasiFromDb(resetStock);
    await broadcastSync('obat', clientId);
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/farmasi/all', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await clearAllFarmasiFromDb();
    await broadcastSync('obat', clientId);
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/stok-obat/masuk', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const obatId = typeof req.body?.obat_id === 'string' ? req.body.obat_id.trim() : '';
    const satuanMode =
      req.body?.satuan_mode === 'kotak'
        ? 'kotak'
        : req.body?.satuan_mode === 'ml'
          ? 'ml'
          : 'satuan';
    const jumlahRaw = Number(req.body?.jumlah);
    const tanggal = typeof req.body?.tanggal === 'string' ? req.body.tanggal.trim() : '';
    const keterangan =
      typeof req.body?.keterangan === 'string' ? req.body.keterangan.trim().slice(0, 300) : undefined;
    const mutasiId =
      typeof req.body?.id === 'string' && req.body.id.trim()
        ? req.body.id.trim()
        : `mutasi-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    if (!obatId) {
      return res.status(400).json({ error: 'Obat wajib dipilih.' });
    }
    if (!Number.isFinite(jumlahRaw) || jumlahRaw <= 0) {
      return res.status(400).json({ error: 'Jumlah stok masuk harus lebih dari 0.' });
    }
    if (satuanMode !== 'ml' && Math.round(jumlahRaw) !== jumlahRaw) {
      return res.status(400).json({ error: 'Jumlah stok masuk kemasan harus berupa bilangan bulat lebih dari 0.' });
    }
    if (jumlahRaw > 1000000) {
      return res.status(400).json({ error: 'Jumlah stok masuk terlalu besar.' });
    }
    if (!tanggal) {
      return res.status(400).json({ error: 'Tanggal stok masuk wajib diisi.' });
    }

    let qtySatuan = roundQty(jumlahRaw, 6);
    if (satuanMode === 'kotak') {
      const allObat = await getAllMasterObat();
      const targetObat = allObat.find((o) => o.id === obatId);
      if (!targetObat) {
        return res.status(404).json({ error: 'Data obat tidak ditemukan.' });
      }
      const isiKotak = Math.max(1, targetObat.isiPerKotak || 1);
      qtySatuan = jumlahRaw * isiKotak;
    } else if (satuanMode === 'ml') {
      const allObat = await getAllMasterObat();
      const targetObat = allObat.find((o) => o.id === obatId);
      if (!targetObat) {
        return res.status(404).json({ error: 'Data obat tidak ditemukan.' });
      }
      const vialMl = Number(targetObat.isiPerVialMl ?? 0);
      if (!Number.isFinite(vialMl) || vialMl <= 0) {
        return res.status(400).json({ error: 'Obat ini belum memiliki kapasitas isi ml per vial.' });
      }
      qtySatuan = roundQty(jumlahRaw / vialMl, 6);
    }

    const result = await catatStokMasuk({
      id: mutasiId,
      obatId,
      qtySatuan,
      tanggal,
      keterangan,
    });
    await broadcastSync('obat', clientId);
    res.json({
      obat: mapMasterObatToClient(result.obat),
      mutasi: mapStokMutasiToClient(result.mutasi),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/stok-obat/pakai-klinik', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const obatId = typeof req.body?.obat_id === 'string' ? req.body.obat_id.trim() : '';
    const jumlahRaw =
      req.body?.jumlah !== undefined && req.body?.jumlah !== null ? Number(req.body.jumlah) : 1;
    const tanggal = typeof req.body?.tanggal === 'string' ? req.body.tanggal.trim() : '';
    const keterangan =
      typeof req.body?.keterangan === 'string' && req.body.keterangan.trim()
        ? req.body.keterangan.trim().slice(0, 300)
        : 'Buka kemasan baru untuk pemakaian di klinik';
    const mutasiId =
      typeof req.body?.id === 'string' && req.body.id.trim()
        ? req.body.id.trim()
        : `klinik-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    if (!obatId) {
      return res.status(400).json({ error: 'Obat wajib dipilih.' });
    }
    if (
      !Number.isFinite(jumlahRaw) ||
      jumlahRaw <= 0 ||
      Math.round(jumlahRaw) !== jumlahRaw ||
      jumlahRaw > 1000
    ) {
      return res.status(400).json({ error: 'Jumlah kemasan dibuka harus bilangan bulat 1–1000.' });
    }
    if (!tanggal) {
      return res.status(400).json({ error: 'Tanggal pencatatan wajib diisi.' });
    }

    const result = await catatPemakaianKlinik({
      id: mutasiId,
      obatId,
      qtySatuan: jumlahRaw,
      tanggal,
      keterangan,
    });
    await broadcastSync('obat', clientId);
    res.json({
      obat: mapMasterObatToClient(result.obat),
      mutasi: mapStokMutasiToClient(result.mutasi),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/stok-obat/opname', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const rawEntries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    const tanggal = typeof req.body?.tanggal === 'string' ? req.body.tanggal.trim() : '';
    const keterangan =
      typeof req.body?.keterangan === 'string' ? req.body.keterangan.trim().slice(0, 300) : 'Stok Opname';

    if (rawEntries.length === 0) {
      return res.status(400).json({ error: 'Tidak ada item stok opname yang dikirim.' });
    }
    if (!tanggal) {
      return res.status(400).json({ error: 'Tanggal stok opname wajib diisi.' });
    }

    const parsedEntries: Array<{
      mutasiId: string;
      obatId: string;
      stokFisik: number;
      stokMinimum?: number;
    }> = [];

    for (let i = 0; i < rawEntries.length; i++) {
      const e = rawEntries[i];
      const obatId = typeof e?.obat_id === 'string' ? e.obat_id.trim() : '';
      const stokFisik = Number(e?.stok_fisik);
      if (!obatId || !Number.isFinite(stokFisik) || stokFisik < 0 || stokFisik > 10000000) {
        return res.status(400).json({
          error: `Nilai stok fisik tidak valid pada baris ke-${i + 1} (minimal 0).`,
        });
      }
      let stokMinimum: number | undefined;
      if (e?.stok_minimum !== undefined && e?.stok_minimum !== null && e?.stok_minimum !== '') {
        const minNum = Number(e.stok_minimum);
        if (!Number.isFinite(minNum) || minNum < 0 || minNum > 1000000) {
          return res.status(400).json({
            error: `Batas minimum stok tidak valid pada baris ke-${i + 1} (minimal 0).`,
          });
        }
        stokMinimum = roundQty(minNum, 6);
      }
      const mutasiId =
        typeof e?.mutasi_id === 'string' && e.mutasi_id.trim()
          ? e.mutasi_id.trim()
          : `opname-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`;
      parsedEntries.push({
        mutasiId,
        obatId,
        stokFisik: roundQty(stokFisik, 6),
        stokMinimum,
      });
    }

    const result = await simpanStokOpnameBatch({
      entries: parsedEntries,
      tanggal,
      keterangan,
    });
    await broadcastSync('obat', clientId);
    res.json({
      updated_obat: result.updatedObatRows.map(mapMasterObatToClient),
      mutasi: result.mutasiRows.map(mapStokMutasiToClient),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.patch('/api/stok-obat/minimum/:obatId', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const minVal = Number(req.body?.stok_minimum);
    if (!Number.isFinite(minVal) || minVal < 0 || minVal > 1000000) {
      return res.status(400).json({ error: 'Batas minimum stok wajib berupa angka >= 0.' });
    }
    const updated = await updateStokMinimumObat(req.params.obatId, roundQty(minVal, 6));
    if (!updated) {
      return res.status(404).json({ error: 'Data obat tidak ditemukan.' });
    }
    await broadcastSync('obat', clientId);
    res.json(mapMasterObatToClient(updated));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/stok-obat/mutasi/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const result = await batalStokMasukById(req.params.id);
    await broadcastSync('obat', clientId);
    res.json({
      deleted: mapStokMutasiToClient(result.deleted),
      updated_obat: result.updatedObat ? mapMasterObatToClient(result.updatedObat) : null,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// OBSERVASI PASIEN & LOG PEMANTAUAN ENDPOINTS
// ============================================================================
app.get('/api/observasi', requireAuth, requireRole('klinik'), async (_req, res) => {
  try {
    const [sessions, logs] = await Promise.all([getAllObservasi(), getAllObservasiLogs()]);
    res.json({
      observasi: sessions.map(mapObservasiToClient),
      logs: logs.map(mapObservasiLogToClient),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/observasi', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const mapped = mapObservasiFromClient({
      ...body,
      id: body.id || `obs-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    });
    if (!mapped.nama) {
      return res.status(400).json({ error: 'Nama pasien wajib diisi untuk memulai observasi.' });
    }
    if (!mapped.alasanObservasi) {
      mapped.alasanObservasi = mapped.diagnosaAwal || 'Pemantauan klinis berkala';
    }
    if (mapped.status === 'selesai' && !mapped.hasilAkhir) {
      return res.status(400).json({
        error: `Hasil akhir observasi wajib dipilih (${OBSERVASI_HASIL_OPTIONS.join(', ')}).`,
      });
    }

    const saved = await upsertObservasiSingle(mapped);
    let savedLog = null;
    if (body.initial_log && typeof body.initial_log === 'object' && hasObservasiLogContent(body.initial_log)) {
      const logInsert = mapObservasiLogFromClient(
        {
          ...body.initial_log,
          id:
            body.initial_log.id ||
            `obslog-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        },
        saved.id
      );
      savedLog = await upsertObservasiLogSingle(logInsert);
    }

    await broadcastSync('observasi', clientId);
    res.json({
      observasi: mapObservasiToClient(saved),
      ...(savedLog ? { initial_log: mapObservasiLogToClient(savedLog) } : {}),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/observasi/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const mapped = mapObservasiFromClient({
      ...req.body,
      id: req.params.id,
      diubah_pada: new Date().toISOString(),
    });
    if (!mapped.nama) {
      return res.status(400).json({ error: 'Nama pasien tidak boleh kosong.' });
    }
    if (mapped.status === 'selesai' && !mapped.hasilAkhir) {
      return res.status(400).json({
        error: `Hasil akhir observasi wajib dipilih (${OBSERVASI_HASIL_OPTIONS.join(', ')}).`,
      });
    }
    const saved = await upsertObservasiSingle(mapped);
    await broadcastSync('observasi', clientId);
    res.json(mapObservasiToClient(saved));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/observasi/:id/selesai', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const hasilAkhir = normalizeObservasiHasil(req.body?.hasil_akhir ?? req.body?.hasilAkhir);
    if (!hasilAkhir) {
      return res.status(400).json({
        error: `Hasil akhir wajib dipilih: ${OBSERVASI_HASIL_OPTIONS.join(', ')}.`,
      });
    }
    const existingList = await getAllObservasi();
    const existing = existingList.find((o) => o.id === req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Data sesi observasi tidak ditemukan.' });
    }
    const nowIso = new Date().toISOString();
    const updated = await upsertObservasiSingle({
      id: existing.id,
      wbpId: existing.wbpId,
      kunjunganId: existing.kunjunganId,
      nama: existing.nama,
      nik: existing.nik,
      kamar: existing.kamar,
      tanggalMulai: existing.tanggalMulai,
      jamMulai: existing.jamMulai,
      alasanObservasi: existing.alasanObservasi,
      diagnosaAwal: existing.diagnosaAwal,
      status: 'selesai',
      hasilAkhir,
      catatanAkhir:
        typeof (req.body?.catatan_akhir ?? req.body?.catatanAkhir) === 'string'
          ? String(req.body?.catatan_akhir ?? req.body?.catatanAkhir).trim() || null
          : existing.catatanAkhir,
      tanggalSelesai: String(req.body?.tanggal_selesai ?? req.body?.tanggalSelesai ?? getWitaDateIndo()),
      jamSelesai: normalizeObservasiJam(req.body?.jam_selesai ?? req.body?.jamSelesai, true),
      petugasMulai: existing.petugasMulai,
      petugasSelesai:
        typeof (req.body?.petugas_selesai ?? req.body?.petugasSelesai) === 'string' &&
        String(req.body?.petugas_selesai ?? req.body?.petugasSelesai).trim()
          ? String(req.body?.petugas_selesai ?? req.body?.petugasSelesai).trim()
          : existing.petugasSelesai,
      dihapus: Boolean(existing.dihapus),
      dibuatPada: existing.dibuatPada || nowIso,
      diubahPada: nowIso,
    });
    await broadcastSync('observasi', clientId);
    res.json(mapObservasiToClient(updated));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/observasi/:id', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    await deleteObservasiById(req.params.id);
    await broadcastSync('observasi', clientId);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/observasi/:id/logs', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (!hasObservasiLogContent(body)) {
      return res.status(400).json({
        error: 'Isi minimal Tanda Vital (TTV), Keluhan pasien, atau Catatan Perkembangan.',
      });
    }
    const mapped = mapObservasiLogFromClient(
      {
        ...body,
        id: body.id || `obslog-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      },
      req.params.id
    );
    const saved = await upsertObservasiLogSingle(mapped);
    await broadcastSync('observasi', clientId);
    res.json(mapObservasiLogToClient(saved));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/observasi/logs/:logId', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (!hasObservasiLogContent(body)) {
      return res.status(400).json({
        error: 'Isi minimal Tanda Vital (TTV), Keluhan pasien, atau Catatan Perkembangan.',
      });
    }
    const allLogs = await getAllObservasiLogs();
    const existing = allLogs.find((l) => l.id === req.params.logId);
    const observasiId = String(body.observasi_id ?? body.observasiId ?? existing?.observasiId ?? '');
    if (!observasiId) {
      return res.status(400).json({ error: 'ID sesi observasi tidak ditemukan untuk catatan ini.' });
    }
    const mapped = mapObservasiLogFromClient(
      {
        ...body,
        id: req.params.logId,
        observasi_id: observasiId,
        dibuat_pada: body.dibuat_pada ?? existing?.dibuatPada ?? new Date().toISOString(),
        diubah_pada: new Date().toISOString(),
      },
      observasiId
    );
    const saved = await upsertObservasiLogSingle(mapped);
    await broadcastSync('observasi', clientId);
    res.json(mapObservasiLogToClient(saved));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/observasi/logs/:logId', requireAuth, requireRole('klinik'), async (req, res) => {
  try {
    const clientId = req.headers['x-client-id'] as string | undefined;
    await deleteObservasiLogById(req.params.logId);
    await broadcastSync('observasi', clientId);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Ensure unknown API routes always return JSON 404 instead of SPA index.html
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Setup Vite middlewares for Frontend SPA
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(path.resolve(__dirname, 'dist'), {
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Server Klinik Lapas Dompu running on http://0.0.0.0:${port}`);
  });

  const shutdown = () => {
    for (const client of sseClients) {
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection in server:', reason);
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
