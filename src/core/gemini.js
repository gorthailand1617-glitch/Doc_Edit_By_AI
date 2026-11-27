import { buildModelChain } from './presets.js';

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
      reason:
        typeof item.reason === 'string' && item.reason.trim()
          ? item.reason.trim()
          : 'ปรับปรุงความถูกต้องของภาษา',
      source: 'ai',
    }));
}

async function callSingleModel({
  apiKey,
  model,
  thinkingLevel,
  systemPrompt,
  userPrompt,
  hasFallback,
  signal,
}) {
  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  let includeThinking = Boolean(thinkingLevel);
  // If we have fallback models waiting, fail over quickly on 429/500/503 instead of stalling.
  const maxRetries = hasFallback ? 1 : 3;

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
      const err = new Error(`ไม่สามารถเชื่อมต่อ Gemini API ได้: ${networkErr.message}`);
      err.canFallback = true;
      throw err;
    }

    // Automatic fallback: if API returns 400 while thinkingConfig was sent, strip it and retry immediately
    if (response.status === 400 && includeThinking) {
      includeThinking = false;
      attempt -= 1;
      continue;
    }

    // Invalid API key -> do not fallback to other models
    if (response.status === 401 || response.status === 403) {
      let errMsg = `HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        errMsg = errJson?.error?.message || errMsg;
      } catch {
        // ignore
      }
      const err = new Error(`API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง (${errMsg})`);
      err.canFallback = false;
      throw err;
    }

    // Model not found / unsupported -> fail over immediately to next model
    if (response.status === 404) {
      const err = new Error(`โมเดล ${model} ไม่พร้อมใช้งานสำหรับ API Key นี้ (HTTP 404)`);
      err.canFallback = true;
      err.fallbackReason = 'ไม่พร้อมใช้งาน (404)';
      throw err;
    }

    // Quota exceeded / rate limited / server overloaded
    if ([429, 500, 503].includes(response.status)) {
      const errText = await response.text().catch(() => '');
      const isHardQuotaExhausted =
        response.status === 429 &&
        (/quota|billing|limit:\s*0|exceeded/i.test(errText) && hasFallback);

      if (!isHardQuotaExhausted && attempt < maxRetries) {
        const retryAfterHeader = response.headers.get('Retry-After');
        const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
        const baseDelay = Number.isFinite(retryAfterSec)
          ? Math.min(retryAfterSec * 1000, 8000)
          : 1500 * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * 400);
        await sleep(baseDelay + jitter, signal);
        continue;
      }

      const err = new Error(
        `โมเดล ${model} ตอบกลับสถานะ ${response.status}: ${errText.slice(0, 200)}`
      );
      err.canFallback = true;
      err.fallbackReason = response.status === 429 ? 'โควตาเต็ม (429)' : `เซิร์ฟเวอร์ขัดข้อง (${response.status})`;
      throw err;
    }

    if (!response.ok) {
      let errMsg = `HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        errMsg = errJson?.error?.message || errMsg;
      } catch {
        // ignore
      }
      const err = new Error(`Gemini API (${model}) เกิดข้อผิดพลาด: ${errMsg}`);
      err.canFallback = response.status >= 500 || response.status === 400;
      err.fallbackReason = `ข้อผิดพลาด (${response.status})`;
      throw err;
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
      const err = new Error(`ไม่สามารถแปลงผลลัพธ์ JSON จาก ${model} ได้: ${parseErr.message}`);
      err.canFallback = true;
      err.fallbackReason = 'ผลลัพธ์ JSON ไม่สมบูรณ์';
      throw err;
    }
  }

  return [];
}

/**
 * Call Gemini API (v1beta) directly from browser with:
 * - JSON Schema enforcement
 * - Automatic thinkingConfig fallback on HTTP 400
 * - Exponential Backoff on 429/500/503
 * - Automatic sequential failover across 4 fallback models when quota is exceeded
 *
 * @param {object} params
 * @param {string} params.apiKey
 * @param {string} params.model
 * @param {string} [params.thinkingLevel]
 * @param {string} params.systemPrompt
 * @param {Array<{ id: string, text: string }>} params.paragraphs
 * @param {object} [params.failoverState] Shared mutable state across batches: { chain: string[], currentIndex: number }
 * @param {function} [params.onModelSwitch] Callback ({ fromModel, toModel, reason })
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{ results: Array, usedModel: string }>}
 */
export async function proofreadBatchWithGemini({
  apiKey,
  model = 'gemini-4-neon',
  thinkingLevel = 'medium',
  systemPrompt,
  paragraphs,
  failoverState,
  onModelSwitch,
  signal,
}) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('กรุณากรอก Gemini API Key ก่อนเริ่มการตรวจสอบ');
  }
  if (!paragraphs || paragraphs.length === 0) {
    return { results: [], usedModel: model };
  }

  const state = failoverState || {
    chain: buildModelChain(model),
    currentIndex: 0,
  };

  const userPayload = paragraphs.map((p) => ({ id: p.id, text: p.text }));
  const userPrompt = `กรุณาตรวจพิสูจน์อักษรย่อหน้าต่อไปนี้ และส่งคืนเฉพาะรายการที่ต้องแก้ไขเป็น JSON Array:\n\n${JSON.stringify(userPayload, null, 2)}`;

  let lastError = null;

  while (state.currentIndex < state.chain.length) {
    const idx = state.currentIndex;
    const currentModel = state.chain[idx];
    const hasFallback = idx + 1 < state.chain.length;

    try {
      const results = await callSingleModel({
        apiKey,
        model: currentModel,
        thinkingLevel,
        systemPrompt,
        userPrompt,
        hasFallback,
        signal,
      });
      return { results, usedModel: currentModel };
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      lastError = err;

      if (!err.canFallback || !hasFallback) {
        throw err;
      }

      // Advance shared failover index so concurrent/subsequent batches switch immediately
      if (state.currentIndex === idx) {
        state.currentIndex = idx + 1;
        const nextModel = state.chain[state.currentIndex];
        if (typeof onModelSwitch === 'function') {
          onModelSwitch({
            fromModel: currentModel,
            toModel: nextModel,
            reason: err.fallbackReason || 'โควตาหมด/ไม่พร้อมใช้งาน',
          });
        }
      }
    }
  }

  throw (
    lastError ||
    new Error(
      `โมเดลหลักและโมเดลสำรองทั้ง ${state.chain.length} ตัวไม่สามารถใช้งานได้ (โควตาเต็มทั้งหมด) กรุณาตรวจสอบโควตาใน Google AI Studio`
    )
  );
}
