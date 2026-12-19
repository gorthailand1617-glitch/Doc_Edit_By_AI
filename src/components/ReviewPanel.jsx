import { useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  CheckSquare,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Square,
  XCircle,
} from 'lucide-react';
import { CATEGORIES } from '../core/presets.js';

function formatDiffDisplay(text) {
  if (text === '') return '[ลบออก]';
  if (!text) return '';
  if (/^ +$/.test(text)) {
    return `[ช่องว่าง ${text.length} เคาะ]`;
  }
  if (/^[\u200B\u00AD\uFEFF]+$/.test(text)) {
    return `[อักขระล่องหน ${text.length} ตัว]`;
  }
  return text;
}

function renderContextSnippet(paragraphText, original, offset) {
  if (!paragraphText || !original) return null;
  const idx =
    typeof offset === 'number' &&
    paragraphText.slice(offset, offset + original.length) === original
      ? offset
      : paragraphText.indexOf(original);
  if (idx === -1) return null;

  const radius = 42;
  const start = Math.max(0, idx - radius);
  const end = Math.min(paragraphText.length, idx + original.length + radius);
  const prefix = (start > 0 ? '…' : '') + paragraphText.slice(start, idx);
  const suffix =
    paragraphText.slice(idx + original.length, end) + (end < paragraphText.length ? '…' : '');

  return (
    <p className="noor-panel-subtle mt-2 rounded-lg px-3 py-2 text-xs leading-relaxed text-[#46594E] dark:text-[#C8D3CA]">
      <span>{prefix}</span>
      <mark className="rounded bg-[#FBF0EC] px-1 py-0.5 font-semibold text-[#9A4236] dark:bg-rose-900/50 dark:text-rose-200">
        {formatDiffDisplay(original)}
      </mark>
      <span>{suffix}</span>
    </p>
  );
}

function getSourceBadgeLabel(item) {
  if (item.source === 'rule') return 'Rule Engine';
  if (item.source === 'normalizer') return 'Thai Normalizer';
  if (item.source === 'consistency') return 'Consistency Audit';
  if (item.source === 'name_consistency') return 'เตือนชื่อ-นามสกุล';
  if (item.source === 'opa_rule') return 'เพื่อนคู่คิด OPA';
  return item.modelUsed || 'AI';
}

