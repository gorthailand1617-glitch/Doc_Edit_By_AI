import { strToU8, zipSync } from 'fflate';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ocrImagesWithAi } from './gemini.js';

if (typeof window !== 'undefined' && pdfjsLib?.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp']);
const MAX_SCANNED_PDF_PAGES = 30;
const MAX_IMAGE_DIMENSION = 2048;
export const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
const PDF_OCR_CHUNK_PAGES = 2;

/**
 * Detect whether an uploaded File is a supported document type.
 * @param {File | { name?: string, type?: string } | null} file
 * @returns {'docx' | 'pdf' | 'image' | 'unsupported'}
 */
export function detectInputKind(file) {
  if (!file) return 'unsupported';
  const name = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (
    name.endsWith('.docx') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (name.endsWith('.pdf') || mime === 'application/pdf') {
    return 'pdf';
  }
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx !== -1 ? name.slice(dotIdx) : '';
  if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith('image/')) {
    return 'image';
  }
  return 'unsupported';
}

function escapeXml(str) {
  return String(str)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function replaceFileExtension(fileName, newExt) {
  const base = (fileName || 'document').replace(/\.[^.]+$/, '');
  return `${base}${newExt}`;
}

/**
 * Synthesize a minimal, standards-compliant .docx ArrayBuffer from extracted paragraphs
 * so that local Thai segmentation, Rule Engine, AI proofreading, and Track Changes export
 * work identically for PDF and image inputs.
 *
 * @param {Array<{ text: string, headingLevel?: number }>} paragraphs
 * @returns {ArrayBuffer}
 */
export function buildDocxFromParagraphs(paragraphs) {
  const validParagraphs = (paragraphs || []).filter(
    (p) => p && typeof p.text === 'string' && p.text.trim().length > 0
  );

  const pXmlList = validParagraphs.map((p) => {
    const level = Number.isInteger(p.headingLevel) && p.headingLevel >= 1 && p.headingLevel <= 3
      ? p.headingLevel
      : 0;
    const pPr = level > 0 ? `<w:pPr><w:pStyle w:val="Heading${level}"/></w:pPr>` : '';
    const safeText = escapeXml(p.text);
    return `<w:p>${pPr}<w:r><w:t xml:space="preserve">${safeText}</w:t></w:r></w:p>`;
  });

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${pXmlList.join('\n    ')}
    <w:sectPr><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="TH Sarabun New" w:hAnsi="TH Sarabun New" w:cs="TH Sarabun New"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:keepNext/><w:outlineLvl w:val="2"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr>
  </w:style>
</w:styles>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const ctXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  return zipSync({
    '[Content_Types].xml': strToU8(ctXml),
    '_rels/.rels': strToU8(rootRelsXml),
    'word/_rels/document.xml.rels': strToU8(docRelsXml),
    'word/styles.xml': strToU8(stylesXml),
    'word/document.xml': strToU8(documentXml),
  }).buffer;
}

/**
 * Reconstruct clean paragraphs from pdf.js `getTextContent().items` using Y/X coordinates.
 * @param {Array<{ str?: string, transform?: number[], width?: number, height?: number }>} items
 * @returns {Array<{ text: string, headingLevel: number }>}
 */
export function reconstructParagraphsFromPdfItems(items) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const tokens = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const text = item.str;
    if (text.length === 0) continue;
    const tr = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
    const x = Number(tr[4]) || 0;
    const y = Number(tr[5]) || 0;
    const height = Math.abs(Number(item.height) || Number(tr[3]) || 12);
    const width = Math.abs(Number(item.width) || 0);
    tokens.push({ str: text, x, y, height, width });
  }

  if (tokens.length === 0) return [];

  // Sort top-to-bottom (higher Y first in PDF coordinates), then left-to-right
  tokens.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 4) return b.y - a.y;
    return a.x - b.x;
  });

  // Group tokens into visual lines
  const lines = [];
  for (const tok of tokens) {
    const lastLine = lines[lines.length - 1];
    if (lastLine && Math.abs(tok.y - lastLine.y) <= Math.max(4, lastLine.height * 0.45)) {
      lastLine.tokens.push(tok);
    } else {
      lines.push({ y: tok.y, height: tok.height, tokens: [tok] });
    }
  }

  const joinedLines = lines
    .map((line) => {
      line.tokens.sort((a, b) => a.x - b.x);
      let lineText = '';
      let prevEnd = null;
      for (const t of line.tokens) {
        if (prevEnd !== null) {
          const gap = t.x - prevEnd;
          const needsSpace =
            gap > Math.max(2.5, line.height * 0.22) &&
            !lineText.endsWith(' ') &&
            !t.str.startsWith(' ');
          if (needsSpace) lineText += ' ';
        }
        lineText += t.str;
        prevEnd = t.x + t.width;
      }
      return {
        y: line.y,
        height: line.height,
        text: lineText.trim(),
      };
    })
    .filter((l) => l.text.length > 0);

  if (joinedLines.length === 0) return [];

  // Estimate typical line spacing
  const gaps = [];
  for (let i = 1; i < joinedLines.length; i++) {
    const diff = joinedLines[i - 1].y - joinedLines[i].y;
    if (diff > 2 && diff < joinedLines[i].height * 3.5) {
      gaps.push(diff);
    }
  }
  gaps.sort((a, b) => a - b);
  const medianGap = gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)] : 16;

  // Group visual lines into paragraphs
  const paragraphs = [];
  let currentText = joinedLines[0].text;
  let prevY = joinedLines[0].y;

  for (let i = 1; i < joinedLines.length; i++) {
    const line = joinedLines[i];
    const yGap = prevY - line.y;
    const isListStart = /^(?:\d+[.)]\s|[-•●▪]\s|บทที่\s|ข้อ\s)/.test(line.text);
    const isLargeGap = yGap > Math.max(medianGap * 1.45, line.height * 1.6);

    if (isLargeGap || isListStart) {
      if (currentText.trim()) {
        paragraphs.push({ text: currentText.trim(), headingLevel: 0 });
      }
      currentText = line.text;
    } else {
      // Join Thai lines without injecting extra space when line ends with Thai character
      const lastChar = currentText.slice(-1);
      const firstChar = line.text[0];
      const bothThai = /[ก-๛]/.test(lastChar) && /[ก-๛]/.test(firstChar);
      currentText += (bothThai ? '' : ' ') + line.text;
    }
    prevY = line.y;
  }

  if (currentText.trim()) {
    paragraphs.push({ text: currentText.trim(), headingLevel: 0 });
  }

  return paragraphs;
}

