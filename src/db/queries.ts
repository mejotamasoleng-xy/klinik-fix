/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { and, desc, eq, inArray, isNotNull, isNull, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { db, withDbRetry } from './index.ts';
import {
  wbp,
  kunjungan,
  daftarPenyakit,
  referensiIcd10,
  pengaturanApp,
  auditLogs,
  sidbHistory,
  masterObat,
  resepObat,
  stokObatMutasi,
  observasi,
  observasiLogs,
  appUsers,
  riwayatPindahKamar,
  pelanggaranWbp,
} from './schema.ts';
import {
  convertResepQtyToBaseStock,
  isInfusOrFluidObat,
  resolveEffectiveVialMl,
  roundQty,
} from '../lib/pharmacyVialUtils.ts';
import { sanitizeObservasiResepItems } from '../lib/observasiUtils.ts';
import {
  normalizeBatchBpjsName,
  normalizeBatchConfigs,
} from '../lib/batchBpjsUtils.ts';

type WbpRow = typeof wbp.$inferSelect;
export type WbpInsert = typeof wbp.$inferInsert;
type KunjunganRow = typeof kunjungan.$inferSelect;
export type KunjunganInsert = typeof kunjungan.$inferInsert;
type PenyakitRow = typeof daftarPenyakit.$inferSelect;
export type PenyakitInsert = typeof daftarPenyakit.$inferInsert;
type ReferensiRow = typeof referensiIcd10.$inferSelect;
export type ReferensiInsert = typeof referensiIcd10.$inferInsert;
type AuditLogRow = typeof auditLogs.$inferSelect;
export type AuditLogInsert = typeof auditLogs.$inferInsert;
type SidbHistoryRow = typeof sidbHistory.$inferSelect;
export type SidbHistoryInsert = typeof sidbHistory.$inferInsert;
type MasterObatRow = typeof masterObat.$inferSelect;
export type MasterObatInsert = typeof masterObat.$inferInsert;
type ResepObatRow = typeof resepObat.$inferSelect;
export type ResepObatInsert = typeof resepObat.$inferInsert;
type StokMutasiRow = typeof stokObatMutasi.$inferSelect;
export type StokMutasiInsert = typeof stokObatMutasi.$inferInsert;
type ObservasiRow = typeof observasi.$inferSelect;
export type ObservasiInsert = typeof observasi.$inferInsert;
type ObservasiLogRow = typeof observasiLogs.$inferSelect;
export type ObservasiLogInsert = typeof observasiLogs.$inferInsert;
type AppUserRow = typeof appUsers.$inferSelect;
export type AppUserInsert = typeof appUsers.$inferInsert;
type RiwayatPindahKamarRow = typeof riwayatPindahKamar.$inferSelect;
export type RiwayatPindahKamarInsert = typeof riwayatPindahKamar.$inferInsert;
type PelanggaranWbpRow = typeof pelanggaranWbp.$inferSelect;
export type PelanggaranWbpInsert = typeof pelanggaranWbp.$inferInsert;

const memoryStore = {
  wbp: [] as WbpRow[],
  kunjungan: [] as KunjunganRow[],
  penyakit: [] as PenyakitRow[],
  referensi: [] as ReferensiRow[],
  pengaturan: new Map<string, any>(),
  auditLogs: [] as AuditLogRow[],
  sidbHistory: [] as SidbHistoryRow[],
  masterObat: [] as MasterObatRow[],
  resepObat: [] as ResepObatRow[],
  stokObatMutasi: [] as StokMutasiRow[],
  observasi: [] as ObservasiRow[],
  observasiLogs: [] as ObservasiLogRow[],
  appUsers: [] as AppUserRow[],
  riwayatPindahKamar: [] as RiwayatPindahKamarRow[],
  pelanggaranWbp: [] as PelanggaranWbpRow[],
};

function toWbpRow(r: WbpInsert): WbpRow {
  return {
    id: r.id,
    no: r.no ?? null,
    nik: r.nik ?? null,
    noRegInstansi: r.noRegInstansi ?? null,
    nama: r.nama,
    jenisKelamin: r.jenisKelamin ?? 'Laki-laki',
    tempatLahir: r.tempatLahir ?? null,
    tanggalLahir: r.tanggalLahir ?? null,
    alamat: r.alamat ?? null,
    namaAyah: r.namaAyah ?? null,
    namaIbu: r.namaIbu ?? null,
    pekerjaan: r.pekerjaan ?? null,
    jenisKejahatan: r.jenisKejahatan ?? null,
    kategori: r.kategori ?? 'Narapidana',
    lamaPidana: r.lamaPidana ?? null,
    tanggalMasuk: r.tanggalMasuk ?? null,
    tglEkspirasi: r.tglEkspirasi ?? null,
    blok: r.blok ?? '',
    kamar: r.kamar ?? '',
    kamarSidb: r.kamarSidb ?? '',
    lokasiSel: r.lokasiSel ?? null,
    tglSuratPenahanan: r.tglSuratPenahanan ?? null,
    nomorSuratPenahanan: r.nomorSuratPenahanan ?? null,
    statusData: r.statusData ?? 'Aktif',
    batchBpjs: normalizeBatchBpjsName(r.batchBpjs),
    statusSkrining: r.statusSkrining ?? null,
    kendalaBpjs: r.kendalaBpjs ?? null,
    dasarPbi: r.dasarPbi ?? null,
    catatanPenggabungan: r.catatanPenggabungan ?? null,
    perluDicek: r.perluDicek ?? false,
    statusArsip: r.statusArsip ?? 'aktif',
    alasanArsip: r.alasanArsip ?? '',
    tanggalArsip: r.tanggalArsip ?? '',
    catatanArsip: r.catatanArsip ?? '',
    kamarSejak: r.kamarSejak ?? '',
    catatanKamar11: r.catatanKamar11 ?? '',
    catatanKamar11Pada: r.catatanKamar11Pada ?? '',
    catatanKamar11Oleh: r.catatanKamar11Oleh ?? '',
    sumberUpdate: r.sumberUpdate ?? null,
    terakhirDiperbarui: r.terakhirDiperbarui ?? null,
    dibuatPada: r.dibuatPada ?? null,
    createdAt: r.createdAt ?? new Date(),
  };
}

function toKunjunganRow(r: KunjunganInsert): KunjunganRow {
  return {
    id: r.id,
    tanggal: r.tanggal,
    jamKunjungan: r.jamKunjungan ?? null,
    wbpId: r.wbpId ?? null,
    nama: r.nama,
    nik: r.nik ?? null,
    kamar: r.kamar ?? '',
    keluhan1: r.keluhan1 ?? null,
    keluhan2: r.keluhan2 ?? null,
    keluhan3: r.keluhan3 ?? null,
    penyakit1: r.penyakit1 ?? null,
    jenis1: r.jenis1 ?? null,
    penyakit2: r.penyakit2 ?? null,
    jenis2: r.jenis2 ?? null,
    penyakit3: r.penyakit3 ?? null,
    jenis3: r.jenis3 ?? null,
    terapi: r.terapi ?? null,
    dokterPemeriksa: r.dokterPemeriksa ?? null,
    perawat: r.perawat ?? null,
    catatan: r.catatan ?? null,
    dihapus: r.dihapus ?? false,
    arsip: r.arsip ?? false,
    arsipTahun: r.arsipTahun ?? null,
    dibuatPada: r.dibuatPada ?? new Date().toISOString(),
    diubahPada: r.diubahPada ?? null,
    createdAt: r.createdAt ?? new Date(),
  };
}

function toObservasiRow(r: ObservasiInsert): ObservasiRow {
  return {
    id: r.id,
    wbpId: r.wbpId ?? null,
    kunjunganId: r.kunjunganId ?? null,
    nama: r.nama,
    nik: r.nik ?? null,
    kamar: r.kamar ?? '',
    tanggalMulai: r.tanggalMulai,
    jamMulai: r.jamMulai,
    alasanObservasi: r.alasanObservasi,
    diagnosaAwal: r.diagnosaAwal ?? null,
    status: r.status ?? 'aktif',
    hasilAkhir: r.hasilAkhir ?? null,
    catatanAkhir: r.catatanAkhir ?? null,
    tanggalSelesai: r.tanggalSelesai ?? null,
    jamSelesai: r.jamSelesai ?? null,
    petugasMulai: r.petugasMulai ?? null,
    petugasSelesai: r.petugasSelesai ?? null,
    dihapus: r.dihapus ?? false,
    dibuatPada: r.dibuatPada ?? new Date().toISOString(),
    diubahPada: r.diubahPada ?? null,
    createdAt: r.createdAt ?? new Date(),
  };
}

function toObservasiLogRow(r: ObservasiLogInsert): ObservasiLogRow {
  return {
    id: r.id,
    observasiId: r.observasiId,
    tanggal: r.tanggal,
    jam: r.jam,
    tekananDarah: r.tekananDarah ?? null,
    suhu: r.suhu ?? null,
    nadi: r.nadi ?? null,
    pernapasan: r.pernapasan ?? null,
    spo2: r.spo2 ?? null,
    keluhan: r.keluhan ?? null,
    perkembangan: r.perkembangan ?? null,
    obatId: r.obatId ?? null,
    jumlahObat: r.jumlahObat ?? null,
    satuanObat: r.satuanObat ?? null,
    aturanObat: r.aturanObat ?? null,
    resepItems: r.resepItems ?? null,
    petugas: r.petugas ?? null,
    dibuatPada: r.dibuatPada ?? new Date().toISOString(),
    diubahPada: r.diubahPada ?? null,
    createdAt: r.createdAt ?? new Date(),
  };
}

type ObatMetaLite = {
  id: string;
  isiPerVialMl: number | null;
  satuanTerkecil: string;
};

function accumulateObservasiLogsBaseQty(
  logs: Array<{
    id?: string | null;
    obatId?: string | null;
    jumlahObat?: number | null;
    satuanObat?: string | null;
    aturanObat?: string | null;
    resepItems?: any;
  }>,
  obatMetaMap: Map<string, ObatMetaLite>,
  targetMap = new Map<string, number>()
): Map<string, number> {
  for (const l of logs) {
    const items = sanitizeObservasiResepItems(l.resepItems, {
      id: l.id,
      obat_id: l.obatId,
      jumlah_obat: l.jumlahObat,
      satuan_obat: l.satuanObat,
      aturan_obat: l.aturanObat,
    });
    for (const item of items) {
      if (item.potong_stok === false) continue;
      const meta = obatMetaMap.get(item.obat_id);
      const baseQty = convertResepQtyToBaseStock({
        jumlahDiberikan: item.jumlah_diberikan || 0,
        satuanPemberian: item.satuan_pemberian,
        potongStok: item.potong_stok,
        isiPerVialMl: meta?.isiPerVialMl ?? item.isi_per_vial_ml,
        satuanTerkecil: meta?.satuanTerkecil ?? item.satuan_terkecil,
      });
      if (baseQty > 0) {
        targetMap.set(item.obat_id, roundQty((targetMap.get(item.obat_id) ?? 0) + baseQty, 6));
      }
    }
  }
  return targetMap;
}

function collectObatIdsFromObservasiLogs(
  logs: Array<{
    id?: string | null;
    obatId?: string | null;
    jumlahObat?: number | null;
    satuanObat?: string | null;
    aturanObat?: string | null;
    resepItems?: any;
  }>
): string[] {
  const ids = new Set<string>();
  for (const l of logs) {
    const items = sanitizeObservasiResepItems(l.resepItems, {
      id: l.id,
      obat_id: l.obatId,
      jumlah_obat: l.jumlahObat,
      satuan_obat: l.satuanObat,
      aturan_obat: l.aturanObat,
    });
    for (const item of items) {
      if (item.obat_id) ids.add(item.obat_id);
    }
  }
  return Array.from(ids);
}

function applyMasterObatStockDeltasMem(deltaByObat: Map<string, number>) {
  for (const [obatId, delta] of deltaByObat.entries()) {
    if (Math.abs(delta) <= 1e-6) continue;
    const obat = memoryStore.masterObat.find((o) => o.id === obatId);
    if (obat) {
      obat.stokSaatIni = roundQty((obat.stokSaatIni ?? 0) + delta, 6);
    }
  }
}

async function applyMasterObatStockDeltasTx(tx: any, deltaByObat: Map<string, number>) {
  for (const [obatId, delta] of deltaByObat.entries()) {
    if (Math.abs(delta) <= 1e-6) continue;
    await tx
      .update(masterObat)
      .set({ stokSaatIni: sql`ROUND((${masterObat.stokSaatIni} + ${delta})::numeric, 6)::double precision` })
      .where(eq(masterObat.id, obatId));
  }
}

// Seed helpers
export async function seedPenyakitIfEmpty(records: PenyakitInsert[]) {
  if (!db) {
    if (memoryStore.penyakit.length === 0) {
      memoryStore.penyakit = records.map((r) => ({ ...r }));
    }
    return;
  }
  const activeDb = db;
  await withDbRetry(async () => {
    const existing = await activeDb.select({ id: daftarPenyakit.id }).from(daftarPenyakit).limit(1);
    if (existing.length === 0 && records.length > 0) {
      await activeDb.insert(daftarPenyakit).values(records).onConflictDoNothing();
    }
  });
}

export async function seedReferensiIfEmpty(records: ReferensiInsert[]) {
  if (!db) {
    if (memoryStore.referensi.length === 0) {
      memoryStore.referensi = records.map((r) => ({
        id: r.id,
        keluhan: r.keluhan,
        masukPenyakit: r.masukPenyakit ?? null,
        kodeIcd10: r.kodeIcd10 ?? null,
        namaIcd10: r.namaIcd10 ?? null,
        jenis: r.jenis ?? 'Tidak Menular',
        catatan: r.catatan ?? null,
      }));
    }
    return;
  }
  const activeDb = db;
  await withDbRetry(async () => {
    const existing = await activeDb.select({ id: referensiIcd10.id }).from(referensiIcd10).limit(1);
    if (existing.length === 0 && records.length > 0) {
      await activeDb.insert(referensiIcd10).values(records).onConflictDoNothing();
    }
  });
}

export async function seedWbpIfEmpty(records: WbpInsert[]) {
  if (!db) {
    if (memoryStore.wbp.length === 0) {
      memoryStore.wbp = records.map(toWbpRow);
    }
    return;
  }
  const activeDb = db;
  await withDbRetry(async () => {
    const existing = await activeDb.select({ id: wbp.id }).from(wbp).limit(1);
    if (existing.length === 0 && records.length > 0) {
      await activeDb.insert(wbp).values(records).onConflictDoNothing();
    }
  });
}

export async function seedKunjunganIfEmpty(records: KunjunganInsert[]) {
  if (!db) {
    if (memoryStore.kunjungan.length === 0) {
      memoryStore.kunjungan = records.map(toKunjunganRow);
    }
    return;
  }
  const activeDb = db;
  await withDbRetry(async () => {
    const existing = await activeDb.select({ id: kunjungan.id }).from(kunjungan).limit(1);
    if (existing.length === 0 && records.length > 0) {
      await activeDb.insert(kunjungan).values(records).onConflictDoNothing();
    }
  });
}

// WBP Queries
export async function getAllWbp() {
  if (!db) {
    return memoryStore.wbp;
  }
  const activeDb = db;
  try {
    return await withDbRetry(() => activeDb.select().from(wbp));
  } catch (error) {
    console.error('Failed to fetch WBP:', error);
    throw new Error('Failed to fetch WBP records from Cloud SQL.', { cause: error });
  }
}

export async function getAllKamtibWbp() {
  if (!db) {
    return memoryStore.wbp;
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb
        .select({
          id: wbp.id,
          no: wbp.no,
          nik: wbp.nik,
          noRegInstansi: wbp.noRegInstansi,
          nama: wbp.nama,
          jenisKelamin: wbp.jenisKelamin,
          tempatLahir: wbp.tempatLahir,
          tanggalLahir: wbp.tanggalLahir,
          alamat: wbp.alamat,
          pekerjaan: wbp.pekerjaan,
          jenisKejahatan: wbp.jenisKejahatan,
          kategori: wbp.kategori,
          lamaPidana: wbp.lamaPidana,
          tanggalMasuk: wbp.tanggalMasuk,
          tglEkspirasi: wbp.tglEkspirasi,
          blok: wbp.blok,
          kamar: wbp.kamar,
          kamarSidb: wbp.kamarSidb,
          lokasiSel: wbp.lokasiSel,
          statusData: wbp.statusData,
          perluDicek: wbp.perluDicek,
          statusArsip: wbp.statusArsip,
          alasanArsip: wbp.alasanArsip,
          tanggalArsip: wbp.tanggalArsip,
          catatanArsip: wbp.catatanArsip,
          kamarSejak: wbp.kamarSejak,
          catatanKamar11: wbp.catatanKamar11,
          catatanKamar11Pada: wbp.catatanKamar11Pada,
          catatanKamar11Oleh: wbp.catatanKamar11Oleh,
          sumberUpdate: wbp.sumberUpdate,
          terakhirDiperbarui: wbp.terakhirDiperbarui,
          dibuatPada: wbp.dibuatPada,
          createdAt: wbp.createdAt,
        })
        .from(wbp)
    );
  } catch (error) {
    console.error('Failed to fetch Kamtib WBP:', error);
    throw new Error('Failed to fetch WBP records from Cloud SQL.', { cause: error });
  }
}

export async function upsertWbpSingle(record: WbpInsert) {
  const res = await upsertWbpBatch([record]);
  return res[0];
}

export async function migrateLegacy2026BatchesInDb() {
  if (!db) {
    for (const item of memoryStore.wbp) {
      item.batchBpjs = normalizeBatchBpjsName(item.batchBpjs);
    }
    const rawSettings = memoryStore.pengaturan.get('app_settings');
    if (rawSettings && typeof rawSettings === 'object' && Array.isArray(rawSettings.batches)) {
      memoryStore.pengaturan.set('app_settings', {
        ...rawSettings,
        batches: normalizeBatchConfigs(rawSettings.batches),
      });
    }
    return;
  }
  const activeDb = db;
  await withDbRetry(async () => {
    const legacyMonths = ['Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    for (const month of legacyMonths) {
      await activeDb
        .update(wbp)
        .set({ batchBpjs: `${month} 2026` })
        .where(sql`LOWER(TRIM(COALESCE(${wbp.batchBpjs}, ''))) = ${month.toLowerCase()}`);
    }
    const settingsRes = await activeDb
      .select()
      .from(pengaturanApp)
      .where(eq(pengaturanApp.key, 'app_settings'))
      .limit(1);
    const rawSettings = settingsRes[0]?.value as Record<string, any> | undefined;
    if (rawSettings && typeof rawSettings === 'object' && Array.isArray(rawSettings.batches)) {
      const normalized = normalizeBatchConfigs(rawSettings.batches);
      if (JSON.stringify(normalized) !== JSON.stringify(rawSettings.batches)) {
        await activeDb
          .update(pengaturanApp)
          .set({ value: { ...rawSettings, batches: normalized } })
          .where(eq(pengaturanApp.key, 'app_settings'));
      }
    }
  });
}

export async function upsertWbpBatch(records: WbpInsert[]) {
  if (!records.length) return [];
  if (!db) {
    const updated: WbpRow[] = [];
    for (const r of records) {
      const idx = memoryStore.wbp.findIndex((item) => item.id === r.id);
      const row = toWbpRow(r);
      if (idx !== -1) {
        const existing = memoryStore.wbp[idx];
        memoryStore.wbp[idx] = {
          ...existing,
          ...row,
        };
        updated.push(memoryStore.wbp[idx]);
      } else {
        memoryStore.wbp.push(row);
        updated.push(row);
      }
    }
    return updated;
  }
  const activeDb = db;
  try {
    const chunkSize = 100;
    const results: WbpRow[] = [];
    for (let i = 0; i < records.length; i += chunkSize) {
      const chunk = records.slice(i, i + chunkSize);
      const res = await withDbRetry(() =>
        activeDb
          .insert(wbp)
          .values(chunk)
          .onConflictDoUpdate({
            target: wbp.id,
            set: {
              no: sql`excluded.no`,
              nama: sql`excluded.nama`,
              nik: sql`excluded.nik`,
              noRegInstansi: sql`excluded.no_reg_instansi`,
              jenisKelamin: sql`excluded.jenis_kelamin`,
              tempatLahir: sql`excluded.tempat_lahir`,
              tanggalLahir: sql`excluded.tanggal_lahir`,
              alamat: sql`excluded.alamat`,
              namaAyah: sql`excluded.nama_ayah`,
              namaIbu: sql`excluded.nama_ibu`,
              pekerjaan: sql`excluded.pekerjaan`,
              jenisKejahatan: sql`excluded.jenis_kejahatan`,
              kategori: sql`excluded.kategori`,
              lamaPidana: sql`excluded.lama_pidana`,
              tanggalMasuk: sql`excluded.tanggal_masuk`,
              tglEkspirasi: sql`excluded.tgl_ekspirasi`,
              blok: sql`excluded.blok`,
              kamar: sql`excluded.kamar`,
              kamarSidb: sql`excluded.kamar_sidb`,
              lokasiSel: sql`excluded.lokasi_sel`,
              tglSuratPenahanan: sql`excluded.tgl_surat_penahanan`,
              nomorSuratPenahanan: sql`excluded.nomor_surat_penahanan`,
              statusData: sql`excluded.status_data`,
              batchBpjs: sql`excluded.batch_bpjs`,
              statusSkrining: sql`excluded.status_skrining`,
              kendalaBpjs: sql`excluded.kendala_bpjs`,
              dasarPbi: sql`excluded.dasar_pbi`,
              catatanPenggabungan: sql`excluded.catatan_penggabungan`,
              perluDicek: sql`excluded.perlu_dicek`,
              sumberUpdate: sql`excluded.sumber_update`,
              terakhirDiperbarui: sql`excluded.terakhir_diperbarui`,
              dibuatPada: sql`COALESCE(wbp.dibuat_pada, excluded.dibuat_pada)`,
            },
          })
          .returning()
      );
      results.push(...res);
    }
    return results;
  } catch (error) {
    console.error('Failed to upsert WBP:', error);
    throw new Error('Failed to save WBP records.', { cause: error });
  }
}

export async function getWbpByIdFromDb(id: string): Promise<WbpRow | null> {
  if (!db) {
    return memoryStore.wbp.find((w) => w.id === id) || null;
  }
  const activeDb = db;
  try {
    const res = await withDbRetry(() =>
      activeDb.select().from(wbp).where(eq(wbp.id, id)).limit(1)
    );
    return res[0] || null;
  } catch (error) {
    console.error('Failed to fetch WBP by ID:', error);
    throw new Error('Failed to fetch WBP record.', { cause: error });
  }
}

export async function deleteWbpById(id: string) {
  if (!db) {
    const idx = memoryStore.wbp.findIndex((w) => w.id === id);
    if (idx === -1) return [];
    return memoryStore.wbp.splice(idx, 1);
  }
  const activeDb = db;
  try {
    return await withDbRetry(() => activeDb.delete(wbp).where(eq(wbp.id, id)).returning());
  } catch (error) {
    console.error('Failed to delete WBP:', error);
    throw new Error('Failed to delete WBP record.', { cause: error });
  }
}

