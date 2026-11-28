import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import type {
  AdminQuotationDTO,
  SalesQuotationDTO,
} from '../engine/dto.ts';

const SERVEGAS_LOGO_CANDIDATES = [
  path.resolve(process.cwd(), 'public/assets/aistudio/SERVEGAS_LOGO_36ad392b.jpg'),
  path.resolve(process.cwd(), 'dist/assets/aistudio/SERVEGAS_LOGO_36ad392b.jpg'),
];

function getServegasLogoPath(): string | null {
  for (const candidate of SERVEGAS_LOGO_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export interface BrandingSettings {
  companyName: string;
  companySubtitle: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  termsTemplates: {
    validity: string;
    delivery: string;
    payment: string;
    exclusions: string;
    warranty: string;
  };
}

export interface PdfGenerationOptions {
  branding: BrandingSettings;
  verificationHash: string;
  verifyUrl: string;
  generatedByName: string;
  generatedAtIso: string;
  userPassword?: string;
}

const NAVY = '#0F172A';
const SLATE_DARK = '#1E293B';
const SLATE_MUTED = '#475569';
const BORDER_GRAY = '#CBD5E1';
const LIGHT_BG = '#F8FAFC';
const SAFETY_YELLOW = '#FACC15';
const RED_WATERMARK = '#DC2626';

function fmtNum(val: number, decimals = 2): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtInt(val: number): string {
  return Math.round(val).toLocaleString('en-US');
}

export function amountToWords(amount: number, currency: string): string {
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];

  const convertBelow1000 = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    if (n < 100) {
      return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    }
    return (
      ones[Math.floor(n / 100)] +
      ' Hundred' +
      (n % 100 ? ' ' + convertBelow1000(n % 100) : '')
    );
  };

  const integerPart = Math.floor(Math.abs(amount));
  const cents = Math.round((Math.abs(amount) - integerPart) * 100);

  let words = '';
  if (integerPart === 0) {
    words = 'Zero';
  } else {
    const scales = ['', ' Thousand', ' Million', ' Billion'];
    let remaining = integerPart;
    let scaleIdx = 0;
    const parts: string[] = [];
    while (remaining > 0) {
      const chunk = remaining % 1000;
      if (chunk > 0) {
        parts.unshift(convertBelow1000(chunk) + scales[scaleIdx]);
      }
      remaining = Math.floor(remaining / 1000);
      scaleIdx++;
    }
    words = parts.join(' ');
  }

  const currencyNames: Record<string, [string, string]> = {
    USD: ['US Dollars', 'Cents'],
    SAR: ['Saudi Riyals', 'Halalas'],
    AED: ['UAE Dirhams', 'Fils'],
    INR: ['Indian Rupees', 'Paise'],
  };
  const [major, minor] = currencyNames[currency] || [currency, 'Cents'];
  return cents > 0
    ? `${major} ${words} and ${convertBelow1000(cents)} ${minor} Only`
    : `${major} ${words} Only`;
}

function createPdfDoc(options: PdfGenerationOptions, title: string): PDFKit.PDFDocument {
  const docOptions: PDFKit.PDFDocumentOptions = {
    size: 'A4',
    margin: 42,
    bufferPages: true,
    info: {
      Title: title,
      Author: options.branding.companyName,
      Subject: 'Breathing Air Cascade System — Saudi Aramco Specification',
      Creator: options.branding.companyName,
    },
  };

  // Optional PDF password & edit protection (printing allowed, editing disabled)
  if (options.userPassword && options.userPassword.trim().length > 0) {
    docOptions.userPassword = options.userPassword.trim();
    docOptions.ownerPassword = `${options.verificationHash.slice(0, 16)}!SERVEGAS`;
    docOptions.permissions = {
      printing: 'highResolution',
      modifying: false,
      copying: false,
      annotating: false,
      fillingForms: false,
      contentAccessibility: true,
      documentAssembly: false,
    };
  }

  return new PDFDocument(docOptions);
}

