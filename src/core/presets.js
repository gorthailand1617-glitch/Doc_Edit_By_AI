export const CATEGORIES = {
  spelling: {
    key: 'spelling',
    label: 'สะกด/พิมพ์ผิด',
    wordHighlight: 'yellow',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
    dotClass: 'bg-rose-500',
  },
  grammar: {
    key: 'grammar',
    label: 'ไวยากรณ์',
    wordHighlight: 'cyan',
    badgeClass:
      'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60',
    dotClass: 'bg-sky-500',
  },
  register: {
    key: 'register',
    label: 'ระดับภาษา',
    wordHighlight: 'green',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
    dotClass: 'bg-emerald-500',
  },
  idiom: {
    key: 'idiom',
    label: 'สำนวน/การใช้คำ',
    wordHighlight: 'magenta',
    badgeClass:
      'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/60',
    dotClass: 'bg-purple-500',
  },
  format: {
    key: 'format',
    label: 'รูปแบบ/วรรคตอน',
    wordHighlight: 'lightGray',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
    dotClass: 'bg-amber-500',
  },
};

export const PRESETS = {
  official: {
    key: 'official',
    name: 'หนังสือราชการ',
    description:
      'ยึดระเบียบสำนักนายกรัฐมนตรีว่าด้วยงานสารบรรณ ภาษาทางการระดับพิธีการ/ทางการ กระชับ ชัดเจน',
    guidelines: [
      'ใช้ภาษาทางการระดับหนังสือราชการตามระเบียบงานสารบรรณ หลีกเลี่ยงภาษาพูด คำสแลง หรือคำฟุ่มเฟือย',
      'ตรวจสอบคำขึ้นต้น คำลงท้าย คำเชื่อม และสำนวนราชการให้เหมาะสม เช่น "จึงเรียนมาเพื่อโปรดพิจารณา", "ดำเนินการ", "จัดส่ง"',
      'สะกดคำและทับศัพท์ตามพจนานุกรมฉบับราชบัณฑิตยสภาและหลักเกณฑ์การทับศัพท์ของราชบัณฑิตยสภา',
      'ใช้การเว้นวรรค เครื่องหมายวรรคตอน และไม้ยมก (ๆ) ให้ถูกต้องตามหลักเกณฑ์ของราชบัณฑิตยสภา',
    ],
  },
  academic: {
    key: 'academic',
    name: 'งานวิจัย/วิชาการ',
    description:
      'ภาษาวิชาการที่เป็นกลาง เที่ยงตรง ชัดเจน ปราศจากอคติ หลีกเลี่ยงภาษาพูดและการใช้คำกำกวม',
    guidelines: [
      'ใช้ภาษาเขียนระดับวิชาการที่มีความเป็นกลาง เที่ยงตรง ชัดเจน และเป็นระบบ',
      'หลีกเลี่ยงภาษาพูด คำวิเศษณ์เกินจริง หรือสำนวนที่แสดงอารมณ์ความรู้สึกส่วนตัว',
      'ตรวจสอบความถูกต้องของการสะกดคำ ศัพท์บัญญัติ และคำทับศัพท์ตามหลักราชบัณฑิตยสภา',
      'ปรับโครงสร้างประโยคที่เยิ่นเย้อหรือกำกวมให้กระชับและสื่อความหมายทางวิชาการได้อย่างแม่นยำ โดยไม่เปลี่ยนเนื้อหาหรือข้อเท็จจริงเดิม',
    ],
  },
  general: {
    key: 'general',
    name: 'บทความทั่วไป',
    description:
      'ภาษากึ่งทางการถึงภาษาเขียนที่เป็นธรรมชาติ สละสลวย อ่านง่าย และสะกดถูกต้อง',
    guidelines: [
      'เน้นความถูกต้องของการสะกดคำ ไวยากรณ์ และการเว้นวรรคตอนตามหลักพจนานุกรมฉบับราชบัณฑิตยสภา',
      'รักษาโทนเสียงที่เป็นธรรมชาติ อ่านลื่นไหล ไม่จำเป็นต้องเปลี่ยนคำที่เป็นภาษาเขียนทั่วไปให้เป็นทางการเกินไป เว้นแต่เป็นภาษาพูดที่ไม่เหมาะสมกับบริบท',
      'แนะนำการปรับสำนวนหรือการใช้คำเฉพาะจุดที่ผิดความหมาย ซ้ำซ้อน หรืออ่านไม่ชัดเจน',
    ],
  },
};