// Kunjungan Queries
export function extractVisitYear(tanggal: string | null | undefined, arsipTahun?: number | null): number | null {
  if (typeof arsipTahun === 'number' && Number.isInteger(arsipTahun) && arsipTahun >= 2000 && arsipTahun <= 2100) {
    return arsipTahun;
  }
  const str = String(tanggal || '').trim();
  if (!str) return null;
  if (str.includes('/')) {
    const parts = str.split('/');
    if (parts.length === 3) {
      let y = parseInt(parts[2], 10);
      if (!Number.isNaN(y)) {
        if (y < 100) y += 2000;
        if (y >= 2000 && y <= 2100) return y;
      }
    }
  }
  if (str.includes('-')) {
    const clean = str.split('T')[0];
    const parts = clean.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      if (!Number.isNaN(y) && y >= 2000 && y <= 2100) return y;
    }
  }
  return null;
}

export async function getAllKunjungan() {
  if (!db) {
    return [...memoryStore.kunjungan].sort(
      (a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
    );
  }
  const activeDb = db;
  try {
    return await withDbRetry(() => activeDb.select().from(kunjungan).orderBy(desc(kunjungan.createdAt)));
  } catch (error) {
    console.error('Failed to fetch Kunjungan:', error);
    throw new Error('Failed to fetch Kunjungan records from Cloud SQL.', { cause: error });
  }
}

export async function getActiveKunjungan() {
  if (!db) {
    return [...memoryStore.kunjungan]
      .filter((k) => !k.arsip)
      .sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb
        .select()
        .from(kunjungan)
        .where(or(eq(kunjungan.arsip, false), isNull(kunjungan.arsip)))
        .orderBy(desc(kunjungan.createdAt))
    );
  } catch (error) {
    console.error('Failed to fetch active Kunjungan:', error);
    throw new Error('Failed to fetch active Kunjungan records from Cloud SQL.', { cause: error });
  }
}

export async function getActiveResepObat() {
  if (!db) {
    const archivedIds = new Set(memoryStore.kunjungan.filter((k) => k.arsip).map((k) => k.id));
    return memoryStore.resepObat.filter((r) => !archivedIds.has(r.kunjunganId));
  }
  const activeDb = db;
  try {
    const rows = await withDbRetry(() =>
      activeDb
        .select({ resep: resepObat })
        .from(resepObat)
        .innerJoin(kunjungan, eq(resepObat.kunjunganId, kunjungan.id))
        .where(or(eq(kunjungan.arsip, false), isNull(kunjungan.arsip)))
        .orderBy(desc(resepObat.createdAt))
    );
    return rows.map((r) => r.resep);
  } catch (error) {
    console.error('Failed to fetch active Resep Obat:', error);
    throw new Error('Failed to fetch active Resep Obat records from Cloud SQL.', { cause: error });
  }
}

export async function getArchiveYearSummary() {
  const activeDb = db;
  const [rows, mutasiRows] = !activeDb
    ? [
        memoryStore.kunjungan.map((k) => ({
          id: k.id,
          tanggal: k.tanggal,
          dihapus: k.dihapus,
          arsip: k.arsip,
          arsipTahun: k.arsipTahun,
        })),
        memoryStore.stokObatMutasi.map((m) => ({
          id: m.id,
          tanggal: m.tanggal,
          arsip: m.arsip,
          arsipTahun: m.arsipTahun,
        })),
      ]
    : await Promise.all([
        withDbRetry(() =>
          activeDb
            .select({
              id: kunjungan.id,
              tanggal: kunjungan.tanggal,
              dihapus: kunjungan.dihapus,
              arsip: kunjungan.arsip,
              arsipTahun: kunjungan.arsipTahun,
            })
            .from(kunjungan)
        ),
        withDbRetry(() =>
          activeDb
            .select({
              id: stokObatMutasi.id,
              tanggal: stokObatMutasi.tanggal,
              arsip: stokObatMutasi.arsip,
              arsipTahun: stokObatMutasi.arsipTahun,
            })
            .from(stokObatMutasi)
        ),
      ]);

  const byYear = new Map<
    number,
    {
      year: number;
      activeCount: number;
      archivedCount: number;
      deletedCount: number;
      mutasiActiveCount: number;
      mutasiArchivedCount: number;
    }
  >();

  const ensureBucket = (yr: number) => {
    let bucket = byYear.get(yr);
    if (!bucket) {
      bucket = {
        year: yr,
        activeCount: 0,
        archivedCount: 0,
        deletedCount: 0,
        mutasiActiveCount: 0,
        mutasiArchivedCount: 0,
      };
      byYear.set(yr, bucket);
    }
    return bucket;
  };

  for (const r of rows) {
    const yr = extractVisitYear(r.tanggal, r.arsipTahun);
    if (!yr) continue;
    const bucket = ensureBucket(yr);
    if (r.dihapus) {
      bucket.deletedCount += 1;
    } else if (r.arsip) {
      bucket.archivedCount += 1;
    } else {
      bucket.activeCount += 1;
    }
  }

  for (const m of mutasiRows) {
    const yr = extractVisitYear(m.tanggal, m.arsipTahun);
    if (!yr) continue;
    const bucket = ensureBucket(yr);
    if (m.arsip) {
      bucket.mutasiArchivedCount += 1;
    } else {
      bucket.mutasiActiveCount += 1;
    }
  }

  return Array.from(byYear.values()).sort((a, b) => b.year - a.year);
}

async function fetchResepForKunjunganIds(kunjunganIds: string[]): Promise<ResepObatRow[]> {
  if (kunjunganIds.length === 0) return [];
  if (!db) {
    const idSet = new Set(kunjunganIds);
    return memoryStore.resepObat.filter((r) => idSet.has(r.kunjunganId));
  }
  const activeDb = db;
  const results: ResepObatRow[] = [];
  const chunkSize = 200;
  for (let i = 0; i < kunjunganIds.length; i += chunkSize) {
    const chunk = kunjunganIds.slice(i, i + chunkSize);
    const rows = await withDbRetry(() =>
      activeDb
        .select()
        .from(resepObat)
        .where(inArray(resepObat.kunjunganId, chunk))
        .orderBy(desc(resepObat.createdAt))
    );
    results.push(...rows);
  }
  return results;
}

export async function archiveKunjunganByYear(
  year: number,
  scope: 'all' | 'kunjungan' | 'mutasi' = 'all'
) {
  const nowIso = new Date().toISOString();
  const archiveKunjungan = scope === 'all' || scope === 'kunjungan';
  const archiveMutasi = scope === 'all' || scope === 'mutasi';

  if (!db) {
    let archivedCount = 0;
    let archivedMutasiCount = 0;
    if (archiveKunjungan) {
      for (const k of memoryStore.kunjungan) {
        if (!k.arsip && extractVisitYear(k.tanggal) === year) {
          k.arsip = true;
          k.arsipTahun = year;
          k.diubahPada = nowIso;
          archivedCount += 1;
        }
      }
    }
    if (archiveMutasi) {
      for (const m of memoryStore.stokObatMutasi) {
        if (!m.arsip && extractVisitYear(m.tanggal) === year) {
          m.arsip = true;
          m.arsipTahun = year;
          archivedMutasiCount += 1;
        }
      }
    }
    return { year, archivedCount, archivedMutasiCount };
  }
  const activeDb = db;
  try {
    let archivedCount = 0;
    let archivedMutasiCount = 0;

    if (archiveKunjungan) {
      const candidates = await withDbRetry(() =>
        activeDb
          .select({ id: kunjungan.id, tanggal: kunjungan.tanggal })
          .from(kunjungan)
          .where(or(eq(kunjungan.arsip, false), isNull(kunjungan.arsip)))
      );
      const idsToArchive = candidates
        .filter((row) => extractVisitYear(row.tanggal) === year)
        .map((row) => row.id);

      const chunkSize = 200;
      for (let i = 0; i < idsToArchive.length; i += chunkSize) {
        const chunk = idsToArchive.slice(i, i + chunkSize);
        await withDbRetry(() =>
          activeDb
            .update(kunjungan)
            .set({ arsip: true, arsipTahun: year, diubahPada: nowIso })
            .where(inArray(kunjungan.id, chunk))
        );
      }
      archivedCount = idsToArchive.length;
    }

    if (archiveMutasi) {
      const mutasiCandidates = await withDbRetry(() =>
        activeDb
          .select({ id: stokObatMutasi.id, tanggal: stokObatMutasi.tanggal })
          .from(stokObatMutasi)
          .where(or(eq(stokObatMutasi.arsip, false), isNull(stokObatMutasi.arsip)))
      );
      const mutasiIdsToArchive = mutasiCandidates
        .filter((row) => extractVisitYear(row.tanggal) === year)
        .map((row) => row.id);

      const chunkSize = 200;
      for (let i = 0; i < mutasiIdsToArchive.length; i += chunkSize) {
        const chunk = mutasiIdsToArchive.slice(i, i + chunkSize);
        await withDbRetry(() =>
          activeDb
            .update(stokObatMutasi)
            .set({ arsip: true, arsipTahun: year })
            .where(inArray(stokObatMutasi.id, chunk))
        );
      }
      archivedMutasiCount = mutasiIdsToArchive.length;
    }

    return { year, archivedCount, archivedMutasiCount };
  } catch (error) {
    console.error(`Failed to archive data for year ${year}:`, error);
    throw new Error(`Failed to archive data for year ${year}.`, { cause: error });
  }
}

export async function restoreArchivedKunjunganByYear(
  year: number,
  scope: 'all' | 'kunjungan' | 'mutasi' = 'all'
) {
  const nowIso = new Date().toISOString();
  const restoreKunjungan = scope === 'all' || scope === 'kunjungan';
  const restoreMutasi = scope === 'all' || scope === 'mutasi';

  if (!db) {
    let restoredCount = 0;
    let restoredMutasiCount = 0;
    if (restoreKunjungan) {
      for (const k of memoryStore.kunjungan) {
        if (k.arsip && (k.arsipTahun ?? extractVisitYear(k.tanggal)) === year) {
          k.arsip = false;
          k.arsipTahun = null;
          k.diubahPada = nowIso;
          restoredCount += 1;
        }
      }
    }
    if (restoreMutasi) {
      for (const m of memoryStore.stokObatMutasi) {
        if (m.arsip && (m.arsipTahun ?? extractVisitYear(m.tanggal)) === year) {
          m.arsip = false;
          m.arsipTahun = null;
          restoredMutasiCount += 1;
        }
      }
    }
    return { year, restoredCount, restoredMutasiCount };
  }
  const activeDb = db;
  try {
    let restoredCount = 0;
    let restoredMutasiCount = 0;

    if (restoreKunjungan) {
      const candidates = await withDbRetry(() =>
        activeDb
          .select({ id: kunjungan.id, tanggal: kunjungan.tanggal, arsipTahun: kunjungan.arsipTahun })
          .from(kunjungan)
          .where(eq(kunjungan.arsip, true))
      );
      const idsToRestore = candidates
        .filter((row) => (row.arsipTahun ?? extractVisitYear(row.tanggal)) === year)
        .map((row) => row.id);

      const chunkSize = 200;
      for (let i = 0; i < idsToRestore.length; i += chunkSize) {
        const chunk = idsToRestore.slice(i, i + chunkSize);
        await withDbRetry(() =>
          activeDb
            .update(kunjungan)
            .set({ arsip: false, arsipTahun: null, diubahPada: nowIso })
            .where(inArray(kunjungan.id, chunk))
        );
      }
      restoredCount = idsToRestore.length;
    }

    if (restoreMutasi) {
      const mutasiCandidates = await withDbRetry(() =>
        activeDb
          .select({ id: stokObatMutasi.id, tanggal: stokObatMutasi.tanggal, arsipTahun: stokObatMutasi.arsipTahun })
          .from(stokObatMutasi)
          .where(eq(stokObatMutasi.arsip, true))
      );
      const mutasiIdsToRestore = mutasiCandidates
        .filter((row) => (row.arsipTahun ?? extractVisitYear(row.tanggal)) === year)
        .map((row) => row.id);

      const chunkSize = 200;
      for (let i = 0; i < mutasiIdsToRestore.length; i += chunkSize) {
        const chunk = mutasiIdsToRestore.slice(i, i + chunkSize);
        await withDbRetry(() =>
          activeDb
            .update(stokObatMutasi)
            .set({ arsip: false, arsipTahun: null })
            .where(inArray(stokObatMutasi.id, chunk))
        );
      }
      restoredMutasiCount = mutasiIdsToRestore.length;
    }

    return { year, restoredCount, restoredMutasiCount };
  } catch (error) {
    console.error(`Failed to restore archived data for year ${year}:`, error);
    throw new Error(`Failed to restore archived data for year ${year}.`, { cause: error });
  }
}

export async function getArchivedKunjunganByYear(
  year: number,
  options?: { includeActive?: boolean }
) {
  const includeActive = Boolean(options?.includeActive);
  const activeDb = db;
  const [rows, mutasiRows] = !activeDb
    ? [
        memoryStore.kunjungan
          .filter((k) => (includeActive ? !k.dihapus : Boolean(k.arsip) && !k.dihapus))
          .sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)),
        memoryStore.stokObatMutasi
          .filter((m) => (includeActive ? true : Boolean(m.arsip)))
          .sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)),
      ]
    : await Promise.all([
        withDbRetry(() =>
          activeDb
            .select()
            .from(kunjungan)
            .where(
              includeActive
                ? or(eq(kunjungan.dihapus, false), isNull(kunjungan.dihapus))
                : and(eq(kunjungan.arsip, true), or(eq(kunjungan.dihapus, false), isNull(kunjungan.dihapus)))
            )
            .orderBy(desc(kunjungan.createdAt))
        ),
        withDbRetry(() =>
          activeDb
            .select()
            .from(stokObatMutasi)
            .where(includeActive ? undefined : eq(stokObatMutasi.arsip, true))
            .orderBy(desc(stokObatMutasi.createdAt))
        ),
      ]);

  const matched = rows.filter((row) => (row.arsipTahun ?? extractVisitYear(row.tanggal)) === year);
  const matchedMutasi = mutasiRows.filter(
    (row) => (row.arsipTahun ?? extractVisitYear(row.tanggal)) === year
  );
  const resep = await fetchResepForKunjunganIds(matched.map((r) => r.id));
  return { kunjungan: matched, resep, stokMutasi: matchedMutasi };
}

export async function getArchivedKunjunganForPatient(params: {
  wbpId?: string;
  nik?: string;
  nama?: string;
}) {
  const cleanWbpId = (params.wbpId || '').trim();
  const cleanNik = (params.nik || '').trim().toLowerCase();
  const cleanNama = (params.nama || '').trim().toLowerCase();
  if (!cleanWbpId && !cleanNik && !cleanNama) {
    return { kunjungan: [], resep: [] };
  }

  let matched: KunjunganRow[] = [];
  if (!db) {
    matched = memoryStore.kunjungan.filter((k) => {
      if (!k.arsip || k.dihapus) return false;
      const kNik = (k.nik || '').trim().toLowerCase();
      const kNama = (k.nama || '').trim().toLowerCase();
      return (
        (cleanWbpId !== '' && k.wbpId === cleanWbpId) ||
        (cleanNik !== '' && kNik === cleanNik) ||
        (cleanNama !== '' && kNama === cleanNama)
      );
    });
  } else {
    const activeDb = db;
    const filters: SQL[] = [];
    if (cleanWbpId) filters.push(eq(kunjungan.wbpId, cleanWbpId));
    if (cleanNik) filters.push(sql`LOWER(TRIM(${kunjungan.nik})) = ${cleanNik}`);
    if (cleanNama) filters.push(sql`LOWER(TRIM(${kunjungan.nama})) = ${cleanNama}`);

    matched = await withDbRetry(() =>
      activeDb
        .select()
        .from(kunjungan)
        .where(
          and(
            eq(kunjungan.arsip, true),
            or(eq(kunjungan.dihapus, false), isNull(kunjungan.dihapus)),
            or(...filters)
          )
        )
        .orderBy(desc(kunjungan.createdAt))
    );
  }

  const resep = await fetchResepForKunjunganIds(matched.map((r) => r.id));
  return { kunjungan: matched, resep };
}

export async function insertKunjungan(record: KunjunganInsert) {
  if (!db) {
    const row = toKunjunganRow(record);
    const existingIdx = memoryStore.kunjungan.findIndex((k) => k.id === row.id);
    if (existingIdx !== -1) {
      const prev = memoryStore.kunjungan[existingIdx];
      memoryStore.kunjungan[existingIdx] = {
        ...prev,
        ...row,
      };
      return memoryStore.kunjungan[existingIdx];
    }
    memoryStore.kunjungan.unshift(row);
    return row;
  }
  const activeDb = db;
  try {
    const result = await withDbRetry(() =>
      activeDb
        .insert(kunjungan)
        .values(record)
        .onConflictDoUpdate({
          target: kunjungan.id,
          set: {
            tanggal: sql`excluded.tanggal`,
            jamKunjungan: sql`COALESCE(excluded.jam_kunjungan, kunjungan.jam_kunjungan)`,
            wbpId: sql`excluded.wbp_id`,
            nama: sql`excluded.nama`,
            nik: sql`excluded.nik`,
            kamar: sql`excluded.kamar`,
            keluhan1: sql`excluded.keluhan1`,
            keluhan2: sql`excluded.keluhan2`,
            keluhan3: sql`excluded.keluhan3`,
            penyakit1: sql`excluded.penyakit1`,
            jenis1: sql`excluded.jenis1`,
            penyakit2: sql`excluded.penyakit2`,
            jenis2: sql`excluded.jenis2`,
            penyakit3: sql`excluded.penyakit3`,
            jenis3: sql`excluded.jenis3`,
            terapi: sql`excluded.terapi`,
            dokterPemeriksa: sql`excluded.dokter_pemeriksa`,
            perawat: sql`excluded.perawat`,
            catatan: sql`excluded.catatan`,
            dihapus: sql`excluded.dihapus`,
            arsip: sql`excluded.arsip`,
            arsipTahun: sql`excluded.arsip_tahun`,
            diubahPada: sql`excluded.diubah_pada`,
          },
        })
        .returning()
    );
    return result[0];
  } catch (error) {
    console.error('Failed to insert Kunjungan:', error);
    throw new Error('Failed to record visit.', { cause: error });
  }
}

export async function getKunjunganByIdFromDb(id: string): Promise<KunjunganRow | null> {
  if (!db) {
    return memoryStore.kunjungan.find((k) => k.id === id) || null;
  }
  const activeDb = db;
  try {
    const res = await withDbRetry(() =>
      activeDb.select().from(kunjungan).where(eq(kunjungan.id, id)).limit(1)
    );
    return res[0] || null;
  } catch (error) {
    console.error('Failed to fetch Kunjungan by ID:', error);
    throw new Error('Failed to fetch Kunjungan record.', { cause: error });
  }
}

export async function updateKunjunganById(id: string, updates: Partial<KunjunganInsert>) {
  if (!db) {
    const idx = memoryStore.kunjungan.findIndex((k) => k.id === id);
    if (idx === -1) return null;
    memoryStore.kunjungan[idx] = { ...memoryStore.kunjungan[idx], ...updates };
    return memoryStore.kunjungan[idx];
  }
  const activeDb = db;
  try {
    const result = await withDbRetry(() =>
      activeDb
        .update(kunjungan)
        .set(updates)
        .where(eq(kunjungan.id, id))
        .returning()
    );
    return result[0] || null;
  } catch (error) {
    console.error('Failed to update Kunjungan:', error);
    throw new Error('Failed to update visit.', { cause: error });
  }
}

export async function insertKunjunganBatch(records: KunjunganInsert[]) {
  if (!records.length) return [];
  if (!db) {
    const existingIds = new Set(memoryStore.kunjungan.map((k) => k.id));
    const inserted: KunjunganRow[] = [];
    for (const r of records) {
      if (!existingIds.has(r.id)) {
        const row = toKunjunganRow(r);
        memoryStore.kunjungan.push(row);
        existingIds.add(row.id);
        inserted.push(row);
      }
    }
    return inserted;
  }
  const activeDb = db;
  try {
    const chunkSize = 100;
    const results = [];
    for (let i = 0; i < records.length; i += chunkSize) {
      const chunk = records.slice(i, i + chunkSize);
      const res = await withDbRetry(() =>
        activeDb.insert(kunjungan).values(chunk).onConflictDoNothing().returning()
      );
      results.push(...res);
    }
    return results;
  } catch (error) {
    console.error('Failed to batch insert Kunjungan:', error);
    throw new Error('Failed to record batch visits.', { cause: error });
  }
}

