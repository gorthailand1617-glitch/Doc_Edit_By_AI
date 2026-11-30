/**
 * Thai Word Segmentation, WTT 2.0 Unicode Normalizer, Protected Glossary Spans,
 * and Smart Word-Wrap Line Break Helper.
 * Runs 100% locally in the browser or Web Worker with zero external network calls.
 */

const MAX_GLOSSARY_TERMS = 200;
const MAX_GLOSSARY_TERM_LENGTH = 120;

const THAI_SEGMENTER =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('th', { granularity: 'word' })
    : null;

const BUILTIN_PROTECTED_PATTERNS = [
  // URLs and emails
  /https?:\/\/[^\s<>"{}|\\^`[\]]+/g,
  /www\.[^\s<>"{}|\\^`[\]]+/g,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  // Thai official document numbers e.g. "ที่ ศธ 04001/1234"
  /ที่\s+[ก-ฮ]{1,4}(?:\s*\d+)+(?:\/\d+)?/g,
  // Common dotted Thai abbreviations that should stay atomic
  /(?:พ\.ศ\.|ค\.ศ\.|ร\.ศ\.|ม\.ร\.ว\.|ฯพณฯ|ร\.ต\.อ\.|ร\.ต\.ท\.|ร\.ต\.ต\.|พ\.ต\.อ\.|พ\.ต\.ท\.|พ\.ต\.ต\.|ผศ\.|รศ\.|ศ\.|ดร\.|น\.ส\.|ด\.ช\.|ด\.ญ\.|ก\.ม\.|ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)/g,
];

/**
 * Sanitize a single custom glossary term to prevent prompt injection and oversized payloads.
 * @param {string} rawTerm
 * @returns {string}
 */
export function sanitizeGlossaryTerm(rawTerm) {
  if (typeof rawTerm !== 'string') return '';
  return rawTerm
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^#+\s*/, '')
    .trim()
    .slice(0, MAX_GLOSSARY_TERM_LENGTH);
}

/**
 * Parse raw glossary textarea (newline or comma separated) into clean, bounded unique terms.
 * @param {string} raw
 * @returns {string[]}
 */
export function parseGlossary(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const seen = new Set();
  const result = [];
  for (const part of raw.split(/[\n,]+/)) {
    const term = sanitizeGlossaryTerm(part);
    if (term && !seen.has(term)) {
      seen.add(term);
      result.push(term);
      if (result.length >= MAX_GLOSSARY_TERMS) break;
    }
  }
  return result;
}

const PERSON_TITLES = [
  'ว่าที่\\s*ร\\.ต\\.',
  'ว่าที่ร้อยตรี',
  'พล\\.ต\\.อ\\.',
  'พล\\.ต\\.ท\\.',
  'พล\\.ต\\.ต\\.',
  'พ\\.ต\\.อ\\.',
  'พ\\.ต\\.ท\\.',
  'พ\\.ต\\.ต\\.',
  'ร\\.ต\\.อ\\.',
  'ร\\.ต\\.ท\\.',
  'ร\\.ต\\.ต\\.',
  'จ\\.ส\\.ต\\.',
  'ส\\.ต\\.อ\\.',
  'ส\\.ต\\.ท\\.',
  'ส\\.ต\\.ต\\.',
  'ด\\.ต\\.',
  'พล\\.อ\\.',
  'พล\\.ท\\.',
  'พล\\.ต\\.',
  'พ\\.อ\\.',
  'พ\\.ท\\.',
  'พ\\.ต\\.',
  'ร\\.อ\\.',
  'ร\\.ท\\.',
  'ร\\.ต\\.',
  'ผศ\\.ดร\\.',
  'รศ\\.ดร\\.',
  'ศ\\.ดร\\.',
  'ผศ\\.',
  'รศ\\.',
  'ศ\\.',
  'ดร\\.',
  'ม\\.ร\\.ว\\.',
  'ม\\.ล\\.',
  'นางสาว',
  'น\\.ส\\.',
  'เด็กชาย',
  'เด็กหญิง',
  'ด\\.ช\\.',
  'ด\\.ญ\\.',
  'นาย',
  'นาง',
  'นพ\\.',
  'พญ\\.',
  'ทพ\\.',
  'ทพญ\\.',
  'ภก\\.',
  'ภญ\\.',
  'พระครู',
  'พระมหา',
  'พระอธิการ',
  'อาจารย์',
  'อ\\.',
  'ครู',
  'คุณ',
];

const PERSON_NAME_REGEX = new RegExp(
  `(?:^|(?<=[\\s("“'‘\\t])|(?<=และ|กับ|โดย|ของ|แก่|แด่|ให้|มี|เป็น|ถึง|จาก|ต่อ|ซึ่ง|คือ|หรือ|ว่า|ตาม|ด้วย|ใน|ที่))(${PERSON_TITLES.join('|')})\\s{0,2}([ก-๛]{2,30})(?:( {1,2})([ก-๛]{2,35}))?`,
  'g'
);

const NON_NAME_PREFIXES = [
  'นายก',
  'นายอำเภอ',
  'นายทะเบียน',
  'นายช่าง',
  'นายทหาร',
  'นายตำรวจ',
  'นายแพทย์',
  'นายจ้าง',
  'นายหน้า',
  'นายทุน',
  'นายร้อย',
  'นายพัน',
  'นายพล',
  'นายสิบ',
  'นางแบบ',
  'นางเอก',
  'นางฟ้า',
  'นางงาม',
  'นางรำ',
  'ครูใหญ่',
  'ครูผู้ช่วย',
  'ครูที่ปรึกษา',
  'ครูประจำชั้น',
  'ครูชำนาญ',
  'ครูเชี่ยวชาญ',
  'ครูอาวุโส',
  'อาจารย์ใหญ่',
  'อาจารย์ที่ปรึกษา',
  'อาจารย์ประจำ',
  'คุณภาพ',
  'คุณธรรม',
  'คุณสมบัติ',
  'คุณลักษณะ',
  'คุณค่า',
  'คุณวุฒิ',
  'คุณประโยชน์',
  'คุณครู',
  'คุณพ่อ',
  'คุณแม่',
  'คุณหญิง',
  'คุณชาย',
  'คุณลักษณะ',
  'คุณงาม',
];

const NON_NAME_TOKENS = new Set([
  'ผู้อำนวยการ',
  'รองผู้อำนวยการ',
  'ผู้ช่วยผู้อำนวยการ',
  'ครู',
  'ประธาน',
  'รองประธาน',
  'กรรมการ',
  'เลขานุการ',
  'ผู้ช่วยเลขานุการ',
  'หัวหน้า',
  'ผู้ช่วย',
  'เจ้าหน้าที่',
  'พนักงาน',
  'นักวิชาการ',
  'ตำแหน่ง',
  'หน้าที่',
  'สังกัด',
  'โรงเรียน',
  'วิทยาลัย',
  'มหาวิทยาลัย',
  'สำนักงาน',
  'กระทรวง',
  'และ',
  'หรือ',
  'เป็น',
  'ซึ่ง',
  'ที่',
  'ใน',
  'ของ',
  'ได้',
  'มี',
  'จะ',
  'ไม่',
  'ให้',
  'แก่',
  'กับ',
  'โดย',
  'ตาม',
  'ดังนี้',
  'ต่อไปนี้',
]);

function isExcludedRoleOrNoun(token) {
  if (!token) return true;
  if (NON_NAME_TOKENS.has(token)) return true;
  return /^(?:ผู้อำนวยการ|รองผู้อำนวยการ|ผู้ช่วยผู้อำนวยการ|ประธาน|รองประธาน|กรรมการ|เลขานุการ|หัวหน้า|เจ้าหน้าที่|โรงเรียน|สำนักงาน)/.test(
    token
  );
}

/**
 * Extract Thai person names (honorific/title + first name + optional last name)
 * so proper names are protected from automatic edits and checked for cross-document consistency.
 * @param {string} text
 * @returns {Array<{ start: number, end: number, nameStart: number, nameEnd: number, title: string, firstName: string, lastName: string, fullName: string, raw: string }>}
 */
export function extractPersonNames(text) {
  if (!text) return [];
  const results = [];
  PERSON_NAME_REGEX.lastIndex = 0;
  let m;

  while ((m = PERSON_NAME_REGEX.exec(text)) !== null) {
    const [fullMatch, title, firstName, sep = '', rawLastName = ''] = m;
    const titleWithFirst = `${title}${firstName}`;

    if (NON_NAME_PREFIXES.some((prefix) => titleWithFirst.startsWith(prefix))) {
      continue;
    }
    if (isExcludedRoleOrNoun(firstName)) {
      continue;
    }

    const useLastName = rawLastName && !isExcludedRoleOrNoun(rawLastName) ? rawLastName : '';
    // Require surname when title is generic ("ครู", "คุณ", "อ.") to avoid false positives in prose
    if (!useLastName && /^(?:ครู|คุณ|อ\.)$/.test(title)) {
      continue;
    }

    const start = m.index;
    const relNameStart = fullMatch.indexOf(firstName, title.length);
    const nameStart = start + (relNameStart !== -1 ? relNameStart : title.length);
    const raw = useLastName ? fullMatch : fullMatch.slice(0, (relNameStart !== -1 ? relNameStart : title.length) + firstName.length);
    const end = start + raw.length;
    const fullName = useLastName ? `${firstName} ${useLastName}` : firstName;

    results.push({
      start,
      end,
      nameStart,
      nameEnd: end,
      title,
      firstName,
      lastName: useLastName,
      fullName,
      raw,
    });

    // Advance regex lastIndex cleanly past the matched span
    PERSON_NAME_REGEX.lastIndex = end;
  }

  return results;
}

/**
 * Find non-overlapping protected character spans `[start, end]` in text
 * for custom glossary terms (longest-first), Thai person names, and built-in atomic patterns (URLs, abbreviations, doc IDs).
 * @param {string} text
 * @param {string[]} glossaryList
 * @returns {Array<{ start: number, end: number, text: string, kind: 'glossary' | 'person_name' | 'pattern' }>}
 */
export function findProtectedSpans(text, glossaryList = []) {
  if (!text) return [];
  const rawSpans = [];

  const sortedGlossary = [...(glossaryList || [])]
    .filter((t) => typeof t === 'string' && t.length > 0)
    .sort((a, b) => b.length - a.length);

  for (const term of sortedGlossary) {
    let idx = text.indexOf(term);
    while (idx !== -1) {
      rawSpans.push({ start: idx, end: idx + term.length, text: term, kind: 'glossary' });
      idx = text.indexOf(term, idx + term.length);
    }
  }

  for (const person of extractPersonNames(text)) {
    rawSpans.push({
      start: person.start,
      end: person.end,
      text: person.raw,
      kind: 'person_name',
    });
  }

  for (const pattern of BUILTIN_PROTECTED_PATTERNS) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(text)) !== null) {
      if (m[0].length > 0) {
        rawSpans.push({
          start: m.index,
          end: m.index + m[0].length,
          text: m[0],
          kind: 'pattern',
        });
      }
    }
  }

  if (rawSpans.length === 0) return [];

  const kindPriority = { glossary: 0, person_name: 1, pattern: 2 };

  // Sort by start ascending, then longest span first, glossary -> person_name -> pattern
  rawSpans.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    if (b.end !== a.end) return b.end - a.end;
    return (kindPriority[a.kind] ?? 3) - (kindPriority[b.kind] ?? 3);
  });

  const merged = [];
  for (const span of rawSpans) {
    const last = merged[merged.length - 1];
    if (!last || span.start >= last.end) {
      merged.push(span);
    }
  }
  return merged;
}