function drawHeader(
  doc: PDFKit.PDFDocument,
  branding: BrandingSettings,
  docTitle: string,
  quote: SalesQuotationDTO
) {
  const pageWidth = doc.page.width;
  const logoPath = getServegasLogoPath();
  doc.save();
  doc.rect(0, 0, pageWidth, 72).fill(NAVY);
  doc.rect(0, 72, pageWidth, 4).fill(SAFETY_YELLOW);

  if (logoPath) {
    doc.roundedRect(42, 11, 114, 30, 4).fill('#FFFFFF');
    doc.image(logoPath, 48, 14, { fit: [102, 24], align: 'center', valign: 'center' });

    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(branding.companyName, 166, 13, { width: 226 });
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(7.2)
      .text(branding.companySubtitle, 166, 27, { width: 226 });
  } else {
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(branding.companyName, 42, 16, { width: 350 });
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(8)
      .text(branding.companySubtitle, 42, 34, { width: 360 });
  }

  doc
    .fillColor('#94A3B8')
    .font('Helvetica')
    .fontSize(7.5)
    .text(`${branding.companyAddress} | ${branding.companyPhone}`, 42, 49, {
      width: 350,
    });

  // Right document metadata
  doc
    .fillColor(SAFETY_YELLOW)
    .font('Helvetica-Bold')
    .fontSize(10)
    .text(docTitle, 400, 16, { width: pageWidth - 442, align: 'right' });
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(9)
    .text(`${quote.quoteNumber} (Rev ${quote.revision})`, 400, 32, {
      width: pageWidth - 442,
      align: 'right',
    });
  doc
    .fillColor('#CBD5E1')
    .font('Helvetica')
    .fontSize(8)
    .text(`Date: ${quote.quoteDate} | Status: ${quote.status}`, 400, 46, {
      width: pageWidth - 442,
      align: 'right',
    });
  doc.restore();
}

function drawProjectInfoBox(doc: PDFKit.PDFDocument, quote: SalesQuotationDTO, y: number): number {
  const left = 42;
  const width = doc.page.width - 84;
  const height = 74;

  doc.save();
  doc.rect(left, y, width, height).fill(LIGHT_BG).stroke(BORDER_GRAY);

  const col1X = left + 10;
  const col2X = left + width / 2 + 6;
  const rowGap = 15;

  const drawPair = (x: number, py: number, label: string, val: string) => {
    doc.fillColor(SLATE_MUTED).font('Helvetica-Bold').fontSize(8).text(label, x, py, { width: 85 });
    doc.fillColor(NAVY).font('Helvetica').fontSize(8.5).text(val || '—', x + 88, py, { width: 155 });
  };

  drawPair(col1X, y + 10, 'Client:', quote.clientName);
  drawPair(col1X, y + 10 + rowGap, 'Rig / Vessel:', quote.rigVesselName);
  drawPair(col1X, y + 10 + rowGap * 2, 'Project Ref:', quote.projectReference);
  drawPair(col1X, y + 10 + rowGap * 3, 'Location:', quote.location);

  drawPair(col2X, y + 10, 'Prepared By:', quote.preparedBy);
  drawPair(col2X, y + 10 + rowGap, 'Currency:', quote.currency);
  drawPair(col2X, y + 10 + rowGap * 2, 'Validity:', `${quote.validityDays} Days`);
  drawPair(col2X, y + 10 + rowGap * 3, 'Quote Type:', quote.quoteType.replace(/_/g, ' '));

  doc.restore();
  return y + height + 14;
}

function ensureSpace(
  doc: PDFKit.PDFDocument,
  neededHeight: number,
  branding: BrandingSettings,
  docTitle: string,
  quote: SalesQuotationDTO
): number {
  const bottomLimit = doc.page.height - 92;
  if (doc.y + neededHeight > bottomLimit) {
    doc.addPage();
    drawHeader(doc, branding, docTitle, quote);
    doc.y = 90;
  }
  return doc.y;
}

function drawSectionHeading(doc: PDFKit.PDFDocument, title: string, y: number): number {
  const left = 42;
  const width = doc.page.width - 84;
  doc.save();
  doc.rect(left, y, width, 20).fill(SLATE_DARK);
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(title, left + 8, y + 5, { width: width - 16 });
  doc.restore();
  doc.y = y + 26;
  return doc.y;
}

