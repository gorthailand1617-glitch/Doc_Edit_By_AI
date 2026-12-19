import { CATEGORIES, buildModelChain, buildSystemPrompt, parseGlossary } from './presets.js';
import { proofreadBatchWithGemini } from './gemini.js';
import { detectInputKind, ingestDocumentAsDocx } from './documentIngestor.js';
import { findProtectedSpans, overlapsProtectedSpan } from './thaiSegmenter.js';
import {
  W_NS,
  XML_NS,
  alignTabColumnsInDoc,
  analyzeDocumentStructure,
  applyStructureTransformations,
  cloneRunProperties,
  coalesceParagraphRuns,
  collectParagraphTextEntries,
  createWElement,
  extractStylesMap,
  getParagraphText,
  parseXmlStrict,
  serializeXmlWithDecl,
} from './structureEngine.js';
import {
  extractXmlInWorker,
  repackDocxInWorker,
  runLocalAnalysisInWorker,
} from './workerClient.js';
import {
  buildDocFingerprint,
  clearCheckpoint,
  getCheckpoint,
  saveCheckpoint,
} from './checkpointStore.js';

const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';

const COMMENTS_REL_TYPE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments';
const COMMENTS_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml';

const AUTHOR_NAME = 'Thai Docx Proofreader Pro';
const AUTHOR_INITIALS = 'AI';

const MAX_PARAGRAPHS_PER_BATCH = 35;
const MAX_CHARS_PER_BATCH = 14000;
const BATCH_CONCURRENCY = 3;

function yieldToEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function getPartLabel(partPath) {
  if (partPath === 'word/document.xml') return 'เนื้อหาหลัก';
  if (/header/i.test(partPath)) return 'หัวกระดาษ';
  if (/footer/i.test(partPath)) return 'ท้ายกระดาษ';
  if (/footnotes/i.test(partPath)) return 'เชิงอรรถ';
  if (/endnotes/i.test(partPath)) return 'อ้างอิงท้ายเรื่อง';
  return partPath;
}

