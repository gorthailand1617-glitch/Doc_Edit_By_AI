/**
 * OPA Lesson Plan Analyzer (KKPAO Model, HIPS, Open Approach, Thinking Whiteboard & ว.PA ว.9/2564)
 * Runs deterministically in Web Worker / local mode with zero API calls.
 */

export const PA_INDICATORS = [
  {
    id: 1,
    title: 'เข้าถึงสิ่งที่เรียนและเข้าใจบทเรียน',
    pattern: /เข้าถึงสิ่งที่เรียน|เข้าใจบทเรียน|ตัวชี้วัด\s*(?:ที่\s*)?1\b|PA\s*1\b|เชื่อมโยงความหมาย|สื่อความหมาย/i,
    coachTip: 'ลองระบุวิธีช่วยให้ผู้เรียนเข้าถึงสาระสำคัญ เช่น สื่อจริง ใบกิจกรรม หรือคำสั่งที่ชัดเจนในขั้นนำ',
  },
  {
    id: 2,
    title: 'เชื่อมโยงความรู้/ประสบการณ์เดิมกับการเรียนรู้ใหม่',
    pattern: /ความรู้เดิม|ประสบการณ์เดิม|ทบทวนความรู้|Do\s*Now|ตัวชี้วัด\s*(?:ที่\s*)?2\b|PA\s*2\b/i,
    coachTip: 'เพิ่มกิจกรรมกระตุ้นความรู้เดิม (เช่น Do Now หรือคำถามเชื่อมโยงประสบการณ์จริง) ก่อนเข้าสู่บทเรียนใหม่',
  },
  {
    id: 3,
    title: 'สร้างความรู้เอง หรือสร้างประสบการณ์ใหม่จากการเรียนรู้',
    pattern: /สร้างความรู้|สร้างองค์ความรู้|ลงมือปฏิบัติ|ค้นพบด้วยตนเอง|Work\s*Mode|Thinking\s*Whiteboard|ตัวชี้วัด\s*(?:ที่\s*)?3\b|PA\s*3\b/i,
    coachTip: 'เปิดพื้นที่ให้ผู้เรียนลงมือคิดและสร้างองค์ความรู้ด้วยตนเองผ่านสถานการณ์ปัญหาหรือ Thinking Whiteboard',
  },
  {
    id: 4,
    title: 'ได้รับการกระตุ้นและเกิดแรงจูงใจในการเรียนรู้',
    pattern: /แรงจูงใจ|กระตุ้นความสนใจ|ท้าทาย|เสริมแรง|ชื่นชม|ตัวชี้วัด\s*(?:ที่\s*)?4\b|PA\s*4\b/i,
    coachTip: 'ระบุคำถามท้าทาย สถานการณ์ใกล้ตัว หรือการเสริมแรงเชิงบวกเพื่อกระตุ้นความอยากรู้อยากเห็นของผู้เรียน',
  },
  {
    id: 5,
    title: 'ได้รับการพัฒนาทักษะความเชี่ยวชาญจากการเรียนรู้',
    pattern: /ทักษะความเชี่ยวชาญ|ฝึกทักษะ|ฝึกปฏิบัติ|ประยุกต์ใช้|Gallery\s*Walk|Group\s*of\s*4|ตัวชี้วัด\s*(?:ที่\s*)?5\b|PA\s*5\b/i,
    coachTip: 'ออกแบบช่วงฝึกปฏิบัติหรือแลกเปลี่ยนเรียนรู้ (เช่น HIPS / Group of 4) ที่สะท้อนการพัฒนาทักษะตามจุดประสงค์ P',
  },
  {
    id: 6,
    title: 'ได้รับข้อมูลสะท้อนกลับเพื่อปรับปรุงการเรียนรู้',
    pattern: /ข้อมูลสะท้อนกลับ|สะท้อนกลับ|Feedback|ให้คำแนะนำ|Exit\s*Ticket|ตรวจและแก้ไข|ตัวชี้วัด\s*(?:ที่\s*)?6\b|PA\s*6\b/i,
    coachTip: 'ระบุจังหวะที่ครูหรือเพื่อนร่วมชั้นให้ข้อมูลสะท้อนกลับ (Feedback) เพื่อนำไปปรับปรุงชิ้นงาน/ความคิด',
  },
  {
    id: 7,
    title: 'พัฒนาการเรียนรู้ในบรรยากาศชั้นเรียนที่เหมาะสม',
    pattern: /บรรยากาศ|ปลอดภัย|กัลยาณมิตร|เปิดโอกาส|รับฟัง|ร่วมมือ|ตัวชี้วัด\s*(?:ที่\s*)?7\b|PA\s*7\b/i,
    coachTip: 'เติมข้อความสะท้อนการจัดบรรยากาศชั้นเรียนเชิงบวก ที่ปลอดภัยในการแลกเปลี่ยนความคิดเห็น',
  },
  {
    id: 8,
    title: 'กำกับการเรียนรู้และมีการเรียนรู้แบบนำตนเอง',
    pattern: /นำตนเอง|Self[- ]directed|กำกับการเรียนรู้|ประเมินตนเอง|สะท้อนคิด|Reflective|PLC\s*003|ตัวชี้วัด\s*(?:ที่\s*)?8\b|PA\s*8\b/i,
    coachTip: 'เพิ่มช่วงท้ายคาบให้ผู้เรียนสะท้อนคิด (Reflective / Exit Ticket) หรือวางแผนพัฒนาตนเองต่อ',
  },
];

