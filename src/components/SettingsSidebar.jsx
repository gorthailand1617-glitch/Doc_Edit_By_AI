import { useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  Highlighter,
  KeyRound,
  Layers,
  MessageSquareText,
  Pencil,
  RefreshCw,
  Settings2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  GEMINI_MODELS,
  LAYOUT_PROFILES,
  OPENROUTER_FALLBACK_MODELS,
  PRESETS,
  THINKING_LEVELS,
  TONE_STYLES,
  buildModelChain,
  parseGlossary,
} from '../core/presets.js';

export function SettingsSidebar({
  settings,
  onUpdateSetting,
  onUpdateStructureOption,
  onClearApiKeys,
  sectionRef,
}) {
  const [showApiKey, setShowApiKey] = useState(false);
  const [showOpenRouterKey, setShowOpenRouterKey] = useState(false);
  const [editingGeminiKey, setEditingGeminiKey] = useState(() => !settings.apiKey.trim());
  const [editingOpenRouterKey, setEditingOpenRouterKey] = useState(
    () => !settings.openRouterApiKey.trim()
  );

  const glossaryCount = parseGlossary(settings.glossary).length;
  const structOpts = settings.structureOptions;
  const isFullAi = settings.analysisMode !== 'local_only';
  const isTokenSaver = settings.analysisMode === 'token_saver';

  return (
    <aside ref={sectionRef} id="settings-panel" className="order-2 lg:order-1 lg:col-span-4">
      <div className="noor-card space-y-5 rounded-[26px] p-5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
        <div className="flex items-center gap-2.5 border-b border-[#EDE3D0] pb-3 dark:border-[#D4B372]/15">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#3D6351] to-[#274437] text-[#F5E6C4] shadow-sm">
            <Settings2 className="h-4 w-4" />
          </span>
          <h2 className="font-serif-thai text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
            ตั้งค่าการตรวจและโครงสร้าง Word
          </h2>
        </div>

        {/* Analysis Mode Selector */}
        <div role="group" aria-labelledby="group-analysis-mode">
          <p
            id="group-analysis-mode"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#9A742E] dark:text-[#E5C687]" />
            โหมดการวิเคราะห์เอกสาร
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              aria-pressed={isTokenSaver}
              onClick={() => onUpdateSetting('analysisMode', 'token_saver')}
              className={`rounded-full border px-2 py-2 text-center text-[11px] font-semibold transition-all ${
                isTokenSaver ? 'noor-btn-primary border-transparent' : 'noor-btn-secondary'
              }`}
            >
              ประหยัดโทเคน
            </button>
            <button
              type="button"
              aria-pressed={settings.analysisMode === 'full_ai'}
              onClick={() => onUpdateSetting('analysisMode', 'full_ai')}
              className={`rounded-full border px-2 py-2 text-center text-[11px] font-semibold transition-all ${
                settings.analysisMode === 'full_ai'
                  ? 'noor-btn-primary border-transparent'
                  : 'noor-btn-secondary'
              }`}
            >
              AI ละเอียด
            </button>
            <button
              type="button"
              aria-pressed={!isFullAi}
              onClick={() => onUpdateSetting('analysisMode', 'local_only')}
              className={`rounded-full border px-2 py-2 text-center text-[11px] font-semibold transition-all ${
                !isFullAi ? 'noor-btn-primary border-transparent' : 'noor-btn-secondary'
              }`}
            >
              ฟรี Offline
            </button>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-[#687368] dark:text-[#A9B5AC]">
            {isTokenSaver
              ? 'แนะนำสำหรับไฟล์ 50–130+ หน้า: ตัดย่อหน้าซ้ำอัตโนมัติ กรองหัวตารางสั้น และใช้ Thinking ต่ำ (ประหยัดโทเคน 60–80%)'
              : settings.analysisMode === 'full_ai'
                ? 'ตัดคำและจัดโครงสร้างในเครื่อง + ส่งตรวจทุกย่อหน้าผ่าน AI'
                : 'ฟรี 100% ไม่ใช้ API Key: ตัดคำ WTT 2.0 + Rule Engine + วิเคราะห์แผน OPA + จัดโครงสร้าง Word'}
          </p>
        </div>

        {/* API Keys Form (wrapped in <form> for password accessibility & zero DOM warnings) */}
        {isFullAi && (
          <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
          {/* Gemini API Key */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="gemini-api-key"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#345746] dark:text-[#E5C687]" />
                Gemini API Key
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B6725] hover:underline dark:text-[#E5C687]"
              >
                ขอ API Key
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {!editingGeminiKey && settings.apiKey.trim() ? (
              <div className="flex items-center justify-between rounded-xl border border-[#C6DDD0] bg-[#EDF5F0] px-3 py-2 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#24503C] dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#345746] dark:text-emerald-400" />
                  <span>พร้อมใช้งาน Gemini Key</span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingGeminiKey(true)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#2E4A3C] hover:bg-white/80 dark:text-[#E5DEC9] dark:hover:bg-[#22322B]"
                >
                  <Pencil className="h-3 w-3" />
                  แก้ไข
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <input
                    id="gemini-api-key"
                    name="geminiApiKey"
                    type={showApiKey ? 'text' : 'password'}
                    value={settings.apiKey}
                    onChange={(e) => onUpdateSetting('apiKey', e.target.value)}
                    onBlur={() => {
                      if (settings.apiKey.trim()) setEditingGeminiKey(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && settings.apiKey.trim()) {
                        setEditingGeminiKey(false);
                      }
                    }}
                    placeholder="AIzaSy..."
                    autoComplete="off"
                    className="noor-input w-full rounded-xl py-2 pl-3 pr-9 text-sm"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowApiKey((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B766C] hover:text-[#223B2F] dark:text-[#98A69B] dark:hover:text-[#FAF5EA]"
                    aria-label={showApiKey ? 'ซ่อน Gemini API Key' : 'แสดง Gemini API Key'}
                  >
                    {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {settings.apiKey.trim() && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setEditingGeminiKey(false)}
                    className="noor-btn-primary shrink-0 rounded-xl px-3 py-2 text-xs font-semibold transition-all"
                  >
                    ตกลง
                  </button>
                )}
              </div>
            )}
          </div>

          {/* OpenRouter API Key */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="openrouter-api-key"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#345746] dark:text-[#E5C687]" />
                OpenRouter Key
                <span className="rounded-full border border-[#DFD0B4] bg-[#FAF5EA] px-1.5 py-0.5 text-[10px] font-normal text-[#687368] dark:border-[#D4B372]/20 dark:bg-[#22322B] dark:text-[#A9B5AC]">
                  ไม่บังคับ
                </span>
              </label>
              <a
                href="https://openrouter.ai/keys"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B6725] hover:underline dark:text-[#E5C687]"
              >
                ขอ API Key
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {!editingOpenRouterKey && settings.openRouterApiKey.trim() ? (
              <div className="flex items-center justify-between rounded-xl border border-[#C6DDD0] bg-[#EDF5F0] px-3 py-2 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#24503C] dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#345746] dark:text-emerald-400" />
                  <span>พร้อมใช้งาน OpenRouter Key</span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingOpenRouterKey(true)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#2E4A3C] hover:bg-white/80 dark:text-[#E5DEC9] dark:hover:bg-[#22322B]"
                >
                  <Pencil className="h-3 w-3" />
                  แก้ไข
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <input
                    id="openrouter-api-key"
                    name="openRouterApiKey"
                    type={showOpenRouterKey ? 'text' : 'password'}
                    value={settings.openRouterApiKey}
                    onChange={(e) => onUpdateSetting('openRouterApiKey', e.target.value)}
                    onBlur={() => {
                      if (settings.openRouterApiKey.trim()) setEditingOpenRouterKey(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && settings.openRouterApiKey.trim()) {
                        setEditingOpenRouterKey(false);
                      }
                    }}
                    placeholder="sk-or-v1-... (Typhoon / Claude / GPT)"
                    autoComplete="off"
                    className="noor-input w-full rounded-xl py-2 pl-3 pr-9 text-sm"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowOpenRouterKey((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B766C] hover:text-[#223B2F] dark:text-[#98A69B] dark:hover:text-[#FAF5EA]"
                    aria-label={
                      showOpenRouterKey ? 'ซ่อน OpenRouter Key' : 'แสดง OpenRouter Key'
                    }
                  >
                    {showOpenRouterKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {settings.openRouterApiKey.trim() && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setEditingOpenRouterKey(false)}
                    className="noor-btn-primary shrink-0 rounded-xl px-3 py-2 text-xs font-semibold transition-all"
                  >
                    ตกลง
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Ephemeral Key Storage Policy & Free OpenRouter Priority */}
          <div className="noor-panel-subtle space-y-2 rounded-xl px-3 py-2">
            <label
              htmlFor="prefer-free-openrouter"
              className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-[#2C5846] dark:text-emerald-300"
            >
              <input
                id="prefer-free-openrouter"
                name="preferFreeOpenRouter"
                type="checkbox"
                checked={settings.preferFreeOpenRouter !== false}
                onChange={(e) => onUpdateSetting('preferFreeOpenRouter', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#C9B794] accent-[#345746]"
              />
              <span>เน้นโมเดลฟรี OpenRouter (:free) เมื่อโควตา Gemini เต็ม</span>
            </label>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="session-remember-keys"
                className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-[#46594E] dark:text-[#C8D3CA]"
              >
                <input
                  id="session-remember-keys"
                  name="rememberKeysInSession"
                  type="checkbox"
                  checked={settings.rememberKeysInSession}
                  onChange={(e) => onUpdateSetting('rememberKeysInSession', e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#C9B794] accent-[#345746]"
                />
                <span>จำ Key ชั่วคราวในแท็บนี้ (sessionStorage)</span>
              </label>
            {(settings.apiKey || settings.openRouterApiKey) && (
              <button
                type="button"
                onClick={() => {
                  onClearApiKeys();
                  setEditingGeminiKey(true);
                  setEditingOpenRouterKey(true);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#9A4236] hover:bg-[#FBF0EC] dark:text-rose-300 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3 w-3" />
                ล้าง Key
              </button>
            )}
            </div>
          </div>
          <p className="text-[11px] leading-snug text-[#687368] dark:text-[#A9B5AC]">
            ค่าเริ่มต้นเก็บ Key เฉพาะในหน่วยความจำ (RAM) ไม่บันทึกลง localStorage และส่งตรงถึงผู้ให้บริการ AI เท่านั้น
          </p>
        </form>
        )}

        {/* Document Preset */}
        <div role="group" aria-labelledby="group-preset">
          <p
            id="group-preset"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#345746] dark:text-[#E5C687]" />
            โปรไฟล์เอกสาร (Preset)
          </p>
          <div className="grid grid-cols-1 gap-2">
            {Object.values(PRESETS).map((preset) => {
              const active = settings.preset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateSetting('preset', preset.key)}
                  className={`rounded-2xl border p-3 text-left transition-all ${
                    active
                      ? 'border-[#C9A663] bg-[#F6EFE0] shadow-sm ring-1 ring-[#C9A663]/35 dark:border-[#C9A663]/60 dark:bg-[#24362D]'
                      : 'border-[#EBE1CE] bg-[#FFFDFA] hover:border-[#D5C39F] hover:bg-[#FAF5EB] dark:border-[#D4B372]/15 dark:bg-[#1F2D27] dark:hover:border-[#D4B372]/35'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#223B2F] dark:text-[#FAF5EA]">
                      {preset.name}
                    </span>
                    {active && (
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#2E5040] text-[#F5E6C4]">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#687368] dark:text-[#A9B5AC]">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tone Style */}
        <div role="group" aria-labelledby="group-tone">
          <p
            id="group-tone"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]"
          >
            <MessageSquareText className="h-3.5 w-3.5 text-[#345746] dark:text-[#E5C687]" />
            ระดับสำเนียงภาษา (มนุษย์ ↔ AI)
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {Object.values(TONE_STYLES).map((tone) => {
              const active = (settings.toneStyle || 'human') === tone.key;
              return (
                <button
                  key={tone.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateSetting('toneStyle', tone.key)}
                  className={`rounded-full border px-2 py-2 text-center text-xs font-semibold transition-all ${
                    active ? 'noor-btn-primary border-transparent' : 'noor-btn-secondary'
                  }`}
                >
                  {tone.shortLabel}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[11px] leading-snug text-[#687368] dark:text-[#A9B5AC]">
            {(TONE_STYLES[settings.toneStyle] || TONE_STYLES.human).description}
          </p>
        </div>

        {/* Output Mode */}
        <div role="group" aria-labelledby="group-output-mode">
          <p
            id="group-output-mode"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]"
          >
            <Highlighter className="h-3.5 w-3.5 text-[#345746] dark:text-[#E5C687]" />
            โหมดการแก้ไขในไฟล์ Word
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={settings.mode === 'trackChanges'}
              onClick={() => onUpdateSetting('mode', 'trackChanges')}
              className={`rounded-full border px-3 py-2 text-center text-xs font-semibold transition-all ${
                settings.mode === 'trackChanges'
                  ? 'noor-btn-primary border-transparent'
                  : 'noor-btn-secondary'
              }`}
            >
              Track Changes
            </button>
            <button
              type="button"
              aria-pressed={settings.mode === 'highlight'}
              onClick={() => onUpdateSetting('mode', 'highlight')}
              className={`rounded-full border px-3 py-2 text-center text-xs font-semibold transition-all ${
                settings.mode === 'highlight'
                  ? 'noor-btn-primary border-transparent'
                  : 'noor-btn-secondary'
              }`}
            >
              Highlight สี
            </button>
          </div>
          <p className="mt-1 text-[11px] text-[#687368] dark:text-[#A9B5AC]">
            {settings.mode === 'trackChanges'
              ? 'ใช้ w:del / w:ins สามารถกดยอมรับหรือปฏิเสธใน Microsoft Word ได้พร้อม Comment'
              : 'แทนที่คำและไฮไลต์สีแยกตามหมวดหมู่ พร้อมแนบ Word Comment อธิบายเหตุผล'}
          </p>
        </div>

        {/* Thai Segmentation & OOXML Structuring Controls */}
        <div className="noor-panel-subtle space-y-3 rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#223B2F] dark:text-[#FAF5EA]">
            <Layers className="h-3.5 w-3.5 text-[#8B6725] dark:text-[#E5C687]" />
            ตัดคำไทยและจัดโครงสร้าง Word (.docx)
          </div>

          <div>
            <label
              htmlFor="layout-profile-select"
              className="mb-1 block text-[11px] font-semibold text-[#46594E] dark:text-[#C8D3CA]"
            >
              โปรไฟล์จัดรูปเล่มอัตโนมัติ (Layout Profile)
            </label>
            <select
              id="layout-profile-select"
              name="layoutProfile"
              value={structOpts.layoutProfile}
              onChange={(e) => onUpdateStructureOption('layoutProfile', e.target.value)}
              className="noor-input w-full rounded-xl px-2.5 py-2 text-xs font-medium"
            >
              {Object.values(LAYOUT_PROFILES).map((lp) => (
                <option key={lp.key} value={lp.key}>
                  {lp.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] leading-snug text-[#687368] dark:text-[#A9B5AC]">
              {(LAYOUT_PROFILES[structOpts.layoutProfile] || LAYOUT_PROFILES.none).description}
            </p>
          </div>

          <div className="space-y-2 text-[11px] text-[#324B3E] dark:text-[#DCE5DE]">
            <label htmlFor="opt-coalesce-runs" className="flex cursor-pointer items-start gap-2">
              <input
                id="opt-coalesce-runs"
                name="coalesceRuns"
                type="checkbox"
                checked={structOpts.coalesceRuns}
                onChange={(e) => onUpdateStructureOption('coalesceRuns', e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[#345746]"
              />
              <span>รวม Run ที่ขาดกลางคำใน XML อัตโนมัติ (ลดคำขาดจาก rsid)</span>
            </label>

            <label htmlFor="opt-thai-wrap" className="flex cursor-pointer items-start gap-2">
              <input
                id="opt-thai-wrap"
                name="fixThaiWordWrap"
                type="checkbox"
                checked={structOpts.fixThaiWordWrap}
                onChange={(e) => onUpdateStructureOption('fixThaiWordWrap', e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[#345746]"
              />
              <span>ตั้งค่าภาษาไทย (th-TH) ทุก Run เพื่อให้ Word ตัดคำถูกหลัก</span>
            </label>

            <label htmlFor="opt-fix-justify-gaps" className="flex cursor-pointer items-start gap-2">
              <input
                id="opt-fix-justify-gaps"
                name="fixJustifyGaps"
                type="checkbox"
                checked={structOpts.fixJustifyGaps}
                onChange={(e) => onUpdateStructureOption('fixJustifyGaps', e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[#345746]"
              />
              <span>
                แก้ช่องโหว่ชิดขอบภาษาไทย (แนะนำ): ใส่จุดตัดคำ + ล้างช่องว่างแปลก (NBSP/เว้นวรรคซ้ำ) +
                ตั้งชิดขอบปกติเฉพาะย่อหน้าเนื้อหา ไม่ดึงระหว่างตัวอักษร
              </span>
            </label>

            <label
              htmlFor="opt-strip-thai-spaces"
              className={`flex items-start gap-2 pl-5 ${
                !structOpts.fixJustifyGaps ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
              }`}
            >
              <input
                id="opt-strip-thai-spaces"
                name="stripThaiInnerSpaces"
                type="checkbox"
                checked={structOpts.stripThaiInnerSpaces}
                disabled={!structOpts.fixJustifyGaps}
                onChange={(e) => onUpdateStructureOption('stripThaiInnerSpaces', e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[#345746]"
              />
              <span>ลบเว้นวรรคระหว่างอักษรไทยกับไทย (ระวัง: จะลบเว้นวรรคระหว่างวลีด้วย)</span>
            </label>

            <label htmlFor="opt-smart-zwsp" className="flex cursor-pointer items-start gap-2">
              <input
                id="opt-smart-zwsp"
                name="injectSmartZwsp"
                type="checkbox"
                checked={structOpts.injectSmartZwsp}
                onChange={(e) => onUpdateStructureOption('injectSmartZwsp', e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[#345746]"
              />
              <span>แทรกจุดตัดคำอัจฉริยะ (Intl.Segmenter + ล็อกคำเฉพาะ)</span>
            </label>

            <label htmlFor="opt-thai-distribute" className="flex cursor-pointer items-start gap-2">
              <input
                id="opt-thai-distribute"
                name="applyThaiDistribute"
                type="checkbox"
                checked={structOpts.applyThaiDistribute}
                onChange={(e) => onUpdateStructureOption('applyThaiDistribute', e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[#345746]"
              />
              <span>จัดชิดขอบแบบไทย (thaiDistribute) — ดึงระหว่างตัวอักษร บรรทัดสั้นจะเห็นตัวอักษรห่าง</span>
            </label>

            <label htmlFor="opt-protect-headings" className="flex cursor-pointer items-start gap-2">
              <input
                id="opt-protect-headings"
                name="protectHeadingsAndTables"
                type="checkbox"
                checked={structOpts.protectHeadingsAndTables}
                onChange={(e) =>
                  onUpdateStructureOption('protectHeadingsAndTables', e.target.checked)
                }
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[#345746]"
              />
              <span>กันหัวข้อตกหน้า (keepNext) + ซ้ำหัวตารางข้ามหน้า (tblHeader)</span>
            </label>

            <label htmlFor="opt-promote-headings" className="flex cursor-pointer items-start gap-2">
              <input
                id="opt-promote-headings"
                name="promotePseudoHeadings"
                type="checkbox"
                checked={structOpts.promotePseudoHeadings}
                onChange={(e) => onUpdateStructureOption('promotePseudoHeadings', e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[#345746]"
              />
              <span>แปลงหัวข้อเทียมเป็น Heading Style (พร้อมสร้างสารบัญ Auto-TOC)</span>
            </label>

            <label htmlFor="opt-align-tab-columns" className="flex cursor-pointer items-start gap-2">
              <input
                id="opt-align-tab-columns"
                name="alignTabColumns"
                type="checkbox"
                checked={structOpts.alignTabColumns}
                onChange={(e) => onUpdateStructureOption('alignTabColumns', e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[#345746]"
              />
              <span>จัดแนวแท็บคอลัมน์รายชื่อ/คำสั่งให้ตรงทุกบรรทัด (ตั้งระยะ Tab Stop อัตโนมัติ)</span>
            </label>
          </div>
        </div>

        {/* Model & Thinking Level */}
        {isFullAi && (
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label
                htmlFor="gemini-model-select"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]"
              >
                <Cpu className="h-3.5 w-3.5 text-[#345746] dark:text-[#E5C687]" />
                โมเดลหลัก (Gemini)
              </label>
              <select
                id="gemini-model-select"
                name="geminiModel"
                value={settings.model}
                onChange={(e) => onUpdateSetting('model', e.target.value)}
                className="noor-input w-full rounded-xl px-3 py-2 text-xs font-medium"
              >
                <optgroup label="โมเดลหลัก (Gemini 4)">
                  {GEMINI_MODELS.filter((m) => m.group === 'primary').map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="โมเดลสำรอง (Gemini 3.x รุ่นปัจจุบัน)">
                  {GEMINI_MODELS.filter((m) => m.group === 'fallback').map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </optgroup>
              </select>

              {/* Auto-Fallback Chain Info (Unified Sage & Gold Palette) */}
              <div className="noor-panel-subtle mt-2 rounded-xl p-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#254134] dark:text-[#E5C687]">
                  <RefreshCw className="h-3 w-3 shrink-0" />
                  ระบบสลับโมเดลสำรองอัตโนมัติ
                </div>
                <p className="mt-0.5 text-[10px] leading-relaxed text-[#5D6D63] dark:text-[#B4C0B7]">
                  ลำดับสำรอง Gemini 3.x / 4 (เมื่อเจอโควตาเต็ม 429):
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  {buildModelChain(settings.model, { hasGeminiKey: true, hasOpenRouterKey: false })
                    .slice(1)
                    .map((entry, idx) => (
                      <span
                        key={entry.model}
                        className="inline-flex items-center rounded-md border border-[#DFD0B4] bg-[#FFFDF8] px-1.5 py-0.5 text-[10px] font-medium text-[#2E4A3C] dark:border-[#D4B372]/25 dark:bg-[#16211C] dark:text-[#E5DEC9]"
                      >
                        {idx + 1}. {entry.model}
                      </span>
                    ))}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-[#2F614B] dark:text-emerald-300">
                  สำรองข้ามค่ายผ่าน OpenRouter{' '}
                  {settings.openRouterApiKey.trim()
                    ? '(เปิดใช้งานอยู่)'
                    : '(กรอก OpenRouter Key เพื่อเปิดใช้)'}
                  :
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {OPENROUTER_FALLBACK_MODELS.map((m, idx) => (
                    <span
                      key={m.id}
                      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                        settings.openRouterApiKey.trim()
                          ? 'border-[#C6DDD0] bg-[#EDF5F0] text-[#24503C] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200'
                          : 'border-[#E6DAC4] bg-[#FFFDF8]/70 text-[#8A8578] dark:border-[#D4B372]/15 dark:bg-[#16211C]/60 dark:text-[#6E7C72]'
                      }`}
                    >
                      {idx + 1}. {m.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="thinking-level-select"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#8B6725] dark:text-[#E5C687]" />
                ระดับการคิด (Thinking Level)
              </label>
              <select
                id="thinking-level-select"
                name="thinkingLevel"
                value={settings.thinkingLevel}
                onChange={(e) => onUpdateSetting('thinkingLevel', e.target.value)}
                className="noor-input w-full rounded-xl px-3 py-2 text-xs font-medium"
              >
                {THINKING_LEVELS.map((lvl) => (
                  <option key={lvl.id} value={lvl.id}>
                    {lvl.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Rule Engine & Consistency Switches */}
        <div className="noor-panel-subtle space-y-3 rounded-xl p-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div id="label-rule-engine" className="text-xs font-semibold text-[#223B2F] dark:text-[#FAF5EA]">
                Rule Engine + WTT 2.0 ในเครื่อง
              </div>
              <p className="mt-0.5 text-[11px] text-[#687368] dark:text-[#A9B5AC]">
                ตรวจสระเอซ้ำ (เเ→แ), ลำดับวรรณยุกต์, วรรคไม้ยมก (ๆ) และอักขระล่องหน
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.enableRuleEngine}
              aria-labelledby="label-rule-engine"
              onClick={() => onUpdateSetting('enableRuleEngine', !settings.enableRuleEngine)}
              className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                settings.enableRuleEngine ? 'bg-[#345746]' : 'bg-[#D7CCB8] dark:bg-[#2F3F37]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                  settings.enableRuleEngine ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-start justify-between gap-3 border-t border-[#E6DAC4] pt-2.5 dark:border-[#D4B372]/15">
            <div>
              <div id="label-consistency-audit" className="text-xs font-semibold text-[#223B2F] dark:text-[#FAF5EA]">
                ตรวจคำสะกดมาตรฐานราชบัณฑิตฯ ทั้งเล่ม
              </div>
              <p className="mt-0.5 text-[11px] text-[#687368] dark:text-[#A9B5AC]">
                จับคำทับศัพท์/คำผิดยอดนิยมข้ามบท (เช่น ดิจิตอล→ดิจิทัล, อนุญาติ→อนุญาต)
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.enableConsistencyCheck}
              aria-labelledby="label-consistency-audit"
              onClick={() =>
                onUpdateSetting('enableConsistencyCheck', !settings.enableConsistencyCheck)
              }
              className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                settings.enableConsistencyCheck ? 'bg-[#345746]' : 'bg-[#D7CCB8] dark:bg-[#2F3F37]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                  settings.enableConsistencyCheck ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Custom Glossary */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="custom-glossary"
              className="text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]"
            >
              คำเฉพาะที่ห้ามตัด/ห้ามแก้ (Custom Glossary)
            </label>
            {glossaryCount > 0 && (
              <span className="rounded-full border border-[#E6D4AC] bg-[#FBF4E4] px-2 py-0.5 text-[10px] font-bold text-[#8B6725] dark:border-[#D4B372]/30 dark:bg-[#2C281D] dark:text-[#E5C687]">
                {glossaryCount} คำ
              </span>
            )}
          </div>
          <textarea
            id="custom-glossary"
            name="glossary"
            rows={3}
            value={settings.glossary}
            onChange={(e) => onUpdateSetting('glossary', e.target.value)}
            placeholder="ระบุคำเฉพาะ ชื่อโครงการ หรือศัพท์เฉพาะ (คั่นด้วยจุลภาคหรือขึ้นบรรทัดใหม่)"
            className="noor-input w-full rounded-xl px-3 py-2 text-xs"
          />
        </div>

        <div className="border-t border-[#EDE3D0] pt-3 dark:border-[#D4B372]/15 lg:hidden">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="noor-btn-secondary inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
          >
            <ArrowUp className="h-3.5 w-3.5" />
            กลับด้านบน
          </button>
        </div>
      </div>
    </aside>
  );
}