export async function clearAllKunjunganFromDb() {
  if (!db) {
    const deleted = [...memoryStore.kunjungan];
    const activeVisitIds = new Set(
      memoryStore.kunjungan.filter((k) => !k.dihapus).map((k) => k.id)
    );
    const metaMap = new Map(memoryStore.masterObat.map((m) => [m.id, m]));
    const restoreMap = new Map<string, number>();

    for (const r of memoryStore.resepObat) {
      if (!activeVisitIds.has(r.kunjunganId) || r.potongStok === false) continue;
      const meta = metaMap.get(r.obatId);
      const baseQty = convertResepQtyToBaseStock({
        jumlahDiberikan: r.jumlahDiberikan || 0,
        satuanPemberian: r.satuanPemberian,
        potongStok: r.potongStok,
        isiPerVialMl: meta?.isiPerVialMl ?? 0,
        satuanTerkecil: meta?.satuanTerkecil,
      });
      if (baseQty > 0) {
        restoreMap.set(r.obatId, roundQty((restoreMap.get(r.obatId) ?? 0) + baseQty, 6));
      }
    }

    const linkedObs = memoryStore.observasi.filter((o) =>
      Boolean(o.kunjunganId && o.kunjunganId.trim())
    );
    if (linkedObs.length > 0) {
      const activeLinkedObsIds = new Set(linkedObs.filter((o) => !o.dihapus).map((o) => o.id));
      const activeLinkedLogs = memoryStore.observasiLogs.filter((l) =>
        activeLinkedObsIds.has(l.observasiId)
      );
      accumulateObservasiLogsBaseQty(activeLinkedLogs, metaMap, restoreMap);

      const linkedObsIds = new Set(linkedObs.map((o) => o.id));
      memoryStore.observasiLogs = memoryStore.observasiLogs.filter(
        (l) => !linkedObsIds.has(l.observasiId)
      );
      memoryStore.observasi = memoryStore.observasi.filter((o) => !linkedObsIds.has(o.id));
    }

    applyMasterObatStockDeltasMem(restoreMap);
    memoryStore.kunjungan = [];
    memoryStore.resepObat = [];
    return deleted;
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const [activeVisits, allReseps, linkedObs] = await Promise.all([
          tx
            .select({ id: kunjungan.id })
            .from(kunjungan)
            .where(or(eq(kunjungan.dihapus, false), isNull(kunjungan.dihapus))),
          tx.select().from(resepObat),
          tx
            .select({ id: observasi.id, dihapus: observasi.dihapus })
            .from(observasi)
            .where(and(isNotNull(observasi.kunjunganId), ne(observasi.kunjunganId, ''))),
        ]);

        const activeVisitIds = new Set(activeVisits.map((v) => v.id));
        const activeLinkedObsIds = linkedObs.filter((o) => !o.dihapus).map((o) => o.id);
        const linkedLogs =
          activeLinkedObsIds.length > 0
            ? await tx
                .select()
                .from(observasiLogs)
                .where(inArray(observasiLogs.observasiId, activeLinkedObsIds))
            : [];

        const involvedObatIds = Array.from(
          new Set([
            ...allReseps
              .filter((r) => activeVisitIds.has(r.kunjunganId) && r.potongStok !== false)
              .map((r) => r.obatId),
            ...collectObatIdsFromObservasiLogs(linkedLogs),
          ])
        );

        if (involvedObatIds.length > 0) {
          const metaRows = await tx
            .select({
              id: masterObat.id,
              isiPerVialMl: masterObat.isiPerVialMl,
              satuanTerkecil: masterObat.satuanTerkecil,
            })
            .from(masterObat)
            .where(inArray(masterObat.id, involvedObatIds));
          const metaMap = new Map(metaRows.map((m) => [m.id, m]));
          const restoreMap = new Map<string, number>();

          for (const r of allReseps) {
            if (!activeVisitIds.has(r.kunjunganId) || r.potongStok === false) continue;
            const meta = metaMap.get(r.obatId);
            const baseQty = convertResepQtyToBaseStock({
              jumlahDiberikan: r.jumlahDiberikan || 0,
              satuanPemberian: r.satuanPemberian,
              potongStok: r.potongStok,
              isiPerVialMl: meta?.isiPerVialMl ?? 0,
              satuanTerkecil: meta?.satuanTerkecil,
            });
            if (baseQty > 0) {
              restoreMap.set(r.obatId, roundQty((restoreMap.get(r.obatId) ?? 0) + baseQty, 6));
            }
          }

          accumulateObservasiLogsBaseQty(linkedLogs, metaMap, restoreMap);
          await applyMasterObatStockDeltasTx(tx, restoreMap);
        }

        const linkedObsIds = linkedObs.map((o) => o.id);
        if (linkedObsIds.length > 0) {
          await tx.delete(observasiLogs).where(inArray(observasiLogs.observasiId, linkedObsIds));
          await tx.delete(observasi).where(inArray(observasi.id, linkedObsIds));
        }
        await tx.delete(resepObat);
        return await tx.delete(kunjungan).returning();
      });
    });
  } catch (error) {
    console.error('Failed to clear kunjungan from db:', error);
    throw new Error('Failed to clear kunjungan records.', { cause: error });
  }
}

export async function clearAllWbpFromDb() {
  if (!db) {
    const deleted = [...memoryStore.wbp];
    memoryStore.observasiLogs = [];
    memoryStore.observasi = [];
    memoryStore.resepObat = [];
    memoryStore.kunjungan = [];
    memoryStore.wbp = [];
    return deleted;
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        await tx.delete(observasiLogs);
        await tx.delete(observasi);
        await tx.delete(resepObat);
        await tx.delete(kunjungan);
        return await tx.delete(wbp).returning();
      });
    });
  } catch (error) {
    console.error('Failed to clear wbp from db:', error);
    throw new Error('Failed to clear WBP records.', { cause: error });
  }
}

export async function softDeleteKunjungan(id: string) {
  if (!db) {
    const idx = memoryStore.kunjungan.findIndex((k) => k.id === id);
    if (idx === -1) return [];
    const nowIso = new Date().toISOString();
    const wasDeleted = Boolean(memoryStore.kunjungan[idx].dihapus);
    memoryStore.kunjungan[idx].dihapus = true;
    memoryStore.kunjungan[idx].diubahPada = nowIso;
    if (!wasDeleted) {
      const visitResep = memoryStore.resepObat.filter((r) => r.kunjunganId === id);
      for (const r of visitResep) {
        if (r.potongStok === false) continue;
        const obat = memoryStore.masterObat.find((o) => o.id === r.obatId);
        if (obat) {
          const baseQty = convertResepQtyToBaseStock({
            jumlahDiberikan: r.jumlahDiberikan || 0,
            satuanPemberian: r.satuanPemberian,
            potongStok: r.potongStok,
            isiPerVialMl: obat.isiPerVialMl,
            satuanTerkecil: obat.satuanTerkecil,
          });
          obat.stokSaatIni = roundQty((obat.stokSaatIni ?? 0) + baseQty, 6);
        }
      }
    }
    const linkedObs = memoryStore.observasi.filter((o) => o.kunjunganId === id && !o.dihapus);
    if (linkedObs.length > 0) {
      const linkedObsIds = new Set(linkedObs.map((o) => o.id));
      for (const o of linkedObs) {
        o.dihapus = true;
        o.diubahPada = nowIso;
      }
      const linkedLogs = memoryStore.observasiLogs.filter((l) => linkedObsIds.has(l.observasiId));
      const metaMap = new Map(memoryStore.masterObat.map((m) => [m.id, m]));
      const restoreMap = accumulateObservasiLogsBaseQty(linkedLogs, metaMap);
      applyMasterObatStockDeltasMem(restoreMap);
    }
    return [memoryStore.kunjungan[idx]];
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const nowIso = new Date().toISOString();
        const existing = await tx.select().from(kunjungan).where(eq(kunjungan.id, id)).limit(1);
        if (existing.length === 0) return [];
        const wasDeleted = Boolean(existing[0].dihapus);

        const updated = await tx
          .update(kunjungan)
          .set({ dihapus: true, diubahPada: nowIso })
          .where(eq(kunjungan.id, id))
          .returning();

        const restoreByObat = new Map<string, number>();

        if (!wasDeleted) {
          const visitResep = await tx
            .select()
            .from(resepObat)
            .where(eq(resepObat.kunjunganId, id));
          const obatIds = Array.from(new Set(visitResep.map((r) => r.obatId).filter(Boolean)));
          const obatMetaRows =
            obatIds.length > 0
              ? await tx
                  .select({
                    id: masterObat.id,
                    isiPerVialMl: masterObat.isiPerVialMl,
                    satuanTerkecil: masterObat.satuanTerkecil,
                  })
                  .from(masterObat)
                  .where(inArray(masterObat.id, obatIds))
              : [];
          const obatMetaMap = new Map(obatMetaRows.map((m) => [m.id, m]));
          for (const r of visitResep) {
            if (r.potongStok === false) continue;
            const meta = obatMetaMap.get(r.obatId);
            const baseQty = convertResepQtyToBaseStock({
              jumlahDiberikan: r.jumlahDiberikan || 0,
              satuanPemberian: r.satuanPemberian,
              potongStok: r.potongStok,
              isiPerVialMl: meta?.isiPerVialMl,
              satuanTerkecil: meta?.satuanTerkecil,
            });
            if (baseQty > 0) {
              restoreByObat.set(r.obatId, roundQty((restoreByObat.get(r.obatId) ?? 0) + baseQty, 6));
            }
          }
        }

        // Cascade soft-delete to linked active observasi sessions & restore their log medicine stock
        const linkedObs = await tx
          .select({ id: observasi.id })
          .from(observasi)
          .where(
            and(
              eq(observasi.kunjunganId, id),
              or(eq(observasi.dihapus, false), isNull(observasi.dihapus))
            )
          );
        if (linkedObs.length > 0) {
          const linkedObsIds = linkedObs.map((o) => o.id);
          await tx
            .update(observasi)
            .set({ dihapus: true, diubahPada: nowIso })
            .where(inArray(observasi.id, linkedObsIds));
          const linkedLogs = await tx
            .select()
            .from(observasiLogs)
            .where(inArray(observasiLogs.observasiId, linkedObsIds));
          const logObatIds = collectObatIdsFromObservasiLogs(linkedLogs);
          const logObatMetaRows =
            logObatIds.length > 0
              ? await tx
                  .select({
                    id: masterObat.id,
                    isiPerVialMl: masterObat.isiPerVialMl,
                    satuanTerkecil: masterObat.satuanTerkecil,
                  })
                  .from(masterObat)
                  .where(inArray(masterObat.id, logObatIds))
              : [];
          const logObatMetaMap = new Map(logObatMetaRows.map((m) => [m.id, m]));
          accumulateObservasiLogsBaseQty(linkedLogs, logObatMetaMap, restoreByObat);
        }

        await applyMasterObatStockDeltasTx(tx, restoreByObat);
        return updated;
      });
    });
  } catch (error) {
    console.error('Failed to delete visit:', error);
    throw new Error('Failed to delete visit.', { cause: error });
  }
}

export async function restoreKunjunganById(id: string) {
  if (!db) {
    const idx = memoryStore.kunjungan.findIndex((k) => k.id === id);
    if (idx === -1) return [];
    const nowIso = new Date().toISOString();
    const wasDeleted = Boolean(memoryStore.kunjungan[idx].dihapus);
    memoryStore.kunjungan[idx].dihapus = false;
    memoryStore.kunjungan[idx].diubahPada = nowIso;
    if (wasDeleted) {
      const visitResep = memoryStore.resepObat.filter((r) => r.kunjunganId === id);
      for (const r of visitResep) {
        if (r.potongStok === false) continue;
        const obat = memoryStore.masterObat.find((o) => o.id === r.obatId);
        if (obat) {
          const baseQty = convertResepQtyToBaseStock({
            jumlahDiberikan: r.jumlahDiberikan || 0,
            satuanPemberian: r.satuanPemberian,
            potongStok: r.potongStok,
            isiPerVialMl: obat.isiPerVialMl,
            satuanTerkecil: obat.satuanTerkecil,
          });
          obat.stokSaatIni = roundQty((obat.stokSaatIni ?? 0) - baseQty, 6);
        }
      }
      const linkedObs = memoryStore.observasi.filter((o) => o.kunjunganId === id && Boolean(o.dihapus));
      if (linkedObs.length > 0) {
        const linkedObsIds = new Set(linkedObs.map((o) => o.id));
        for (const o of linkedObs) {
          o.dihapus = false;
          o.diubahPada = nowIso;
        }
        const linkedLogs = memoryStore.observasiLogs.filter((l) => linkedObsIds.has(l.observasiId));
        const metaMap = new Map(memoryStore.masterObat.map((m) => [m.id, m]));
        const deductMap = accumulateObservasiLogsBaseQty(linkedLogs, metaMap);
        const negativeDeltas = new Map<string, number>();
        for (const [obatId, qty] of deductMap.entries()) {
          negativeDeltas.set(obatId, -qty);
        }
        applyMasterObatStockDeltasMem(negativeDeltas);
      }
    }
    return [memoryStore.kunjungan[idx]];
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const nowIso = new Date().toISOString();
        const existing = await tx.select().from(kunjungan).where(eq(kunjungan.id, id)).limit(1);
        if (existing.length === 0) return [];
        const wasDeleted = Boolean(existing[0].dihapus);

        const updated = await tx
          .update(kunjungan)
          .set({ dihapus: false, diubahPada: nowIso })
          .where(eq(kunjungan.id, id))
          .returning();

        if (wasDeleted) {
          const deductByObat = new Map<string, number>();
          const visitResep = await tx
            .select()
            .from(resepObat)
            .where(eq(resepObat.kunjunganId, id));
          const obatIds = Array.from(new Set(visitResep.map((r) => r.obatId).filter(Boolean)));
          const obatMetaRows =
            obatIds.length > 0
              ? await tx
                  .select({
                    id: masterObat.id,
                    isiPerVialMl: masterObat.isiPerVialMl,
                    satuanTerkecil: masterObat.satuanTerkecil,
                  })
                  .from(masterObat)
                  .where(inArray(masterObat.id, obatIds))
              : [];
          const obatMetaMap = new Map(obatMetaRows.map((m) => [m.id, m]));
          for (const r of visitResep) {
            if (r.potongStok === false) continue;
            const meta = obatMetaMap.get(r.obatId);
            const baseQty = convertResepQtyToBaseStock({
              jumlahDiberikan: r.jumlahDiberikan || 0,
              satuanPemberian: r.satuanPemberian,
              potongStok: r.potongStok,
              isiPerVialMl: meta?.isiPerVialMl,
              satuanTerkecil: meta?.satuanTerkecil,
            });
            if (baseQty > 0) {
              deductByObat.set(r.obatId, roundQty((deductByObat.get(r.obatId) ?? 0) + baseQty, 6));
            }
          }

          // Cascade restore to linked soft-deleted observasi sessions & re-deduct their log medicine stock
          const linkedObs = await tx
            .select({ id: observasi.id })
            .from(observasi)
            .where(and(eq(observasi.kunjunganId, id), eq(observasi.dihapus, true)));
          if (linkedObs.length > 0) {
            const linkedObsIds = linkedObs.map((o) => o.id);
            await tx
              .update(observasi)
              .set({ dihapus: false, diubahPada: nowIso })
              .where(inArray(observasi.id, linkedObsIds));
            const linkedLogs = await tx
              .select()
              .from(observasiLogs)
              .where(inArray(observasiLogs.observasiId, linkedObsIds));
            const logObatIds = collectObatIdsFromObservasiLogs(linkedLogs);
            const logObatMetaRows =
              logObatIds.length > 0
                ? await tx
                    .select({
                      id: masterObat.id,
                      isiPerVialMl: masterObat.isiPerVialMl,
                      satuanTerkecil: masterObat.satuanTerkecil,
                    })
                    .from(masterObat)
                    .where(inArray(masterObat.id, logObatIds))
                : [];
            const logObatMetaMap = new Map(logObatMetaRows.map((m) => [m.id, m]));
            accumulateObservasiLogsBaseQty(linkedLogs, logObatMetaMap, deductByObat);
          }

          const negativeDeltas = new Map<string, number>();
          for (const [obatId, qty] of deductByObat.entries()) {
            negativeDeltas.set(obatId, -qty);
          }
          await applyMasterObatStockDeltasTx(tx, negativeDeltas);
        }
        return updated;
      });
    });
  } catch (error) {
    console.error('Failed to restore visit:', error);
    throw new Error('Failed to restore visit.', { cause: error });
  }
}

export async function permanentDeleteKunjunganById(id: string) {
  if (!db) {
    const idx = memoryStore.kunjungan.findIndex((k) => k.id === id);
    if (idx === -1) return [];
    const wasDeleted = Boolean(memoryStore.kunjungan[idx].dihapus);
    const visitResep = memoryStore.resepObat.filter((r) => r.kunjunganId === id);
    if (!wasDeleted) {
      for (const r of visitResep) {
        if (r.potongStok === false) continue;
        const obat = memoryStore.masterObat.find((o) => o.id === r.obatId);
        if (obat) {
          const baseQty = convertResepQtyToBaseStock({
            jumlahDiberikan: r.jumlahDiberikan || 0,
            satuanPemberian: r.satuanPemberian,
            potongStok: r.potongStok,
            isiPerVialMl: obat.isiPerVialMl,
            satuanTerkecil: obat.satuanTerkecil,
          });
          obat.stokSaatIni = roundQty((obat.stokSaatIni ?? 0) + baseQty, 6);
        }
      }
    }
    const linkedObs = memoryStore.observasi.filter((o) => o.kunjunganId === id);
    if (linkedObs.length > 0) {
      const activeLinkedObsIds = new Set(linkedObs.filter((o) => !o.dihapus).map((o) => o.id));
      if (activeLinkedObsIds.size > 0) {
        const activeLogs = memoryStore.observasiLogs.filter((l) =>
          activeLinkedObsIds.has(l.observasiId)
        );
        const metaMap = new Map(memoryStore.masterObat.map((m) => [m.id, m]));
        const restoreMap = accumulateObservasiLogsBaseQty(activeLogs, metaMap);
        applyMasterObatStockDeltasMem(restoreMap);
      }
      const allLinkedIds = new Set(linkedObs.map((o) => o.id));
      memoryStore.observasiLogs = memoryStore.observasiLogs.filter(
        (l) => !allLinkedIds.has(l.observasiId)
      );
      memoryStore.observasi = memoryStore.observasi.filter((o) => !allLinkedIds.has(o.id));
    }
    memoryStore.resepObat = memoryStore.resepObat.filter((r) => r.kunjunganId !== id);
    return memoryStore.kunjungan.splice(idx, 1);
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const existing = await tx.select().from(kunjungan).where(eq(kunjungan.id, id)).limit(1);
        const restoreByObat = new Map<string, number>();

        if (existing.length > 0 && !existing[0].dihapus) {
          const visitResep = await tx
            .select()
            .from(resepObat)
            .where(eq(resepObat.kunjunganId, id));
          const obatIds = Array.from(new Set(visitResep.map((r) => r.obatId).filter(Boolean)));
          const obatMetaRows =
            obatIds.length > 0
              ? await tx
                  .select({
                    id: masterObat.id,
                    isiPerVialMl: masterObat.isiPerVialMl,
                    satuanTerkecil: masterObat.satuanTerkecil,
                  })
                  .from(masterObat)
                  .where(inArray(masterObat.id, obatIds))
              : [];
          const obatMetaMap = new Map(obatMetaRows.map((m) => [m.id, m]));
          for (const r of visitResep) {
            if (r.potongStok === false) continue;
            const meta = obatMetaMap.get(r.obatId);
            const baseQty = convertResepQtyToBaseStock({
              jumlahDiberikan: r.jumlahDiberikan || 0,
              satuanPemberian: r.satuanPemberian,
              potongStok: r.potongStok,
              isiPerVialMl: meta?.isiPerVialMl,
              satuanTerkecil: meta?.satuanTerkecil,
            });
            if (baseQty > 0) {
              restoreByObat.set(r.obatId, roundQty((restoreByObat.get(r.obatId) ?? 0) + baseQty, 6));
            }
          }
        }

        const linkedObs = await tx
          .select({ id: observasi.id, dihapus: observasi.dihapus })
          .from(observasi)
          .where(eq(observasi.kunjunganId, id));
        if (linkedObs.length > 0) {
          const activeLinkedIds = linkedObs.filter((o) => !o.dihapus).map((o) => o.id);
          if (activeLinkedIds.length > 0) {
            const activeLogs = await tx
              .select()
              .from(observasiLogs)
              .where(inArray(observasiLogs.observasiId, activeLinkedIds));
            const logObatIds = collectObatIdsFromObservasiLogs(activeLogs);
            const logObatMetaRows =
              logObatIds.length > 0
                ? await tx
                    .select({
                      id: masterObat.id,
                      isiPerVialMl: masterObat.isiPerVialMl,
                      satuanTerkecil: masterObat.satuanTerkecil,
                    })
                    .from(masterObat)
                    .where(inArray(masterObat.id, logObatIds))
                : [];
            const logObatMetaMap = new Map(logObatMetaRows.map((m) => [m.id, m]));
            accumulateObservasiLogsBaseQty(activeLogs, logObatMetaMap, restoreByObat);
          }
          const allLinkedIds = linkedObs.map((o) => o.id);
          await tx.delete(observasiLogs).where(inArray(observasiLogs.observasiId, allLinkedIds));
          await tx.delete(observasi).where(inArray(observasi.id, allLinkedIds));
        }

        await applyMasterObatStockDeltasTx(tx, restoreByObat);
        await tx.delete(resepObat).where(eq(resepObat.kunjunganId, id));
        return await tx.delete(kunjungan).where(eq(kunjungan.id, id)).returning();
      });
    });
  } catch (error) {
    console.error('Failed to permanently delete visit:', error);
    throw new Error('Failed to permanently delete visit.', { cause: error });
  }
}

// Penyakit & Referensi
export async function getAllPenyakit() {
  if (!db) {
    return [...memoryStore.penyakit].sort((a, b) => a.urutan - b.urutan);
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb.select().from(daftarPenyakit).orderBy(daftarPenyakit.urutan)
    );
  } catch (error) {
    console.error('Failed to fetch Penyakit:', error);
    throw new Error('Failed to fetch Penyakit records from Cloud SQL.', { cause: error });
  }
}

export async function upsertPenyakit(record: PenyakitInsert) {
  if (!db) {
    const idx = memoryStore.penyakit.findIndex((p) => p.id === record.id);
    if (idx !== -1) {
      memoryStore.penyakit[idx] = { ...memoryStore.penyakit[idx], ...record };
      return memoryStore.penyakit[idx];
    }
    memoryStore.penyakit.push({ ...record });
    return record;
  }
  const activeDb = db;
  try {
    const res = await withDbRetry(() =>
      activeDb
        .insert(daftarPenyakit)
        .values(record)
        .onConflictDoUpdate({
          target: daftarPenyakit.id,
          set: {
            kategori: record.kategori,
            penyakit: record.penyakit,
            jenis: record.jenis,
            urutan: record.urutan,
          },
        })
        .returning()
    );
    return res[0];
  } catch (error) {
    console.error('Failed to upsert penyakit:', error);
    throw new Error('Failed to save disease master.', { cause: error });
  }
}

export async function getAllReferensi() {
  if (!db) {
    return memoryStore.referensi;
  }
  const activeDb = db;
  try {
    return await withDbRetry(() => activeDb.select().from(referensiIcd10));
  } catch (error) {
    console.error('Failed to fetch Referensi:', error);
    throw new Error('Failed to fetch Referensi records from Cloud SQL.', { cause: error });
  }
}

export async function upsertReferensi(record: ReferensiInsert) {
  if (!db) {
    const idx = memoryStore.referensi.findIndex((r) => r.id === record.id);
    const row: ReferensiRow = {
      id: record.id,
      keluhan: record.keluhan,
      masukPenyakit: record.masukPenyakit ?? null,
      kodeIcd10: record.kodeIcd10 ?? null,
      namaIcd10: record.namaIcd10 ?? null,
      jenis: record.jenis ?? 'Tidak Menular',
      catatan: record.catatan ?? null,
    };
    if (idx !== -1) {
      memoryStore.referensi[idx] = { ...memoryStore.referensi[idx], ...row };
      return memoryStore.referensi[idx];
    }
    memoryStore.referensi.push(row);
    return row;
  }
  const activeDb = db;
  try {
    const res = await withDbRetry(() =>
      activeDb
        .insert(referensiIcd10)
        .values(record)
        .onConflictDoUpdate({
          target: referensiIcd10.id,
          set: {
            keluhan: record.keluhan,
            masukPenyakit: record.masukPenyakit,
            kodeIcd10: record.kodeIcd10,
            namaIcd10: record.namaIcd10,
            jenis: record.jenis,
            catatan: record.catatan,
          },
        })
        .returning()
    );
    return res[0];
  } catch (error) {
    console.error('Failed to upsert referensi:', error);
    throw new Error('Failed to save ICD-10 reference.', { cause: error });
  }
}

export async function deleteReferensiById(id: string) {
  if (!db) {
    const idx = memoryStore.referensi.findIndex((r) => r.id === id);
    if (idx === -1) return [];
    return memoryStore.referensi.splice(idx, 1);
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb.delete(referensiIcd10).where(eq(referensiIcd10.id, id)).returning()
    );
  } catch (error) {
    console.error('Failed to delete referensi:', error);
    throw new Error('Failed to delete ICD-10 reference.', { cause: error });
  }
}

