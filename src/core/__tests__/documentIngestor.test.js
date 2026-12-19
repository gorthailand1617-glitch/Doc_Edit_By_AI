import { describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import {
  MAX_FILE_BYTES,
  buildDocxFromParagraphs,
  detectInputKind,
  ingestDocumentAsDocx,
  prepareImageForOcr,
  reconstructParagraphsFromPdfItems,
} from '../documentIngestor.js';
import { analyzeDocx, exportDocx } from '../docxEngine.js';

describe('documentIngestor', () => {
  it('detects docx, pdf, image, and unsupported file kinds', () => {
    expect(detectInputKind({ name: 'report.docx', type: '' })).toBe('docx');
    expect(detectInputKind({ name: 'scan.PDF', type: '' })).toBe('pdf');
    expect(detectInputKind({ name: 'doc', type: 'application/pdf' })).toBe('pdf');
    expect(detectInputKind({ name: 'photo.jpg', type: '' })).toBe('image');
    expect(detectInputKind({ name: 'page.PNG', type: '' })).toBe('image');
    expect(detectInputKind({ name: 'shot.webp', type: '' })).toBe('image');
    expect(detectInputKind({ name: 'blob', type: 'image/png' })).toBe('image');
    expect(detectInputKind({ name: 'archive.zip', type: 'application/zip' })).toBe('unsupported');
    expect(detectInputKind(null)).toBe('unsupported');
  });

  it('builds a valid .docx buffer from paragraphs that works end-to-end with analyzeDocx and exportDocx', async () => {
    const buffer = buildDocxFromParagraphs([
      { text: 'บทที่ 1 บทนำ & ภาพรวม <สำคัญ>', headingLevel: 1 },
      { text: 'การพัฒนาระบบดิจิตอลและนํ้าป่ีนี้ดีๆมาก\x00\x07', headingLevel: 0 },
    ]);

    const unzipped = unzipSync(new Uint8Array(buffer));
    const docXml = strFromU8(unzipped['word/document.xml']);
    expect(docXml).toContain('Heading1');
    expect(docXml).toContain('&amp; ภาพรวม &lt;สำคัญ&gt;');
    expect(docXml).not.toContain('\x00');

    const analysis = await analyzeDocx(buffer, {
      fileName: 'sample.docx',
      analysisMode: 'local_only',
    });

    expect(analysis.totalParagraphs).toBe(2);
    expect(analysis.suggestions.length).toBeGreaterThan(0);

    const exported = await exportDocx(analysis, analysis.suggestions, {
      mode: 'trackChanges',
    });
    expect(exported.appliedCount).toBeGreaterThan(0);
    expect(exported.fileName).toBe('sample_proofread_tracked.docx');
  });

  it('reconstructs Thai and mixed paragraphs from PDF text items', () => {
    const items = [
      { str: 'การพัฒนา', transform: [1, 0, 0, 1, 50, 700], width: 60, height: 14 },
      { str: 'ระบบ', transform: [1, 0, 0, 1, 111, 700], width: 35, height: 14 },
      { str: 'ดิจิทัล', transform: [1, 0, 0, 1, 50, 682], width: 45, height: 14 },
      // Large vertical gap -> new paragraph
      { str: '1. หัวข้อถัดไป', transform: [1, 0, 0, 1, 50, 630], width: 90, height: 14 },
    ];

    const paragraphs = reconstructParagraphsFromPdfItems(items);
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0].text).toBe('การพัฒนาระบบดิจิทัล');
    expect(paragraphs[1].text).toBe('1. หัวข้อถัดไป');
  });

  it('enforces MAX_FILE_BYTES (50 MB) for PDF and image inputs before reading arrayBuffer', async () => {
    const oversizedPdf = new File(['x'], 'huge.pdf', { type: 'application/pdf' });
    Object.defineProperty(oversizedPdf, 'size', { value: MAX_FILE_BYTES + 1 });
    const pdfBufSpy = vi.spyOn(oversizedPdf, 'arrayBuffer');

    await expect(
      ingestDocumentAsDocx(oversizedPdf, { apiKey: 'test-key' })
    ).rejects.toThrow(/50 MB/);
    expect(pdfBufSpy).not.toHaveBeenCalled();

    const oversizedImg = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(oversizedImg, 'size', { value: MAX_FILE_BYTES + 1 });
    const imgBufSpy = vi.spyOn(oversizedImg, 'arrayBuffer');

    await expect(
      ingestDocumentAsDocx(oversizedImg, { apiKey: 'test-key' })
    ).rejects.toThrow(/50 MB/);
    expect(imgBufSpy).not.toHaveBeenCalled();
  });

  it('aborts prepareImageForOcr cleanly when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const imgFile = new File(['fake'], 'photo.png', { type: 'image/png' });

    await expect(
      prepareImageForOcr(imgFile, { signal: controller.signal })
    ).rejects.toThrow(/Aborted/);
  });
});
