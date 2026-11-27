import JSZip from 'jszip';
import { CATEGORIES, buildModelChain, buildSystemPrompt, parseGlossary } from './presets.js';
import { runRuleEngine } from './rules.js';
import { proofreadBatchWithGemini } from './gemini.js';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';

const COMMENTS_REL_TYPE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments';
const COMMENTS_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml';

const AUTHOR_NAME = 'Thai Docx Proofreader Pro';
const AUTHOR_INITIALS = 'AI';

const MAX_PARAGRAPHS_PER_BATCH = 15;
const MAX_CHARS_PER_BATCH = 6000;
const BATCH_CONCURRENCY = 3;

/**
 * Collect editable text nodes (<w:t>) inside a paragraph (<w:p>),
 * skipping deleted text (<w:del>), field instructions (<w:instrText>),
 * and nested paragraphs (e.g., inside textboxes).
 */
function collectParagraphTextNodes(pNode) {
  const entries = [];

  function walk(node) {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType !== 1) continue; // Element only
      const ln = child.localName;
      const ns = child.namespaceURI;

      if (ns === W_NS) {
        // Do not descend into nested paragraphs, deletions, or complex field codes
        if (ln === 'p' || ln === 'del' || ln === 'instrText' || ln === 'fldSimple') {
          continue;
        }
        if (ln === 'r') {
          // Collect direct <w:t> children of this <w:r>
          for (let rChild = child.firstChild; rChild; rChild = rChild.nextSibling) {
            if (rChild.nodeType === 1 && rChild.namespaceURI === W_NS && rChild.localName === 't') {
              const text = rChild.textContent || '';
              if (text.length > 0) {
                entries.push({ run: child, tNode: rChild, text });
              }
            }
          }
          continue;
        }
      }

      walk(child);
    }
  }

  walk(pNode);
  return entries;
}

function getParagraphText(pNode) {
  return collectParagraphTextNodes(pNode)
    .map((e) => e.text)
    .join('');
}

