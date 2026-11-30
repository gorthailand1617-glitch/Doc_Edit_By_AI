/**
 * Local deterministic Thai formatting Rule Engine, Document Consistency Auditor,
 * and Cross-Document Person Name Inconsistency Detector.
 * Runs in a Web Worker (or directly in tests) with zero API latency.
 */

import {
  detectThaiUnicodeIssues,
  extractPersonNames,
  findProtectedSpans,
  overlapsProtectedSpan,
  segmentThaiText,
} from './thaiSegmenter.js';

// Thai letters/vowels/tone marks EXCEPT Mai Yamok (\u0E46) and Paiyannoi (\u0E2F)
const THAI_BASE_CHAR = '[ก-ฮ]';
const THAI_NON_YAMOK = '[ก-ฅฆ-ฌญ-ฮะ-ๅ็-๎]';
const MAI_YAMOK_REGEX = new RegExp(
  `(${THAI_BASE_CHAR}${THAI_NON_YAMOK}{0,4}|${THAI_NON_YAMOK}{1,3})( *)ๆ( *)(${THAI_NON_YAMOK}{0,2})`,
  'g'
);

const ROYAL_SOCIETY_VARIANTS = [
  { wrong: 'ดิจิตอล', right: 'ดิจิทัล', reason: 'สะกดตามพจนานุกรมและหลักทับศัพท์ราชบัณฑิตยสภา: "ดิจิทัล"' },
  { wrong: 'อินเตอร์เน็ต', right: 'อินเทอร์เน็ต', reason: 'สะกดตามหลักทับศัพท์ราชบัณฑิตยสภา: "อินเทอร์เน็ต"' },
  { wrong: 'เทคโนโลยี่', right: 'เทคโนโลยี', reason: 'สะกดตามพจนานุกรมฉบับราชบัณฑิตยสภา: "เทคโนโลยี"' },
  { wrong: 'อัพเดท', right: 'อัปเดต', reason: 'สะกดตามหลักทับศัพท์ราชบัณฑิตยสภา: "อัปเดต"' },
  { wrong: 'อัพโหลด', right: 'อัปโหลด', reason: 'สะกดตามหลักทับศัพท์ราชบัณฑิตยสภา: "อัปโหลด"' },
  { wrong: 'คลีนิค', right: 'คลินิก', reason: 'สะกดตามพจนานุกรมฉบับราชบัณฑิตยสภา: "คลินิก"' },
  { wrong: 'อนุญาติ', right: 'อนุญาต', reason: 'สะกดตามพจนานุกรมฉบับราชบัณฑิตยสภา: "อนุญาต" (ไม่มีสระอิ)' },
  { wrong: 'สังเกตุ', right: 'สังเกต', reason: 'สะกดตามพจนานุกรมฉบับราชบัณฑิตยสภา: "สังเกต" (ไม่มีสระอุ)' },
  { wrong: 'โอกาศ', right: 'โอกาส', reason: 'สะกดตามพจนานุกรมฉบับราชบัณฑิตยสภา: "โอกาส" (สะกดด้วย ส เสือ)' },
  { wrong: 'กระเพรา', right: 'กะเพรา', reason: 'สะกดตามพจนานุกรมฉบับราชบัณฑิตยสภา: "กะเพรา" (ไม่มี ร เรือ)' },
  { wrong: 'เบรค', right: 'เบรก', reason: 'สะกดตามหลักทับศัพท์ราชบัณฑิตยสภา: "เบรก"' },
  { wrong: 'กฏหมาย', right: 'กฎหมาย', reason: 'สะกดตามพจนานุกรมฉบับราชบัณฑิตยสภา: "กฎหมาย" (ใช้ ฎ ชฎา)' },
  { wrong: 'ปรากฎ', right: 'ปรากฏ', reason: 'สะกดตามพจนานุกรมฉบับราชบัณฑิตยสภา: "ปรากฏ" (ใช้ ฏ ปฏัก)' },
  { wrong: 'เว็ปไซต์', right: 'เว็บไซต์', reason: 'สะกดตามหลักทับศัพท์ราชบัณฑิตยสภา: "เว็บไซต์"' },
  { wrong: 'ซอฟท์แวร์', right: 'ซอฟต์แวร์', reason: 'สะกดตามหลักทับศัพท์ราชบัณฑิตยสภา: "ซอฟต์แวร์"' },
  { wrong: 'กราฟฟิค', right: 'กราฟิก', reason: 'สะกดตามหลักทับศัพท์ราชบัณฑิตยสภา: "กราฟิก"' },
  { wrong: 'โควต้า', right: 'โควตา', reason: 'คำทับศัพท์ตามหลักราชบัณฑิตยสภาไม่ใส่วรรณยุกต์: "โควตา"' },
  { wrong: 'คลิ๊ก', right: 'คลิก', reason: 'คำทับศัพท์ตามหลักราชบัณฑิตยสภาไม่ใส่วรรณยุกต์: "คลิก"' },
];

