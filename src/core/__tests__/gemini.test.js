import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ocrImagesWithAi,
  parseJsonResponse,
  parseOcrJsonResponse,
  proofreadBatchWithGemini,
} from '../gemini.js';

describe('gemini', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('parses markdown-fenced JSON and recovers complete items from truncated JSON arrays', () => {
    const fenced = '```json\n[{"id":"p0","original":"ดิจิตอล","replacement":"ดิจิทัล","category":"spelling","reason":"คำทับศัพท์"}]\n```';
    expect(parseJsonResponse(fenced)).toHaveLength(1);

    const truncated =
      '[{"id":"p0","original":"ดิจิตอล","replacement":"ดิจิทัล","category":"spelling","reason":"คำทับศัพท์"},' +
      '{"id":"p1","original":"นํ้า","replacement":"น้ำ","category":"spelling","reason":"อักขระซ้อน"},' +
      '{"id":"p2","original":"เเบบ';
    const recovered = parseJsonResponse(truncated);
    expect(recovered).toHaveLength(2);
    expect(recovered[0].id).toBe('p0');
    expect(recovered[1].id).toBe('p1');
  });

  it('recovers complete OCR paragraphs from truncated OCR JSON arrays', () => {
    const truncatedOcr =
      '[{"text":"บทที่ 1 บทนำ","headingLevel":1},' +
      '{"text":"เนื้อหาส่วนแรก","headingLevel":99},' +
      '{"text":"กำลังถูกตัด';
    const recovered = parseOcrJsonResponse(truncatedOcr);
    expect(recovered).toEqual([
      { text: 'บทที่ 1 บทนำ', headingLevel: 1 },
      { text: 'เนื้อหาส่วนแรก', headingLevel: 0 },
    ]);
  });

  it('falls back by stripping thinkingConfig on HTTP 400 in proofreadBatchWithGemini', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('bad thinkingConfig', { status: 400 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify([
                        {
                          id: 'p0',
                          original: 'ดิจิตอล',
                          replacement: 'ดิจิทัล',
                          category: 'spelling',
                          reason: 'คำทับศัพท์',
                        },
                      ]),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const res = await proofreadBatchWithGemini({
      apiKey: 'test-key',
      model: 'gemini-4-neon',
      thinkingLevel: 'medium',
      systemPrompt: 'sys',
      paragraphs: [{ id: 'p0', text: 'ระบบดิจิตอล' }],
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    const secondBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(firstBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'medium' });
    expect(secondBody.generationConfig.thinkingConfig).toBeUndefined();
    expect(res.results).toHaveLength(1);
    expect(res.results[0].replacement).toBe('ดิจิทัล');
  });

  it('falls back by stripping thinkingConfig on HTTP 400 in ocrImagesWithAi (callGeminiVisionOcr)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('unsupported thinkingConfig', { status: 400 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify([{ text: 'ข้อความจากภาพ', headingLevel: 0 }]) }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const paragraphs = await ocrImagesWithAi([{ mimeType: 'image/jpeg', base64: 'AAAA' }], {
      apiKey: 'test-key',
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'low',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    const secondBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(firstBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(secondBody.generationConfig.thinkingConfig).toBeUndefined();
    expect(paragraphs).toEqual([{ text: 'ข้อความจากภาพ', headingLevel: 0 }]);
  });

  it('clamps Retry-After floor to at least 500ms on 429', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('rate limited', {
          status: 429,
          headers: { 'Retry-After': '0' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '[]' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    await proofreadBatchWithGemini({
      apiKey: 'test-key',
      model: 'gemini-4-hydrogen',
      thinkingLevel: '',
      systemPrompt: 'sys',
      paragraphs: [{ id: 'p0', text: 'ทดสอบ' }],
    });

    const sleepDelays = setTimeoutSpy.mock.calls
      .map((call) => call[1])
      .filter((ms) => typeof ms === 'number' && ms < 10000);
    expect(sleepDelays.some((ms) => ms >= 500 && ms < 1000)).toBe(true);
  });

  it('combines 60s request timeout with caller signal and aborts immediately on caller abort', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn((_url, init) => {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const promise = proofreadBatchWithGemini({
      apiKey: 'test-key',
      model: 'gemini-4-hydrogen',
      thinkingLevel: '',
      systemPrompt: 'sys',
      paragraphs: [{ id: 'p0', text: 'ทดสอบ' }],
      signal: controller.signal,
    });

    controller.abort();
    await expect(promise).rejects.toThrow(/Aborted/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