/**
 * Check whether `[start, end]` intersects any protected span.
 * @param {number} start
 * @param {number} end
 * @param {Array<{ start: number, end: number }>} protectedSpans
 * @returns {boolean}
 */
export function overlapsProtectedSpan(start, end, protectedSpans) {
  if (!protectedSpans || protectedSpans.length === 0) return false;
  for (const span of protectedSpans) {
    if (start < span.end && end > span.start) {
      return true;
    }
    if (span.start >= end) break;
  }
  return false;
}

/**
 * Segment Thai & mixed-script text using `Intl.Segmenter('th', { granularity: 'word' })`
 * while keeping protected glossary/abbreviation spans atomic.
 * @param {string} text
 * @param {string[]} glossaryList
 */
export function segmentThaiText(text, glossaryList = []) {
  if (!text) {
    return { tokens: [], wordCount: 0, thaiWordCount: 0, protectedSpans: [] };
  }

  const protectedSpans = findProtectedSpans(text, glossaryList);
  const tokens = [];
  let cursor = 0;

  const pushUnprotectedSlice = (sliceStart, sliceEnd) => {
    if (sliceStart >= sliceEnd) return;
    const slice = text.slice(sliceStart, sliceEnd);
    if (THAI_SEGMENTER) {
      for (const seg of THAI_SEGMENTER.segment(slice)) {
        tokens.push({
          text: seg.segment,
          start: sliceStart + seg.index,
          end: sliceStart + seg.index + seg.segment.length,
          isWordLike: Boolean(seg.isWordLike),
          protected: false,
        });
      }
    } else {
      const fallbackRegex = /([ก-๛]+|[A-Za-z0-9]+|\s+|[^\sก-๛A-Za-z0-9]+)/g;
      let m;
      while ((m = fallbackRegex.exec(slice)) !== null) {
        const val = m[0];
        tokens.push({
          text: val,
          start: sliceStart + m.index,
          end: sliceStart + m.index + val.length,
          isWordLike: /[ก-๛A-Za-z0-9]/.test(val),
          protected: false,
        });
      }
    }
  };

  for (const span of protectedSpans) {
    if (span.start > cursor) {
      pushUnprotectedSlice(cursor, span.start);
    }
    tokens.push({
      text: span.text,
      start: span.start,
      end: span.end,
      isWordLike: true,
      protected: true,
    });
    cursor = span.end;
  }

  if (cursor < text.length) {
    pushUnprotectedSlice(cursor, text.length);
  }

  let wordCount = 0;
  let thaiWordCount = 0;
  for (const tok of tokens) {
    if (tok.isWordLike) {
      wordCount += 1;
      if (/[ก-๛]/.test(tok.text)) {
        thaiWordCount += 1;
      }
    }
  }

  return { tokens, wordCount, thaiWordCount, protectedSpans };
}