function extractContext(text, start, end) {
  return {
    contextBefore: text.slice(Math.max(0, start - 24), start),
    contextAfter: text.slice(end, Math.min(text.length, end + 24)),
  };
}

function isAlignmentOrRosterParagraph(text) {
  if (!text) return false;
  if (text.includes('\t')) return true;
  if (/\.{3,}|_{3,}|ลงชื่อ|ตำแหน่ง/.test(text)) return true;
  const startsWithNumberedItem = /^\s*[๐-๙\d]+(?:\.[๐-๙\d]+)*\.?\s+/.test(text);
  if (startsWithNumberedItem && (extractPersonNames(text).length > 0 || / {3,}/.test(text))) {
    return true;
  }
  return false;
}

/**
 * Run local Thai Unicode normalizer and deterministic formatting rules on paragraphs.
 * Preserves tabbed/column-aligned lines and protects person names & custom glossary terms.
 * @param {Array<{ id: string, paragraphIndex?: number, partPath?: string, text: string }>} paragraphs
 * @param {string[]} glossaryList
 */
export function runRuleEngine(paragraphs, glossaryList = []) {
  const results = [];

  for (const para of paragraphs) {
    const text = para.text;
    if (!text) continue;

    const protectedSpans = findProtectedSpans(text, glossaryList);
    const claimedRanges = [];

    const overlapsClaimed = (start, end) =>
      claimedRanges.some(([s, e]) => start < e && end > s);

    const pushMatch = (start, end, original, replacement, category, reason, source = 'rule') => {
      if (original === undefined || original === null || original === replacement) return;
      if (original.length === 0) return;
      if (overlapsProtectedSpan(start, end, protectedSpans)) return;
      if (overlapsClaimed(start, end)) return;

      claimedRanges.push([start, end]);
      const { contextBefore, contextAfter } = extractContext(text, start, end);
      results.push({
        id: para.id,
        offset: start,
        original,
        replacement,
        category,
        reason,
        source,
        contextBefore,
        contextAfter,
      });
    };

    // 1. WTT 2.0 Thai Unicode & invisible character issues (normalizer)
    const unicodeIssues = detectThaiUnicodeIssues(text, protectedSpans);
    for (const issue of unicodeIssues) {
      pushMatch(
        issue.start,
        issue.end,
        issue.original,
        issue.replacement,
        issue.category,
        issue.reason,
        'normalizer'
      );
    }

    // 2. Mai Yamok (ๆ) spacing per Royal Society guidelines (excluding ๆ itself from [ก-๛])
    MAI_YAMOK_REGEX.lastIndex = 0;
    let m;
    while ((m = MAI_YAMOK_REGEX.exec(text)) !== null) {
      const [fullMatch, beforeWord, spacesBefore, spacesAfter, afterWord] = m;
      const needBeforeFix = spacesBefore !== ' ';
      const needAfterFix = afterWord.length > 0 && spacesAfter !== ' ';

      if (needBeforeFix || needAfterFix) {
        const replacement = `${beforeWord} ๆ${afterWord.length > 0 ? ` ${afterWord}` : ''}`;
        let reason = 'ตามหลักเกณฑ์ราชบัณฑิตยสภา ต้องเว้นวรรค 1 เคาะหน้าและหลังไม้ยมก (ๆ)';
        if (needBeforeFix && !needAfterFix) {
          reason = 'ตามหลักเกณฑ์ราชบัณฑิตยสภา ต้องเว้นวรรค 1 เคาะหน้าไม้ยมก (ๆ)';
        } else if (!needBeforeFix && needAfterFix) {
          reason = 'ตามหลักเกณฑ์ราชบัณฑิตยสภา ต้องเว้นวรรค 1 เคาะหลังไม้ยมก (ๆ)';
        }
        pushMatch(
          m.index,
          m.index + fullMatch.length,
          fullMatch,
          replacement,
          'format',
          reason,
          'rule'
        );
      }
    }

    // 3. Double spaces in normal prose ONLY (skip tabbed/aligned/roster lines and 3+ alignment spaces)
    if (!isAlignmentOrRosterParagraph(text)) {
      const doubleSpaceRegex = /(?<=\S)( {2})(?=\S)/g;
      while ((m = doubleSpaceRegex.exec(text)) !== null) {
        const spaces = m[1];
        const beforeText = text.slice(0, m.index);
        if (/^\s*[๐-๙\d]+(?:\.[๐-๙\d]+)*\.?$/.test(beforeText)) {
          continue;
        }
        pushMatch(
          m.index,
          m.index + spaces.length,
          spaces,
          ' ',
          'format',
          'มีช่องว่างซ้ำ 2 เคาะ ควรลดให้เหลือเพียง 1 เคาะ',
          'rule'
        );
      }
    }
  }

  return results;
}

