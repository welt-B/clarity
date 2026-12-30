import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownLeft,
  Languages,
  Loader2,
  Pin,
  RotateCw,
  ScanText,
  Settings,
  Volume2,
  X,
} from "lucide-react";
import { LANGUAGE_OPTIONS, type DictEntry, type TranslationResult } from "../../types";
import { useAppStore } from "../../stores/appStore";
import { getEngineDisplayName, getMessages } from "../../i18n";
import { ClarityLogo } from "../../components/ClarityLogo";
import {
  hidePopupWindow,
  isTauriEnv,
  lookupDictionary,
  openSettingsWindow,
  retryOcrWithVision,
  saveHistoryEntry,
  setPopupPinned,
  translateText,
  triggerScreenshotFlow,
} from "../../lib/tauri";

interface TranslationEventPayload {
  requestId: string;
  engineId: string;
  engineName: string;
  status: "loading" | "streaming" | "done" | "error";
  text: string;
  error?: string;
  elapsedMs?: number;
}

interface OcrPopupPayload {
  text: string;
  fromScreenshot: boolean;
  error?: string;
}

export function PopupWindow() {
  const { config, pinned, setPinned } = useAppStore();
  const t = getMessages(config.uiLanguage).popup;
  const [sourceText, setSourceText] = useState("");
  const [sourceLang, setSourceLang] = useState(config.defaultSourceLang);
  const [targetLang, setTargetLang] = useState(config.defaultTargetLang);
  const [results, setResults] = useState<TranslationResult[]>([]);
  const [dictEntry, setDictEntry] = useState<DictEntry | null>(null);
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [fromScreenshot, setFromScreenshot] = useState(false);
  const [ocrNotice, setOcrNotice] = useState<string | null>(null);
  const [visionLoading, setVisionLoading] = useState(false);
  const activeRequestRef = useRef<string>("");
  const currentMetaRef = useRef<{
    text: string;
    sourceLang: string;
    targetLang: string;
    origin: "selection" | "input" | "ocr";
    saved: boolean;
  }>({
    text: "",
    sourceLang: "auto",
    targetLang: "auto",
    origin: "input",
    saved: false,
  });
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const clearPopupState = useCallback(() => {
    activeRequestRef.current = "";
    currentMetaRef.current = {
      text: "",
      sourceLang: config.defaultSourceLang,
      targetLang: config.defaultTargetLang,
      origin: "input",
      saved: false,
    };
    setSourceText("");
    setResults([]);
    setDictEntry(null);
    setFromScreenshot(false);
    setOcrNotice(null);
    setVisionLoading(false);
  }, [config.defaultSourceLang, config.defaultTargetLang]);

  const speakText = useCallback((text: string, audioUrl?: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (audioUrl) {
      const audio = new Audio(audioUrl);
      audio.play().catch(() => {
        if ("speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(trimmed);
          window.speechSynthesis.speak(utter);
        }
      });
      return;
    }

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(trimmed);
      window.speechSynthesis.speak(utter);
    }
  }, []);

  const runTranslate = useCallback(
    async (
      text: string,
      sLang = sourceLang,
      tLang = targetLang,
      origin: "selection" | "input" | "ocr" = "input"
    ) => {
      const trimmed = text.trim();
      if (!trimmed) {
        setResults([]);
        setDictEntry(null);
        return;
      }

      const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      activeRequestRef.current = requestId;
      currentMetaRef.current = {
        text: trimmed,
        sourceLang: sLang,
        targetLang: tLang,
        origin,
        saved: false,
      };
      setDictEntry(null);

      const enabledEngines = config.engines.filter(
        (e) => e.enabled && e.kind !== "dictionary"
      );

      setResults(
        enabledEngines.map((e) => ({
          engineId: e.id,
          engineName: e.name,
          status: "loading",
          text: "",
        }))
      );

      if (!isTauriEnv()) {
        return;
      }

      // 并发查询词典（仅英文单词时后端会真正发起请求）
      const dictEnabled = config.engines.some(
        (e) => e.id === "freedict" && e.enabled
      );
      if (dictEnabled) {
        void lookupDictionary(trimmed)
          .then((entry) => {
            if (activeRequestRef.current === requestId && entry) {
              setDictEntry(entry);
            }
          })
          .catch(() => {});
      }

      await translateText({
        requestId,
        text: trimmed,
        sourceLang: sLang,
        targetLang: tLang,
      });
    },
    [config.engines, sourceLang, targetLang]
  );

  // 全部引擎完成后自动写入 SQLite 历史记录
  useEffect(() => {
    if (!isTauriEnv() || results.length === 0 || currentMetaRef.current.saved) {
      return;
    }
    const allFinished = results.every(
      (r) => r.status === "done" || r.status === "error"
    );
    if (!allFinished) return;

    const valid = results
      .filter((r) => r.status === "done" && r.text.trim())
      .map((r) => ({
        engineId: r.engineId,
        engineName: r.engineName,
        text: r.text,
      }));
    if (valid.length === 0) return;

    currentMetaRef.current.saved = true;
    void saveHistoryEntry({
      sourceText: currentMetaRef.current.text,
      sourceLang: currentMetaRef.current.sourceLang,
      targetLang: currentMetaRef.current.targetLang,
      origin: currentMetaRef.current.origin,
      results: valid,
    });
  }, [results]);

  // 监听后端流式翻译结果、全局划词唤醒、截图 OCR 与聚焦事件
  useEffect(() => {
    if (!isTauriEnv()) return;

    const unlistenPromises = [
      listen<TranslationEventPayload>("translation-event", (event) => {
        const p = event.payload;
        if (p.requestId !== activeRequestRef.current) return;

        setResults((prev) => {
          const idx = prev.findIndex((item) => item.engineId === p.engineId);
          const nextItem: TranslationResult = {
            engineId: p.engineId,
            engineName: p.engineName,
            status: p.status,
            text: p.text,
            error: p.error,
            elapsedMs: p.elapsedMs,
          };
          if (idx === -1) return [...prev, nextItem];
          const copy = [...prev];
          copy[idx] = nextItem;
          return copy;
        });
      }),
      listen<string>("popup-source-text", (event) => {
        const incoming = event.payload;
        setFromScreenshot(false);
        setOcrNotice(null);
        setSourceText(incoming);
        void runTranslate(incoming, sourceLang, targetLang, "selection");
      }),
      listen<OcrPopupPayload>("popup-ocr-text", (event) => {
        const p = event.payload;
        setFromScreenshot(p.fromScreenshot);
        setOcrNotice(p.error ?? null);
        setSourceText(p.text);
        if (p.text.trim()) {
          void runTranslate(p.text, sourceLang, targetLang, "ocr");
        } else {
          setResults([]);
          setDictEntry(null);
        }
      }),
      listen("popup-focus-input", () => {
        textareaRef.current?.focus();
      }),
      listen("popup-cleared", () => {
        clearPopupState();
      }),
    ];

    return () => {
      for (const p of unlistenPromises) {
        void p.then((fn) => fn());
      }
    };
  }, [runTranslate, sourceLang, targetLang, clearPopupState]);

  // Esc 隐藏弹窗并清空内容
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        clearPopupState();
        void hidePopupWindow();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearPopupState]);

  const togglePin = async () => {
    const next = !pinned;
    setPinned(next);
    await setPopupPinned(next);
  };

  const handleSwapLang = () => {
    if (sourceLang === "auto" && targetLang === "auto") return;
    const nextS = targetLang;
    const nextT = sourceLang;
    setSourceLang(nextS);
    setTargetLang(nextT);
    if (sourceText.trim()) {
      void runTranslate(sourceText, nextS, nextT, currentMetaRef.current.origin);
    }
  };

  const handleVisionRetry = async () => {
    setVisionLoading(true);
    setOcrNotice(null);
    try {
      const text = await retryOcrWithVision();
      setSourceText(text);
      void runTranslate(text, sourceLang, targetLang, "ocr");
    } catch (err) {
      setOcrNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setVisionLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="glass-panel flex h-full w-full flex-col overflow-hidden rounded-2xl border border-line shadow-2xl">
      {/* 顶部栏（Tauri 原生拖拽） */}
      <header
        data-tauri-drag-region
        className="flex cursor-move select-none items-center justify-between border-b border-line px-3.5 py-2.5"
      >
        <div className="pointer-events-none flex items-center gap-2">
          <ClarityLogo style={config.logoStyle} size={22} />
          <span className="text-xs font-semibold tracking-tight text-ink">
            Clarity
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            title={`${t.screenshotTip} (${config.shortcuts.screenshotOcr || t.unset})`}
            onClick={() => void triggerScreenshotFlow()}
            className="rounded-md p-1.5 text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <ScanText className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t.openSettings}
            onClick={() => void openSettingsWindow()}
            className="rounded-md p-1.5 text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={pinned ? t.unpin : t.pin}
            onClick={() => void togglePin()}
            className={`rounded-md p-1.5 transition-colors ${
              pinned
                ? "bg-accent-soft text-accent"
                : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t.hide}
            onClick={() => {
              clearPopupState();
              void hidePopupWindow();
            }}
            className="rounded-md p-1.5 text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* 原文输入区 */}
      <div className="border-b border-line px-3.5 py-3">
        <textarea
          ref={textareaRef}
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void runTranslate(sourceText, sourceLang, targetLang, "input");
            }
          }}
          placeholder={t.placeholder}
          rows={3}
          className="w-full resize-none bg-transparent text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none"
        />

        {ocrNotice && (
          <div className="mt-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-600 dark:text-amber-400">
            {ocrNotice}
          </div>
        )}

        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <select
              value={sourceLang}
              onChange={(e) => setSourceLang(e.target.value)}
              className="rounded-md border border-line bg-surface-subtle px-2 py-1 text-xs text-ink-secondary focus:border-accent focus:outline-none"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.code === "auto" ? t.autoDetect : lang.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleSwapLang}
              title={t.swapLang}
              className="rounded-md p-1 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>

            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="rounded-md border border-line bg-surface-subtle px-2 py-1 text-xs text-ink-secondary focus:border-accent focus:outline-none"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.code === "auto" ? t.autoPair : lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {fromScreenshot && config.ocr.fallbackToVision && (
              <button
                type="button"
                disabled={visionLoading}
                onClick={() => void handleVisionRetry()}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-line bg-surface-subtle px-2 py-1 text-[11px] text-ink-secondary transition-colors hover:border-accent/40 hover:text-ink disabled:opacity-50"
              >
                {visionLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ScanText className="h-3 w-3" />
                )}
                <span>{t.visionRetry}</span>
              </button>
            )}
            <button
              type="button"
              title={t.speak}
              disabled={!sourceText.trim()}
              onClick={() => speakText(sourceText, dictEntry?.audioUrl)}
              className="shrink-0 rounded-md p-1.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink disabled:opacity-40"
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                void runTranslate(sourceText, sourceLang, targetLang, "input")
              }
              disabled={!sourceText.trim()}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-40"
            >
              <span>{t.translate}</span>
              <CornerDownLeft className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* 结果展示区 */}
      {results.length === 0 && !dictEntry ? (
        <main className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-ink-muted">
            <Languages className="h-5 w-5" />
          </div>
          <p className="mt-3 text-xs font-medium text-ink-secondary">
            {t.emptyTitle}
          </p>
          <p className="mt-1 text-[11px] text-ink-muted">
            {t.selectionShort}: {config.shortcuts.selectionTranslate || t.unset} ·{" "}
            {t.ocrShort}: {config.shortcuts.screenshotOcr || t.unset}
          </p>
        </main>
      ) : (
        <main className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
          {/* 词典卡片 */}
          {dictEntry && (
            <section className="glass-card overflow-hidden rounded-xl">
              <div className="flex items-center justify-between px-3 py-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-3.5 w-3.5 text-accent" />
                  <span className="text-xs font-semibold text-ink">
                    {dictEntry.word}
                  </span>
                  {dictEntry.phonetic && (
                    <span className="font-mono text-[11px] text-ink-muted">
                      {dictEntry.phonetic}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => speakText(dictEntry.word, dictEntry.audioUrl)}
                  title={t.playAudio}
                  className="rounded-md p-1 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-2 border-t border-line px-3 py-2.5 text-xs leading-relaxed">
                {dictEntry.zhExplain && (
                  <div className="rounded-lg bg-accent-soft/60 px-2.5 py-2 text-xs font-medium leading-relaxed text-ink">
                    {dictEntry.zhExplain}
                  </div>
                )}
                {dictEntry.meanings.map((m, idx) => (
                  <div key={`${m.partOfSpeech}-${idx}`}>
                    <span className="mr-1.5 rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-medium text-accent">
                      {m.partOfSpeech}
                    </span>
                    <span className="text-ink">
                      {m.definitions.join("；")}
                    </span>
                    {m.example && (
                      <p className="mt-0.5 pl-1 text-[11px] italic text-ink-muted">
                        “{m.example}”
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 多引擎翻译结果卡片 */}
          {results.map((result) => {
            const expanded = expandedMap[result.engineId] ?? true;
            const copied = copiedId === result.engineId;

            return (
              <section
                key={result.engineId}
                className="glass-card overflow-hidden rounded-xl transition-colors"
              >
                <div className="flex items-center justify-between px-3 py-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedMap((prev) => ({
                        ...prev,
                        [result.engineId]: !expanded,
                      }))
                    }
                    className="flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
                  >
                    {expanded ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {getEngineDisplayName(
                        { id: result.engineId, name: result.engineName },
                        config.uiLanguage
                      )}
                    </span>
                    {(result.status === "loading" ||
                      result.status === "streaming") && (
                      <Loader2 className="h-3 w-3 animate-spin text-accent" />
                    )}
                    {result.elapsedMs !== undefined &&
                      result.status === "done" && (
                        <span className="font-mono text-[10px] text-ink-muted">
                          {result.elapsedMs}ms
                        </span>
                      )}
                  </button>

                  <div className="flex items-center gap-1">
                    {result.status === "error" && (
                      <button
                        type="button"
                        onClick={() =>
                          void runTranslate(
                            sourceText,
                            sourceLang,
                            targetLang,
                            currentMetaRef.current.origin
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-ink-muted hover:bg-surface-subtle hover:text-ink"
                      >
                        <RotateCw className="h-3 w-3" />
                        <span>{t.retry}</span>
                      </button>
                    )}
                    {result.text && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(result.engineId, result.text)
                        }
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-500" />
                            <span className="text-emerald-500">{t.copied}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>{t.copy}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-line px-3 py-2.5 text-sm leading-relaxed text-ink">
                    {result.status === "error" ? (
                      <span className="text-xs text-red-500">
                        {result.error ?? t.failed}
                      </span>
                    ) : result.text ? (
                      <span className="whitespace-pre-wrap">{result.text}</span>
                    ) : (
                      <span className="text-xs text-ink-muted">{t.translating}</span>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </main>
      )}
    </div>
  );
}
