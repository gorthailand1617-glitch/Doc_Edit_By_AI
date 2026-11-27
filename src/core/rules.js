/**
 * Local deterministic Thai formatting Rule Engine.
 * Runs in the browser before AI analysis to catch mechanical formatting errors
 * with zero API latency and 100% consistency.
 */

function overlapsGlossary(text, start, end, glossaryList) {
  if (!glossaryList || glossaryList.length === 0) return false;
  for (const term of glossaryList) {
    if (!term) continue;
    let idx = text.indexOf(term);
    while (idx !== -1) {
      const termEnd = idx + term.length;
      if (start < termEnd && end > idx) {
        return true;
      }
      idx = text.indexOf(term, idx + 1);
    }
  }
  return false;
}

/**
 * Run local formatting rules on an array of paragraphs.
 * @param {Array<{ id: string, index: number, text: string }>} paragraphs
 * @param {string[]} glossaryList
 * @returns {Array<{ id: string, offset: number, original: string, replacement: string, category: string, reason: string, source: 'rule' }>}
 */
export function runRuleEngine(paragraphs, glossaryList = []) {
  const results = [];

  for (const para of paragraphs) {
    const text = para.text;
    if (!text) continue;

    const pushMatch = (start, end, original, replacement, reason) => {
      if (!original || original === replacement) return;
      if (overlapsGlossary(text, start, end, glossaryList)) return;
      results.push({
        id: para.id,
        offset: start,
        original,
        replacement,
        category: 'format',
        reason,
        source: 'rule',
      });
    };

    // Rule 1: Double Sara E (เเ) typed instead of Sara Ae (แ)
    // Keep target tight (เเ + up to 3 following non-space/non-ๆ chars) so it never overlaps adjacent rules.
    const doubleSaraERegex = /เเ+[^\sๆ]{0,3}/g;
    let m;
    while ((m = doubleSaraERegex.exec(text)) !== null) {
      const original = m[0];
      const replacement = original.replace(/เเ/g, 'แ');
      if (replacement !== original) {
        pushMatch(
          m.index,
          m.index + original.length,
          original,
          replacement,
          'พิมพ์สระเอสองตัว (เเ) แทนสระแอ (แ) — ควรใช้รูปสระแอ (แ) ที่ถูกต้อง'
        );
      }
    }

    // Rule 2: Spacing around Mai Yamok (ๆ) per Royal Society guidelines
    // Must have 1 space before ๆ (and 1 space after ๆ when followed by Thai characters).
    const maiYamokRegex = /([ก-๛]{1,3})( ?)ๆ([ก-๛]{0,2})/g;
    while ((m = maiYamokRegex.exec(text)) !== null) {
      const [fullMatch, beforeWord, spaceBefore, afterWord] = m;
      const missingBefore = spaceBefore === '';
      const missingAfter = afterWord.length > 0;
      if (missingBefore || missingAfter) {
        const replacement = `${beforeWord} ๆ${missingAfter ? ` ${afterWord}` : ''}`;
        let reason = 'ตามหลักเกณฑ์ราชบัณฑิตยสภา ต้องเว้นวรรค 1 เคาะหน้าและหลังไม้ยมก (ๆ)';
        if (missingBefore && !missingAfter) {
          reason = 'ตามหลักเกณฑ์ราชบัณฑิตยสภา ต้องเว้นวรรค 1 เคาะหน้าไม้ยมก (ๆ)';
        } else if (!missingBefore && missingAfter) {
          reason = 'ตามหลักเกณฑ์ราชบัณฑิตยสภา ต้องเว้นวรรค 1 เคาะหลังไม้ยมก (ๆ)';
        }
        pushMatch(
          m.index,
          m.index + fullMatch.length,
          fullMatch,
          replacement,
          reason
        );
      }
    }

    // Rule 3: Duplicate / multiple consecutive spaces between non-whitespace tokens
    // Preserves leading indentation by requiring non-whitespace on both sides, while targeting only the spaces.
    const multiSpaceRegex = /(?<=\S)( {2,})(?=\S)/g;
    while ((m = multiSpaceRegex.exec(text)) !== null) {
      const spaces = m[1];
      pushMatch(
        m.index,
        m.index + spaces.length,
        spaces,
        ' ',
        'มีช่องว่างซ้ำซ้อนเกิน 1 เคาะ ควรลดให้เหลือเพียง 1 เคาะ'
      );
    }
  }

  return results;
}