function drawSimpleTable(
  doc: PDFKit.PDFDocument,
  headers: { label: string; width: number; align?: 'left' | 'right' | 'center' }[],
  rows: string[][],
  branding: BrandingSettings,
  docTitle: string,
  quote: SalesQuotationDTO
) {
  const left = 42;
  const totalWidth = headers.reduce((s, h) => s + h.width, 0);

  const renderHeaderRow = (y: number) => {
    doc.save();
    doc.rect(left, y, totalWidth, 18).fill('#E2E8F0');
    let cx = left;
    for (const h of headers) {
      doc
        .fillColor(NAVY)
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(h.label, cx + 4, y + 5, {
          width: h.width - 8,
          align: h.align || 'left',
        });
      cx += h.width;
    }
    doc.restore();
    return y + 18;
  };

  let y = ensureSpace(doc, 38, branding, docTitle, quote);
  y = renderHeaderRow(y);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    // Measure row height based on description wrapping
    let maxH = 18;
    for (let c = 0; c < headers.length; c++) {
      const h = doc
        .font('Helvetica')
        .fontSize(7.8)
        .heightOfString(row[c] || '', { width: headers[c].width - 8 });
      if (h + 8 > maxH) maxH = h + 8;
    }

    if (y + maxH > doc.page.height - 92) {
      doc.addPage();
      drawHeader(doc, branding, docTitle, quote);
      y = renderHeaderRow(90);
    }

    doc.save();
    if (i % 2 === 1) {
      doc.rect(left, y, totalWidth, maxH).fill('#F8FAFC');
    }
    doc
      .moveTo(left, y + maxH)
      .lineTo(left + totalWidth, y + maxH)
      .lineWidth(0.5)
      .stroke(BORDER_GRAY);

    let cx = left;
    for (let c = 0; c < headers.length; c++) {
      doc
        .fillColor(NAVY)
        .font('Helvetica')
        .fontSize(7.8)
        .text(row[c] || '', cx + 4, y + 4, {
          width: headers[c].width - 8,
          align: headers[c].align || 'left',
        });
      cx += headers[c].width;
    }
    doc.restore();
    y += maxH;
  }

  doc.y = y + 10;
}

async function applyFootersAndWatermarks(
  doc: PDFKit.PDFDocument,
  options: PdfGenerationOptions,
  quote: SalesQuotationDTO,
  watermarkText?: string
) {
  const qrBuffer = await QRCode.toBuffer(options.verifyUrl, {
    width: 68,
    margin: 1,
    color: { dark: NAVY, light: '#FFFFFF' },
  });

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const pageW = doc.page.width;
    const pageH = doc.page.height;

    if (watermarkText) {
      doc.save();
      doc.translate(pageW / 2, pageH / 2);
      doc.rotate(-35);
      doc
        .fillColor(RED_WATERMARK)
        .fillOpacity(0.11)
        .font('Helvetica-Bold')
        .fontSize(26)
        .text('CONFIDENTIAL – INTERNAL USE ONLY', -260, -24, {
          width: 520,
          align: 'center',
        });
      doc
        .fontSize(11)
        .text(watermarkText, -260, 12, { width: 520, align: 'center' });
      doc.restore();
    }

    // Footer separator + QR + Verification Hash + Page Number
    const footerY = pageH - 72;
    doc.save();
    doc
      .moveTo(42, footerY)
      .lineTo(pageW - 42, footerY)
      .lineWidth(0.75)
      .stroke(BORDER_GRAY);

    doc.image(qrBuffer, 42, footerY + 6, { width: 46, height: 46 });

    doc
      .fillColor(SLATE_MUTED)
      .font('Helvetica-Bold')
      .fontSize(7)
      .text(
        `${options.branding.companyName} | Document Authenticity Verification`,
        96,
        footerY + 10,
        { width: 320 }
      );
    doc
      .fillColor(SLATE_MUTED)
      .font('Helvetica')
      .fontSize(6.8)
      .text(`Quote: ${quote.quoteNumber} Rev ${quote.revision} | SHA-256: ${options.verificationHash.slice(0, 32)}...`, 96, footerY + 21, {
        width: 340,
      });
    doc
      .fillColor(SLATE_MUTED)
      .font('Helvetica')
      .fontSize(6.8)
      .text(
        `Generated by ${options.generatedByName} on ${options.generatedAtIso.slice(0, 19).replace('T', ' ')} UTC`,
        96,
        footerY + 32,
        { width: 340 }
      );

    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(`Page ${i + 1} of ${range.count}`, pageW - 142, footerY + 20, {
        width: 100,
        align: 'right',
      });
    doc.restore();
  }
}

function finalizePdfBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

function renderTechnicalSection(
  doc: PDFKit.PDFDocument,
  quote: SalesQuotationDTO,
  branding: BrandingSettings,
  docTitle: string
) {
  const tech = quote.technicalSummary;
  const inp = quote.inputs;

  let y = drawProjectInfoBox(doc, quote, 90);

  y = drawSectionHeading(doc, '1. Project Input Summary', y);
  drawSimpleTable(
    doc,
    [
      { label: 'Parameter', width: 220 },
      { label: 'Specified Value', width: 145, align: 'right' },
      { label: 'System Option', width: 146 },
    ],
    [
      ['Persons on Board (POB)', fmtInt(inp.pob), `Schedule G: ${inp.applyScheduleG ? 'Applied' : 'Excluded'}`],
      [
        'Cranes (Port / Stbd / Fwd)',
        `${inp.portCrane} / ${inp.stbdCrane} / ${inp.fwdCrane}`,
        `Compressor: ${inp.compressorType}`,
      ],
      [
        'Muster Station Manifolds (Port / Stbd / Fwd)',
        `${inp.portMusterManifolds} / ${inp.stbdMusterManifolds} / ${inp.fwdMusterManifolds}`,
        `Couplings: ${inp.couplingBrand}`,
      ],
      [
        'Muster Station POB (Port #1 / #2)',
        `${inp.portMuster1Pob} / ${inp.portMuster2Pob}`,
        `Regulator Cabinet: ${inp.regulatorCabinetType}`,
      ],
    ],
    branding,
    docTitle,
    quote
  );

  y = ensureSpace(doc, 140, branding, docTitle, quote);
  y = drawSectionHeading(doc, '2. Breathing Air Demand & Cylinder Sizing Results', y);
  drawSimpleTable(
    doc,
    [
      { label: 'Engineering Output', width: 320 },
      { label: 'Calculated Result', width: 191, align: 'right' },
    ],
    [
      ['Governing POB Design Basis', `${fmtInt(tech.pobBasis)} Persons`],
      ['Total Breathing Air Storage Required', `${fmtInt(tech.totalAirL)} Liters`],
      ['Required 50L × 300 Bar BA Cylinders (Rounded Up)', `${fmtInt(tech.cylinders300BarRounded)} Cylinders (${fmtNum(tech.cylinders300BarExact, 2)} exact)`],
      ['Required 50L × 250 Bar BA Cylinders (Rounded Up)', `${fmtInt(tech.cylinders250BarRounded)} Cylinders (${fmtNum(tech.cylinders250BarExact, 2)} exact)`],
      ['Escape Breathing Requirement (Base POB)', `${fmtInt(tech.escapePob)} Sets`],
      ['Escape Breathing Requirement (With Schedule G)', `${fmtNum(tech.escapePobScheduleG, 2)} Sets`],
      ['30-Min SCBA Allowance (With / Without Comms)', `${tech.stdScba30WithComms} / ${tech.stdScba30WithoutComms} Sets`],
      ['15-Min Standard Escape Allowance (With / Without Comms)', `${tech.stdEscape15WithComms} / ${tech.stdEscape15WithoutComms} Sets`],
    ],
    branding,
    docTitle,
    quote
  );

  y = ensureSpace(doc, 160, branding, docTitle, quote);
  y = drawSectionHeading(doc, '3. Distribution Outlets, Regulators & Lifeboat Capacity Results', y);
  drawSimpleTable(
    doc,
    [
      { label: 'Distribution Area', width: 251 },
      { label: 'Excl. Schedule G', width: 130, align: 'right' },
      { label: 'Incl. Schedule G', width: 130, align: 'right' },
    ],
    [
      ['Common Manifold Outlets (Rig Work Areas & Cranes)', fmtInt(tech.commonOutlets), fmtInt(tech.commonOutlets)],
      [
        `Muster Station Outlets (Port ${tech.musterOutletsPort} / Stbd ${tech.musterOutletsStbd} / Fwd ${tech.musterOutletsFwd})`,
        fmtInt(tech.totalMusterOutlets),
        fmtInt(tech.totalMusterOutletsG),
      ],
      [
        `Lifeboat Outlets (Port ${tech.lifeboatOutletsPort} / Stbd ${tech.lifeboatOutletsStbd} / Fwd ${tech.lifeboatOutletsFwd})`,
        fmtInt(tech.totalLifeboatOutlets),
        fmtInt(tech.totalLifeboatOutlets),
      ],
      ['TOTAL BREATHING AIR OUTLETS', fmtInt(tech.totalOutletsExclG), fmtInt(tech.totalOutletsInclG)],
      ['Total Pressure Regulators Required', fmtInt(tech.totalRegulators), fmtInt(tech.totalRegulators)],
    ],
    branding,
    docTitle,
    quote
  );

  // Lifeboat breakdown
  const activeBoats = tech.lifeboatCapacities.filter((lb) => lb.totalCapacity > 0);
  if (activeBoats.length > 0) {
    y = ensureSpace(doc, 90, branding, docTitle, quote);
    y = drawSectionHeading(doc, '4. Lifeboat Capacity Schedule', y);
    drawSimpleTable(
      doc,
      [
        { label: 'Lifeboat Station', width: 220 },
        { label: 'POB / Boat', width: 95, align: 'right' },
        { label: 'Quantity', width: 95, align: 'right' },
        { label: 'Total Capacity', width: 101, align: 'right' },
      ],
      activeBoats.map((lb) => [
        lb.name,
        fmtInt(lb.pobPerBoat),
        fmtInt(lb.quantity),
        fmtInt(lb.totalCapacity),
      ]),
      branding,
      docTitle,
      quote
    );
  }
}

