import { useEffect, useState } from 'react';
import {
  DEFAULT_STRUCTURE_OPTIONS,
  GEMINI_MODELS,
  LAYOUT_PROFILES,
  PRESETS,
  THINKING_LEVELS,
  TONE_STYLES,
} from '../core/presets.js';

const PREFS_STORAGE_KEY = 'thai_docx_proofreader_prefs_v2';
const LEGACY_SETTINGS_KEY = 'thai_docx_proofreader_settings_v1';
const SESSION_KEYS_STORAGE_KEY = 'thai_docx_proofreader_session_keys_v1';

const VALID_GEMINI_MODEL_IDS = new Set(GEMINI_MODELS.map((m) => m.id));
const VALID_PRESETS = new Set(Object.keys(PRESETS));
const VALID_TONES = new Set(Object.keys(TONE_STYLES));
const VALID_THINKING = new Set(THINKING_LEVELS.map((t) => t.id));
const VALID_LAYOUTS = new Set(Object.keys(LAYOUT_PROFILES));

const DEFAULT_PREFS = {
  analysisMode: 'token_saver', // 'token_saver' | 'full_ai' | 'local_only'
  preferFreeOpenRouter: true,
  preset: 'official',
  toneStyle: 'human',
  mode: 'trackChanges',
  model: 'gemini-4-neon',
  thinkingLevel: 'medium',
  glossary: '',
  enableRuleEngine: true,
  enableConsistencyCheck: true,
  rememberKeysInSession: false,
  structureOptions: { ...DEFAULT_STRUCTURE_OPTIONS },
};

function sanitizePrefs(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return DEFAULT_PREFS;
  }

  const rawStruct =
    rawObj.structureOptions && typeof rawObj.structureOptions === 'object'
      ? rawObj.structureOptions
      : {};

  return {
    analysisMode:
      rawObj.analysisMode === 'local_only' ||
      rawObj.analysisMode === 'full_ai' ||
      rawObj.analysisMode === 'token_saver'
        ? rawObj.analysisMode
        : DEFAULT_PREFS.analysisMode,
    preferFreeOpenRouter:
      typeof rawObj.preferFreeOpenRouter === 'boolean' ? rawObj.preferFreeOpenRouter : true,
    preset: typeof rawObj.preset === 'string' && VALID_PRESETS.has(rawObj.preset) ? rawObj.preset : DEFAULT_PREFS.preset,
    toneStyle: typeof rawObj.toneStyle === 'string' && VALID_TONES.has(rawObj.toneStyle) ? rawObj.toneStyle : DEFAULT_PREFS.toneStyle,
    mode: rawObj.mode === 'highlight' ? 'highlight' : 'trackChanges',
    model: typeof rawObj.model === 'string' && VALID_GEMINI_MODEL_IDS.has(rawObj.model) ? rawObj.model : DEFAULT_PREFS.model,
    thinkingLevel: typeof rawObj.thinkingLevel === 'string' && VALID_THINKING.has(rawObj.thinkingLevel) ? rawObj.thinkingLevel : DEFAULT_PREFS.thinkingLevel,
    glossary: typeof rawObj.glossary === 'string' ? rawObj.glossary.slice(0, 10000) : '',
    enableRuleEngine: typeof rawObj.enableRuleEngine === 'boolean' ? rawObj.enableRuleEngine : true,
    enableConsistencyCheck:
      typeof rawObj.enableConsistencyCheck === 'boolean' ? rawObj.enableConsistencyCheck : true,
    rememberKeysInSession:
      typeof rawObj.rememberKeysInSession === 'boolean' ? rawObj.rememberKeysInSession : false,
    structureOptions: {
      coalesceRuns:
        typeof rawStruct.coalesceRuns === 'boolean'
          ? rawStruct.coalesceRuns
          : DEFAULT_STRUCTURE_OPTIONS.coalesceRuns,
      fixThaiWordWrap:
        typeof rawStruct.fixThaiWordWrap === 'boolean'
          ? rawStruct.fixThaiWordWrap
          : DEFAULT_STRUCTURE_OPTIONS.fixThaiWordWrap,
      injectSmartZwsp:
        typeof rawStruct.injectSmartZwsp === 'boolean'
          ? rawStruct.injectSmartZwsp
          : DEFAULT_STRUCTURE_OPTIONS.injectSmartZwsp,
      applyThaiDistribute:
        typeof rawStruct.applyThaiDistribute === 'boolean'
          ? rawStruct.applyThaiDistribute
          : DEFAULT_STRUCTURE_OPTIONS.applyThaiDistribute,
      fixJustifyGaps:
        typeof rawStruct.fixJustifyGaps === 'boolean'
          ? rawStruct.fixJustifyGaps
          : DEFAULT_STRUCTURE_OPTIONS.fixJustifyGaps,
      stripThaiInnerSpaces:
        typeof rawStruct.stripThaiInnerSpaces === 'boolean'
          ? rawStruct.stripThaiInnerSpaces
          : DEFAULT_STRUCTURE_OPTIONS.stripThaiInnerSpaces,
      protectHeadingsAndTables:
        typeof rawStruct.protectHeadingsAndTables === 'boolean'
          ? rawStruct.protectHeadingsAndTables
          : DEFAULT_STRUCTURE_OPTIONS.protectHeadingsAndTables,
      promotePseudoHeadings:
        typeof rawStruct.promotePseudoHeadings === 'boolean'
          ? rawStruct.promotePseudoHeadings
          : DEFAULT_STRUCTURE_OPTIONS.promotePseudoHeadings,
      alignTabColumns:
        typeof rawStruct.alignTabColumns === 'boolean'
          ? rawStruct.alignTabColumns
          : DEFAULT_STRUCTURE_OPTIONS.alignTabColumns,
      layoutProfile:
        typeof rawStruct.layoutProfile === 'string' && VALID_LAYOUTS.has(rawStruct.layoutProfile)
          ? rawStruct.layoutProfile
          : DEFAULT_STRUCTURE_OPTIONS.layoutProfile,
    },
  };
}

