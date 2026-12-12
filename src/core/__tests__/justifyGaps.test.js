// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { applyStructureTransformations } from '../structureEngine.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const mk = (jc, text) =>
  new DOMParser().parseFromString(
    `<w:document xmlns:w="${W}"><w:body><w:p><w:pPr>${jc ? `<w:jc w:val="${jc}"/>` : ''}</w:pPr>` +
      `<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p></w:body></w:document>`,
    'application/xml'
  );
const run = (doc, opts) => {
  applyStructureTransformations(doc, 'word/document.xml', opts, [], new Map(), null);
  return new XMLSerializer().serializeToString(doc);
};
const TEXT = 'การจัดการศึกษาในยุคศตวรรษที่\u00A021  ให้ความสำคัญอย่างยิ่งกับการพัฒนาผู้เรียน';

describe('fixJustifyGaps', () => {
  it('inserts ZWSP, cleans NBSP/double spaces, and uses normal justify (both) instead of thaiDistribute', () => {
    const xml = run(mk('thaiDistribute', TEXT), { fixJustifyGaps: true });
    expect(xml).toContain('\u200B');
    expect(xml).not.toContain('\u00A0');
    expect(xml).not.toMatch(/ {2}/);
    expect(xml).toContain('w:val="both"');
    expect(xml).not.toContain('thaiDistribute');
  });

  it('leaves centered paragraphs alone', () => {
    const xml = run(mk('center', TEXT), { fixJustifyGaps: true });
    expect(xml).toContain('w:val="center"');
  });

  it('is off by default (no ZWSP, no jc change)', () => {
    const xml = run(mk('', TEXT), { fixThaiWordWrap: true });
    expect(xml).not.toContain('\u200B');
    expect(xml).not.toContain('w:jc');
  });

  it('stripThaiInnerSpaces removes Thai-Thai spaces only', () => {
    const xml = run(mk('', 'การศึกษา ไทย 21 ปี'), { fixJustifyGaps: true, stripThaiInnerSpaces: true });
    expect(xml.replace(/\u200B/g, '')).toContain('การศึกษาไทย 21 ปี');
  });
});