function buildBatches(paragraphs) {
  const batches = [];
  let current = [];
  let currentChars = 0;

  for (const para of paragraphs) {
    const len = para.text.length;
    const exceedsCount = current.length >= MAX_PARAGRAPHS_PER_BATCH;
    const exceedsChars = current.length > 0 && currentChars + len > MAX_CHARS_PER_BATCH;

    if (exceedsCount || exceedsChars) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }

    current.push(para);
    currentChars += len;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

function overlapsGlossaryTerm(original, glossaryList) {
  if (!glossaryList || glossaryList.length === 0) return false;
  for (const term of glossaryList) {
    if (term && original.includes(term)) return true;
  }
  return false;
}

/**
 * Step 1: Analyze a .docx file using local Rule Engine and Gemini API in batches.
 *
 * @param {File|ArrayBuffer} input
 * @param {object} options
 * @param {string} options.apiKey
 * @param {string} options.preset
 * @param {string} options.model
 * @param {string} options.thinkingLevel
 * @param {string} options.glossary
 * @param {boolean} options.enableRuleEngine
 * @param {string} [options.fileName]
 * @param {function} [options.onProgress]
 * @param {AbortSignal} [options.signal]
 */
export async function analyzeDocx(input, options) {
  const {
    apiKey,
    openRouterApiKey = '',
    preset = 'official',
    toneStyle = 'human',
    model = 'gemini-4-neon',
    thinkingLevel = 'medium',
    glossary = '',
    enableRuleEngine = true,
    onProgress,
    signal,
  } = options;

  const emitProgress = (percent, message, detail = '') => {
    if (typeof onProgress === 'function') {
      onProgress({ percent: Math.min(100, Math.max(0, Math.round(percent))), message, detail });
    }
  };

  emitProgress(5, 'กำลังแตกไฟล์ .docx และอ่านโครงสร้างเอกสาร...');

  const fileName = options.fileName || (input instanceof File ? input.name : 'document.docx');
  const arrayBuffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();

  const zip = await JSZip.loadAsync(arrayBuffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('ไฟล์ .docx ไม่สมบูรณ์ (ไม่พบ word/document.xml)');
  }

  const docXmlText = await docXmlFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(docXmlText, 'application/xml');

  const parseError = xmlDoc.getElementsByTagName('parsererror')[0];
  if (parseError) {
    throw new Error('ไม่สามารถอ่านโครงสร้าง XML ของไฟล์ .docx ได้');
  }

  const pNodes = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, 'p'));
  const paragraphs = [];

  pNodes.forEach((pNode, pIndex) => {
    const text = getParagraphText(pNode);
    if (text.trim().length > 0) {
      paragraphs.push({
        id: `p${paragraphs.length}`,
        paragraphIndex: pIndex,
        text,
      });
    }
  });

  if (paragraphs.length === 0) {
    throw new Error('ไม่พบข้อความภาษาไทยหรือเนื้อหาในเอกสารนี้');
  }

  const glossaryList = parseGlossary(glossary);
  const paraMap = new Map(paragraphs.map((p) => [p.id, p]));

  // 1. Local Rule Engine
  let ruleSuggestions = [];
  if (enableRuleEngine) {
    emitProgress(12, 'กำลังรัน Rule Engine ตรวจรูปแบบและวรรคตอนเบื้องต้น...', `${paragraphs.length} ย่อหน้า`);
    ruleSuggestions = runRuleEngine(paragraphs, glossaryList);
  }

  // 2. Gemini API Batch Processing (max 15 paragraphs / 6,000 chars, concurrency = 3)
  const batches = buildBatches(paragraphs);
  const systemPrompt = buildSystemPrompt(preset, glossaryList, toneStyle);
  const aiSuggestions = [];

  const hasGeminiKey = Boolean(apiKey && apiKey.trim());
  const hasOpenRouterKey = Boolean(openRouterApiKey && openRouterApiKey.trim());

  const failoverState = {
    chain: buildModelChain(model, { hasGeminiKey, hasOpenRouterKey }),
    currentIndex: 0,
  };
  const fallbackEvents = [];
  const usedModels = new Set();

  const initialModelName = failoverState.chain[0]?.model || model;
  emitProgress(
    18,
    `กำลังส่งตรวจผ่าน ${initialModelName} (ทั้งหมด ${batches.length} ชุด)...`,
    `0 / ${batches.length} ชุด`
  );

  let completedBatches = 0;
  let nextBatchIdx = 0;

  async function worker() {
    while (nextBatchIdx < batches.length) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const batchIndex = nextBatchIdx++;
      const batch = batches[batchIndex];

      const { results: batchResults, usedModel } = await proofreadBatchWithGemini({
        apiKey,
        openRouterApiKey,
        model,
        thinkingLevel,
        systemPrompt,
        paragraphs: batch,
        failoverState,
        onModelSwitch: ({ fromModel, toModel, reason }) => {
          fallbackEvents.push({ fromModel, toModel, reason });
          const percent = 18 + (completedBatches / batches.length) * 76;
          emitProgress(
            percent,
            `สลับไปใช้โมเดลสำรอง ${toModel} อัตโนมัติ`,
            `${fromModel} ${reason} → ใช้ ${toModel} แทน`
          );
        },
        signal,
      });

      usedModels.add(usedModel);
      aiSuggestions.push(...batchResults);
      completedBatches += 1;

      const percent = 18 + (completedBatches / batches.length) * 76;
      const activeModel = failoverState.chain[failoverState.currentIndex]?.model || usedModel;
      emitProgress(
        percent,
        `กำลังตรวจสอบเอกสารด้วย ${activeModel}...`,
        `เสร็จแล้ว ${completedBatches} / ${batches.length} ชุด`
      );
    }
  }

  const workerCount = Math.min(BATCH_CONCURRENCY, batches.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  emitProgress(96, 'กำลังรวบรวมและตรวจสอบความถูกต้องของรายการแก้ไข...');

  // Merge & deduplicate suggestions (Rule Engine first, then AI)
  const merged = [];
  const seenKeys = new Set();
  let uidCounter = 1;

  for (const item of [...ruleSuggestions, ...aiSuggestions]) {
    const para = paraMap.get(item.id);
    if (!para) continue;
    if (!item.original || item.original === item.replacement) continue;
    if (!para.text.includes(item.original)) continue;
    if (overlapsGlossaryTerm(item.original, glossaryList)) continue;

    const dedupKey = `${para.id}::${item.offset ?? 'any'}::${item.original}::${item.replacement}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    merged.push({
      uid: `sug_${uidCounter++}`,
      id: para.id,
      paragraphIndex: para.paragraphIndex,
      paragraphText: para.text,
      offset: typeof item.offset === 'number' ? item.offset : undefined,
      original: item.original,
      replacement: item.replacement,
      category: CATEGORIES[item.category] ? item.category : 'spelling',
      reason: item.reason,
      source: item.source || 'ai',
      accepted: true,
    });
  }

  // Sort by document order (paragraphIndex, then character offset in paragraph)
  merged.sort((a, b) => {
    if (a.paragraphIndex !== b.paragraphIndex) {
      return a.paragraphIndex - b.paragraphIndex;
    }
    const offA = typeof a.offset === 'number' ? a.offset : a.paragraphText.indexOf(a.original);
    const offB = typeof b.offset === 'number' ? b.offset : b.paragraphText.indexOf(b.original);
    return offA - offB;
  });

  emitProgress(100, 'ตรวจสอบเอกสารเสร็จสมบูรณ์!', `พบข้อเสนอแนะทั้งหมด ${merged.length} รายการ`);

  return {
    fileName,
    arrayBuffer,
    totalParagraphs: paragraphs.length,
    totalBatches: batches.length,
    usedModels: Array.from(usedModels),
    fallbackEvents,
    suggestions: merged,
  };
}

// ============================================================================
// Step 2: XML-level DOCX Export (Track Changes / Highlight + Word Comments)
// ============================================================================

function serializeXmlWithDecl(serializer, doc) {
  const xml = serializer.serializeToString(doc);
  if (xml.startsWith('<?xml')) return xml;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`;
}

function createWElement(doc, tagName, attrs = {}) {
  const el = doc.createElementNS(W_NS, `w:${tagName}`);
  for (const [key, val] of Object.entries(attrs)) {
    if (key === 'xml:space') {
      el.setAttributeNS(XML_NS, 'xml:space', val);
    } else {
      el.setAttributeNS(W_NS, `w:${key}`, String(val));
    }
  }
  return el;
}

function cloneRunProperties(doc, runNode) {
  for (let child = runNode.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1 && child.namespaceURI === W_NS && child.localName === 'rPr') {
      return child.cloneNode(true);
    }
  }
  return null;
}