function loadInitialPrefsAndKeys() {
  // Purge any legacy plaintext API keys from localStorage immediately
  try {
    localStorage.removeItem(LEGACY_SETTINGS_KEY);
  } catch {
    // ignore
  }

  let prefs = DEFAULT_PREFS;
  try {
    const rawPrefs = localStorage.getItem(PREFS_STORAGE_KEY);
    if (rawPrefs) {
      prefs = sanitizePrefs(JSON.parse(rawPrefs));
    }
  } catch {
    prefs = DEFAULT_PREFS;
  }

  let keys = { apiKey: '', openRouterApiKey: '' };
  if (prefs.rememberKeysInSession) {
    try {
      const rawSession = sessionStorage.getItem(SESSION_KEYS_STORAGE_KEY);
      if (rawSession) {
        const parsed = JSON.parse(rawSession);
        keys = {
          apiKey: typeof parsed?.apiKey === 'string' ? parsed.apiKey : '',
          openRouterApiKey:
            typeof parsed?.openRouterApiKey === 'string' ? parsed.openRouterApiKey : '',
        };
      }
    } catch {
      keys = { apiKey: '', openRouterApiKey: '' };
    }
  }

  return { prefs, keys };
}

export function useSettings() {
  const [initialState] = useState(loadInitialPrefsAndKeys);
  const [prefs, setPrefs] = useState(initialState.prefs);
  const [keys, setKeys] = useState(initialState.keys);

  // Persist non-secret preferences to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  // Persist keys ONLY to sessionStorage if user explicitly opted in
  useEffect(() => {
    try {
      if (prefs.rememberKeysInSession) {
        sessionStorage.setItem(SESSION_KEYS_STORAGE_KEY, JSON.stringify(keys));
      } else {
        sessionStorage.removeItem(SESSION_KEYS_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [keys, prefs.rememberKeysInSession]);

  const updateSetting = (key, value) => {
    if (key === 'apiKey' || key === 'openRouterApiKey') {
      setKeys((prev) => ({ ...prev, [key]: typeof value === 'string' ? value : '' }));
      return;
    }
    setPrefs((prev) => ({ ...prev, [key]: value }));
  };

  const updateStructureOption = (key, value) => {
    setPrefs((prev) => ({
      ...prev,
      structureOptions: {
        ...prev.structureOptions,
        [key]: value,
      },
    }));
  };

  const clearApiKeys = () => {
    setKeys({ apiKey: '', openRouterApiKey: '' });
    try {
      sessionStorage.removeItem(SESSION_KEYS_STORAGE_KEY);
      localStorage.removeItem(LEGACY_SETTINGS_KEY);
    } catch {
      // ignore
    }
  };

  const settings = {
    ...prefs,
    apiKey: keys.apiKey,
    openRouterApiKey: keys.openRouterApiKey,
  };

  return {
    settings,
    updateSetting,
    updateStructureOption,
    clearApiKeys,
  };
}