const OBJECTIVE_SECTION_HINT =
  /จุดประสงค์การเรียนรู้|จุดประสงค์|KPA|KSA|ด้านความรู้\s*\(?K\)?|ด้านทักษะ|ด้านเจตคติ|ตัวชี้วัด/i;

// Non-measurable verbs in behavioral objectives (KPA/KSA)
const NON_MEASURABLE_RULES = [
  {
    regex: /((?:นักเรียน|ผู้เรียน)\s*สามารถ)\s*เข้าใจ/g,
    replaceFn: (_, prefix) => `${prefix}อธิบาย`,
    reason:
      'เพื่อนคู่คิด (OPA): คำว่า "เข้าใจ" เป็นคำกริยาที่วัดผลโดยตรงได้ยาก แนะนำปรับเป็นคำกริยาเชิงพฤติกรรมที่วัดได้จริง เช่น "อธิบาย", "สรุป", หรือ "ยกตัวอย่าง"',
  },
  {
    regex: /((?:นักเรียน|ผู้เรียน)\s*(?:มีความ)?)\s*เข้าใจ(?!\s*ผิด)/g,
    replaceFn: (_, prefix) => `${prefix.trim()}สามารถอธิบาย`,
    reason:
      'เพื่อนคู่คิด (OPA): ในจุดประสงค์ KPA ควรเปลี่ยนคำว่า "เข้าใจ" เป็นคำกริยาเชิงพฤติกรรมที่สังเกตและวัดได้ เช่น "สามารถอธิบาย", "สรุป", หรือ "เปรียบเทียบ"',
  },
  {
    regex: /(สามารถ)\s*รู้\s*(?:เรื่อง|เกี่ยวกับ)/g,
    replaceFn: (_, prefix) => `${prefix}บอกและอธิบายเรื่อง`,
    reason:
      'เพื่อนคู่คิด (OPA): หลีกเลี่ยงคำว่า "รู้" ในจุดประสงค์การเรียนรู้ แนะนำใช้คำกริยาเชิงพฤติกรรม เช่น "บอก", "ระบุ", หรือ "อธิบาย"',
  },
  {
    regex: /((?:นักเรียน|ผู้เรียน)\s*)(?:รู้|ทราบ)\s*(?:เรื่อง|ถึง|เกี่ยวกับ)/g,
    replaceFn: (_, prefix) => `${prefix}บอกและอธิบายเกี่ยวกับ`,
    reason:
      'เพื่อนคู่คิด (OPA): เปลี่ยน "รู้/ทราบ" เป็นคำกริยาเชิงพฤติกรรมที่วัดผลได้ชัดเจน เช่น "บอก", "จำแนก", หรือ "อธิบาย"',
  },
];

