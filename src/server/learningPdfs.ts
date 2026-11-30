import fs from 'node:fs';
import path from 'node:path';
import {jsPDF} from 'jspdf';

export interface PdfResourceInput {
  title: string;
  category: string;
  subject: string;
  level_tag: string;
  exam_type?: string;
  summary: string;
  body: string;
  copyright_owner: string;
  source_attribution: string;
  license_type?: string;
  mode?: 'resource' | 'answer_guide';
}

function toPdfSafeText(input: string): string {
  return String(input || '')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u00d7/g, 'x')
    .replace(/\u00f7/g, '/')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u00b7/g, '-')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2260/g, '!=')
    .replace(/\u2248/g, '~=')
    .replace(/\u00b2/g, '^2')
    .replace(/\u00b3/g, '^3')
    .replace(/\u00b0/g, ' deg')
    .replace(/\u03c0/g, 'pi')
    .replace(/\u03b8/g, 'theta')
    .replace(/\u221a/g, 'sqrt')
    .replace(/\u03a9/g, 'ohms')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

export function buildLearningResourcePdfBuffer(input: PdfResourceInput): Buffer {
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const maxWidth = pageW - marginX * 2;
  const bottomLimit = pageH - 20;

  const isGuide = input.mode === 'answer_guide';
  const badgeLabel = isGuide
    ? 'EDUTRUST GHANA - ANSWER GUIDE & MARKING SCHEME'
    : 'EDUTRUST GHANA - OPEN LEARNING CENTRE';

  const drawHeaderBanner = () => {
    doc.setFillColor(11, 11, 96); // #0B0B60
    doc.rect(0, 0, pageW, 24, 'F');
    doc.setFillColor(43, 64, 182); // #2B40B6
    doc.rect(0, 22, pageW, 2.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(badgeLabel, marginX, 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const metaLine = toPdfSafeText(
      `${input.category}  |  ${input.subject || 'General'}  |  ${input.level_tag || 'JHS & SHS'}${input.exam_type && input.exam_type !== 'General' ? `  |  ${input.exam_type}` : ''}`
    );
    doc.text(metaLine, marginX, 17);
  };

  drawHeaderBanner();
  let y = 33;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      doc.setFillColor(11, 11, 96);
      doc.rect(0, 0, pageW, 10, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(toPdfSafeText(`EduTrust Ghana | ${input.title}`).slice(0, 95), marginX, 6.5);
      y = 18;
    }
  };

  // Document Title
  doc.setTextColor(21, 21, 21);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  const titleText = toPdfSafeText(
    isGuide ? `${input.title} — Answer Guide & Marking Scheme` : input.title
  );
  const titleLines = doc.splitTextToSize(titleText, maxWidth) as string[];
  for (const line of titleLines) {
    ensureSpace(7);
    doc.text(line, marginX, y);
    y += 6.5;
  }
  y += 2;

  // Summary box
  doc.setFillColor(242, 242, 242);
  const summaryLines = doc.splitTextToSize(toPdfSafeText(input.summary), maxWidth - 8) as string[];
  const boxHeight = summaryLines.length * 4.8 + 7;
  ensureSpace(boxHeight + 4);
  doc.roundedRect(marginX, y, maxWidth, boxHeight, 2, 2, 'F');
  doc.setDrawColor(43, 64, 182);
  doc.setLineWidth(0.6);
  doc.line(marginX, y, marginX, y + boxHeight);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(40, 40, 46);
  let sy = y + 5.5;
  for (const line of summaryLines) {
    doc.text(line, marginX + 4, sy);
    sy += 4.8;
  }
  y += boxHeight + 7;

  // Main body paragraphs
  const paragraphs = toPdfSafeText(input.body).split('\n');
  for (const rawLine of paragraphs) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      y += 2.8;
      continue;
    }

    const trimmed = line.trim();
    const isSectionHeading =
      /^SECTION\s+[A-Z0-9]+/i.test(trimmed) ||
      /^PART\s+[A-Z0-9]+/i.test(trimmed) ||
      /^TOPIC\s+\d+/i.test(trimmed) ||
      /^QUESTION\s+\d+/i.test(trimmed) ||
      /^MARKING\s+SCHEME/i.test(trimmed) ||
      /^[A-Z0-9\s&/()-]{4,60}:$/.test(trimmed);

    if (isSectionHeading) {
      ensureSpace(9);
      y += 1.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(11, 11, 96);
      const headingLines = doc.splitTextToSize(trimmed, maxWidth) as string[];
      for (const hl of headingLines) {
        ensureSpace(6);
        doc.text(hl, marginX, y);
        y += 5.5;
      }
      doc.setDrawColor(224, 224, 225);
      doc.setLineWidth(0.3);
      doc.line(marginX, y - 1, pageW - marginX, y - 1);
      y += 2.5;
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(34, 34, 40);
      const wrapped = doc.splitTextToSize(trimmed, maxWidth) as string[];
      for (const wl of wrapped) {
        ensureSpace(5.2);
        doc.text(wl, marginX, y);
        y += 5;
      }
      y += 1;
    }
  }

  // Attribution & Copyright block
  ensureSpace(22);
  y += 4;
  doc.setDrawColor(224, 224, 225);
  doc.setLineWidth(0.4);
  doc.line(marginX, y, pageW - marginX, y);
  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 11, 96);
  doc.text('Copyright, Attribution & Open Educational Use Notice', marginX, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 98);
  const rightsBlock = toPdfSafeText(
    `Rights Holder: ${input.copyright_owner} | License: ${input.license_type || 'Open Educational Resource (Free for Students)'} | Source: ${input.source_attribution || 'EduTrust Ghana Learning Centre'}. Published under Ghana Copyright Act, 2005 (Act 690). Free for student study and classroom revision.`
  );
  for (const rl of doc.splitTextToSize(rightsBlock, maxWidth) as string[]) {
    ensureSpace(4.2);
    doc.text(rl, marginX, y);
    y += 4;
  }

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 128);
    doc.text(
      `EduTrust Ghana Open Learning Centre (Free Student Resource)  -  Page ${p} of ${totalPages}`,
      marginX,
      pageH - 9
    );
  }

  return Buffer.from(doc.output('arraybuffer'));
}

export function getLearningMaterialsDir(): string {
  return path.resolve(process.cwd(), 'public', 'learning-materials');
}

export function ensureLearningMaterialPdfOnDisk(
  fileName: string,
  input: PdfResourceInput
): string {
  const safeName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName.endsWith('.pdf')) {
    throw new Error('Learning material PDF filename must end with .pdf');
  }
  const dir = getLearningMaterialsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, {recursive: true});
  }
  const fullPath = path.resolve(dir, safeName);
  if (!fullPath.startsWith(dir + path.sep)) {
    throw new Error('Invalid learning material path');
  }
  if (!fs.existsSync(fullPath)) {
    const buf = buildLearningResourcePdfBuffer(input);
    fs.writeFileSync(fullPath, buf);
  }
  return `/learning-materials/${safeName}`;
}