export async function updateReferensiJenisByPenyakit(penyakitName: string, jenis: string) {
  return updateReferensiPenyakitCascade(penyakitName, { jenis });
}

export async function updateReferensiPenyakitCascade(
  oldPenyakitName: string,
  updates: { nextName?: string; jenis?: string }
) {
  const lower = oldPenyakitName.trim().toLowerCase();
  if (!lower) return;
  const cleanNextName = updates.nextName?.trim();
  const hasRename = Boolean(cleanNextName && cleanNextName.toLowerCase() !== lower);
  const hasJenis = Boolean(updates.jenis);
  if (!hasRename && !hasJenis) return;

  if (!db) {
    memoryStore.referensi.forEach((r) => {
      if ((r.masukPenyakit || '').trim().toLowerCase() === lower) {
        if (hasRename && cleanNextName) r.masukPenyakit = cleanNextName;
        if (hasJenis && updates.jenis) r.jenis = updates.jenis;
      }
    });
    return;
  }
  const activeDb = db;
  try {
    const setPayload: Partial<typeof referensiIcd10.$inferInsert> = {};
    if (hasRename && cleanNextName) setPayload.masukPenyakit = cleanNextName;
    if (hasJenis && updates.jenis) setPayload.jenis = updates.jenis;
    await withDbRetry(() =>
      activeDb
        .update(referensiIcd10)
        .set(setPayload)
        .where(sql`LOWER(TRIM(${referensiIcd10.masukPenyakit})) = ${lower}`)
    );
  } catch (error) {
    console.error('Failed to cascade disease update to referensi:', error);
  }
}

// Pengaturan
export async function getSetting(key: string) {
  if (!db) {
    return memoryStore.pengaturan.get(key) ?? null;
  }
  const activeDb = db;
  try {
    const result = await withDbRetry(() =>
      activeDb
        .select()
        .from(pengaturanApp)
        .where(eq(pengaturanApp.key, key))
    );
    return result[0]?.value ?? null;
  } catch (error) {
    console.error(`Failed to get setting ${key}:`, error);
    throw new Error(`Failed to load setting ${key} from Cloud SQL.`, { cause: error });
  }
}

export async function setSetting(key: string, value: any) {
  if (!db) {
    memoryStore.pengaturan.set(key, value);
    return [{ key, value }];
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb
        .insert(pengaturanApp)
        .values({ key, value })
        .onConflictDoUpdate({
          target: pengaturanApp.key,
          set: { value },
        })
        .returning()
    );
  } catch (error) {
    console.error(`Failed to set setting ${key}:`, error);
    throw new Error('Failed to save settings.', { cause: error });
  }
}

// Audit Logs
export async function addAuditLog(entry: AuditLogInsert) {
  if (!db) {
    const row: AuditLogRow = {
      id: entry.id,
      waktu: entry.waktu,
      aksi: entry.aksi,
      rincian: entry.rincian,
      perangkat: entry.perangkat ?? null,
      createdAt: entry.createdAt ?? new Date(),
    };
    memoryStore.auditLogs.unshift(row);
    if (memoryStore.auditLogs.length > 500) {
      memoryStore.auditLogs = memoryStore.auditLogs.slice(0, 500);
    }
    return [row];
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb.insert(auditLogs).values(entry).onConflictDoNothing().returning()
    );
  } catch (error) {
    console.error('Failed to add audit log:', error);
    return [];
  }
}

export async function getAuditLogs(limitCount: number | null = 500) {
  if (!db) {
    if (limitCount === null || limitCount <= 0) {
      return memoryStore.auditLogs;
    }
    return memoryStore.auditLogs.slice(0, limitCount);
  }
  const activeDb = db;
  try {
    return await withDbRetry(() => {
      const query = activeDb.select().from(auditLogs).orderBy(desc(auditLogs.createdAt));
      return limitCount !== null && limitCount > 0 ? query.limit(limitCount) : query;
    });
  } catch (error) {
    console.error('Failed to get audit logs:', error);
    throw new Error('Failed to fetch audit logs from Cloud SQL.', { cause: error });
  }
}

// SIDB History
export async function getSidbHistoryList() {
  if (!db) {
    return memoryStore.sidbHistory;
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb.select().from(sidbHistory).orderBy(desc(sidbHistory.createdAt))
    );
  } catch (error) {
    console.error('Failed to get SIDB history:', error);
    throw new Error('Failed to fetch SIDB history from Cloud SQL.', { cause: error });
  }
}

export async function addSidbHistoryEntry(entry: SidbHistoryInsert) {
  if (!db) {
    const row: SidbHistoryRow = {
      id: entry.id,
      tanggal: entry.tanggal,
      namaFile: entry.namaFile,
      totalBaris: entry.totalBaris ?? 0,
      wbpBaru: entry.wbpBaru ?? 0,
      wbpDiperbarui: entry.wbpDiperbarui ?? 0,
      wbpDitandaiCek: entry.wbpDitandaiCek ?? 0,
      createdAt: entry.createdAt ?? new Date(),
    };
    memoryStore.sidbHistory.unshift(row);
    return row;
  }
  const activeDb = db;
  try {
    const res = await withDbRetry(() =>
      activeDb.insert(sidbHistory).values(entry).onConflictDoNothing().returning()
    );
    return res[0];
  } catch (error) {
    console.error('Failed to add SIDB history:', error);
    throw new Error('Failed to save SIDB update history.', { cause: error });
  }
}

// Master Obat & Resep Obat Queries
export function inferModePemakaian(
  nama: string,
  satuanTerkecil: string,
  kekuatan = ''
): 'standar' | 'tetes' | 'oles' | 'suntik' {
  const unit = (satuanTerkecil || '').trim().toLowerCase();
  const n = (nama || '').trim().toLowerCase();
  if (unit === 'tube') return 'oles';
  if (unit === 'botol' && (n.includes('tetes') || n.includes('insto'))) return 'tetes';
  if (unit === 'vial' && !isInfusOrFluidObat({ nama, kekuatan })) return 'suntik';
  return 'standar';
}

function resolveMasterObatModeAndVialMl(record: MasterObatInsert): {
  modePemakaian: 'standar' | 'tetes' | 'oles' | 'suntik';
  isiPerVialMl: number;
} {
  const unit = (record.satuanTerkecil || '').trim().toLowerCase();
  const inferredMode = inferModePemakaian(record.nama, record.satuanTerkecil, record.kekuatan);
  let modePemakaian =
    record.modePemakaian === 'tetes' ||
    record.modePemakaian === 'oles' ||
    record.modePemakaian === 'suntik' ||
    record.modePemakaian === 'standar'
      ? record.modePemakaian
      : inferredMode;
  if (unit === 'vial' && modePemakaian === 'standar' && inferredMode === 'suntik') {
    modePemakaian = 'suntik';
  }
  const explicitVialMl = Math.max(0, roundQty(Number(record.isiPerVialMl ?? 0), 4));
  const isiPerVialMl =
    explicitVialMl > 0
      ? explicitVialMl
      : resolveEffectiveVialMl({
          nama: record.nama,
          kekuatan: record.kekuatan,
          isiPerVialMl: explicitVialMl,
          modePemakaian,
          satuanTerkecil: record.satuanTerkecil,
        });
  return { modePemakaian, isiPerVialMl };
}

export async function seedMasterObatIfEmpty(records: MasterObatInsert[]) {
  if (!db) {
    if (memoryStore.masterObat.length === 0) {
      memoryStore.masterObat = records.map((r) => {
        const resolved = resolveMasterObatModeAndVialMl(r);
        return {
          id: r.id,
          nama: r.nama,
          kekuatan: r.kekuatan,
          satuanTerkecil: r.satuanTerkecil,
          isiPerKotak: r.isiPerKotak,
          isiPerStrip: r.isiPerStrip ?? 0,
          isiPerVialMl: resolved.isiPerVialMl,
          stokSaatIni: r.stokSaatIni ?? 0,
          stokMinimum: r.stokMinimum ?? 10,
          modePemakaian: resolved.modePemakaian,
          aktif: r.aktif ?? true,
          createdAt: r.createdAt ?? new Date(),
        };
      });
    }
    return;
  }
  const activeDb = db;
  await withDbRetry(async () => {
    const existing = await activeDb.select({ id: masterObat.id }).from(masterObat).limit(1);
    if (existing.length === 0 && records.length > 0) {
      await activeDb.insert(masterObat).values(records).onConflictDoNothing();
    }
  });
}

export async function getAllMasterObat() {
  if (!db) {
    return memoryStore.masterObat;
  }
  const activeDb = db;
  try {
    return await withDbRetry(() => activeDb.select().from(masterObat).orderBy(masterObat.nama));
  } catch (error) {
    console.error('Failed to fetch Master Obat:', error);
    throw new Error('Failed to fetch Master Obat records from Cloud SQL.', { cause: error });
  }
}

export async function upsertMasterObat(record: MasterObatInsert) {
  const { modePemakaian: resolvedMode, isiPerVialMl } = resolveMasterObatModeAndVialMl(record);
  if (!db) {
    const idx = memoryStore.masterObat.findIndex((o) => o.id === record.id);
    if (idx !== -1) {
      const existing = memoryStore.masterObat[idx];
      memoryStore.masterObat[idx] = {
        ...existing,
        nama: record.nama,
        kekuatan: record.kekuatan,
        satuanTerkecil: record.satuanTerkecil,
        isiPerKotak: record.isiPerKotak,
        isiPerStrip: record.isiPerStrip ?? 0,
        isiPerVialMl:
          record.isiPerVialMl !== undefined && isiPerVialMl > 0
            ? isiPerVialMl
            : existing.isiPerVialMl || isiPerVialMl,
        stokSaatIni: record.stokSaatIni !== undefined ? record.stokSaatIni : existing.stokSaatIni,
        stokMinimum: record.stokMinimum !== undefined ? record.stokMinimum : existing.stokMinimum,
        modePemakaian: resolvedMode || existing.modePemakaian,
        aktif: record.aktif ?? true,
      };
      return memoryStore.masterObat[idx];
    }
    const row: MasterObatRow = {
      id: record.id,
      nama: record.nama,
      kekuatan: record.kekuatan,
      satuanTerkecil: record.satuanTerkecil,
      isiPerKotak: record.isiPerKotak,
      isiPerStrip: record.isiPerStrip ?? 0,
      isiPerVialMl,
      stokSaatIni: record.stokSaatIni ?? 0,
      stokMinimum: record.stokMinimum ?? 10,
      modePemakaian: resolvedMode,
      aktif: record.aktif ?? true,
      createdAt: record.createdAt ?? new Date(),
    };
    memoryStore.masterObat.unshift(row);
    return row;
  }
  const activeDb = db;
  try {
    const updateSet: Record<string, any> = {
      nama: record.nama,
      kekuatan: record.kekuatan,
      satuanTerkecil: record.satuanTerkecil,
      isiPerKotak: record.isiPerKotak,
      isiPerStrip: record.isiPerStrip ?? 0,
      isiPerVialMl,
      modePemakaian: resolvedMode,
      aktif: record.aktif ?? true,
    };
    if (record.stokSaatIni !== undefined) {
      updateSet.stokSaatIni = roundQty(Number(record.stokSaatIni), 6);
    }
    if (record.stokMinimum !== undefined) {
      updateSet.stokMinimum = roundQty(Number(record.stokMinimum), 6);
    }

    const res = await withDbRetry(() =>
      activeDb
        .insert(masterObat)
        .values({
          ...record,
          isiPerVialMl,
          modePemakaian: resolvedMode,
          stokSaatIni: roundQty(Number(record.stokSaatIni ?? 0), 6),
          stokMinimum: roundQty(Number(record.stokMinimum ?? 10), 6),
        })
        .onConflictDoUpdate({
          target: masterObat.id,
          set: updateSet,
        })
        .returning()
    );
    return res[0];
  } catch (error) {
    console.error('Failed to upsert master obat:', error);
    throw new Error('Failed to save master obat.', { cause: error });
  }
}

export async function deleteMasterObatById(id: string) {
  if (!db) {
    const idx = memoryStore.masterObat.findIndex((o) => o.id === id);
    if (idx === -1) return [];
    memoryStore.resepObat = memoryStore.resepObat.filter((r) => r.obatId !== id);
    memoryStore.stokObatMutasi = memoryStore.stokObatMutasi.filter((m) => m.obatId !== id);
    return memoryStore.masterObat.splice(idx, 1);
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      await activeDb.delete(resepObat).where(eq(resepObat.obatId, id));
      await activeDb.delete(stokObatMutasi).where(eq(stokObatMutasi.obatId, id));
      return await activeDb.delete(masterObat).where(eq(masterObat.id, id)).returning();
    });
  } catch (error) {
    console.error('Failed to delete master obat:', error);
    throw new Error('Failed to delete master obat.', { cause: error });
  }
}

export async function getAllResepObat() {
  if (!db) {
    return memoryStore.resepObat;
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb.select().from(resepObat).orderBy(desc(resepObat.createdAt))
    );
  } catch (error) {
    console.error('Failed to fetch Resep Obat:', error);
    throw new Error('Failed to fetch Resep Obat records from Cloud SQL.', { cause: error });
  }
}

export async function replaceReferensiBatch(records: ReferensiInsert[], replaceAll = false) {
  if (!db) {
    if (replaceAll) {
      memoryStore.referensi = records.map((r) => ({
        id: r.id,
        keluhan: r.keluhan,
        masukPenyakit: r.masukPenyakit ?? null,
        kodeIcd10: r.kodeIcd10 ?? null,
        namaIcd10: r.namaIcd10 ?? null,
        jenis: r.jenis ?? 'Tidak Menular',
        catatan: r.catatan ?? null,
      }));
    } else {
      for (const r of records) {
        await upsertReferensi(r);
      }
    }
    return memoryStore.referensi;
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      await activeDb.transaction(async (tx) => {
        if (replaceAll) {
          await tx.delete(referensiIcd10);
        }
        const chunkSize = 100;
        for (let i = 0; i < records.length; i += chunkSize) {
          const chunk = records.slice(i, i + chunkSize);
          await tx
            .insert(referensiIcd10)
            .values(chunk)
            .onConflictDoUpdate({
              target: referensiIcd10.id,
              set: {
                keluhan: sql`excluded.keluhan`,
                masukPenyakit: sql`excluded.masuk_penyakit`,
                kodeIcd10: sql`excluded.kode_icd10`,
                namaIcd10: sql`excluded.nama_icd10`,
                jenis: sql`excluded.jenis`,
                catatan: sql`excluded.catatan`,
              },
            });
        }
      });
      return await activeDb.select().from(referensiIcd10);
    });
  } catch (error) {
    console.error('Failed to batch upsert referensi:', error);
    throw new Error('Failed to batch import referensi ICD-10.', { cause: error });
  }
}

export async function replacePenyakitBatch(records: PenyakitInsert[], replaceAll = false) {
  if (!db) {
    if (replaceAll) {
      memoryStore.penyakit = records.map((p) => ({ ...p }));
    } else {
      for (const p of records) {
        await upsertPenyakit(p);
      }
    }
    return memoryStore.penyakit;
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      await activeDb.transaction(async (tx) => {
        if (replaceAll) {
          await tx.delete(daftarPenyakit);
        }
        const chunkSize = 100;
        for (let i = 0; i < records.length; i += chunkSize) {
          const chunk = records.slice(i, i + chunkSize);
          await tx
            .insert(daftarPenyakit)
            .values(chunk)
            .onConflictDoUpdate({
              target: daftarPenyakit.id,
              set: {
                kategori: sql`excluded.kategori`,
                penyakit: sql`excluded.penyakit`,
                jenis: sql`excluded.jenis`,
                urutan: sql`excluded.urutan`,
              },
            });
        }
      });
      return await activeDb.select().from(daftarPenyakit).orderBy(daftarPenyakit.urutan);
    });
  } catch (error) {
    console.error('Failed to batch upsert penyakit:', error);
    throw new Error('Failed to batch import daftar penyakit.', { cause: error });
  }
}

export async function replaceMasterObatBatch(records: MasterObatInsert[], replaceAll = false) {
  if (!db) {
    if (replaceAll) {
      memoryStore.resepObat = [];
      memoryStore.stokObatMutasi = [];
      memoryStore.masterObat = records.map((o) => {
        const resolved = resolveMasterObatModeAndVialMl(o);
        return {
          id: o.id,
          nama: o.nama,
          kekuatan: o.kekuatan,
          satuanTerkecil: o.satuanTerkecil,
          isiPerKotak: o.isiPerKotak,
          isiPerStrip: o.isiPerStrip ?? 0,
          isiPerVialMl: resolved.isiPerVialMl,
          stokSaatIni: o.stokSaatIni ?? 0,
          stokMinimum: o.stokMinimum ?? 10,
          modePemakaian: resolved.modePemakaian,
          aktif: o.aktif ?? true,
          createdAt: o.createdAt ?? new Date(),
        };
      });
    } else {
      for (const o of records) {
        await upsertMasterObat(o);
      }
    }
    return memoryStore.masterObat;
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      await activeDb.transaction(async (tx) => {
        if (replaceAll) {
          await tx.delete(resepObat);
          await tx.delete(stokObatMutasi);
          await tx.delete(masterObat);
        }
        const groups = new Map<string, MasterObatInsert[]>();
        for (const r of records) {
          const key = `${r.stokSaatIni !== undefined ? 1 : 0}:${r.stokMinimum !== undefined ? 1 : 0}`;
          const list = groups.get(key) || [];
          list.push(r);
          groups.set(key, list);
        }

        const chunkSize = 100;
        for (const [key, groupRows] of groups.entries()) {
          const [hasStokFlag, hasMinFlag] = key.split(':');
          const hasExplicitStok = hasStokFlag === '1';
          const hasExplicitMin = hasMinFlag === '1';

          for (let i = 0; i < groupRows.length; i += chunkSize) {
            const chunk = groupRows.slice(i, i + chunkSize).map((o) => {
              const resolved = resolveMasterObatModeAndVialMl(o);
              return {
                ...o,
                isiPerVialMl: resolved.isiPerVialMl,
                modePemakaian: resolved.modePemakaian,
                stokSaatIni: roundQty(Number(o.stokSaatIni ?? 0), 6),
                stokMinimum: roundQty(Number(o.stokMinimum ?? 10), 6),
              };
            });

            await tx
              .insert(masterObat)
              .values(chunk)
              .onConflictDoUpdate({
                target: masterObat.id,
                set: {
                  nama: sql`excluded.nama`,
                  kekuatan: sql`excluded.kekuatan`,
                  satuanTerkecil: sql`excluded.satuan_terkecil`,
                  isiPerKotak: sql`excluded.isi_per_kotak`,
                  isiPerStrip: sql`excluded.isi_per_strip`,
                  isiPerVialMl: sql`excluded.isi_per_vial_ml`,
                  ...(hasExplicitStok ? { stokSaatIni: sql`excluded.stok_saat_ini` } : {}),
                  ...(hasExplicitMin ? { stokMinimum: sql`excluded.stok_minimum` } : {}),
                  modePemakaian: sql`excluded.mode_pemakaian`,
                  aktif: sql`excluded.aktif`,
                },
              });
          }
        }
      });
      return await activeDb.select().from(masterObat).orderBy(masterObat.nama);
    });
  } catch (error) {
    console.error('Failed to batch upsert master obat:', error);
    throw new Error('Failed to batch import master obat.', { cause: error });
  }
}

// Shared multi-instance sync stamp stored in pengaturan_app
let localSyncVersion = Date.now();

export async function getSharedSyncVersion(): Promise<number> {
  if (!db) {
    return localSyncVersion;
  }
  try {
    const val = await getSetting('sync_stamp');
    if (val && typeof val.version === 'number') {
      if (val.version > localSyncVersion) {
        localSyncVersion = val.version;
      }
      return val.version;
    }
    return localSyncVersion;
  } catch {
    return localSyncVersion;
  }
}

