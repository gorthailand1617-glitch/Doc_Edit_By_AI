import { describe, expect, it } from 'vitest';
import {
  analyzeLessonPlanStructure,
  runLessonPlanRules,
} from '../lessonPlanAnalyzer.js';
import { buildSystemPrompt, CATEGORIES, PRESETS } from '../presets.js';

describe('OPA Lesson Plan Analyzer', () => {
  it('flags non-measurable KPA verbs in objectives and suggests behavioral verbs', () => {
    const paragraphs = [
      { id: 'p0', sectionPath: 'จุดประสงค์การเรียนรู้', text: 'จุดประสงค์การเรียนรู้' },
      {
        id: 'p1',
        sectionPath: 'จุดประสงค์การเรียนรู้',
        text: '1. นักเรียนสามารถเข้าใจหลักการบวกเศษส่วนได้อย่างถูกต้อง',
      },
      {
        id: 'p2',
        sectionPath: 'จุดประสงค์การเรียนรู้',
        text: '2. ผู้เรียนรู้เรื่องโครงสร้างประโยคภาษาไทย',
      },
      {
        id: 'p3',
        sectionPath: 'กิจกรรมการเรียนรู้',
        text: 'ขั้นสอน: ครูสร้างบรรยากาศที่เข้าใจง่ายและเป็นกันเอง',
      },
    ];

    const suggestions = runLessonPlanRules(paragraphs);
    expect(suggestions.length).toBe(2);
    expect(suggestions[0]).toMatchObject({
      id: 'p1',
      original: 'นักเรียนสามารถเข้าใจ',
      replacement: 'นักเรียนสามารถอธิบาย',
      category: 'pedagogy',
      source: 'opa_rule',
    });
    expect(suggestions[1]).toMatchObject({
      id: 'p2',
      original: 'ผู้เรียนรู้เรื่อง',
      replacement: 'ผู้เรียนบอกและอธิบายเกี่ยวกับ',
      category: 'pedagogy',
    });
  });

  it('analyzes KPA, innovations, Rubrics, and 8 PA indicators with coach recommendations', () => {
    const richPlan = [
      { id: 'p0', text: 'แผนการจัดการเรียนรู้ เรื่อง การแก้โจทย์ปัญหา' },
      { id: 'p1', text: 'จุดประสงค์การเรียนรู้ ด้านความรู้ (K): อธิบายขั้นตอนได้' },
      { id: 'p2', text: 'ด้านทักษะ (P): ปฏิบัติและสร้างชิ้นงานบน Thinking Whiteboard' },
      { id: 'p3', text: 'ด้านเจตคติ (A): รับผิดชอบและใฝ่เรียนรู้ ความสามารถในการคิดและแก้ปัญหา' },
      {
        id: 'p4',
        text: 'กิจกรรมการเรียนรู้ (Open Approach + HIPS Think-Pair-Share + Gallery Walk + Exit Ticket): เชื่อมโยงความรู้เดิม สถานการณ์ปัญหา กระตุ้นแรงจูงใจ สร้างความรู้เองในบรรยากาศกัลยาณมิตร พร้อมข้อมูลสะท้อนกลับและสะท้อนคิดแบบนำตนเอง (Self-directed)',
      },
      {
        id: 'p5',
        text: 'การวัดและประเมินผล: ใช้แบบสังเกตและเกณฑ์การประเมิน Rubrics เก็บหลักฐาน e-Portfolio 15 ตัวชี้วัด ว.9/2564',
      },
    ];

    const audit = analyzeLessonPlanStructure(richPlan);
    expect(audit.isLessonPlanDetected).toBe(true);
    expect(audit.kpaCoverage.hasK).toBe(true);
    expect(audit.kpaCoverage.hasP).toBe(true);
    expect(audit.kpaCoverage.hasA).toBe(true);
    expect(audit.problemScenarioDetected).toBe(true);
    expect(audit.assessmentAndRubrics.hasRubrics).toBe(true);
    expect(audit.assessmentAndRubrics.hasEPortfolio).toBe(true);
    expect(audit.activeLearningInnovations.map((i) => i.key)).toEqual(
      expect.arrayContaining(['hips', 'open_approach', 'thinking_whiteboard'])
    );
    expect(audit.matchedPaCount).toBeGreaterThanOrEqual(6);
    expect(audit.readinessScore).toBeGreaterThanOrEqual(80);
  });

  it('provides supportive coach recommendations when KPA/Rubrics are missing', () => {
    const minimalPlan = [
      { id: 'p0', text: 'แผนการสอน วิชาคณิตศาสตร์' },
      { id: 'p1', text: 'จุดประสงค์การเรียนรู้: นักเรียนสามารถเข้าใจเนื้อหา' },
    ];

    const audit = analyzeLessonPlanStructure(minimalPlan);
    expect(audit.kpaCoverage.nonMeasurableCount).toBe(1);
    expect(audit.coachRecommendations.length).toBeGreaterThanOrEqual(3);
  });

  it('registers lesson_plan preset and pedagogy category in prompt builder', () => {
    expect(PRESETS.lesson_plan).toBeDefined();
    expect(CATEGORIES.pedagogy).toBeDefined();
    const prompt = buildSystemPrompt('lesson_plan', [], 'human');
    expect(prompt).toContain('OPA Lesson Plan Assistant');
    expect(prompt).toContain('"pedagogy"');
    expect(prompt).toContain('8 ตัวชี้วัด PA');
  });
});
