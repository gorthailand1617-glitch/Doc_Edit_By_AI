import { describe, expect, it } from 'vitest';
import {
  detectThaiUnicodeIssues,
  extractPersonNames,
  findProtectedSpans,
  insertSmartThaiWordBreaks,
  normalizeThaiText,
  parseGlossary,
  sanitizeGlossaryTerm,
  segmentThaiText,
} from '../thaiSegmenter.js';

describe('thaiSegmenter & Unicode Normalizer', () => {
  it('sanitizes glossary terms and caps list size', () => {
    expect(sanitizeGlossaryTerm('### ชื่อโครงการ\nพิเศษ\tมาก')).toBe('ชื่อโครงการ พิเศษ มาก');
    const list = parseGlossary('กขค, ### งจฉ\nกขค\n  ');
    expect(list).toEqual(['กขค', 'งจฉ']);
  });

  it('detects WTT 2.0 swapped tone/vowel, decomposed Sara Am, double Sara E, and invisible chars', () => {
    const sample = 'นํ้าป่ีนี้เเบบทดสอบ\u00AD';
    const issues = detectThaiUnicodeIssues(sample);
    const originals = issues.map((i) => i.original);
    expect(originals).toContain('นํ้า');
    expect(originals).toContain('ป่ี');
    expect(originals).toContain('เเบบท');
    expect(originals).toContain('\u00AD');

    expect(normalizeThaiText('นํ้าป่ีนี้เเบบ\u00AD')).toBe('น้ำปี่นี้แบบ');
  });

  it('protects glossary terms, URLs, and Thai abbreviations from segmentation splits', () => {
    const text = 'โครงการ กขค พ.ศ. 2569 และ https://example.com/a/b';
    const spans = findProtectedSpans(text, ['โครงการ กขค']);
    expect(spans.some((s) => s.text === 'โครงการ กขค' && s.kind === 'glossary')).toBe(true);
    expect(spans.some((s) => s.text === 'พ.ศ.')).toBe(true);
    expect(spans.some((s) => s.text === 'https://example.com/a/b')).toBe(true);

    const seg = segmentThaiText(text, ['โครงการ กขค']);
    expect(seg.thaiWordCount).toBeGreaterThan(0);
    expect(seg.tokens.some((t) => t.text === 'โครงการ กขค' && t.protected)).toBe(true);
  });

  it('inserts smart ZWSP word breaks without breaking inside protected terms or before combining marks', () => {
    const input = 'ระบบตรวจพิสูจน์อักษรภาษาไทย พ.ศ. 2569';
    const broken = insertSmartThaiWordBreaks(input, ['พิสูจน์อักษร']);
    expect(broken).toContain('พิสูจน์อักษร');
    expect(broken).toContain('พ.ศ.');
    // Ensure no ZWSP immediately precedes combining tone/vowel marks or ๆ
    expect(/\u200B[\u0E31\u0E33-\u0E3A\u0E47-\u0E4E\u0E46]/.test(broken)).toBe(false);
  });

  it('extracts Thai person names while ignoring common non-name compound nouns and protects names automatically', () => {
    const rosterText =
      '๑.๑ นางสาวสิริลักษณ์ พรสุวรรณ์ ผู้อำนวยการสถานศึกษา และนายกรัฐมนตรีกับคุณภาพของครูใหญ่';
    const names = extractPersonNames(rosterText);
    expect(names).toHaveLength(1);
    expect(names[0].title).toBe('นางสาว');
    expect(names[0].fullName).toBe('สิริลักษณ์ พรสุวรรณ์');

    const spans = findProtectedSpans('นายสถิตย์ ศรีวัชรกุล และนายสมชาย โอกาศ');
    expect(spans.filter((s) => s.kind === 'person_name').map((s) => s.text)).toEqual([
      'นายสถิตย์ ศรีวัชรกุล',
      'นายสมชาย โอกาศ',
    ]);
  });
});