async function renderPdfPageToImage(pdfDoc, pageNum, pageCount, { onProgress, signal }) {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  if (typeof onProgress === 'function') {
    onProgress({
      percent: Math.round(3 + (pageNum / pageCount) * 4),
      message: `กำลังแปลงหน้า PDF เป็นภาพสำหรับ AI OCR (${pageNum}/${pageCount})...`,
      detail: `${pageNum} / ${pageCount} หน้า`,
    });
  }

  const page = await pdfDoc.getPage(pageNum);
  const baseViewport = page.getViewport({ scale: 1 });
  const maxSide = Math.max(baseViewport.width, baseViewport.height) || 1000;
  const scale = Math.min(2.0, MAX_IMAGE_DIMENSION / maxSide);
  const viewport = page.getViewport({ scale: Math.max(1.2, scale) });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('ไม่สามารถสร้าง Canvas 2D Context สำหรับแปลงหน้า PDF ได้');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const base64 = dataUrl.split(',')[1] || '';
    return { mimeType: 'image/jpeg', base64 };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function renderPdfPagesToImages(pdfDoc, { onProgress, signal }) {
  const pageCount = pdfDoc.numPages;
  if (pageCount > MAX_SCANNED_PDF_PAGES) {
    throw new Error(
      `ไฟล์ PDF แบบสแกนมี ${pageCount} หน้า (รองรับสูงสุด ${MAX_SCANNED_PDF_PAGES} หน้าต่อครั้ง) กรุณาแบ่งไฟล์ย่อยก่อนนำเข้า`
    );
  }

  const pageImages = [];
  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    pageImages.push(await renderPdfPageToImage(pdfDoc, pageNum, pageCount, { onProgress, signal }));
  }

  return pageImages;
}

/**
 * Extract selectable text from a PDF ArrayBuffer, or render pages as images if it is scanned.
 * When `onScannedChunk` is provided, scanned PDF pages are rendered and yielded in 2-page chunks
 * so memory stays bounded.
 */