function shouldSendParagraphToAi(text) {
  const trimmed = (text || '').trim();
  if (trimmed.length < 3) return false;
  // Skip pure numbers, dates/codes, or punctuation-only lines to save 30-60% AI tokens
  if (/^[\d\s.,:/\-–—()%฿$€£+*#=_]+$/.test(trimmed)) return false;
  return /[ก-๛A-Za-z]/.test(trimmed);
}

const TOKEN_SAVER_IMPORTANT_SHORT_RE =
  /จุดประสงค์|ตัวชี้วัด|เข้าใจ|รู้เรื่อง|ทราบถึง|Rubric|รูบริก|KPA|KSA|PA\s*[๑-๘1-8]/i;

/**
 * Filter and deduplicate paragraphs before batching for AI.
 * In `token_saver` mode, short repetitive table labels/headers are skipped unless they carry
 * pedagogical/objective keywords, and exact duplicate texts across pages (common in 100+ page
 * lesson plans) are sent only once and fanned out back to all matching paragraph IDs.
 */
export function prepareParagraphsForAi(paragraphs, analysisMode = 'full_ai') {
  const duplicateMap = new Map();
  const seenTextToPrimaryId = new Map();
  const uniqueParagraphs = [];
  let aiCandidates = 0;
  let skippedBoilerplate = 0;
  let dedupedSaved = 0;

  for (const para of paragraphs) {
    if (!shouldSendParagraphToAi(para.text)) {
      skippedBoilerplate += 1;
      continue;
    }

    const trimmed = para.text.trim();
    if (
      analysisMode === 'token_saver' &&
      trimmed.length < 24 &&
      !TOKEN_SAVER_IMPORTANT_SHORT_RE.test(trimmed)
    ) {
      skippedBoilerplate += 1;
      continue;
    }

    aiCandidates += 1;
    const dedupKey = trimmed;
    const existingPrimaryId = seenTextToPrimaryId.get(dedupKey);
    if (existingPrimaryId) {
      dedupedSaved += 1;
      if (!duplicateMap.has(existingPrimaryId)) {
        duplicateMap.set(existingPrimaryId, []);
      }
      duplicateMap.get(existingPrimaryId).push(para.id);
      continue;
    }

    seenTextToPrimaryId.set(dedupKey, para.id);
    uniqueParagraphs.push(para);
  }

  return {
    uniqueParagraphs,
    duplicateMap,
    stats: {
      totalParagraphs: paragraphs.length,
      aiCandidates,
      uniqueSentToAi: uniqueParagraphs.length,
      dedupedSaved,
      skippedBoilerplate,
    },
  };
}

/**
 * Group paragraphs into section-aware batches so headings keep contextual continuity
 * and read-only `prevContext` helps AI handle cross-paragraph pronouns/register.
 */
export function buildSectionAwareBatches(paragraphs) {
  const aiCandidates = paragraphs.filter((p) => shouldSendParagraphToAi(p.text));
  const batches = [];
  let current = [];
  let currentChars = 0;
  let lastSection = '';

  for (let i = 0; i < aiCandidates.length; i++) {
    const para = aiCandidates[i];
    const len = para.text.length;
    const sectionChanged =
      current.length >= 6 && para.sectionPath && para.sectionPath !== lastSection;
    const exceedsCount = current.length >= MAX_PARAGRAPHS_PER_BATCH;
    const exceedsChars = current.length > 0 && currentChars + len > MAX_CHARS_PER_BATCH;

    if (exceedsCount || exceedsChars || sectionChanged) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }

    const enriched = {
      id: para.id,
      text: para.text,
      sectionPath: para.sectionPath || '',
      prevContext:
        current.length === 0 && i > 0 ? aiCandidates[i - 1].text.slice(-180) : undefined,
    };

    current.push(enriched);
    currentChars += len;
    lastSection = para.sectionPath || lastSection;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

/**
 * Resolve the exact character `[start, end]` span of a suggestion inside `paragraphText`
 * using exact offset, contextBefore/contextAfter anchors, or fallback indexOf.
 */
function resolveSuggestionSpan(paragraphText, sug, usedRanges = []) {
  const overlapsExisting = (start, end) => usedRanges.some(([s, e]) => start < e && end > s);

  if (
    typeof sug.offset === 'number' &&
    sug.offset >= 0 &&
    paragraphText.slice(sug.offset, sug.offset + sug.original.length) === sug.original &&
    !overlapsExisting(sug.offset, sug.offset + sug.original.length)
  ) {
    return { start: sug.offset, end: sug.offset + sug.original.length };
  }

  const candidates = [];
  let searchFrom = 0;
  while (searchFrom <= paragraphText.length) {
    const idx = paragraphText.indexOf(sug.original, searchFrom);
    if (idx === -1) break;
    const end = idx + sug.original.length;
    if (!overlapsExisting(idx, end)) {
      let score = 0;
      if (sug.contextBefore && paragraphText.slice(Math.max(0, idx - 24), idx).endsWith(sug.contextBefore)) {
        score += 2;
      }
      if (sug.contextAfter && paragraphText.slice(end, end + 24).startsWith(sug.contextAfter)) {
        score += 2;
      }
      candidates.push({ start: idx, end, score });
    }
    searchFrom = idx + 1;
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || a.start - b.start);
  return { start: candidates[0].start, end: candidates[0].end };
}

/**
 * Step 1: Analyze a `.docx` file using selective `fflate` extraction (Web Worker),
 * run coalescing, Thai word segmentation, WTT 2.0 normalization, Rule Engine,
 * OOXML structure diagnostics, and optional AI proofreading with IndexedDB resume.
 */
export async function analyzeDocx(input, options = {}) {
  const {
    apiKey = '',
    openRouterApiKey = '',
    analysisMode = 'token_saver', // 'token_saver' | 'full_ai' | 'local_only'
    preferFreeOpenRouter = true,
    preset = 'official',
    toneStyle = 'human',
    model = 'gemini-4-neon',
    thinkingLevel = 'medium',
    glossary = '',
    enableRuleEngine = true,
    enableConsistencyCheck = true,
    resumeFromCheckpoint = true,
    onProgress,
    signal,
  } = options;

  const emitProgress = (percent, message, detail = '') => {
    if (typeof onProgress === 'function') {
      onProgress({ percent: Math.min(100, Math.max(0, Math.round(percent))), message, detail });
    }
  };

  const isFileObj = typeof File !== 'undefined' && input instanceof File;
  const detectedKind = isFileObj ? detectInputKind(input) : 'docx';

  let effectiveInput = input;
  let inputKind = detectedKind === 'unsupported' ? 'docx' : detectedKind;
  let originalFileName = options.fileName || (isFileObj ? input.name : 'document.docx');
  let fileName = originalFileName;
  let ocrUsed = false;
  let pageCount = null;

  if (isFileObj && (detectedKind === 'pdf' || detectedKind === 'image')) {
    const ingested = await ingestDocumentAsDocx(input, {
      apiKey,
      openRouterApiKey,
      analysisMode,
      model,
      onProgress,
      signal,
    });
    effectiveInput = ingested.docxInput;
    inputKind = ingested.kind;
    fileName = ingested.fileName;
    originalFileName = ingested.originalFileName;
    ocrUsed = ingested.ocrUsed;
    pageCount = ingested.pageCount;
  }

  emitProgress(10, 'กำลังแตกไฟล์ .docx แบบคัดกรองเฉพาะ XML (ข้ามรูปภาพขนาดใหญ่)...');

  const isEffectiveFile = typeof File !== 'undefined' && effectiveInput instanceof File;
  const fileSize = options.fileSize || (isFileObj ? input.size : effectiveInput.byteLength || 0);
  const lastModified = options.lastModified || (isFileObj ? input.lastModified : 0);

  const arrayBuffer =
    effectiveInput instanceof ArrayBuffer ? effectiveInput : await effectiveInput.arrayBuffer();
  const uint8 = new Uint8Array(arrayBuffer);

  const { xmlParts, entryStats } = await extractXmlInWorker(uint8, signal);

  emitProgress(12, 'กำลังวิเคราะห์โครงสร้างหัวข้อ ตาราง และรวบรวมย่อหน้า...');

  const stylesMap = extractStylesMap(xmlParts['word/styles.xml']);
  const partDocs = new Map();
  const orderedPartPaths = Object.keys(xmlParts).sort((a, b) => {
    if (a === 'word/document.xml') return -1;
    if (b === 'word/document.xml') return 1;
    return a.localeCompare(b);
  });

  const paragraphs = [];

  for (const partPath of orderedPartPaths) {
    if (!/^word\/(?:document|header\d+|footer\d+|footnotes|endnotes)\.xml$/i.test(partPath)) {
      continue;
    }
    const xmlDoc = parseXmlStrict(xmlParts[partPath], partPath);
    partDocs.set(partPath, xmlDoc);

    const pNodes = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, 'p'));
    const headingStack = [];

    for (let pIndex = 0; pIndex < pNodes.length; pIndex++) {
      if (pIndex > 0 && pIndex % 250 === 0) {
        await yieldToEventLoop();
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      }

      const pNode = pNodes[pIndex];
      coalesceParagraphRuns(pNode);
      const text = getParagraphText(pNode);
      if (text.trim().length === 0) continue;

      let sectionPath = getPartLabel(partPath);
      if (partPath === 'word/document.xml') {
        const pPr = Array.from(pNode.childNodes).find(
          (c) => c.nodeType === 1 && c.namespaceURI === W_NS && c.localName === 'pPr'
        );
        const pStyle = pPr
          ? Array.from(pPr.childNodes).find(
              (c) => c.nodeType === 1 && c.namespaceURI === W_NS && c.localName === 'pStyle'
            )
          : null;
        const styleId = pStyle?.getAttributeNS(W_NS, 'val') || pStyle?.getAttribute('w:val') || '';
        const styleInfo = styleId ? stylesMap.get(styleId) : null;
        if (styleInfo?.headingLevel > 0) {
          headingStack.length = Math.max(0, styleInfo.headingLevel - 1);
          headingStack[styleInfo.headingLevel - 1] = text.trim().slice(0, 60);
        }
        sectionPath = headingStack.filter(Boolean).join(' > ') || 'เนื้อหาหลัก';
      }

      paragraphs.push({
        id: `p${paragraphs.length}`,
        partPath,
        partLabel: getPartLabel(partPath),
        paragraphIndex: pIndex,
        sectionPath,
        text,
      });
    }
  }

  if (paragraphs.length === 0) {
    throw new Error('ไม่พบข้อความภาษาไทยหรือเนื้อหาในเอกสารนี้');
  }

  const structureReport = analyzeDocumentStructure(partDocs, stylesMap);
  const glossaryList = parseGlossary(glossary);
  const paraMap = new Map(paragraphs.map((p) => [p.id, p]));

  // 1. Local Thai Word Segmentation + WTT 2.0 Normalizer + Rule Engine + Consistency Audit (Worker)
  emitProgress(
    20,
    'กำลังตัดคำภาษาไทย ตรวจลำดับสระ/วรรณยุกต์ และรัน Rule Engine ใน Worker...',
    `${paragraphs.length} ย่อหน้า`
  );

  const localAnalysis = await runLocalAnalysisInWorker(
    {
      paragraphs: paragraphs.map((p) => ({
        id: p.id,
        paragraphIndex: p.paragraphIndex,
        partPath: p.partPath,
        text: p.text,
      })),
      glossaryList,
      preset,
      enableRuleEngine,
      enableConsistencyCheck,
    },
    signal
  );

  const localSuggestions = localAnalysis.suggestions || [];
  const lessonPlanAudit = localAnalysis.lessonPlanAudit || null;
  const segmentationStats = localAnalysis.segmentationStats || {
    totalWords: 0,
    totalThaiWords: 0,
    protectedMatches: 0,
  };

  let aiSuggestions = [];
  const fallbackEvents = [];
  const usedModels = new Set();
  const usesAi = analysisMode !== 'local_only';
  const effectiveThinkingLevel = analysisMode === 'token_saver' ? 'low' : thinkingLevel;
  const preparedAi = usesAi
    ? prepareParagraphsForAi(paragraphs, analysisMode)
    : {
        uniqueParagraphs: [],
        duplicateMap: new Map(),
        stats: {
          totalParagraphs: paragraphs.length,
          aiCandidates: 0,
          uniqueSentToAi: 0,
          dedupedSaved: 0,
          skippedBoilerplate: paragraphs.length,
        },
      };
  const batches = usesAi ? buildSectionAwareBatches(preparedAi.uniqueParagraphs) : [];
  const docFingerprint = buildDocFingerprint({
    fileName: originalFileName,
    fileSize,
    lastModified,
    preset,
    toneStyle,
    analysisMode,
    preferFreeOpenRouter,
    model,
    thinkingLevel: effectiveThinkingLevel,
    glossary: typeof glossary === 'string' ? glossary.trim() : '',
    enableRuleEngine: Boolean(enableRuleEngine),
    enableConsistencyCheck: Boolean(enableConsistencyCheck),
  });

  if (usesAi && batches.length > 0) {
    const hasGeminiKey = Boolean(apiKey && apiKey.trim());
    const hasOpenRouterKey = Boolean(openRouterApiKey && openRouterApiKey.trim());
    if (!hasGeminiKey && !hasOpenRouterKey) {
      throw new Error('กรุณากรอก Gemini API Key หรือ OpenRouter API Key หรือสลับเป็นโหมด "ในเครื่องเท่านั้น"');
    }

    let completedBatchIndices = new Set();
    if (resumeFromCheckpoint) {
      const saved = await getCheckpoint(docFingerprint);
      if (saved && saved.totalBatches === batches.length && Array.isArray(saved.completedBatchIndices)) {
        completedBatchIndices = new Set(saved.completedBatchIndices);
        aiSuggestions = Array.isArray(saved.aiSuggestions) ? [...saved.aiSuggestions] : [];
        (saved.usedModels || []).forEach((m) => usedModels.add(m));
        (saved.fallbackEvents || []).forEach((ev) => fallbackEvents.push(ev));
      }
    } else {
      await clearCheckpoint(docFingerprint);
    }

    const systemPrompt = buildSystemPrompt(preset, glossaryList, toneStyle);
    const failoverState = {
      chain: buildModelChain(model, { hasGeminiKey, hasOpenRouterKey, preferFreeOpenRouter }),
      currentIndex: 0,
    };

    const remainingIndices = [];
    for (let i = 0; i < batches.length; i++) {
      if (!completedBatchIndices.has(i)) remainingIndices.push(i);
    }

    const initialModelName = failoverState.chain[0]?.model || model;
    let completedBatches = completedBatchIndices.size;

    if (remainingIndices.length > 0) {
      emitProgress(
        26 + (completedBatches / batches.length) * 68,
        `กำลังตรวจผ่าน ${initialModelName} (${remainingIndices.length} ชุดที่เหลือจาก ${batches.length} ชุด)...`,
        `${completedBatches} / ${batches.length} ชุด`
      );

      let cursor = 0;
      let checkpointQueue = Promise.resolve();
      const enqueueSaveCheckpoint = (record) => {
        checkpointQueue = checkpointQueue
          .then(() => saveCheckpoint(record))
          .catch(() => {});
        return checkpointQueue;
      };

      async function worker() {
        while (cursor < remainingIndices.length) {
          if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          const batchIndex = remainingIndices[cursor++];
          const batch = batches[batchIndex];

          const { results: batchResults, usedModel } = await proofreadBatchWithGemini({
            apiKey,
            openRouterApiKey,
            model,
            thinkingLevel: effectiveThinkingLevel,
            systemPrompt,
            paragraphs: batch,
            failoverState,
            onModelSwitch: ({ fromModel, toModel, reason }) => {
              fallbackEvents.push({ fromModel, toModel, reason });
              const percent = 26 + (completedBatches / batches.length) * 68;
              emitProgress(
                percent,
                `สลับไปใช้โมเดลสำรอง ${toModel} อัตโนมัติ`,
                `${fromModel} (${reason}) → ใช้ ${toModel}`
              );
            },
            signal,
          });

          usedModels.add(usedModel);
          aiSuggestions.push(...batchResults);
          completedBatchIndices.add(batchIndex);
          completedBatches += 1;

          await enqueueSaveCheckpoint({
            docFingerprint,
            fileName,
            totalBatches: batches.length,
            completedBatchIndices: Array.from(completedBatchIndices),
            aiSuggestions: [...aiSuggestions],
            usedModels: Array.from(usedModels),
            fallbackEvents: [...fallbackEvents],
          });

          const percent = 26 + (completedBatches / batches.length) * 68;
          const activeModel = failoverState.chain[failoverState.currentIndex]?.model || usedModel;
          emitProgress(
            percent,
            `กำลังตรวจเอกสารด้วย ${activeModel}...`,
            `เสร็จแล้ว ${completedBatches} / ${batches.length} ชุด`
          );
        }
      }

      const workerCount = Math.min(BATCH_CONCURRENCY, remainingIndices.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
      await checkpointQueue;
    }

    await clearCheckpoint(docFingerprint);
  }

  emitProgress(96, 'กำลังจัดเรียงและตรวจสอบความถูกต้องของข้อเสนอแนะทั้งหมด...');

  // Merge & deduplicate by resolved exact character span [start, end]
  const merged = [];
  const seenKeys = new Set();
  const protectedCache = new Map();
  const usedRangesByPara = new Map();
  let uidCounter = 1;

  // Fan out AI suggestions from unique paragraphs back to any identical duplicate paragraphs
  const expandedAiSuggestions = [];
  for (const item of aiSuggestions) {
    expandedAiSuggestions.push(item);
    const dupIds = preparedAi.duplicateMap.get(item.id);
    if (dupIds && dupIds.length > 0) {
      for (const dupId of dupIds) {
        expandedAiSuggestions.push({ ...item, id: dupId });
      }
    }
  }

  for (const item of [...localSuggestions, ...expandedAiSuggestions]) {
    const para = paraMap.get(item.id);
    if (!para) continue;
    if (item.original === undefined || item.original === null || item.original === item.replacement) {
      continue;
    }

    const usedRanges = usedRangesByPara.get(para.id) || [];
    const span = resolveSuggestionSpan(para.text, item, usedRanges);
    if (!span) continue;

    const isNameWarning = item.source === 'name_consistency';

    if (!protectedCache.has(para.id)) {
      protectedCache.set(para.id, findProtectedSpans(para.text, glossaryList));
    }
    const protectedSpans = protectedCache.get(para.id);
    if (!isNameWarning && overlapsProtectedSpan(span.start, span.end, protectedSpans)) continue;

    const dedupKey = `${para.id}::${span.start}::${span.end}::${item.original}::${item.replacement}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    if (!isNameWarning && !item.isWarningOnly) {
      usedRanges.push([span.start, span.end]);
      usedRangesByPara.set(para.id, usedRanges);
    }

    const contextBefore =
      item.contextBefore ?? para.text.slice(Math.max(0, span.start - 24), span.start);
    const contextAfter =
      item.contextAfter ?? para.text.slice(span.end, Math.min(para.text.length, span.end + 24));

    merged.push({
      uid: `sug_${uidCounter++}`,
      id: para.id,
      partPath: para.partPath,
      partLabel: para.partLabel,
      paragraphIndex: para.paragraphIndex,
      paragraphText: para.text,
      sectionPath: para.sectionPath,
      offset: span.start,
      contextBefore,
      contextAfter,
      original: item.original,
      replacement: item.replacement,
      category: CATEGORIES[item.category] ? item.category : 'spelling',
      reason: item.reason,
      source: item.source || 'ai',
      provider: item.provider || null,
      modelUsed: item.modelUsed || null,
      isWarningOnly: Boolean(item.isWarningOnly || isNameWarning),
      accepted: item.isWarningOnly || isNameWarning ? false : item.accepted !== false,
    });
  }

  merged.sort((a, b) => {
    if (a.partPath !== b.partPath) {
      if (a.partPath === 'word/document.xml') return -1;
      if (b.partPath === 'word/document.xml') return 1;
      return a.partPath.localeCompare(b.partPath);
    }
    if (a.paragraphIndex !== b.paragraphIndex) {
      return a.paragraphIndex - b.paragraphIndex;
    }
    return a.offset - b.offset;
  });

  emitProgress(100, 'ตรวจสอบเอกสารเสร็จสมบูรณ์!', `พบข้อเสนอแนะทั้งหมด ${merged.length} รายการ`);

  return {
    fileName,
    originalFileName,
    inputKind,
    ocrUsed,
    pageCount,
    fileSize,
    docFingerprint,
    analysisMode,
    sourceFile: isEffectiveFile ? effectiveInput : null,
    arrayBuffer: isEffectiveFile ? null : arrayBuffer,
    totalParagraphs: paragraphs.length,
    totalBatches: batches.length,
    entryStats,
    segmentationStats,
    tokenSavingStats: preparedAi.stats,
    structureReport,
    lessonPlanAudit,
    usedModels: Array.from(usedModels),
    fallbackEvents,
    suggestions: merged,
  };
}

// ============================================================================
// Step 2: XML-level DOCX Export (Track Changes / Highlight + Word Comments + Structure)
// ============================================================================

function splitRunAtOffset(doc, run, tNode, charOffset) {
  const fullText = tNode.textContent || '';
  if (charOffset <= 0 || charOffset >= fullText.length) {
    return null;
  }

  const leftText = fullText.slice(0, charOffset);
  const rightText = fullText.slice(charOffset);

  tNode.textContent = leftText;
  tNode.setAttributeNS(XML_NS, 'xml:space', 'preserve');

  const newRun = createWElement(doc, 'r');
  const rPrClone = cloneRunProperties(run);
  if (rPrClone) {
    newRun.appendChild(rPrClone);
  }
  const newT = createWElement(doc, 't', { 'xml:space': 'preserve' });
  newT.textContent = rightText;
  newRun.appendChild(newT);

  run.parentNode.insertBefore(newRun, run.nextSibling);
  return { run: newRun, tNode: newT };
}

function normalizeMixedRuns(doc, pNode) {
  const runs = Array.from(pNode.getElementsByTagNameNS(W_NS, 'r'));
  for (const run of runs) {
    let insideRev = false;
    for (let p = run.parentNode; p && p !== pNode; p = p.parentNode) {
      if (
        p.nodeType === 1 &&
        p.namespaceURI === W_NS &&
        (p.localName === 'ins' || p.localName === 'del')
      ) {
        insideRev = true;
        break;
      }
    }
    if (insideRev) continue;

    const contentNodes = [];
    for (let c = run.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      if (c.namespaceURI === W_NS && c.localName === 'rPr') continue;
      contentNodes.push(c);
    }
    if (contentNodes.length <= 1) continue;

    // Isolate every <w:t>, <w:tab/>, <w:br/>, <w:cr/> into its own <w:r> so edits never swallow tabs/breaks
    let anchor = run;
    for (let i = 1; i < contentNodes.length; i++) {
      const extraNode = contentNodes[i];
      const newRun = createWElement(doc, 'r');
      const rPrClone = cloneRunProperties(run);
      if (rPrClone) newRun.appendChild(rPrClone);
      run.removeChild(extraNode);
      newRun.appendChild(extraNode);
      anchor.parentNode.insertBefore(newRun, anchor.nextSibling);
      anchor = newRun;
    }
  }
}

function resolveEditSpans(paragraphText, paraSuggestions) {
  const spans = [];
  const usedRanges = [];

  for (const sug of paraSuggestions) {
    const resolved = resolveSuggestionSpan(paragraphText, sug, usedRanges);
    if (resolved) {
      usedRanges.push([resolved.start, resolved.end]);
      spans.push({ start: resolved.start, end: resolved.end, suggestion: sug });
    }
  }

  spans.sort((a, b) => b.start - a.start);
  return spans;
}

function getMaxId(doc, localNames) {
  let maxId = 0;
  for (const name of localNames) {
    const els = doc.getElementsByTagNameNS(W_NS, name);
    for (let i = 0; i < els.length; i++) {
      const raw =
        els[i].getAttributeNS(W_NS, 'id') ||
        els[i].getAttribute('w:id') ||
        els[i].getAttribute('id');
      const num = Number.parseInt(raw, 10);
      if (Number.isFinite(num) && num > maxId) {
        maxId = num;
      }
    }
  }
  return maxId;
}

function appendWordComment(commentsDoc, commentId, suggestion, isoDate) {
  const root = commentsDoc.documentElement;
  const commentEl = createWElement(commentsDoc, 'comment', {
    id: commentId,
    author: AUTHOR_NAME,
    date: isoDate,
    initials: AUTHOR_INITIALS,
  });

  const catInfo = CATEGORIES[suggestion.category] || CATEGORIES.spelling;
  const sourceLabels = {
    rule: 'Rule Engine',
    normalizer: 'Thai Normalizer',
    consistency: 'Consistency Audit',
    name_consistency: 'เตือนชื่อ-นามสกุล',
    opa_rule: 'เพื่อนคู่คิด OPA',
    ai: suggestion.modelUsed || 'AI',
  };
  const sourceLabel = sourceLabels[suggestion.source] || 'AI';

  const lines = [
    `[${catInfo.label} • ${sourceLabel}]`,
    `เดิม: "${suggestion.original}" → ใหม่: "${suggestion.replacement}"`,
    `เหตุผล: ${suggestion.reason}`,
  ];

  for (const line of lines) {
    const p = createWElement(commentsDoc, 'p');
    const r = createWElement(commentsDoc, 'r');
    const t = createWElement(commentsDoc, 't', { 'xml:space': 'preserve' });
    t.textContent = line;
    r.appendChild(t);
    p.appendChild(r);
    commentEl.appendChild(p);
  }

  root.appendChild(commentEl);
}

function ensureCommentsContentType(ctDoc) {
  const overrides = Array.from(ctDoc.getElementsByTagNameNS(CT_NS, 'Override'));
  const exists = overrides.some(
    (el) => (el.getAttribute('PartName') || '').toLowerCase() === '/word/comments.xml'
  );
  if (!exists) {
    const override = ctDoc.createElementNS(CT_NS, 'Override');
    override.setAttribute('PartName', '/word/comments.xml');
    override.setAttribute('ContentType', COMMENTS_CONTENT_TYPE);
    ctDoc.documentElement.appendChild(override);
  }
}

function ensureCommentsRelationship(relsDoc) {
  const rels = Array.from(relsDoc.getElementsByTagNameNS(REL_NS, 'Relationship'));
  const exists = rels.some((el) => el.getAttribute('Type') === COMMENTS_REL_TYPE);
  if (exists) return;

  let maxNum = 0;
  for (const el of rels) {
    const id = el.getAttribute('Id') || '';
    const match = /^rId(\d+)$/i.exec(id);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }

  const newRel = relsDoc.createElementNS(REL_NS, 'Relationship');
  newRel.setAttribute('Id', `rId${maxNum + 1}`);
  newRel.setAttribute('Type', COMMENTS_REL_TYPE);
  newRel.setAttribute('Target', 'comments.xml');
  relsDoc.documentElement.appendChild(newRel);
}

/**
 * Step 2: Export modified `.docx` with accepted suggestions applied at `<w:r>` level,
 * optional OOXML structure optimizations, Track Changes/Highlight, and Word Comments.
 */
export async function exportDocx(analysisResult, suggestions, options = {}) {
  const mode = options.mode === 'highlight' ? 'highlight' : 'trackChanges';
  const structureOptions = options.structureOptions || {};
  const glossaryList = parseGlossary(options.glossary || '');
  const accepted = suggestions.filter((s) => s.accepted);

  let rawBuffer = analysisResult.arrayBuffer;
  if (!rawBuffer && analysisResult.sourceFile) {
    rawBuffer = await analysisResult.sourceFile.arrayBuffer();
  }
  if (!rawBuffer) {
    throw new Error('ไม่พบไฟล์ต้นฉบับสำหรับส่งออก กรุณาเลือกไฟล์ใหม่อีกครั้ง');
  }

  const originalUint8 = new Uint8Array(rawBuffer);
  const { xmlParts } = await extractXmlInWorker(originalUint8);

  const serializer = new XMLSerializer();
  const stylesMap = extractStylesMap(xmlParts['word/styles.xml']);
  const stylesDoc = xmlParts['word/styles.xml']
    ? parseXmlStrict(xmlParts['word/styles.xml'], 'word/styles.xml')
    : null;

  let commentsDoc;
  if (xmlParts['word/comments.xml']) {
    commentsDoc = parseXmlStrict(xmlParts['word/comments.xml'], 'word/comments.xml');
  } else {
    commentsDoc = parseXmlStrict(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="${W_NS}"/>`,
      'word/comments.xml'
    );
  }

  let nextCommentId = getMaxId(commentsDoc, ['comment']) + 1;
  const isoDate = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  // Group accepted suggestions by partPath -> paragraphIndex
  const byPart = new Map();
  for (const sug of accepted) {
    const partPath = sug.partPath || 'word/document.xml';
    if (!byPart.has(partPath)) byPart.set(partPath, new Map());
    const pMap = byPart.get(partPath);
    if (!pMap.has(sug.paragraphIndex)) pMap.set(sug.paragraphIndex, []);
    pMap.get(sug.paragraphIndex).push(sug);
  }

  const updatedXmlParts = {};
  let appliedCount = 0;
  let mainDocCommentsAdded = 0;

  const partPathsToProcess = new Set([...byPart.keys(), 'word/document.xml']);

  for (const partPath of partPathsToProcess) {
    if (!xmlParts[partPath]) continue;
    const xmlDoc = parseXmlStrict(xmlParts[partPath], partPath);
    const isMainDoc = partPath === 'word/document.xml';
    let nextRevId = getMaxId(xmlDoc, ['ins', 'del']) + 1;

    if (isMainDoc && structureOptions.alignTabColumns !== false) {
      alignTabColumnsInDoc(xmlDoc, stylesMap);
    }

    const pNodes = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, 'p'));
    const paraMap = byPart.get(partPath);

    if (paraMap) {
      for (const [pIndex, paraSuggestions] of paraMap.entries()) {
        const pNode = pNodes[pIndex];
        if (!pNode) continue;

        coalesceParagraphRuns(pNode);
        normalizeMixedRuns(xmlDoc, pNode);

        const initialEntries = collectParagraphTextEntries(pNode);
        const fullText = initialEntries.map((e) => e.text).join('');
        const spans = resolveEditSpans(fullText, paraSuggestions);

        for (const span of spans) {
          const entries = collectParagraphTextEntries(pNode);
          let cursor = 0;
          const positioned = entries.map((e) => {
            const item = { ...e, start: cursor, end: cursor + e.text.length };
            cursor += e.text.length;
            return item;
          });

          const overlapping = positioned.filter(
            (item) => item.kind === 'text' && item.end > span.start && item.start < span.end
          );
          if (overlapping.length === 0) continue;

          // Guard against mutating across different parent elements (e.g. normal run + hyperlink)
          const firstParent = overlapping[0].run?.parentNode;
          if (!firstParent || overlapping.some((item) => item.run?.parentNode !== firstParent)) {
            continue;
          }

          const lastEntry = overlapping[overlapping.length - 1];
          if (span.end < lastEntry.end) {
            splitRunAtOffset(xmlDoc, lastEntry.run, lastEntry.tNode, span.end - lastEntry.start);
          }

          const firstEntry = overlapping[0];
          let targetRuns;
          if (span.start > firstEntry.start) {
            const rightPart = splitRunAtOffset(
              xmlDoc,
              firstEntry.run,
              firstEntry.tNode,
              span.start - firstEntry.start
            );
            if (!rightPart) continue;
            targetRuns = [rightPart.run, ...overlapping.slice(1).map((e) => e.run)];
          } else {
            targetRuns = overlapping.map((e) => e.run);
          }

          const anchorRun = targetRuns[0];
          const lastTargetRun = targetRuns[targetRuns.length - 1];
          const parentEl = anchorRun.parentNode;
          if (!parentEl) continue;

          // Capture the node immediately following the replaced runs BEFORE removing any run
          const insertionAnchor = lastTargetRun.nextSibling;
          const preservedRPr = cloneRunProperties(anchorRun);
          let commentId = null;

          if (isMainDoc) {
            commentId = nextCommentId++;
            const commentStart = createWElement(xmlDoc, 'commentRangeStart', { id: commentId });
            parentEl.insertBefore(commentStart, anchorRun);
          }

          if (mode === 'trackChanges') {
            const delEl = createWElement(xmlDoc, 'del', {
              id: nextRevId++,
              author: AUTHOR_NAME,
              date: isoDate,
            });

            for (const run of targetRuns) {
              if (run.parentNode) run.parentNode.removeChild(run);
              const tNodes = Array.from(run.getElementsByTagNameNS(W_NS, 't'));
              for (const tNode of tNodes) {
                const delText = createWElement(xmlDoc, 'delText', { 'xml:space': 'preserve' });
                delText.textContent = tNode.textContent;
                tNode.parentNode.replaceChild(delText, tNode);
              }
              delEl.appendChild(run);
            }

            const insEl = createWElement(xmlDoc, 'ins', {
              id: nextRevId++,
              author: AUTHOR_NAME,
              date: isoDate,
            });
            if (span.suggestion.replacement.length > 0) {
              const newRun = createWElement(xmlDoc, 'r');
              if (preservedRPr) newRun.appendChild(preservedRPr);
              const newT = createWElement(xmlDoc, 't', { 'xml:space': 'preserve' });
              newT.textContent = span.suggestion.replacement;
              newRun.appendChild(newT);
              insEl.appendChild(newRun);
            }

            parentEl.insertBefore(delEl, insertionAnchor);
            parentEl.insertBefore(insEl, insertionAnchor);

            if (isMainDoc && commentId !== null) {
              const commentEnd = createWElement(xmlDoc, 'commentRangeEnd', { id: commentId });
              const refRun = createWElement(xmlDoc, 'r');
              const refRPr = createWElement(xmlDoc, 'rPr');
              refRPr.appendChild(createWElement(xmlDoc, 'rStyle', { val: 'CommentReference' }));
              refRun.appendChild(refRPr);
              refRun.appendChild(createWElement(xmlDoc, 'commentReference', { id: commentId }));

              parentEl.insertBefore(commentEnd, insertionAnchor);
              parentEl.insertBefore(refRun, insertionAnchor);
            }
          } else {
            for (const run of targetRuns) {
              if (run.parentNode) run.parentNode.removeChild(run);
            }

            const catInfo = CATEGORIES[span.suggestion.category] || CATEGORIES.spelling;
            const newRun = createWElement(xmlDoc, 'r');
            const rPr = preservedRPr || createWElement(xmlDoc, 'rPr');

            const oldHighlights = Array.from(rPr.getElementsByTagNameNS(W_NS, 'highlight'));
            for (const h of oldHighlights) h.parentNode.removeChild(h);
            rPr.appendChild(createWElement(xmlDoc, 'highlight', { val: catInfo.wordHighlight }));
            newRun.appendChild(rPr);

            const newT = createWElement(xmlDoc, 't', { 'xml:space': 'preserve' });
            newT.textContent = span.suggestion.replacement;
            newRun.appendChild(newT);

            parentEl.insertBefore(newRun, insertionAnchor);

            if (isMainDoc && commentId !== null) {
              const commentEnd = createWElement(xmlDoc, 'commentRangeEnd', { id: commentId });
              const refRun = createWElement(xmlDoc, 'r');
              const refRPr = createWElement(xmlDoc, 'rPr');
              refRPr.appendChild(createWElement(xmlDoc, 'rStyle', { val: 'CommentReference' }));
              refRun.appendChild(refRPr);
              refRun.appendChild(createWElement(xmlDoc, 'commentReference', { id: commentId }));

              parentEl.insertBefore(commentEnd, insertionAnchor);
              parentEl.insertBefore(refRun, insertionAnchor);
            }
          }

          if (isMainDoc && commentId !== null) {
            appendWordComment(commentsDoc, commentId, span.suggestion, isoDate);
            mainDocCommentsAdded += 1;
          }
          appliedCount += 1;
        }
      }
    }

    // Apply OOXML structural optimizations (Word wrap, keepNext, tblHeader, layout profile)
    // alignTabColumns already ran prior to Track Changes insertion above.
    applyStructureTransformations(
      xmlDoc,
      partPath,
      { ...structureOptions, alignTabColumns: false },
      glossaryList,
      stylesMap,
      stylesDoc
    );

    updatedXmlParts[partPath] = serializeXmlWithDecl(serializer, xmlDoc);
  }

  if (stylesDoc && structureOptions.promotePseudoHeadings) {
    updatedXmlParts['word/styles.xml'] = serializeXmlWithDecl(serializer, stylesDoc);
  }

  if (mainDocCommentsAdded > 0) {
    updatedXmlParts['word/comments.xml'] = serializeXmlWithDecl(serializer, commentsDoc);

    if (xmlParts['[Content_Types].xml']) {
      const ctDoc = parseXmlStrict(xmlParts['[Content_Types].xml'], '[Content_Types].xml');
      ensureCommentsContentType(ctDoc);
      updatedXmlParts['[Content_Types].xml'] = serializeXmlWithDecl(serializer, ctDoc);
    }

    const relsPath = 'word/_rels/document.xml.rels';
    const relsDoc = xmlParts[relsPath]
      ? parseXmlStrict(xmlParts[relsPath], relsPath)
      : parseXmlStrict(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"/>`,
          relsPath
        );
    ensureCommentsRelationship(relsDoc);
    updatedXmlParts[relsPath] = serializeXmlWithDecl(serializer, relsDoc);
  }

  const outUint8 = await repackDocxInWorker(originalUint8, updatedXmlParts);
  const blob = new Blob([outUint8], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });

  const baseName = (analysisResult.fileName || 'document.docx').replace(/\.docx$/i, '');
  const suffix = mode === 'trackChanges' ? 'proofread_tracked' : 'proofread_highlighted';
  const outName = `${baseName}_${suffix}.docx`;

  return { blob, fileName: outName, appliedCount };
}