export async function touchSharedSyncVersion(scope = 'data'): Promise<number> {
  const nextVersion = Math.max(Date.now(), localSyncVersion + 1);
  localSyncVersion = nextVersion;
  if (!db) {
    return nextVersion;
  }
  try {
    await setSetting('sync_stamp', {
      version: nextVersion,
      scope,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Could not persist sync_stamp to Cloud SQL:', err);
  }
  return nextVersion;
}

export async function replaceResepForKunjungan(kunjunganId: string, items: ResepObatInsert[]) {
  if (!db) {
    const visit = memoryStore.kunjungan.find((k) => k.id === kunjunganId);
    const isActiveVisit = !visit || !visit.dihapus;
    const obatMap = new Map(memoryStore.masterObat.map((o) => [o.id, o]));
    const oldQtyByObat = new Map<string, number>();
    for (const r of memoryStore.resepObat) {
      if (r.kunjunganId === kunjunganId && r.potongStok !== false) {
        const meta = obatMap.get(r.obatId);
        const baseQty = convertResepQtyToBaseStock({
          jumlahDiberikan: r.jumlahDiberikan || 0,
          satuanPemberian: r.satuanPemberian,
          potongStok: r.potongStok,
          isiPerVialMl: meta?.isiPerVialMl,
          satuanTerkecil: meta?.satuanTerkecil,
        });
        oldQtyByObat.set(r.obatId, roundQty((oldQtyByObat.get(r.obatId) ?? 0) + baseQty, 6));
      }
    }

    memoryStore.resepObat = memoryStore.resepObat.filter((r) => r.kunjunganId !== kunjunganId);
    const rows: ResepObatRow[] = items.map((i) => ({
      id: i.id,
      kunjunganId,
      obatId: i.obatId,
      jumlahPerMinum: i.jumlahPerMinum ?? null,
      frekuensiPerHari: i.frekuensiPerHari ?? null,
      lamaHari: i.lamaHari ?? null,
      jumlahDiberikan: roundQty(i.jumlahDiberikan, 4),
      satuanPemberian: i.satuanPemberian ?? null,
      potongStok: i.potongStok ?? true,
      aturanPakai: i.aturanPakai ?? null,
      catatan: i.catatan ?? null,
      createdAt: i.createdAt ?? new Date(),
    }));
    memoryStore.resepObat.push(...rows);

    if (isActiveVisit) {
      const newQtyByObat = new Map<string, number>();
      for (const r of rows) {
        if (r.potongStok === false) continue;
        const meta = obatMap.get(r.obatId);
        const baseQty = convertResepQtyToBaseStock({
          jumlahDiberikan: r.jumlahDiberikan || 0,
          satuanPemberian: r.satuanPemberian,
          potongStok: r.potongStok,
          isiPerVialMl: meta?.isiPerVialMl,
          satuanTerkecil: meta?.satuanTerkecil,
        });
        newQtyByObat.set(r.obatId, roundQty((newQtyByObat.get(r.obatId) ?? 0) + baseQty, 6));
      }
      const allObatIds = new Set([...oldQtyByObat.keys(), ...newQtyByObat.keys()]);
      for (const obatId of allObatIds) {
        const delta = roundQty((oldQtyByObat.get(obatId) ?? 0) - (newQtyByObat.get(obatId) ?? 0), 6);
        if (Math.abs(delta) > 1e-6) {
          const obat = obatMap.get(obatId);
          if (obat) {
            obat.stokSaatIni = roundQty((obat.stokSaatIni ?? 0) + delta, 6);
          }
        }
      }
    }
    return rows;
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      await activeDb.transaction(async (tx) => {
        const visitRows = await tx
          .select({ dihapus: kunjungan.dihapus })
          .from(kunjungan)
          .where(eq(kunjungan.id, kunjunganId))
          .limit(1);
        const isActiveVisit = visitRows.length === 0 || !visitRows[0].dihapus;

        const existingResep = await tx
          .select({
            obatId: resepObat.obatId,
            jumlahDiberikan: resepObat.jumlahDiberikan,
            satuanPemberian: resepObat.satuanPemberian,
            potongStok: resepObat.potongStok,
          })
          .from(resepObat)
          .where(eq(resepObat.kunjunganId, kunjunganId));

        const involvedObatIds = Array.from(
          new Set([...existingResep.map((r) => r.obatId), ...items.map((r) => r.obatId)].filter(Boolean))
        );
        const obatMetaRows =
          involvedObatIds.length > 0
            ? await tx
                .select({
                  id: masterObat.id,
                  isiPerVialMl: masterObat.isiPerVialMl,
                  satuanTerkecil: masterObat.satuanTerkecil,
                })
                .from(masterObat)
                .where(inArray(masterObat.id, involvedObatIds))
            : [];
        const obatMetaMap = new Map(obatMetaRows.map((m) => [m.id, m]));

        const oldQtyByObat = new Map<string, number>();
        for (const r of existingResep) {
          if (r.potongStok === false) continue;
          const meta = obatMetaMap.get(r.obatId);
          const baseQty = convertResepQtyToBaseStock({
            jumlahDiberikan: r.jumlahDiberikan || 0,
            satuanPemberian: r.satuanPemberian,
            potongStok: r.potongStok,
            isiPerVialMl: meta?.isiPerVialMl,
            satuanTerkecil: meta?.satuanTerkecil,
          });
          oldQtyByObat.set(r.obatId, roundQty((oldQtyByObat.get(r.obatId) ?? 0) + baseQty, 6));
        }

        await tx.delete(resepObat).where(eq(resepObat.kunjunganId, kunjunganId));
        if (items.length > 0) {
          await tx.insert(resepObat).values(
            items.map((i) => ({
              ...i,
              jumlahDiberikan: roundQty(i.jumlahDiberikan, 4),
            }))
          );
        }

        if (isActiveVisit) {
          const newQtyByObat = new Map<string, number>();
          for (const r of items) {
            if (r.potongStok === false) continue;
            const meta = obatMetaMap.get(r.obatId);
            const baseQty = convertResepQtyToBaseStock({
              jumlahDiberikan: r.jumlahDiberikan || 0,
              satuanPemberian: r.satuanPemberian,
              potongStok: r.potongStok,
              isiPerVialMl: meta?.isiPerVialMl,
              satuanTerkecil: meta?.satuanTerkecil,
            });
            newQtyByObat.set(r.obatId, roundQty((newQtyByObat.get(r.obatId) ?? 0) + baseQty, 6));
          }
          const allObatIds = new Set([...oldQtyByObat.keys(), ...newQtyByObat.keys()]);
          for (const obatId of allObatIds) {
            const delta = roundQty((oldQtyByObat.get(obatId) ?? 0) - (newQtyByObat.get(obatId) ?? 0), 6);
            if (Math.abs(delta) > 1e-6) {
              await tx
                .update(masterObat)
                .set({ stokSaatIni: sql`ROUND((${masterObat.stokSaatIni} + ${delta})::numeric, 6)::double precision` })
                .where(eq(masterObat.id, obatId));
            }
          }
        }
      });
      return await activeDb.select().from(resepObat).where(eq(resepObat.kunjunganId, kunjunganId));
    });
  } catch (error) {
    console.error('Failed to save resep for kunjungan:', error);
    throw new Error('Failed to save prescription.', { cause: error });
  }
}

export async function deleteResepByKunjunganId(kunjunganId: string) {
  if (!db) {
    memoryStore.resepObat = memoryStore.resepObat.filter((r) => r.kunjunganId !== kunjunganId);
    return;
  }
  const activeDb = db;
  try {
    await withDbRetry(() => activeDb.delete(resepObat).where(eq(resepObat.kunjunganId, kunjunganId)));
  } catch (error) {
    console.error('Failed to delete resep by kunjunganId:', error);
  }
}

// ============================================================================
// STOK OBAT & MUTASI (MASUK & STOK OPNAME) QUERIES
// ============================================================================
export async function getStokMutasiList(
  limitCount: number | null = 500,
  options?: { includeArchived?: boolean }
) {
  const includeArchived = Boolean(options?.includeArchived);
  if (!db) {
    const filtered = includeArchived
      ? memoryStore.stokObatMutasi
      : memoryStore.stokObatMutasi.filter((m) => !m.arsip);
    if (limitCount === null || limitCount <= 0) {
      return filtered;
    }
    return filtered.slice(0, limitCount);
  }
  const activeDb = db;
  try {
    return await withDbRetry(() => {
      const baseQuery = activeDb
        .select()
        .from(stokObatMutasi)
        .where(includeArchived ? undefined : or(eq(stokObatMutasi.arsip, false), isNull(stokObatMutasi.arsip)))
        .orderBy(desc(stokObatMutasi.createdAt));
      return limitCount !== null && limitCount > 0 ? baseQuery.limit(limitCount) : baseQuery;
    });
  } catch (error) {
    console.error('Failed to fetch Stok Mutasi:', error);
    throw new Error('Failed to fetch stock mutation history from Cloud SQL.', { cause: error });
  }
}

export async function clearStokMutasiFromDb(resetStokToZero = false) {
  if (!db) {
    const deleted = [...memoryStore.stokObatMutasi];
    memoryStore.stokObatMutasi = [];
    if (resetStokToZero) {
      memoryStore.masterObat = memoryStore.masterObat.map((o) => ({ ...o, stokSaatIni: 0 }));
    }
    return { deletedCount: deleted.length, resetStokToZero };
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const deleted = await tx.delete(stokObatMutasi).returning({ id: stokObatMutasi.id });
        if (resetStokToZero) {
          await tx.update(masterObat).set({ stokSaatIni: 0 });
        }
        return { deletedCount: deleted.length, resetStokToZero };
      });
    });
  } catch (error) {
    console.error('Failed to clear stok mutasi:', error);
    throw new Error('Gagal menghapus riwayat mutasi stok.', { cause: error });
  }
}

export async function clearAllFarmasiFromDb() {
  if (!db) {
    const counts = {
      masterObat: memoryStore.masterObat.length,
      resepObat: memoryStore.resepObat.length,
      stokObatMutasi: memoryStore.stokObatMutasi.length,
    };
    memoryStore.resepObat = [];
    memoryStore.stokObatMutasi = [];
    memoryStore.masterObat = [];
    return counts;
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const deletedResep = await tx.delete(resepObat).returning({ id: resepObat.id });
        const deletedMutasi = await tx.delete(stokObatMutasi).returning({ id: stokObatMutasi.id });
        const deletedObat = await tx.delete(masterObat).returning({ id: masterObat.id });
        return {
          masterObat: deletedObat.length,
          resepObat: deletedResep.length,
          stokObatMutasi: deletedMutasi.length,
        };
      });
    });
  } catch (error) {
    console.error('Failed to clear all farmasi data:', error);
    throw new Error('Gagal menghapus seluruh data farmasi.', { cause: error });
  }
}

export async function catatStokMasuk(params: {
  id: string;
  obatId: string;
  qtySatuan: number;
  tanggal: string;
  keterangan?: string;
}) {
  const qty = roundQty(Number(params.qtySatuan), 6);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Jumlah stok masuk harus lebih dari 0.');
  }
  if (!db) {
    const obat = memoryStore.masterObat.find((o) => o.id === params.obatId);
    if (!obat) throw new Error('Obat tidak ditemukan.');
    const saldoSebelum = roundQty(obat.stokSaatIni ?? 0, 6);
    const saldoSesudah = roundQty(saldoSebelum + qty, 6);
    obat.stokSaatIni = saldoSesudah;
    const mutasi: StokMutasiRow = {
      id: params.id,
      obatId: params.obatId,
      tipe: 'masuk',
      jumlahPerubahan: qty,
      saldoSebelum,
      saldoSesudah,
      tanggal: params.tanggal,
      keterangan: params.keterangan ?? null,
      arsip: false,
      arsipTahun: null,
      createdAt: new Date(),
    };
    memoryStore.stokObatMutasi.unshift(mutasi);
    return { obat, mutasi };
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const existing = await tx
          .select()
          .from(masterObat)
          .where(eq(masterObat.id, params.obatId))
          .limit(1);
        if (existing.length === 0) {
          throw new Error('Obat tidak ditemukan.');
        }
        const saldoSebelum = roundQty(existing[0].stokSaatIni ?? 0, 6);
        const saldoSesudah = roundQty(saldoSebelum + qty, 6);

        const updatedObatRows = await tx
          .update(masterObat)
          .set({ stokSaatIni: saldoSesudah })
          .where(eq(masterObat.id, params.obatId))
          .returning();

        const mutasiRows = await tx
          .insert(stokObatMutasi)
          .values({
            id: params.id,
            obatId: params.obatId,
            tipe: 'masuk',
            jumlahPerubahan: qty,
            saldoSebelum,
            saldoSesudah,
            tanggal: params.tanggal,
            keterangan: params.keterangan ?? null,
          })
          .returning();

        return { obat: updatedObatRows[0], mutasi: mutasiRows[0] };
      });
    });
  } catch (error: any) {
    console.error('Failed to record stok masuk:', error);
    throw new Error(error?.message || 'Gagal mencatat stok masuk.', { cause: error });
  }
}

export async function catatPemakaianKlinik(params: {
  id: string;
  obatId: string;
  qtySatuan: number;
  tanggal: string;
  keterangan?: string;
}) {
  const qty = roundQty(Number(params.qtySatuan), 6);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Jumlah pemakaian kemasan klinik harus lebih dari 0.');
  }
  const change = roundQty(-qty, 6);
  if (!db) {
    const obat = memoryStore.masterObat.find((o) => o.id === params.obatId);
    if (!obat) throw new Error('Obat tidak ditemukan.');
    const saldoSebelum = roundQty(obat.stokSaatIni ?? 0, 6);
    const saldoSesudah = roundQty(saldoSebelum + change, 6);
    obat.stokSaatIni = saldoSesudah;
    const mutasi: StokMutasiRow = {
      id: params.id,
      obatId: params.obatId,
      tipe: 'pakai_klinik',
      jumlahPerubahan: change,
      saldoSebelum,
      saldoSesudah,
      tanggal: params.tanggal,
      keterangan: params.keterangan ?? 'Buka kemasan baru untuk pemakaian di klinik',
      arsip: false,
      arsipTahun: null,
      createdAt: new Date(),
    };
    memoryStore.stokObatMutasi.unshift(mutasi);
    return { obat, mutasi };
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const existing = await tx
          .select()
          .from(masterObat)
          .where(eq(masterObat.id, params.obatId))
          .limit(1);
        if (existing.length === 0) {
          throw new Error('Obat tidak ditemukan.');
        }
        const saldoSebelum = roundQty(existing[0].stokSaatIni ?? 0, 6);
        const saldoSesudah = roundQty(saldoSebelum + change, 6);

        const updatedObatRows = await tx
          .update(masterObat)
          .set({ stokSaatIni: saldoSesudah })
          .where(eq(masterObat.id, params.obatId))
          .returning();

        const mutasiRows = await tx
          .insert(stokObatMutasi)
          .values({
            id: params.id,
            obatId: params.obatId,
            tipe: 'pakai_klinik',
            jumlahPerubahan: change,
            saldoSebelum,
            saldoSesudah,
            tanggal: params.tanggal,
            keterangan: params.keterangan ?? 'Buka kemasan baru untuk pemakaian di klinik',
          })
          .returning();

        return { obat: updatedObatRows[0], mutasi: mutasiRows[0] };
      });
    });
  } catch (error: any) {
    console.error('Failed to record pemakaian klinik:', error);
    throw new Error(error?.message || 'Gagal mencatat pemakaian kemasan klinik.', { cause: error });
  }
}

export async function simpanStokOpnameBatch(params: {
  entries: Array<{
    mutasiId: string;
    obatId: string;
    stokFisik: number;
    stokMinimum?: number;
  }>;
  tanggal: string;
  keterangan?: string;
}) {
  if (!params.entries.length) {
    return { updatedObatRows: [] as MasterObatRow[], mutasiRows: [] as StokMutasiRow[] };
  }

  if (!db) {
    const updatedObatRows: MasterObatRow[] = [];
    const mutasiRows: StokMutasiRow[] = [];
    for (const entry of params.entries) {
      const obat = memoryStore.masterObat.find((o) => o.id === entry.obatId);
      if (!obat) continue;
      const saldoSebelum = roundQty(obat.stokSaatIni ?? 0, 6);
      const saldoSesudah = roundQty(Number(entry.stokFisik), 6);
      if (!Number.isFinite(saldoSesudah) || saldoSesudah < 0) continue;
      const nextMin =
        entry.stokMinimum !== undefined
          ? Math.max(0, roundQty(Number(entry.stokMinimum), 6))
          : obat.stokMinimum;
      const diff = roundQty(saldoSesudah - saldoSebelum, 6);
      if (Math.abs(diff) > 1e-6 || nextMin !== obat.stokMinimum) {
        obat.stokSaatIni = saldoSesudah;
        obat.stokMinimum = nextMin;
        updatedObatRows.push(obat);
      }
      if (Math.abs(diff) > 1e-6) {
        const m: StokMutasiRow = {
          id: entry.mutasiId,
          obatId: entry.obatId,
          tipe: 'opname',
          jumlahPerubahan: diff,
          saldoSebelum,
          saldoSesudah,
          tanggal: params.tanggal,
          keterangan: params.keterangan || 'Stok Opname',
          arsip: false,
          arsipTahun: null,
          createdAt: new Date(),
        };
        memoryStore.stokObatMutasi.unshift(m);
        mutasiRows.push(m);
      }
    }
    return { updatedObatRows, mutasiRows };
  }

  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const ids = Array.from(new Set(params.entries.map((e) => e.obatId)));
        const existingRows = await tx
          .select()
          .from(masterObat)
          .where(inArray(masterObat.id, ids));
        const existingMap = new Map(existingRows.map((r) => [r.id, r]));

        const updatedObatRows: MasterObatRow[] = [];
        const mutasiToInsert: StokMutasiInsert[] = [];

        for (const entry of params.entries) {
          const row = existingMap.get(entry.obatId);
          if (!row) continue;
          const saldoSebelum = roundQty(row.stokSaatIni ?? 0, 6);
          const saldoSesudah = roundQty(Number(entry.stokFisik), 6);
          if (!Number.isFinite(saldoSesudah) || saldoSesudah < 0) continue;
          const nextMin =
            entry.stokMinimum !== undefined
              ? Math.max(0, roundQty(Number(entry.stokMinimum), 6))
              : row.stokMinimum;
          const diff = roundQty(saldoSesudah - saldoSebelum, 6);

          if (Math.abs(diff) > 1e-6 || nextMin !== row.stokMinimum) {
            const [updated] = await tx
              .update(masterObat)
              .set({ stokSaatIni: saldoSesudah, stokMinimum: nextMin })
              .where(eq(masterObat.id, entry.obatId))
              .returning();
            if (updated) {
              updatedObatRows.push(updated);
              existingMap.set(entry.obatId, updated);
            }
          }

          if (Math.abs(diff) > 1e-6) {
            mutasiToInsert.push({
              id: entry.mutasiId,
              obatId: entry.obatId,
              tipe: 'opname',
              jumlahPerubahan: diff,
              saldoSebelum,
              saldoSesudah,
              tanggal: params.tanggal,
              keterangan: params.keterangan || 'Stok Opname',
            });
          }
        }

        let mutasiRows: StokMutasiRow[] = [];
        if (mutasiToInsert.length > 0) {
          mutasiRows = await tx.insert(stokObatMutasi).values(mutasiToInsert).returning();
        }
        return { updatedObatRows, mutasiRows };
      });
    });
  } catch (error: any) {
    console.error('Failed to save stok opname batch:', error);
    throw new Error(error?.message || 'Gagal menyimpan stok opname.', { cause: error });
  }
}

export async function updateStokMinimumObat(obatId: string, stokMinimum: number) {
  const safeMin = Math.max(0, roundQty(Number(stokMinimum), 6));
  if (!Number.isFinite(safeMin)) {
    throw new Error('Batas minimum stok tidak valid.');
  }
  if (!db) {
    const obat = memoryStore.masterObat.find((o) => o.id === obatId);
    if (!obat) return null;
    obat.stokMinimum = safeMin;
    return obat;
  }
  const activeDb = db;
  try {
    const res = await withDbRetry(() =>
      activeDb
        .update(masterObat)
        .set({ stokMinimum: safeMin })
        .where(eq(masterObat.id, obatId))
        .returning()
    );
    return res[0] ?? null;
  } catch (error) {
    console.error('Failed to update stok minimum:', error);
    throw new Error('Gagal memperbarui batas minimum stok.', { cause: error });
  }
}

export async function batalStokMasukById(mutasiId: string) {
  if (!db) {
    const idx = memoryStore.stokObatMutasi.findIndex((m) => m.id === mutasiId);
    if (idx === -1) throw new Error('Riwayat mutasi stok tidak ditemukan.');
    const row = memoryStore.stokObatMutasi[idx];
    if (row.tipe !== 'masuk' && row.tipe !== 'pakai_klinik') {
      throw new Error('Hanya pencatatan Stok Masuk atau Pemakaian Klinik yang dapat dibatalkan.');
    }
    memoryStore.stokObatMutasi.splice(idx, 1);
    const obat = memoryStore.masterObat.find((o) => o.id === row.obatId);
    if (obat) {
      obat.stokSaatIni = roundQty((obat.stokSaatIni ?? 0) - row.jumlahPerubahan, 6);
    }
    return { deleted: row, updatedObat: obat ?? null };
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const existing = await tx
          .select()
          .from(stokObatMutasi)
          .where(eq(stokObatMutasi.id, mutasiId))
          .limit(1);
        if (existing.length === 0) {
          throw new Error('Riwayat mutasi stok tidak ditemukan.');
        }
        const row = existing[0];
        if (row.tipe !== 'masuk' && row.tipe !== 'pakai_klinik') {
          throw new Error('Hanya pencatatan Stok Masuk atau Pemakaian Klinik yang dapat dibatalkan.');
        }
        await tx.delete(stokObatMutasi).where(eq(stokObatMutasi.id, mutasiId));
        const updatedObats = await tx
          .update(masterObat)
          .set({ stokSaatIni: sql`ROUND((${masterObat.stokSaatIni} - ${row.jumlahPerubahan})::numeric, 6)::double precision` })
          .where(eq(masterObat.id, row.obatId))
          .returning();
        return { deleted: row, updatedObat: updatedObats[0] ?? null };
      });
    });
  } catch (error: any) {
    console.error('Failed to undo stok mutasi:', error);
    throw new Error(error?.message || 'Gagal membatalkan pencatatan mutasi stok.', { cause: error });
  }
}

// ============================================================================
// OBSERVASI PASIEN & LOG PEMANTAUAN QUERIES
// ============================================================================
export async function getAllObservasi() {
  if (!db) {
    return [...memoryStore.observasi].sort(
      (a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
    );
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb.select().from(observasi).orderBy(desc(observasi.createdAt))
    );
  } catch (error) {
    console.error('Failed to fetch Observasi:', error);
    throw new Error('Failed to fetch Observasi records from Cloud SQL.', { cause: error });
  }
}

export async function getAllObservasiLogs() {
  if (!db) {
    return [...memoryStore.observasiLogs].sort(
      (a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
    );
  }
  const activeDb = db;
  try {
    return await withDbRetry(() =>
      activeDb.select().from(observasiLogs).orderBy(desc(observasiLogs.createdAt))
    );
  } catch (error) {
    console.error('Failed to fetch Observasi Logs:', error);
    throw new Error('Failed to fetch Observasi log records from Cloud SQL.', { cause: error });
  }
}

export async function upsertObservasiSingle(record: ObservasiInsert) {
  if (!db) {
    const idx = memoryStore.observasi.findIndex((o) => o.id === record.id);
    const row = toObservasiRow(record);
    if (idx !== -1) {
      memoryStore.observasi[idx] = { ...memoryStore.observasi[idx], ...row };
      return memoryStore.observasi[idx];
    }
    memoryStore.observasi.unshift(row);
    return row;
  }
  const activeDb = db;
  try {
    const res = await withDbRetry(() =>
      activeDb
        .insert(observasi)
        .values(record)
        .onConflictDoUpdate({
          target: observasi.id,
          set: {
            wbpId: sql`excluded.wbp_id`,
            kunjunganId: sql`excluded.kunjungan_id`,
            nama: sql`excluded.nama`,
            nik: sql`excluded.nik`,
            kamar: sql`excluded.kamar`,
            tanggalMulai: sql`excluded.tanggal_mulai`,
            jamMulai: sql`excluded.jam_mulai`,
            alasanObservasi: sql`excluded.alasan_observasi`,
            diagnosaAwal: sql`excluded.diagnosa_awal`,
            status: sql`excluded.status`,
            hasilAkhir: sql`excluded.hasil_akhir`,
            catatanAkhir: sql`excluded.catatan_akhir`,
            tanggalSelesai: sql`excluded.tanggal_selesai`,
            jamSelesai: sql`excluded.jam_selesai`,
            petugasMulai: sql`excluded.petugas_mulai`,
            petugasSelesai: sql`excluded.petugas_selesai`,
            dihapus: sql`excluded.dihapus`,
            diubahPada: sql`excluded.diubah_pada`,
          },
        })
        .returning()
    );
    return res[0];
  } catch (error) {
    console.error('Failed to upsert observasi:', error);
    throw new Error('Failed to save observation session.', { cause: error });
  }
}

export async function deleteObservasiById(id: string) {
  if (!db) {
    const idx = memoryStore.observasi.findIndex((o) => o.id === id);
    if (idx === -1) return [];
    const target = memoryStore.observasi[idx];
    const targetLogs = memoryStore.observasiLogs.filter((l) => l.observasiId === id);
    if (!target.dihapus && targetLogs.length > 0) {
      const metaMap = new Map(memoryStore.masterObat.map((m) => [m.id, m]));
      const restoreMap = accumulateObservasiLogsBaseQty(targetLogs, metaMap);
      applyMasterObatStockDeltasMem(restoreMap);
    }
    memoryStore.observasiLogs = memoryStore.observasiLogs.filter((l) => l.observasiId !== id);
    return memoryStore.observasi.splice(idx, 1);
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const existing = await tx.select().from(observasi).where(eq(observasi.id, id)).limit(1);
        if (existing.length === 0) return [];
        if (!existing[0].dihapus) {
          const targetLogs = await tx
            .select()
            .from(observasiLogs)
            .where(eq(observasiLogs.observasiId, id));
          if (targetLogs.length > 0) {
            const obatIds = collectObatIdsFromObservasiLogs(targetLogs);
            const metaRows =
              obatIds.length > 0
                ? await tx
                    .select({
                      id: masterObat.id,
                      isiPerVialMl: masterObat.isiPerVialMl,
                      satuanTerkecil: masterObat.satuanTerkecil,
                    })
                    .from(masterObat)
                    .where(inArray(masterObat.id, obatIds))
                : [];
            const metaMap = new Map(metaRows.map((m) => [m.id, m]));
            const restoreMap = accumulateObservasiLogsBaseQty(targetLogs, metaMap);
            await applyMasterObatStockDeltasTx(tx, restoreMap);
          }
        }
        await tx.delete(observasiLogs).where(eq(observasiLogs.observasiId, id));
        return await tx.delete(observasi).where(eq(observasi.id, id)).returning();
      });
    });
  } catch (error) {
    console.error('Failed to delete observasi:', error);
    throw new Error('Failed to delete observation session.', { cause: error });
  }
}