/**
 * Split a <w:r> containing a single text node at character offset `charOffset`
 * into two sibling <w:r> elements preserving <w:rPr>.
 * Returns the newly created right-hand <w:r> (and its <w:t>).
 */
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
  const rPrClone = cloneRunProperties(doc, run);
  if (rPrClone) {
    newRun.appendChild(rPrClone);
  }
  const newT = createWElement(doc, 't', { 'xml:space': 'preserve' });
  newT.textContent = rightText;
  newRun.appendChild(newT);

  run.parentNode.insertBefore(newRun, run.nextSibling);
  return { run: newRun, tNode: newT };
}

/**
 * Normalize runs that contain multiple <w:t> children into single-<w:t> runs
 * so splitting logic is always clean and deterministic.
 */
function normalizeMultiTextRuns(doc, pNode) {
  const runs = Array.from(pNode.getElementsByTagNameNS(W_NS, 'r'));
  for (const run of runs) {
    const tNodes = [];
    for (let c = run.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 && c.namespaceURI === W_NS && c.localName === 't') {
        tNodes.push(c);
      }
    }
    if (tNodes.length <= 1) continue;

    // Split each extra <w:t> into its own sibling <w:r> with cloned <w:rPr>
    let anchor = run;
    for (let i = 1; i < tNodes.length; i++) {
      const extraT = tNodes[i];
      const newRun = createWElement(doc, 'r');
      const rPrClone = cloneRunProperties(doc, run);
      if (rPrClone) newRun.appendChild(rPrClone);
      run.removeChild(extraT);
      newRun.appendChild(extraT);
      anchor.parentNode.insertBefore(newRun, anchor.nextSibling);
      anchor = newRun;
    }
  }
}

