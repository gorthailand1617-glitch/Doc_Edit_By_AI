import { buildModelChain } from './presets.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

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

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const startIdx = cleaned.indexOf('[');
    const endIdx = cleaned.lastIndexOf(']');
    if (startIdx !== -1 && endIdx > startIdx) {
      parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
    } else {
      throw new Error('INVALID_JSON_ARRAY');
    }
  }

  if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
    const firstArrayVal = Object.values(parsed).find((v) => Array.isArray(v));
    if (firstArrayVal) {
      parsed = firstArrayVal;
    }
  }

  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.original === 'string' &&
        typeof item.replacement === 'string' &&
        item.original.length > 0 &&
        item.original.length <= 1000 &&
        item.replacement.length <= Math.max(item.original.length * 4 + 200, 500) &&
        item.original !== item.replacement
    )
    .map((item) => ({
      id: item.id.trim(),
      original: item.original,
      replacement: item.replacement,
      category: VALID_CATEGORIES.has(item.category) ? item.category : 'spelling',
      reason:
        typeof item.reason === 'string' && item.reason.trim()
          ? item.reason.trim().slice(0, 400)
          : 'ปรับปรุงความถูกต้องของภาษา',
      source: 'ai',
    }));
}

function mapGeminiHttpError(status) {
  if (status === 401 || status === 403) {
    return 'Gemini API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึงบริการ';
  }
  if (status === 404) {
    return 'ไม่พบโมเดล Gemini ที่เลือกหรือไม่พร้อมใช้งานสำหรับ API Key นี้';
  }
  if (status === 429) {
    return 'โควตาการใช้งาน Gemini API เต็มชั่วคราว (HTTP 429)';
  }
  if (status >= 500) {
    return `เซิร์ฟเวอร์ Gemini API ขัดข้องชั่วคราว (HTTP ${status})`;
  }
  return `คำขอไปยัง Gemini API ไม่สำเร็จ (HTTP ${status})`;
}

function mapOpenRouterHttpError(status) {
  if (status === 401 || status === 403) {
    return 'OpenRouter API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง';
  }
  if (status === 402) {
    return 'เครดิต OpenRouter ไม่เพียงพอ (HTTP 402)';
  }
  if (status === 404) {
    return 'ไม่พบโมเดลที่เลือกบน OpenRouter (HTTP 404)';
  }
  if (status === 429) {
    return 'โควตาการใช้งาน OpenRouter เต็มชั่วคราว (HTTP 429)';
  }
  if (status >= 500) {
    return `เซิร์ฟเวอร์ OpenRouter ขัดข้องชั่วคราว (HTTP ${status})`;
  }
  return `คำขอไปยัง OpenRouter ไม่สำเร็จ (HTTP ${status})`;
}

async function callSingleGeminiModel({
  apiKey,
  model,
  thinkingLevel,
  systemPrompt,
  userPrompt,
  hasFallback,
  failoverState,
  chainIndex,
  signal,
}) {
  // Pass API key via request header instead of URL query string
  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

  let includeThinking = Boolean(thinkingLevel);
  const maxRetries = hasFallback ? 1 : 3;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (failoverState && failoverState.currentIndex !== chainIndex) {
      const staleErr = new Error('สลับไปใช้โมเดลสำรองแล้ว');
      staleErr.canFallback = true;
      throw staleErr;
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
          'x-goog-api-key': apiKey.trim(),
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (networkErr) {
      if (networkErr.name === 'AbortError') throw networkErr;
      if (attempt < maxRetries && (!failoverState || failoverState.currentIndex === chainIndex)) {
        const delayMs = 1500 * Math.pow(2, attempt) + Math.floor(Math.random() * 400);
        await sleep(delayMs, signal);
        continue;
      }
      const err = new Error('ไม่สามารถเชื่อมต่อบริการ Gemini API ได้ กรุณาตรวจสอบเครือข่าย');
      err.canFallback = true;
      err.fallbackReason = 'เชื่อมต่อไม่สำเร็จ';
      throw err;
    }

    if (response.status === 400 && includeThinking) {
      includeThinking = false;
      attempt -= 1;
      continue;
    }

    if (response.status === 401 || response.status === 403) {
      const err = new Error(mapGeminiHttpError(response.status));
      err.canFallback = true;
      err.skipSameProvider = true;
      err.fallbackReason = 'Gemini Key ไม่มีสิทธิ์';
      throw err;
    }

    if (response.status === 404) {
      const err = new Error(mapGeminiHttpError(404));
      err.canFallback = true;
      err.fallbackReason = 'ไม่พร้อมใช้งาน (404)';
      throw err;
    }

    if ([429, 500, 503].includes(response.status)) {
      const errText = await response.text().catch(() => '');
      const isHardQuotaExhausted =
        response.status === 429 &&
        /quota|billing|limit:\s*0|exceeded/i.test(errText) &&
        hasFallback;

      if (
        !isHardQuotaExhausted &&
        attempt < maxRetries &&
        (!failoverState || failoverState.currentIndex === chainIndex)
      ) {
        const retryAfterHeader = response.headers.get('Retry-After');
        const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
        const baseDelay = Number.isFinite(retryAfterSec)
          ? Math.min(retryAfterSec * 1000, 8000)
          : 1500 * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * 400);
        await sleep(baseDelay + jitter, signal);
        continue;
      }

      const err = new Error(mapGeminiHttpError(response.status));
      err.canFallback = true;
      err.fallbackReason =
        response.status === 429 ? 'โควตาเต็ม (429)' : `เซิร์ฟเวอร์ขัดข้อง (${response.status})`;
      throw err;
    }

    if (!response.ok) {
      const err = new Error(mapGeminiHttpError(response.status));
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

    if (!textPart) return [];

    try {
      return parseJsonResponse(textPart);
    } catch {
      if (attempt < maxRetries && (!failoverState || failoverState.currentIndex === chainIndex)) {
        await sleep(1000 * Math.pow(2, attempt), signal);
        continue;
      }
      const err = new Error(`โมเดล ${model} ส่งผลลัพธ์ JSON ไม่สมบูรณ์`);
      err.canFallback = true;
      err.fallbackReason = 'ผลลัพธ์ JSON ไม่สมบูรณ์';
      throw err;
    }
  }

  return [];
}

