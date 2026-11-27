import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  CheckSquare,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Highlighter,
  KeyRound,
  Loader2,
  MessageSquareText,
  Moon,
  Pencil,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  CATEGORIES,
  GEMINI_MODELS,
  OPENROUTER_FALLBACK_MODELS,
  PRESETS,
  THINKING_LEVELS,
  TONE_STYLES,
  buildModelChain,
  parseGlossary,
} from './core/presets.js';
import { analyzeDocx, exportDocx } from './core/docxEngine.js';

const SETTINGS_STORAGE_KEY = 'thai_docx_proofreader_settings_v1';
const THEME_STORAGE_KEY = 'thai_docx_proofreader_theme_v1';

const DEFAULT_SETTINGS = {
  apiKey: '',
  openRouterApiKey: '',
  preset: 'official',
  toneStyle: 'human',
  mode: 'trackChanges',
  model: 'gemini-4-neon',
  thinkingLevel: 'medium',
  glossary: '',
  enableRuleEngine: true,
};

const VALID_GEMINI_MODEL_IDS = new Set(GEMINI_MODELS.map((m) => m.id));

function loadInitialSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const merged = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    if (!VALID_GEMINI_MODEL_IDS.has(merged.model)) {
      merged.model = DEFAULT_SETTINGS.model;
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadInitialDarkMode() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  } catch {
    return false;
  }
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDiffDisplay(text) {
  if (!text) return '';
  if (/^ +$/.test(text)) {
    return `[ช่องว่าง ${text.length} เคาะ]`;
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
  const suffix = paragraphText.slice(idx + original.length, end) + (end < paragraphText.length ? '…' : '');

  return (
    <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
      <span>{prefix}</span>
      <mark className="rounded bg-rose-100 px-1 py-0.5 font-medium text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">
        {formatDiffDisplay(original)}
      </mark>
      <span>{suffix}</span>
    </p>
  );
}

function GDocLogo({ className = 'h-11 w-11' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="gdocBg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3E6553" />
          <stop offset="55%" stopColor="#2B4B3C" />
          <stop offset="100%" stopColor="#1E362B" />
        </linearGradient>
        <linearGradient id="gdocPage" x1="16" y1="10" x2="48" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFDF8" />
          <stop offset="100%" stopColor="#F3EAD8" />
        </linearGradient>
        <linearGradient id="gdocFold" x1="36" y1="10" x2="48" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E8C988" />
          <stop offset="100%" stopColor="#C69C53" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#gdocBg)" />
      <rect x="3" y="3" width="58" height="58" rx="17" stroke="#DFC080" strokeOpacity="0.5" strokeWidth="1.75" />
      <path
        d="M16 14C16 11.7909 17.7909 10 20 10H36L48 22V50C48 52.2091 46.2091 54 44 54H20C17.7909 54 16 52.2091 16 50V14Z"
        fill="url(#gdocPage)"
      />
      <path d="M36 10L48 22H40C37.7909 22 36 20.2091 36 18V10Z" fill="url(#gdocFold)" />
      <path
        d="M37.5 34.5H31.5V38.5H35.1C34.4 40.9 32.3 42.3 29.7 42.3C26.1 42.3 23.7 39.7 23.7 36C23.7 32.3 26.2 29.7 29.7 29.7C31.7 29.7 33.3 30.5 34.4 31.8L37.4 28.9C35.6 26.8 32.9 25.5 29.6 25.5C23.7 25.5 19.3 29.9 19.3 36C19.3 42.1 23.6 46.5 29.6 46.5C35.5 46.5 39.3 42.3 39.3 36.4C39.3 35.6 39.2 35 39.1 34.5H37.5Z"
        fill="#2A4A3B"
      />
      <circle cx="24" cy="18" r="2.2" fill="#C9A057" />
      <rect x="28.5" y="16.5" width="5.5" height="3" rx="1.5" fill="#DFCAA0" />
    </svg>
  );
}

export default function App() {
  const [settings, setSettings] = useState(loadInitialSettings);
  const [darkMode, setDarkMode] = useState(loadInitialDarkMode);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showOpenRouterKey, setShowOpenRouterKey] = useState(false);
  const [editingGeminiKey, setEditingGeminiKey] = useState(() => !loadInitialSettings().apiKey.trim());
  const [editingOpenRouterKey, setEditingOpenRouterKey] = useState(
    () => !loadInitialSettings().openRouterApiKey.trim()
  );

  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, message: '', detail: '' });
  const [error, setError] = useState('');
  const [exportNotice, setExportNotice] = useState('');

  const [analysisResult, setAnalysisResult] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [activeCategory, setActiveCategory] = useState('all');

  const fileInputRef = useRef(null);
  const abortControllerRef = useRef(null);

  // Sync Dark Mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage quota errors
    }
  }, [darkMode]);

  // Persist settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  const updateSetting = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const glossaryCount = useMemo(() => parseGlossary(settings.glossary).length, [settings.glossary]);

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
    if (activeCategory === 'all') return suggestions;
    return suggestions.filter((s) => s.category === activeCategory);
  }, [suggestions, activeCategory]);

  const handleFileSelect = (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.docx')) {
      setError('กรุณาเลือกไฟล์นามสกุล .docx เท่านั้น');
      return;
    }
    setError('');
    setExportNotice('');
    setSelectedFile(file);
    setAnalysisResult(null);
    setSuggestions([]);
    setActiveCategory('all');
    setProgress({ percent: 0, message: '', detail: '' });
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileSelect(file);
  };

  const handleAnalyze = async () => {
    if (!selectedFile) {
      setError('กรุณาเลือกไฟล์ .docx ก่อนเริ่มการตรวจสอบ');
      return;
    }
    if (!settings.apiKey.trim() && !settings.openRouterApiKey.trim()) {
      setError('กรุณากรอก Gemini API Key หรือ OpenRouter API Key อย่างน้อย 1 รายการในแผงตั้งค่า');
      return;
    }

    setError('');
    setExportNotice('');
    setIsAnalyzing(true);
    setProgress({ percent: 2, message: 'กำลังเตรียมการตรวจสอบเอกสาร...', detail: '' });

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await analyzeDocx(selectedFile, {
        apiKey: settings.apiKey,
        openRouterApiKey: settings.openRouterApiKey,
        preset: settings.preset,
        toneStyle: settings.toneStyle,
        model: settings.model,
        thinkingLevel: settings.thinkingLevel,
        glossary: settings.glossary,
        enableRuleEngine: settings.enableRuleEngine,
        onProgress: setProgress,
        signal: controller.signal,
      });

      setAnalysisResult(result);
      setSuggestions(result.suggestions);
      setActiveCategory('all');
    } catch (err) {
      if (err.name === 'AbortError') {
        setError('ยกเลิกการตรวจสอบเอกสารแล้ว');
      } else {
        setError(err.message || 'เกิดข้อผิดพลาดระหว่างการตรวจสอบเอกสาร');
      }
    } finally {
      setIsAnalyzing(false);
      abortControllerRef.current = null;
    }
  };

  const handleCancelAnalyze = () => {
    abortControllerRef.current?.abort();
  };

  const toggleSuggestion = (uid) => {
    setSuggestions((prev) =>
      prev.map((item) => (item.uid === uid ? { ...item, accepted: !item.accepted } : item))
    );
  };

  const setAllFilteredAccepted = (accepted) => {
    const visibleIds = new Set(filteredSuggestions.map((s) => s.uid));
    setSuggestions((prev) =>
      prev.map((item) => (visibleIds.has(item.uid) ? { ...item, accepted } : item))
    );
  };

  const handleExport = async () => {
    if (!analysisResult) return;
    setError('');
    setExportNotice('');
    setIsExporting(true);

    try {
      const { blob, fileName, appliedCount } = await exportDocx(analysisResult, suggestions, {
        mode: settings.mode,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      setExportNotice(
        `สร้างและดาวน์โหลดไฟล์ "${fileName}" เรียบร้อยแล้ว (นำรายการแก้ไขไปใช้ ${appliedCount} จุดในโหมด ${
          settings.mode === 'trackChanges' ? 'Track Changes' : 'Highlight'
        })`
      );
    } catch (err) {
      setError(err.message || 'ไม่สามารถสร้างไฟล์ .docx ได้');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="noor-bg min-h-screen flex flex-col text-[#24382F] dark:text-[#F4EFE4] transition-colors duration-200">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#E5D9C3]/90 bg-[#FCF9F2]/85 backdrop-blur-md dark:border-[#D4B372]/15 dark:bg-[#131D19]/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="shrink-0 drop-shadow-[0_6px_14px_rgba(37,65,52,0.28)]">
              <GDocLogo className="h-11 w-11" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-serif-thai text-base font-bold tracking-tight text-[#223B2F] dark:text-[#FAF5EA] sm:text-lg">
                  Thai Docx Proofreader Pro
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#D7C49E] bg-[#F7F0DF] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5B22] dark:border-[#C9A45C]/30 dark:bg-[#2A251B] dark:text-[#E5C687]">
                  <ShieldCheck className="h-3 w-3" />
                  Zero-Server
                </span>
              </div>
              <p className="text-xs text-[#6B766C] dark:text-[#A9B5AC]">
                ตรวจและแก้ไขเอกสารภาษาไทย .docx อัตโนมัติในเบราว์เซอร์ 100%
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E2D4BA] bg-[#FAF5EA] text-[#2F5241] shadow-sm hover:bg-[#F2E9D6] dark:border-[#D4B372]/25 dark:bg-[#22322B] dark:text-[#E8C988] dark:hover:bg-[#2A3E35] transition-all"
            title={darkMode ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
            aria-label="Toggle Dark Mode"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Settings Panel */}
          <aside className="lg:col-span-4 xl:col-span-4">
            <div className="noor-card sticky top-20 space-y-5 rounded-[26px] p-5">
              <div className="flex items-center gap-2.5 border-b border-[#EDE3D0] pb-3 dark:border-[#D4B372]/15">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#3D6351] to-[#274437] text-[#F5E6C4] shadow-sm">
                  <Settings2 className="h-4 w-4" />
                </span>
                <h2 className="font-serif-thai text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
                  ตั้งค่าการตรวจสอบ
                </h2>
              </div>

              {/* Gemini API Key */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <KeyRound className="h-3.5 w-3.5 text-indigo-500" />
                    Gemini API Key
                  </label>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300"
                  >
                    ขอ API Key
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                {!editingGeminiKey && settings.apiKey.trim() ? (
                  <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>บันทึก Gemini API Key แล้ว</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingGeminiKey(true)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-white/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3 w-3" />
                      แก้ไข
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <input
                          type={showApiKey ? 'text' : 'password'}
                          value={settings.apiKey}
                          onChange={(e) => updateSetting('apiKey', e.target.value)}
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
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white dark:focus:bg-slate-800"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setShowApiKey((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          aria-label={showApiKey ? 'ซ่อน API Key' : 'แสดง API Key'}
                        >
                          {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {settings.apiKey.trim() && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setEditingGeminiKey(false)}
                          className="shrink-0 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
                        >
                          บันทึก
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      เก็บไว้ในเครื่องของคุณเท่านั้น (localStorage) ส่งตรงไปยัง Google Gemini API
                    </p>
                  </>
                )}
              </div>

              {/* OpenRouter API Key (Optional Cross-Provider Fallback) */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <KeyRound className="h-3.5 w-3.5 text-emerald-500" />
                    OpenRouter API Key
                    <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      ไม่บังคับ
                    </span>
                  </label>
                  <a
                    href="https://openrouter.ai/keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 hover:text-emerald-700 hover:underline dark:text-emerald-400 dark:hover:text-emerald-300"
                  >
                    ขอ API Key
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                {!editingOpenRouterKey && settings.openRouterApiKey.trim() ? (
                  <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>บันทึก OpenRouter Key แล้ว</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingOpenRouterKey(true)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-white/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3 w-3" />
                      แก้ไข
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <input
                          type={showOpenRouterKey ? 'text' : 'password'}
                          value={settings.openRouterApiKey}
                          onChange={(e) => updateSetting('openRouterApiKey', e.target.value)}
                          onBlur={() => {
                            if (settings.openRouterApiKey.trim()) setEditingOpenRouterKey(false);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && settings.openRouterApiKey.trim()) {
                              setEditingOpenRouterKey(false);
                            }
                          }}
                          placeholder="sk-or-v1-... (สำหรับ Typhoon / Claude / GPT)"
                          autoComplete="off"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white dark:focus:bg-slate-800"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setShowOpenRouterKey((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          aria-label={showOpenRouterKey ? 'ซ่อน OpenRouter Key' : 'แสดง OpenRouter Key'}
                        >
                          {showOpenRouterKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {settings.openRouterApiKey.trim() && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setEditingOpenRouterKey(false)}
                          className="shrink-0 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                        >
                          บันทึก
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      สำรองข้ามค่ายอัตโนมัติ (Typhoon 2.5 / Claude / GPT / Qwen) เมื่อ Gemini โควตาเต็ม
                    </p>
                  </>
                )}
              </div>

              {/* Document Preset */}
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
                  โปรไฟล์เอกสาร (Preset)
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {Object.values(PRESETS).map((preset) => {
                    const active = settings.preset === preset.key;
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => updateSetting('preset', preset.key)}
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

              {/* Tone Style: Human vs AI */}
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <MessageSquareText className="h-3.5 w-3.5 text-indigo-500" />
                  ระดับสำเนียงภาษา (มนุษย์ ↔ AI)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {Object.values(TONE_STYLES).map((tone) => {
                    const active = (settings.toneStyle || 'human') === tone.key;
                    return (
                      <button
                        key={tone.key}
                        type="button"
                        onClick={() => updateSetting('toneStyle', tone.key)}
                        className={`rounded-full border px-2 py-2 text-center text-xs font-semibold transition-all ${
                          active
                            ? 'noor-btn-primary border-transparent'
                            : 'noor-btn-secondary'
                        }`}
                      >
                        {tone.shortLabel}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  {(TONE_STYLES[settings.toneStyle] || TONE_STYLES.human).description}
                </p>
              </div>

              {/* Output Mode */}
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <Highlighter className="h-3.5 w-3.5 text-indigo-500" />
                  โหมดการแก้ไขในไฟล์ Word
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateSetting('mode', 'trackChanges')}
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
                    onClick={() => updateSetting('mode', 'highlight')}
                    className={`rounded-full border px-3 py-2 text-center text-xs font-semibold transition-all ${
                      settings.mode === 'highlight'
                        ? 'noor-btn-primary border-transparent'
                        : 'noor-btn-secondary'
                    }`}
                  >
                    Highlight สี
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {settings.mode === 'trackChanges'
                    ? 'ใช้ w:del / w:ins สามารถกดยอมรับหรือปฏิเสธใน Microsoft Word ได้พร้อม Comment'
                    : 'แทนที่คำและไฮไลต์สีแยกตามหมวดหมู่ พร้อมแนบ Word Comment อธิบายเหตุผล'}
                </p>
              </div>

              {/* Model & Thinking Level */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Cpu className="h-3.5 w-3.5 text-indigo-500" />
                    โมเดลหลัก (Gemini)
                  </label>
                  <select
                    value={settings.model}
                    onChange={(e) => updateSetting('model', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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

                  {/* Auto-Fallback Chain Info */}
                  <div className="mt-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-2.5 dark:border-indigo-900/50 dark:bg-indigo-950/30">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">
                      <RefreshCw className="h-3 w-3 shrink-0" />
                      ระบบสลับโมเดลสำรองอัตโนมัติ
                    </div>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-indigo-700/90 dark:text-indigo-300/80">
                      ลำดับสำรอง Gemini 3.x / 4 (เมื่อเจอโควตาเต็ม 429):
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {buildModelChain(settings.model, { hasGeminiKey: true, hasOpenRouterKey: false })
                        .slice(1)
                        .map((entry, idx) => (
                          <span
                            key={entry.model}
                            className="inline-flex items-center rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-indigo-200/80 dark:bg-slate-800 dark:text-slate-200 dark:ring-indigo-800/60"
                          >
                            {idx + 1}. {entry.model}
                          </span>
                        ))}
                    </div>
                    <p className="mt-2 text-[10px] leading-relaxed text-emerald-700 dark:text-emerald-300">
                      สำรองข้ามค่ายผ่าน OpenRouter{' '}
                      {settings.openRouterApiKey.trim() ? '(เปิดใช้งานอยู่)' : '(กรอก OpenRouter Key เพื่อเปิดใช้)'}:
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {OPENROUTER_FALLBACK_MODELS.map((m, idx) => (
                        <span
                          key={m.id}
                          className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium ring-1 ${
                            settings.openRouterApiKey.trim()
                              ? 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-800/60'
                              : 'bg-white/60 text-slate-400 ring-slate-200/70 dark:bg-slate-900/50 dark:text-slate-500 dark:ring-slate-800'
                          }`}
                        >
                          {idx + 1}. {m.label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                    ระดับการคิด (Thinking Level)
                  </label>
                  <select
                    value={settings.thinkingLevel}
                    onChange={(e) => updateSetting('thinkingLevel', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {THINKING_LEVELS.map((lvl) => (
                      <option key={lvl.id} value={lvl.id}>
                        {lvl.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Rule Engine Toggle */}
              <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    เปิดใช้งาน Rule Engine ในเครื่อง
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    ตรวจจับช่องว่างซ้ำ, การเว้นวรรคไม้ยมก (ๆ) และสระเอสองตัว (เเ → แ) อัตโนมัติ
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.enableRuleEngine}
                  onClick={() => updateSetting('enableRuleEngine', !settings.enableRuleEngine)}
                  className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                    settings.enableRuleEngine ? 'bg-[#345746]' : 'bg-[#D7CCB8] dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                      settings.enableRuleEngine ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Custom Glossary */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    คำเฉพาะที่ห้ามแก้ (Custom Glossary)
                  </label>
                  {glossaryCount > 0 && (
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {glossaryCount} คำ
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={settings.glossary}
                  onChange={(e) => updateSetting('glossary', e.target.value)}
                  placeholder="ระบุคำเฉพาะ ชื่อโครงการ หรือศัพท์เฉพาะ (คั่นด้วยจุลภาคหรือขึ้นบรรทัดใหม่)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white dark:focus:bg-slate-800"
                />
              </div>
            </div>
          </aside>

          {/* Right Column: Upload, Progress & Interactive Review Panel */}
          <section className="space-y-6 lg:col-span-8 xl:col-span-8">
            {/* Serene Deep Forest Sage & Gold Hero Card */}
            <div className="noor-hero relative overflow-hidden rounded-[26px] p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <div className="shrink-0 drop-shadow-[0_8px_18px_rgba(12,26,20,0.45)]">
                    <GDocLogo className="h-14 w-14" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium tracking-wide text-[#E6CA8E] uppercase">
                      Thai Proofreading Companion
                    </p>
                    <h2 className="font-serif-thai mt-0.5 text-base font-bold text-[#FCF9F2] sm:text-lg">
                      ตรวจพิสูจน์อักษรภาษาไทยอย่างประณีต
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#DCE5DE]">
                      อัปโหลดไฟล์ .docx เพื่อตรวจสะกดคำ ไวยากรณ์ ระดับภาษา และสำนวน พร้อมส่งออก Track Changes หรือ Highlight สีครบในคลิกเดียว
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  <span className="rounded-full border border-[#E5C687]/40 bg-[#FCF9F2]/95 px-3 py-1 text-[11px] font-semibold text-[#254134] shadow-sm">
                    {PRESETS[settings.preset]?.name}
                  </span>
                  <span className="rounded-full border border-[#E5C687]/45 bg-[#20392D]/80 px-3 py-1 text-[11px] font-semibold text-[#F1D8A1]">
                    {(TONE_STYLES[settings.toneStyle] || TONE_STYLES.human).shortLabel}
                  </span>
                </div>
              </div>
            </div>

            {/* Upload Card */}
            <div className="noor-card rounded-[26px] p-5 sm:p-6">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => !isAnalyzing && fileInputRef.current?.click()}
                className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-8 text-center transition-all ${
                  isDragging
                    ? 'border-[#3A5F4D] bg-[#F3ECE0] dark:bg-[#23352D]'
                    : 'border-[#D9C7A3] bg-[#FAF6EC]/85 hover:border-[#3A5F4D] hover:bg-[#F5EFE2] dark:border-[#D4B372]/30 dark:bg-[#1F2D27]/70 dark:hover:border-[#D4B372]/60'
                } ${isAnalyzing ? 'pointer-events-none opacity-60' : ''}`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => {
                    handleFileSelect(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DFCCA6] bg-gradient-to-br from-[#FBF6EA] to-[#EFE4CC] text-[#2F5241] shadow-sm transition-transform group-hover:scale-105 dark:border-[#D4B372]/30 dark:from-[#263A31] dark:to-[#1D2D26] dark:text-[#E5C687]">
                  <Upload className="h-6 w-6" />
                </div>

                {selectedFile ? (
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA] break-all">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-[#6B766C] dark:text-[#A9B5AC]">
                      ขนาด {formatFileSize(selectedFile.size)} • คลิกหรือลากไฟล์ใหม่มาวางเพื่อเปลี่ยนไฟล์
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="font-serif-thai text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
                      ลากไฟล์ .docx มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์
                    </p>
                    <p className="text-xs text-[#6B766C] dark:text-[#A9B5AC]">
                      ประมวลผลไฟล์บนเครื่องของคุณ 100% คงฟอร์แมตตัวหนา ตัวเอียง ฟอนต์ และตารางเดิมครบถ้วน
                    </p>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E6B61] dark:text-[#A9B5AC]">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E5D9C3] bg-[#FAF5EA] px-3 py-1 dark:border-[#D4B372]/20 dark:bg-[#22322B]">
                    โปรไฟล์: <strong className="text-[#254134] dark:text-[#FAF5EA]">{PRESETS[settings.preset]?.name}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E5D9C3] bg-[#FAF5EA] px-3 py-1 dark:border-[#D4B372]/20 dark:bg-[#22322B]">
                    สำเนียง: <strong className="text-[#8B6725] dark:text-[#E5C687]">{(TONE_STYLES[settings.toneStyle] || TONE_STYLES.human).shortLabel}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E5D9C3] bg-[#FAF5EA] px-3 py-1 dark:border-[#D4B372]/20 dark:bg-[#22322B]">
                    โมเดล: <strong className="text-[#254134] dark:text-[#FAF5EA]">{settings.model}</strong>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {isAnalyzing ? (
                    <button
                      type="button"
                      onClick={handleCancelAnalyze}
                      className="inline-flex items-center gap-2 rounded-full border border-[#E5BFB8] bg-[#FBF0EC] px-5 py-2.5 text-sm font-semibold text-[#9A4236] hover:bg-[#F5E1DA] transition-all"
                    >
                      <X className="h-4 w-4" />
                      ยกเลิก
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!selectedFile}
                      onClick={handleAnalyze}
                      className="noor-btn-primary inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 transition-all"
                    >
                      <Play className="h-4 w-4" />
                      เริ่มตรวจพิสูจน์อักษร
                    </button>
                  )}
                </div>
              </div>

              {/* Real-time Progress Bar */}
              {(isAnalyzing || progress.percent > 0) && (
                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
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
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EAE0CE] dark:bg-[#26362F]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#345746] via-[#4C7560] to-[#CFA861] transition-all duration-300"
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                  {progress.detail && (
                    <p className="mt-1.5 text-right text-[11px] text-slate-500 dark:text-slate-400">
                      {progress.detail}
                    </p>
                  )}
                </div>
              )}

              {/* Error Banner */}
              {error && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <p className="leading-relaxed">{error}</p>
                </div>
              )}

              {/* Export Success Notice */}
              {exportNotice && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <p className="leading-relaxed">{exportNotice}</p>
                </div>
              )}
            </div>

            {/* Interactive Review Panel */}
            {analysisResult && (
              <div className="noor-card overflow-hidden rounded-[26px]">
                {/* Review Header */}
                <div className="flex flex-col gap-4 border-b border-[#EDE3D0] p-5 dark:border-[#D4B372]/15 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-serif-thai text-base font-bold text-[#223B2F] dark:text-[#FAF5EA]">
                      ผลการตรวจพิสูจน์อักษร (Interactive Review)
                    </h2>
                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      <div className="rounded-2xl border border-[#E5D9C3] bg-[#FAF5EA] px-3 py-2 dark:border-[#D4B372]/20 dark:bg-[#22322B]">
                        <div className="text-[10px] font-medium text-[#7A6A4F] dark:text-[#C9B99B]">ย่อหน้าทั้งหมด</div>
                        <div className="text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">{analysisResult.totalParagraphs}</div>
                      </div>
                      <div className="rounded-2xl border border-[#E6D4AC] bg-[#FBF4E4] px-3 py-2 dark:border-[#D4B372]/25 dark:bg-[#2C281D]">
                        <div className="text-[10px] font-medium text-[#916D28] dark:text-[#E5C687]">ข้อเสนอแนะ</div>
                        <div className="text-sm font-bold text-[#6E4F16] dark:text-[#F5DFA9]">{suggestions.length}</div>
                      </div>
                      <div className="rounded-2xl border border-[#C8DDD2] bg-[#EDF5F0] px-3 py-2 dark:border-emerald-800/40 dark:bg-[#1E332A]">
                        <div className="text-[10px] font-medium text-[#2F614B] dark:text-emerald-300">เลือกนำไปใช้</div>
                        <div className="text-sm font-bold text-[#1F4736] dark:text-emerald-100">{acceptedCount}</div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handleExport}
                    className="noor-btn-gold inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60 transition-all"
                  >
                    {isExporting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    สร้างและดาวน์โหลดไฟล์ .docx
                  </button>
                </div>

                {/* Fallback Switch Notice */}
                {analysisResult.fallbackEvents?.length > 0 && (
                  <div className="flex items-start gap-2.5 border-b border-amber-200/80 bg-amber-50/80 px-5 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                    <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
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
                  <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/30 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Filter className="mr-1 h-3.5 w-3.5 text-slate-400" />
                      <button
                        type="button"
                        onClick={() => setActiveCategory('all')}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                          activeCategory === 'all'
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        ทั้งหมด ({categoryCounts.all})
                      </button>

                      {Object.values(CATEGORIES).map((cat) => (
                        <button
                          key={cat.key}
                          type="button"
                          onClick={() => setActiveCategory(cat.key)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                            activeCategory === cat.key
                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <span className={`h-2 w-2 rounded-full ${cat.dotClass}`} />
                          {cat.label} ({categoryCounts[cat.key]})
                        </button>
                      ))}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAllFilteredAccepted(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <CheckSquare className="h-3.5 w-3.5 text-emerald-600" />
                        เลือกทั้งหมด
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllFilteredAccepted(false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Square className="h-3.5 w-3.5 text-slate-400" />
                        ยกเลิกทั้งหมด
                      </button>
                    </div>
                  </div>
                )}

                {/* Suggestions List */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {suggestions.length === 0 ? (
                    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                      <CheckCircle2 className="mb-3 h-10 w-10 text-emerald-500" />
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        ยอดเยี่ยม! ไม่พบข้อผิดพลาดในเอกสารนี้
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        เนื้อหาทั้งหมดสอดคล้องกับโปรไฟล์เอกสารและหลักเกณฑ์ที่ตั้งค่าไว้
                      </p>
                    </div>
                  ) : filteredSuggestions.length === 0 ? (
                    <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                      ไม่พบรายการแก้ไขในหมวดหมู่นี้
                    </div>
                  ) : (
                    filteredSuggestions.map((item) => {
                      const cat = CATEGORIES[item.category] || CATEGORIES.spelling;
                      return (
                        <div
                          key={item.uid}
                          onClick={() => toggleSuggestion(item.uid)}
                          className={`cursor-pointer p-4 transition-colors sm:p-5 ${
                            item.accepted
                              ? 'bg-white hover:bg-slate-50/80 dark:bg-slate-900 dark:hover:bg-slate-800/40'
                              : 'bg-slate-50/70 opacity-65 hover:opacity-85 dark:bg-slate-950/40'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            {/* Accept / Reject Toggle Button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSuggestion(item.uid);
                              }}
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                item.accepted
                                  ? 'border-[#345746] bg-[#345746] text-[#FAF5EA]'
                                  : 'border-[#D5C7AE] bg-[#FFFDFA] text-transparent dark:border-[#D4B372]/30 dark:bg-[#22322B]'
                              }`}
                              aria-label={item.accepted ? 'ปฏิเสธการแก้ไขนี้' : 'ยอมรับการแก้ไขนี้'}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>

                            <div className="min-w-0 flex-1">
                              {/* Meta Badges */}
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${cat.badgeClass}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${cat.dotClass}`} />
                                  {cat.label}
                                </span>
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {item.source === 'rule' ? 'Rule Engine' : 'Gemini AI'}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  ย่อหน้า #{item.paragraphIndex + 1}
                                </span>
                                <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium">
                                  {item.accepted ? (
                                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      เลือกใช้
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-slate-400">
                                      <XCircle className="h-3.5 w-3.5" />
                                      ข้ามรายการนี้
                                    </span>
                                  )}
                                </span>
                              </div>

                              {/* Diff View */}
                              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
                                <span className="rounded-lg bg-rose-50 px-2.5 py-1 font-medium text-rose-700 line-through decoration-rose-400 dark:bg-rose-950/60 dark:text-rose-300">
                                  {formatDiffDisplay(item.original)}
                                </span>
                                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  {formatDiffDisplay(item.replacement)}
                                </span>
                              </div>

                              {/* Reason */}
                              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                <span className="font-semibold text-slate-700 dark:text-slate-200">
                                  เหตุผล:{' '}
                                </span>
                                {item.reason}
                              </p>

                              {/* Context Snippet */}
                              {renderContextSnippet(item.paragraphText, item.original, item.offset)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="mt-8 border-t border-[#E5D9C3]/80 py-4 text-center text-xs font-semibold text-[#6F796E] dark:border-[#D4B372]/15 dark:text-[#A0ADA4]">
        Dev By Kru.Gorthailand
      </footer>
    </div>
  );
}
