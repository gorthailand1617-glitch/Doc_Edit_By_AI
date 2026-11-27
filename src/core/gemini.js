const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      id: { type: 'STRING' },
      original: { type: 'STRING' },
      replacement: { type: 'STRING' },
      category: {
        type: 'STRING',
        enum: ['spelling', 'grammar', 'register', 'idiom', 'format'],
      },
      reason: { type: 'STRING' },
    },
    required: ['id', 'original', 'replacement', 'category', 'reason'],
  },
};

const VALID_CATEGORIES = new Set(['spelling', 'grammar', 'register', 'idiom', 'format']);

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseJsonResponse(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  const parsed = JSON.parse(cleaned);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.original === 'string' &&
        typeof item.replacement === 'string' &&
        item.original.length > 0 &&
        item.original !== item.replacement
    )
    .map((item) => ({
      id: item.id.trim(),
      original: item.original,
      replacement: item.replacement,
      category: VALID_CATEGORIES.has(item.category) ? item.category : 'spelling',
      reason: typeof item.reason === 'string' && item.reason.trim() ? item.reason.trim() : 'ปรับปรุงความถูกต้องของภาษา',
      source: 'ai',
    }));
}

/**
 * Call Gemini API (v1beta) directly from browser with JSON Schema enforcement,
 * automatic thinkingConfig fallback on HTTP 400, and Exponential Backoff on 429/500/503.
 *
 * @param {object} params
 * @param {string} params.apiKey
 * @param {string} params.model
 * @param {string} [params.thinkingLevel]
 * @param {string} params.systemPrompt
 * @param {Array<{ id: string, text: string }>} params.paragraphs
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<Array<{ id: string, original: string, replacement: string, category: string, reason: string, source: 'ai' }>>}
 */
export async function proofreadBatchWithGemini({
  apiKey,
  model = 'gemini-4-neon',
  thinkingLevel = 'medium',
  systemPrompt,
  paragraphs,
  signal,
}) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('กรุณากรอก Gemini API Key ก่อนเริ่มการตรวจสอบ');
  }
  if (!paragraphs || paragraphs.length === 0) {
    return [];
  }

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const userPayload = paragraphs.map((p) => ({ id: p.id, text: p.text }));
  const userPrompt = `กรุณาตรวจพิสูจน์อักษรย่อหน้าต่อไปนี้ และส่งคืนเฉพาะรายการที่ต้องแก้ไขเป็น JSON Array:\n\n${JSON.stringify(userPayload, null, 2)}`;

  let includeThinking = Boolean(thinkingLevel);
  const maxRetries = 4;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const generationConfig = {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    };

    if (includeThinking && thinkingLevel) {
      generationConfig.thinkingConfig = {
        thinkingLevel,
      };
    }

    const body = {
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig,
    };

    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (networkErr) {
      if (networkErr.name === 'AbortError') throw networkErr;
      if (attempt < maxRetries) {
        const delayMs = 1500 * Math.pow(2, attempt) + Math.floor(Math.random() * 400);
        await sleep(delayMs, signal);
        continue;
      }
      throw new Error(`ไม่สามารถเชื่อมต่อ Gemini API ได้: ${networkErr.message}`);
    }

    // Automatic fallback: if API returns 400 while thinkingConfig was sent, strip it and retry immediately
    if (response.status === 400 && includeThinking) {
      includeThinking = false;
      attempt -= 1; // Do not consume a retry slot for this fallback
      continue;
    }

    // Retryable status codes: 429, 500, 503
    if ([429, 500, 503].includes(response.status)) {
      if (attempt < maxRetries) {
        const retryAfterHeader = response.headers.get('Retry-After');
        const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
        const baseDelay = Number.isFinite(retryAfterSec)
          ? retryAfterSec * 1000
          : 1500 * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * 500);
        await sleep(baseDelay + jitter, signal);
        continue;
      }
      const errText = await response.text().catch(() => '');
      throw new Error(`Gemini API ตอบกลับสถานะ ${response.status} หลังลองซ้ำหลายครั้ง: ${errText.slice(0, 200)}`);
    }

    if (!response.ok) {
      let errMsg = `HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        errMsg = errJson?.error?.message || errMsg;
      } catch {
        // ignore parse failure
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error(`API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึงโมเดล (${errMsg})`);
      }
      throw new Error(`Gemini API เกิดข้อผิดพลาด: ${errMsg}`);
    }

    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const textPart = parts
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('');

    if (!textPart) {
      return [];
    }

    try {
      return parseJsonResponse(textPart);
    } catch (parseErr) {
      if (attempt < maxRetries) {
        const delayMs = 1000 * Math.pow(2, attempt);
        await sleep(delayMs, signal);
        continue;
      }
      throw new Error(`ไม่สามารถแปลงผลลัพธ์ JSON จาก Gemini ได้: ${parseErr.message}`);
    }
  }

  return [];
}