function renderCommercialBoqSection(
  doc: PDFKit.PDFDocument,
  quote: SalesQuotationDTO,
  branding: BrandingSettings,
  docTitle: string
) {
  let y = drawProjectInfoBox(doc, quote, 90);
  const showUnit = quote.showUnitPriceOnPdf;
  const currency = quote.commercialBoq.currency;

  const headers = showUnit
    ? [
        { label: 'S.No', width: 32, align: 'center' as const },
        { label: 'Part No', width: 78 },
        { label: 'Equipment Description', width: 205 },
        { label: 'Unit', width: 34, align: 'center' as const },
        { label: 'Qty', width: 36, align: 'right' as const },
        { label: `Unit (${currency})`, width: 62, align: 'right' as const },
        { label: `Total (${currency})`, width: 64, align: 'right' as const },
      ]
    : [
        { label: 'S.No', width: 34, align: 'center' as const },
        { label: 'Part No', width: 86 },
        { label: 'Equipment Description', width: 250 },
        { label: 'Unit', width: 40, align: 'center' as const },
        { label: 'Qty', width: 38, align: 'right' as const },
        { label: `Total (${currency})`, width: 63, align: 'right' as const },
      ];

  let sno = 1;
  for (const cat of quote.commercialBoq.categories) {
    if (cat.lines.length === 0) continue;
    y = ensureSpace(doc, 70, branding, docTitle, quote);
    y = drawSectionHeading(doc, cat.categoryName, y);

    const rows = cat.lines.map((line) => {
      const idx = String(sno++);
      if (showUnit) {
        return [
          idx,
          line.partNo,
          line.description,
          line.unit,
          fmtInt(line.quantity),
          fmtNum(line.unitPrice ?? 0),
          fmtNum(line.totalPrice),
        ];
      }
      return [
        idx,
        line.partNo,
        line.description,
        line.unit,
        fmtInt(line.quantity),
        fmtNum(line.totalPrice),
      ];
    });

    // Category subtotal row
    rows.push(
      showUnit
        ? ['', '', `Subtotal — ${cat.categoryName}`, '', '', '', fmtNum(cat.subtotal)]
        : ['', '', `Subtotal — ${cat.categoryName}`, '', '', fmtNum(cat.subtotal)]
    );

    drawSimpleTable(doc, headers, rows, branding, docTitle, quote);
  }

  // Grand total box + Amount in Words
  y = ensureSpace(doc, 110, branding, docTitle, quote);
  const left = 42;
  const width = doc.page.width - 84;
  doc.save();
  doc.rect(left, y, width, 46).fill(NAVY);
  doc
    .fillColor(SAFETY_YELLOW)
    .font('Helvetica-Bold')
    .fontSize(10.5)
    .text(`GRAND TOTAL (${currency})`, left + 12, y + 8, { width: 220 });
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(13)
    .text(`${currency} ${fmtNum(quote.commercialBoq.grandTotal)}`, left + 240, y + 7, {
      width: width - 252,
      align: 'right',
    });
  doc
    .fillColor('#CBD5E1')
    .font('Helvetica')
    .fontSize(7.8)
    .text(
      `In Words: ${amountToWords(quote.commercialBoq.grandTotal, currency)}`,
      left + 12,
      y + 27,
      { width: width - 24 }
    );
  doc.restore();
  doc.y = y + 58;

  // Terms & Conditions + Signature Block
  y = ensureSpace(doc, 155, branding, docTitle, quote);
  y = drawSectionHeading(doc, 'Commercial Terms & Conditions', y);
  const terms = [
    ['Validity', branding.termsTemplates.validity],
    ['Delivery', branding.termsTemplates.delivery],
    ['Payment Terms', branding.termsTemplates.payment],
    ['Warranty', branding.termsTemplates.warranty],
    ['Exclusions', branding.termsTemplates.exclusions],
  ];
  for (const [label, body] of terms) {
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(`${label}: `, left, doc.y, { continued: true })
      .font('Helvetica')
      .fillColor(SLATE_MUTED)
      .text(body, { width });
    doc.moveDown(0.35);
  }

  doc.moveDown(0.8);
  const sigY = ensureSpace(doc, 55, branding, docTitle, quote);
  doc
    .fillColor(NAVY)
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .text(`For ${branding.companyName}`, left, sigY);
  doc
    .fillColor(SLATE_MUTED)
    .font('Helvetica')
    .fontSize(8)
    .text(`Prepared By: ${quote.preparedBy}`, left, sigY + 24);
  doc
    .moveTo(left, sigY + 21)
    .lineTo(left + 170, sigY + 21)
    .stroke(BORDER_GRAY);
}

