export type ThemeMode = "system" | "light" | "dark";

export type LogoStyle = "monogram" | "classic" | "neon" | "anime";

export type CloseBehavior = "minimize" | "exit";

export type UiLanguage = "zh-CN" | "en";

export type ShortcutAction = "selectionTranslate" | "inputTranslate" | "screenshotOcr";

export interface ShortcutConfig {
  selectionTranslate: string;
  inputTranslate: string;
  screenshotOcr: string;
}

export type EngineKind = "free_web" | "openai_compatible" | "dictionary";

export interface EngineConfig {
  id: string;
  name: string;
  kind: EngineKind;
  enabled: boolean;
  baseUrl?: string;
  model?: string;
  hasApiKey?: boolean;
  maskedKey?: string;
}

export interface OcrConfig {
  mode: "windows_native" | "vision_llm";
  fallbackToVision: boolean;
  preferredVisionEngineId?: string;
}

export interface AppConfig {
  theme: ThemeMode;
  translucentPanel: boolean;
  logoStyle: LogoStyle;
  closeBehavior: CloseBehavior;
  uiLanguage: UiLanguage;
  shortcuts: ShortcutConfig;
  defaultSourceLang: string;
  defaultTargetLang: string;
  ocr: OcrConfig;
  engines: EngineConfig[];
}

export interface TranslationResult {
  engineId: string;
  engineName: string;
  status: "loading" | "streaming" | "done" | "error";
  text: string;
  error?: string;
  elapsedMs?: number;
}

export interface HistoryEntry {
  id: number;
  sourceText: string;
  sourceLang: string;
  targetLang: string;
  origin: "selection" | "input" | "ocr";
  results: Array<{ engineId: string; engineName: string; text: string }>;
  createdAt: string;
}

export interface DictMeaning {
  partOfSpeech: string;
  definitions: string[];
  example?: string;
}

export interface DictEntry {
  word: string;
  phonetic?: string;
  audioUrl?: string;
  zhExplain?: string;
  meanings: DictMeaning[];
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  downloadUrl?: string;
  notes?: string;
}

export const DEFAULT_CONFIG: AppConfig = {
  theme: "system",
  translucentPanel: false,
  logoStyle: "monogram",
  closeBehavior: "minimize",
  uiLanguage: "zh-CN",
  shortcuts: {
    selectionTranslate: "Alt+D",
    inputTranslate: "Alt+T",
    screenshotOcr: "Alt+S",
  },
  defaultSourceLang: "auto",
  defaultTargetLang: "auto",
  ocr: {
    mode: "windows_native",
    fallbackToVision: true,
    preferredVisionEngineId: "gemini",
  },
  engines: [
    {
      id: "bing",
      name: "Bing 翻译",
      kind: "free_web",
      enabled: true,
    },
    {
      id: "google",
      name: "Google 翻译",
      kind: "free_web",
      enabled: true,
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      kind: "openai_compatible",
      enabled: false,
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      hasApiKey: false,
    },
    {
      id: "openai",
      name: "OpenAI",
      kind: "openai_compatible",
      enabled: false,
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      hasApiKey: false,
    },
    {
      id: "gemini",
      name: "Gemini",
      kind: "openai_compatible",
      enabled: false,
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash",
      hasApiKey: false,
    },
    {
      id: "ollama",
      name: "Ollama (本地)",
      kind: "openai_compatible",
      enabled: false,
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5:7b",
      hasApiKey: false,
    },
    {
      id: "custom",
      name: "自定义模型",
      kind: "openai_compatible",
      enabled: false,
      baseUrl: "https://openrouter.ai/api/v1",
      model: "openai/gpt-4o-mini",
      hasApiKey: false,
    },
    {
      id: "freedict",
      name: "Free Dictionary",
      kind: "dictionary",
      enabled: true,
    },
  ],
};

export const LANGUAGE_OPTIONS = [
  { code: "auto", label: "自动检测" },
  { code: "zh-CN", label: "简体中文" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "es", label: "Español" },
];
