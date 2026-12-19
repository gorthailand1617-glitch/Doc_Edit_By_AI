import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Play,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { PRESETS, TONE_STYLES } from '../core/presets.js';
import { detectInputKind } from '../core/documentIngestor.js';

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UploadCard({
  fileInputRef,
  selectedFile,
  isDragging,
  setIsDragging,
  isAnalyzing,
  progress,
  error,
  exportNotice,
  settings,
  pendingCheckpoint,
  onFileSelect,
  onClearFile,
  onAnalyze,
  onCancelAnalyze,
  onDiscardCheckpoint,
}) {
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) onFileSelect(file);
  };

  const handleDropzoneKeyDown = (e) => {
    if (isAnalyzing) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  };

  const isLocalOnly = settings.analysisMode === 'local_only';
  const fileKind = selectedFile ? detectInputKind(selectedFile) : null;
  const fileKindLabel =
    fileKind === 'pdf' ? 'PDF' : fileKind === 'image' ? 'รูปภาพ (OCR)' : fileKind === 'docx' ? 'DOCX' : '';

  return (
    <div className="noor-card rounded-[26px] p-5 sm:p-6">
      <div
        role="button"
        tabIndex={isAnalyzing ? -1 : 0}
        aria-label="พื้นที่อัปโหลดไฟล์ .docx, .pdf หรือรูปภาพ ลากมาวางหรือกด Enter เพื่อเลือกไฟล์"
        aria-disabled={isAnalyzing}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => !isAnalyzing && fileInputRef.current?.click()}
        onKeyDown={handleDropzoneKeyDown}
        className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-8 text-center transition-all focus:outline-none focus:ring-2 focus:ring-[#345746] ${
          isDragging
            ? 'border-[#3A5F4D] bg-[#F3ECE0] dark:bg-[#23352D]'
            : 'border-[#D9C7A3] bg-[#FAF6EC]/85 hover:border-[#3A5F4D] hover:bg-[#F5EFE2] dark:border-[#D4B372]/30 dark:bg-[#1F2D27]/70 dark:hover:border-[#D4B372]/60'
        } ${isAnalyzing ? 'pointer-events-none opacity-60' : ''}`}
      >
        <input
          id="docx-file-input"
          name="docxFile"
          ref={fileInputRef}
          type="file"
          aria-label="เลือกไฟล์เอกสาร .docx, .pdf หรือรูปภาพ"
          accept=".docx,.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,image/*"
          onChange={(e) => {
            onFileSelect(e.target.files?.[0]);
            e.target.value = '';
          }}
          className="hidden"
        />

        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DFCCA6] bg-gradient-to-br from-[#FBF6EA] to-[#EFE4CC] text-[#2F5241] shadow-sm transition-transform group-hover:scale-105 dark:border-[#D4B372]/30 dark:from-[#263A31] dark:to-[#1D2D26] dark:text-[#E5C687]">
          <Upload className="h-6 w-6" />
        </div>

        {selectedFile ? (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {fileKindLabel && (
                <span className="rounded-full border border-[#DFCCA6] bg-[#FAF5EA] px-2.5 py-0.5 text-[10px] font-bold text-[#8B6725] dark:border-[#D4B372]/30 dark:bg-[#22322B] dark:text-[#E5C687]">
                  {fileKindLabel}
                </span>
              )}
              <p className="break-all text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
                {selectedFile.name}
              </p>
            </div>
            <p className="text-xs text-[#6B766C] dark:text-[#A9B5AC]">
              ขนาด {formatFileSize(selectedFile.size)} • คลิกหรือลากไฟล์ใหม่มาวางเพื่อเปลี่ยนไฟล์
              {fileKind && fileKind !== 'docx' ? ' • ส่งออกเป็น .docx พร้อม Track Changes ได้ทันที' : ''}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="font-serif-thai text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
              ลากไฟล์ .docx, .pdf หรือรูปภาพ มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์
            </p>
            <p className="text-xs text-[#6B766C] dark:text-[#A9B5AC]">
              รองรับ Word (.docx), PDF (ทั้งแบบข้อความและสแกน OCR) และรูปภาพ (.png, .jpg, .webp) — ส่งออกเป็น .docx พร้อม Track Changes
            </p>
          </div>
        )}
      </div>

      {/* Resume Checkpoint Banner */}
      {pendingCheckpoint && !isAnalyzing && (
        <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-[#E6D4AC] bg-[#FBF4E4] p-3.5 text-xs text-[#6E4F16] dark:border-[#D4B372]/30 dark:bg-[#2C281D] dark:text-[#F5DFA9] sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="font-bold">พบความคืบหน้าที่ค้างไว้จากไฟล์ขนาดใหญ่นี้</p>
            <p className="text-[11px] opacity-90">
              ตรวจเสร็จแล้ว {pendingCheckpoint.completedBatchIndices?.length || 0} /{' '}
              {pendingCheckpoint.totalBatches} ชุด — สามารถตรวจต่อจากจุดเดิมโดยไม่เสียโควตาซ้ำ
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onAnalyze(true)}
              className="noor-btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
            >
              <Play className="h-3 w-3" />
              ทำต่อจากจุดเดิม
            </button>
            <button
              type="button"
              onClick={onDiscardCheckpoint}
              className="noor-btn-secondary inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold"
            >
              <RotateCcw className="h-3 w-3" />
              เริ่มใหม่
            </button>
          </div>
        </div>
      )}

      {/* Action Buttons & Status Pills */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E6B61] dark:text-[#A9B5AC]">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#E5D9C3] bg-[#FAF5EA] px-3 py-1 dark:border-[#D4B372]/20 dark:bg-[#22322B]">
            โปรไฟล์:{' '}
            <strong className="text-[#254134] dark:text-[#FAF5EA]">
              {PRESETS[settings.preset]?.name}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#E5D9C3] bg-[#FAF5EA] px-3 py-1 dark:border-[#D4B372]/20 dark:bg-[#22322B]">
            สำเนียง:{' '}
            <strong className="text-[#8B6725] dark:text-[#E5C687]">
              {(TONE_STYLES[settings.toneStyle] || TONE_STYLES.human).shortLabel}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#E5D9C3] bg-[#FAF5EA] px-3 py-1 dark:border-[#D4B372]/20 dark:bg-[#22322B]">
            การตรวจ:{' '}
            <strong className="text-[#254134] dark:text-[#FAF5EA]">
              {isLocalOnly
                ? 'ฟรี Offline (ในเครื่อง)'
                : settings.analysisMode === 'token_saver'
                  ? `ประหยัดโทเคน (${
                      settings.apiKey.trim()
                        ? settings.model
                        : settings.openRouterApiKey.trim()
                          ? 'OpenRouter Free/Fallback'
                          : settings.model
                    })`
                  : settings.apiKey.trim()
                    ? settings.model
                    : settings.openRouterApiKey.trim()
                      ? 'OpenRouter'
                      : settings.model}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {selectedFile && !isAnalyzing && (
            <button
              type="button"
              onClick={onClearFile}
              aria-label="ล้างไฟล์ที่เลือก"
              className="noor-btn-secondary inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold transition-all"
            >
              <X className="h-4 w-4" />
              ล้างไฟล์
            </button>
          )}
          {isAnalyzing ? (
            <button
              type="button"
              onClick={onCancelAnalyze}
              className="inline-flex items-center gap-2 rounded-full border border-[#E5BFB8] bg-[#FBF0EC] px-5 py-2.5 text-sm font-semibold text-[#9A4236] transition-all hover:bg-[#F5E1DA]"
            >
              <X className="h-4 w-4" />
              ยกเลิก
            </button>
          ) : (
            <button
              type="button"
              disabled={!selectedFile}
              onClick={() => onAnalyze(true)}
              className="noor-btn-primary inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {isLocalOnly ? 'ตัดคำและตรวจในเครื่อง' : 'เริ่มตรวจพิสูจน์อักษร'}
            </button>
          )}
        </div>
      </div>

      {/* Real-time Progress Bar + Skeleton */}
      {(isAnalyzing || progress.percent > 0) && (
        <div
          aria-live="polite"
          className="noor-panel-subtle mt-5 rounded-2xl p-4"
        >
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-medium text-[#2A4236] dark:text-[#F4EFE4]">
              {isAnalyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#345746] dark:text-[#E5C687]" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#345746] dark:text-emerald-400" />
              )}
              {progress.message}
            </span>
            <span className="font-semibold text-[#8B6725] dark:text-[#E5C687]">
              {progress.percent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={progress.message || 'ความคืบหน้าการตรวจสอบเอกสาร'}
            className="h-2.5 w-full overflow-hidden rounded-full bg-[#EAE0CE] dark:bg-[#17221D]"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#345746] via-[#4C7560] to-[#CFA861] transition-all duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          {progress.detail && (
            <p className="mt-1.5 text-right text-[11px] text-[#687368] dark:text-[#A9B5AC]">
              {progress.detail}
            </p>
          )}
          {isAnalyzing && (
            <div className="mt-3 space-y-2 border-t border-[#E6DAC4] pt-3 dark:border-[#D4B372]/15">
              <div className="h-3 w-2/3 animate-pulse rounded-full bg-[#EAE0CE] dark:bg-[#283931]" />
              <div className="h-3 w-1/2 animate-pulse rounded-full bg-[#EAE0CE] dark:bg-[#283931]" />
            </div>
          )}
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#EBCBC2] bg-[#FBF0EC] p-3.5 text-xs text-[#8C372B] dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B44A3B] dark:text-rose-400" />
          <p className="leading-relaxed">{error}</p>
        </div>
      )}

      {/* Export Success Notice */}
      {exportNotice && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#C6DDD0] bg-[#EDF5F0] p-3.5 text-xs text-[#234E3A] dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#345746] dark:text-emerald-400" />
          <p className="leading-relaxed">{exportNotice}</p>
        </div>
      )}
    </div>
  );
}
