import { describe, expect, it } from 'vitest';
import { runDocumentConsistencyAudit, runRuleEngine } from '../rules.js';

describe('rules & consistency engine', () => {
  it('handles Mai Yamok spacing without matching ๆ inside Thai char class and skips double-space collision', () => {
    const paras = [
      { id: 'p0', text: 'ดีๆมาก' },
      { id: 'p1', text: 'ค่อย  ๆ เดิน' },
      { id: 'p2', text: 'คำนี้  มีช่องว่างเกิน' },
    ];
    const results = runRuleEngine(paras);

    const p0 = results.filter((r) => r.id === 'p0');
    expect(p0).toHaveLength(1);
    expect(p0[0].replacement).toBe('ดี ๆ มา');

    const p1 = results.filter((r) => r.id === 'p1');
    expect(p1).toHaveLength(1);
    expect(p1[0].replacement).toBe('ค่อย ๆ เด');

    const p2 = results.filter((r) => r.id === 'p2');
    expect(p2).toHaveLength(1);
    expect(p2[0].original).toBe('  ');
    expect(p2[0].replacement).toBe(' ');
  });

  it('skips protected glossary terms in both rule engine and consistency audit', () => {
    const paras = [
      { id: 'p0', text: 'ระบบดิจิตอลและคลีนิคพิเศษ' },
      { id: 'p1', text: 'ชื่อบริษัท ดิจิตอลแล็บ จำกัด' },
    ];
    const { suggestions, segmentationStats } = runDocumentConsistencyAudit(paras, ['ดิจิตอลแล็บ']);
    expect(segmentationStats.totalThaiWords).toBeGreaterThan(0);

    const p0Sugs = suggestions.filter((s) => s.id === 'p0');
    expect(p0Sugs.map((s) => s.original)).toEqual(['ดิจิตอล', 'คลีนิค']);

    // Protected glossary term 'ดิจิตอลแล็บ' must NOT be modified
    const p1Sugs = suggestions.filter((s) => s.id === 'p1');
    expect(p1Sugs).toHaveLength(0);
  });

  it('preserves tabbed/aligned committee roster lines and protects single-occurrence person names', () => {
    const paras = [
      {
        id: 'p0',
        text: '๑.๑ นางสาวสิริลักษณ์ พรสุวรรณ์\tผู้อำนวยการสถานศึกษา\tประธานกรรมการ',
      },
      {
        id: 'p1',
        text: '๑.๔ นายสถิตย์ ศรีวัชรกุล   ครู   กรรมการ',
      },
      {
        id: 'p2',
        text: 'โดยมี นายสมชาย โอกาศ เป็นผู้ประสานงานระบบดิจิตอล',
      },
    ];
    const ruleResults = runRuleEngine(paras);
    expect(ruleResults).toHaveLength(0);

    const { suggestions } = runDocumentConsistencyAudit(paras);
    // Only 'ดิจิตอล' in prose should be flagged; 'โอกาศ' inside person's surname must NEVER be touched
    expect(suggestions.map((s) => s.original)).toEqual(['ดิจิตอล']);
  });

  it('warns (without auto-accepting) only when the same person name is spelled inconsistently across locations', () => {
    const paras = [
      { id: 'p0', paragraphIndex: 0, text: '๑.๒ นายวสันต์ คำสุข รองผู้อำนวยการ' },
      { id: 'p1', paragraphIndex: 5, text: '๒.๑.๑ นายวสันต์ คำสุข ประธานกรรมการ' },
      { id: 'p2', paragraphIndex: 12, text: '๓.๔ นายวสันต์ คำสุก กรรมการ' },
    ];
    const { suggestions, segmentationStats } = runDocumentConsistencyAudit(paras);
    expect(segmentationStats.inconsistentPersonNamesCount).toBe(1);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].source).toBe('name_consistency');
    expect(suggestions[0].isWarningOnly).toBe(true);
    expect(suggestions[0].accepted).toBe(false);
    expect(suggestions[0].original).toBe('วสันต์ คำสุก');
    expect(suggestions[0].replacement).toBe('วสันต์ คำสุข');
  });
});