const DESIRABLE_CHARACTERISTICS = [
  'รักชาติ',
  'ซื่อสัตย์สุจริต',
  'มีวินัย',
  'ใฝ่เรียนรู้',
  'อยู่อย่างพอเพียง',
  'มุ่งมั่นในการทำงาน',
  'รักความเป็นไทย',
  'มีจิตสาธารณะ',
];

const CORE_COMPETENCIES = [
  { label: 'การสื่อสาร', regex: /ความสามารถในการสื่อสาร|ด้านการสื่อสาร/i },
  { label: 'การคิด', regex: /ความสามารถในการคิด|ด้านการคิด/i },
  { label: 'การแก้ปัญหา', regex: /ความสามารถในการแก้ปัญหา|ด้านการแก้ปัญหา/i },
  { label: 'การใช้ทักษะชีวิต', regex: /การใช้ทักษะชีวิต|ทักษะชีวิต/i },
  { label: 'การใช้เทคโนโลยี', regex: /การใช้เทคโนโลยี|เทคโนโลยีสารสนเทศ/i },
];

const INNOVATION_CATALOG = [
  {
    key: 'kkpao',
    label: 'KKPAO / Lesson Study (PLC 001-003)',
    regex: /KKPAO|Lesson\s*Study|PLC\s*00[1-3]|ศึกษาชั้นเรียน|สะท้อนผล/i,
  },
  {
    key: 'hips',
    label: 'HIPS (High Impact Practices)',
    regex: /HIPS|Think[- ]Pair[- ]Share|Quick\s*Writing|Gallery\s*Walk|Exit\s*Ticket|Frayer\s*Model|Group\s*of\s*4|Jigsaw|2W3P/i,
  },
  {
    key: 'open_approach',
    label: 'Open Approach (Flow 1 / Flow 2)',
    regex: /Open\s*Approach|วิธีการแบบเปิด|Flow\s*[12]|สถานการณ์ปัญหา|คำสั่งเปิดกว้าง|ร่องรอยความคิด/i,
  },
  {
    key: 'thinking_whiteboard',
    label: 'Thinking Whiteboard / Thinking School',
    regex: /Thinking\s*Whiteboard|Thinking\s*School|Do\s*Now|Purpose|Work\s*Mode|Reflective|Self[- ]directed/i,
  },
];

/**
 * Generate deterministic OPA pedagogical suggestions on paragraphs (e.g., non-measurable KPA verbs).
 * @param {Array<{ id: string, sectionPath?: string, text: string }>} paragraphs
 */
