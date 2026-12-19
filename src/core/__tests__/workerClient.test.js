import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';

function makeSampleDocx() {
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types/>'),
    'word/document.xml': strToU8(
      '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>ทดสอบ</w:t></w:r></w:p></w:body></w:document>'
    ),
  });
}

describe('workerClient', () => {
  const originalWorker = globalThis.Worker;
  const originalWindow = globalThis.window;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    globalThis.window = {};
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.Worker = originalWorker;
    globalThis.window = originalWindow;
    vi.restoreAllMocks();
  });

  it('uses handshake timeout on uninitialized worker and does NOT permanently disable worker on timeout', async () => {
    let workerConstructCount = 0;
    let mode = 'hang';

    class MockWorker {
      constructor() {
        workerConstructCount += 1;
        this.onmessage = null;
        this.onerror = null;
        this.onmessageerror = null;
      }
      postMessage(msg) {
        if (mode === 'respond') {
          queueMicrotask(() => {
            this.onmessage?.({
              data: {
                id: msg.id,
                ok: true,
                result: { xmlParts: { 'word/document.xml': '<w:document/>' }, entryStats: { totalEntries: 1, mediaCount: 0, mediaCompressedBytes: 0 } },
              },
            });
          });
        }
      }
      terminate() {}
    }

    globalThis.Worker = MockWorker;
    const { extractXmlInWorker, WORKER_HANDSHAKE_TIMEOUT_MS } = await import('../workerClient.js');

    const docx = makeSampleDocx();
    const firstPromise = extractXmlInWorker(docx);
    await vi.advanceTimersByTimeAsync(WORKER_HANDSHAKE_TIMEOUT_MS);
    const firstResult = await firstPromise;
    expect(firstResult.xmlParts['word/document.xml']).toContain('ทดสอบ');
    expect(workerConstructCount).toBe(1);

    // Second call should still try creating a new Worker instead of being permanently disabled
    mode = 'respond';
    const secondPromise = extractXmlInWorker(docx);
    await vi.advanceTimersByTimeAsync(0);
    const secondResult = await secondPromise;
    expect(workerConstructCount).toBe(2);
    expect(secondResult.xmlParts['word/document.xml']).toBe('<w:document/>');
  });

  it('uses WORKER_EXECUTION_TIMEOUT_MS (120000ms) after worker has initialized', async () => {
    let callCount = 0;
    class MockWorker {
      constructor() {
        this.onmessage = null;
        this.onerror = null;
        this.onmessageerror = null;
      }
      postMessage(msg) {
        callCount += 1;
        if (callCount === 1) {
          queueMicrotask(() => {
            this.onmessage?.({
              data: {
                id: msg.id,
                ok: true,
                result: { suggestions: [{ id: 'from-worker' }], segmentationStats: {}, lessonPlanAudit: null },
              },
            });
          });
        }
        // Second call intentionally hangs to test 120s execution timeout
      }
      terminate() {}
    }

    globalThis.Worker = MockWorker;
    const {
      runLocalAnalysisInWorker,
      WORKER_HANDSHAKE_TIMEOUT_MS,
      WORKER_EXECUTION_TIMEOUT_MS,
    } = await import('../workerClient.js');

    expect(WORKER_EXECUTION_TIMEOUT_MS).toBe(120000);

    // 1st call initializes worker
    const first = runLocalAnalysisInWorker({ paragraphs: [] });
    await vi.advanceTimersByTimeAsync(0);
    expect((await first).suggestions).toEqual([{ id: 'from-worker' }]);

    // 2nd call should NOT time out at WORKER_HANDSHAKE_TIMEOUT_MS (10s)
    let settled = false;
    const second = runLocalAnalysisInWorker({ paragraphs: [] }).then((res) => {
      settled = true;
      return res;
    });

    await vi.advanceTimersByTimeAsync(WORKER_HANDSHAKE_TIMEOUT_MS + 5000);
    expect(settled).toBe(false);

    // Advancing past WORKER_EXECUTION_TIMEOUT_MS triggers timeout and falls back cleanly
    await vi.advanceTimersByTimeAsync(WORKER_EXECUTION_TIMEOUT_MS);
    const secondRes = await second;
    expect(settled).toBe(true);
    expect(secondRes.suggestions).toEqual([]);
  });

  it('permanently sets workerFailed = true on transport/init error', async () => {
    let workerConstructCount = 0;
    class FailingWorker {
      constructor() {
        workerConstructCount += 1;
        this.onmessage = null;
        this.onerror = null;
        this.onmessageerror = null;
      }
      postMessage() {
        queueMicrotask(() => {
          this.onerror?.(new Event('error'));
        });
      }
      terminate() {}
    }

    globalThis.Worker = FailingWorker;
    const { extractXmlInWorker } = await import('../workerClient.js');
    const docx = makeSampleDocx();

    const r1 = extractXmlInWorker(docx);
    await vi.advanceTimersByTimeAsync(0);
    expect((await r1).xmlParts['word/document.xml']).toContain('ทดสอบ');
    expect(workerConstructCount).toBe(1);

    // Subsequent call should go straight to fallback without spawning another Worker
    const r2 = await extractXmlInWorker(docx);
    expect(r2.xmlParts['word/document.xml']).toContain('ทดสอบ');
    expect(workerConstructCount).toBe(1);
  });
});
