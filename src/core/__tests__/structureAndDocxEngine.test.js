import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  W_NS,
  analyzeDocumentStructure,
  applyStructureTransformations,
  coalesceParagraphRuns,
  estimateThaiTextWidthTwips,
  extractStylesMap,
  getParagraphText,
  parseXmlStrict,
} from '../structureEngine.js';
import { analyzeDocx, exportDocx } from '../docxEngine.js';

function buildRichTestDocx() {
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    <w:p>
      <w:r><w:rPr><w:b/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr><w:t>บทที่ 1 บทนำ</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t xml:space="preserve">การพัฒนาระบบ</w:t></w:r>
      <w:r><w:t xml:space="preserve">ดิจิตอลและนํ้าป่ีนี้ดีๆมาก</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>คำหน้าแท็บ</w:t><w:tab/><w:t>คำหลังแท็บ</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>เยี่ยมชม </w:t></w:r>
      <w:hyperlink r:id="rId1"><w:r><w:t>เเบบฟอร์ม</w:t></w:r></w:hyperlink>
    </w:p>
    <w:tbl>
      <w:tr><w:tc><w:p><w:r><w:t>หัวตาราง</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>ข้อมูล</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
    <w:sectPr><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
</w:styles>`;

  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>เอกสารดิจิตอล</w:t></w:r></w:p>
</w:hdr>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com" TargetMode="External"/>
</Relationships>`;

  const ctXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  return zipSync({
    '[Content_Types].xml': strToU8(ctXml),
    'word/_rels/document.xml.rels': strToU8(relsXml),
    'word/styles.xml': strToU8(stylesXml),
    'word/header1.xml': strToU8(headerXml),
    'word/document.xml': strToU8(documentXml),
  }).buffer;
}