async function callSingleOpenRouterModel({
  openRouterApiKey,
  model,
  systemPrompt,
  userPrompt,
  hasFallback,
  failoverState,
  chainIndex,
  signal,
}) {
  const maxRetries = hasFallback ? 1 : 2;
  const headers = {
    Authorization: `Bearer ${openRouterApiKey.trim()}`,
    'Content-Type': 'application/json',
    'X-Title': 'Thai Docx Proofreader Pro',
  };
  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('https://')) {
    headers['HTTP-Referer'] = window.location.origin;
  }

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (failoverState && failoverState.currentIndex !== chainIndex) {
      const staleErr = new Error('สลับไปใช้โมเดลสำรองแล้ว');
      staleErr.canFallback = true;
      throw staleErr;
    }

    let response;
    try {
      response = await fetch(OPENROUTER_API_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          temperature: 0.1,
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: `${userPrompt}\n\nสำคัญ: ตอบกลับเป็น JSON Array เท่านั้น เช่น [{"id":"p0","original":"...","replacement":"...","category":"spelling","reason":"..."}] ห้ามมีคำอธิบายหรือข้อความอื่นนอกเหนือจาก JSON Array`,
            },
          ],
        }),
        signal,
      });
    } catch (networkErr) {
      if (networkErr.name === 'AbortError') throw networkErr;
      if (attempt < maxRetries && (!failoverState || failoverState.currentIndex === chainIndex)) {
        await sleep(1500 * Math.pow(2, attempt), signal);
        continue;
      }
      const err = new Error('ไม่สามารถเชื่อมต่อบริการ OpenRouter ได้ กรุณาตรวจสอบเครือข่าย');
      err.canFallback = true;
      err.fallbackReason = 'เชื่อมต่อไม่สำเร็จ';
      throw err;
    }

    if (response.status === 401 || response.status === 403) {
      const err = new Error(mapOpenRouterHttpError(response.status));
      err.canFallback = false;
      throw err;
    }

    if ([402, 404, 429, 500, 502, 503].includes(response.status)) {
      const isHardFail =
        [402, 404].includes(response.status) || (response.status === 429 && hasFallback);
      if (
        !isHardFail &&
        attempt < maxRetries &&
        (!failoverState || failoverState.currentIndex === chainIndex)
      ) {
        await sleep(1500 * Math.pow(2, attempt), signal);
        continue;
      }
      const reasonMap = {
        402: 'เครดิตไม่พอ (402)',
        404: 'ไม่พบโมเดล (404)',
        429: 'โควตาเต็ม (429)',
      };
      const err = new Error(mapOpenRouterHttpError(response.status));
      err.canFallback = true;
      err.fallbackReason = reasonMap[response.status] || `ขัดข้อง (${response.status})`;
      throw err;
    }

    if (!response.ok) {
      const err = new Error(mapOpenRouterHttpError(response.status));
      err.canFallback = true;
      err.fallbackReason = `ข้อผิดพลาด (${response.status})`;
      throw err;
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content || '';
    if (!content) return [];

    try {
      return parseJsonResponse(content);
    } catch {
      if (attempt < maxRetries && (!failoverState || failoverState.currentIndex === chainIndex)) {
        await sleep(1000 * Math.pow(2, attempt), signal);
        continue;
      }
      const err = new Error(`โมเดล ${model} ส่งผลลัพธ์ JSON ไม่สมบูรณ์`);
      err.canFallback = true;
      err.fallbackReason = 'ผลลัพธ์ JSON ไม่สมบูรณ์';
      throw err;
    }
  }

  return [];
}

