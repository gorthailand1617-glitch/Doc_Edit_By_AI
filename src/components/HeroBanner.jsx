import { PRESETS, TONE_STYLES } from '../core/presets.js';
import { GDocLogo } from './GDocLogo.jsx';

export function HeroBanner({ preset, toneStyle, analysisMode }) {
  return (
    <div className="noor-hero relative overflow-hidden rounded-[26px] p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="shrink-0 drop-shadow-[0_8px_18px_rgba(12,26,20,0.45)]">
            <GDocLogo className="h-14 w-14" />
          </div>
          <div>
            <p className="text-[11px] font-medium tracking-wide text-[#E6CA8E] uppercase">
              Thai Proofreading & OOXML Structure Engine
            </p>
            <h2 className="font-serif-thai mt-0.5 text-base font-bold text-[#FCF9F2] sm:text-lg">
              ตัดคำไทยแม่นยำและจัดโครงสร้าง Word ขนาดใหญ่
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#DCE5DE]">
              อัปโหลดไฟล์ .docx, .pdf หรือรูปภาพ ได้สูงสุด 50 MB ประมวลผลผ่าน Web Worker + PDF/OCR พร้อมสารบัญอัตโนมัติและส่งออก Track Changes (.docx) ครบชุด
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <span className="rounded-full border border-[#E5C687]/40 bg-[#FCF9F2]/95 px-3 py-1 text-[11px] font-semibold text-[#254134] shadow-sm">
            {PRESETS[preset]?.name}
          </span>
          <span className="rounded-full border border-[#E5C687]/45 bg-[#20392D]/80 px-3 py-1 text-[11px] font-semibold text-[#F1D8A1]">
            {(TONE_STYLES[toneStyle] || TONE_STYLES.human).shortLabel}
          </span>
          <span className="rounded-full border border-[#E5C687]/35 bg-[#1B3126]/85 px-3 py-1 text-[11px] font-semibold text-[#DCE5DE]">
            {analysisMode === 'local_only'
              ? 'ฟรี Offline'
              : analysisMode === 'token_saver'
                ? 'ประหยัดโทเคน'
                : 'AI ละเอียด'}
          </span>
        </div>
      </div>
    </div>
  );
}