export async function extractTextFromPdfBuffer(
  arrayBuffer,
  { onProgress, signal, onScannedDetected, onScannedChunk } = {}
) {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
    isEvalSupported: false,
  });

  const onAbort = () => {
    try {
      loadingTask.destroy();
    } catch {
      // ignore destroy errors on abort
    }
  };

  if (signal) {
    if (signal.aborted) {
      onAbort();
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onAbort, { once: true });
  }

  let pdfDoc = null;
  try {
    pdfDoc = await loadingTask.promise;
    const pageCount = pdfDoc.numPages;
    const allParagraphs = [];

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (typeof onProgress === 'function') {
        onProgress({
          percent: Math.round(2 + (pageNum / pageCount) * 4),
          message: `กำลังอ่านข้อความจากไฟล์ PDF (${pageNum}/${pageCount})...`,
          detail: `${pageNum} / ${pageCount} หน้า`,
        });
      }
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      const pageParagraphs = reconstructParagraphsFromPdfItems(content.items || []);
      allParagraphs.push(...pageParagraphs);
    }

    const meaningfulChars = allParagraphs
      .map((p) => (p.text.match(/[ก-๛A-Za-z0-9]/g) || []).length)
      .reduce((a, b) => a + b, 0);

    if (meaningfulChars >= 20 && meaningfulChars >= pageCount * 8) {
      return { mode: 'text', pageCount, paragraphs: allParagraphs };
    }

    if (pageCount > MAX_SCANNED_PDF_PAGES) {
      throw new Error(
        `ไฟล์ PDF แบบสแกนมี ${pageCount} หน้า (รองรับสูงสุด ${MAX_SCANNED_PDF_PAGES} หน้าต่อครั้ง) กรุณาแบ่งไฟล์ย่อยก่อนนำเข้า`
      );
    }

    if (typeof onScannedDetected === 'function') {
      await onScannedDetected(pageCount);
    }

    if (typeof onScannedChunk === 'function') {
      for (let startPage = 1; startPage <= pageCount; startPage += PDF_OCR_CHUNK_PAGES) {
        const endPage = Math.min(startPage + PDF_OCR_CHUNK_PAGES - 1, pageCount);
        const chunkImages = [];
        for (let pageNum = startPage; pageNum <= endPage; pageNum++) {
          chunkImages.push(
            await renderPdfPageToImage(pdfDoc, pageNum, pageCount, { onProgress, signal })
          );
        }
        await onScannedChunk(chunkImages, { startPage, endPage, pageCount });
      }
      return { mode: 'scanned', pageCount, pageImages: [], streamed: true };
    }

    const pageImages = await renderPdfPagesToImages(pdfDoc, { onProgress, signal });
    return { mode: 'scanned', pageCount, pageImages };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await pdfDoc?.destroy();
  }
}

/**
 * Read an image File and resize if needed so it fits cleanly within OCR limits.
 * @param {File} file
 * @param {{ signal?: AbortSignal } | AbortSignal} [options]
 * @returns {Promise<{ mimeType: string, base64: string }>}
 */