export async function upsertObservasiLogSingle(record: ObservasiLogInsert) {
  if (!db) {
    const parent = memoryStore.observasi.find((o) => o.id === record.observasiId);
    const isParentActive = !parent || !parent.dihapus;
    const idx = memoryStore.observasiLogs.findIndex((l) => l.id === record.id);
    const existingRow = idx !== -1 ? memoryStore.observasiLogs[idx] : undefined;
    const row = toObservasiLogRow(record);

    if (isParentActive) {
      const metaMap = new Map(memoryStore.masterObat.map((m) => [m.id, m]));
      const oldMap = existingRow
        ? accumulateObservasiLogsBaseQty([existingRow], metaMap)
        : new Map<string, number>();
      const newMap = accumulateObservasiLogsBaseQty([row], metaMap);
      const deltaMap = new Map<string, number>();
      for (const obatId of new Set([...oldMap.keys(), ...newMap.keys()])) {
        const delta = roundQty((oldMap.get(obatId) ?? 0) - (newMap.get(obatId) ?? 0), 6);
        if (Math.abs(delta) > 1e-6) deltaMap.set(obatId, delta);
      }
      applyMasterObatStockDeltasMem(deltaMap);
    }

    if (idx !== -1) {
      memoryStore.observasiLogs[idx] = { ...memoryStore.observasiLogs[idx], ...row };
      return memoryStore.observasiLogs[idx];
    }
    memoryStore.observasiLogs.unshift(row);
    return row;
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const [parentRows, existingRows] = await Promise.all([
          tx
            .select({ dihapus: observasi.dihapus })
            .from(observasi)
            .where(eq(observasi.id, record.observasiId))
            .limit(1),
          tx.select().from(observasiLogs).where(eq(observasiLogs.id, record.id)).limit(1),
        ]);
        const isParentActive = parentRows.length === 0 || !parentRows[0].dihapus;
        const existingRow = existingRows[0];

        if (isParentActive) {
          const involvedIds = Array.from(
            new Set([
              ...(existingRow ? collectObatIdsFromObservasiLogs([existingRow]) : []),
              ...collectObatIdsFromObservasiLogs([record]),
            ])
          );
          const metaRows =
            involvedIds.length > 0
              ? await tx
                  .select({
                    id: masterObat.id,
                    isiPerVialMl: masterObat.isiPerVialMl,
                    satuanTerkecil: masterObat.satuanTerkecil,
                  })
                  .from(masterObat)
                  .where(inArray(masterObat.id, involvedIds))
              : [];
          const metaMap = new Map(metaRows.map((m) => [m.id, m]));
          const oldMap = existingRow
            ? accumulateObservasiLogsBaseQty([existingRow], metaMap)
            : new Map<string, number>();
          const newMap = accumulateObservasiLogsBaseQty([record], metaMap);
          const deltaMap = new Map<string, number>();
          for (const obatId of new Set([...oldMap.keys(), ...newMap.keys()])) {
            const delta = roundQty((oldMap.get(obatId) ?? 0) - (newMap.get(obatId) ?? 0), 6);
            if (Math.abs(delta) > 1e-6) deltaMap.set(obatId, delta);
          }
          await applyMasterObatStockDeltasTx(tx, deltaMap);
        }

        const res = await tx
          .insert(observasiLogs)
          .values(record)
          .onConflictDoUpdate({
            target: observasiLogs.id,
            set: {
              tanggal: sql`excluded.tanggal`,
              jam: sql`excluded.jam`,
              tekananDarah: sql`excluded.tekanan_darah`,
              suhu: sql`excluded.suhu`,
              nadi: sql`excluded.nadi`,
              pernapasan: sql`excluded.pernapasan`,
              spo2: sql`excluded.spo2`,
              keluhan: sql`excluded.keluhan`,
              perkembangan: sql`excluded.perkembangan`,
              obatId: sql`excluded.obat_id`,
              jumlahObat: sql`excluded.jumlah_obat`,
              satuanObat: sql`excluded.satuan_obat`,
              aturanObat: sql`excluded.aturan_obat`,
              resepItems: sql`excluded.resep_items`,
              petugas: sql`excluded.petugas`,
              diubahPada: sql`excluded.diubah_pada`,
            },
          })
          .returning();
        return res[0];
      });
    });
  } catch (error) {
    console.error('Failed to upsert observasi log:', error);
    throw new Error('Failed to save observation log entry.', { cause: error });
  }
}

export async function deleteObservasiLogById(id: string) {
  if (!db) {
    const idx = memoryStore.observasiLogs.findIndex((l) => l.id === id);
    if (idx === -1) return [];
    const target = memoryStore.observasiLogs[idx];
    const parent = memoryStore.observasi.find((o) => o.id === target.observasiId);
    if (!parent || !parent.dihapus) {
      const metaMap = new Map(memoryStore.masterObat.map((m) => [m.id, m]));
      const restoreMap = accumulateObservasiLogsBaseQty([target], metaMap);
      applyMasterObatStockDeltasMem(restoreMap);
    }
    return memoryStore.observasiLogs.splice(idx, 1);
  }
  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      return await activeDb.transaction(async (tx) => {
        const existingRows = await tx
          .select()
          .from(observasiLogs)
          .where(eq(observasiLogs.id, id))
          .limit(1);
        if (existingRows.length === 0) return [];
        const target = existingRows[0];
        const parentRows = await tx
          .select({ dihapus: observasi.dihapus })
          .from(observasi)
          .where(eq(observasi.id, target.observasiId))
          .limit(1);
        const isParentActive = parentRows.length === 0 || !parentRows[0].dihapus;
        if (isParentActive) {
          const obatIds = collectObatIdsFromObservasiLogs([target]);
          const metaRows =
            obatIds.length > 0
              ? await tx
                  .select({
                    id: masterObat.id,
                    isiPerVialMl: masterObat.isiPerVialMl,
                    satuanTerkecil: masterObat.satuanTerkecil,
                  })
                  .from(masterObat)
                  .where(inArray(masterObat.id, obatIds))
              : [];
          const metaMap = new Map(metaRows.map((m) => [m.id, m]));
          const restoreMap = accumulateObservasiLogsBaseQty([target], metaMap);
          await applyMasterObatStockDeltasTx(tx, restoreMap);
        }
        return await tx.delete(observasiLogs).where(eq(observasiLogs.id, id)).returning();
      });
    });
  } catch (error) {
    console.error('Failed to delete observasi log:', error);
    throw new Error('Failed to delete observation log entry.', { cause: error });
  }
}

// Full Restore across all Klinik tables (atomic upsert for WBP to preserve Kamtib FK links & violations)
export async function restoreAllTables(payload: {
  wbp: WbpInsert[];
  kunjungan: KunjunganInsert[];
  referensi: ReferensiInsert[];
  penyakit: PenyakitInsert[];
  pengaturan?: any;
  sidbHistory: SidbHistoryInsert[];
  auditLogs: AuditLogInsert[];
  masterObat?: MasterObatInsert[];
  resepObat?: ResepObatInsert[];
  stokObatMutasi?: StokMutasiInsert[];
  observasi?: ObservasiInsert[];
  observasiLogs?: ObservasiLogInsert[];
  riwayatPindahKamar?: RiwayatPindahKamarInsert[];
  pelanggaranWbp?: PelanggaranWbpInsert[];
  hasCatatanKamar11InPayload?: boolean;
}) {
  if (!db) {
    const prevK11Map = new Map(
      memoryStore.wbp.map((w) => [
        w.id,
        {
          catatanKamar11: w.catatanKamar11 ?? '',
          catatanKamar11Pada: w.catatanKamar11Pada ?? '',
          catatanKamar11Oleh: w.catatanKamar11Oleh ?? '',
        },
      ])
    );
    memoryStore.wbp = payload.wbp.map((r) => {
      const row = toWbpRow(r);
      if (!payload.hasCatatanKamar11InPayload && prevK11Map.has(r.id)) {
        const prev = prevK11Map.get(r.id)!;
        row.catatanKamar11 = prev.catatanKamar11;
        row.catatanKamar11Pada = prev.catatanKamar11Pada;
        row.catatanKamar11Oleh = prev.catatanKamar11Oleh;
      }
      return row;
    });
    const wbpIdSet = new Set(memoryStore.wbp.map((w) => w.id));
    if (payload.pelanggaranWbp !== undefined) {
      memoryStore.pelanggaranWbp = payload.pelanggaranWbp.map((p) => ({
        id: p.id,
        wbpId: p.wbpId && wbpIdSet.has(p.wbpId) ? p.wbpId : null,
        namaWbp: p.namaWbp,
        nik: p.nik ?? '',
        tanggal: p.tanggal,
        keterangan: p.keterangan,
        petugas: p.petugas,
        dibuatPada: p.dibuatPada,
        diubahPada: p.diubahPada ?? '',
        createdAt: p.createdAt ?? new Date(),
      }));
    } else {
      memoryStore.pelanggaranWbp = memoryStore.pelanggaranWbp.map((p) => ({
        ...p,
        wbpId: p.wbpId && wbpIdSet.has(p.wbpId) ? p.wbpId : null,
      }));
    }
    if (payload.riwayatPindahKamar !== undefined) {
      memoryStore.riwayatPindahKamar = payload.riwayatPindahKamar.map((l) => ({
        id: l.id,
        wbpId: l.wbpId && wbpIdSet.has(l.wbpId) ? l.wbpId : null,
        namaWbp: l.namaWbp,
        nik: l.nik ?? '',
        blokLama: l.blokLama ?? '',
        kamarLama: l.kamarLama ?? '',
        blokBaru: l.blokBaru ?? '',
        kamarBaru: l.kamarBaru ?? '',
        sumber: l.sumber,
        catatan: l.catatan ?? '',
        petugas: l.petugas,
        tanggal: l.tanggal,
        jam: l.jam,
        waktu: l.waktu,
        createdAt: l.createdAt ?? new Date(),
      }));
    } else {
      memoryStore.riwayatPindahKamar = memoryStore.riwayatPindahKamar.map((l) => ({
        ...l,
        wbpId: l.wbpId && wbpIdSet.has(l.wbpId) ? l.wbpId : null,
      }));
    }
    memoryStore.kunjungan = payload.kunjungan.map(toKunjunganRow);
    memoryStore.observasi = (payload.observasi || []).map(toObservasiRow);
    memoryStore.observasiLogs = (payload.observasiLogs || []).map(toObservasiLogRow);
    memoryStore.referensi = payload.referensi.map((r) => ({
      id: r.id,
      keluhan: r.keluhan,
      masukPenyakit: r.masukPenyakit ?? null,
      kodeIcd10: r.kodeIcd10 ?? null,
      namaIcd10: r.namaIcd10 ?? null,
      jenis: r.jenis ?? 'Tidak Menular',
      catatan: r.catatan ?? null,
    }));
    memoryStore.penyakit = payload.penyakit.map((p) => ({ ...p }));
    if (payload.pengaturan) {
      memoryStore.pengaturan.set('app_settings', payload.pengaturan);
    }
    memoryStore.sidbHistory = payload.sidbHistory.map((h) => ({
      id: h.id,
      tanggal: h.tanggal,
      namaFile: h.namaFile,
      totalBaris: h.totalBaris ?? 0,
      wbpBaru: h.wbpBaru ?? 0,
      wbpDiperbarui: h.wbpDiperbarui ?? 0,
      wbpDitandaiCek: h.wbpDitandaiCek ?? 0,
      createdAt: h.createdAt ?? new Date(),
    }));
    memoryStore.auditLogs = payload.auditLogs.map((a) => ({
      id: a.id,
      waktu: a.waktu,
      aksi: a.aksi,
      rincian: a.rincian,
      perangkat: a.perangkat ?? null,
      createdAt: a.createdAt ?? new Date(),
    }));
    if (payload.masterObat) {
      memoryStore.masterObat = payload.masterObat.map((o) => ({
        id: o.id,
        nama: o.nama,
        kekuatan: o.kekuatan,
        satuanTerkecil: o.satuanTerkecil,
        isiPerKotak: o.isiPerKotak,
        isiPerStrip: o.isiPerStrip ?? 0,
        isiPerVialMl: o.isiPerVialMl ?? 0,
        stokSaatIni: o.stokSaatIni ?? 0,
        stokMinimum: o.stokMinimum ?? 10,
        modePemakaian: o.modePemakaian || inferModePemakaian(o.nama, o.satuanTerkecil),
        aktif: o.aktif ?? true,
        createdAt: o.createdAt ?? new Date(),
      }));
    }
    if (payload.resepObat) {
      memoryStore.resepObat = payload.resepObat.map((r) => ({
        id: r.id,
        kunjunganId: r.kunjunganId,
        obatId: r.obatId,
        jumlahPerMinum: r.jumlahPerMinum ?? null,
        frekuensiPerHari: r.frekuensiPerHari ?? null,
        lamaHari: r.lamaHari ?? null,
        jumlahDiberikan: r.jumlahDiberikan,
        satuanPemberian: r.satuanPemberian ?? null,
        potongStok: r.potongStok ?? true,
        aturanPakai: r.aturanPakai ?? null,
        catatan: r.catatan ?? null,
        createdAt: r.createdAt ?? new Date(),
      }));
    }
    if (payload.stokObatMutasi) {
      memoryStore.stokObatMutasi = payload.stokObatMutasi.map((m) => ({
        id: m.id,
        obatId: m.obatId,
        tipe: m.tipe,
        jumlahPerubahan: m.jumlahPerubahan,
        saldoSebelum: m.saldoSebelum,
        saldoSesudah: m.saldoSesudah,
        tanggal: m.tanggal,
        keterangan: m.keterangan ?? null,
        arsip: m.arsip ?? false,
        arsipTahun: m.arsipTahun ?? null,
        createdAt: m.createdAt ?? new Date(),
      }));
    }
    return true;
  }

  const activeDb = db;
  try {
    return await withDbRetry(async () => {
      await activeDb.transaction(async (tx) => {
        // 1. Delete Klinik-owned child tables first (NEVER delete pelanggaran_wbp or blindly delete wbp)
        await tx.delete(observasiLogs);
        await tx.delete(observasi);
        await tx.delete(resepObat);
        await tx.delete(kunjungan);
        await tx.delete(referensiIcd10);
        await tx.delete(daftarPenyakit);
        await tx.delete(sidbHistory);
        await tx.delete(auditLogs);
        if (payload.stokObatMutasi !== undefined) {
          await tx.delete(stokObatMutasi);
        }
        if (payload.masterObat) {
          await tx.delete(masterObat);
        }

        const insertInChunks = async <T extends any[]>(
          table: any,
          rows: T,
          chunkSize = 100
        ) => {
          for (let i = 0; i < rows.length; i += chunkSize) {
            await tx.insert(table).values(rows.slice(i, i + chunkSize)).onConflictDoNothing();
          }
        };

        // 2. Upsert WBP rows in place so Kamtib pelanggaran_wbp & riwayat_pindah_kamar FK links remain intact!
        const incomingWbpIds = Array.from(new Set(payload.wbp.map((w) => w.id).filter(Boolean)));
        if (payload.wbp.length > 0) {
          const chunkSize = 100;
          for (let i = 0; i < payload.wbp.length; i += chunkSize) {
            const chunk = payload.wbp.slice(i, i + chunkSize);
            await tx
              .insert(wbp)
              .values(chunk)
              .onConflictDoUpdate({
                target: wbp.id,
                set: {
                  no: sql`excluded.no`,
                  nik: sql`excluded.nik`,
                  noRegInstansi: sql`excluded.no_reg_instansi`,
                  nama: sql`excluded.nama`,
                  jenisKelamin: sql`excluded.jenis_kelamin`,
                  tempatLahir: sql`excluded.tempat_lahir`,
                  tanggalLahir: sql`excluded.tanggal_lahir`,
                  alamat: sql`excluded.alamat`,
                  namaAyah: sql`excluded.nama_ayah`,
                  namaIbu: sql`excluded.nama_ibu`,
                  pekerjaan: sql`excluded.pekerjaan`,
                  jenisKejahatan: sql`excluded.jenis_kejahatan`,
                  kategori: sql`excluded.kategori`,
                  lamaPidana: sql`excluded.lama_pidana`,
                  tanggalMasuk: sql`excluded.tanggal_masuk`,
                  tglEkspirasi: sql`excluded.tgl_ekspirasi`,
                  blok: sql`excluded.blok`,
                  kamar: sql`excluded.kamar`,
                  kamarSidb: sql`excluded.kamar_sidb`,
                  lokasiSel: sql`excluded.lokasi_sel`,
                  tglSuratPenahanan: sql`excluded.tgl_surat_penahanan`,
                  nomorSuratPenahanan: sql`excluded.nomor_surat_penahanan`,
                  statusData: sql`excluded.status_data`,
                  batchBpjs: sql`excluded.batch_bpjs`,
                  statusSkrining: sql`excluded.status_skrining`,
                  kendalaBpjs: sql`excluded.kendala_bpjs`,
                  dasarPbi: sql`excluded.dasar_pbi`,
                  catatanPenggabungan: sql`excluded.catatan_penggabungan`,
                  perluDicek: sql`excluded.perlu_dicek`,
                  statusArsip: sql`excluded.status_arsip`,
                  alasanArsip: sql`excluded.alasan_arsip`,
                  tanggalArsip: sql`excluded.tanggal_arsip`,
                  catatanArsip: sql`excluded.catatan_arsip`,
                  kamarSejak: sql`excluded.kamar_sejak`,
                  ...(payload.hasCatatanKamar11InPayload
                    ? {
                        catatanKamar11: sql`excluded.catatan_kamar_11`,
                        catatanKamar11Pada: sql`excluded.catatan_kamar_11_pada`,
                        catatanKamar11Oleh: sql`excluded.catatan_kamar_11_oleh`,
                      }
                    : {}),
                  sumberUpdate: sql`excluded.sumber_update`,
                  terakhirDiperbarui: sql`excluded.terakhir_diperbarui`,
                  dibuatPada: sql`excluded.dibuat_pada`,
                },
              });
          }
        }

        // Only delete WBP rows that are no longer in the backup
        if (incomingWbpIds.length > 0) {
          await tx.delete(wbp).where(notInArray(wbp.id, incomingWbpIds));
        } else {
          await tx.delete(wbp);
        }

        // 3. Re-insert Klinik child tables + optional riwayat_pindah_kamar
        if (payload.kunjungan.length > 0) await insertInChunks(kunjungan, payload.kunjungan);
        if (payload.observasi && payload.observasi.length > 0) {
          await insertInChunks(observasi, payload.observasi);
        }
        if (payload.observasiLogs && payload.observasiLogs.length > 0) {
          await insertInChunks(observasiLogs, payload.observasiLogs);
        }
        if (payload.referensi.length > 0) await insertInChunks(referensiIcd10, payload.referensi);
        if (payload.penyakit.length > 0) await insertInChunks(daftarPenyakit, payload.penyakit);
        if (payload.sidbHistory.length > 0) await insertInChunks(sidbHistory, payload.sidbHistory);
        if (payload.auditLogs.length > 0) await insertInChunks(auditLogs, payload.auditLogs);
        if (payload.masterObat && payload.masterObat.length > 0) {
          await insertInChunks(masterObat, payload.masterObat);
        }
        if (payload.resepObat && payload.resepObat.length > 0) {
          await insertInChunks(resepObat, payload.resepObat);
        }
        if (payload.stokObatMutasi && payload.stokObatMutasi.length > 0) {
          await insertInChunks(stokObatMutasi, payload.stokObatMutasi);
        }
        const incomingWbpIdSet = new Set(incomingWbpIds);
        if (payload.riwayatPindahKamar !== undefined) {
          await tx.delete(riwayatPindahKamar);
          if (payload.riwayatPindahKamar.length > 0) {
            const sanitizedRoomLogs = payload.riwayatPindahKamar.map((r) => ({
              ...r,
              wbpId: r.wbpId && incomingWbpIdSet.has(r.wbpId) ? r.wbpId : null,
            }));
            await insertInChunks(riwayatPindahKamar, sanitizedRoomLogs);
          }
        }
        if (payload.pelanggaranWbp !== undefined) {
          await tx.delete(pelanggaranWbp);
          if (payload.pelanggaranWbp.length > 0) {
            const sanitizedViolations = payload.pelanggaranWbp.map((v) => ({
              ...v,
              wbpId: v.wbpId && incomingWbpIdSet.has(v.wbpId) ? v.wbpId : null,
            }));
            await insertInChunks(pelanggaranWbp, sanitizedViolations);
          }
        }

        if (payload.pengaturan) {
          await tx
            .insert(pengaturanApp)
            .values({ key: 'app_settings', value: payload.pengaturan })
            .onConflictDoUpdate({
              target: pengaturanApp.key,
              set: { value: payload.pengaturan },
            });
        }

        await tx
          .insert(pengaturanApp)
          .values({ key: 'seeded_v1', value: true })
          .onConflictDoUpdate({
            target: pengaturanApp.key,
            set: { value: true },
          });
      });
      return true;
    });
  } catch (error) {
    console.error('Failed to restore full backup to DB:', error);
    throw new Error('Failed to restore full backup.', { cause: error });
  }
}

let schemaEnsured = false;
let schemaEnsureInFlight: Promise<void> | null = null;

