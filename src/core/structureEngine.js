import { extractPersonNames, insertSmartThaiWordBreaks } from './thaiSegmenter.js';

export const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const XML_NS = 'http://www.w3.org/XML/1998/namespace';

const NON_COALESCIBLE_RUN_CHILDREN = new Set([
  'tab',
  'br',
  'cr',
  'drawing',
  'object',
  'pict',
  'fldChar',
  'instrText',
  'commentReference',
  'footnoteReference',
  'endnoteReference',
  'sym',
  'noBreakHyphen',
  'delText',
  'pgNum',
]);

const PSEUDO_HEADING_REGEX =
  /^(?:บทที่\s*\d+|ภาคผนวก(?:\s+[ก-ฮA-Z0-9]+)?|บทคัดย่อ|สารบัญ|กิตติกรรมประกาศ|เอกสารอ้างอิง|บรรณานุกรม|ส่วนที่\s*\d+|\d+(?:\.\d+)+\s+\S+|ข้อ\s*\d+\s+\S+)/;

/**
 * Parse XML string strictly and validate against `<parsererror>`.
 * @param {string} xmlText
 * @param {string} partName
 * @returns {Document}
 */
export function parseXmlStrict(xmlText, partName = 'XML') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const errNode = doc.getElementsByTagName('parsererror')[0];
  if (errNode || !doc.documentElement) {
    throw new Error(`ไม่สามารถอ่านโครงสร้าง XML ของส่วน ${partName} ได้`);
  }
  return doc;
}