export function runLessonPlanRules(paragraphs = []) {
  const results = [];
  let inObjectiveContext = false;

  for (const para of paragraphs) {
    const text = para.text || '';
    if (!text.trim()) continue;

    if (OBJECTIVE_SECTION_HINT.test(text) || OBJECTIVE_SECTION_HINT.test(para.sectionPath || '')) {
      inObjectiveContext = true;
    } else if (/กิจกรรมการเรียนรู้|ขั้นนำ|ขั้นสอน|ขั้นสรุป|การวัดและประเมินผล|สื่อการเรียนรู้/i.test(text)) {
      inObjectiveContext = false;
    }

    const looksLikeObjectiveLine =
      inObjectiveContext ||
      OBJECTIVE_SECTION_HINT.test(para.sectionPath || '') ||
      /^\s*(?:[๑-๙\d]+\.|\(?[KPSA]\)?[:.\s]|เพื่อให้นักเรียน|หลังจากเรียน)/.test(text);

    if (!looksLikeObjectiveLine) continue;

    const claimed = [];
    for (const rule of NON_MEASURABLE_RULES) {
      rule.regex.lastIndex = 0;
      let match;
      while ((match = rule.regex.exec(text)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        if (claimed.some(([s, e]) => start < e && end > s)) continue;

        const replacement = rule.replaceFn(...match);
        if (!replacement || replacement === match[0]) continue;

        claimed.push([start, end]);
        results.push({
          id: para.id,
          offset: start,
          original: match[0],
          replacement,
          category: 'pedagogy',
          reason: rule.reason,
          source: 'opa_rule',
          contextBefore: text.slice(Math.max(0, start - 24), start),
          contextAfter: text.slice(end, Math.min(text.length, end + 24)),
        });
      }
    }
  }

  return results;
}

/**
 * Analyze a full lesson plan document against OPA / KKPAO / HIPS / Open Approach /
 * Thinking Whiteboard / 8 PA Indicators (ว.9/2564) and Rubrics criteria.
 * @param {Array<{ id: string, sectionPath?: string, text: string }>} paragraphs
 */
export function analyzeLessonPlanStructure(paragraphs = []) {
  const fullText = paragraphs.map((p) => p.text || '').join('\n');

  const isLessonPlanDetected =
    /แผนการจัดการเรียนรู้|แผนการสอน|จุดประสงค์การเรียนรู้|มาตรฐานการเรียนรู้|ตัวชี้วัด|กิจกรรมการเรียนรู้|การวัดและประเมินผล/i.test(
      fullText
    );

  // 1. KPA / KSA coverage
  const hasK = /ด้านความรู้|พุทธิพิสัย|\bK\s*[:.)]|ความรู้\s*\(K\)/i.test(fullText);
  const hasP = /ด้านทักษะ|ทักษะพิสัย|\bP\s*[:.)]|ทักษะ(?:กระบวนการ)?\s*\(P\)/i.test(fullText);
  const hasA = /ด้านเจตคติ|ด้านคุณลักษณะ|เจตพิสัย|\bA\s*[:.)]|เจตคติ\s*\(A\)/i.test(fullText);

  const nonMeasurableCount = (
    fullText.match(/(?:นักเรียน|ผู้เรียน)\s*(?:สามารถ)?\s*(?:เข้าใจ|รู้เรื่อง|ทราบถึง)/g) || []
  ).length;

  // 2. Desirable characteristics (8) & Core competencies (5)
  const matchedCharacteristics = DESIRABLE_CHARACTERISTICS.filter((item) =>
    fullText.includes(item)
  );
  const matchedCompetencies = CORE_COMPETENCIES.filter((c) => c.regex.test(fullText)).map(
    (c) => c.label
  );

  // 3. Active Learning Innovations & Problem Scenario (1-4)
  const detectedInnovations = INNOVATION_CATALOG.filter((item) => item.regex.test(fullText)).map(
    (item) => ({ key: item.key, label: item.label })
  );
  const problemScenarioDetected = /สถานการณ์ปัญหา|คำถามเปิดกว้าง|Open\s*Approach|คำสั่งเปิดกว้าง/i.test(
    fullText
  );

  // 4. 8 PA Indicators (ว.9/2564)
  const paIndicators = PA_INDICATORS.map((ind) => ({
    id: ind.id,
    title: ind.title,
    matched: ind.pattern.test(fullText),
    coachTip: ind.coachTip,
  }));
  const matchedPaCount = paIndicators.filter((i) => i.matched).length;

  // 5. Assessment, Rubrics & e-Portfolio (15 PA indicators)
  const hasAssessmentTools = /เครื่องมือ(?:วัด|ประเมิน)|แบบประเมิน|แบบสังเกต|แบบทดสอบ|ใบงาน/i.test(
    fullText
  );
  const hasRubrics = /Rubric|รูบริก|เกณฑ์การให้คะแนน|เกณฑ์การประเมิน|เกณฑ์ผ่าน/i.test(fullText);
  const hasEPortfolio = /e-?Portfolio|หลักฐานดิจิทัล|ร่องรอยการเรียนรู้|15\s*ตัวชี้วัด|ว\.?\s*9\s*\/\s*2564/i.test(
    fullText
  );

  // Readiness Score (0 - 100)
  let score = 0;
  if (hasK) score += 10;
  if (hasP) score += 10;
  if (hasA) score += 10;
  if (nonMeasurableCount === 0 && (hasK || hasP || hasA)) score += 10;
  if (matchedCharacteristics.length > 0) score += 5;
  if (matchedCompetencies.length > 0) score += 5;
  if (detectedInnovations.length > 0) score += 15;
  if (problemScenarioDetected) score += 10;
  score += Math.round((matchedPaCount / 8) * 15);
  if (hasAssessmentTools) score += 5;
  if (hasRubrics) score += 5;
  score = Math.min(100, score);

  // Coach recommendations (supportive, non-judgmental)
  const coachRecommendations = [];
  if (!hasK || !hasP || !hasA) {
    const missing = [!hasK && 'K (ความรู้)', !hasP && 'P (ทักษะ)', !hasA && 'A (เจตคติ)']
      .filter(Boolean)
      .join(', ');
    coachRecommendations.push(
      `ลองเติมจุดประสงค์การเรียนรู้ให้ครบทั้ง KPA/KSA (ยังขาด: ${missing}) เพื่อความสมบูรณ์ตามกรอบ OPA`
    );
  }
  if (nonMeasurableCount > 0) {
    coachRecommendations.push(
      `พบคำกริยาที่วัดผลได้ยากในจุดประสงค์ ${nonMeasurableCount} จุด (เช่น "เข้าใจ/รู้") — สามารถกดรับคำแนะนำจากรายการด้านล่างเพื่อเปลี่ยนเป็นคำกริยาเชิงพฤติกรรมได้เลย`
    );
  }
  if (detectedInnovations.length === 0) {
    coachRecommendations.push(
      'แนะนำบูรณาการกลวิธี Active Learning เช่น HIPS (Think-Pair-Share, Gallery Walk, Exit Ticket), Open Approach หรือ Thinking Whiteboard ลงในขั้นจัดกิจกรรม'
    );
  }
  if (!problemScenarioDetected) {
    coachRecommendations.push(
      'หากสอนแนว Open Approach ลองเพิ่มสถานการณ์ปัญหา (รูปแบบที่ 1-4) และคำสั่งเปิดกว้างที่เน้นร่องรอยความคิด (Flow 1 / Flow 2)'
    );
  }
  if (!hasRubrics) {
    coachRecommendations.push(
      'ควรระบุเกณฑ์การประเมินแบบ Rubrics และเกณฑ์ผ่านที่สอดคล้องกับจุดประสงค์ KPA/KSA ทุกข้อ'
    );
  }
  if (!hasEPortfolio) {
    coachRecommendations.push(
      'สามารถระบุแนวทางเก็บหลักฐานดิจิทัล (e-Portfolio) เพื่อรองรับการประเมิน ว.PA 15 ตัวชี้วัดเพิ่มเติมได้'
    );
  }

  return {
    isLessonPlanDetected,
    readinessScore: score,
    kpaCoverage: {
      hasK,
      hasP,
      hasA,
      nonMeasurableCount,
    },
    characteristicsAndCompetencies: {
      characteristicsCount: matchedCharacteristics.length,
      characteristics: matchedCharacteristics,
      competenciesCount: matchedCompetencies.length,
      competencies: matchedCompetencies,
    },
    activeLearningInnovations: detectedInnovations,
    problemScenarioDetected,
    assessmentAndRubrics: {
      hasAssessmentTools,
      hasRubrics,
      hasEPortfolio,
    },
    paIndicators,
    matchedPaCount,
    coachRecommendations,
  };
}