export async function ensureDatabaseSchema(): Promise<void> {
  if (!db || schemaEnsured) return;
  if (!schemaEnsureInFlight) {
    const activeDb = db;
    schemaEnsureInFlight = withDbRetry(async () => {
      const colRes = await activeDb.execute(sql`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name IN ('wbp', 'kunjungan', 'master_obat', 'resep_obat', 'observasi', 'observasi_logs')
      `);
      const existingCols = new Set(
        (colRes.rows || []).map((r: any) => `${String(r.table_name)}.${String(r.column_name)}`)
      );

      const tryExec = async (statement: ReturnType<typeof sql>) => {
        try {
          await activeDb.execute(statement);
        } catch (err: any) {
          // Ignore ownership/already-exists errors for non-admin SQL_USER
          if (err?.code !== '42501' && err?.cause?.code !== '42501') {
            console.warn('Schema ensure step skipped:', err?.message || err);
          }
        }
      };

      if (!existingCols.has('kunjungan.jam_kunjungan')) {
        await tryExec(sql`ALTER TABLE IF EXISTS kunjungan ADD COLUMN IF NOT EXISTS jam_kunjungan text`);
      }
      if (!existingCols.has('master_obat.isi_per_vial_ml')) {
        await tryExec(
          sql`ALTER TABLE IF EXISTS master_obat ADD COLUMN IF NOT EXISTS isi_per_vial_ml double precision NOT NULL DEFAULT 0`
        );
      }
      if (!existingCols.has('master_obat.mode_pemakaian')) {
        await tryExec(
          sql`ALTER TABLE IF EXISTS master_obat ADD COLUMN IF NOT EXISTS mode_pemakaian text NOT NULL DEFAULT 'standar'`
        );
      }
      if (!existingCols.has('resep_obat.satuan_pemberian')) {
        await tryExec(
          sql`ALTER TABLE IF EXISTS resep_obat ADD COLUMN IF NOT EXISTS satuan_pemberian text`
        );
      }
      if (!existingCols.has('resep_obat.potong_stok')) {
        await tryExec(
          sql`ALTER TABLE IF EXISTS resep_obat ADD COLUMN IF NOT EXISTS potong_stok boolean NOT NULL DEFAULT true`
        );
      }
      if (!existingCols.has('observasi.id')) {
        await tryExec(sql`
          CREATE TABLE IF NOT EXISTS observasi (
            id text PRIMARY KEY,
            wbp_id text REFERENCES wbp(id) ON DELETE SET NULL,
            kunjungan_id text,
            nama text NOT NULL,
            nik text,
            kamar text DEFAULT '',
            tanggal_mulai text NOT NULL,
            jam_mulai text NOT NULL,
            alasan_observasi text NOT NULL,
            diagnosa_awal text,
            status text NOT NULL DEFAULT 'aktif',
            hasil_akhir text,
            catatan_akhir text,
            tanggal_selesai text,
            jam_selesai text,
            petugas_mulai text,
            petugas_selesai text,
            dihapus boolean DEFAULT false,
            dibuat_pada text,
            diubah_pada text,
            created_at timestamp DEFAULT now()
          )
        `);
      }
      if (!existingCols.has('observasi_logs.id')) {
        await tryExec(sql`
          CREATE TABLE IF NOT EXISTS observasi_logs (
            id text PRIMARY KEY,
            observasi_id text NOT NULL REFERENCES observasi(id) ON DELETE CASCADE,
            tanggal text NOT NULL,
            jam text NOT NULL,
            tekanan_darah text,
            suhu double precision,
            nadi integer,
            pernapasan integer,
            spo2 integer,
            keluhan text,
            perkembangan text,
            obat_id text REFERENCES master_obat(id) ON DELETE SET NULL,
            jumlah_obat double precision,
            satuan_obat text,
            aturan_obat text,
            resep_items jsonb,
            petugas text,
            dibuat_pada text,
            diubah_pada text,
            created_at timestamp DEFAULT now()
          )
        `);
      } else {
        if (!existingCols.has('observasi_logs.obat_id')) {
          await tryExec(
            sql`ALTER TABLE IF EXISTS observasi_logs ADD COLUMN IF NOT EXISTS obat_id text REFERENCES master_obat(id) ON DELETE SET NULL`
          );
        }
        if (!existingCols.has('observasi_logs.jumlah_obat')) {
          await tryExec(
            sql`ALTER TABLE IF EXISTS observasi_logs ADD COLUMN IF NOT EXISTS jumlah_obat double precision`
          );
        }
        if (!existingCols.has('observasi_logs.satuan_obat')) {
          await tryExec(
            sql`ALTER TABLE IF EXISTS observasi_logs ADD COLUMN IF NOT EXISTS satuan_obat text`
          );
        }
        if (!existingCols.has('observasi_logs.aturan_obat')) {
          await tryExec(
            sql`ALTER TABLE IF EXISTS observasi_logs ADD COLUMN IF NOT EXISTS aturan_obat text`
          );
        }
        if (!existingCols.has('observasi_logs.resep_items')) {
          await tryExec(
            sql`ALTER TABLE IF EXISTS observasi_logs ADD COLUMN IF NOT EXISTS resep_items jsonb`
          );
        }
      }

      await tryExec(sql`
        CREATE TABLE IF NOT EXISTS app_users (
          id serial PRIMARY KEY,
          username text NOT NULL UNIQUE,
          role text NOT NULL,
          display_name text NOT NULL,
          password_hash text NOT NULL,
          active boolean NOT NULL DEFAULT true,
          created_at timestamp DEFAULT now(),
          updated_at timestamp DEFAULT now()
        )
      `);

      await tryExec(sql`
        CREATE TABLE IF NOT EXISTS riwayat_pindah_kamar (
          id text PRIMARY KEY,
          wbp_id text REFERENCES wbp(id) ON DELETE SET NULL,
          nama_wbp text NOT NULL,
          nik text DEFAULT '',
          blok_lama text DEFAULT '',
          kamar_lama text DEFAULT '',
          blok_baru text DEFAULT '',
          kamar_baru text DEFAULT '',
          sumber text NOT NULL,
          catatan text DEFAULT '',
          petugas text NOT NULL,
          tanggal text NOT NULL,
          jam text NOT NULL,
          waktu text NOT NULL,
          created_at timestamp DEFAULT now()
        )
      `);

      await tryExec(sql`
        CREATE TABLE IF NOT EXISTS pelanggaran_wbp (
          id text PRIMARY KEY,
          wbp_id text REFERENCES wbp(id) ON DELETE SET NULL,
          nama_wbp text NOT NULL,
          nik text DEFAULT '',
          tanggal text NOT NULL,
          keterangan text NOT NULL,
          petugas text NOT NULL,
          dibuat_pada text NOT NULL,
          diubah_pada text DEFAULT '',
          created_at timestamp DEFAULT now()
        )
      `);

      await tryExec(sql`ALTER TABLE IF EXISTS wbp ADD COLUMN IF NOT EXISTS status_arsip text NOT NULL DEFAULT 'aktif'`);
      await tryExec(sql`ALTER TABLE IF EXISTS wbp ADD COLUMN IF NOT EXISTS alasan_arsip text DEFAULT ''`);
      await tryExec(sql`ALTER TABLE IF EXISTS wbp ADD COLUMN IF NOT EXISTS tanggal_arsip text DEFAULT ''`);
      await tryExec(sql`ALTER TABLE IF EXISTS wbp ADD COLUMN IF NOT EXISTS catatan_arsip text DEFAULT ''`);
      await tryExec(sql`ALTER TABLE IF EXISTS wbp ADD COLUMN IF NOT EXISTS kamar_sejak text DEFAULT ''`);
      await tryExec(sql`ALTER TABLE IF EXISTS wbp ADD COLUMN IF NOT EXISTS catatan_kamar_11 text DEFAULT ''`);
      await tryExec(sql`ALTER TABLE IF EXISTS wbp ADD COLUMN IF NOT EXISTS catatan_kamar_11_pada text DEFAULT ''`);
      await tryExec(sql`ALTER TABLE IF EXISTS wbp ADD COLUMN IF NOT EXISTS catatan_kamar_11_oleh text DEFAULT ''`);

      // Safe non-destructive indexes for query speed across large tables
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_wbp_status_arsip_kamar ON wbp (status_arsip, kamar)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_wbp_nik ON wbp (nik)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_kunjungan_arsip_created_at ON kunjungan (arsip, created_at DESC)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_kunjungan_wbp_id ON kunjungan (wbp_id)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_kunjungan_tanggal ON kunjungan (tanggal)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_resep_obat_kunjungan_id ON resep_obat (kunjungan_id)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_resep_obat_obat_id ON resep_obat (obat_id)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_stok_mutasi_obat_arsip ON stok_obat_mutasi (obat_id, arsip)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_observasi_status_dihapus ON observasi (status, dihapus)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_observasi_wbp_id ON observasi (wbp_id)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_observasi_logs_observasi_id ON observasi_logs (observasi_id)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_riwayat_pindah_wbp_id ON riwayat_pindah_kamar (wbp_id)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_riwayat_pindah_waktu ON riwayat_pindah_kamar (waktu DESC)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_pelanggaran_wbp_id ON pelanggaran_wbp (wbp_id)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_pelanggaran_dibuat_pada ON pelanggaran_wbp (dibuat_pada DESC)`);
      await tryExec(sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC)`);

      schemaEnsured = true;
    })
      .catch((err) => {
        schemaEnsured = true;
        console.warn('Could not verify optional Cloud SQL schema extensions:', err);
      })
      .finally(() => {
        schemaEnsureInFlight = null;
      });
  }
  await schemaEnsureInFlight;
}

// ============================================================================
// APP USERS & RIWAYAT PINDAH KAMAR (KAMTIB)
// ============================================================================
export async function getAppUserByUsername(username: string): Promise<AppUserRow | null> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser) return null;
  if (!db) {
    return (
      memoryStore.appUsers.find((u) => u.username.toLowerCase() === cleanUser) || null
    );
  }
  return withDbRetry(async () => {
    const rows = await db!
      .select()
      .from(appUsers)
      .where(eq(appUsers.username, cleanUser))
      .limit(1);
    return rows[0] || null;
  });
}

export async function upsertAppUser(input: {
  username: string;
  role: 'klinik' | 'kamtib';
  displayName: string;
  passwordHash: string;
  active?: boolean;
}): Promise<AppUserRow> {
  const cleanUser = input.username.trim().toLowerCase();
  const now = new Date();
  if (!db) {
    const existingIdx = memoryStore.appUsers.findIndex(
      (u) => u.username.toLowerCase() === cleanUser
    );
    if (existingIdx !== -1) {
      const updated: AppUserRow = {
        ...memoryStore.appUsers[existingIdx],
        role: input.role,
        displayName: input.displayName,
        passwordHash: input.passwordHash,
        active: input.active ?? true,
        updatedAt: now,
      };
      memoryStore.appUsers[existingIdx] = updated;
      return updated;
    }
    const created: AppUserRow = {
      id: memoryStore.appUsers.length + 1,
      username: cleanUser,
      role: input.role,
      displayName: input.displayName,
      passwordHash: input.passwordHash,
      active: input.active ?? true,
      createdAt: now,
      updatedAt: now,
    };
    memoryStore.appUsers.push(created);
    return created;
  }

  return withDbRetry(async () => {
    const rows = await db!
      .insert(appUsers)
      .values({
        username: cleanUser,
        role: input.role,
        displayName: input.displayName,
        passwordHash: input.passwordHash,
        active: input.active ?? true,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: appUsers.username,
        set: {
          role: input.role,
          displayName: input.displayName,
          passwordHash: input.passwordHash,
          active: input.active ?? true,
          updatedAt: now,
        },
      })
      .returning();
    return rows[0];
  });
}

export async function updateAppUserPassword(
  username: string,
  newPasswordHash: string
): Promise<boolean> {
  const cleanUser = username.trim().toLowerCase();
  const now = new Date();
  if (!db) {
    const existing = memoryStore.appUsers.find(
      (u) => u.username.toLowerCase() === cleanUser
    );
    if (!existing) return false;
    existing.passwordHash = newPasswordHash;
    existing.updatedAt = now;
    return true;
  }
  return withDbRetry(async () => {
    const updated = await db!
      .update(appUsers)
      .set({ passwordHash: newPasswordHash, updatedAt: now })
      .where(eq(appUsers.username, cleanUser))
      .returning({ id: appUsers.id });
    return updated.length > 0;
  });
}

export async function getAllRiwayatPindahKamar(
  limitCount: number | null = 1000
): Promise<RiwayatPindahKamarRow[]> {
  if (!db) {
    const sorted = [...memoryStore.riwayatPindahKamar].sort((a, b) =>
      String(b.waktu).localeCompare(String(a.waktu))
    );
    return limitCount ? sorted.slice(0, limitCount) : sorted;
  }
  return withDbRetry(async () => {
    const query = db!
      .select()
      .from(riwayatPindahKamar)
      .orderBy(desc(riwayatPindahKamar.waktu), desc(riwayatPindahKamar.createdAt));
    if (limitCount && limitCount > 0) {
      return query.limit(limitCount);
    }
    return query;
  });
}

export async function insertRiwayatPindahKamarBatch(
  entries: RiwayatPindahKamarInsert[]
): Promise<void> {
  if (!entries.length) return;
  if (!db) {
    for (const entry of entries) {
      memoryStore.riwayatPindahKamar.unshift({
        id: entry.id,
        wbpId: entry.wbpId ?? null,
        namaWbp: entry.namaWbp,
        nik: entry.nik ?? '',
        blokLama: entry.blokLama ?? '',
        kamarLama: entry.kamarLama ?? '',
        blokBaru: entry.blokBaru ?? '',
        kamarBaru: entry.kamarBaru ?? '',
        sumber: entry.sumber,
        catatan: entry.catatan ?? '',
        petugas: entry.petugas,
        tanggal: entry.tanggal,
        jam: entry.jam,
        waktu: entry.waktu,
        createdAt: new Date(),
      });
    }
    return;
  }
  await withDbRetry(async () => {
    await db!.insert(riwayatPindahKamar).values(entries).onConflictDoNothing();
  });
}

export async function getWbpByIds(ids: string[]): Promise<WbpRow[]> {
  const cleanIds = Array.from(new Set(ids.map((id) => String(id || '').trim()).filter(Boolean)));
  if (!cleanIds.length) return [];
  if (!db) {
    const set = new Set(cleanIds);
    return memoryStore.wbp.filter((w) => set.has(w.id));
  }
  return withDbRetry(async () => {
    return db!.select().from(wbp).where(inArray(wbp.id, cleanIds));
  });
}

export async function updateWbpRoomsWithLogs(params: {
  updates: {
    id: string;
    blok: string;
    kamar: string;
    kamarSidb: string;
    kamarSejak: string;
    resetCatatanKamar11?: boolean;
    sumberUpdate: string;
    terakhirDiperbarui: string;
  }[];
  logs: RiwayatPindahKamarInsert[];
}): Promise<WbpRow[]> {
  if (!params.updates.length) return [];
  if (!db) {
    const result: WbpRow[] = [];
    for (const u of params.updates) {
      const idx = memoryStore.wbp.findIndex((w) => w.id === u.id);
      if (idx === -1) continue;
      memoryStore.wbp[idx] = {
        ...memoryStore.wbp[idx],
        blok: u.blok,
        kamar: u.kamar,
        kamarSidb: u.kamarSidb,
        kamarSejak: u.kamarSejak,
        ...(u.resetCatatanKamar11
          ? { catatanKamar11: '', catatanKamar11Pada: '', catatanKamar11Oleh: '' }
          : {}),
        sumberUpdate: u.sumberUpdate,
        terakhirDiperbarui: u.terakhirDiperbarui,
      };
      result.push(memoryStore.wbp[idx]);
    }
    await insertRiwayatPindahKamarBatch(params.logs);
    return result;
  }

  return withDbRetry(async () => {
    return db!.transaction(async (tx) => {
      const chunkSize = 100;
      for (let i = 0; i < params.updates.length; i += chunkSize) {
        const chunk = params.updates.slice(i, i + chunkSize);
        const valuesSql = sql.join(
          chunk.map(
            (u) =>
              sql`(${u.id}::text, ${u.blok}::text, ${u.kamar}::text, ${u.kamarSidb}::text, ${u.kamarSejak}::text, ${Boolean(u.resetCatatanKamar11)}::boolean, ${u.sumberUpdate}::text, ${u.terakhirDiperbarui}::text)`
          ),
          sql`, `
        );
        await tx.execute(sql`
          UPDATE wbp AS w
          SET
            blok = v.blok,
            kamar = v.kamar,
            kamar_sidb = v.kamar_sidb,
            kamar_sejak = v.kamar_sejak,
            catatan_kamar_11 = CASE WHEN v.reset_k11 THEN '' ELSE w.catatan_kamar_11 END,
            catatan_kamar_11_pada = CASE WHEN v.reset_k11 THEN '' ELSE w.catatan_kamar_11_pada END,
            catatan_kamar_11_oleh = CASE WHEN v.reset_k11 THEN '' ELSE w.catatan_kamar_11_oleh END,
            sumber_update = v.sumber_update,
            terakhir_diperbarui = v.terakhir_diperbarui
          FROM (VALUES ${valuesSql}) AS v(
            id, blok, kamar, kamar_sidb, kamar_sejak, reset_k11, sumber_update, terakhir_diperbarui
          )
          WHERE w.id = v.id
        `);
      }

      const ids = params.updates.map((u) => u.id);
      const updatedRows: WbpRow[] =
        ids.length > 0 ? await tx.select().from(wbp).where(inArray(wbp.id, ids)) : [];

      if (params.logs.length > 0) {
        for (let i = 0; i < params.logs.length; i += 150) {
          await tx
            .insert(riwayatPindahKamar)
            .values(params.logs.slice(i, i + 150))
            .onConflictDoNothing();
        }
      }
      return updatedRows;
    });
  });
}

export interface KamtibSidbSafeUpdate {
  id: string;
  nama: string;
  nik?: string;
  noRegInstansi?: string;
  jenisKelamin?: string;
  tempatLahir?: string;
  tanggalLahir?: string;
  alamat?: string;
  pekerjaan?: string;
  jenisKejahatan?: string;
  kategori?: string;
  lamaPidana?: string;
  tanggalMasuk?: string;
  tglEkspirasi?: string;
  blok: string;
  kamar: string;
  kamarSidb: string;
  kamarSejak?: string; // only set when room actually changed
  resetCatatanKamar11?: boolean;
  statusData: string;
  perluDicek: boolean;
  sumberUpdate: string;
  terakhirDiperbarui: string;
}

export async function applyKamtibSidbUpdatesInDb(params: {
  newRecords: WbpInsert[];
  updatedRecords: KamtibSidbSafeUpdate[];
  missingIds: string[];
  historyEntry: SidbHistoryInsert;
  roomLogs: RiwayatPindahKamarInsert[];
  autoArchive?: {
    alasanArsip: 'Bebas' | 'Pindah';
    tanggalArsip: string;
    catatanArsip: string;
    terakhirDiperbarui: string;
  };
}): Promise<{ added: number; updated: number; flagged: number; archived: number; loggedRooms: number }> {
  const { newRecords, updatedRecords, missingIds, historyEntry, roomLogs, autoArchive } = params;
  const cleanMissingIds = Array.from(new Set(missingIds.filter(Boolean)));
  const updatedIdSet = new Set(updatedRecords.map((u) => u.id));
  const safeMissingIds = cleanMissingIds.filter((id) => !updatedIdSet.has(id));

  if (!db) {
    let added = 0;
    for (const r of newRecords) {
      const idx = memoryStore.wbp.findIndex((w) => w.id === r.id);
      const row = toWbpRow(r);
      if (idx !== -1) memoryStore.wbp[idx] = row;
      else memoryStore.wbp.push(row);
      added += 1;
    }
    let updated = 0;
    for (const u of updatedRecords) {
      const idx = memoryStore.wbp.findIndex((w) => w.id === u.id);
      if (idx === -1) continue;
      const prev = memoryStore.wbp[idx];
      memoryStore.wbp[idx] = {
        ...prev,
        nama: u.nama,
        nik: u.nik ?? prev.nik,
        noRegInstansi: u.noRegInstansi ?? prev.noRegInstansi,
        jenisKelamin: u.jenisKelamin ?? prev.jenisKelamin,
        tempatLahir: u.tempatLahir ?? prev.tempatLahir,
        tanggalLahir: u.tanggalLahir ?? prev.tanggalLahir,
        alamat: u.alamat ?? prev.alamat,
        pekerjaan: u.pekerjaan ?? prev.pekerjaan,
        jenisKejahatan: u.jenisKejahatan ?? prev.jenisKejahatan,
        kategori: u.kategori ?? prev.kategori,
        lamaPidana: u.lamaPidana ?? prev.lamaPidana,
        tanggalMasuk: u.tanggalMasuk ?? prev.tanggalMasuk,
        tglEkspirasi: u.tglEkspirasi ?? prev.tglEkspirasi,
        blok: u.blok,
        kamar: u.kamar,
        kamarSidb: u.kamarSidb,
        ...(u.kamarSejak !== undefined ? { kamarSejak: u.kamarSejak } : {}),
        ...(u.resetCatatanKamar11
          ? { catatanKamar11: '', catatanKamar11Pada: '', catatanKamar11Oleh: '' }
          : {}),
        statusData: u.statusData,
        perluDicek: false,
        statusArsip: 'aktif',
        sumberUpdate: u.sumberUpdate,
        terakhirDiperbarui: u.terakhirDiperbarui,
      };
      updated += 1;
    }
    let flagged = 0;
    let archived = 0;
    for (const id of safeMissingIds) {
      const idx = memoryStore.wbp.findIndex((w) => w.id === id);
      if (idx !== -1 && memoryStore.wbp[idx].statusArsip !== 'arsip') {
        if (autoArchive) {
          memoryStore.wbp[idx] = {
            ...memoryStore.wbp[idx],
            statusArsip: 'arsip',
            alasanArsip: autoArchive.alasanArsip,
            tanggalArsip: autoArchive.tanggalArsip,
            catatanArsip: autoArchive.catatanArsip,
            perluDicek: false,
            sumberUpdate: 'SIDB',
            terakhirDiperbarui: autoArchive.terakhirDiperbarui,
          };
          archived += 1;
        } else {
          memoryStore.wbp[idx] = { ...memoryStore.wbp[idx], perluDicek: true };
          flagged += 1;
        }
      }
    }
    memoryStore.sidbHistory.unshift({
      id: historyEntry.id,
      tanggal: historyEntry.tanggal,
      namaFile: historyEntry.namaFile,
      totalBaris: historyEntry.totalBaris ?? 0,
      wbpBaru: historyEntry.wbpBaru ?? 0,
      wbpDiperbarui: historyEntry.wbpDiperbarui ?? 0,
      wbpDitandaiCek: historyEntry.wbpDitandaiCek ?? 0,
      createdAt: new Date(),
    });
    await insertRiwayatPindahKamarBatch(roomLogs);
    return { added, updated, flagged, archived, loggedRooms: roomLogs.length };
  }

  return withDbRetry(async () => {
    return db!.transaction(async (tx) => {
      let added = 0;
      if (newRecords.length > 0) {
        const chunkSize = 150;
        for (let i = 0; i < newRecords.length; i += chunkSize) {
          const chunk = newRecords.slice(i, i + chunkSize);
          await tx.insert(wbp).values(chunk).onConflictDoNothing();
          added += chunk.length;
        }
      }

      let updated = 0;
      if (updatedRecords.length > 0) {
        const chunkSize = 100;
        for (let i = 0; i < updatedRecords.length; i += chunkSize) {
          const chunk = updatedRecords.slice(i, i + chunkSize);
          const valuesSql = sql.join(
            chunk.map(
              (u) => sql`(
                ${u.id}::text,
                ${u.nama}::text,
                ${u.nik ?? ''}::text,
                ${u.noRegInstansi ?? ''}::text,
                ${u.jenisKelamin ?? 'Laki-laki'}::text,
                ${u.tempatLahir ?? ''}::text,
                ${u.tanggalLahir ?? ''}::text,
                ${u.alamat ?? ''}::text,
                ${u.pekerjaan ?? ''}::text,
                ${u.jenisKejahatan ?? ''}::text,
                ${u.kategori ?? 'Narapidana'}::text,
                ${u.lamaPidana ?? ''}::text,
                ${u.tanggalMasuk ?? ''}::text,
                ${u.tglEkspirasi ?? ''}::text,
                ${u.blok}::text,
                ${u.kamar}::text,
                ${u.kamarSidb}::text,
                ${u.kamarSejak !== undefined}::boolean,
                ${u.kamarSejak ?? ''}::text,
                ${Boolean(u.resetCatatanKamar11)}::boolean,
                ${u.statusData}::text,
                ${u.sumberUpdate}::text,
                ${u.terakhirDiperbarui}::text
              )`
            ),
            sql`, `
          );
          const res = await tx.execute(sql`
            UPDATE wbp AS w
            SET
              nama = v.nama,
              nik = v.nik,
              no_reg_instansi = v.no_reg_instansi,
              jenis_kelamin = v.jenis_kelamin,
              tempat_lahir = v.tempat_lahir,
              tanggal_lahir = v.tanggal_lahir,
              alamat = v.alamat,
              pekerjaan = v.pekerjaan,
              jenis_kejahatan = v.jenis_kejahatan,
              kategori = v.kategori,
              lama_pidana = v.lama_pidana,
              tanggal_masuk = v.tanggal_masuk,
              tgl_ekspirasi = v.tgl_ekspirasi,
              blok = v.blok,
              kamar = v.kamar,
              kamar_sidb = v.kamar_sidb,
              kamar_sejak = CASE WHEN v.has_kamar_sejak THEN v.kamar_sejak ELSE w.kamar_sejak END,
              catatan_kamar_11 = CASE WHEN v.reset_k11 THEN '' ELSE w.catatan_kamar_11 END,
              catatan_kamar_11_pada = CASE WHEN v.reset_k11 THEN '' ELSE w.catatan_kamar_11_pada END,
              catatan_kamar_11_oleh = CASE WHEN v.reset_k11 THEN '' ELSE w.catatan_kamar_11_oleh END,
              status_data = v.status_data,
              perlu_dicek = false,
              status_arsip = 'aktif',
              sumber_update = v.sumber_update,
              terakhir_diperbarui = v.terakhir_diperbarui
            FROM (VALUES ${valuesSql}) AS v(
              id, nama, nik, no_reg_instansi, jenis_kelamin, tempat_lahir, tanggal_lahir,
              alamat, pekerjaan, jenis_kejahatan, kategori, lama_pidana, tanggal_masuk,
              tgl_ekspirasi, blok, kamar, kamar_sidb, has_kamar_sejak, kamar_sejak,
              reset_k11, status_data, sumber_update, terakhir_diperbarui
            )
            WHERE w.id = v.id
          `);
          updated += Number((res as any)?.rowCount ?? chunk.length);
        }
      }

      let flagged = 0;
      let archived = 0;
      if (safeMissingIds.length > 0) {
        if (autoArchive) {
          const res = await tx
            .update(wbp)
            .set({
              statusArsip: 'arsip',
              alasanArsip: autoArchive.alasanArsip,
              tanggalArsip: autoArchive.tanggalArsip,
              catatanArsip: autoArchive.catatanArsip,
              perluDicek: false,
              sumberUpdate: 'SIDB',
              terakhirDiperbarui: autoArchive.terakhirDiperbarui,
            })
            .where(and(inArray(wbp.id, safeMissingIds), ne(wbp.statusArsip, 'arsip')))
            .returning({ id: wbp.id });
          archived = res.length;
        } else {
          const res = await tx
            .update(wbp)
            .set({ perluDicek: true })
            .where(and(inArray(wbp.id, safeMissingIds), ne(wbp.statusArsip, 'arsip')))
            .returning({ id: wbp.id });
          flagged = res.length;
        }
      }

      await tx.insert(sidbHistory).values(historyEntry).onConflictDoNothing();

      if (roomLogs.length > 0) {
        await tx.insert(riwayatPindahKamar).values(roomLogs).onConflictDoNothing();
      }

      return { added, updated, flagged, archived, loggedRooms: roomLogs.length };
    });
  });
}