/**
 * Resolve non-overlapping edit spans in a paragraph.
 */
function resolveEditSpans(paragraphText, paraSuggestions) {
  const spans = [];
  const usedRanges = [];

  const overlapsExisting = (start, end) =>
    usedRanges.some(([s, e]) => start < e && end > s);

  for (const sug of paraSuggestions) {
    let foundIdx = -1;

    // Prefer exact offset when provided (e.g. from Rule Engine)
    if (
      typeof sug.offset === 'number' &&
      sug.offset >= 0 &&
      paragraphText.slice(sug.offset, sug.offset + sug.original.length) === sug.original &&
      !overlapsExisting(sug.offset, sug.offset + sug.original.length)
    ) {
      foundIdx = sug.offset;
    } else {
      let searchFrom = 0;
      while (searchFrom <= paragraphText.length) {
        const idx = paragraphText.indexOf(sug.original, searchFrom);
        if (idx === -1) break;
        const end = idx + sug.original.length;
        if (!overlapsExisting(idx, end)) {
          foundIdx = idx;
          break;
        }
        searchFrom = idx + 1;
      }
    }

    if (foundIdx !== -1) {
      const end = foundIdx + sug.original.length;
      usedRanges.push([foundIdx, end]);
      spans.push({ start: foundIdx, end, suggestion: sug });
    }
  }

  // Apply from end of paragraph to start so offsets never shift for earlier edits
  spans.sort((a, b) => b.start - a.start);
  return spans;
}

