import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, zipSync, unzipSync } from 'fflate';
import {
  MAX_FILE_BYTES,
  assertSafeXmlString,
  assertValidDocxBuffer,
  extractDocxXmlParts,
  repackDocxWithUpdatedXml,
} from '../zipEngine.js';

function makeSampleDocxBytes() {
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>'
    ),
    'word/document.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>สวัสดี</w:t></w:r></w:p></w:body></w:document>'
    ),
    'word/media/image1.png': new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  });
}

describe('zipEngine (fflate + security guards)', () => {
  it('selectively extracts XML parts while skipping word/media/*', () => {
    const docx = makeSampleDocxBytes();
    const { xmlParts, entryStats } = extractDocxXmlParts(docx);
    expect(xmlParts['word/document.xml']).toContain('สวัสดี');
    expect(xmlParts['word/media/image1.png']).toBeUndefined();
    expect(entryStats.mediaCount).toBe(1);
  });

  it('rejects non-ZIP magic bytes and oversized buffers', () => {
    expect(() => assertValidDocxBuffer(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toThrow();
    const fakeLarge = { byteLength: MAX_FILE_BYTES + 1 };
    expect(() => assertValidDocxBuffer(fakeLarge)).toThrow();
  });

  it('rejects DOCTYPE and ENTITY declarations in XML parts', () => {
    expect(() =>
      assertSafeXmlString('<?xml version="1.0"?><!DOCTYPE foo><root/>', 'word/document.xml')
    ).toThrow();
    expect(() =>
      assertSafeXmlString('<?xml version="1.0"?><!ENTITY x "y"><root/>', 'word/document.xml')
    ).toThrow();
  });

  it('repacks updated XML while preserving media bytes unchanged', () => {
    const docx = makeSampleDocxBytes();
    const repacked = repackDocxWithUpdatedXml(docx, {
      'word/document.xml':
        '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>ทดสอบใหม่</w:t></w:r></w:p></w:body></w:document>',
    });
    const unzipped = unzipSync(repacked);
    expect(strFromU8(unzipped['word/document.xml'])).toContain('ทดสอบใหม่');
    expect(Array.from(unzipped['word/media/image1.png'])).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });
});
