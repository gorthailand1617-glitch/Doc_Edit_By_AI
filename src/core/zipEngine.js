import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

export const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB upload cap
export const MAX_ZIP_ENTRIES = 2500;
export const MAX_XML_PART_BYTES = 30 * 1024 * 1024; // 30 MB per XML part
export const MAX_TOTAL_UNCOMPRESSED_BYTES = 180 * 1024 * 1024; // 180 MB total unzip budget

const ALREADY_COMPRESSED_EXT_REGEX = /\.(png|jpe?g|gif|webp|avif|mp4|mp3|m4a|ogg|zip|woff2?)$/i;

const TARGET_XML_PATTERNS = [
  /^word\/document\.xml$/i,
  /^word\/styles\.xml$/i,
  /^word\/numbering\.xml$/i,
  /^word\/comments\.xml$/i,
  /^word\/footnotes\.xml$/i,
  /^word\/endnotes\.xml$/i,
  /^word\/header\d+\.xml$/i,
  /^word\/footer\d+\.xml$/i,
  /^\[Content_Types\]\.xml$/i,
  /^word\/_rels\/document\.xml\.rels$/i,
  /^word\/_rels\/(?:header|footer)\d+\.xml\.rels$/i,
];

/**
 * Validate file size and ZIP magic bytes (`PK\x03\x04`).
 * @param {Uint8Array} uint8
 */
export function assertValidDocxBuffer(uint8) {
  if (!(uint8 instanceof Uint8Array)) {
    throw new Error('ข้อมูลไฟล์ .docx ไม่ถูกต้อง');
  }
  if (uint8.byteLength < 4) {
    throw new Error('ไฟล์ .docx มีขนาดเล็กเกินไปหรือไม่สมบูรณ์');
  }
  if (uint8.byteLength > MAX_FILE_BYTES) {
    throw new Error('ไฟล์ .docx มีขนาดใหญ่เกินขีดจำกัด 50 MB กรุณาแยกไฟล์หรือลดขนาดรูปภาพ');
  }
  // ZIP Local File Header signature: 50 4B 03 04
  if (uint8[0] !== 0x50 || uint8[1] !== 0x4b || uint8[2] !== 0x03 || uint8[3] !== 0x04) {
    throw new Error('ไฟล์ที่เลือกไม่ใช่ไฟล์ .docx (ZIP/OOXML) ที่ถูกต้อง');
  }
}

function normalizeXmlPartPath(path) {
  if (typeof path !== 'string') return '';
  const normalized = path.replace(/\\/g, '/');
  if (/^\[Content_Types\]\.xml$/i.test(normalized)) {
    return '[Content_Types].xml';
  }
  return normalized.toLowerCase();
}

export function isTargetXmlPath(path) {
  if (typeof path !== 'string') return false;
  return TARGET_XML_PATTERNS.some((re) => re.test(path));
}

/**
 * Reject DOCTYPE / ENTITY declarations (disallowed in OOXML) and oversized XML parts.
 * @param {string} xmlStr
 * @param {string} partPath
 */
export function assertSafeXmlString(xmlStr, partPath = 'XML') {
  if (typeof xmlStr !== 'string' || xmlStr.length === 0) {
    throw new Error(`ไฟล์โครงสร้าง ${partPath} ว่างเปล่าหรือไม่สามารถอ่านได้`);
  }
  if (xmlStr.length * 2 > MAX_XML_PART_BYTES) {
    throw new Error(`ส่วนข้อมูล ${partPath} มีขนาดใหญ่เกินขีดจำกัดที่ปลอดภัย`);
  }
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xmlStr)) {
    throw new Error(`ตรวจพบคำสั่ง XML ที่ไม่อนุญาต (DOCTYPE/ENTITY) ใน ${partPath}`);
  }
}

/**
 * Selectively decompress ONLY OOXML XML parts from a `.docx` archive, skipping `word/media/*`
 * and binary blobs completely to keep large documents fast and memory-light.
 * @param {Uint8Array} uint8
 * @returns {{ xmlParts: Record<string, string>, entryStats: { totalEntries: number, mediaCount: number, mediaCompressedBytes: number } }}
 */