export async function generateTechnicalSummaryPdf(
  quote: SalesQuotationDTO,
  options: PdfGenerationOptions
): Promise<Buffer> {
  const docTitle = 'TECHNICAL CALCULATION SUMMARY';
  const doc = createPdfDoc(options, `${quote.quoteNumber} - Technical Summary`);
  drawHeader(doc, options.branding, docTitle, quote);
  renderTechnicalSection(doc, quote, options.branding, docTitle);
  await applyFootersAndWatermarks(doc, options, quote);
  return finalizePdfBuffer(doc);
}

export async function generateCommercialBoqPdf(
  quote: SalesQuotationDTO,
  options: PdfGenerationOptions
): Promise<Buffer> {
  const docTitle =
    quote.quoteType === 'FULL_SYSTEM'
      ? 'COMMERCIAL QUOTATION & BOQ'
      : `COMMERCIAL QUOTATION — ${quote.quoteType.replace(/_/g, ' ')}`;
  const doc = createPdfDoc(options, `${quote.quoteNumber} - Commercial Quotation`);
  drawHeader(doc, options.branding, docTitle, quote);
  renderCommercialBoqSection(doc, quote, options.branding, docTitle);
  await applyFootersAndWatermarks(doc, options, quote);
  return finalizePdfBuffer(doc);
}

export async function generateCombinedCustomerPdf(
  quote: SalesQuotationDTO,
  options: PdfGenerationOptions
): Promise<Buffer> {
  const doc = createPdfDoc(options, `${quote.quoteNumber} - Complete Quotation Package`);
  drawHeader(doc, options.branding, 'TECHNICAL CALCULATION SUMMARY', quote);
  renderTechnicalSection(doc, quote, options.branding, 'TECHNICAL CALCULATION SUMMARY');

  doc.addPage();
  drawHeader(doc, options.branding, 'COMMERCIAL QUOTATION & BOQ', quote);
  renderCommercialBoqSection(doc, quote, options.branding, 'COMMERCIAL QUOTATION & BOQ');

  await applyFootersAndWatermarks(doc, options, quote);
  return finalizePdfBuffer(doc);
}

