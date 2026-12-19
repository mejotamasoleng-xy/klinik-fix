/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  combineSentenceDuration,
  detectSentenceDurationHeaders,
  formatSentenceDurationDisplay,
  hasMeaningfulSentenceDuration,
  normalizeSentenceDuration,
  parseSentenceDuration,
  parseSentencePartNumber,
  resolveRowSentenceDuration,
} from '../src/lib/sentenceDurationUtils.ts';
import {
  determineBlokFromKamar,
  hasKamar7SentenceWarning,
} from '../src/lib/kamtibRoomUtils.ts';
import {
  computeWbpSelectiveMergePlan,
  detectWbpFileColumns,
  analyzeWbpRowMatch,
} from '../src/lib/wbpSelectiveImport.ts';
import type { WbpItem } from '../src/types';

describe('sentenceDurationUtils - Lama Pidana Tahun & Bulan', () => {
  it('menggabungkan tahun dan bulan ke format ringkas dan mengubah nol/kosong menjadi kosong', () => {
    assert.equal(combineSentenceDuration(2, 6), '2 Thn 6 Bln');
    assert.equal(combineSentenceDuration('3', '0'), '3 Thn');
    assert.equal(combineSentenceDuration(0, '6'), '6 Bln');
    assert.equal(combineSentenceDuration('0', '0'), '');
    assert.equal(combineSentenceDuration('', ''), '');
    assert.equal(combineSentenceDuration('-', null), '');
    assert.equal(combineSentenceDuration(1, 14), '2 Thn 2 Bln');
  });

  it('memformat tampilan menjadi "-" ketika bernilai nol atau kosong', () => {
    assert.equal(formatSentenceDurationDisplay(''), '-');
    assert.equal(formatSentenceDurationDisplay('0'), '-');
    assert.equal(formatSentenceDurationDisplay('0 Thn 0 Bln'), '-');
    assert.equal(formatSentenceDurationDisplay('0 Tahun 0 Bulan'), '-');
    assert.equal(formatSentenceDurationDisplay('2 Tahun 6 Bulan'), '2 Thn 6 Bln');
    assert.equal(formatSentenceDurationDisplay('4 tahun 0 bulan'), '4 Thn');
    assert.equal(formatSentenceDurationDisplay('0 thn 8 bln'), '8 Bln');
    assert.equal(formatSentenceDurationDisplay('Seumur Hidup'), 'Seumur Hidup');
  });

  it('memparsing angka dan komponen tahun/bulan dengan aman', () => {
    assert.equal(parseSentencePartNumber('2.0'), 2);
    assert.equal(parseSentencePartNumber('nihil'), 0);
    assert.deepEqual(parseSentenceDuration('2 Thn 6 Bln'), { tahun: 2, bulan: 6 });
    assert.deepEqual(parseSentenceDuration('5 Tahun'), { tahun: 5, bulan: 0 });
    assert.deepEqual(parseSentenceDuration('9 Bulan'), { tahun: 0, bulan: 9 });
    assert.deepEqual(parseSentenceDuration('0'), { tahun: 0, bulan: 0 });
  });

  it('mendeteksi kolom Lama Pidana Tahun dan Bulan secara terpisah tanpa saling menimpa', () => {
    const headers = [
      'Nama',
      'NIK',
      'Jenis Tindak Pidana',
      'Lama Pidana Tahun',
      'Lama Pidana Bulan',
      'Kamar',
    ];
    const detected = detectSentenceDurationHeaders(headers);
    assert.equal(detected.tahunHeader, 'Lama Pidana Tahun');
    assert.equal(detected.bulanHeader, 'Lama Pidana Bulan');
    assert.equal(detected.combinedHeader, '');

    const resolved = resolveRowSentenceDuration(
      { 'Lama Pidana Tahun': '2', 'Lama Pidana Bulan': '6' },
      {
        tahunCol: detected.tahunHeader,
        bulanCol: detected.bulanHeader,
        combinedCol: detected.combinedHeader,
      }
    );
    assert.deepEqual(resolved, { value: '2 Thn 6 Bln', hasInput: true });

    const zeroResolved = resolveRowSentenceDuration(
      { 'Lama Pidana Tahun': '0', 'Lama Pidana Bulan': '0' },
      {
        tahunCol: detected.tahunHeader,
        bulanCol: detected.bulanHeader,
        combinedCol: detected.combinedHeader,
      }
    );
    assert.deepEqual(zeroResolved, { value: '', hasInput: true });
  });

  it('tidak memicu peringatan Kamar 7 untuk nilai lama pidana nol', () => {
    assert.equal(hasMeaningfulSentenceDuration('0'), false);
    assert.equal(hasMeaningfulSentenceDuration('0 Thn 0 Bln'), false);
    assert.equal(hasMeaningfulSentenceDuration('2 Thn 6 Bln'), true);

    assert.equal(
      hasKamar7SentenceWarning({
        kamar: '7',
        kategori: 'Tahanan',
        lama_pidana: '0 Thn 0 Bln',
        tgl_ekspirasi: '',
      }),
      false
    );
    assert.equal(
      hasKamar7SentenceWarning({
        kamar: '7',
        kategori: 'Tahanan',
        lama_pidana: '1 Thn 3 Bln',
        tgl_ekspirasi: '',
      }),
      true
    );
    assert.equal(determineBlokFromKamar('11'), 'Blok Atas');
  });

  it('menggabungkan Lama Pidana Tahun dan Bulan pada impor WBP selektif Klinik', () => {
    const rows = [
      {
        Nama: 'BUDI SANTOSO',
        NIK: '5205010101900001',
        'Lama Pidana Tahun': '3',
        'Lama Pidana Bulan': '4',
      },
    ];
    const detected = detectWbpFileColumns(Object.keys(rows[0]), rows);
    const analyses = rows.map((row, idx) => analyzeWbpRowMatch(idx, row, detected, []));
    const plan = computeWbpSelectiveMergePlan({
      rows,
      analyses,
      detected,
      selectedColumns: new Set(['nama', 'nik', 'lama_pidana']),
      existingList: [] as WbpItem[],
      rowOverrides: {},
      overwriteDecisions: {},
      determineBlokFn: determineBlokFromKamar,
    });
    assert.equal(plan.newItems.length, 1);
    assert.equal(plan.newItems[0].lama_pidana, '3 Thn 4 Bln');
    assert.equal(normalizeSentenceDuration('0 Thn 0 Bln'), '');
  });
});