function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function isSamePersonVariant(a, b) {
  if (a.fullName === b.fullName) return false;
  if (!a.lastName || !b.lastName) return false;

  if (a.firstName === b.firstName && a.firstName.length >= 3) {
    const dist = levenshteinDistance(a.lastName, b.lastName);
    const maxLen = Math.max(a.lastName.length, b.lastName.length);
    const sim = 1 - dist / maxLen;
    return dist <= 2 && sim >= 0.72;
  }

  if (a.lastName === b.lastName && a.lastName.length >= 3) {
    const dist = levenshteinDistance(a.firstName, b.firstName);
    const maxLen = Math.max(a.firstName.length, b.firstName.length);
    const sim = 1 - dist / maxLen;
    return dist <= 2 && sim >= 0.72;
  }

  return levenshteinDistance(a.fullName, b.fullName) === 1;
}

/**
 * Detect person names written inconsistently across multiple places in the document.
 * Produces warning-only suggestions (`accepted: false`, `isWarningOnly: true`) so names
 * are NEVER changed automatically unless the user explicitly checks them.
 * @param {Array<{ id: string, paragraphIndex?: number, text: string }>} paragraphs
 */
export function detectInconsistentPersonNames(paragraphs) {
  const occurrences = [];

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const para = paragraphs[pIdx];
    const text = para.text;
    if (!text) continue;

    for (const person of extractPersonNames(text)) {
      const rawName = text.slice(person.nameStart, person.nameEnd);
      occurrences.push({
        paraId: para.id,
        paragraphDisplayIndex: (typeof para.paragraphIndex === 'number' ? para.paragraphIndex : pIdx) + 1,
        docOrder: occurrences.length,
        nameStart: person.nameStart,
        nameEnd: person.nameEnd,
        firstName: person.firstName,
        lastName: person.lastName,
        fullName: person.fullName,
        rawName,
        text,
      });
    }
  }

  if (occurrences.length < 2) return [];

  // Cluster occurrences that appear to be spelling variants of the same person
  const visited = new Array(occurrences.length).fill(false);
  const warnings = [];

  for (let i = 0; i < occurrences.length; i++) {
    if (visited[i]) continue;
    const cluster = [occurrences[i]];
    visited[i] = true;

    let queueIdx = 0;
    while (queueIdx < cluster.length) {
      const base = cluster[queueIdx++];
      for (let j = 0; j < occurrences.length; j++) {
        if (visited[j]) continue;
        const cand = occurrences[j];
        if (cand.fullName === base.fullName || isSamePersonVariant(base, cand)) {
          visited[j] = true;
          cluster.push(cand);
        }
      }
    }

    const byFullName = new Map();
    for (const occ of cluster) {
      if (!byFullName.has(occ.fullName)) {
        byFullName.set(occ.fullName, []);
      }
      byFullName.get(occ.fullName).push(occ);
    }

    if (byFullName.size < 2) continue;

    // Pick majority spelling (highest frequency, tie-break by earliest occurrence)
    let majorityName = '';
    let majorityList = [];
    for (const [name, list] of byFullName.entries()) {
      if (
        list.length > majorityList.length ||
        (list.length === majorityList.length &&
          list[0].docOrder < (majorityList[0]?.docOrder ?? Infinity))
      ) {
        majorityName = name;
        majorityList = list;
      }
    }

    const majorityRef = majorityList[0];
    for (const [name, list] of byFullName.entries()) {
      if (name === majorityName) continue;
      for (const occ of list) {
        const { contextBefore, contextAfter } = extractContext(
          occ.text,
          occ.nameStart,
          occ.nameEnd
        );
        warnings.push({
          id: occ.paraId,
          offset: occ.nameStart,
          original: occ.rawName,
          replacement: majorityName,
          category: 'spelling',
          source: 'name_consistency',
          isWarningOnly: true,
          accepted: false,
          contextBefore,
          contextAfter,
          reason: `เตือนชื่อ-นามสกุลเขียนไม่ตรงกันหลายแห่ง: "${occ.rawName}" (${list.length} แห่ง) เทียบกับ "${majorityName}" (${majorityList.length} แห่ง เช่น ย่อหน้า #${majorityRef.paragraphDisplayIndex}) — ไม่แก้ไขอัตโนมัติ กรุณาตรวจสอบและเลือกใช้เองหากต้องการ`,
        });
      }
    }
  }

  return warnings;
}

