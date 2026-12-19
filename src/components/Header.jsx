import { Moon, ShieldCheck, SlidersHorizontal, Sun } from 'lucide-react';
import { GDocLogo } from './GDocLogo.jsx';

export function Header({ darkMode, onToggleDarkMode, onJumpToSettings }) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E5D9C3]/90 bg-[#FCF9F2]/90 backdrop-blur-md dark:border-[#D4B372]/15 dark:bg-[#131D19]/90">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <div className="shrink-0 drop-shadow-[0_6px_14px_rgba(37,65,52,0.28)]">
            <GDocLogo className="h-11 w-11" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif-thai truncate text-base font-bold tracking-tight text-[#223B2F] dark:text-[#FAF5EA] sm:text-lg">
                Thai Docx Proofreader Pro
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#D7C49E] bg-[#F7F0DF] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5B22] dark:border-[#C9A45C]/30 dark:bg-[#2A251B] dark:text-[#E5C687]">
                <ShieldCheck className="h-3 w-3" />
                Zero-Server
              </span>
            </div>
            <p className="truncate text-xs text-[#6B766C] dark:text-[#A9B5AC]">
              ตัดคำไทยแม่นยำ จัดโครงสร้าง Word ขนาดใหญ่ และพิสูจน์อักษรในเบราว์เซอร์ 100%
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onJumpToSettings}
            className="noor-btn-secondary inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold lg:hidden"
            aria-label="เลื่อนไปยังแผงตั้งค่า"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>ตั้งค่า</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E2D4BA] bg-[#FAF5EA] text-[#2F5241] shadow-sm transition-all hover:bg-[#F2E9D6] dark:border-[#D4B372]/25 dark:bg-[#22322B] dark:text-[#E8C988] dark:hover:bg-[#2A3E35]"
            title={darkMode ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
            aria-label={darkMode ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
            aria-pressed={darkMode}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