export async function deleteFlaggedWbpByIds(ids: string[]): Promise<number> {
  const cleanIds = Array.from(new Set(ids.map((id) => String(id || '').trim()).filter(Boolean)));
  if (!cleanIds.length) return 0;
  if (!db) {
    const idSet = new Set(cleanIds);
    const before = memoryStore.wbp.length;
    memoryStore.wbp = memoryStore.wbp.filter((w) => !(idSet.has(w.id) && w.perluDicek));
    return before - memoryStore.wbp.length;
  }
  return withDbRetry(async () => {
    const deleted = await db!
      .delete(wbp)
      .where(and(inArray(wbp.id, cleanIds), eq(wbp.perluDicek, true)))
      .returning({ id: wbp.id });
    return deleted.length;
  });
}

export async function archiveWbpInDb(params: {
  wbpIds: string[];
  alasanArsip: 'Bebas' | 'Pindah';
  tanggalArsip: string;
  catatanArsip: string;
  terakhirDiperbarui: string;
}): Promise<WbpRow[]> {
  const cleanIds = Array.from(new Set(params.wbpIds.map((id) => String(id || '').trim()).filter(Boolean)));
  if (!cleanIds.length) return [];
  if (!db) {
    const set = new Set(cleanIds);
    const updated: WbpRow[] = [];
    for (let i = 0; i < memoryStore.wbp.length; i++) {
      if (!set.has(memoryStore.wbp[i].id)) continue;
      memoryStore.wbp[i] = {
        ...memoryStore.wbp[i],
        statusArsip: 'arsip',
        alasanArsip: params.alasanArsip,
        tanggalArsip: params.tanggalArsip,
        catatanArsip: params.catatanArsip,
        perluDicek: false,
        sumberUpdate: `Arsip Kamtib (${params.alasanArsip})`,
        terakhirDiperbarui: params.terakhirDiperbarui,
      };
      updated.push(memoryStore.wbp[i]);
    }
    return updated;
  }
  return withDbRetry(async () => {
    return db!
      .update(wbp)
      .set({
        statusArsip: 'arsip',
        alasanArsip: params.alasanArsip,
        tanggalArsip: params.tanggalArsip,
        catatanArsip: params.catatanArsip,
        perluDicek: false,
        sumberUpdate: `Arsip Kamtib (${params.alasanArsip})`,
        terakhirDiperbarui: params.terakhirDiperbarui,
      })
      .where(inArray(wbp.id, cleanIds))
      .returning();
  });
}

export async function updateArchivedWbpNoteInDb(params: {
  wbpId: string;
  alasanArsip: 'Bebas' | 'Pindah';
  tanggalArsip: string;
  catatanArsip: string;
  terakhirDiperbarui: string;
}): Promise<WbpRow | null> {
  if (!db) {
    const idx = memoryStore.wbp.findIndex((w) => w.id === params.wbpId);
    if (idx === -1) return null;
    memoryStore.wbp[idx] = {
      ...memoryStore.wbp[idx],
      alasanArsip: params.alasanArsip,
      tanggalArsip: params.tanggalArsip,
      catatanArsip: params.catatanArsip,
      terakhirDiperbarui: params.terakhirDiperbarui,
    };
    return memoryStore.wbp[idx];
  }
  return withDbRetry(async () => {
    const rows = await db!
      .update(wbp)
      .set({
        alasanArsip: params.alasanArsip,
        tanggalArsip: params.tanggalArsip,
        catatanArsip: params.catatanArsip,
        terakhirDiperbarui: params.terakhirDiperbarui,
      })
      .where(and(eq(wbp.id, params.wbpId), eq(wbp.statusArsip, 'arsip')))
      .returning();
    return rows[0] || null;
  });
}

export async function restoreArchivedWbpInDb(params: {
  wbpId: string;
  terakhirDiperbarui: string;
}): Promise<WbpRow | null> {
  if (!db) {
    const idx = memoryStore.wbp.findIndex((w) => w.id === params.wbpId);
    if (idx === -1) return null;
    memoryStore.wbp[idx] = {
      ...memoryStore.wbp[idx],
      statusArsip: 'aktif',
      alasanArsip: '',
      tanggalArsip: '',
      catatanArsip: '',
      perluDicek: false,
      sumberUpdate: 'Dipulihkan Kamtib',
      terakhirDiperbarui: params.terakhirDiperbarui,
    };
    return memoryStore.wbp[idx];
  }
  return withDbRetry(async () => {
    const rows = await db!
      .update(wbp)
      .set({
        statusArsip: 'aktif',
        alasanArsip: '',
        tanggalArsip: '',
        catatanArsip: '',
        perluDicek: false,
        sumberUpdate: 'Dipulihkan Kamtib',
        terakhirDiperbarui: params.terakhirDiperbarui,
      })
      .where(eq(wbp.id, params.wbpId))
      .returning();
    return rows[0] || null;
  });
}

export async function updateKamar11NoteInDb(params: {
  wbpId: string;
  catatanKamar11: string;
  catatanKamar11Pada: string;
  catatanKamar11Oleh: string;
}): Promise<WbpRow | null> {
  if (!db) {
    const idx = memoryStore.wbp.findIndex((w) => w.id === params.wbpId);
    if (idx === -1) return null;
    memoryStore.wbp[idx] = {
      ...memoryStore.wbp[idx],
      catatanKamar11: params.catatanKamar11,
      catatanKamar11Pada: params.catatanKamar11Pada,
      catatanKamar11Oleh: params.catatanKamar11Oleh,
    };
    return memoryStore.wbp[idx];
  }
  return withDbRetry(async () => {
    const rows = await db!
      .update(wbp)
      .set({
        catatanKamar11: params.catatanKamar11,
        catatanKamar11Pada: params.catatanKamar11Pada,
        catatanKamar11Oleh: params.catatanKamar11Oleh,
      })
      .where(eq(wbp.id, params.wbpId))
      .returning();
    return rows[0] || null;
  });
}

export async function getAllPelanggaranWbp(
  limitCount: number | null = 1000
): Promise<PelanggaranWbpRow[]> {
  if (!db) {
    const sorted = [...memoryStore.pelanggaranWbp].sort((a, b) =>
      String(b.dibuatPada).localeCompare(String(a.dibuatPada))
    );
    return limitCount ? sorted.slice(0, limitCount) : sorted;
  }
  return withDbRetry(async () => {
    const query = db!
      .select()
      .from(pelanggaranWbp)
      .orderBy(desc(pelanggaranWbp.dibuatPada), desc(pelanggaranWbp.createdAt));
    if (limitCount && limitCount > 0) {
      return query.limit(limitCount);
    }
    return query;
  });
}

export async function insertPelanggaranWbp(
  entry: PelanggaranWbpInsert
): Promise<PelanggaranWbpRow> {
  if (!db) {
    const row: PelanggaranWbpRow = {
      id: entry.id,
      wbpId: entry.wbpId ?? null,
      namaWbp: entry.namaWbp,
      nik: entry.nik ?? '',
      tanggal: entry.tanggal,
      keterangan: entry.keterangan,
      petugas: entry.petugas,
      dibuatPada: entry.dibuatPada,
      diubahPada: entry.diubahPada ?? '',
      createdAt: new Date(),
    };
    memoryStore.pelanggaranWbp.unshift(row);
    return row;
  }
  return withDbRetry(async () => {
    const rows = await db!.insert(pelanggaranWbp).values(entry).returning();
    return rows[0];
  });
}

export async function updatePelanggaranWbp(
  id: string,
  updates: { tanggal: string; keterangan: string; diubahPada: string }
): Promise<PelanggaranWbpRow | null> {
  if (!db) {
    const idx = memoryStore.pelanggaranWbp.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    memoryStore.pelanggaranWbp[idx] = {
      ...memoryStore.pelanggaranWbp[idx],
      tanggal: updates.tanggal,
      keterangan: updates.keterangan,
      diubahPada: updates.diubahPada,
    };
    return memoryStore.pelanggaranWbp[idx];
  }
  return withDbRetry(async () => {
    const rows = await db!
      .update(pelanggaranWbp)
      .set({
        tanggal: updates.tanggal,
        keterangan: updates.keterangan,
        diubahPada: updates.diubahPada,
      })
      .where(eq(pelanggaranWbp.id, id))
      .returning();
    return rows[0] || null;
  });
}

export async function deletePelanggaranWbpById(id: string): Promise<boolean> {
  if (!db) {
    const before = memoryStore.pelanggaranWbp.length;
    memoryStore.pelanggaranWbp = memoryStore.pelanggaranWbp.filter((p) => p.id !== id);
    return memoryStore.pelanggaranWbp.length < before;
  }
  return withDbRetry(async () => {
    const rows = await db!
      .delete(pelanggaranWbp)
      .where(eq(pelanggaranWbp.id, id))
      .returning({ id: pelanggaranWbp.id });
    return rows.length > 0;
  });
}

// Role-isolated Kamtib Full Restore (preserves all Klinik medical/BPJS columns & tables)
export async function restoreKamtibBackupInDb(payload: {
  wbp: WbpInsert[];
  roomLogs: RiwayatPindahKamarInsert[];
  violations: PelanggaranWbpInsert[];
  sidbHistory?: SidbHistoryInsert[];
}): Promise<{
  wbpCount: number;
  roomLogsCount: number;
  violationsCount: number;
  sidbHistoryCount: number;
}> {
  if (!db) {
    const existingMap = new Map(memoryStore.wbp.map((w) => [w.id, w]));
    const nextWbp: WbpRow[] = [...memoryStore.wbp];
    for (const r of payload.wbp) {
      const prev = existingMap.get(r.id);
      if (prev) {
        const idx = nextWbp.findIndex((w) => w.id === r.id);
        if (idx !== -1) {
          nextWbp[idx] = {
            ...prev,
            no: r.no ?? prev.no,
            nik: r.nik ?? prev.nik,
            noRegInstansi: r.noRegInstansi ?? prev.noRegInstansi,
            nama: r.nama,
            jenisKelamin: r.jenisKelamin ?? prev.jenisKelamin,
            tempatLahir: r.tempatLahir ?? prev.tempatLahir,
            tanggalLahir: r.tanggalLahir ?? prev.tanggalLahir,
            alamat: r.alamat ?? prev.alamat,
            pekerjaan: r.pekerjaan ?? prev.pekerjaan,
            jenisKejahatan: r.jenisKejahatan ?? prev.jenisKejahatan,
            kategori: r.kategori ?? prev.kategori,
            lamaPidana: r.lamaPidana ?? prev.lamaPidana,
            tanggalMasuk: r.tanggalMasuk ?? prev.tanggalMasuk,
            tglEkspirasi: r.tglEkspirasi ?? prev.tglEkspirasi,
            blok: r.blok ?? prev.blok,
            kamar: r.kamar ?? prev.kamar,
            kamarSidb: r.kamarSidb ?? prev.kamarSidb,
            lokasiSel: r.lokasiSel ?? prev.lokasiSel,
            statusData: r.statusData ?? prev.statusData,
            perluDicek: Boolean(r.perluDicek),
            statusArsip: r.statusArsip === 'arsip' ? 'arsip' : 'aktif',
            alasanArsip: r.alasanArsip ?? '',
            tanggalArsip: r.tanggalArsip ?? '',
            catatanArsip: r.catatanArsip ?? '',
            kamarSejak: r.kamarSejak ?? prev.kamarSejak,
            catatanKamar11: r.catatanKamar11 ?? '',
            catatanKamar11Pada: r.catatanKamar11Pada ?? '',
            catatanKamar11Oleh: r.catatanKamar11Oleh ?? '',
            sumberUpdate: r.sumberUpdate ?? prev.sumberUpdate,
            terakhirDiperbarui: r.terakhirDiperbarui ?? prev.terakhirDiperbarui,
          };
        }
      } else {
        nextWbp.push(toWbpRow(r));
      }
    }
    memoryStore.wbp = nextWbp;
    const wbpIdSet = new Set(memoryStore.wbp.map((w) => w.id));
    memoryStore.riwayatPindahKamar = payload.roomLogs.map((l) => ({
      id: l.id,
      wbpId: l.wbpId && wbpIdSet.has(l.wbpId) ? l.wbpId : null,
      namaWbp: l.namaWbp,
      nik: l.nik ?? '',
      blokLama: l.blokLama ?? '',
      kamarLama: l.kamarLama ?? '',
      blokBaru: l.blokBaru ?? '',
      kamarBaru: l.kamarBaru ?? '',
      sumber: l.sumber,
      catatan: l.catatan ?? '',
      petugas: l.petugas,
      tanggal: l.tanggal,
      jam: l.jam,
      waktu: l.waktu,
      createdAt: l.createdAt ?? new Date(),
    }));
    memoryStore.pelanggaranWbp = payload.violations.map((v) => ({
      id: v.id,
      wbpId: v.wbpId && wbpIdSet.has(v.wbpId) ? v.wbpId : null,
      namaWbp: v.namaWbp,
      nik: v.nik ?? '',
      tanggal: v.tanggal,
      keterangan: v.keterangan,
      petugas: v.petugas,
      dibuatPada: v.dibuatPada,
      diubahPada: v.diubahPada ?? '',
      createdAt: v.createdAt ?? new Date(),
    }));
    if (payload.sidbHistory !== undefined) {
      memoryStore.sidbHistory = payload.sidbHistory.map((h) => ({
        id: h.id,
        tanggal: h.tanggal,
        namaFile: h.namaFile,
        totalBaris: h.totalBaris ?? 0,
        wbpBaru: h.wbpBaru ?? 0,
        wbpDiperbarui: h.wbpDiperbarui ?? 0,
        wbpDitandaiCek: h.wbpDitandaiCek ?? 0,
        createdAt: h.createdAt ?? new Date(),
      }));
    }
    return {
      wbpCount: payload.wbp.length,
      roomLogsCount: memoryStore.riwayatPindahKamar.length,
      violationsCount: memoryStore.pelanggaranWbp.length,
      sidbHistoryCount: payload.sidbHistory?.length ?? memoryStore.sidbHistory.length,
    };
  }

  return withDbRetry(async () => {
    return db!.transaction(async (tx) => {
      // 1. Upsert Kamtib non-medical WBP fields while preserving Klinik BPJS/medical columns
      if (payload.wbp.length > 0) {
        const chunkSize = 100;
        for (let i = 0; i < payload.wbp.length; i += chunkSize) {
          const chunk = payload.wbp.slice(i, i + chunkSize);
          await tx
            .insert(wbp)
            .values(chunk)
            .onConflictDoUpdate({
              target: wbp.id,
              set: {
                no: sql`excluded.no`,
                nik: sql`excluded.nik`,
                noRegInstansi: sql`excluded.no_reg_instansi`,
                nama: sql`excluded.nama`,
                jenisKelamin: sql`excluded.jenis_kelamin`,
                tempatLahir: sql`excluded.tempat_lahir`,
                tanggalLahir: sql`excluded.tanggal_lahir`,
                alamat: sql`excluded.alamat`,
                pekerjaan: sql`excluded.pekerjaan`,
                jenisKejahatan: sql`excluded.jenis_kejahatan`,
                kategori: sql`excluded.kategori`,
                lamaPidana: sql`excluded.lama_pidana`,
                tanggalMasuk: sql`excluded.tanggal_masuk`,
                tglEkspirasi: sql`excluded.tgl_ekspirasi`,
                blok: sql`excluded.blok`,
                kamar: sql`excluded.kamar`,
                kamarSidb: sql`excluded.kamar_sidb`,
                lokasiSel: sql`excluded.lokasi_sel`,
                statusData: sql`excluded.status_data`,
                perluDicek: sql`excluded.perlu_dicek`,
                statusArsip: sql`excluded.status_arsip`,
                alasanArsip: sql`excluded.alasan_arsip`,
                tanggalArsip: sql`excluded.tanggal_arsip`,
                catatanArsip: sql`excluded.catatan_arsip`,
                kamarSejak: sql`excluded.kamar_sejak`,
                catatanKamar11: sql`excluded.catatan_kamar_11`,
                catatanKamar11Pada: sql`excluded.catatan_kamar_11_pada`,
                catatanKamar11Oleh: sql`excluded.catatan_kamar_11_oleh`,
                sumberUpdate: sql`excluded.sumber_update`,
                terakhirDiperbarui: sql`excluded.terakhir_diperbarui`,
              },
            });
        }
      }

      // Resolve valid wbp_id set in DB so foreign keys never fail
      const existingWbpIdsRes = await tx.select({ id: wbp.id }).from(wbp);
      const validWbpIds = new Set(existingWbpIdsRes.map((r) => r.id));

      // 2. Atomically replace Kamtib-owned tables (never touch Klinik medical tables)
      await tx.delete(riwayatPindahKamar);
      const cleanRoomLogs = payload.roomLogs.map((l) => ({
        ...l,
        wbpId: l.wbpId && validWbpIds.has(l.wbpId) ? l.wbpId : null,
      }));
      if (cleanRoomLogs.length > 0) {
        for (let i = 0; i < cleanRoomLogs.length; i += 150) {
          await tx
            .insert(riwayatPindahKamar)
            .values(cleanRoomLogs.slice(i, i + 150))
            .onConflictDoNothing();
        }
      }

      await tx.delete(pelanggaranWbp);
      const cleanViolations = payload.violations.map((v) => ({
        ...v,
        wbpId: v.wbpId && validWbpIds.has(v.wbpId) ? v.wbpId : null,
      }));
      if (cleanViolations.length > 0) {
        for (let i = 0; i < cleanViolations.length; i += 150) {
          await tx
            .insert(pelanggaranWbp)
            .values(cleanViolations.slice(i, i + 150))
            .onConflictDoNothing();
        }
      }

      let sidbCount = 0;
      if (payload.sidbHistory !== undefined) {
        await tx.delete(sidbHistory);
        if (payload.sidbHistory.length > 0) {
          for (let i = 0; i < payload.sidbHistory.length; i += 150) {
            await tx
              .insert(sidbHistory)
              .values(payload.sidbHistory.slice(i, i + 150))
              .onConflictDoNothing();
          }
          sidbCount = payload.sidbHistory.length;
        }
      }

      return {
        wbpCount: payload.wbp.length,
        roomLogsCount: cleanRoomLogs.length,
        violationsCount: cleanViolations.length,
        sidbHistoryCount: sidbCount,
      };
    });
  });
}