describe('structureEngine & docxEngine end-to-end', () => {
  it('coalesces adjacent identical runs and preserves tab boundaries', () => {
    const doc = parseXmlStrict(
      `<w:document xmlns:w="${W_NS}"><w:body><w:p><w:r><w:t>สวัส</w:t></w:r><w:r><w:t>ดี</w:t></w:r><w:r><w:tab/><w:t>ครับ</w:t></w:r></w:p></w:body></w:document>`
    );
    const p = doc.getElementsByTagNameNS(W_NS, 'p')[0];
    coalesceParagraphRuns(p);
    expect(p.getElementsByTagNameNS(W_NS, 'r').length).toBe(2);
    expect(getParagraphText(p)).toBe('สวัสดี\tครับ');
  });

  it('detects pseudo-headings and missing table headers, then applies structural transforms', () => {
    const buf = buildRichTestDocx();
    const unzipped = unzipSync(new Uint8Array(buf));
    const doc = parseXmlStrict(strFromU8(unzipped['word/document.xml']));
    const stylesDoc = parseXmlStrict(strFromU8(unzipped['word/styles.xml']));
    const stylesMap = extractStylesMap(strFromU8(unzipped['word/styles.xml']));

    const partDocs = new Map([
      ['word/document.xml', doc],
      ['word/header1.xml', parseXmlStrict(strFromU8(unzipped['word/header1.xml']))],
    ]);

    const report = analyzeDocumentStructure(partDocs, stylesMap);
    expect(report.diagnostics.pseudoHeadingsCount).toBe(1);
    expect(report.diagnostics.tablesMissingHeaderCount).toBe(1);
    expect(report.diagnostics.headerFooterPartsCount).toBe(1);

    applyStructureTransformations(
      doc,
      'word/document.xml',
      {
        coalesceRuns: true,
        fixThaiWordWrap: true,
        injectSmartZwsp: true,
        applyThaiDistribute: true,
        protectHeadingsAndTables: true,
        promotePseudoHeadings: true,
        layoutProfile: 'official_sarabun',
      },
      [],
      stylesMap,
      stylesDoc
    );

    const outXml = new XMLSerializer().serializeToString(doc);
    expect(outXml).toContain('Heading1');
    expect(outXml).toContain('keepNext');
    expect(outXml).toContain('tblHeader');
    expect(outXml).toContain('cantSplit');
    expect(outXml).toContain('thaiDistribute');
    expect(outXml).toContain('TH Sarabun New');
    expect(outXml).toContain('w:left="1701"');
  });

  it('runs local_only analysis across document + header and exports valid Track Changes OOXML', async () => {
    const buf = buildRichTestDocx();
    const analysis = await analyzeDocx(buf, {
      fileName: 'rich_sample.docx',
      analysisMode: 'local_only',
      enableRuleEngine: true,
      enableConsistencyCheck: true,
    });

    expect(analysis.totalParagraphs).toBeGreaterThanOrEqual(5);
    expect(analysis.segmentationStats.totalThaiWords).toBeGreaterThan(0);

    const originals = analysis.suggestions.map((s) => s.original);
    expect(originals).toContain('ดิจิตอล');
    expect(originals).toContain('นํ้า');
    expect(originals).toContain('ป่ี');
    expect(originals.some((o) => o.startsWith('เเบบ'))).toBe(true);

    // Also verifies header1.xml suggestion was collected
    expect(analysis.suggestions.some((s) => s.partPath === 'word/header1.xml')).toBe(true);

    const exported = await exportDocx(analysis, analysis.suggestions, {
      mode: 'trackChanges',
      structureOptions: {
        coalesceRuns: true,
        fixThaiWordWrap: true,
        protectHeadingsAndTables: true,
        promotePseudoHeadings: true,
        layoutProfile: 'official_sarabun',
      },
    });

    expect(exported.appliedCount).toBeGreaterThanOrEqual(4);
    expect(exported.fileName).toBe('rich_sample_proofread_tracked.docx');

    const outBuf = new Uint8Array(await exported.blob.arrayBuffer());
    const outFiles = unzipSync(outBuf);
    const outDocXml = strFromU8(outFiles['word/document.xml']);
    const outHeaderXml = strFromU8(outFiles['word/header1.xml']);
    const outCommentsXml = strFromU8(outFiles['word/comments.xml']);

    expect(outDocXml).toContain('<w:del');
    expect(outDocXml).toContain('<w:ins');
    expect(outDocXml).toContain('commentRangeStart');
    expect(outHeaderXml).toContain('ดิจิทัล');
    expect(outCommentsXml).toContain('Thai Docx Proofreader Pro');
  });

  it('preserves <w:tab/> runs intact during mixed-run edits and skips thaiDistribute on tabbed/roster lines', async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>๑.๑ นางสาวสิริลักษณ์ พรสุวรรณ์</w:t><w:tab/><w:t>ผู้อำนวยการสถานศึกษา</w:t><w:tab/><w:t>ระบบดิจิตอล</w:t></w:r></w:p>
    <w:p><w:r><w:t>ข้อความบรรยายทั่วไปที่ต้องการจัดชิดขอบแบบไทยอย่างสวยงามและถูกต้อง</w:t></w:r></w:p>
    <w:sectPr><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`;
    const ctXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const buf = zipSync({
      '[Content_Types].xml': strToU8(ctXml),
      'word/document.xml': strToU8(docXml),
    }).buffer;

    const analysis = await analyzeDocx(buf, {
      fileName: 'tab_order.docx',
      analysisMode: 'local_only',
      enableRuleEngine: true,
      enableConsistencyCheck: true,
    });
    expect(analysis.suggestions.map((s) => s.original)).toEqual(['ดิจิตอล']);

    const exported = await exportDocx(analysis, analysis.suggestions, {
      mode: 'trackChanges',
      structureOptions: {
        coalesceRuns: true,
        fixThaiWordWrap: true,
        applyThaiDistribute: true,
        protectHeadingsAndTables: true,
      },
    });
    const outFiles = unzipSync(new Uint8Array(await exported.blob.arrayBuffer()));
    const outDoc = parseXmlStrict(strFromU8(outFiles['word/document.xml']));
    const pNodes = Array.from(outDoc.getElementsByTagNameNS(W_NS, 'p'));

    // Both <w:tab/> elements in paragraph 0 must remain intact outside <w:del>
    expect(pNodes[0].getElementsByTagNameNS(W_NS, 'tab').length).toBe(2);
    expect(pNodes[0].getElementsByTagNameNS(W_NS, 'jc').length).toBe(0);
    // Prose paragraph 1 should receive thaiDistribute
    expect(pNodes[1].getElementsByTagNameNS(W_NS, 'jc').length).toBe(1);
  });

  it('auto-aligns misaligned roster blocks (2.1.2-2.1.7) with uniform <w:tabs> stops and exact 1 tab per column', async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:ind w:left="720"/></w:pPr><w:r><w:t>๒.๑.๒ นายกรกฎ รัตนะโช</w:t><w:tab/><w:tab/><w:t>ครู</w:t><w:tab/><w:t>กรรมการ</w:t></w:r></w:p>
    <w:p><w:pPr><w:ind w:left="720"/></w:pPr><w:r><w:t>๒.๑.๓ นายสัญชัย แสนโคก</w:t><w:tab/><w:tab/><w:t>ครู</w:t><w:tab/><w:t>กรรมการ</w:t></w:r></w:p>
    <w:p><w:pPr><w:ind w:left="720"/></w:pPr><w:r><w:t xml:space="preserve"> ๒.๑.๔ นางสาวพรทิพย์ ใจอ่อน</w:t><w:tab/><w:tab/><w:t>ครูช่วยสอน</w:t><w:tab/><w:t>กรรมการ</w:t></w:r></w:p>
    <w:p><w:pPr><w:ind w:left="720"/></w:pPr><w:r><w:t>๒.๑.๕ นางสาวอรพินท์ สีลาโคตร ครูช่วยสอน</w:t><w:tab/><w:t>กรรมการ</w:t></w:r></w:p>
    <w:p><w:pPr><w:ind w:left="720"/></w:pPr><w:r><w:t>๒.๑.๖ นายวัฒนา มีศิลป์</w:t><w:tab/><w:t>ครู</w:t><w:tab/><w:t>กรรมการ</w:t></w:r></w:p>
    <w:p><w:pPr><w:ind w:left="720"/></w:pPr><w:r><w:t>๒.๑.๗ นางสาวจันทร์เพ็ญ พันธ์โพธิ์</w:t><w:tab/><w:t>ครู</w:t><w:tab/><w:t>กรรมการและเลขานุการ</w:t></w:r></w:p>
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1134" w:bottom="1134" w:left="1701"/></w:sectPr>
  </w:body>
</w:document>`;
    const ctXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const buf = zipSync({
      '[Content_Types].xml': strToU8(ctXml),
      'word/document.xml': strToU8(docXml),
    }).buffer;

    const analysis = await analyzeDocx(buf, {
      fileName: 'roster_align.docx',
      analysisMode: 'local_only',
      enableRuleEngine: true,
      enableConsistencyCheck: true,
    });

    // Diagnostics should flag 1 misaligned tab block, and 0 edits should be proposed on person names
    expect(analysis.structureReport.diagnostics.misalignedTabBlocksCount).toBe(1);
    expect(analysis.suggestions).toHaveLength(0);

    const exported = await exportDocx(analysis, analysis.suggestions, {
      mode: 'trackChanges',
      structureOptions: {
        coalesceRuns: true,
        fixThaiWordWrap: true,
        alignTabColumns: true,
      },
    });

    const outFiles = unzipSync(new Uint8Array(await exported.blob.arrayBuffer()));
    const outDoc = parseXmlStrict(strFromU8(outFiles['word/document.xml']));
    const pNodes = Array.from(outDoc.getElementsByTagNameNS(W_NS, 'p'));

    expect(pNodes).toHaveLength(6);

    const tabStopSignatures = new Set();
    const expectedLongestCol0End = 720 + estimateThaiTextWidthTwips('๒.๑.๗ นางสาวจันทร์เพ็ญ พันธ์โพธิ์', 32);
    const expectedRoleWidth = estimateThaiTextWidthTwips('ครูช่วยสอน', 32);

    for (const p of pNodes) {
      // Every row has exact single <w:tab/> between col0->col1 and col1->col2 (2 tabs total)
      expect(getParagraphText(p).startsWith(' ')).toBe(false);
      expect(getParagraphText(p).split('\t')).toHaveLength(3);

      const tabsEl = p.getElementsByTagNameNS(W_NS, 'tabs')[0];
      expect(tabsEl).toBeTruthy();
      const tabStops = Array.from(tabsEl.getElementsByTagNameNS(W_NS, 'tab')).map((el) =>
        Number.parseInt(el.getAttributeNS(W_NS, 'pos') || el.getAttribute('w:pos'), 10)
      );
      expect(tabStops).toHaveLength(2);
      expect(tabStops[0]).toBeGreaterThan(expectedLongestCol0End);
      expect(tabStops[1]).toBeGreaterThan(tabStops[0] + expectedRoleWidth);
      tabStopSignatures.add(tabStops.join(','));
    }

    // All 6 rows share the exact same tab stops
    expect(tabStopSignatures.size).toBe(1);
  });
});