export async function generateInternalCostSheetPdf(
  quote: AdminQuotationDTO,
  options: PdfGenerationOptions
): Promise<Buffer> {
  const docTitle = 'INTERNAL COST & MARGIN SHEET';
  const doc = createPdfDoc(options, `${quote.quoteNumber} - CONFIDENTIAL Cost Sheet`);
  drawHeader(doc, options.branding, docTitle, quote);

  let y = drawProjectInfoBox(doc, quote, 90);
  const cost = quote.internalCostSheet;
  const cur = cost.currency;

  const headers = [
    { label: 'Part No', width: 66 },
    { label: 'Description', width: 138 },
    { label: 'Qty', width: 32, align: 'right' as const },
    { label: 'Unit Cost', width: 55, align: 'right' as const },
    { label: 'Total Cost', width: 58, align: 'right' as const },
    { label: 'MkUp%', width: 38, align: 'right' as const },
    { label: 'GP', width: 58, align: 'right' as const },
    { label: 'Sell Total', width: 66, align: 'right' as const },
  ];

  for (const cat of cost.categories) {
    const activeLines = cat.lines.filter((l) => l.quantity > 0);
    if (activeLines.length === 0) continue;

    y = ensureSpace(doc, 70, options.branding, docTitle, quote);
    y = drawSectionHeading(
      doc,
      `${cat.categoryName}  |  Margin: ${fmtNum(cat.marginPct, 1)}%`,
      y
    );

    const rows = activeLines.map((l) => [
      l.partNo,
      l.hasOverride ? `${l.description} [OVR: ${l.overrideReason}]` : l.description,
      fmtInt(l.quantity),
      fmtNum(l.unitLandedCost),
      fmtNum(l.totalLandedCost),
      `${fmtNum(l.markUpPct * 100, 1)}%`,
      fmtNum(l.grossProfit),
      fmtNum(l.totalPrice),
    ]);

    rows.push([
      'SUBTOTAL',
      cat.categoryName,
      '',
      '',
      fmtNum(cat.totalLandedCost),
      `${fmtNum(cat.marginPct, 1)}% GM`,
      fmtNum(cat.totalGrossProfit),
      fmtNum(cat.subtotal),
    ]);

    drawSimpleTable(doc, headers, rows, options.branding, docTitle, quote);
  }

  // Executive Cost Summary Table
  y = ensureSpace(doc, 130, options.branding, docTitle, quote);
  y = drawSectionHeading(doc, `Internal Financial Summary (${cur})`, y);
  drawSimpleTable(
    doc,
    [
      { label: 'Financial Metric', width: 310 },
      { label: `Amount (${cur})`, width: 201, align: 'right' },
    ],
    [
      ['Subtotal Landed Equipment Cost', fmtNum(cost.subtotalLandedCost)],
      [`Freight (${fmtNum(cost.freightPct * 100, 1)}%)`, fmtNum(cost.freightAmount)],
      [`Customs (${fmtNum(cost.customsPct * 100, 1)}%)`, fmtNum(cost.customsAmount)],
      [`SASO Compliance (${fmtNum(cost.sasoPct * 100, 1)}%)`, fmtNum(cost.sasoAmount)],
      ['Grand Total Landed Cost', fmtNum(cost.grandTotalLandedCost)],
      ['Grand Total Gross Profit (GP)', fmtNum(cost.grandTotalGrossProfit)],
      ['Grand Total Customer Selling Price', fmtNum(cost.grandTotalSellPrice)],
      ['Net Gross Margin % (GP / Selling Price)', `${fmtNum(cost.overallMarginPct, 2)}%`],
    ],
    options.branding,
    docTitle,
    quote
  );

  const watermark = `${options.generatedByName} · ${options.generatedAtIso.slice(0, 19).replace('T', ' ')} UTC`;
  await applyFootersAndWatermarks(doc, options, quote, watermark);
  return finalizePdfBuffer(doc);
}

export async function generateQuotationZipBundle(params: {
  quoteNumber: string;
  revision: number;
  technicalPdf: Buffer;
  commercialPdf: Buffer;
  internalCostPdf?: Buffer;
}): Promise<Buffer> {
  const zip = new JSZip();
  const prefix = `${params.quoteNumber}_Rev${params.revision}`;
  zip.file(`${prefix}_Technical_Summary.pdf`, params.technicalPdf);
  zip.file(`${prefix}_Commercial_Quotation.pdf`, params.commercialPdf);
  if (params.internalCostPdf) {
    zip.file(`${prefix}_CONFIDENTIAL_Internal_Cost_Sheet.pdf`, params.internalCostPdf);
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