export async function prepareImageForOcr(file, options = {}) {
  const signal =
    typeof AbortSignal !== 'undefined' && options instanceof AbortSignal
      ? options
      : options?.signal;

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      const onAbort = () => {
        el.onload = null;
        el.onerror = null;
        el.src = '';
        reject(new DOMException('Aborted', 'AbortError'));
      };
      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }
      el.onload = () => {
        signal?.removeEventListener('abort', onAbort);
        resolve(el);
      };
      el.onerror = () => {
        signal?.removeEventListener('abort', onAbort);
        reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้'));
      };
      el.src = url;
    });

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const maxSide = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height) || 1;
    const ratio = maxSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / maxSide : 1;
    const width = Math.max(1, Math.round((img.naturalWidth || img.width) * ratio));
    const height = Math.max(1, Math.round((img.naturalHeight || img.height) * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('ไม่สามารถสร้าง Canvas 2D Context สำหรับเตรียมรูปภาพได้');
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      const base64 = dataUrl.split(',')[1] || '';
      return { mimeType: 'image/jpeg', base64 };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Normalize a .docx, .pdf, or image File into a .docx input ready for `analyzeDocx`.
 */
export async function ingestDocumentAsDocx(file, options = {}) {
  const kind = detectInputKind(file);
  if (kind === 'docx') {
    return {
      kind: 'docx',
      docxInput: file,
      fileName: file.name,
      originalFileName: file.name,
      ocrUsed: false,
      pageCount: null,
    };
  }

  if (kind === 'unsupported') {
    throw new Error('รองรับเฉพาะไฟล์ .docx, .pdf หรือรูปภาพ (.png, .jpg, .webp)');
  }

  const {
    apiKey = '',
    openRouterApiKey = '',
    analysisMode = 'full_ai',
    model = 'gemini-4-hydrogen',
    onProgress,
    signal,
  } = options;

  const hasAiKey = Boolean((apiKey && apiKey.trim()) || (openRouterApiKey && openRouterApiKey.trim()));

  if (kind === 'pdf') {
    if (typeof file?.size === 'number' && file.size > MAX_FILE_BYTES) {
      throw new Error('ไฟล์ PDF มีขนาดใหญ่เกิน 50 MB กรุณาแบ่งหรือบีบอัดไฟล์ก่อนนำเข้า');
    }

    const buffer = await file.arrayBuffer();
    const ocrParagraphs = [];
    const extracted = await extractTextFromPdfBuffer(buffer, {
      onProgress,
      signal,
      onScannedDetected: () => {
        if (analysisMode === 'local_only' || !hasAiKey) {
          throw new Error(
            'ไฟล์ PDF นี้เป็นเอกสารสแกน/รูปภาพ (ไม่มีข้อความที่คัดลอกได้) กรุณากรอก Gemini หรือ OpenRouter API Key และใช้โหมด AI เพื่อถอดข้อความ (OCR)'
          );
        }
      },
      onScannedChunk: async (chunkImages, { startPage, endPage, pageCount }) => {
        if (typeof onProgress === 'function') {
          const pageLabel = startPage === endPage ? `หน้า ${startPage}` : `หน้า ${startPage}–${endPage}`;
          onProgress({
            percent: Math.round(5 + ((startPage - 1) / pageCount) * 10),
            message: `กำลังถอดข้อความด้วย AI OCR (${pageLabel} / ${pageCount})...`,
            detail: `${chunkImages.length} ภาพ`,
          });
        }
        const chunkParagraphs = await ocrImagesWithAi(chunkImages, {
          apiKey,
          openRouterApiKey,
          model,
          signal,
        });
        ocrParagraphs.push(...chunkParagraphs);
      },
    });

    if (extracted.mode === 'text') {
      const docxBuffer = buildDocxFromParagraphs(extracted.paragraphs);
      return {
        kind: 'pdf',
        docxInput: docxBuffer,
        fileName: replaceFileExtension(file.name, '.docx'),
        originalFileName: file.name,
        ocrUsed: false,
        pageCount: extracted.pageCount,
      };
    }

    if (ocrParagraphs.length === 0) {
      throw new Error('ไม่พบข้อความที่อ่านได้จากไฟล์ PDF สแกนนี้');
    }

    const docxBuffer = buildDocxFromParagraphs(ocrParagraphs);
    return {
      kind: 'pdf',
      docxInput: docxBuffer,
      fileName: replaceFileExtension(file.name, '.docx'),
      originalFileName: file.name,
      ocrUsed: true,
      pageCount: extracted.pageCount,
    };
  }

  // kind === 'image'
  if (typeof file?.size === 'number' && file.size > MAX_FILE_BYTES) {
    throw new Error('ไฟล์รูปภาพมีขนาดใหญ่เกิน 50 MB กรุณาบีบอัดไฟล์ก่อนนำเข้า');
  }

  if (analysisMode === 'local_only' || !hasAiKey) {
    throw new Error(
      'การตรวจเอกสารจากรูปภาพ (OCR) ต้องใช้ Gemini API Key หรือ OpenRouter API Key (กรุณาเปลี่ยนจากโหมด Offline เป็นโหมด AI)'
    );
  }

  if (typeof onProgress === 'function') {
    onProgress({
      percent: 4,
      message: 'กำลังเตรียมรูปภาพสำหรับถอดข้อความด้วย AI OCR...',
      detail: file.name,
    });
  }

  const imagePayload = await prepareImageForOcr(file, { signal });
  const ocrParagraphs = await ocrImagesWithAi([imagePayload], {
    apiKey,
    openRouterApiKey,
    model,
    onProgress,
    signal,
  });

  if (ocrParagraphs.length === 0) {
    throw new Error('ไม่พบข้อความที่อ่านได้จากรูปภาพนี้');
  }

  const docxBuffer = buildDocxFromParagraphs(ocrParagraphs);
  return {
    kind: 'image',
    docxInput: docxBuffer,
    fileName: replaceFileExtension(file.name, '.docx'),
    originalFileName: file.name,
    ocrUsed: true,
    pageCount: 1,
  };
}
