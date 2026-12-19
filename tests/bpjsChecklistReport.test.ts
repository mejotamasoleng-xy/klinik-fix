import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BPJS_BELUM_MASUK_BATCH,
  BPJS_CHECKLIST_HEADERS,
  F4_PAGE_SIZE_MM,
  buildBpjsChecklistPrintHtml,
  buildBpjsChecklistRows,
  buildBpjsChecklistTitle,
  buildBpjsDaftarPanggilF4PdfDoc,
  formatBpjsChecklistDateId,
  getBpjsDaftarPanggilWbp,
} from '../src/lib/bpjsChecklistReport';
import type { WbpItem } from '../src/types';

function makeWbp(overrides: Partial<WbpItem> & { id: string; nama: string }): WbpItem {
  return {
    no: 1,
    nik: '5205010101010001',
    no_reg_instansi: 'REG-001',
    jenis_kelamin: 'Laki-laki',
    tempat_lahir: 'Dompu',
    tanggal_lahir: '01/01/1990',
    alamat: 'Dompu, NTB',
    jenis_kejahatan: 'Umum',
    kategori: 'Narapidana',
    blok: 'A',
    kamar: '1',
    kamar_sidb: '1',
    status_data: 'Aktif',
    batch_bpjs: BPJS_BELUM_MASUK_BATCH,
    ...overrides,
  };
}

describe('bpjsChecklistReport - Filter, Urutan A-Z, Format Tabel, Cetak & PDF F4', () => {
  it('hanya menyertakan WBP Belum masuk batch dan mengurutkan nama A sampai Z', () => {
    const sample: WbpItem[] = [
      makeWbp({ id: '1', nama: 'ZULKARNAIN', batch_bpjs: BPJS_BELUM_MASUK_BATCH }),
      makeWbp({ id: '2', nama: 'ANDI SAPUTRA', batch_bpjs: 'Juli' }),
      makeWbp({ id: '3', nama: 'ARFA BIN SURATMAN', nik: '', alamat: '', batch_bpjs: BPJS_BELUM_MASUK_BATCH }),
      makeWbp({ id: '4', nama: 'BUDI SANTOSO', batch_bpjs: 'Tidak masuk batch' }),
      makeWbp({ id: '5', nama: 'andi saputra', batch_bpjs: BPJS_BELUM_MASUK_BATCH }),
      makeWbp({ id: '6', nama: 'NASUTION BIN SULAIMAN', batch_bpjs: BPJS_BELUM_MASUK_BATCH }),
    ];

    const filtered = getBpjsDaftarPanggilWbp(sample);
    assert.deepEqual(
      filtered.map((w) => w.id),
      ['5', '3', '6', '1']
    );

    const rows = buildBpjsChecklistRows(sample);
    assert.equal(rows.length, 4);
    assert.deepEqual(rows[0], {
      no: 1,
      nama: 'andi saputra',
      nik: '5205010101010001',
      alamat: 'Dompu, NTB',
    });
    assert.deepEqual(rows[1], {
      no: 2,
      nama: 'ARFA BIN SURATMAN',
      nik: '-',
      alamat: '-',
    });
    assert.equal(rows[3].no, 4);
    assert.equal(rows[3].nama, 'ZULKARNAIN');
  });

  it('menggunakan ukuran kertas F4 215x330mm dan 6 kolom sesuai template referensi', () => {
    assert.deepEqual(F4_PAGE_SIZE_MM, [215, 330]);
    assert.deepEqual(BPJS_CHECKLIST_HEADERS, [
      'No',
      'Nama',
      'NIK',
      'Alamat',
      'Keterangan',
      'Alasan (jika tidak bisa masuk)',
    ]);
  });

  it('memformat judul tanggal WITA dan HTML cetak F4 tanpa kop surat atau tanda tangan', () => {
    const fixedDate = new Date('2026-12-03T02:00:00Z'); // 10:00 WITA = 3 Desember 2026
    assert.equal(formatBpjsChecklistDateId(fixedDate), '3 Desember 2026');
    const title = buildBpjsChecklistTitle('3 Desember 2026');
    assert.equal(title, 'DAFTAR PANGGIL BPJS - BELUM MASUK (3 Desember 2026)');

    const rows = buildBpjsChecklistRows([
      makeWbp({
        id: '10',
        nama: 'NASUTION BIN SULAIMAN',
        nik: '5206041110970001',
        alamat: 'Dusun Telaga, Kelurahan Renda',
      }),
    ]);

    const html = buildBpjsChecklistPrintHtml(rows, title);
    assert.match(html, /size:\s*215mm\s+330mm;/);
    assert.match(html, /Halaman "\s*counter\(page\)\s*" dari "\s*counter\(pages\)/);
    assert.match(html, /DAFTAR PANGGIL BPJS - BELUM MASUK \(3 Desember 2026\)/);
    assert.match(html, /Alasan \(jika tidak bisa masuk\)/);
    assert.match(html, /Masuk batch/);
    assert.match(html, /Tidak bisa/);
    assert.match(html, /class="cb-box"/);
    assert.equal(html.includes('KEMENTERIAN IMIGRASI'), false);
    assert.equal(html.includes('Mengetahui'), false);
  });

  it('menghasilkan PDF F4 (215x330mm) multipage lengkap dengan kotak ceklis dan footer Halaman X dari Y', async () => {
    const list: WbpItem[] = Array.from({ length: 52 }, (_, i) =>
      makeWbp({
        id: `wbp-${i + 1}`,
        no: i + 1,
        nama: `WBP CONTOH ${String(52 - i).padStart(2, '0')} BIN UJI`,
        nik: `520501010101${String(i + 1).padStart(4, '0')}`,
        alamat: `Dusun Tekasire RT/RW 00${(i % 9) + 1}/002, Desa Soro, Kecamatan Kempo, Kabupaten Dompu`,
      })
    );

    const doc = await buildBpjsDaftarPanggilF4PdfDoc(list, '3 Desember 2026');
    const pageW = Math.round(doc.internal.pageSize.getWidth());
    const pageH = Math.round(doc.internal.pageSize.getHeight());
    assert.equal(pageW, 215);
    assert.equal(pageH, 330);

    const totalPages = doc.getNumberOfPages();
    assert.equal(totalPages, 2, `Expected 2 F4 pages for 52 rows, got ${totalPages}`);

    const rawPdf = doc.output();
    assert.match(rawPdf, /DAFTAR PANGGIL BPJS - BELUM MASUK \\\(3 Desember 2026\\\)/);
    assert.match(rawPdf, new RegExp(`Halaman 1 dari ${totalPages}`));
    assert.match(rawPdf, new RegExp(`Halaman ${totalPages} dari ${totalPages}`));
    assert.match(rawPdf, /Masuk batch/);
    assert.match(rawPdf, /Tidak bisa/);
    assert.equal(rawPdf.includes('KEMENTERIAN IMIGRASI'), false);
  });

  it('menghasilkan HTML aman dan informatif saat tidak ada WBP Belum masuk batch', () => {
    const html = buildBpjsChecklistPrintHtml([], 'DAFTAR PANGGIL BPJS - BELUM MASUK (3 Desember 2026)');
    assert.match(html, /Seluruh WBP telah terdaftar dalam Batch Pengalihan Faskes BPJS/);
  });
});
