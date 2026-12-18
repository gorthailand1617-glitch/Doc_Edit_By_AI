import { AlertTriangle, CheckCircle2, Layers, ListTree, Table2 } from 'lucide-react';

export function StructureOverviewPanel({
  analysisResult,
  activeSection,
  onSelectSection,
}) {
  const { segmentationStats, structureReport, entryStats, inputKind, ocrUsed, pageCount } =
    analysisResult || {};
  const diag = structureReport?.diagnostics || {};
  const headings = structureReport?.headings || [];

  const healthAlerts = [];
  if (diag.pseudoHeadingsCount > 0) {
    healthAlerts.push(`พบหัวข้อเทียม ${diag.pseudoHeadingsCount} จุด (แนะนำเปิด "แปลงหัวข้อเทียมเป็น Heading Style")`);
  }
  if (diag.orphanHeadingsCount > 0) {
    healthAlerts.push(`หัวข้อยังขาด keepNext ${diag.orphanHeadingsCount} จุด`);
  }
  if (diag.tablesMissingHeaderCount > 0) {
    healthAlerts.push(`ตารางหลายหน้าขาดแถวหัวซ้ำ (tblHeader) ${diag.tablesMissingHeaderCount} ตาราง`);
  }
  if (diag.mixedNumerals?.isMixed) {
    healthAlerts.push(
      `พบเลขไทย (${diag.mixedNumerals.thaiDigitsCount} ชุด) ปนเลขอารบิก (${diag.mixedNumerals.arabicDigitsCount} ชุด)`
    );
  }
  if (segmentationStats?.inconsistentPersonNamesCount > 0) {
    healthAlerts.push(
      `พบชื่อ-นามสกุลเขียนไม่ตรงกัน ${segmentationStats.inconsistentPersonNamesCount} จุด (เตือนเพื่อตรวจสอบ — ไม่แก้ไขอัตโนมัติ)`
    );
  }
  if (diag.misalignedTabBlocksCount > 0) {
    healthAlerts.push(
      `พบกลุ่มรายการแบบแท็บ/คอลัมน์ที่แนวไม่ตรง ${diag.misalignedTabBlocksCount} กลุ่ม (จะจัดแนวแท็บอัตโนมัติเมื่อส่งออก)`
    );
  }

  return (
    <div className="noor-card rounded-[26px] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDE3D0] pb-3 dark:border-[#D4B372]/15">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#8B6725] dark:text-[#E5C687]" />
          <h2 className="font-serif-thai text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
            โครงสร้างเอกสารและการตัดคำ (Structure & Segmentation)
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {inputKind === 'pdf' && (
            <span className="rounded-full border border-[#DFD0B4] bg-[#FAF5EA] px-2.5 py-0.5 text-[11px] font-medium text-[#8B6725] dark:border-[#D4B372]/20 dark:bg-[#22322B] dark:text-[#E5C687]">
              นำเข้าจาก PDF{pageCount ? ` (${pageCount} หน้า)` : ''} • {ocrUsed ? 'AI OCR' : 'ดึงข้อความ'}
            </span>
          )}
          {inputKind === 'image' && (
            <span className="rounded-full border border-[#DFD0B4] bg-[#FAF5EA] px-2.5 py-0.5 text-[11px] font-medium text-[#8B6725] dark:border-[#D4B372]/20 dark:bg-[#22322B] dark:text-[#E5C687]">
              นำเข้าจากรูปภาพ • AI OCR
            </span>
          )}
          {entryStats?.mediaCount > 0 && (
            <span className="rounded-full border border-[#DFD0B4] bg-[#FAF5EA] px-2.5 py-0.5 text-[11px] font-medium text-[#5E6B61] dark:border-[#D4B372]/20 dark:bg-[#22322B] dark:text-[#C8D3CA]">
              ข้ามรูปภาพ/สื่อ {entryStats.mediaCount} ไฟล์ระหว่างวิเคราะห์
            </span>
          )}
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="noor-panel-subtle rounded-2xl px-3 py-2.5">
          <div className="text-[10px] font-medium text-[#7A6A4F] dark:text-[#C9B99B]">คำไทยที่ตัดได้</div>
          <div className="text-base font-bold text-[#223B2F] dark:text-[#FAF5EA]">
            {(segmentationStats?.totalThaiWords || 0).toLocaleString()}
          </div>
          <div className="text-[10px] text-[#687368] dark:text-[#A9B5AC]">
            รวม {(segmentationStats?.totalWords || 0).toLocaleString()} คำ
          </div>
        </div>

        <div className="noor-panel-subtle rounded-2xl px-3 py-2.5">
          <div className="text-[10px] font-medium text-[#7A6A4F] dark:text-[#C9B99B]">โครงสร้างหัวข้อ</div>
          <div className="text-base font-bold text-[#223B2F] dark:text-[#FAF5EA]">
            {diag.realHeadingsCount || 0} แท้ / {diag.pseudoHeadingsCount || 0} เทียม
          </div>
          <div className="text-[10px] text-[#687368] dark:text-[#A9B5AC]">
            ข้ามลำดับ {diag.skippedHeadingLevels || 0} จุด
          </div>
        </div>

        <div className="noor-panel-subtle rounded-2xl px-3 py-2.5">
          <div className="text-[10px] font-medium text-[#7A6A4F] dark:text-[#C9B99B]">ตารางในเอกสาร</div>
          <div className="flex items-center gap-1.5 text-base font-bold text-[#223B2F] dark:text-[#FAF5EA]">
            <Table2 className="h-4 w-4 text-[#345746] dark:text-[#E5C687]" />
            <span>{diag.totalTables || 0}</span>
          </div>
          <div className="text-[10px] text-[#687368] dark:text-[#A9B5AC]">
            ขาดหัวซ้ำ {diag.tablesMissingHeaderCount || 0} ตาราง
          </div>
        </div>

        <div className="noor-panel-subtle rounded-2xl px-3 py-2.5">
          <div className="text-[10px] font-medium text-[#7A6A4F] dark:text-[#C9B99B]">ส่วนเสริมเอกสาร</div>
          <div className="text-base font-bold text-[#223B2F] dark:text-[#FAF5EA]">
            {(diag.headerFooterPartsCount || 0) + (diag.footnotePartsCount || 0)} ส่วน
          </div>
          <div className="text-[10px] text-[#687368] dark:text-[#A9B5AC]">
            Header/Footer + Footnote
          </div>
        </div>
      </div>

      {/* Health Diagnostics */}
      <div className="mt-3">
        {healthAlerts.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {healthAlerts.map((msg) => (
              <span
                key={msg}
                className="inline-flex items-center gap-1 rounded-full border border-[#E6D4AC] bg-[#FBF4E4] px-2.5 py-1 text-[11px] font-medium text-[#6E4F16] dark:border-[#D4B372]/30 dark:bg-[#2C281D] dark:text-[#F5DFA9]"
              >
                <AlertTriangle className="h-3 w-3 shrink-0" />
                {msg}
              </span>
            ))}
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#C6DDD0] bg-[#EDF5F0] px-3 py-1 text-[11px] font-semibold text-[#24503C] dark:border-emerald-800/40 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5" />
            โครงสร้างหัวข้อและตารางในเอกสารสมบูรณ์ดีมาก
          </div>
        )}
      </div>

      {/* Document Outline Tree */}
      {headings.length > 0 && (
        <div className="mt-4 border-t border-[#EDE3D0] pt-3 dark:border-[#D4B372]/15">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#2E4A3C] dark:text-[#E5DEC9]">
              <ListTree className="h-3.5 w-3.5 text-[#345746] dark:text-[#E5C687]" />
              สารบัญโครงร่าง ({headings.length} หัวข้อ) — คลิกเพื่อกรองรายการแก้ไขตามบท
            </span>
            {activeSection !== 'all' && (
              <button
                type="button"
                onClick={() => onSelectSection('all')}
                className="text-[11px] font-semibold text-[#8B6725] hover:underline dark:text-[#E5C687]"
              >
                แสดงทุกบท
              </button>
            )}
          </div>
          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1">
            {headings.map((h) => {
              const selected = activeSection === h.text;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectSection(selected ? 'all' : h.text)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-left text-[11px] transition-all ${
                    selected
                      ? 'noor-btn-primary border-transparent'
                      : 'border-[#E5D9C3] bg-[#FAF5EA] text-[#2B473A] hover:border-[#C9A663] dark:border-[#D4B372]/20 dark:bg-[#22322B] dark:text-[#E5DEC9]'
                  }`}
                >
                  <span className="font-bold opacity-75">
                    {h.isPseudo ? `H${h.level}*` : `H${h.level}`}
                  </span>
                  <span className="max-w-[220px] truncate">{h.text}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
