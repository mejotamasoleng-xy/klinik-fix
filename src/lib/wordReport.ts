/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import PizZip from 'pizzip';
import {
  CleanReportOptions,
  SIGNATURE_PROMPT_EVENT,
  SignaturePromptRequest,
  getDefaultIndoDate,
  resolveSignatureWithDefaults,
} from './pdfReport';

type WordSignaturePromptHandler = (req: SignaturePromptRequest) => void;
let activeWordPromptHandler: WordSignaturePromptHandler | null = null;

export function registerWordSignaturePromptHandler(handler: WordSignaturePromptHandler | null): void {
  activeWordPromptHandler = handler;
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function fetchEmblemPngBytes(): Promise<Uint8Array | null> {
  if (typeof fetch === 'undefined') return null;
  const candidates = ['/assets/emblem_imipas_hd.png', '/logo.png'];
  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 0) {
        return new Uint8Array(buf);
      }
    } catch {
      // try next fallback
    }
  }
  return null;
}

function computeColumnWidthsTwips(
  headers: string[],
  usableWidth: number,
  explicitWidths?: Record<number, number>
): number[] {
  const count = Math.max(1, headers.length);
  const weights = headers.map((h, idx) => {
    if (explicitWidths && explicitWidths[idx] && explicitWidths[idx] > 0) {
      return explicitWidths[idx];
    }
    const lower = h.toLowerCase();
    if (lower === 'no' || lower === 'no.') return 7;
    if (lower === 'jam' || lower === 'jam kunjungan') return 12;
    if (lower.includes('tanggal')) return 14;
    if (lower.includes('nama obat')) return 34;
    if (lower.includes('total keluar')) return 24;
    if (lower.includes('sisa stok')) return 24;
    return 18;
  });

  const sumWeights = weights.reduce((acc, w) => acc + w, 0) || count;
  const widths = weights.map((w) => Math.max(500, Math.floor((w / sumWeights) * usableWidth)));
  const currentSum = widths.reduce((acc, w) => acc + w, 0);
  if (widths.length > 0 && currentSum !== usableWidth) {
    // Adjust the widest column to match exact usableWidth
    let maxIdx = 0;
    for (let i = 1; i < widths.length; i++) {
      if (widths[i] > widths[maxIdx]) maxIdx = i;
    }
    widths[maxIdx] += usableWidth - currentSum;
  }
  return widths;
}

function buildInlineImageRunXml(rId: string, widthEmu: number, heightEmu: number): string {
  return `<w:r>
  <w:drawing>
    <wp:inline distT="0" distB="0" distL="0" distR="0">
      <wp:extent cx="${widthEmu}" cy="${heightEmu}"/>
      <wp:effectExtent l="0" t="0" r="0" b="0"/>
      <wp:docPr id="1" name="Lambang_Instansi"/>
      <wp:cNvGraphicFramePr>
        <a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>
      </wp:cNvGraphicFramePr>
      <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
          <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:nvPicPr>
              <pic:cNvPr id="1" name="emblem.png"/>
              <pic:cNvPicPr/>
            </pic:nvPicPr>
            <pic:blipFill>
              <a:blip r:embed="${rId}"/>
              <a:stretch><a:fillRect/></a:stretch>
            </pic:blipFill>
            <pic:spPr>
              <a:xfrm>
                <a:off x="0" y="0"/>
                <a:ext cx="${widthEmu}" cy="${heightEmu}"/>
              </a:xfrm>
              <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
            </pic:spPr>
          </pic:pic>
        </a:graphicData>
      </a:graphic>
    </wp:inline>
  </w:drawing>
</w:r>`;
}