/**
 * Call Gemini API (v1beta) with automatic failover across Gemini 4 -> Gemini 3.x
 * and optional OpenRouter cross-provider Thai models.
 */
export async function proofreadBatchWithGemini({
  apiKey,
  openRouterApiKey = '',
  model = 'gemini-4-neon',
  thinkingLevel = 'medium',
  systemPrompt,
  paragraphs,
  failoverState,
  onModelSwitch,
  signal,
}) {
  const hasGeminiKey = Boolean(apiKey && apiKey.trim());
  const hasOpenRouterKey = Boolean(openRouterApiKey && openRouterApiKey.trim());

  if (!hasGeminiKey && !hasOpenRouterKey) {
    throw new Error('กรุณากรอก Gemini API Key หรือ OpenRouter API Key อย่างน้อย 1 รายการ');
  }
  if (!paragraphs || paragraphs.length === 0) {
    return { results: [], usedModel: model, usedProvider: 'gemini' };
  }

  const state = failoverState || {
    chain: buildModelChain(model, { hasGeminiKey, hasOpenRouterKey }),
    currentIndex: 0,
  };

  const userPayload = paragraphs.map((p) => {
    const item = { id: p.id, text: p.text };
    if (p.sectionPath) item.section = p.sectionPath;
    if (p.prevContext) item.prevContext = p.prevContext;
    return item;
  });

  const userPrompt = `กรุณาตรวจพิสูจน์อักษรเฉพาะข้อความในฟิลด์ "text" ของแต่ละย่อหน้าด้านล่าง (ฟิลด์ "section" และ "prevContext" ใช้เพื่อเข้าใจบริบทเท่านั้น ห้ามส่งคืน) และตอบกลับเป็น JSON Array:\n\n<document_paragraphs>\n${JSON.stringify(userPayload, null, 2)}\n</document_paragraphs>`;

  let lastError = null;

  while (state.currentIndex < state.chain.length) {
    const idx = state.currentIndex;
    const entry = state.chain[idx];
    const hasFallback = idx + 1 < state.chain.length;

    try {
      const results =
        entry.provider === 'openrouter'
          ? await callSingleOpenRouterModel({
              openRouterApiKey,
              model: entry.model,
              systemPrompt,
              userPrompt,
              hasFallback,
              failoverState: state,
              chainIndex: idx,
              signal,
            })
          : await callSingleGeminiModel({
              apiKey,
              model: entry.model,
              thinkingLevel,
              systemPrompt,
              userPrompt,
              hasFallback,
              failoverState: state,
              chainIndex: idx,
              signal,
            });

      return {
        results: results.map((item) => ({
          ...item,
          provider: entry.provider,
          modelUsed: entry.model,
        })),
        usedModel: entry.model,
        usedProvider: entry.provider,
      };
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      lastError = err;

      if (!err.canFallback || !hasFallback) {
        throw err;
      }

      if (state.currentIndex === idx) {
        let nextIdx = idx + 1;
        if (err.skipSameProvider) {
          while (nextIdx < state.chain.length && state.chain[nextIdx].provider === entry.provider) {
            nextIdx += 1;
          }
        }

        if (nextIdx >= state.chain.length) {
          throw err;
        }

        state.currentIndex = nextIdx;
        const nextEntry = state.chain[nextIdx];
        if (typeof onModelSwitch === 'function') {
          onModelSwitch({
            fromModel: entry.model,
            toModel: nextEntry.model,
            reason: err.fallbackReason || 'โควตาหมด/ไม่พร้อมใช้งาน',
          });
        }
      }
    }
  }

  throw (
    lastError ||
    new Error(
      `โมเดลหลักและโมเดลสำรองทั้งหมด (${state.chain.length} ตัว) ไม่สามารถใช้งานได้ กรุณาตรวจสอบโควตาหรือ API Key`
    )
  );
}
