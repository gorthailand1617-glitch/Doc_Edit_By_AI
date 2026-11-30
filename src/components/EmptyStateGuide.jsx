import { Cpu, FileCheck2, Layers, Scissors } from 'lucide-react';

export function EmptyStateGuide() {
  const features = [
    {
      icon: Scissors,
      title: '1. ตัดคำไทยแม่นยำ & WTT 2.0',
      desc: 'รวม Run XML ที่แตกขาดกลางคำ ใช้ Intl.Segmenter ตัดคำพร้อมล็อกคำเฉพาะใน Custom Glossary และแก้ลำดับสระ-วรรณยุกต์ (เช่น นํ้า → น้ำ, ป่ี → ปี่)',
    },
    {
      icon: Layers,
      title: '2. จัดโครงสร้าง & รูปเล่ม Word',
      desc: 'สแกนหัวข้อ ตาราง หัวกระดาษ-ท้ายกระดาษ กันหัวข้อตกหน้า (keepNext) ซ้ำหัวตารางข้ามหน้า (tblHeader) และจัดรูปเล่ม TH Sarabun New ได้ในคลิกเดียว',
    },
    {
      icon: Cpu,
      title: '3. รองรับไฟล์ใหญ่ระดับ 100+ หน้า',
      desc: 'แตกไฟล์ด้วย fflate ข้ามรูปภาพใน word/media/* ประมวลผลใน Web Worker หน้าจอไม่ค้าง และบันทึกความคืบหน้าใน IndexedDB เพื่อทำต่อได้',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {features.map((feat) => {
        const Icon = feat.icon;
        return (
          <div
            key={feat.title}
            className="noor-card flex flex-col justify-between rounded-[24px] p-5 transition-transform hover:-translate-y-0.5"
          >
            <div>
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl border border-[#DFCCA6] bg-[#FAF5EA] text-[#2F5241] dark:border-[#D4B372]/25 dark:bg-[#22322B] dark:text-[#E5C687]">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="font-serif-thai text-sm font-bold text-[#223B2F] dark:text-[#FAF5EA]">
                {feat.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#626E64] dark:text-[#A9B5AC]">
                {feat.desc}
              </p>
            </div>
            <div className="mt-4 flex items-center gap-1.5 text-[11px] font-semibold text-[#8B6725] dark:text-[#E5C687]">
              <FileCheck2 className="h-3.5 w-3.5" />
              <span>พร้อมทำงาน 100% บนเครื่อง</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