function buildKopSuratXml(usableWidth: number, hasEmblem: boolean): string {
  const logoColWidth = hasEmblem ? 1480 : 0;
  const textColWidth = usableWidth - logoColWidth;

  const kopLine = (text: string, opts?: { bold?: boolean; italic?: boolean; sizePt?: number }) => {
    const sz = Math.round((opts?.sizePt ?? 10.5) * 2);
    return `<w:p>
      <w:pPr>
        <w:jc w:val="center"/>
        <w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
          ${opts?.bold ? '<w:b/>' : ''}
          ${opts?.italic ? '<w:i/>' : ''}
          <w:color w:val="000000"/>
          <w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>
        </w:rPr>
        <w:t xml:space="preserve">${escapeXml(text)}</w:t>
      </w:r>
    </w:p>`;
  };

  const textParagraphs = [
    kopLine('KEMENTERIAN IMIGRASI DAN PEMASYARAKATAN RI', { sizePt: 10.5 }),
    kopLine('DIREKTORAT JENDERAL PEMASYARAKATAN', { sizePt: 10.5 }),
    kopLine('KANTOR WILAYAH NUSA TENGGARA BARAT', { sizePt: 10.5 }),
    kopLine('LEMBAGA PEMASYARAKATAN KELAS IIB DOMPU', { bold: true, sizePt: 12 }),
    kopLine('Jl. Achmad Yani Km. 8 Dompu Telepon (0373) 21507 – 21508', { italic: true, sizePt: 8.5 }),
    kopLine('Laman: lapasdompu.kemenkumham.go.id, Surel: lp.dompu@kemenkumham.go.id', {
      italic: true,
      sizePt: 8.5,
    }),
  ].join('');

  const noBorders = `<w:tblBorders>
    <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
  </w:tblBorders>`;

  const logoCell = hasEmblem
    ? `<w:tc>
        <w:tcPr>
          <w:tcW w:w="${logoColWidth}" w:type="dxa"/>
          <w:vAlign w:val="center"/>
        </w:tcPr>
        <w:p>
          <w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
          ${buildInlineImageRunXml('rId2', 762000, 762000)}
        </w:p>
      </w:tc>`
    : '';

  const gridCols = hasEmblem
    ? `<w:gridCol w:w="${logoColWidth}"/><w:gridCol w:w="${textColWidth}"/>`
    : `<w:gridCol w:w="${textColWidth}"/>`;

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${usableWidth}" w:type="dxa"/>
      <w:tblLayout w:type="fixed"/>
      ${noBorders}
    </w:tblPr>
    <w:tblGrid>${gridCols}</w:tblGrid>
    <w:tr>
      <w:trPr><w:cantSplit/></w:trPr>
      ${logoCell}
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${textColWidth}" w:type="dxa"/>
          <w:vAlign w:val="center"/>
        </w:tcPr>
        ${textParagraphs}
      </w:tc>
    </w:tr>
  </w:tbl>
  <w:p>
    <w:pPr>
      <w:pBdr>
        <w:bottom w:val="double" w:sz="12" w:space="4" w:color="000000"/>
      </w:pBdr>
      <w:spacing w:before="40" w:after="160"/>
    </w:pPr>
  </w:p>`;
}

function buildParagraphXml(
  text: string,
  opts?: {
    align?: 'left' | 'center' | 'right';
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    sizePt?: number;
    color?: string;
    spaceBefore?: number;
    spaceAfter?: number;
    font?: string;
  }
): string {
  const sz = Math.round((opts?.sizePt ?? 9.5) * 2);
  const font = opts?.font || 'Calibri';
  const align = opts?.align || 'left';
  const color = opts?.color || '0F172A';
  const before = opts?.spaceBefore ?? 0;
  const after = opts?.spaceAfter ?? 60;

  return `<w:p>
    <w:pPr>
      <w:jc w:val="${align}"/>
      <w:spacing w:before="${before}" w:after="${after}"/>
    </w:pPr>
    <w:r>
      <w:rPr>
        <w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>
        ${opts?.bold ? '<w:b/>' : ''}
        ${opts?.italic ? '<w:i/>' : ''}
        ${opts?.underline ? '<w:u w:val="single"/>' : ''}
        <w:color w:val="${color}"/>
        <w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>
      </w:rPr>
      <w:t xml:space="preserve">${escapeXml(text)}</w:t>
    </w:r>
  </w:p>`;
}

function buildTableXml(
  section: CleanReportOptions['tables'][number],
  usableWidth: number
): string {
  const colWidths = computeColumnWidthsTwips(section.headers, usableWidth, section.columnWidths);
  const centerSet = new Set(section.alignCenterCols || []);
  const rightSet = new Set(section.alignRightCols || []);
  const noWrapSet = new Set(section.noWrapCols || []);

  const gridXml = colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');

  const headerCells = section.headers
    .map((headerText, colIdx) => {
      const align: 'left' | 'center' | 'right' = centerSet.has(colIdx)
        ? 'center'
        : rightSet.has(colIdx)
          ? 'right'
          : 'left';
      return `<w:tc>
        <w:tcPr>
          <w:tcW w:w="${colWidths[colIdx]}" w:type="dxa"/>
          ${noWrapSet.has(colIdx) ? '<w:noWrap/>' : ''}
          <w:shd w:val="clear" w:color="auto" w:fill="E2E8F0"/>
          <w:vAlign w:val="center"/>
        </w:tcPr>
        ${buildParagraphXml(headerText, {
          align,
          bold: true,
          sizePt: 9,
          color: '0F172A',
          spaceBefore: 20,
          spaceAfter: 20,
        })}
      </w:tc>`;
    })
    .join('');

  const headerRow = `<w:tr>
    <w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>
    ${headerCells}
  </w:tr>`;

  let dataRowsXml = '';
  if (section.rows.length === 0) {
    dataRowsXml = `<w:tr>
      <w:trPr><w:cantSplit/></w:trPr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${usableWidth}" w:type="dxa"/>
          <w:gridSpan w:val="${section.headers.length}"/>
          <w:vAlign w:val="center"/>
        </w:tcPr>
        ${buildParagraphXml(section.emptyMessage || 'Tidak ada data untuk periode ini.', {
          align: 'center',
          italic: true,
          sizePt: 9,
          color: '64748B',
          spaceBefore: 80,
          spaceAfter: 80,
        })}
      </w:tc>
    </w:tr>`;
  } else {
    dataRowsXml = section.rows
      .map((row, rowIdx) => {
        const zebraFill = rowIdx % 2 === 1 ? '<w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/>' : '';
        const cells = section.headers
          .map((_, colIdx) => {
            const align: 'left' | 'center' | 'right' = centerSet.has(colIdx)
              ? 'center'
              : rightSet.has(colIdx)
                ? 'right'
                : 'left';
            const rawVal = row[colIdx] ?? '';
            const lines = String(rawVal).split(/\r?\n/);
            const paragraphs = lines
              .map((line, lineIdx) => {
                const trimmed = line.trim();
                const isDateHeader = /^\[\d{2}\/\d{2}\/\d{4}(?:\s*[·•-]\s*\d{2}:\d{2}(?:\s*WITA)?)?\]$/.test(trimmed);
                const displayLine = isDateHeader ? trimmed.slice(1, -1) : line;
                return buildParagraphXml(displayLine, {
                  align,
                  bold: isDateHeader || (colIdx === 1 && lineIdx === 0),
                  sizePt: 8.5,
                  color: isDateHeader ? '0F766E' : '0F172A',
                  spaceBefore: isDateHeader && lineIdx > 0 ? 75 : lineIdx === 0 ? 15 : 0,
                  spaceAfter: lineIdx === lines.length - 1 ? 15 : 10,
                });
              })
              .join('');

            return `<w:tc>
              <w:tcPr>
                <w:tcW w:w="${colWidths[colIdx]}" w:type="dxa"/>
                ${noWrapSet.has(colIdx) ? '<w:noWrap/>' : ''}
                ${zebraFill}
                <w:vAlign w:val="top"/>
              </w:tcPr>
              ${paragraphs}
            </w:tc>`;
          })
          .join('');

        return `<w:tr>
          <w:trPr><w:cantSplit/></w:trPr>
          ${cells}
        </w:tr>`;
      })
      .join('');
  }

  const sectionHeading = section.sectionTitle
    ? buildParagraphXml(section.sectionTitle, {
        bold: true,
        sizePt: 10,
        spaceBefore: 120,
        spaceAfter: 60,
      })
    : '';

  return `${sectionHeading}
  <w:tbl>
    <w:tblPr>
      <w:tblW w:w="${usableWidth}" w:type="dxa"/>
      <w:tblLayout w:type="fixed"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
        <w:left w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
        <w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
        <w:right w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      </w:tblBorders>
      <w:tblCellMar>
        <w:top w:w="70" w:type="dxa"/>
        <w:left w:w="100" w:type="dxa"/>
        <w:bottom w:w="70" w:type="dxa"/>
        <w:right w:w="100" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>${gridXml}</w:tblGrid>
    ${headerRow}
    ${dataRowsXml}
  </w:tbl>`;
}

function buildSignatureBlockXml(options: CleanReportOptions, usableWidth: number): string {
  const sig = resolveSignatureWithDefaults(options.signature);
  const noBorders = `<w:tblBorders>
    <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
  </w:tblBorders>`;

  const rightContent = [
    buildParagraphXml(sig.rightDate || `Dompu, ${getDefaultIndoDate()}`, {
      align: 'center',
      sizePt: 9.5,
      spaceAfter: 20,
    }),
    buildParagraphXml(sig.rightRole, {
      align: 'center',
      bold: true,
      sizePt: 9.5,
      spaceAfter: 480,
    }),
    buildParagraphXml(sig.rightName, {
      align: 'center',
      bold: true,
      underline: true,
      sizePt: 9.5,
      spaceAfter: 20,
    }),
    buildParagraphXml(sig.rightNip, {
      align: 'center',
      sizePt: 8.5,
      color: '475569',
      spaceAfter: 0,
    }),
  ].join('');

  const leftColW = Math.floor(usableWidth / 2);
  const rightColW = usableWidth - leftColW;

  const leftContent = sig.showLeft
    ? [
        buildParagraphXml(sig.leftTitle || 'Mengetahui,', {
          align: 'center',
          sizePt: 9.5,
          spaceAfter: 20,
        }),
        buildParagraphXml(sig.leftRole, {
          align: 'center',
          bold: true,
          sizePt: 9.5,
          spaceAfter: 480,
        }),
        buildParagraphXml(sig.leftName, {
          align: 'center',
          bold: true,
          underline: true,
          sizePt: 9.5,
          spaceAfter: 20,
        }),
        buildParagraphXml(sig.leftNip, {
          align: 'center',
          sizePt: 8.5,
          color: '475569',
          spaceAfter: 0,
        }),
      ].join('')
    : buildParagraphXml('', { spaceAfter: 0 });

  return `<w:p><w:pPr><w:spacing w:before="200" w:after="0"/></w:pPr></w:p>
  <w:tbl>
    <w:tblPr>
      <w:tblW w:w="${usableWidth}" w:type="dxa"/>
      <w:tblLayout w:type="fixed"/>
      ${noBorders}
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="${leftColW}"/>
      <w:gridCol w:w="${rightColW}"/>
    </w:tblGrid>
    <w:tr>
      <w:trPr><w:cantSplit/></w:trPr>
      <w:tc>
        <w:tcPr><w:tcW w:w="${leftColW}" w:type="dxa"/></w:tcPr>
        ${leftContent}
      </w:tc>
      <w:tc>
        <w:tcPr><w:tcW w:w="${rightColW}" w:type="dxa"/></w:tcPr>
        ${rightContent}
      </w:tc>
    </w:tr>
  </w:tbl>`;
}

/**
 * Membangun dokumen Word (.docx) resmi lengkap dengan Kop Surat, tabel rapi, catatan, dan tanda tangan.
 */
export async function buildWordReportBlob(
  options: CleanReportOptions,
  emblemBytesOverride?: Uint8Array | null
): Promise<Blob> {
  const emblemBytes =
    emblemBytesOverride !== undefined ? emblemBytesOverride : await fetchEmblemPngBytes();
  const hasEmblem = Boolean(emblemBytes && emblemBytes.byteLength > 0);

  const isLandscape = options.orientation === 'landscape';
  const isF4 = options.paperSize === 'f4';
  const portraitW = isF4 ? 12190 : 11906;
  const portraitH = isF4 ? 18709 : 16838;
  const pageW = isLandscape ? portraitH : portraitW;
  const pageH = isLandscape ? portraitW : portraitH;
  const margin = 850; // ~15 mm
  const usableWidth = pageW - margin * 2;

  const titleXml = buildParagraphXml(options.title.toUpperCase(), {
    align: 'center',
    bold: true,
    sizePt: 11.5,
    color: '000000',
    spaceBefore: 40,
    spaceAfter: 30,
  });

  const subtitleXml = options.subtitle
    ? buildParagraphXml(options.subtitle, {
        align: 'center',
        sizePt: 8.5,
        color: '475569',
        spaceBefore: 0,
        spaceAfter: 30,
      })
    : '';

  const periodeXml = options.periode
    ? buildParagraphXml(options.periode, {
        align: 'center',
        bold: true,
        sizePt: 9.5,
        color: '0F172A',
        spaceBefore: 0,
        spaceAfter: 120,
      })
    : '';

  const infoGridXml =
    options.infoGrid && options.infoGrid.length > 0
      ? buildParagraphXml(
          options.infoGrid.map((item) => `${item.label}: ${item.value}`).join('   |   '),
          {
            align: 'center',
            bold: true,
            sizePt: 8.5,
            color: '334155',
            spaceBefore: 20,
            spaceAfter: 100,
          }
        )
      : '';

  const tablesXml = options.tables.map((t) => buildTableXml(t, usableWidth)).join('');

  const notesXml =
    options.notes && options.notes.length > 0
      ? [
          buildParagraphXml('Catatan Pelaporan:', {
            bold: true,
            sizePt: 8.5,
            color: '334155',
            spaceBefore: 140,
            spaceAfter: 30,
          }),
          ...options.notes.map((n) =>
            buildParagraphXml(n, {
              sizePt: 8,
              color: '475569',
              spaceBefore: 0,
              spaceAfter: 20,
            })
          ),
        ].join('')
      : '';

  const signatureXml = buildSignatureBlockXml(options, usableWidth);

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document
  xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    ${buildKopSuratXml(usableWidth, hasEmblem)}
    ${titleXml}
    ${subtitleXml}
    ${periodeXml}
    ${infoGridXml}
    ${tablesXml}
    ${notesXml}
    ${signatureXml}
    <w:sectPr>
      <w:pgSz w:w="${pageW}" w:h="${pageH}"${isLandscape ? ' w:orient="landscape"' : ''}/>
      <w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="500" w:footer="500" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="20"/>
        <w:szCs w:val="20"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
</w:styles>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasEmblem ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${
    hasEmblem
      ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/emblem.png"/>'
      : ''
  }
</Relationships>`;

  const zip = new PizZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('word/_rels/document.xml.rels', docRelsXml);
  zip.file('word/styles.xml', stylesXml);
  zip.file('word/document.xml', documentXml);
  if (hasEmblem && emblemBytes) {
    zip.file('word/media/emblem.png', emblemBytes);
  }

  const out = zip.generate({
    type: 'uint8array',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const copy = new Uint8Array(out.byteLength);
  copy.set(out);
  return new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

async function saveDocxBlob(blob: Blob, fileName: string): Promise<void> {
  try {
    const mod = await import('file-saver');
    const FileSaver = mod.default ?? mod;
    const fn =
      typeof FileSaver === 'function'
        ? FileSaver
        : (FileSaver as unknown as { saveAs?: (b: Blob, n: string) => void }).saveAs;
    if (typeof fn === 'function') {
      fn(blob, fileName);
      return;
    }
  } catch {
    // Fallback to anchor
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportReportToWordDirect(options: CleanReportOptions): Promise<void> {
  const blob = await buildWordReportBlob(options);
  const baseName = (options.fileName || options.title || 'LAPORAN_KLINIK')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_');
  await saveDocxBlob(blob, `${baseName}.docx`);
}

export async function exportReportToWord(options: CleanReportOptions): Promise<void> {
  if (activeWordPromptHandler) {
    activeWordPromptHandler({ mode: 'docx', options });
    return;
  }
  if (typeof window !== 'undefined' && (window as any).__klinikSignaturePromptReady) {
    window.dispatchEvent(
      new CustomEvent<SignaturePromptRequest>(SIGNATURE_PROMPT_EVENT, {
        detail: { mode: 'docx', options },
      })
    );
    return;
  }
  await exportReportToWordDirect(options);
}
