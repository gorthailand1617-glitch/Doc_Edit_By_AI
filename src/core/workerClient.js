import { extractDocxXmlParts, repackDocxWithUpdatedXml } from './zipEngine.js';
import { runDocumentConsistencyAudit, runRuleEngine } from './rules.js';
import { analyzeLessonPlanStructure, runLessonPlanRules } from './lessonPlanAnalyzer.js';

let sharedWorker = null;
let workerFailed = false;
let workerInitialized = false;
let nextReqId = 1;
const pendingRequests = new Map();

export const WORKER_HANDSHAKE_TIMEOUT_MS = 10000;
export const WORKER_EXECUTION_TIMEOUT_MS = 120000;

function canUseWebWorker() {
  return !workerFailed && typeof Worker === 'function' && typeof window !== 'undefined';
}

function failAllPendingWithRecoverable(reason, { permanent = false } = {}) {
  if (permanent) {
    workerFailed = true;
  }
  workerInitialized = false;
  for (const [id, entry] of pendingRequests.entries()) {
    clearTimeout(entry.timer);
    pendingRequests.delete(id);
    const err = new Error(reason);
    err.isWorkerTransportError = true;
    entry.reject(err);
  }
  sharedWorker?.terminate();
  sharedWorker = null;
}

function getOrCreateWorker() {
  if (sharedWorker) return sharedWorker;
  sharedWorker = new Worker(new URL('../workers/docxWorker.js', import.meta.url), {
    type: 'module',
  });
  sharedWorker.onmessage = (event) => {
    workerInitialized = true;
    const { id, ok, result, error } = event.data || {};
    const entry = pendingRequests.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pendingRequests.delete(id);
    if (ok) {
      entry.resolve(result);
    } else {
      entry.reject(new Error(error || 'เกิดข้อผิดพลาดในการประมวลผลเบื้องหลัง'));
    }
  };
  sharedWorker.onerror = () => {
    failAllPendingWithRecoverable('WORKER_TRANSPORT_FAILED', { permanent: true });
  };
  sharedWorker.onmessageerror = () => {
    failAllPendingWithRecoverable('WORKER_MESSAGE_FAILED', { permanent: true });
  };
  return sharedWorker;
}

function callWorker(type, payload, transferables = [], signal = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const id = nextReqId++;
    const timeoutMs = workerInitialized
      ? WORKER_EXECUTION_TIMEOUT_MS
      : WORKER_HANDSHAKE_TIMEOUT_MS;
    const timer = setTimeout(() => {
      if (pendingRequests.has(id)) {
        failAllPendingWithRecoverable('WORKER_TIMEOUT', { permanent: false });
      }
    }, timeoutMs);

    const onAbort = () => {
      clearTimeout(timer);
      pendingRequests.delete(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    pendingRequests.set(id, {
      timer,
      resolve: (res) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(res);
      },
      reject: (err) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
    });

    try {
      const worker = getOrCreateWorker();
      worker.postMessage({ id, type, payload }, transferables);
    } catch {
      clearTimeout(timer);
      pendingRequests.delete(id);
      signal?.removeEventListener('abort', onAbort);
      workerFailed = true;
      const transportErr = new Error('WORKER_INIT_FAILED');
      transportErr.isWorkerTransportError = true;
      reject(transportErr);
    }
  });
}

async function runWithWorkerFallback(workerCallFn, directFallbackFn) {
  if (!canUseWebWorker()) {
    return directFallbackFn();
  }
  try {
    return await workerCallFn();
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    if (err?.isWorkerTransportError) {
      return directFallbackFn();
    }
    throw err;
  }
}

/**
 * Extract XML parts from a `.docx` Uint8Array inside Web Worker (with instant in-process fallback).
 * @param {Uint8Array} uint8
 * @param {AbortSignal} [signal]
 */
export async function extractXmlInWorker(uint8, signal) {
  return runWithWorkerFallback(
    () => {
      const copy = new Uint8Array(uint8);
      return callWorker('EXTRACT_XML', { buffer: copy.buffer }, [copy.buffer], signal);
    },
    () => extractDocxXmlParts(uint8)
  );
}

/**
 * Run Thai segmentation, Unicode normalization, Rule Engine & Consistency Audit in Web Worker
 * (with instant in-process fallback).
 */
export async function runLocalAnalysisInWorker(options, signal) {
  const directRun = () => {
    const {
      paragraphs = [],
      glossaryList = [],
      preset = 'official',
      enableRuleEngine = true,
      enableConsistencyCheck = true,
    } = options || {};
    const ruleSuggestions = enableRuleEngine ? runRuleEngine(paragraphs, glossaryList) : [];
    const consistencyResult = runDocumentConsistencyAudit(paragraphs, glossaryList);
    const consistencySuggestions = enableConsistencyCheck ? consistencyResult.suggestions : [];
    const isLessonPlan = preset === 'lesson_plan';
    const lessonPlanSuggestions = isLessonPlan ? runLessonPlanRules(paragraphs) : [];
    const lessonPlanAudit = isLessonPlan ? analyzeLessonPlanStructure(paragraphs) : null;
    return {
      suggestions: [...ruleSuggestions, ...consistencySuggestions, ...lessonPlanSuggestions],
      segmentationStats: consistencyResult.segmentationStats,
      lessonPlanAudit,
    };
  };

  return runWithWorkerFallback(
    () => callWorker('RUN_LOCAL_ANALYSIS', options, [], signal),
    directRun
  );
}

/**
 * Repack `.docx` archive with updated XML parts inside Web Worker (with instant in-process fallback).
 * @param {Uint8Array} uint8
 * @param {Record<string, string>} updatedXmlParts
 * @param {AbortSignal} [signal]
 */
export async function repackDocxInWorker(uint8, updatedXmlParts, signal) {
  return runWithWorkerFallback(
    () => {
      const copy = new Uint8Array(uint8);
      return callWorker(
        'REPACK_DOCX',
        { buffer: copy.buffer, updatedXmlParts },
        [copy.buffer],
        signal
      );
    },
    () => repackDocxWithUpdatedXml(uint8, updatedXmlParts)
  );
}