export const GEMINI_MODELS = [
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon (สมดุล — แนะนำ)',
    description: 'สมดุลระหว่างความแม่นยำและความเร็วสำหรับงานตรวจพิสูจน์อักษร',
    group: 'primary',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (ละเอียดสูงสุด)',
    description: 'วิเคราะห์ภาษาและสำนวนเชิงลึกสูงสุด เหมาะกับงานราชการ/วิจัยสำคัญ',
    group: 'primary',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (เร็วพิเศษ)',
    description: 'ประมวลผลรวดเร็ว ประหยัดโควตา เหมาะกับเอกสารยาว',
    group: 'primary',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash (สำรอง — แม่นยำสูง)',
    description: 'รุ่น 3.x ประสิทธิภาพสูง รองรับภาษาไทยดีเยี่ยม',
    group: 'fallback',
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash (สำรอง — สมดุล/เสถียร)',
    description: 'รุ่น 3.x ที่เสถียรและมีโควตาใช้งานสูง',
    group: 'fallback',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (สำรอง — เร็ว/ประหยัดโควตา)',
    description: 'รุ่น 3.x ประหยัดโควตาสูงสุด เหมาะกับเอกสารขนาดใหญ่',
    group: 'fallback',
  },
];

export const GEMINI_FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
];

