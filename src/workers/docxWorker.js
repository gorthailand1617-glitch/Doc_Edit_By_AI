import { extractDocxXmlParts, repackDocxWithUpdatedXml } from '../core/zipEngine.js';
import { runDocumentConsistencyAudit, runRuleEngine } from '../core/rules.js';
import { analyzeLessonPlanStructure, runLessonPlanRules } from '../core/lessonPlanAnalyzer.js';

self.onmessage = (event) => {
  const { id, type, payload } = event.data || {};
  try {
    if (type === 'EXTRACT_XML') {
      const uint8 = payload.uint8 instanceof Uint8Array ? payload.uint8 : new Uint8Array(payload.buffer);
      const result = extractDocxXmlParts(uint8);
      self.postMessage({ id, ok: true, result });
      return;
    }

    if (type === 'RUN_LOCAL_ANALYSIS') {
      const {
        paragraphs = [],
        glossaryList = [],
        preset = 'official',
        enableRuleEngine = true,
        enableConsistencyCheck = true,
      } = payload || {};

      const ruleSuggestions = enableRuleEngine ? runRuleEngine(paragraphs, glossaryList) : [];
      const consistencyResult = runDocumentConsistencyAudit(paragraphs, glossaryList);
      const consistencySuggestions = enableConsistencyCheck ? consistencyResult.suggestions : [];
      const isLessonPlan = preset === 'lesson_plan';
      const lessonPlanSuggestions = isLessonPlan ? runLessonPlanRules(paragraphs) : [];
      const lessonPlanAudit = isLessonPlan ? analyzeLessonPlanStructure(paragraphs) : null;

      self.postMessage({
        id,
        ok: true,
        result: {
          suggestions: [...ruleSuggestions, ...consistencySuggestions, ...lessonPlanSuggestions],
          segmentationStats: consistencyResult.segmentationStats,
          lessonPlanAudit,
        },
      });
      return;
    }

    if (type === 'REPACK_DOCX') {
      const uint8 = payload.uint8 instanceof Uint8Array ? payload.uint8 : new Uint8Array(payload.buffer);
      const outBytes = repackDocxWithUpdatedXml(uint8, payload.updatedXmlParts || {});
      self.postMessage({ id, ok: true, result: outBytes }, [outBytes.buffer]);
      return;
    }

    throw new Error(`Unknown worker action: ${String(type)}`);
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err?.message || 'เกิดข้อผิดพลาดในการประมวลผลเบื้องหลัง',
    });
  }
};