export function serializeXmlWithDecl(serializer, doc) {
  const xml = serializer.serializeToString(doc);
  if (xml.startsWith('<?xml')) return xml;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`;
}

export function createWElement(doc, tagName, attrs = {}) {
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

export function cloneRunProperties(runNode) {
  for (let child = runNode.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1 && child.namespaceURI === W_NS && child.localName === 'rPr') {
      return child.cloneNode(true);
    }
  }
  return null;
}

function getDirectChildW(node, localName) {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1 && child.namespaceURI === W_NS && child.localName === localName) {
      return child;
    }
  }
  return null;
}

function getOrCreateDirectChildW(doc, node, localName, insertFirst = false) {
  let el = getDirectChildW(node, localName);
  if (!el) {
    el = createWElement(doc, localName);
    if (insertFirst && node.firstChild) {
      node.insertBefore(el, node.firstChild);
    } else {
      node.appendChild(el);
    }
  }
  return el;
}

function isSimpleTextRun(runNode) {
  let tCount = 0;
  for (let c = runNode.firstChild; c; c = c.nextSibling) {
    if (c.nodeType !== 1) continue;
    if (c.namespaceURI !== W_NS) return false;
    if (c.localName === 'rPr') continue;
    if (c.localName === 't') {
      tCount += 1;
      continue;
    }
    if (NON_COALESCIBLE_RUN_CHILDREN.has(c.localName)) return false;
    return false;
  }
  return tCount === 1;
}

let sharedXmlSerializer = null;
function getSharedSerializer() {
  if (!sharedXmlSerializer && typeof XMLSerializer !== 'undefined') {
    sharedXmlSerializer = new XMLSerializer();
  }
  return sharedXmlSerializer;
}

function getRPrSignature(runNode, serializer) {
  const rPr = getDirectChildW(runNode, 'rPr');
  if (!rPr) return '';
  return serializer.serializeToString(rPr);
}

/**
 * Safely coalesce adjacent `<w:r>` siblings with identical formatting (`<w:rPr>`)
 * so Word's fragmented Thai character/syllable runs become whole words before segmentation.
 */
export function coalesceParagraphRuns(pNode) {
  const serializer = getSharedSerializer() || new XMLSerializer();
  const containers = [pNode];
  for (let c = pNode.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && c.namespaceURI === W_NS && c.localName === 'hyperlink') {
      containers.push(c);
    }
  }

  for (const container of containers) {
    let cur = container.firstChild;
    let curSig = null;
    while (cur) {
      const next = cur.nextSibling;
      if (
        cur.nodeType === 1 &&
        cur.namespaceURI === W_NS &&
        cur.localName === 'r' &&
        next &&
        next.nodeType === 1 &&
        next.namespaceURI === W_NS &&
        next.localName === 'r' &&
        isSimpleTextRun(cur) &&
        isSimpleTextRun(next)
      ) {
        if (curSig === null) {
          curSig = getRPrSignature(cur, serializer);
        }
        const nextSig = getRPrSignature(next, serializer);
        if (curSig === nextSig) {
          const curT = getDirectChildW(cur, 't');
          const nextT = getDirectChildW(next, 't');
          if (curT && nextT) {
            curT.textContent = `${curT.textContent || ''}${nextT.textContent || ''}`;
            curT.setAttributeNS(XML_NS, 'xml:space', 'preserve');
            container.removeChild(next);
            continue;
          }
        }
      }
      cur = next;
      curSig = null;
    }
  }
}

/**
 * Collect editable `<w:t>` entries plus `<w:tab/>` / `<w:br/>` virtual separators
 * so words separated by tabs or line breaks are never glued together.
 * @param {Element} pNode
 */
export function collectParagraphTextEntries(pNode) {
  const entries = [];

  function walk(node) {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType !== 1) continue;
      const ln = child.localName;
      const ns = child.namespaceURI;

      if (ns === W_NS) {
        if (ln === 'p' || ln === 'del' || ln === 'instrText' || ln === 'fldSimple') {
          continue;
        }
        if (ln === 'r') {
          for (let rChild = child.firstChild; rChild; rChild = rChild.nextSibling) {
            if (rChild.nodeType !== 1 || rChild.namespaceURI !== W_NS) continue;
            if (rChild.localName === 't') {
              const text = rChild.textContent || '';
              if (text.length > 0) {
                entries.push({ kind: 'text', run: child, tNode: rChild, text });
              }
            } else if (rChild.localName === 'tab') {
              entries.push({ kind: 'separator', sepType: 'tab', run: child, node: rChild, text: '\t' });
            } else if (rChild.localName === 'br' || rChild.localName === 'cr') {
              entries.push({ kind: 'separator', sepType: 'br', run: child, node: rChild, text: '\n' });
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

export function getParagraphText(pNode) {
  return collectParagraphTextEntries(pNode)
    .map((e) => e.text)
    .join('');
}

/**
 * Parse `word/styles.xml` into a lookup map of styleId -> { styleId, name, headingLevel }.
 * @param {string|null|undefined} stylesXmlText
 */
export function extractStylesMap(stylesXmlText) {
  const map = new Map();
  if (!stylesXmlText) return map;

  try {
    const doc = parseXmlStrict(stylesXmlText, 'word/styles.xml');
    const styleEls = Array.from(doc.getElementsByTagNameNS(W_NS, 'style'));

    for (const st of styleEls) {
      if (st.getAttributeNS(W_NS, 'type') !== 'paragraph' && st.getAttribute('w:type') !== 'paragraph') {
        continue;
      }
      const styleId = st.getAttributeNS(W_NS, 'styleId') || st.getAttribute('w:styleId') || '';
      if (!styleId) continue;

      const nameEl = getDirectChildW(st, 'name');
      const nameVal = nameEl?.getAttributeNS(W_NS, 'val') || nameEl?.getAttribute('w:val') || '';

      const pPr = getDirectChildW(st, 'pPr');
      const outlineEl = pPr ? getDirectChildW(pPr, 'outlineLvl') : null;
      const outlineRaw = outlineEl?.getAttributeNS(W_NS, 'val') || outlineEl?.getAttribute('w:val');
      const outlineNum = outlineRaw !== undefined && outlineRaw !== null ? Number.parseInt(outlineRaw, 10) : NaN;

      let headingLevel = 0;
      if (Number.isFinite(outlineNum) && outlineNum >= 0 && outlineNum <= 5) {
        headingLevel = outlineNum + 1;
      } else {
        const match = /^(?:Heading|heading)\s*([1-6])$/i.exec(nameVal) || /^Heading([1-6])$/i.exec(styleId);
        if (match) {
          headingLevel = Number.parseInt(match[1], 10);
        }
      }

      map.set(styleId, { styleId, name: nameVal || styleId, headingLevel });
    }
  } catch {
    return map;
  }

  return map;
}

function getParagraphHeadingInfo(pNode, stylesMap, text) {
  const pPr = getDirectChildW(pNode, 'pPr');
  const pStyleEl = pPr ? getDirectChildW(pPr, 'pStyle') : null;
  const styleId = pStyleEl?.getAttributeNS(W_NS, 'val') || pStyleEl?.getAttribute('w:val') || '';
  const outlineEl = pPr ? getDirectChildW(pPr, 'outlineLvl') : null;
  const outlineRaw = outlineEl?.getAttributeNS(W_NS, 'val') || outlineEl?.getAttribute('w:val');
  const outlineNum = outlineRaw !== undefined && outlineRaw !== null ? Number.parseInt(outlineRaw, 10) : NaN;

  let level = 0;
  if (Number.isFinite(outlineNum) && outlineNum >= 0 && outlineNum <= 5) {
    level = outlineNum + 1;
  } else if (styleId && stylesMap.has(styleId)) {
    level = stylesMap.get(styleId).headingLevel || 0;
  } else {
    const match = /^Heading([1-6])$/i.exec(styleId);
    if (match) level = Number.parseInt(match[1], 10);
  }

  const hasKeepNext = Boolean(pPr && getDirectChildW(pPr, 'keepNext'));
  const hasNumPr = Boolean(pPr && getDirectChildW(pPr, 'numPr'));

  // Inspect run formatting to spot pseudo-headings (bold / large font without Heading style)
  let isAllBold = false;
  let maxHalfPt = 0;
  const runs = Array.from(pNode.getElementsByTagNameNS(W_NS, 'r'));
  if (runs.length > 0) {
    let textRuns = 0;
    let boldRuns = 0;
    for (const r of runs) {
      if (!getDirectChildW(r, 't')) continue;
      textRuns += 1;
      const rPr = getDirectChildW(r, 'rPr');
      if (rPr && getDirectChildW(rPr, 'b')) {
        boldRuns += 1;
      }
      const szEl = rPr ? getDirectChildW(rPr, 'szCs') || getDirectChildW(rPr, 'sz') : null;
      const szRaw = szEl?.getAttributeNS(W_NS, 'val') || szEl?.getAttribute('w:val');
      const szNum = szRaw ? Number.parseInt(szRaw, 10) : 0;
      if (szNum > maxHalfPt) maxHalfPt = szNum;
    }
    isAllBold = textRuns > 0 && boldRuns === textRuns;
  }

  let isInTable = false;
  for (let p = pNode.parentNode; p; p = p.parentNode) {
    if (p.nodeType === 1 && p.namespaceURI === W_NS && p.localName === 'tc') {
      isInTable = true;
      break;
    }
  }

  const trimmed = (text || '').trim();
  let pseudoLevel = 0;
  if (
    level === 0 &&
    !isInTable &&
    !hasNumPr &&
    trimmed.length >= 3 &&
    trimmed.length <= 90 &&
    !/[。.!?]$/.test(trimmed)
  ) {
    if (PSEUDO_HEADING_REGEX.test(trimmed) && (isAllBold || maxHalfPt >= 32)) {
      pseudoLevel = /^\d+\.\d+\.\d+/.test(trimmed) ? 3 : /^\d+\.\d+/.test(trimmed) ? 2 : 1;
    } else if (isAllBold && maxHalfPt >= 36 && trimmed.length <= 60) {
      pseudoLevel = 1;
    }
  }

  return {
    styleId,
    level,
    pseudoLevel,
    hasKeepNext,
    isInTable,
  };
}

function paragraphHasThaiLang(pNode) {
  const runs = Array.from(pNode.getElementsByTagNameNS(W_NS, 'r'));
  for (const r of runs) {
    const rPr = getDirectChildW(r, 'rPr');
    const langEl = rPr ? getDirectChildW(rPr, 'lang') : null;
    if (!langEl) continue;
    const val = langEl.getAttributeNS(W_NS, 'val') || langEl.getAttribute('w:val') || '';
    const bidi = langEl.getAttributeNS(W_NS, 'bidi') || langEl.getAttribute('w:bidi') || '';
    const ea = langEl.getAttributeNS(W_NS, 'eastAsia') || langEl.getAttribute('w:eastAsia') || '';
    if (/th-TH/i.test(val) || /th-TH/i.test(bidi) || /th-TH/i.test(ea)) {
      return true;
    }
  }
  return false;
}

/**
 * Analyze OOXML document structure across `word/document.xml` and auxiliary parts.
 * Builds the Document Outline Tree and Structural Health Diagnostics.
 */
export function analyzeDocumentStructure(partDocs, stylesMap) {
  const mainDoc = partDocs.get('word/document.xml');
  const headings = [];
  const pseudoHeadings = [];
  let skippedHeadingLevels = 0;
  let orphanHeadingsCount = 0;
  let missingThaiLangCount = 0;
  let thaiDigitsCount = 0;
  let arabicDigitsCount = 0;
  let prevHeadingLevel = 0;

  if (mainDoc) {
    const pNodes = Array.from(mainDoc.getElementsByTagNameNS(W_NS, 'p'));
    pNodes.forEach((pNode, paragraphIndex) => {
      const text = getParagraphText(pNode);
      const trimmed = text.trim();
      if (!trimmed) return;

      const thaiMatches = trimmed.match(/[๐-๙]+/g);
      if (thaiMatches) thaiDigitsCount += thaiMatches.length;
      const arabicMatches = trimmed.match(/\d+/g);
      if (arabicMatches) arabicDigitsCount += arabicMatches.length;

      if (/[ก-๛]/.test(trimmed) && !paragraphHasThaiLang(pNode)) {
        missingThaiLangCount += 1;
      }

      const info = getParagraphHeadingInfo(pNode, stylesMap, trimmed);
      if (info.level > 0) {
        if (prevHeadingLevel > 0 && info.level > prevHeadingLevel + 1) {
          skippedHeadingLevels += 1;
        }
        if (!info.hasKeepNext) {
          orphanHeadingsCount += 1;
        }
        prevHeadingLevel = info.level;
        headings.push({
          id: `h_${paragraphIndex}`,
          level: info.level,
          text: trimmed.slice(0, 120),
          paragraphIndex,
          partPath: 'word/document.xml',
          isPseudo: false,
          hasKeepNext: info.hasKeepNext,
        });
      } else if (info.pseudoLevel > 0) {
        pseudoHeadings.push({
          id: `ph_${paragraphIndex}`,
          level: info.pseudoLevel,
          text: trimmed.slice(0, 120),
          paragraphIndex,
          partPath: 'word/document.xml',
          isPseudo: true,
          hasKeepNext: info.hasKeepNext,
        });
      }
    });
  }

  let totalTables = 0;
  let tablesMissingHeaderCount = 0;
  let tableRowsMissingCantSplitCount = 0;

  if (mainDoc) {
    const tables = Array.from(mainDoc.getElementsByTagNameNS(W_NS, 'tbl'));
    totalTables = tables.length;

    for (const tbl of tables) {
      const rows = [];
      for (let c = tbl.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 1 && c.namespaceURI === W_NS && c.localName === 'tr') {
          rows.push(c);
        }
      }
      if (rows.length >= 2) {
        const firstTrPr = getDirectChildW(rows[0], 'trPr');
        if (!firstTrPr || !getDirectChildW(firstTrPr, 'tblHeader')) {
          tablesMissingHeaderCount += 1;
        }
      }
      for (const row of rows) {
        const trPr = getDirectChildW(row, 'trPr');
        if (!trPr || !getDirectChildW(trPr, 'cantSplit')) {
          tableRowsMissingCantSplitCount += 1;
        }
      }
    }
  }

  let headerFooterPartsCount = 0;
  let footnotePartsCount = 0;
  for (const partPath of partDocs.keys()) {
    if (/^word\/(header|footer)\d+\.xml$/i.test(partPath)) headerFooterPartsCount += 1;
    if (/^word\/(footnotes|endnotes)\.xml$/i.test(partPath)) footnotePartsCount += 1;
  }

  const tabBlocks = mainDoc ? detectTabAlignedBlocks(mainDoc, stylesMap) : [];
  const tabColumnBlocksCount = tabBlocks.length;
  const misalignedTabBlocksCount = tabBlocks.filter((b) => b.needsAlignment).length;

  const combinedOutline = [...headings, ...pseudoHeadings].sort(
    (a, b) => a.paragraphIndex - b.paragraphIndex
  );

  return {
    headings: combinedOutline,
    diagnostics: {
      realHeadingsCount: headings.length,
      pseudoHeadingsCount: pseudoHeadings.length,
      skippedHeadingLevels,
      orphanHeadingsCount,
      totalTables,
      tablesMissingHeaderCount,
      tableRowsMissingCantSplitCount,
      missingThaiLangCount,
      headerFooterPartsCount,
      footnotePartsCount,
      tabColumnBlocksCount,
      misalignedTabBlocksCount,
      mixedNumerals: {
        thaiDigitsCount,
        arabicDigitsCount,
        isMixed: thaiDigitsCount > 0 && arabicDigitsCount > 0,
      },
    },
  };
}

function ensureHeadingStylesInStylesDoc(stylesDoc) {
  if (!stylesDoc?.documentElement) return;
  const existingIds = new Set();
  for (const st of Array.from(stylesDoc.getElementsByTagNameNS(W_NS, 'style'))) {
    const id = st.getAttributeNS(W_NS, 'styleId') || st.getAttribute('w:styleId');
    if (id) existingIds.add(id);
  }

  for (const level of [1, 2, 3]) {
    const styleId = `Heading${level}`;
    if (existingIds.has(styleId)) continue;

    const styleEl = createWElement(stylesDoc, 'style', { type: 'paragraph', styleId });
    styleEl.appendChild(createWElement(stylesDoc, 'name', { val: `heading ${level}` }));
    styleEl.appendChild(createWElement(stylesDoc, 'basedOn', { val: 'Normal' }));
    styleEl.appendChild(createWElement(stylesDoc, 'next', { val: 'Normal' }));

    const pPr = createWElement(stylesDoc, 'pPr');
    pPr.appendChild(createWElement(stylesDoc, 'keepNext'));
    pPr.appendChild(createWElement(stylesDoc, 'keepLines'));
    pPr.appendChild(createWElement(stylesDoc, 'outlineLvl', { val: level - 1 }));
    styleEl.appendChild(pPr);

    const rPr = createWElement(stylesDoc, 'rPr');
    rPr.appendChild(createWElement(stylesDoc, 'b'));
    rPr.appendChild(createWElement(stylesDoc, 'bCs'));
    styleEl.appendChild(rPr);

    stylesDoc.documentElement.appendChild(styleEl);
  }
}

function isProtectedOrDeletedRun(runNode) {
  for (let p = runNode.parentNode; p; p = p.parentNode) {
    if (
      p.nodeType === 1 &&
      p.namespaceURI === W_NS &&
      (p.localName === 'del' || p.localName === 'fldSimple')
    ) {
      return true;
    }
    if (p.nodeType === 1 && p.namespaceURI === W_NS && p.localName === 'p') {
      break;
    }
  }
  for (let c = runNode.firstChild; c; c = c.nextSibling) {
    if (
      c.nodeType === 1 &&
      c.namespaceURI === W_NS &&
      (c.localName === 'fldChar' || c.localName === 'instrText' || c.localName === 'delText')
    ) {
      return true;
    }
  }
  return false;
}

function setRunThaiLang(doc, runNode) {
  if (isProtectedOrDeletedRun(runNode)) return;
  const rPr = getOrCreateDirectChildW(doc, runNode, 'rPr', true);
  let langEl = getDirectChildW(rPr, 'lang');
  if (!langEl) {
    langEl = createWElement(doc, 'lang');
    rPr.appendChild(langEl);
  }
  langEl.setAttributeNS(W_NS, 'w:val', 'th-TH');
  langEl.setAttributeNS(W_NS, 'w:eastAsia', 'th-TH');
  langEl.setAttributeNS(W_NS, 'w:bidi', 'th-TH');
}

function setRunFontAndSize(doc, runNode, fontName, halfPt) {
  if (isProtectedOrDeletedRun(runNode)) return;
  const rPr = getOrCreateDirectChildW(doc, runNode, 'rPr', true);
  let rFonts = getDirectChildW(rPr, 'rFonts');
  if (!rFonts) {
    rFonts = createWElement(doc, 'rFonts');
    rPr.insertBefore(rFonts, rPr.firstChild);
  }
  rFonts.setAttributeNS(W_NS, 'w:ascii', fontName);
  rFonts.setAttributeNS(W_NS, 'w:hAnsi', fontName);
  rFonts.setAttributeNS(W_NS, 'w:cs', fontName);

  if (Number.isFinite(halfPt) && halfPt > 0) {
    const szEl = getOrCreateDirectChildW(doc, rPr, 'sz', false);
    szEl.setAttributeNS(W_NS, 'w:val', String(halfPt));
    const szCsEl = getOrCreateDirectChildW(doc, rPr, 'szCs', false);
    szCsEl.setAttributeNS(W_NS, 'w:val', String(halfPt));
  }
}

// ============================================================================
// Precision Tab-Column Auto-Alignment Engine (for Thai orders / rosters)
// ============================================================================

const THAI_ZERO_WIDTH_MARKS = /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u200B\u00AD\uFEFF]$/;
const THAI_NARROW_CHARS = /^[เแโใไาำะปฝฟจ]$/;
const NARROW_LATIN_OR_PUNCT = /^[ .,;:'"!|ilIjt1()[\]]$/;

const ROSTER_ROLE_AFTER_PERSON_REGEX =
  /^( )((?:ผู้อำนวยการ|รองผู้อำนวยการ|ผู้ช่วยผู้อำนวยการ|ครูช่วยสอน|ครูผู้ช่วย|ครู|อาจารย์|ประธานกรรมการ|รองประธานกรรมการ|กรรมการและเลขานุการ|กรรมการ|เลขานุการ|ผู้ช่วยเลขานุการ|หัวหน้า|เจ้าหน้าที่|พนักงาน|\().*)$/;

const ROSTER_SECOND_ROLE_REGEX =
  /^(ผู้อำนวยการ\S*|รองผู้อำนวยการ\S*|ผู้ช่วยผู้อำนวยการ\S*|ครูช่วยสอน|ครูผู้ช่วย|ครู|อาจารย์\S*|เจ้าหน้าที่\S*|พนักงาน\S*)( )((?:ประธานกรรมการ|รองประธานกรรมการ|กรรมการและเลขานุการ|กรรมการ|เลขานุการ|ผู้ช่วยเลขานุการ)\b.*)$/;

/**
 * Estimate visual width of Thai + mixed text in twips (`1 pt = 20 twips`)
 * accounting for zero-width combining vowels/tone marks and narrow Thai glyphs.
 * @param {string} text
 * @param {number} [halfPt=32]
 * @returns {number}
 */
export function estimateThaiTextWidthTwips(text, halfPt = 32) {
  if (!text) return 0;
  const pt = Math.max(16, Math.min(72, halfPt)) / 2;
  const emTwips = pt * 20;

  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (THAI_ZERO_WIDTH_MARKS.test(ch)) continue;
    if (NARROW_LATIN_OR_PUNCT.test(ch)) {
      units += 0.28;
    } else if (THAI_NARROW_CHARS.test(ch)) {
      units += 0.42;
    } else if (/[ก-๛]/.test(ch)) {
      units += 0.52;
    } else if (/[A-Z0-9]/.test(ch)) {
      units += 0.56;
    } else {
      units += 0.48;
    }
  }
  return Math.round(units * emTwips);
}

function getParagraphIndTwips(pNode) {
  const pPr = getDirectChildW(pNode, 'pPr');
  const ind = pPr ? getDirectChildW(pPr, 'ind') : null;
  if (!ind) return { leftTwips: 0, firstLineTwips: 0 };

  const leftRaw =
    ind.getAttributeNS(W_NS, 'left') ||
    ind.getAttribute('w:left') ||
    ind.getAttributeNS(W_NS, 'start') ||
    ind.getAttribute('w:start');
  const firstRaw = ind.getAttributeNS(W_NS, 'firstLine') || ind.getAttribute('w:firstLine');
  const hangRaw = ind.getAttributeNS(W_NS, 'hanging') || ind.getAttribute('w:hanging');

  const leftTwips = leftRaw ? Number.parseInt(leftRaw, 10) || 0 : 0;
  let firstLineTwips = firstRaw ? Number.parseInt(firstRaw, 10) || 0 : 0;
  if (!firstLineTwips && hangRaw) {
    firstLineTwips = -(Number.parseInt(hangRaw, 10) || 0);
  }
  return { leftTwips, firstLineTwips };
}

function getParagraphHalfPt(pNode) {
  const runs = Array.from(pNode.getElementsByTagNameNS(W_NS, 'r'));
  for (const r of runs) {
    const rPr = getDirectChildW(r, 'rPr');
    if (!rPr) continue;
    const szEl = getDirectChildW(rPr, 'szCs') || getDirectChildW(rPr, 'sz');
    const raw = szEl?.getAttributeNS(W_NS, 'val') || szEl?.getAttribute('w:val');
    const num = raw ? Number.parseInt(raw, 10) : 0;
    if (num >= 16 && num <= 72) return num;
  }
  return 32; // 16pt default (TH Sarabun New standard)
}

function getParagraphExplicitTabs(pNode) {
  const pPr = getDirectChildW(pNode, 'pPr');
  const tabs = pPr ? getDirectChildW(pPr, 'tabs') : null;
  if (!tabs) return [];
  const stops = [];
  for (let c = tabs.firstChild; c; c = c.nextSibling) {
    if (c.nodeType !== 1 || c.namespaceURI !== W_NS || c.localName !== 'tab') continue;
    const val = c.getAttributeNS(W_NS, 'val') || c.getAttribute('w:val') || 'left';
    if (val === 'clear') continue;
    const posRaw = c.getAttributeNS(W_NS, 'pos') || c.getAttribute('w:pos');
    const pos = posRaw ? Number.parseInt(posRaw, 10) : NaN;
    if (Number.isFinite(pos)) stops.push(pos);
  }
  return stops.sort((a, b) => a - b);
}

/**
 * Inspect a paragraph for multi-column tab/roster structure (2–4 columns).
 * Handles inconsistent tab counts, mixed spaces+tabs, stray leading spaces,
 * and missing tabs after long person names.
 * @param {Element} pNode
 * @param {Map} stylesMap
 */
export function detectParagraphColumns(pNode, stylesMap = new Map()) {
  const entries = collectParagraphTextEntries(pNode);
  const rawText = entries.map((e) => e.text).join('');
  if (!rawText || !rawText.trim()) return null;

  const info = getParagraphHeadingInfo(pNode, stylesMap, rawText);
  if (info.isInTable || info.level > 0 || info.pseudoLevel > 0) return null;

  const pPr = getDirectChildW(pNode, 'pPr');
  const jc = pPr ? getDirectChildW(pPr, 'jc') : null;
  const jcVal = jc?.getAttributeNS(W_NS, 'val') || jc?.getAttribute('w:val') || '';
  if (jcVal === 'center' || jcVal === 'right') return null;

  const hasNumPr = Boolean(pPr && getDirectChildW(pPr, 'numPr'));
  const leadMatch = /^([ \t]*)/.exec(rawText);
  const leadStr = leadMatch ? leadMatch[1] : '';
  const leadTabs = (leadStr.match(/\t/g) || []).length;
  const leadSpaces = (leadStr.match(/ /g) || []).length;
  const bodyStart = leadStr.length;

  const trailMatch = /([ \t]*)$/.exec(rawText);
  const bodyEnd = trailMatch ? rawText.length - trailMatch[1].length : rawText.length;
  if (bodyStart >= bodyEnd) return null;

  const bodyText = rawText.slice(bodyStart, bodyEnd);
  // Skip lines with line breaks
  if (bodyText.includes('\n')) return null;

  const explicitSeps = [];
  const sepRegex = / *\t+ *| {2,}/g;
  let m;
  while ((m = sepRegex.exec(bodyText)) !== null) {
    explicitSeps.push({
      start: bodyStart + m.index,
      end: bodyStart + m.index + m[0].length,
      hasTab: m[0].includes('\t'),
      tabCount: (m[0].match(/\t/g) || []).length,
    });
  }

  // Build initial segments
  let segments = [];
  let cursor = bodyStart;
  for (const sep of explicitSeps) {
    if (sep.start > cursor) {
      segments.push({ start: cursor, end: sep.start, text: rawText.slice(cursor, sep.start) });
    }
    cursor = sep.end;
  }
  if (cursor < bodyEnd) {
    segments.push({ start: cursor, end: bodyEnd, text: rawText.slice(cursor, bodyEnd) });
  }

  // Smart Thai Roster Role Split: catch missing Tab after person surname or before committee role
  const seps = [...explicitSeps];
  let didSmartSplit = true;
  while (didSmartSplit && segments.length < 4) {
    didSmartSplit = false;
    const nextSegments = [];

    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      let splitAt = null;

      if (sIdx === 0) {
        const persons = extractPersonNames(seg.text);
        if (persons.length === 1 && persons[0].end < seg.text.length) {
          const tail = seg.text.slice(persons[0].end);
          if (ROSTER_ROLE_AFTER_PERSON_REGEX.test(tail)) {
            splitAt = {
              sepStart: seg.start + persons[0].end,
              sepEnd: seg.start + persons[0].end + 1,
            };
          }
        }
      }

      if (!splitAt && sIdx >= 1 && segments.length < 3) {
        const mRole = ROSTER_SECOND_ROLE_REGEX.exec(seg.text);
        if (mRole) {
          const offsetInSeg = mRole[1].length;
          splitAt = {
            sepStart: seg.start + offsetInSeg,
            sepEnd: seg.start + offsetInSeg + 1,
          };
        }
      }

      if (splitAt) {
        nextSegments.push({
          start: seg.start,
          end: splitAt.sepStart,
          text: rawText.slice(seg.start, splitAt.sepStart),
        });
        nextSegments.push({
          start: splitAt.sepEnd,
          end: seg.end,
          text: rawText.slice(splitAt.sepEnd, seg.end),
        });
        seps.push({
          start: splitAt.sepStart,
          end: splitAt.sepEnd,
          hasTab: false,
          tabCount: 0,
        });
        didSmartSplit = true;
        for (let k = sIdx + 1; k < segments.length; k++) {
          nextSegments.push(segments[k]);
        }
        break;
      }

      nextSegments.push(seg);
    }

    segments = nextSegments;
  }

  seps.sort((a, b) => a.start - b.start);

  if (segments.length < 2 || segments.length > 4) return null;
  if (segments.some((s) => !s.text.trim())) return null;

  // Require either at least one explicit tab OR roster/numbered-item multi-column cue
  const hasAnyTab = seps.some((s) => s.hasTab);
  const hasRosterCue =
    hasNumPr ||
    /^\s*[๐-๙\d]+(?:\.[๐-๙\d]+)*\.?\s+/.test(bodyText) ||
    extractPersonNames(bodyText).length > 0;

  if (!hasAnyTab && !hasRosterCue) return null;

  // Avoid misclassifying ordinary prose sentences that just happen to have a double space
  if (!hasAnyTab && segments.every((s) => s.text.length > 65)) return null;

  const { leftTwips, firstLineTwips } = getParagraphIndTwips(pNode);

  return {
    pNode,
    rawText,
    bodyStart,
    leadTabs,
    leadSpaces,
    hasNumPr,
    leftTwips,
    firstLineTwips,
    halfPt: getParagraphHalfPt(pNode),
    explicitTabs: getParagraphExplicitTabs(pNode),
    columns: segments.map((s) => ({ ...s, text: s.text.trim() })),
    seps,
  };
}

/**
 * Group consecutive paragraphs with identical column counts (2–4) into tab-aligned blocks.
 */
export function detectTabAlignedBlocks(xmlDoc, stylesMap = new Map()) {
  const pNodes = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, 'p'));
  const blocks = [];
  let current = [];
  let currentColCount = 0;

  const flush = () => {
    if (current.length >= 2) {
      const sepTabCounts = new Set();
      const leftInds = new Set();
      const leadTabsSet = new Set();
      const tabDefs = new Set();
      let hasLeadSpaces = false;
      let hasSpaceOnlySep = false;

      for (const row of current) {
        if (row.leadSpaces > 0) hasLeadSpaces = true;
        leftInds.add(row.leftTwips);
        leadTabsSet.add(row.leadTabs);
        tabDefs.add(row.explicitTabs.join(','));
        for (const sep of row.seps) {
          sepTabCounts.add(sep.tabCount);
          if (!sep.hasTab) hasSpaceOnlySep = true;
        }
      }

      const needsAlignment =
        hasLeadSpaces ||
        hasSpaceOnlySep ||
        sepTabCounts.size > 1 ||
        sepTabCounts.has(0) ||
        Array.from(sepTabCounts).some((n) => n > 1) ||
        leftInds.size > 1 ||
        leadTabsSet.size > 1 ||
        tabDefs.size > 1 ||
        (tabDefs.size === 1 && tabDefs.has(''));

      blocks.push({
        rows: current,
        colCount: currentColCount,
        needsAlignment,
      });
    }
    current = [];
    currentColCount = 0;
  };

  for (const pNode of pNodes) {
    const row = detectParagraphColumns(pNode, stylesMap);
    if (!row) {
      flush();
      continue;
    }
    if (current.length > 0 && row.columns.length !== currentColCount) {
      flush();
    }
    current.push(row);
    currentColCount = row.columns.length;
  }
  flush();

  return blocks;
}

function getUsablePageWidthTwips(xmlDoc) {
  const sectPr = xmlDoc.getElementsByTagNameNS(W_NS, 'sectPr')[0];
  if (!sectPr) return 9071;
  const pgSz = getDirectChildW(sectPr, 'pgSz');
  const pgMar = getDirectChildW(sectPr, 'pgMar');
  const pageW = Number.parseInt(pgSz?.getAttributeNS(W_NS, 'w') || pgSz?.getAttribute('w:w') || '11906', 10) || 11906;
  const leftM = Number.parseInt(pgMar?.getAttributeNS(W_NS, 'left') || pgMar?.getAttribute('w:left') || '1701', 10) || 1701;
  const rightM = Number.parseInt(pgMar?.getAttributeNS(W_NS, 'right') || pgMar?.getAttribute('w:right') || '1134', 10) || 1134;
  return Math.max(4000, pageW - leftM - rightM);
}

function snapTwips180(twips) {
  return Math.ceil(twips / 180) * 180;
}

function medianNumber(nums) {
  if (!nums || nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function isolateMixedRunsInParagraph(doc, pNode) {
  const runs = Array.from(pNode.getElementsByTagNameNS(W_NS, 'r'));
  for (const run of runs) {
    const contentNodes = [];
    for (let c = run.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      if (c.namespaceURI === W_NS && c.localName === 'rPr') continue;
      contentNodes.push(c);
    }
    if (contentNodes.length <= 1) continue;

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

function isInsideElementTag(node, pNode, localName) {
  for (let cur = node; cur && cur !== pNode; cur = cur.parentNode) {
    if (cur.nodeType === 1 && cur.namespaceURI === W_NS && cur.localName === localName) {
      return true;
    }
  }
  return false;
}

function createTabRunFromRef(doc, refRun) {
  const r = createWElement(doc, 'r');
  if (refRun) {
    const rPrClone = cloneRunProperties(refRun);
    if (rPrClone) r.appendChild(rPrClone);
  }
  r.appendChild(createWElement(doc, 'tab'));
  return r;
}

function splitTextEntryAt(doc, entry, localOffset) {
  const fullText = entry.text || '';
  if (localOffset <= 0 || localOffset >= fullText.length) return null;
  const left = fullText.slice(0, localOffset);
  const right = fullText.slice(localOffset);
  entry.tNode.textContent = left;
  entry.tNode.setAttributeNS(XML_NS, 'xml:space', 'preserve');

  const rightRun = createWElement(doc, 'r');
  const rPrClone = cloneRunProperties(entry.run);
  if (rPrClone) rightRun.appendChild(rPrClone);
  const rightT = createWElement(doc, 't', { 'xml:space': 'preserve' });
  rightT.textContent = right;
  rightRun.appendChild(rightT);

  entry.run.parentNode.insertBefore(rightRun, entry.run.nextSibling);
  return { run: rightRun, tNode: rightT };
}

function rewriteSpanWithTabs(doc, pNode, repStart, repEnd, tabCount) {
  const entries = collectParagraphTextEntries(pNode);
  let cursor = 0;
  const positioned = entries.map((e) => {
    const item = { ...e, start: cursor, end: cursor + e.text.length };
    cursor += e.text.length;
    return item;
  });

  const overlapping = positioned.filter((e) => e.end > repStart && e.start < repEnd);

  if (overlapping.length === 0) {
    if (tabCount <= 0) return;
    // Inserting leading tab(s) at offset 0 before first run
    let firstRun = null;
    for (let c = pNode.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 && c.namespaceURI === W_NS && c.localName === 'r') {
        firstRun = c;
        break;
      }
    }
    const anchor = firstRun || null;
    for (let i = 0; i < tabCount; i++) {
      pNode.insertBefore(createTabRunFromRef(doc, firstRun), anchor);
    }
    return;
  }

  if (overlapping.some((e) => isInsideElementTag(e.run, pNode, 'ins'))) {
    return;
  }

  // Case 1: Single <w:t> entry strictly contains both sides of [repStart, repEnd)
  if (
    overlapping.length === 1 &&
    overlapping[0].kind === 'text' &&
    overlapping[0].start < repStart &&
    overlapping[0].end > repEnd
  ) {
    const single = overlapping[0];
    const rightPart = splitTextEntryAt(doc, single, repEnd - single.start);
    single.tNode.textContent = single.text.slice(0, repStart - single.start);
    single.tNode.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    const parent = single.run.parentNode;
    const anchor = rightPart ? rightPart.run : single.run.nextSibling;
    for (let i = 0; i < tabCount; i++) {
      parent.insertBefore(createTabRunFromRef(doc, single.run), anchor);
    }
    return;
  }

  // Case 2: Multiple runs or exact boundary runs
  const firstParent = overlapping[0].run?.parentNode;
  if (!firstParent || overlapping.some((e) => e.run?.parentNode !== firstParent)) {
    return;
  }

  const runsToRemove = [];
  let refRun = overlapping[0].run;
  let insertionAnchor = overlapping[overlapping.length - 1].run.nextSibling;

  for (const entry of overlapping) {
    if (entry.kind === 'text') {
      const keepLeft = entry.start < repStart ? entry.text.slice(0, repStart - entry.start) : '';
      const keepRight = entry.end > repEnd ? entry.text.slice(repEnd - entry.start) : '';

      if (keepLeft.length > 0) {
        entry.tNode.textContent = keepLeft;
        entry.tNode.setAttributeNS(XML_NS, 'xml:space', 'preserve');
        refRun = entry.run;
      } else if (keepRight.length > 0) {
        entry.tNode.textContent = keepRight;
        entry.tNode.setAttributeNS(XML_NS, 'xml:space', 'preserve');
        insertionAnchor = entry.run;
      } else {
        runsToRemove.push(entry.run);
      }
    } else if (entry.sepType === 'tab') {
      runsToRemove.push(entry.run);
    }
  }

  for (let i = 0; i < tabCount; i++) {
    firstParent.insertBefore(createTabRunFromRef(doc, refRun), insertionAnchor);
  }

  for (const r of runsToRemove) {
    if (r.parentNode === firstParent) {
      firstParent.removeChild(r);
    }
  }
}

/**
 * Automatically align all multi-column tab/roster blocks in `word/document.xml`
 * by setting uniform `<w:tabs>` stop positions in `<w:pPr>` and normalizing
 * column separators to exact single `<w:tab/>` runs.
 */
export function alignTabColumnsInDoc(xmlDoc, stylesMap = new Map()) {
  const blocks = detectTabAlignedBlocks(xmlDoc, stylesMap);
  if (blocks.length === 0) return 0;

  const usableWidth = getUsablePageWidthTwips(xmlDoc);
  let alignedBlocks = 0;

  for (const block of blocks) {
    const { rows, colCount } = block;
    const baseLeftInd = medianNumber(rows.map((r) => r.leftTwips));
    const majorityLeadTabs = medianNumber(rows.map((r) => r.leadTabs)) > 0 ? 1 : 0;
    const majorityFirstLine = medianNumber(rows.map((r) => r.firstLineTwips));

    // If list numbering (<w:numPr>) is present, Word supplies the leading indent/tab automatically
    const hasNumPr = rows.some((r) => r.hasNumPr);
    const useLeadTab = !hasNumPr && majorityLeadTabs > 0;
    const leadTabPos = useLeadTab ? snapTwips180(baseLeftInd + 720) : null;
    const col0StartX = useLeadTab ? leadTabPos : baseLeftInd + Math.max(0, majorityFirstLine);

    const maxColWidths = new Array(colCount - 1).fill(0);
    for (const row of rows) {
      for (let c = 0; c < colCount - 1; c++) {
        const w = estimateThaiTextWidthTwips(row.columns[c].text, row.halfPt);
        if (w > maxColWidths[c]) maxColWidths[c] = w;
      }
    }

    const lastColMinWidth = Math.min(
      2400,
      Math.max(...rows.map((r) => estimateThaiTextWidthTwips(r.columns[colCount - 1].text, r.halfPt)))
    );

    let gutter = 360;
    let tabStops = [];
    const computeStops = (g) => {
      const stops = [];
      let prevX = col0StartX;
      for (let c = 0; c < colCount - 1; c++) {
        const rawPos = prevX + maxColWidths[c] + g;
        const snapped = snapTwips180(rawPos);
        stops.push(snapped);
        prevX = snapped;
      }
      return stops;
    };

    tabStops = computeStops(gutter);
    while (
      gutter > 180 &&
      tabStops[tabStops.length - 1] + lastColMinWidth > usableWidth
    ) {
      gutter -= 60;
      tabStops = computeStops(gutter);
    }

    const allTabPositions = leadTabPos !== null ? [leadTabPos, ...tabStops] : [...tabStops];

    for (const row of rows) {
      const { pNode, bodyStart, leadTabs, leadSpaces, seps } = row;
      isolateMixedRunsInParagraph(xmlDoc, pNode);

      // 1. Set uniform <w:ind> and explicit <w:tabs> in <w:pPr>
      const pPr = getOrCreateDirectChildW(xmlDoc, pNode, 'pPr', true);
      if (useLeadTab) {
        const indEl = getOrCreateDirectChildW(xmlDoc, pPr, 'ind', false);
        indEl.setAttributeNS(W_NS, 'w:left', String(baseLeftInd));
        indEl.removeAttributeNS(W_NS, 'firstLine');
        indEl.removeAttribute('w:firstLine');
      } else if (baseLeftInd > 0 || majorityFirstLine > 0) {
        const indEl = getOrCreateDirectChildW(xmlDoc, pPr, 'ind', false);
        indEl.setAttributeNS(W_NS, 'w:left', String(baseLeftInd));
        if (majorityFirstLine > 0) {
          indEl.setAttributeNS(W_NS, 'w:firstLine', String(majorityFirstLine));
        }
      }

      const oldTabs = getDirectChildW(pPr, 'tabs');
      if (oldTabs) pPr.removeChild(oldTabs);
      const newTabs = createWElement(xmlDoc, 'tabs');
      for (const pos of allTabPositions) {
        newTabs.appendChild(createWElement(xmlDoc, 'tab', { val: 'left', pos }));
      }
      pPr.appendChild(newTabs);

      // 2. Rewrite column separators right-to-left so offsets never shift
      for (let sIdx = seps.length - 1; sIdx >= 0; sIdx--) {
        const sep = seps[sIdx];
        rewriteSpanWithTabs(xmlDoc, pNode, sep.start, sep.end, 1);
      }

      // 3. Normalize leading spaces/tabs before Column 0
      const targetLeadTabs = useLeadTab ? 1 : 0;
      if (leadSpaces > 0 || leadTabs !== targetLeadTabs) {
        rewriteSpanWithTabs(xmlDoc, pNode, 0, bodyStart, targetLeadTabs);
      }
    }

    alignedBlocks += 1;
  }

  return alignedBlocks;
}

/**
 * Apply opt-in OOXML structural transformations cleanly before `.docx` export.
 */
export function applyStructureTransformations(
  xmlDoc,
  partPath,
  structureOptions = {},
  glossaryList = [],
  stylesMap = new Map(),
  stylesDoc = null
) {
  const {
    coalesceRuns = true,
    fixThaiWordWrap = true,
    injectSmartZwsp = false,
    applyThaiDistribute = false,
    fixJustifyGaps = false,
    stripThaiInnerSpaces = false,
    protectHeadingsAndTables = true,
    promotePseudoHeadings = false,
    alignTabColumns = true,
    layoutProfile = 'none',
  } = structureOptions;

  const isMainDoc = partPath === 'word/document.xml';
  const pNodes = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, 'p'));
  let seenFirstHeading1 = false;

  if (isMainDoc && promotePseudoHeadings && stylesDoc) {
    ensureHeadingStylesInStylesDoc(stylesDoc);
  }

  for (const pNode of pNodes) {
    if (coalesceRuns) {
      coalesceParagraphRuns(pNode);
    }

    const text = getParagraphText(pNode);
    const hasThai = /[ก-๛]/.test(text);
    const info = isMainDoc
      ? getParagraphHeadingInfo(pNode, stylesMap, text)
      : { level: 0, pseudoLevel: 0, isInTable: false };

    if ((fixThaiWordWrap || fixJustifyGaps) && hasThai) {
      const runs = Array.from(pNode.getElementsByTagNameNS(W_NS, 'r'));
      for (const r of runs) {
        if (isProtectedOrDeletedRun(r)) continue;
        if (!getDirectChildW(r, 't') || getDirectChildW(r, 'tab') || getDirectChildW(r, 'br')) {
          continue;
        }
        setRunThaiLang(xmlDoc, r);
        if ((injectSmartZwsp || fixJustifyGaps) && isSimpleTextRun(r)) {
          const tNode = getDirectChildW(r, 't');
          if (tNode && /[ก-๛]/.test(tNode.textContent || '')) {
            let txt = tNode.textContent || '';
            if (fixJustifyGaps) {
              // NBSP / word joiner / BOM ทำให้ Word ตัดบรรทัดไม่ได้ -> ล้างทิ้ง และยุบเว้นวรรคซ้ำ
              txt = txt.replace(/\u00A0/g, ' ').replace(/[\u2060\uFEFF]/g, '').replace(/ {2,}/g, ' ');
              if (stripThaiInnerSpaces) {
                txt = txt.replace(/([\u0E00-\u0E7F]) (?=[\u0E00-\u0E7F])/g, '$1');
              }
            }
            tNode.textContent = insertSmartThaiWordBreaks(txt, glossaryList);
            tNode.setAttributeNS(XML_NS, 'xml:space', 'preserve');
          }
        }
      }
    }

    if (isMainDoc && promotePseudoHeadings && info.pseudoLevel > 0) {
      const pPr = getOrCreateDirectChildW(xmlDoc, pNode, 'pPr', true);
      const pStyle = getOrCreateDirectChildW(xmlDoc, pPr, 'pStyle', true);
      pStyle.setAttributeNS(W_NS, 'w:val', `Heading${info.pseudoLevel}`);
      const outlineLvl = getOrCreateDirectChildW(xmlDoc, pPr, 'outlineLvl', false);
      outlineLvl.setAttributeNS(W_NS, 'w:val', String(info.pseudoLevel - 1));
      info.level = info.pseudoLevel;
    }

    if (isMainDoc && protectHeadingsAndTables && info.level > 0) {
      const pPr = getOrCreateDirectChildW(xmlDoc, pNode, 'pPr', true);
      getOrCreateDirectChildW(xmlDoc, pPr, 'keepNext', false);
      getOrCreateDirectChildW(xmlDoc, pPr, 'keepLines', false);
    }

    const existingPPr = getDirectChildW(pNode, 'pPr');
    const hasTabOrListAlignment =
      pNode.getElementsByTagNameNS(W_NS, 'tab').length > 0 ||
      Boolean(existingPPr && (getDirectChildW(existingPPr, 'tabs') || getDirectChildW(existingPPr, 'numPr'))) ||
      /^\s*[๐-๙\d]+(?:\.[๐-๙\d]+)*/.test(text) ||
      /\.{3,}|_{3,}|ลงชื่อ|ตำแหน่ง/.test(text);

    if (
      isMainDoc &&
      (applyThaiDistribute || fixJustifyGaps) &&
      hasThai &&
      info.level === 0 &&
      !info.isInTable &&
      !hasTabOrListAlignment &&
      text.trim().length > 20
    ) {
      const pPr = getOrCreateDirectChildW(xmlDoc, pNode, 'pPr', true);
      let jc = getDirectChildW(pPr, 'jc');
      const curJc = jc?.getAttributeNS(W_NS, 'val') || jc?.getAttribute('w:val') || '';
      // fixJustifyGaps => ชิดขอบปกติ (both) ซึ่งเว้นช่องไฟแค่ที่เว้นวรรค ไม่ดึงระหว่างตัวอักษร
      // applyThaiDistribute เดิม => thaiDistribute (ดึงระหว่างตัวอักษร อาจเห็นตัวอักษรห่างในบรรทัดสั้น)
      const targetJc = fixJustifyGaps ? 'both' : 'thaiDistribute';
      const canChange =
        !curJc || curJc === 'left' || curJc === 'both' || curJc === 'start' ||
        (fixJustifyGaps && curJc === 'thaiDistribute');
      if (canChange) {
        if (!jc) {
          jc = createWElement(xmlDoc, 'jc');
          pPr.appendChild(jc);
        }
        jc.setAttributeNS(W_NS, 'w:val', targetJc);
      }
    }

    if (isMainDoc && layoutProfile !== 'none') {
      const runs = Array.from(pNode.getElementsByTagNameNS(W_NS, 'r'));
      for (const r of runs) {
        if (isProtectedOrDeletedRun(r)) continue;
        if (getDirectChildW(r, 't')) {
          setRunFontAndSize(xmlDoc, r, 'TH Sarabun New', info.level > 0 ? null : 32);
        }
      }

      if (layoutProfile === 'thesis_academic' && info.level === 1) {
        if (seenFirstHeading1) {
          const pPr = getOrCreateDirectChildW(xmlDoc, pNode, 'pPr', true);
          getOrCreateDirectChildW(xmlDoc, pPr, 'pageBreakBefore', false);
        }
        seenFirstHeading1 = true;
      }
    }
  }

  if (isMainDoc && alignTabColumns) {
    alignTabColumnsInDoc(xmlDoc, stylesMap);
  }

  if (isMainDoc && protectHeadingsAndTables) {
    const tables = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, 'tbl'));
    for (const tbl of tables) {
      const rows = [];
      for (let c = tbl.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 1 && c.namespaceURI === W_NS && c.localName === 'tr') {
          rows.push(c);
        }
      }
      if (rows.length >= 2) {
        const firstTrPr = getOrCreateDirectChildW(xmlDoc, rows[0], 'trPr', true);
        getOrCreateDirectChildW(xmlDoc, firstTrPr, 'tblHeader', false);
      }
      for (const row of rows) {
        const trPr = getOrCreateDirectChildW(xmlDoc, row, 'trPr', true);
        getOrCreateDirectChildW(xmlDoc, trPr, 'cantSplit', false);
      }
    }
  }

  if (isMainDoc && layoutProfile !== 'none') {
    const sectPrs = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, 'sectPr'));
    for (const sectPr of sectPrs) {
      const pgMar = getOrCreateDirectChildW(xmlDoc, sectPr, 'pgMar', false);
      if (layoutProfile === 'official_sarabun') {
        // 2.5cm top, 3.0cm left, 2.0cm right, 2.0cm bottom (twips)
        pgMar.setAttributeNS(W_NS, 'w:top', '1417');
        pgMar.setAttributeNS(W_NS, 'w:left', '1701');
        pgMar.setAttributeNS(W_NS, 'w:right', '1134');
        pgMar.setAttributeNS(W_NS, 'w:bottom', '1134');
      } else if (layoutProfile === 'thesis_academic') {
        // 1.5in top & left, 1.0in right & bottom (twips)
        pgMar.setAttributeNS(W_NS, 'w:top', '2160');
        pgMar.setAttributeNS(W_NS, 'w:left', '2160');
        pgMar.setAttributeNS(W_NS, 'w:right', '1440');
        pgMar.setAttributeNS(W_NS, 'w:bottom', '1440');
      }
    }
  }
}