export function ReviewPanel({
  analysisResult,
  suggestions,
  activeCategory,
  onSelectCategory,
  activeSection,
  onClearSection,
  isExporting,
  exportNotice,
  exportError,
  onToggleSuggestion,
  onSetAllFilteredAccepted,
  onExport,
}) {
  const scrollParentRef = useRef(null);

  const categoryCounts = useMemo(() => {
    const counts = { all: suggestions.length };
    for (const key of Object.keys(CATEGORIES)) {
      counts[key] = 0;
    }
    for (const item of suggestions) {
      if (counts[item.category] !== undefined) {
        counts[item.category] += 1;
      }
    }
    return counts;
  }, [suggestions]);

  const acceptedCount = useMemo(
    () => suggestions.filter((s) => s.accepted).length,
    [suggestions]
  );

  const filteredSuggestions = useMemo(() => {
    return suggestions.filter((s) => {
      if (activeCategory !== 'all' && s.category !== activeCategory) return false;
      if (activeSection !== 'all') {
        return (s.sectionPath || '').includes(activeSection);
      }
      return true;
    });
  }, [suggestions, activeCategory, activeSection]);

  const rowVirtualizer = useVirtualizer({
    count: filteredSuggestions.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 176,
    overscan: 6,
  });

  const handleCardKeyDown = (e, uid) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggleSuggestion(uid);
    }
  };

  return (
    <div className="noor-card overflow-hidden rounded-[26px]">
      {/* Review Header */}
      <div className="flex flex-col gap-4 border-b border-[#EDE3D0] p-5 dark:border-[#D4B372]/15 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-serif-thai text-base font-bold text-[#223B2F] dark:text-[#FAF5EA]">
            ผลการตรวจพิสูจน์อักษร (Interactive Review)
          </h2>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-[#E5D9C3] bg-[#FAF5EA] px-3 py-2 dark:border-[#D4B372]/20 dark:bg-[#22322B]">
              <div className="text-[10px] font-medium text-[#7A6A4F] dark:text-[#C9B99B]">
                ย่อหน้าทั้งหมด
              </div>
              <div className="text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
                {analysisResult.totalParagraphs}
              </div>
            </div>
            <div className="rounded-2xl border border-[#E6D4AC] bg-[#FBF4E4] px-3 py-2 dark:border-[#D4B372]/25 dark:bg-[#2C281D]">
              <div className="text-[10px] font-medium text-[#916D28] dark:text-[#E5C687]">
                ข้อเสนอแนะ
              </div>
              <div className="text-sm font-bold text-[#6E4F16] dark:text-[#F5DFA9]">
                {suggestions.length}
              </div>
            </div>
            <div className="rounded-2xl border border-[#C8DDD2] bg-[#EDF5F0] px-3 py-2 dark:border-emerald-800/40 dark:bg-[#1E332A]">
              <div className="text-[10px] font-medium text-[#2F614B] dark:text-emerald-300">
                เลือกนำไปใช้
              </div>
              <div className="text-sm font-bold text-[#1F4736] dark:text-emerald-100">
                {acceptedCount}
              </div>
            </div>
            {analysisResult.tokenSavingStats &&
              (analysisResult.tokenSavingStats.dedupedSaved > 0 ||
                analysisResult.tokenSavingStats.skippedBoilerplate > 0) && (
                <div className="rounded-2xl border border-[#D4E3DC] bg-[#F2F7F4] px-3 py-2 dark:border-emerald-900/40 dark:bg-[#182721]">
                  <div className="text-[10px] font-medium text-[#345746] dark:text-emerald-300">
                    ประหยัดโทเคน AI
                  </div>
                  <div className="text-sm font-bold text-[#223B2F] dark:text-emerald-100">
                    ตัดซ้ำ {analysisResult.tokenSavingStats.dedupedSaved} • ส่ง{' '}
                    {analysisResult.tokenSavingStats.uniqueSentToAi}
                  </div>
                </div>
              )}
          </div>
        </div>

        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <button
            type="button"
            disabled={isExporting}
            onClick={onExport}
            className="noor-btn-gold inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition-all disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            สร้างและดาวน์โหลดไฟล์ .docx
          </button>

          {exportError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#EBCBC2] bg-[#FBF0EC] px-3 py-2 text-xs text-[#8C372B] dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200 sm:max-w-sm"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B44A3B] dark:text-rose-400" />
              <p className="leading-snug">{exportError}</p>
            </div>
          )}

          {exportNotice && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2 rounded-xl border border-[#C6DDD0] bg-[#EDF5F0] px-3 py-2 text-xs text-[#234E3A] dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200 sm:max-w-sm"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#345746] dark:text-emerald-400" />
              <p className="leading-snug">{exportNotice}</p>
            </div>
          )}
        </div>
      </div>

      {/* Fallback Switch Notice */}
      {analysisResult.fallbackEvents?.length > 0 && (
        <div className="flex items-start gap-2.5 border-b border-[#E6D4AC] bg-[#FBF4E4] px-5 py-3 text-xs text-[#6E4F16] dark:border-[#D4B372]/25 dark:bg-[#2C281D] dark:text-[#F5DFA9]">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-[#916D28] dark:text-[#E5C687]" />
          <div className="space-y-0.5 leading-relaxed">
            <p className="font-semibold">
              ระบบสลับไปใช้โมเดลสำรองอัตโนมัติเพื่อความต่อเนื่องของงาน
            </p>
            <p className="text-[11px] opacity-90">
              {analysisResult.fallbackEvents
                .map((ev) => `${ev.fromModel} (${ev.reason}) → ${ev.toModel}`)
                .join(' • ')}
              {analysisResult.usedModels?.length > 0 &&
                ` | โมเดลที่ประมวลผลสำเร็จ: ${analysisResult.usedModels.join(', ')}`}
            </p>
          </div>
        </div>
      )}

      {/* Filter Bar & Bulk Actions */}
      {suggestions.length > 0 && (
        <div className="flex flex-col gap-3 border-b border-[#EDE3D0] bg-[#FAF5EA]/80 px-5 py-3 dark:border-[#D4B372]/15 dark:bg-[#1E2B25]/80 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="mr-1 h-3.5 w-3.5 text-[#7A6A4F] dark:text-[#C9B99B]" />
            <button
              type="button"
              aria-pressed={activeCategory === 'all'}
              onClick={() => onSelectCategory('all')}
              className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                activeCategory === 'all'
                  ? 'noor-btn-primary border-transparent'
                  : 'noor-btn-secondary'
              }`}
            >
              ทั้งหมด ({categoryCounts.all})
            </button>

            {Object.values(CATEGORIES)
              .filter((cat) => cat.key !== 'pedagogy' || categoryCounts.pedagogy > 0)
              .map((cat) => (
              <button
                key={cat.key}
                type="button"
                aria-pressed={activeCategory === cat.key}
                onClick={() => onSelectCategory(cat.key)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  activeCategory === cat.key
                    ? 'noor-btn-primary border-transparent'
                    : 'noor-btn-secondary'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${cat.dotClass}`} />
                {cat.label} ({categoryCounts[cat.key]})
              </button>
            ))}

            {activeSection !== 'all' && (
              <button
                type="button"
                onClick={onClearSection}
                className="inline-flex items-center gap-1 rounded-full border border-[#C9A663] bg-[#FBF4E4] px-2.5 py-1 text-[11px] font-semibold text-[#6E4F16] dark:bg-[#2C281D] dark:text-[#F5DFA9]"
              >
                บท: {activeSection.slice(0, 28)} ×
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onSetAllFilteredAccepted(true, filteredSuggestions)}
              className="noor-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold"
            >
              <CheckSquare className="h-3.5 w-3.5 text-[#345746] dark:text-emerald-400" />
              เลือกทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => onSetAllFilteredAccepted(false, filteredSuggestions)}
              className="noor-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold"
            >
              <Square className="h-3.5 w-3.5 text-[#8A8578]" />
              ยกเลิกทั้งหมด
            </button>
          </div>
        </div>
      )}

      {/* Virtualized Suggestions List */}
      <div>
        {suggestions.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <CheckCircle2 className="mb-3 h-10 w-10 text-[#345746] dark:text-emerald-400" />
            <p className="font-serif-thai text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
              ยอดเยี่ยม! ไม่พบข้อผิดพลาดในเอกสารนี้
            </p>
            <p className="mt-1 text-xs text-[#687368] dark:text-[#A9B5AC]">
              เนื้อหาทั้งหมดสอดคล้องกับโปรไฟล์เอกสารและหลักเกณฑ์ที่ตั้งค่าไว้ (สามารถกดส่งออกเพื่อใช้การจัดโครงสร้าง Word ได้ทันที)
            </p>
          </div>
        ) : filteredSuggestions.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#687368] dark:text-[#A9B5AC]">
            ไม่พบรายการแก้ไขในหมวดหมู่หรือบทที่เลือก
          </div>
        ) : (
          <div
            ref={scrollParentRef}
            className="max-h-[680px] overflow-y-auto"
          >
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                width: '100%',
                position: 'relative',
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const item = filteredSuggestions[virtualRow.index];
                const cat = CATEGORIES[item.category] || CATEGORIES.spelling;
                return (
                  <div
                    key={item.uid}
                    data-index={virtualRow.index}
                    ref={rowVirtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-pressed={item.accepted}
                      aria-label={`${item.accepted ? 'เลือกใช้' : 'ข้าม'}: ${cat.label} ย่อหน้า #${item.paragraphIndex + 1} ${formatDiffDisplay(item.original)} เป็น ${formatDiffDisplay(item.replacement)}`}
                      onClick={() => onToggleSuggestion(item.uid)}
                      onKeyDown={(e) => handleCardKeyDown(e, item.uid)}
                      className={`cursor-pointer border-b border-[#EDE3D0] p-4 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#345746] dark:border-[#D4B372]/15 sm:p-5 ${
                        item.accepted
                          ? 'bg-[#FFFDF8] hover:bg-[#FAF5EA]/70 dark:bg-[#1A2621] dark:hover:bg-[#202E28]'
                          : 'bg-[#F6F1E7]/70 opacity-65 hover:opacity-85 dark:bg-[#131C18]/70'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            item.accepted
                              ? 'border-[#345746] bg-[#345746] text-[#FAF5EA]'
                              : 'border-[#D5C7AE] bg-[#FFFDFA] text-transparent dark:border-[#D4B372]/30 dark:bg-[#22322B]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${cat.badgeClass}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${cat.dotClass}`} />
                              {cat.label}
                            </span>
                            <span className="rounded-full border border-[#E5D9C3] bg-[#FAF5EA] px-2 py-0.5 text-[11px] font-medium text-[#46594E] dark:border-[#D4B372]/20 dark:bg-[#22322B] dark:text-[#C8D3CA]">
                              {getSourceBadgeLabel(item)}
                            </span>
                            {item.isWarningOnly && (
                              <span className="rounded-full border border-[#E6D4AC] bg-[#FBF4E4] px-2 py-0.5 text-[11px] font-semibold text-[#8B6725] dark:border-[#D4B372]/30 dark:bg-[#2C281D] dark:text-[#F5DFA9]">
                                เตือนเพื่อตรวจสอบ (ไม่แก้ไขอัตโนมัติ)
                              </span>
                            )}
                            <span className="text-[11px] text-[#7A6A4F] dark:text-[#A9B5AC]">
                              {item.partLabel && item.partLabel !== 'เนื้อหาหลัก'
                                ? `${item.partLabel} • `
                                : ''}
                              ย่อหน้า #{item.paragraphIndex + 1}
                            </span>
                            <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold">
                              {item.accepted ? (
                                <span className="inline-flex items-center gap-1 text-[#2F614B] dark:text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  เลือกใช้
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[#8A8578]">
                                  <XCircle className="h-3.5 w-3.5" />
                                  ข้ามรายการนี้
                                </span>
                              )}
                            </span>
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
                            <span className="rounded-lg bg-[#FBF0EC] px-2.5 py-1 font-medium text-[#9A4236] line-through decoration-[#C45E4E] dark:bg-rose-950/60 dark:text-rose-300">
                              {formatDiffDisplay(item.original)}
                            </span>
                            <ArrowRight className="h-4 w-4 shrink-0 text-[#8A8578]" />
                            <span className="rounded-lg bg-[#EDF5F0] px-2.5 py-1 font-semibold text-[#23543E] dark:bg-emerald-950/60 dark:text-emerald-300">
                              {formatDiffDisplay(item.replacement)}
                            </span>
                          </div>

                          <p className="mt-2 text-xs leading-relaxed text-[#46594E] dark:text-[#C8D3CA]">
                            <span className="font-semibold text-[#223B2F] dark:text-[#FAF5EA]">
                              เหตุผล:{' '}
                            </span>
                            {item.reason}
                          </p>

                          {renderContextSnippet(item.paragraphText, item.original, item.offset)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