function getMaxId(doc, localNames) {
  let maxId = 0;
  for (const name of localNames) {
    const els = doc.getElementsByTagNameNS(W_NS, name);
    for (let i = 0; i < els.length; i++) {
      const raw = els[i].getAttributeNS(W_NS, 'id') || els[i].getAttribute('w:id') || els[i].getAttribute('id');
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
  const sourceLabel = suggestion.source === 'rule' ? 'Rule Engine' : 'AI';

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
 * Step 2: Export modified .docx with accepted suggestions applied at <w:r> level,
 * preserving formatting, supporting Track Changes or Highlight mode, and adding Word Comments.
 *
 * @param {object} analysisResult
 * @param {Array} suggestions
 * @param {object} options
 * @param {'trackChanges'|'highlight'} options.mode
 * @returns {Promise<{ blob: Blob, fileName: string, appliedCount: number }>}
 */
export async function exportDocx(analysisResult, suggestions, options = {}) {
  const mode = options.mode === 'highlight' ? 'highlight' : 'trackChanges';
  const accepted = suggestions.filter((s) => s.accepted);

  const zip = await JSZip.loadAsync(analysisResult.arrayBuffer);
  const docXmlText = await zip.file('word/document.xml').async('string');

  const parser = new DOMParser();
  const serializer = new XMLSerializer();
  const xmlDoc = parser.parseFromString(docXmlText, 'application/xml');

  // Load or initialize word/comments.xml
  const existingCommentsFile = zip.file('word/comments.xml');
  let commentsDoc;
  if (existingCommentsFile) {
    const commentsText = await existingCommentsFile.async('string');
    commentsDoc = parser.parseFromString(commentsText, 'application/xml');
  } else {
    commentsDoc = parser.parseFromString(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="${W_NS}"/>`,
      'application/xml'
    );
  }

  let nextCommentId = getMaxId(commentsDoc, ['comment']) + 1;
  let nextRevId = getMaxId(xmlDoc, ['ins', 'del']) + 1;
  const isoDate = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  // Group accepted suggestions by paragraphIndex
  const byParagraph = new Map();
  for (const sug of accepted) {
    if (!byParagraph.has(sug.paragraphIndex)) {
      byParagraph.set(sug.paragraphIndex, []);
    }
    byParagraph.get(sug.paragraphIndex).push(sug);
  }

  const pNodes = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, 'p'));
  let appliedCount = 0;

  for (const [pIndex, paraSuggestions] of byParagraph.entries()) {
    const pNode = pNodes[pIndex];
    if (!pNode) continue;

    normalizeMultiTextRuns(xmlDoc, pNode);

    const initialEntries = collectParagraphTextNodes(pNode);
    const fullText = initialEntries.map((e) => e.text).join('');
    const spans = resolveEditSpans(fullText, paraSuggestions);

    for (const span of spans) {
      const entries = collectParagraphTextNodes(pNode);
      let cursor = 0;
      const positioned = entries.map((e) => {
        const item = { ...e, start: cursor, end: cursor + e.text.length };
        cursor += e.text.length;
        return item;
      });

      const overlapping = positioned.filter(
        (item) => item.end > span.start && item.start < span.end
      );
      if (overlapping.length === 0) continue;

      // Split end boundary first (so start entry remains intact if start & end are in the same run)
      const lastEntry = overlapping[overlapping.length - 1];
      if (span.end < lastEntry.end) {
        splitRunAtOffset(xmlDoc, lastEntry.run, lastEntry.tNode, span.end - lastEntry.start);
      }

      // Split start boundary
      const firstEntry = overlapping[0];
      let targetRuns;
      if (span.start > firstEntry.start) {
        const rightPart = splitRunAtOffset(
          xmlDoc,
          firstEntry.run,
          firstEntry.tNode,
          span.start - firstEntry.start
        );
        targetRuns = [rightPart.run, ...overlapping.slice(1).map((e) => e.run)];
      } else {
        targetRuns = overlapping.map((e) => e.run);
      }

      const anchorRun = targetRuns[0];
      const parentEl = anchorRun.parentNode;
      if (!parentEl) continue;

      const preservedRPr = cloneRunProperties(xmlDoc, anchorRun);
      const commentId = nextCommentId++;

      // Insert commentRangeStart before the edited content
      const commentStart = createWElement(xmlDoc, 'commentRangeStart', { id: commentId });
      parentEl.insertBefore(commentStart, anchorRun);

      if (mode === 'trackChanges') {
        // Build <w:del> wrapping original runs (with <w:t> converted to <w:delText>)
        const delEl = createWElement(xmlDoc, 'del', {
          id: nextRevId++,
          author: AUTHOR_NAME,
          date: isoDate,
        });

        for (const run of targetRuns) {
          if (run.parentNode) {
            run.parentNode.removeChild(run);
          }
          // Convert <w:t> to <w:delText xml:space="preserve">
          const tNodes = Array.from(run.getElementsByTagNameNS(W_NS, 't'));
          for (const tNode of tNodes) {
            const delText = createWElement(xmlDoc, 'delText', { 'xml:space': 'preserve' });
            delText.textContent = tNode.textContent;
            tNode.parentNode.replaceChild(delText, tNode);
          }
          delEl.appendChild(run);
        }

        // Build <w:ins> containing replacement run with preserved formatting
        const insEl = createWElement(xmlDoc, 'ins', {
          id: nextRevId++,
          author: AUTHOR_NAME,
          date: isoDate,
        });
        const newRun = createWElement(xmlDoc, 'r');
        if (preservedRPr) {
          newRun.appendChild(preservedRPr);
        }
        const newT = createWElement(xmlDoc, 't', { 'xml:space': 'preserve' });
        newT.textContent = span.suggestion.replacement;
        newRun.appendChild(newT);
        insEl.appendChild(newRun);

        parentEl.insertBefore(delEl, commentStart.nextSibling);
        parentEl.insertBefore(insEl, delEl.nextSibling);

        // Insert commentRangeEnd + commentReference right after <w:ins>
        const commentEnd = createWElement(xmlDoc, 'commentRangeEnd', { id: commentId });
        const refRun = createWElement(xmlDoc, 'r');
        const refRPr = createWElement(xmlDoc, 'rPr');
        refRPr.appendChild(createWElement(xmlDoc, 'rStyle', { val: 'CommentReference' }));
        refRun.appendChild(refRPr);
        refRun.appendChild(createWElement(xmlDoc, 'commentReference', { id: commentId }));

        parentEl.insertBefore(commentEnd, insEl.nextSibling);
        parentEl.insertBefore(refRun, commentEnd.nextSibling);
      } else {
        // Highlight mode: replace matched runs with highlighted run preserving formatting
        for (const run of targetRuns) {
          if (run.parentNode) {
            run.parentNode.removeChild(run);
          }
        }

        const catInfo = CATEGORIES[span.suggestion.category] || CATEGORIES.spelling;
        const newRun = createWElement(xmlDoc, 'r');
        const rPr = preservedRPr || createWElement(xmlDoc, 'rPr');

        // Remove any existing highlight inside rPr before setting the new one
        const oldHighlights = Array.from(rPr.getElementsByTagNameNS(W_NS, 'highlight'));
        for (const h of oldHighlights) {
          h.parentNode.removeChild(h);
        }
        rPr.appendChild(createWElement(xmlDoc, 'highlight', { val: catInfo.wordHighlight }));
        newRun.appendChild(rPr);

        const newT = createWElement(xmlDoc, 't', { 'xml:space': 'preserve' });
        newT.textContent = span.suggestion.replacement;
        newRun.appendChild(newT);

        parentEl.insertBefore(newRun, commentStart.nextSibling);

        const commentEnd = createWElement(xmlDoc, 'commentRangeEnd', { id: commentId });
        const refRun = createWElement(xmlDoc, 'r');
        const refRPr = createWElement(xmlDoc, 'rPr');
        refRPr.appendChild(createWElement(xmlDoc, 'rStyle', { val: 'CommentReference' }));
        refRun.appendChild(refRPr);
        refRun.appendChild(createWElement(xmlDoc, 'commentReference', { id: commentId }));

        parentEl.insertBefore(commentEnd, newRun.nextSibling);
        parentEl.insertBefore(refRun, commentEnd.nextSibling);
      }

      appendWordComment(commentsDoc, commentId, span.suggestion, isoDate);
      appliedCount += 1;
    }
  }

  // Write updated word/document.xml
  zip.file('word/document.xml', serializeXmlWithDecl(serializer, xmlDoc));

  // Write word/comments.xml and register in [Content_Types].xml & word/_rels/document.xml.rels
  if (appliedCount > 0) {
    zip.file('word/comments.xml', serializeXmlWithDecl(serializer, commentsDoc));

    const ctFile = zip.file('[Content_Types].xml');
    if (ctFile) {
      const ctText = await ctFile.async('string');
      const ctDoc = parser.parseFromString(ctText, 'application/xml');
      ensureCommentsContentType(ctDoc);
      zip.file('[Content_Types].xml', serializeXmlWithDecl(serializer, ctDoc));
    }

    const relsPath = 'word/_rels/document.xml.rels';
    const relsFile = zip.file(relsPath);
    let relsDoc;
    if (relsFile) {
      const relsText = await relsFile.async('string');
      relsDoc = parser.parseFromString(relsText, 'application/xml');
    } else {
      relsDoc = parser.parseFromString(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"/>`,
        'application/xml'
      );
    }
    ensureCommentsRelationship(relsDoc);
    zip.file(relsPath, serializeXmlWithDecl(serializer, relsDoc));
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
  });

  const baseName = (analysisResult.fileName || 'document.docx').replace(/\.docx$/i, '');
  const suffix = mode === 'trackChanges' ? 'proofread_tracked' : 'proofread_highlighted';
  const outName = `${baseName}_${suffix}.docx`;

  return { blob, fileName: outName, appliedCount };
}
