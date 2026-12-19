import { useState } from 'react';
import {
  Award,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Compass,
  Sparkles,
} from 'lucide-react';

export function OpaLessonPlanPanel({ audit }) {
  const [expanded, setExpanded] = useState(true);

  if (!audit) return null;

  const {
    isLessonPlanDetected,
    readinessScore,
    kpaCoverage,
    characteristicsAndCompetencies,
    activeLearningInnovations,
    problemScenarioDetected,
    assessmentAndRubrics,
    paIndicators,
    matchedPaCount,
    coachRecommendations,
  } = audit;

  return (
    <div className="noor-card overflow-hidden rounded-[26px]">
      <div className="flex flex-col gap-3 border-b border-[#EDE3D0] bg-[#FAF5EA]/70 px-5 py-4 dark:border-[#D4B372]/15 dark:bg-[#1E2B25]/70 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#223B2F] text-[#FAF5EA] dark:bg-[#345746]">
            <BookOpenCheck className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="font-serif-thai text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
              รายงานวิเคราะห์แผนการจัดการเรียนรู้ (OPA • KKPAO • ว.PA)
            </h2>
            <p className="text-xs text-[#687368] dark:text-[#A9B5AC]">
              {isLessonPlanDetected
                ? 'ประเมินเชิงพัฒนาแบบเพื่อนคู่คิดตามกรอบ KPA/KSA, HIPS, Open Approach, Thinking Whiteboard และ 8 ตัวชี้วัด PA'
                : 'ยังไม่พบหัวข้อมาตรฐานของแผนการสอนครบถ้วน ระบบแสดงผลประเมินเบื้องต้นจากข้อความที่ตรวจพบ'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
          <div className="flex items-center gap-2 rounded-xl border border-[#DFC99B] bg-[#FBF4E4] px-3 py-1.5 dark:border-[#D4B372]/30 dark:bg-[#2C281D]">
            <Award className="h-4 w-4 text-[#8B6725] dark:text-[#F5DFA9]" />
            <span className="text-xs font-bold text-[#6E4F16] dark:text-[#F5DFA9]">
              ความพร้อม OPA: {readinessScore}%
            </span>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-label={expanded ? 'ย่อรายงานวิเคราะห์แผนการสอน' : 'ขยายรายงานวิเคราะห์แผนการสอน'}
            className="noor-btn-secondary inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-4 p-5">
        {/* 4 Summary Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* KPA / KSA */}
          <div className="rounded-xl border border-[#EDE3D0] bg-[#FFFDFA] p-3.5 dark:border-[#D4B372]/15 dark:bg-[#19241F]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-[#223B2F] dark:text-[#FAF5EA]">
                1. จุดประสงค์ KPA / KSA
              </span>
              <span className="text-[11px] font-semibold text-[#687368] dark:text-[#A9B5AC]">
                คุณลักษณะฯ {characteristicsAndCompetencies.characteristicsCount}/8 • สมรรถนะฯ{' '}
                {characteristicsAndCompetencies.competenciesCount}/5
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
              {[
                { label: 'K (ความรู้)', ok: kpaCoverage.hasK },
                { label: 'P (ทักษะ)', ok: kpaCoverage.hasP },
                { label: 'A (เจตคติ)', ok: kpaCoverage.hasA },
              ].map((item) => (
                <span
                  key={item.label}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${
                    item.ok
                      ? 'border-[#C9DDD3] bg-[#EEF4F1] text-[#2C5846] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-[#EBCBC2] bg-[#FBF0EC] text-[#9A4236] dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300'
                  }`}
                >
                  {item.ok ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <CircleAlert className="h-3 w-3" />
                  )}
                  {item.label}
                </span>
              ))}
            </div>
          </div>

          {/* Innovations & Rubrics */}
          <div className="rounded-xl border border-[#EDE3D0] bg-[#FFFDFA] p-3.5 dark:border-[#D4B372]/15 dark:bg-[#19241F]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-[#223B2F] dark:text-[#FAF5EA]">
                2. นวัตกรรม & การวัดผล (Rubrics)
              </span>
              <span className="text-[11px] font-semibold text-[#687368] dark:text-[#A9B5AC]">
                {problemScenarioDetected ? 'พบสถานการณ์ปัญหา' : 'ยังไม่ระบุสถานการณ์ปัญหา'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
              {activeLearningInnovations.length > 0 ? (
                activeLearningInnovations.map((inn) => (
                  <span
                    key={inn.key}
                    className="inline-flex items-center gap-1 rounded-full border border-[#C9DDD3] bg-[#EEF4F1] px-2 py-0.5 text-[#2C5846] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                  >
                    <Sparkles className="h-3 w-3" />
                    {inn.label}
                  </span>
                ))
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E6D3A3] bg-[#F9F3E3] px-2 py-0.5 text-[#8B6725] dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
                  ยังไม่พบคำสำคัญ KKPAO / HIPS / Open Approach
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${
                  assessmentAndRubrics.hasRubrics
                    ? 'border-[#C9DDD3] bg-[#EEF4F1] text-[#2C5846] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-[#E6D3A3] bg-[#F9F3E3] text-[#8B6725] dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300'
                }`}
              >
                {assessmentAndRubrics.hasRubrics ? 'มี Rubrics/เกณฑ์ผ่าน' : 'ควรเพิ่มเกณฑ์ Rubrics'}
              </span>
            </div>
          </div>
        </div>

        {/* 8 PA Indicators */}
        <div className="rounded-xl border border-[#EDE3D0] bg-[#FFFDFA] p-3.5 dark:border-[#D4B372]/15 dark:bg-[#19241F]">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-bold text-[#223B2F] dark:text-[#FAF5EA]">
              3. ความเชื่อมโยง 8 ตัวชี้วัด PA ด้านที่ 1 (ว.9/2564)
            </span>
            <span className="rounded-full bg-[#EEF4F1] px-2 py-0.5 text-[11px] font-bold text-[#2C5846] dark:bg-emerald-950/50 dark:text-emerald-300">
              พบร่องรอย {matchedPaCount} / 8 ตัวชี้วัด
            </span>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {paIndicators.map((ind) => (
              <div
                key={ind.id}
                className="flex items-start gap-2 rounded-lg px-2 py-1 text-xs"
              >
                {ind.matched ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#345746] dark:text-emerald-400" />
                ) : (
                  <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B88933] dark:text-amber-400" />
                )}
                <span
                  className={
                    ind.matched
                      ? 'font-medium text-[#22352C] dark:text-[#E5ECE7]'
                      : 'text-[#687368] dark:text-[#A9B5AC]'
                  }
                >
                  PA {ind.id}: {ind.title}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Coach Recommendations */}
        {coachRecommendations.length > 0 && (
          <div className="rounded-xl border border-[#DFC99B]/80 bg-[#FBF6EA] p-3.5 dark:border-[#D4B372]/25 dark:bg-[#232119]">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#6E4F16] dark:text-[#F5DFA9]">
              <Compass className="h-4 w-4" />
              ข้อเสนอแนะเชิงพัฒนาแบบเพื่อนคู่คิด (Coach & Co-learner)
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-[#5C4C38] dark:text-[#E5D7B8]">
              {coachRecommendations.map((tip, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B88933]" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        </div>
      )}
    </div>
  );
}
