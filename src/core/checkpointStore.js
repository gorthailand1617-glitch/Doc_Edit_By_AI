/**
 * IndexedDB Checkpoint Store for large-document proofreading resume.
 * Stores ONLY non-sensitive batch results & progress metadata (never API keys).
 */

const DB_NAME = 'thai_docx_proofreader_checkpoints_v1';
const DB_VERSION = 1;
const STORE_NAME = 'jobs';
export const MAX_CHECKPOINT_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'docFingerprint' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

function normalizeGlossaryForFingerprint(glossary) {
  if (!glossary) return '';
  if (typeof glossary === 'string') return glossary.trim();
  if (Array.isArray(glossary)) {
    return glossary
      .map((item) =>
        typeof item === 'string' ? item.trim() : `${item?.wrong || ''}=>${item?.right || ''}`
      )
      .join('|');
  }
  return String(glossary);
}

export function buildDocFingerprint({
  fileName,
  fileSize,
  lastModified = 0,
  preset,
  toneStyle,
  analysisMode = 'full_ai',
  preferFreeOpenRouter = true,
  model = '',
  thinkingLevel = '',
  glossary = '',
  enableRuleEngine = true,
  enableConsistencyCheck = true,
} = {}) {
  const glossaryKey = normalizeGlossaryForFingerprint(glossary);
  const parts = [
    fileName || 'doc',
    fileSize || 0,
    lastModified,
    preset,
    toneStyle,
    model,
    thinkingLevel,
    glossaryKey,
    enableRuleEngine ? '1' : '0',
    enableConsistencyCheck ? '1' : '0',
  ];
  if (analysisMode !== 'full_ai' || !preferFreeOpenRouter) {
    parts.push(`${analysisMode}:${preferFreeOpenRouter ? '1' : '0'}`);
  }
  return parts.join('::');
}

export async function getCheckpoint(docFingerprint) {
  if (!docFingerprint) return null;
  try {
    const db = await openDb();
    const record = await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(docFingerprint);
      req.onsuccess = () => {
        const res = req.result || null;
        db.close();
        resolve(res);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
    if (record && Date.now() - (record.updatedAt || 0) > MAX_CHECKPOINT_AGE_MS) {
      await clearCheckpoint(docFingerprint);
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

export async function saveCheckpoint(record) {
  if (!record?.docFingerprint) return;
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({
        ...record,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore checkpoint storage errors
  }
}

export async function clearCheckpoint(docFingerprint) {
  if (!docFingerprint) return;
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(docFingerprint);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore
  }
}
