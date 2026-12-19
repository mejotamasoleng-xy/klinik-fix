/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WbpItem } from '../types';

export const BPJS_BELUM_MASUK_BATCH = 'Belum masuk batch';
export const F4_PAGE_SIZE_MM: [number, number] = [215, 330];

export const BPJS_CHECKLIST_HEADERS = [
  'No',
  'Nama',
  'NIK',
  'Alamat',
  'Keterangan',
  'Alasan (jika tidak bisa masuk)',
] as const;

export interface BpjsChecklistRow {
  no: number;
  nama: string;
  nik: string;
  alamat: string;
}

const indoLongDateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Makassar',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const witaIsoDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Makassar',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatBpjsChecklistDateId(date: Date = new Date()): string {
  return indoLongDateFormatter.format(date);
}

export function formatBpjsChecklistIsoDate(date: Date = new Date()): string {
  return witaIsoDateFormatter.format(date);
}

export function buildBpjsChecklistTitle(dateLabel?: string): string {
  const effectiveDate = dateLabel && dateLabel.trim() ? dateLabel.trim() : formatBpjsChecklistDateId();
  return `DAFTAR PANGGIL BPJS - BELUM MASUK (${effectiveDate})`;
}

export function getBpjsDaftarPanggilWbp(wbpList: WbpItem[]): WbpItem[] {
  return wbpList
    .filter((w) => w.batch_bpjs === BPJS_BELUM_MASUK_BATCH)
    .slice()
    .sort((a, b) => {
      const nameA = (a.nama || '').trim();
      const nameB = (b.nama || '').trim();
      const cmp = nameA.localeCompare(nameB, 'id', { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      return (a.nik || a.id || '').localeCompare(b.nik || b.id || '', 'id');
    });
}

export function buildBpjsChecklistRows(wbpList: WbpItem[]): BpjsChecklistRow[] {
  return getBpjsDaftarPanggilWbp(wbpList).map((w, idx) => ({
    no: idx + 1,
    nama: (w.nama || '').trim() || '-',
    nik: (w.nik || '').trim() || '-',
    alamat: (w.alamat || '').trim() || '-',
  }));
}

function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildBpjsChecklistPrintHtml(rows: BpjsChecklistRow[], title: string): string {
  const bodyHtml =
    rows.length > 0
      ? rows
          .map(
            (r) => `
          <tr>
            <td class="col-no">${r.no}</td>
            <td class="col-nama">${escapeHtml(r.nama)}</td>
            <td class="col-nik">${escapeHtml(r.nik)}</td>
            <td class="col-alamat">${escapeHtml(r.alamat)}</td>
            <td class="col-ket">
              <div class="cb-row"><span class="cb-box" aria-hidden="true"></span><span>Masuk batch</span></div>
              <div class="cb-row"><span class="cb-box" aria-hidden="true"></span><span>Tidak bisa</span></div>
            </td>
            <td class="col-alasan"></td>
          </tr>`
          )
          .join('')
      : `
          <tr>
            <td colspan="6" class="empty-cell">Seluruh WBP telah terdaftar dalam Batch Pengalihan Faskes BPJS.</td>
          </tr>`;

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: 215mm 330mm;
      margin: 10mm 10.5mm 14mm 10.5mm;
      @bottom-center {
        content: "Halaman " counter(page) " dari " counter(pages);
        font-family: Arial, Helvetica, sans-serif;
        font-size: 9pt;
        color: #000000;
      }
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 10px;
      line-height: 1.3;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    table.checklist-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .title-repeat-row th.title-repeat-cell {
      border-top: 0;
      border-left: 0;
      border-right: 0;
      border-bottom: 1px solid #000000;
      background: #ffffff;
      text-align: center;
      font-size: 13.5px;
      font-weight: 700;
      letter-spacing: 0.1px;
      padding: 0 0 9px 0;
      color: #000000;
    }
    .col-header-row th {
      border: 1px solid #000000;
      background: #ffffff;
      color: #000000;
      font-weight: 700;
      font-size: 10px;
      text-align: center;
      vertical-align: middle;
      padding: 6px 4px;
    }
    tbody td {
      border: 1px solid #000000;
      background: #ffffff;
      color: #000000;
      font-size: 9.5px;
      padding: 4.5px 5px;
      vertical-align: middle;
      word-break: break-word;
    }
    tbody td.col-no {
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    tbody td.col-nama {
      text-align: left;
    }
    tbody td.col-nik {
      text-align: center;
      white-space: nowrap;
      word-break: normal;
      font-variant-numeric: tabular-nums;
    }
    tbody td.col-alamat {
      text-align: left;
    }
    tbody td.col-ket {
      text-align: left;
      padding: 4px 5px;
      white-space: nowrap;
    }
    tbody td.col-alasan {
      text-align: left;
    }
    .cb-row {
      display: flex;
      align-items: center;
      gap: 5px;
      line-height: 1.35;
    }
    .cb-row + .cb-row {
      margin-top: 2px;
    }
    .cb-box {
      display: inline-block;
      width: 9px;
      height: 9px;
      border: 1px solid #000000;
      background: #ffffff;
      flex-shrink: 0;
    }
    .empty-cell {
      text-align: center;
      font-style: italic;
      padding: 16px 8px;
      color: #334155;
    }
  </style>
</head>
<body>
  <table class="checklist-table">
    <colgroup>
      <col style="width: 4.1%;" />
      <col style="width: 19.1%;" />
      <col style="width: 15.0%;" />
      <col style="width: 28.3%;" />
      <col style="width: 15.0%;" />
      <col style="width: 18.5%;" />
    </colgroup>
    <thead>
      <tr class="title-repeat-row">
        <th colspan="6" class="title-repeat-cell">${escapeHtml(title)}</th>
      </tr>
      <tr class="col-header-row">
        <th>${BPJS_CHECKLIST_HEADERS[0]}</th>
        <th>${BPJS_CHECKLIST_HEADERS[1]}</th>
        <th>${BPJS_CHECKLIST_HEADERS[2]}</th>
        <th>${BPJS_CHECKLIST_HEADERS[3]}</th>
        <th>${BPJS_CHECKLIST_HEADERS[4]}</th>
        <th>${BPJS_CHECKLIST_HEADERS[5]}</th>
      </tr>
    </thead>
    <tbody>
      ${bodyHtml}
    </tbody>
  </table>
</body>
</html>`;
}

export function printBpjsDaftarPanggilF4(wbpList: WbpItem[], dateLabel?: string): void {
  const rows = buildBpjsChecklistRows(wbpList);
  const title = buildBpjsChecklistTitle(dateLabel);
  const html = buildBpjsChecklistPrintHtml(rows, title);

  const existing = document.getElementById('klinik-bpjs-f4-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'klinik-bpjs-f4-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    window.print();
    return;
  }

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        iframe.remove();
      }, 1500);
    }
  }, 80);
}

export async function buildBpjsDaftarPanggilF4PdfDoc(
  wbpList: WbpItem[],
  dateLabel?: string
) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const rows = buildBpjsChecklistRows(wbpList);
  const title = buildBpjsChecklistTitle(dateLabel);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: F4_PAGE_SIZE_MM,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10.5;
  const marginTop = 16.5;
  const marginBottom = 15;

  const bodyRows =
    rows.length > 0
      ? rows.map((r) => [String(r.no), r.nama, r.nik, r.alamat, '', ''])
      : [
          [
            {
              content: 'Seluruh WBP telah terdaftar dalam Batch Pengalihan Faskes BPJS.',
              colSpan: 6,
              styles: { halign: 'center' as const, fontStyle: 'italic' as const },
            },
          ],
        ];

  autoTable(doc, {
    startY: marginTop,
    head: [[...BPJS_CHECKLIST_HEADERS]],
    body: bodyRows as any,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    tableWidth: pageWidth - marginX * 2,
    margin: {
      top: marginTop,
      bottom: marginBottom,
      left: marginX,
      right: marginX,
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      font: 'helvetica',
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
      valign: 'middle',
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      minCellHeight: 9,
      cellPadding: { top: 2.2, bottom: 2.2, left: 1.5, right: 1.5 },
    },
    bodyStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      font: 'helvetica',
      fontStyle: 'normal',
      fontSize: 7.4,
      valign: 'middle',
      lineColor: [0, 0, 0],
      lineWidth: 0.22,
      minCellHeight: 9.2,
      cellPadding: { top: 1.6, bottom: 1.6, left: 1.8, right: 1.8 },
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center', valign: 'middle' },
      1: { cellWidth: 37, halign: 'left', valign: 'middle' },
      2: { cellWidth: 29, halign: 'center', valign: 'middle' },
      3: { cellWidth: 55, halign: 'left', valign: 'middle' },
      4: { cellWidth: 29, halign: 'left', valign: 'middle' },
      5: { cellWidth: 36, halign: 'left', valign: 'middle' },
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 4 && rows.length > 0) {
        const cell = data.cell;
        const midY = cell.y + cell.height / 2;
        const lineGap = 3.5;
        const yLine1 = midY - lineGap / 2;
        const yLine2 = midY + lineGap / 2;
        const boxSize = 2.3;
        const boxX = cell.x + 2.0;
        const textX = boxX + boxSize + 1.4;

        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.22);
        doc.rect(boxX, yLine1 - boxSize / 2, boxSize, boxSize, 'S');
        doc.rect(boxX, yLine2 - boxSize / 2, boxSize, boxSize, 'S');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.4);
        doc.setTextColor(0, 0, 0);
        doc.text('Masuk batch', textX, yLine1, { baseline: 'middle' });
        doc.text('Tidak bisa', textX, yLine2, { baseline: 'middle' });
      }
    },
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text(title, pageWidth / 2, 11.2, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(0, 0, 0);
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth / 2, pageHeight - 8, {
      align: 'center',
    });
  }

  return doc;
}

export async function exportBpjsDaftarPanggilF4Pdf(
  wbpList: WbpItem[],
  fileDateIso?: string,
  dateLabel?: string
): Promise<void> {
  const doc = await buildBpjsDaftarPanggilF4PdfDoc(wbpList, dateLabel);
  const dateTag = (fileDateIso || formatBpjsChecklistIsoDate()).replace(/[^0-9-]/g, '');
  doc.save(`DAFTAR_PANGGIL_BPJS_F4_${dateTag}.pdf`);
}
