/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface MonthlyRecapPatientRow {
  nama: string;
  counts: Record<string, number>;
  totalSemuaKasus: number;
}

export interface MonthlyRecapCategoryGroup {
  kategori: string;
  penyakit: { nama: string }[];
}

export interface MonthlyRecapDiseaseItem {
  penyakit: string;
}

/**
 * Format numeric recap cells so zero counts become empty strings (''),
 * keeping copied tables and Excel sheets clean without trailing 0 clutter.
 */
export function formatRecapCellValue(value: number | undefined | null): number | '' {
  return value && value > 0 ? value : '';
}

export function buildMonthlyRecapTsv(params: {
  includeCategories: boolean;
  headerNamaPasien: string;
  categories: MonthlyRecapCategoryGroup[];
  diseases: MonthlyRecapDiseaseItem[];
  patients: MonthlyRecapPatientRow[];
  totalsKasusPerPenyakit: Record<string, number>;
  pasienUnikPerPenyakit: Record<string, number>;
  grandTotalSemuaKasus: number;
  totalUniquePatientsMonth: number;
}): string {
  const {
    includeCategories,
    headerNamaPasien,
    categories,
    diseases,
    patients,
    totalsKasusPerPenyakit,
    pasienUnikPerPenyakit,
    grandTotalSemuaKasus,
    totalUniquePatientsMonth,
  } = params;

  const lines: string[] = [];

  if (includeCategories) {
    const catRow: string[] = ['', ''];
    categories.forEach((cat) => {
      cat.penyakit.forEach((_, pIdx) => {
        catRow.push(pIdx === 0 ? cat.kategori : '');
      });
    });
    catRow.push('TOTAL');
    lines.push(catRow.join('\t'));
  }

  const headerRow: string[] = ['NO', headerNamaPasien];
  diseases.forEach((d) => {
    headerRow.push(d.penyakit);
  });
  headerRow.push('TOTAL');
  lines.push(headerRow.join('\t'));

  patients.forEach((p, idx) => {
    const row: (string | number)[] = [idx + 1, p.nama];
    diseases.forEach((d) => {
      row.push(formatRecapCellValue(p.counts[d.penyakit]));
    });
    row.push(formatRecapCellValue(p.totalSemuaKasus));
    lines.push(row.join('\t'));
  });

  const totalRow: (string | number)[] = ['', 'TOTAL KASUS'];
  diseases.forEach((d) => {
    totalRow.push(formatRecapCellValue(totalsKasusPerPenyakit[d.penyakit]));
  });
  totalRow.push(formatRecapCellValue(grandTotalSemuaKasus));
  lines.push(totalRow.join('\t'));

  const unikRow: (string | number)[] = ['', 'PASIEN UNIK'];
  diseases.forEach((d) => {
    unikRow.push(formatRecapCellValue(pasienUnikPerPenyakit[d.penyakit]));
  });
  unikRow.push(formatRecapCellValue(totalUniquePatientsMonth));
  lines.push(unikRow.join('\t'));

  return lines.join('\r\n');
}