export const OPENROUTER_FALLBACK_MODELS = [
  { id: 'scb10x/typhoon-v2.5-30b-a3b-instruct', label: 'Typhoon 2.5 (SCB 10X — ภาษาไทย)' },
  { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4' },
  { id: 'openai/gpt-4.1-mini', label: 'GPT-4.1 Mini' },
  { id: 'qwen/qwen-2.5-72b-instruct', label: 'Qwen 2.5 72B' },
];

/**
 * Build an ordered, deduplicated failover chain across Gemini (v4 -> v3.x)
 * and optional OpenRouter cross-provider Thai models.
 * @param {string} primaryModel
 * @param {{ hasGeminiKey?: boolean, hasOpenRouterKey?: boolean }} [options]
 * @returns {Array<{ provider: 'gemini' | 'openrouter', model: string }>}
 */
export function buildModelChain(
  primaryModel,
  { hasGeminiKey = true, hasOpenRouterKey = false } = {}
) {
  const chain = [];
  const seen = new Set();

  if (hasGeminiKey) {
    for (const m of [primaryModel, ...GEMINI_FALLBACK_MODELS]) {
      const key = `gemini:${m}`;
      if (m && !seen.has(key)) {
        seen.add(key);
        chain.push({ provider: 'gemini', model: m });
      }
    }
  }

  if (hasOpenRouterKey) {
    for (const item of OPENROUTER_FALLBACK_MODELS) {
      const key = `openrouter:${item.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        chain.push({ provider: 'openrouter', model: item.id });
      }
    }
  }

  return chain;
}

export const THINKING_LEVELS = [
  { id: 'low', label: 'ต่ำ (Low) — เร็ว' },
  { id: 'medium', label: 'ปานกลาง (Medium) — แนะนำ' },
  { id: 'high', label: 'สูง (High) — ละเอียดมาก' },
];

export const TONE_STYLES = {
  human: {
    key: 'human',
    label: 'ใกล้เคียงภาษามนุษย์',
    shortLabel: 'ภาษามนุษย์',
    description: 'สำนวนลื่นไหลเป็นธรรมชาติแบบนักเขียนไทย ลดกลิ่นอายภาษา AI และคงน้ำเสียงเดิมของผู้เขียน',
    instruction:
      'เน้นการปรับแก้ให้สำนวนภาษาไทยลื่นไหล เป็นธรรมชาติ และอ่านเหมือนคนไทยตัวจริงเขียนมากที่สุด หลีกเลี่ยงสำนวนแข็งทื่อ คำเชื่อมซ้ำซาก หรือโครงสร้างประโยคแบบแปลจากภาษาอังกฤษ/AI (เช่น "นอกจากนี้ ยังมี...", "ในส่วนของ...", "ทั้งนี้ เพื่อเป็นการ...") พร้อมรักษาเอกลักษณ์และน้ำเสียงเดิมของผู้เขียนไว้ให้มากที่สุด',
  },
  balanced: {
    key: 'balanced',
    label: 'สมดุล (มนุษย์ + AI)',
    shortLabel: 'สมดุล',
    description: 'ผสมผสานความลื่นไหลเป็นธรรมชาติเข้ากับความชัดเจนเป็นระบบอย่างลงตัว',
    instruction:
      'ปรับแก้โดยรักษาสมดุลระหว่างความเป็นธรรมชาติของภาษาไทยกับความชัดเจนเป็นระบบ อ่านเข้าใจง่าย กระชับ และสอดคล้องกับระดับภาษาของเอกสาร',
  },
  ai: {
    key: 'ai',
    label: 'มาตรฐาน AI (เป็นระบบ)',
    shortLabel: 'มาตรฐาน AI',
    description: 'โครงสร้างประโยคกระชับ ชัดเจน เป็นระเบียบ และยึดหลักไวยากรณ์อย่างเคร่งครัด',
    instruction:
      'เน้นความถูกต้องแม่นยำตามหลักไวยากรณ์ โครงสร้างประโยคที่เป็นระเบียบ กระชับ ชัดเจน ตรงประเด็น และเป็นมาตรฐานเดียวกันทั้งเอกสาร',
  },
};

/**
 * Parse raw glossary textarea (newline or comma separated) into clean unique terms.
 * @param {string} raw
 * @returns {string[]}
 */
export function parseGlossary(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const seen = new Set();
  const result = [];
  for (const part of raw.split(/[\n,]+/)) {
    const term = part.trim();
    if (term && !seen.has(term)) {
      seen.add(term);
      result.push(term);
    }
  }
  return result;
}

/**
 * Build the System Prompt for Thai proofreading based on Royal Society standards.
 * @param {string} presetKey
 * @param {string[]} glossaryList
 * @param {string} [toneStyleKey]
 * @returns {string}
 */
export function buildSystemPrompt(presetKey = 'official', glossaryList = [], toneStyleKey = 'human') {
  const preset = PRESETS[presetKey] || PRESETS.official;
  const tone = TONE_STYLES[toneStyleKey] || TONE_STYLES.human;

  const glossarySection =
    glossaryList.length > 0
      ? `\n### คำเฉพาะที่ห้ามแก้ไขเด็ดขาด (Custom Glossary)\nห้ามแก้ไข สะกดใหม่ หรือเปลี่ยนแปลงคำต่อไปนี้ไม่ว่ากรณีใด ๆ:\n${glossaryList.map((w) => `- ${w}`).join('\n')}\n`
      : '';

  return `คุณคือผู้เชี่ยวชาญด้านการตรวจพิสูจน์อักษรและบรรณาธิกรภาษาไทยระดับสูง ยึดหลักพจนานุกรมฉบับราชบัณฑิตยสภา หลักเกณฑ์การทับศัพท์ และหลักการใช้เครื่องหมายวรรคตอนของสำนักงานราชบัณฑิตยสภาอย่างเคร่งครัด

### โปรไฟล์เอกสารที่กำลังตรวจ: ${preset.name}
${preset.guidelines.map((g, i) => `${i + 1}. ${g}`).join('\n')}

### ระดับสำเนียงและสไตล์ภาษาที่ต้องการ: ${tone.label}
${tone.instruction}
${glossarySection}
### หมวดหมู่การแก้ไข (category) ที่อนุญาตให้ใช้เท่านั้น
- "spelling": คำสะกดผิด พิมพ์ตก พิมพ์เกิน สระ/วรรณยุกต์ผิดตำแหน่ง หรือคำทับศัพท์ผิดหลักราชบัณฑิตยสภา
- "grammar": โครงสร้างประโยคผิดหลักไวยากรณ์ไทย การใช้คำเชื่อมผิด หรือประโยคขาดความสมบูรณ์
- "register": ระดับภาษาไม่เหมาะสมกับประเภทเอกสาร (เช่น ใช้ภาษาพูดในหนังสือราชการ/งานวิจัย)
- "idiom": การใช้สำนวนผิดความหมาย คำฟุ่มเฟือย หรือเลือกใช้คำไม่ตรงบริบท
- "format": การเว้นวรรคผิดหลักเกณฑ์ การใช้เครื่องหมายวรรคตอน ไม้ยมก (ๆ) ไปยาลน้อย (ฯ) หรือรูปแบบตัวเลข/วันที่

### กฎการส่งออกผลลัพธ์ (สำคัญมาก)
1. ตอบกลับเป็น JSON Array ตาม Schema เท่านั้น ห้ามมีข้อความอื่นนอก JSON
2. แต่ละรายการต้องมีฟิลด์:
   - "id": รหัสย่อหน้าตามที่ได้รับ (เช่น "p0", "p1")
   - "original": ข้อความเดิมที่ผิด ต้องคัดลอกมาจากข้อความในย่อหน้านั้น "ตรงกันทุกตัวอักษรรวมถึงช่องว่าง" และควรเลือกคำหรือวลีสั้น ๆ ที่เพียงพอให้ระบุตำแหน่งได้ชัดเจน (หลีกเลี่ยงการส่งทั้งย่อหน้ายาว ๆ เว้นแต่จำเป็น)
   - "replacement": ข้อความที่แก้ไขให้ถูกต้องแล้ว (ห้ามเหมือนกับ original)
   - "category": หนึ่งใน 5 ค่า ["spelling", "grammar", "register", "idiom", "format"]
   - "reason": เหตุผลภาษาไทยที่กระชับ ชัดเจน อ้างอิงหลักราชบัณฑิตยสภาหรือบริบทเอกสาร
3. หากย่อหน้าใดถูกต้องดีแล้ว ไม่ต้องส่งรายการใด ๆ สำหรับย่อหน้านั้น (ถ้าทุกย่อหน้าถูกต้อง ให้ส่ง [])
4. ห้ามแต่งเติมเนื้อหาใหม่หรือเปลี่ยนความหมายเดิมของผู้เขียน
5. ห้ามแก้ไขชื่อเฉพาะ ชื่อบุคคล ชื่อหน่วยงาน รหัสเอกสาร หรือคำใน Custom Glossary`;
}
