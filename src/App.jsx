import { useEffect, useRef, useState } from 'react';
import { analyzeDocx, exportDocx } from './core/docxEngine.js';
import { detectInputKind } from './core/documentIngestor.js';
import { MAX_FILE_BYTES } from './core/zipEngine.js';
import { buildDocFingerprint, clearCheckpoint, getCheckpoint } from './core/checkpointStore.js';
import { useDarkMode } from './hooks/useDarkMode.js';
import { useSettings } from './hooks/useSettings.js';
import { Header } from './components/Header.jsx';
import { SettingsSidebar } from './components/SettingsSidebar.jsx';
import { HeroBanner } from './components/HeroBanner.jsx';
import { UploadCard } from './components/UploadCard.jsx';
import { EmptyStateGuide } from './components/EmptyStateGuide.jsx';
import { OpaLessonPlanPanel } from './components/OpaLessonPlanPanel.jsx';
import { StructureOverviewPanel } from './components/StructureOverviewPanel.jsx';
import { ReviewPanel } from './components/ReviewPanel.jsx';

export default function App() {
  const [darkMode, setDarkMode] = useDarkMode();
  const { settings, updateSetting, updateStructureOption, clearApiKeys } = useSettings();

  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, message: '', detail: '' });
  const [error, setError] = useState('');
  const [exportNotice, setExportNotice] = useState('');
  const [exportError, setExportError] = useState('');

  const [analysisResult, setAnalysisResult] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [activeCategory, setActiveCategory] = useState('all');
  const [activeSection, setActiveSection] = useState('all');
  const [pendingCheckpoint, setPendingCheckpoint] = useState(null);

  const fileInputRef = useRef(null);
  const settingsRef = useRef(null);
  const abortControllerRef = useRef(null);

  // Check IndexedDB for an interrupted large-doc checkpoint when file/preset/tone changes
  useEffect(() => {
    let cancelled = false;
    async function checkSavedJob() {
      if (!selectedFile || settings.analysisMode === 'local_only') {
        setPendingCheckpoint(null);
        return;
      }
      const fp = buildDocFingerprint({
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        lastModified: selectedFile.lastModified,
        preset: settings.preset,
        toneStyle: settings.toneStyle,
        analysisMode: settings.analysisMode,
        preferFreeOpenRouter: settings.preferFreeOpenRouter,
        model: settings.model,
        thinkingLevel: settings.analysisMode === 'token_saver' ? 'low' : settings.thinkingLevel,
        glossary: settings.glossary,
        enableRuleEngine: settings.enableRuleEngine,
        enableConsistencyCheck: settings.enableConsistencyCheck,
      });
      const saved = await getCheckpoint(fp);
      if (!cancelled) {
        setPendingCheckpoint(saved && saved.completedBatchIndices?.length > 0 ? saved : null);
      }
    }
    checkSavedJob();
    return () => {
      cancelled = true;
    };
  }, [
    selectedFile,
    settings.preset,
    settings.toneStyle,
    settings.analysisMode,
    settings.preferFreeOpenRouter,
    settings.model,
    settings.thinkingLevel,
    settings.glossary,
    settings.enableRuleEngine,
    settings.enableConsistencyCheck,
  ]);

  const handleFileSelect = (file) => {
    if (!file) return;
    if (detectInputKind(file) === 'unsupported') {
      setError('กรุณาเลือกไฟล์ .docx, .pdf หรือรูปภาพ (.png, .jpg, .webp) เท่านั้น');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('ไฟล์มีขนาดเกินขีดจำกัด 50 MB กรุณาแยกไฟล์หรือลดขนาดรูปภาพ');
      return;
    }
    setError('');
    setExportNotice('');
    setExportError('');
    setSelectedFile(file);
    setAnalysisResult(null);
    setSuggestions([]);
    setActiveCategory('all');
    setActiveSection('all');
    setProgress({ percent: 0, message: '', detail: '' });
  };

  const handleClearFile = () => {
    if (isAnalyzing) return;
    setSelectedFile(null);
    setAnalysisResult(null);
    setSuggestions([]);
    setActiveCategory('all');
    setActiveSection('all');
    setPendingCheckpoint(null);
    setError('');
    setExportNotice('');
    setExportError('');
    setProgress({ percent: 0, message: '', detail: '' });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAnalyze = async (resumeFromCheckpoint = true) => {
    if (!selectedFile) {
      setError('กรุณาเลือกไฟล์เอกสาร (.docx, .pdf หรือรูปภาพ) ก่อนเริ่มการตรวจสอบ');
      return;
    }
    if (
      settings.analysisMode !== 'local_only' &&
      !settings.apiKey.trim() &&
      !settings.openRouterApiKey.trim()
    ) {
      setError(
        'กรุณากรอก Gemini API Key หรือ OpenRouter API Key หรือสลับเป็นโหมด "ในเครื่อง (Offline)"'
      );
      return;
    }

    setError('');
    setExportNotice('');
    setExportError('');
    setIsAnalyzing(true);
    setProgress({ percent: 2, message: 'กำลังเตรียมการตรวจสอบเอกสาร...', detail: '' });

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await analyzeDocx(selectedFile, {
        apiKey: settings.apiKey,
        openRouterApiKey: settings.openRouterApiKey,
        analysisMode: settings.analysisMode,
        preferFreeOpenRouter: settings.preferFreeOpenRouter,
        preset: settings.preset,
        toneStyle: settings.toneStyle,
        model: settings.model,
        thinkingLevel: settings.thinkingLevel,
        glossary: settings.glossary,
        enableRuleEngine: settings.enableRuleEngine,
        enableConsistencyCheck: settings.enableConsistencyCheck,
        resumeFromCheckpoint,
        onProgress: setProgress,
        signal: controller.signal,
      });

      setAnalysisResult(result);
      setSuggestions(result.suggestions);
      setActiveCategory('all');
      setActiveSection('all');
      setPendingCheckpoint(null);
    } catch (err) {
      if (err.name === 'AbortError') {
        setError('ยกเลิกการตรวจสอบเอกสารแล้ว (ความคืบหน้าที่ตรวจแล้วถูกบันทึกไว้ชั่วคราว)');
      } else {
        setError(err.message || 'เกิดข้อผิดพลาดระหว่างการตรวจสอบเอกสาร');
      }
    } finally {
      setIsAnalyzing(false);
      abortControllerRef.current = null;
    }
  };

  const handleDiscardCheckpoint = async () => {
    if (!selectedFile) return;
    const fp = buildDocFingerprint({
      fileName: selectedFile.name,
      fileSize: selectedFile.size,
      lastModified: selectedFile.lastModified,
      preset: settings.preset,
      toneStyle: settings.toneStyle,
      analysisMode: settings.analysisMode,
      preferFreeOpenRouter: settings.preferFreeOpenRouter,
      model: settings.model,
      thinkingLevel: settings.analysisMode === 'token_saver' ? 'low' : settings.thinkingLevel,
      glossary: settings.glossary,
      enableRuleEngine: settings.enableRuleEngine,
      enableConsistencyCheck: settings.enableConsistencyCheck,
    });
    await clearCheckpoint(fp);
    setPendingCheckpoint(null);
    handleAnalyze(false);
  };

  const handleCancelAnalyze = () => {
    abortControllerRef.current?.abort();
  };

  const toggleSuggestion = (uid) => {
    setSuggestions((prev) =>
      prev.map((item) => (item.uid === uid ? { ...item, accepted: !item.accepted } : item))
    );
  };

  const setAllFilteredAccepted = (accepted, visibleSuggestions) => {
    const visibleIds = new Set(
      visibleSuggestions
        .filter((s) => !(accepted && s.isWarningOnly))
        .map((s) => s.uid)
    );
    setSuggestions((prev) =>
      prev.map((item) => (visibleIds.has(item.uid) ? { ...item, accepted } : item))
    );
  };

  const handleExport = async () => {
    if (!analysisResult) return;
    setError('');
    setExportNotice('');
    setExportError('');
    setIsExporting(true);

    try {
      const { blob, fileName, appliedCount } = await exportDocx(analysisResult, suggestions, {
        mode: settings.mode,
        structureOptions: settings.structureOptions,
        glossary: settings.glossary,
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
      const msg = err.message || 'ไม่สามารถสร้างไฟล์ .docx ได้';
      setExportError(msg);
    } finally {
      setIsExporting(false);
    }
  };

  const handleJumpToSettings = () => {
    settingsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="noor-bg flex min-h-screen flex-col text-[#24382F] transition-colors duration-200 dark:text-[#F4EFE4]">
      <Header
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onJumpToSettings={handleJumpToSettings}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <SettingsSidebar
            settings={settings}
            onUpdateSetting={updateSetting}
            onUpdateStructureOption={updateStructureOption}
            onClearApiKeys={clearApiKeys}
            sectionRef={settingsRef}
          />

          <section className="order-1 space-y-6 lg:order-2 lg:col-span-8">
            <HeroBanner
              preset={settings.preset}
              toneStyle={settings.toneStyle}
              analysisMode={settings.analysisMode}
            />

            <UploadCard
              fileInputRef={fileInputRef}
              selectedFile={selectedFile}
              isDragging={isDragging}
              setIsDragging={setIsDragging}
              isAnalyzing={isAnalyzing}
              progress={progress}
              error={error}
              exportNotice={exportNotice}
              settings={settings}
              pendingCheckpoint={pendingCheckpoint}
              onFileSelect={handleFileSelect}
              onClearFile={handleClearFile}
              onAnalyze={handleAnalyze}
              onCancelAnalyze={handleCancelAnalyze}
              onDiscardCheckpoint={handleDiscardCheckpoint}
            />

            {!analysisResult ? (
              <EmptyStateGuide />
            ) : (
              <>
                {analysisResult.lessonPlanAudit && (
                  <OpaLessonPlanPanel audit={analysisResult.lessonPlanAudit} />
                )}
                <StructureOverviewPanel
                  analysisResult={analysisResult}
                  activeSection={activeSection}
                  onSelectSection={setActiveSection}
                />
                <ReviewPanel
                  analysisResult={analysisResult}
                  suggestions={suggestions}
                  activeCategory={activeCategory}
                  onSelectCategory={setActiveCategory}
                  activeSection={activeSection}
                  onClearSection={() => setActiveSection('all')}
                  isExporting={isExporting}
                  exportNotice={exportNotice}
                  exportError={exportError}
                  onToggleSuggestion={toggleSuggestion}
                  onSetAllFilteredAccepted={setAllFilteredAccepted}
                  onExport={handleExport}
                />
              </>
            )}
          </section>
        </div>
      </main>

      <footer className="mt-8 border-t border-[#E5D9C3]/80 py-4 text-center text-xs font-semibold text-[#6F796E] dark:border-[#D4B372]/15 dark:text-[#A0ADA4]">
        Dev By Kru.gorthailand
      </footer>
    </div>
  );
}
