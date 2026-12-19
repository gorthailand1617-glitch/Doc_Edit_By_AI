import { describe, expect, it } from 'vitest';
import { prepareParagraphsForAi } from '../docxEngine.js';
import { buildModelChain, OPENROUTER_FREE_MODELS } from '../presets.js';

describe('Token Saver & Free Model Routing', () => {
  it('deduplicates identical boilerplate paragraphs and preserves OPA short lines in token_saver mode', () => {
    const paragraphs = [
      { id: 'p0', text: 'แผนการจัดการเรียนรู้ที่ 1 เรื่อง การแก้ปัญหาอย่างเป็นขั้นตอน' },
      { id: 'p1', text: 'จุดประสงค์การเรียนรู้' },
      { id: 'p2', text: 'หน้า 1' }, // short boilerplate -> skipped in token_saver
      { id: 'p3', text: 'นักเรียนสามารถอธิบายขั้นตอนการแก้ปัญหาได้อย่างถูกต้องครบถ้วน' },
      // Repeated identical sub-plan boilerplate (e.g. across 130 pages)
      { id: 'p4', text: 'แผนการจัดการเรียนรู้ที่ 1 เรื่อง การแก้ปัญหาอย่างเป็นขั้นตอน' },
      { id: 'p5', text: 'นักเรียนสามารถอธิบายขั้นตอนการแก้ปัญหาได้อย่างถูกต้องครบถ้วน' },
      { id: 'p6', text: 'จุดประสงค์การเรียนรู้' },
    ];

    const res = prepareParagraphsForAi(paragraphs, 'token_saver');

    expect(res.stats.totalParagraphs).toBe(7);
    expect(res.stats.skippedBoilerplate).toBe(1); // 'หน้า 1' skipped, 'จุดประสงค์การเรียนรู้' kept by OPA regex
    expect(res.stats.dedupedSaved).toBe(3); // p4, p5, p6 deduplicated
    expect(res.stats.uniqueSentToAi).toBe(3); // p0, p1, p3
    expect(res.duplicateMap.get('p0')).toEqual(['p4']);
    expect(res.duplicateMap.get('p3')).toEqual(['p5']);
    expect(res.duplicateMap.get('p1')).toEqual(['p6']);
  });

  it('keeps short lines in full_ai mode while still deduplicating exact duplicates', () => {
    const paragraphs = [
      { id: 'p0', text: 'หน้า 1' },
      { id: 'p1', text: 'หน้า 1' },
    ];
    const res = prepareParagraphsForAi(paragraphs, 'full_ai');
    expect(res.stats.skippedBoilerplate).toBe(0);
    expect(res.stats.dedupedSaved).toBe(1);
    expect(res.stats.uniqueSentToAi).toBe(1);
  });

  it('prioritizes OpenRouter :free models ahead of paid fallback models when preferFreeOpenRouter is true', () => {
    const chain = buildModelChain('gemini-4-neon', {
      hasGeminiKey: true,
      hasOpenRouterKey: true,
      preferFreeOpenRouter: true,
    });
    const orEntries = chain.filter((c) => c.provider === 'openrouter');
    expect(orEntries[0].model).toBe(OPENROUTER_FREE_MODELS[0].id);
    expect(orEntries.some((c) => c.model.endsWith(':free') || c.model === 'openrouter/free')).toBe(
      true
    );
  });
});