/**
 * Scan the entire document locally for unambiguous Royal Society spelling variants,
 * cross-document person name inconsistencies, and collect segmentation/numeral statistics.
 * @param {Array<{ id: string, paragraphIndex?: number, text: string }>} paragraphs
 * @param {string[]} glossaryList
 */
export function runDocumentConsistencyAudit(paragraphs, glossaryList = []) {
  const suggestions = [];
  let totalWords = 0;
  let totalThaiWords = 0;
  let protectedMatches = 0;

  for (const para of paragraphs) {
    const text = para.text;
    if (!text) continue;

    const seg = segmentThaiText(text, glossaryList);
    totalWords += seg.wordCount;
    totalThaiWords += seg.thaiWordCount;
    protectedMatches += seg.protectedSpans.length;

    for (const variant of ROYAL_SOCIETY_VARIANTS) {
      let idx = text.indexOf(variant.wrong);
      while (idx !== -1) {
        const end = idx + variant.wrong.length;
        if (!overlapsProtectedSpan(idx, end, seg.protectedSpans)) {
          const { contextBefore, contextAfter } = extractContext(text, idx, end);
          suggestions.push({
            id: para.id,
            offset: idx,
            original: variant.wrong,
            replacement: variant.right,
            category: 'spelling',
            reason: variant.reason,
            source: 'consistency',
            contextBefore,
            contextAfter,
          });
        }
        idx = text.indexOf(variant.wrong, end);
      }
    }
  }

  const nameWarnings = detectInconsistentPersonNames(paragraphs);

  return {
    suggestions: [...suggestions, ...nameWarnings],
    segmentationStats: {
      totalWords,
      totalThaiWords,
      protectedMatches,
      inconsistentPersonNamesCount: nameWarnings.length,
    },
  };
}