/**
 * Detect Thai Unicode normalization issues (WTT 2.0 tone/vowel ordering, decomposed Sara Am,
 * double Sara E, duplicate tone marks, and stray invisible characters).
 * @param {string} text
 * @param {Array<{ start: number, end: number }>} [protectedSpans]
 */
export function detectThaiUnicodeIssues(text, protectedSpans = []) {
  if (!text) return [];
  const issues = [];
  const claimed = [];

  const overlapsClaimed = (start, end) => claimed.some(([s, e]) => start < e && end > s);

  const pushIssue = (start, end, original, replacement, category, reason) => {
    if (!original || original === replacement) return;
    if (overlapsProtectedSpan(start, end, protectedSpans)) return;
    if (overlapsClaimed(start, end)) return;
    claimed.push([start, end]);
    issues.push({
      start,
      end,
      original,
      replacement,
      category,
      reason,
      source: 'normalizer',
    });
  };

  let m;

  // 1. Decomposed Sara Am: optional consonant + optional tone + Nikhahit (\u0E4D) + optional tone + Sara Aa (\u0E32) -> consonant + tone + Sara Am (\u0E33)
  const decomposedSaraAm = /([ก-ฮ]?)([\u0E48-\u0E4B]?)\u0E4D([\u0E48-\u0E4B]?)\u0E32/g;
  while ((m = decomposedSaraAm.exec(text)) !== null) {
    const base = m[1] || '';
    const tone = `${m[2] || ''}${m[3] || ''}`.slice(0, 1);
    const replacement = `${base}${tone}\u0E33`;
    pushIssue(
      m.index,
      m.index + m[0].length,
      m[0],
      replacement,
      'format',
      'ใช้สระอำแบบแยกส่วน (ํ + า) ไม่ตรงมาตรฐาน Unicode ควรใช้รูปสระอำ (ำ) ที่ถูกต้อง'
    );
  }

  // 2. WTT 2.0 Swapped tone mark before above/below vowel (e.g. ป่ี -> ปี่)
  const swappedToneVowel = /([ก-ฮ]?)([\u0E48-\u0E4B])([\u0E31\u0E34-\u0E3A\u0E47])/g;
  while ((m = swappedToneVowel.exec(text)) !== null) {
    pushIssue(
      m.index,
      m.index + m[0].length,
      m[0],
      `${m[1] || ''}${m[3]}${m[2]}`,
      'format',
      'ลำดับสระและวรรณยุกต์สลับกัน (ผิดหลัก WTT 2.0) ควรเรียงสระบน/ล่างก่อนวรรณยุกต์'
    );
  }

  // 3. Duplicate consecutive Thai tone marks (e.g. ก่่ -> ก่)
  const dupToneMark = /([\u0E48-\u0E4C])\1+/g;
  while ((m = dupToneMark.exec(text)) !== null) {
    pushIssue(
      m.index,
      m.index + m[0].length,
      m[0],
      m[1],
      'format',
      'มีวรรณยุกต์หรือเครื่องหมายกำกับซ้อนซ้ำกัน ควรเหลือเพียงตัวเดียว'
    );
  }

  // 4. Double Sara E (เเ) typed instead of Sara Ae (แ)
  const doubleSaraE = /เเ+[^\sๆ]{0,3}/g;
  while ((m = doubleSaraE.exec(text)) !== null) {
    const replacement = m[0].replace(/เเ+/g, 'แ');
    pushIssue(
      m.index,
      m.index + m[0].length,
      m[0],
      replacement,
      'format',
      'พิมพ์สระเอสองตัว (เเ) แทนสระแอ (แ) — ควรใช้รูปสระแอ (แ) ที่ถูกต้อง'
    );
  }

  // 5. Stray invisible characters (soft hyphen, BOM, multiple ZWSP, or ZWSP before combining marks)
  const invisibleRegex = /(?:\u00AD+|\uFEFF+|\u200B{2,}|\u200B(?=[\u0E31\u0E33-\u0E3A\u0E47-\u0E4E\u0E46\u0E2F]))/g;
  while ((m = invisibleRegex.exec(text)) !== null) {
    pushIssue(
      m.index,
      m.index + m[0].length,
      m[0],
      '',
      'format',
      'พบอักขระล่องหน (Soft Hyphen / BOM / ช่องว่างศูนย์ความกว้างผิดตำแหน่ง) ที่อาจทำให้คำขาดกลางคำ'
    );
  }

  return issues;
}

