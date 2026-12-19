import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_CHECKPOINT_AGE_MS,
  buildDocFingerprint,
  clearCheckpoint,
  getCheckpoint,
  saveCheckpoint,
} from '../checkpointStore.js';

function createMockIndexedDB({ blockOpen = false } = {}) {
  const stores = new Map();

  function getStoreMap(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  }

  return {
    stores,
    open(name) {
      const req = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };

      queueMicrotask(() => {
        if (blockOpen) {
          req.onblocked?.();
          return;
        }

        const db = {
          objectStoreNames: {
            contains: (storeName) => stores.has(storeName),
          },
          createObjectStore: (storeName) => {
            getStoreMap(storeName);
            return {};
          },
          close: vi.fn(),
          transaction: (storeName) => {
            const tx = {
              oncomplete: null,
              onerror: null,
              objectStore: () => ({
                get: (key) => {
                  const getReq = { result: null, onsuccess: null, onerror: null };
                  queueMicrotask(() => {
                    getReq.result = getStoreMap(storeName).get(key);
                    getReq.onsuccess?.();
                  });
                  return getReq;
                },
                put: (value) => {
                  getStoreMap(storeName).set(value.docFingerprint, value);
                  queueMicrotask(() => tx.oncomplete?.());
                },
                delete: (key) => {
                  getStoreMap(storeName).delete(key);
                  queueMicrotask(() => tx.oncomplete?.());
                },
              }),
            };
            return tx;
          },
        };

        req.result = db;
        if (!stores.has('jobs')) {
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });

      return req;
    },
  };
}

describe('checkpointStore', () => {
  const originalIndexedDB = globalThis.indexedDB;

  beforeEach(() => {
    globalThis.indexedDB = createMockIndexedDB();
  });

  afterEach(() => {
    globalThis.indexedDB = originalIndexedDB;
    vi.restoreAllMocks();
  });

  it('builds deterministic fingerprints with backward-compatible defaults and new options', () => {
    const base = buildDocFingerprint({
      fileName: 'report.docx',
      fileSize: 1024,
      lastModified: 1700000000,
      preset: 'official',
      toneStyle: 'human',
    });
    expect(base).toBe('report.docx::1024::1700000000::official::human::::::::1::1');

    const withModel = buildDocFingerprint({
      fileName: 'report.docx',
      fileSize: 1024,
      lastModified: 1700000000,
      preset: 'official',
      toneStyle: 'human',
      model: 'gemini-4-neon',
      thinkingLevel: 'high',
      glossary: [{ wrong: 'กฏ', right: 'กฎ' }],
      enableRuleEngine: false,
      enableConsistencyCheck: true,
    });
    expect(withModel).not.toBe(base);
    expect(withModel).toContain('gemini-4-neon::high::กฏ=>กฎ::0::1');
  });

  it('saves, reads, and clears checkpoints', async () => {
    const fp = buildDocFingerprint({
      fileName: 'a.docx',
      fileSize: 500,
      preset: 'academic',
      toneStyle: 'formal',
    });

    await saveCheckpoint({ docFingerprint: fp, completedBatches: 2, suggestions: [{ id: 'p1' }] });
    const loaded = await getCheckpoint(fp);
    expect(loaded).toMatchObject({
      docFingerprint: fp,
      completedBatches: 2,
      suggestions: [{ id: 'p1' }],
    });

    await clearCheckpoint(fp);
    expect(await getCheckpoint(fp)).toBeNull();
  });

  it('deletes expired checkpoints on read in getCheckpoint()', async () => {
    const fp = 'expired::doc::1';
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await saveCheckpoint({ docFingerprint: fp, completedBatches: 1 });

    nowSpy.mockReturnValue(1_000_000 + MAX_CHECKPOINT_AGE_MS + 1);
    const loaded = await getCheckpoint(fp);
    expect(loaded).toBeNull();

    // Verify it was actually deleted from the underlying store
    expect(globalThis.indexedDB.stores.get('jobs').has(fp)).toBe(false);
  });

  it('handles req.onblocked in openDb() without hanging', async () => {
    globalThis.indexedDB = createMockIndexedDB({ blockOpen: true });
    await expect(getCheckpoint('any-fp')).resolves.toBeNull();
  });
});