export function extractDocxXmlParts(uint8) {
  assertValidDocxBuffer(uint8);

  let entryCount = 0;
  let mediaCount = 0;
  let mediaCompressedBytes = 0;
  let xmlTotalBytes = 0;

  const unzipped = unzipSync(uint8, {
    filter(file) {
      entryCount += 1;
      if (entryCount > MAX_ZIP_ENTRIES) {
        throw new Error('ไฟล์ .docx มีจำนวนรายการภายในเกินขีดจำกัดที่ปลอดภัย');
      }

      if (/^word\/media\//i.test(file.name)) {
        mediaCount += 1;
        mediaCompressedBytes += file.size || 0;
        return false;
      }

      if (!isTargetXmlPath(file.name)) {
        return false;
      }

      if ((file.originalSize || 0) > MAX_XML_PART_BYTES) {
        throw new Error(`ไฟล์โครงสร้าง ${file.name} มีขนาดใหญ่เกินขีดจำกัดที่ปลอดภัย`);
      }

      xmlTotalBytes += file.originalSize || 0;
      if (xmlTotalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('ขนาดข้อมูล XML รวมในไฟล์ .docx เกินขีดจำกัดที่ปลอดภัย');
      }

      return true;
    },
  });

  const xmlParts = {};
  let actualDecodedBytes = 0;

  for (const [path, bytes] of Object.entries(unzipped)) {
    actualDecodedBytes += bytes.byteLength;
    if (bytes.byteLength > MAX_XML_PART_BYTES || actualDecodedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error(`ขนาดข้อมูลหลังแตกไฟล์ ${path} เกินขีดจำกัดที่ปลอดภัย`);
    }
    const xmlStr = strFromU8(bytes);
    const normalizedPath = normalizeXmlPartPath(path);
    assertSafeXmlString(xmlStr, normalizedPath);
    xmlParts[normalizedPath] = xmlStr;
  }

  if (!xmlParts['word/document.xml']) {
    throw new Error('ไฟล์ .docx ไม่สมบูรณ์ (ไม่พบ word/document.xml)');
  }

  return {
    xmlParts,
    entryStats: {
      totalEntries: entryCount,
      mediaCount,
      mediaCompressedBytes,
    },
  };
}

/**
 * Repack a `.docx` archive preserving all original entries (media, fonts, themes)
 * while replacing modified XML parts. Stores already-compressed media with `level: 0`.
 * @param {Uint8Array} originalUint8
 * @param {Record<string, string>} updatedXmlParts
 * @returns {Uint8Array}
 */
function isSafeZipEntryPath(entryPath) {
  if (typeof entryPath !== 'string' || entryPath.length === 0) return false;
  if (entryPath.startsWith('/') || entryPath.startsWith('\\')) return false;
  const segments = entryPath.split(/[\\/]+/);
  return !segments.some(
    (seg) => seg === '..' || seg === '__proto__' || seg === 'constructor' || seg === 'prototype'
  );
}

export function repackDocxWithUpdatedXml(originalUint8, updatedXmlParts) {
  assertValidDocxBuffer(originalUint8);

  let entryCount = 0;
  let declaredTotal = 0;

  const originalEntries = unzipSync(originalUint8, {
    filter(file) {
      entryCount += 1;
      if (entryCount > MAX_ZIP_ENTRIES) {
        throw new Error('ไฟล์ .docx มีจำนวนรายการภายในเกินขีดจำกัดที่ปลอดภัย');
      }
      if ((file.originalSize || 0) > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('พบไฟล์ย่อยภายใน .docx ที่มีขนาดใหญ่เกินขีดจำกัดที่ปลอดภัย');
      }
      declaredTotal += file.originalSize || 0;
      if (declaredTotal > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('ขนาดข้อมูลรวมของไฟล์ .docx เกินขีดจำกัดที่ปลอดภัย');
      }
      return true;
    },
  });

  let actualTotal = 0;
  for (const buf of Object.values(originalEntries)) {
    actualTotal += buf.byteLength;
    if (actualTotal > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error('ขนาดข้อมูลจริงหลังแตกไฟล์เกินขีดจำกัดที่ปลอดภัย');
    }
  }

  const normalizedUpdates = new Map();
  for (const [rawPath, xmlStr] of Object.entries(updatedXmlParts || {})) {
    assertSafeXmlString(xmlStr, rawPath);
    if (!isSafeZipEntryPath(rawPath)) continue;
    normalizedUpdates.set(normalizeXmlPartPath(rawPath), { path: rawPath, xmlStr });
  }

  const zipInput = Object.create(null);
  const matchedUpdateKeys = new Set();

  for (const [path, bytes] of Object.entries(originalEntries)) {
    if (!isSafeZipEntryPath(path)) continue;
    // Skip directory entries (0-byte trailing slash)
    if (path.endsWith('/') && bytes.byteLength === 0) continue;

    const normPath = normalizeXmlPartPath(path);
    if (normalizedUpdates.has(normPath)) {
      const { xmlStr } = normalizedUpdates.get(normPath);
      matchedUpdateKeys.add(normPath);
      zipInput[path] = [strToU8(xmlStr), { level: 6 }];
    } else if (ALREADY_COMPRESSED_EXT_REGEX.test(path)) {
      zipInput[path] = [bytes, { level: 0 }];
    } else {
      zipInput[path] = [bytes, { level: 6 }];
    }
  }

  for (const [normPath, { path, xmlStr }] of normalizedUpdates.entries()) {
    if (!matchedUpdateKeys.has(normPath)) {
      zipInput[path] = [strToU8(xmlStr), { level: 6 }];
    }
  }

  return zipSync(zipInput);
}