/**
 * Normalize raw Thai text directly (useful for comparison/preprocessing).
 * @param {string} text
 * @returns {string}
 */
export function normalizeThaiText(text) {
  if (!text) return '';
  return text
    .replace(/[\u00AD\uFEFF]/g, '')
    .replace(/\u200B{2,}/g, '\u200B')
    .replace(/\u200B(?=[\u0E31\u0E33-\u0E3A\u0E47-\u0E4E\u0E46\u0E2F])/g, '')
    .replace(/([\u0E48-\u0E4B]?)\u0E4D([\u0E48-\u0E4B]?)\u0E32/g, (_, t1, t2) => `${(t1 || t2 || '').slice(0, 1)}\u0E33`)
    .replace(/([\u0E48-\u0E4B])([\u0E31\u0E34-\u0E3A\u0E47])/g, '$2$1')
    .replace(/([\u0E48-\u0E4C])\1+/g, '$1')
    .replace(/เเ+/g, 'แ');
}

/**
 * Insert clean Zero-Width Space (\u200B) word-break hints between Thai word boundaries
 * so Word does not wrap mid-word, while protecting Glossary/URLs/abbreviations and combining marks.
 * @param {string} text
 * @param {string[]} glossaryList
 * @returns {string}
 */
export function insertSmartThaiWordBreaks(text, glossaryList = []) {
  if (!text || !/[ก-๛]/.test(text)) return text;

  const protectedSpans = findProtectedSpans(text, glossaryList);
  // Strip existing ZWSP only outside protected spans first
  let cleaned = '';
  let lastIdx = 0;
  for (const span of protectedSpans) {
    cleaned += text.slice(lastIdx, span.start).replace(/[\u200B\u00AD]/g, '');
    cleaned += text.slice(span.start, span.end);
    lastIdx = span.end;
  }
  cleaned += text.slice(lastIdx).replace(/[\u200B\u00AD]/g, '');

  const { tokens } = segmentThaiText(cleaned, glossaryList);
  if (tokens.length <= 1) return cleaned;

  const combiningOrPunctStart = /^[\u0E31\u0E33-\u0E3A\u0E47-\u0E4E\u0E46\u0E2F)\]}.,;:!?'"”’\s]/;
  const openPunctEnd = /[([{"'“‘\s]$/;
  const hasThai = /[ก-๛]/;

  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    out += cur.text;
    if (i + 1 >= tokens.length) break;

    const next = tokens[i + 1];
    const shouldInsertBreak =
      cur.isWordLike &&
      next.isWordLike &&
      !cur.protected &&
      !next.protected &&
      hasThai.test(cur.text) &&
      hasThai.test(next.text) &&
      !openPunctEnd.test(cur.text) &&
      !combiningOrPunctStart.test(next.text);

    if (shouldInsertBreak) {
      out += '\u200B';
    }
  }

  return out;
}
