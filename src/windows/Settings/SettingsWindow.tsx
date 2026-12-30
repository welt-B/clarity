import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  Cpu,
  Download,
  History,
  Keyboard,
  Loader2,
  Monitor,
  Moon,
  RefreshCw,
  ScanText,
  Search,
  Sun,
  Trash2,
} from "lucide-react";
import pkg from "../../../package.json";
import {
  DEFAULT_CONFIG,
  type CloseBehavior,
  type HistoryEntry,
  type ThemeMode,
  type UiLanguage,
  type UpdateCheckResult,
} from "../../types";
import { useAppStore } from "../../stores/appStore";
import { getEngineDisplayName, getMessages } from "../../i18n";
import { ClarityLogo, LOGO_STYLES } from "../../components/ClarityLogo";
import { ShortcutRecorder } from "../../components/ShortcutRecorder";
import {
  checkForUpdates,
  clearHistory,
  deleteEngineApiKey,
  deleteHistoryEntry,
  listHistory,
  openExternalUrl,
  setEngineApiKey,
} from "../../lib/tauri";

type TabId = "general" | "shortcuts" | "engines" | "ocr" | "history";

export function SettingsWindow() {
  const {
    config,
    setTheme,
    setTranslucentPanel,
    setLogoStyle,
    setShortcuts,
    updateConfig,
  } = useAppStore();
  const t = getMessages(config.uiLanguage);

  const [activeTab, setActiveTab] = useState<TabId>("general");
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [keySavedMsg, setKeySavedMsg] = useState<string | null>(null);

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const [historyItems, setHistoryItems] = useState<HistoryEntry[]>([]);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyOrigin, setHistoryOrigin] = useState<string>("all");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const navItems: Array<{ id: TabId; label: string; icon: typeof Monitor }> = [
    { id: "general", label: t.nav.general, icon: Monitor },
    { id: "shortcuts", label: t.nav.shortcuts, icon: Keyboard },
    { id: "engines", label: t.nav.engines, icon: Cpu },
    { id: "ocr", label: t.nav.ocr, icon: ScanText },
    { id: "history", label: t.nav.history, icon: History },
  ];

  const originLabel: Record<string, string> = {
    selection: t.history.originSelection,
    input: t.history.originInput,
    ocr: t.history.originOcr,
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const res = await checkForUpdates();
      setUpdateResult(res);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const fetchHistory = useCallback(async () => {
    try {
      const items = await listHistory({
        query: historyQuery,
        origin: historyOrigin === "all" ? undefined : historyOrigin,
        limit: 150,
      });
      setHistoryItems(items);
    } catch {
      setHistoryItems([]);
    }
  }, [historyQuery, historyOrigin]);

  useEffect(() => {
    if (activeTab === "history") {
      void fetchHistory();
    }
  }, [activeTab, fetchHistory]);

  const handleSaveApiKey = async (engineId: string) => {
    const raw = (keyDrafts[engineId] ?? "").trim();
    if (!raw) return;
    const masked = await setEngineApiKey(engineId, raw);
    const engines = config.engines.map((eng) =>
      eng.id === engineId ? { ...eng, hasApiKey: true, maskedKey: masked } : eng
    );
    await updateConfig({ engines });
    setKeyDrafts((prev) => ({ ...prev, [engineId]: "" }));
    setKeySavedMsg(t.engines.keySavedToast.replace("{masked}", masked));
    window.setTimeout(() => setKeySavedMsg(null), 2500);
  };

  const handleClearApiKey = async (engineId: string) => {
    await deleteEngineApiKey(engineId);
    const engines = config.engines.map((eng) =>
      eng.id === engineId
        ? { ...eng, hasApiKey: false, maskedKey: undefined }
        : eng
    );
    await updateConfig({ engines });
  };

  return (
    <div className="glass-panel flex h-full w-full overflow-hidden text-ink">
      {/* 左侧导航栏 */}
      <aside className="flex w-56 shrink-0 flex-col border-r border-line bg-surface-subtle/50 p-3">
        <div className="mb-5 flex items-center gap-2.5 px-2.5 pt-1">
          <ClarityLogo style={config.logoStyle} size={28} />
          <div>
            <div className="text-sm font-semibold tracking-tight">Clarity</div>
            <div className="text-[11px] text-ink-muted">v{pkg.version}</div>
          </div>
        </div>

        <nav className="space-y-1">
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                  active
                    ? "bg-accent-soft text-accent"
                    : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* 右侧内容区 */}
      <main className="flex-1 overflow-y-auto px-8 py-6">
        <div className="mx-auto max-w-2xl">
          {activeTab === "general" && (
            <div className="space-y-5">
              <div>
                <h1 className="text-lg font-semibold">{t.general.title}</h1>
                <p className="mt-1 text-xs text-ink-secondary">
                  {t.general.subtitle}
                </p>
              </div>

              <div className="glass-card rounded-xl p-4">
                <div className="text-sm font-medium">{t.general.language}</div>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: "zh-CN", label: "简体中文" },
                      { id: "en", label: "English" },
                    ] as Array<{ id: UiLanguage; label: string }>
                  ).map(({ id, label }) => {
                    const active = (config.uiLanguage ?? "zh-CN") === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => void updateConfig({ uiLanguage: id })}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium transition-all ${
                          active
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="glass-card rounded-xl p-4">
                <div className="text-sm font-medium">{t.general.theme}</div>
                <div className="mt-3 grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: "system", label: t.general.themeSystem, icon: Monitor },
                      { id: "light", label: t.general.themeLight, icon: Sun },
                      { id: "dark", label: t.general.themeDark, icon: Moon },
                    ] as Array<{ id: ThemeMode; label: string; icon: typeof Sun }>
                  ).map(({ id, label, icon: Icon }) => {
                    const active = config.theme === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => void setTheme(id)}
                        className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-all ${
                          active
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="glass-card rounded-xl p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">
                      {t.general.translucentTitle}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-secondary">
                      {t.general.translucentDesc}
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={config.translucentPanel}
                    onClick={() => void setTranslucentPanel(!config.translucentPanel)}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      config.translucentPanel ? "bg-accent" : "bg-line-strong"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        config.translucentPanel
                          ? "translate-x-[18px]"
                          : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="glass-card rounded-xl p-4">
                <div className="text-sm font-medium">{t.general.closeTitle}</div>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: "minimize", label: t.general.closeMinimize },
                      { id: "exit", label: t.general.closeExit },
                    ] as Array<{ id: CloseBehavior; label: string }>
                  ).map(({ id, label }) => {
                    const active = config.closeBehavior === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => void updateConfig({ closeBehavior: id })}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium transition-all ${
                          active
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="glass-card rounded-xl p-4">
                <div className="text-sm font-medium">{t.general.logoTitle}</div>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {t.general.logoDesc}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {LOGO_STYLES.map((item) => {
                    const active = config.logoStyle === item.id;
                    const logoText = t.logos[item.id];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void setLogoStyle(item.id)}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                          active
                            ? "border-accent bg-accent-soft/60 ring-1 ring-accent/30"
                            : "border-line bg-surface-subtle hover:border-line-strong"
                        }`}
                      >
                        <ClarityLogo style={item.id} size={40} className="shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink">
                            {logoText.name}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-ink-muted">
                            {logoText.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="glass-card rounded-xl p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">
                      {t.general.updateTitle}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-secondary">
                      {t.general.currentVersion}{" "}
                      <span className="font-mono">v{pkg.version}</span>
                      {updateResult && !updateResult.hasUpdate && (
                        <span className="ml-2 text-emerald-500">
                          · {t.general.upToDate}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={checkingUpdate}
                    onClick={() => void handleCheckUpdate()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent/50 disabled:opacity-50"
                  >
                    {checkingUpdate ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {checkingUpdate
                        ? t.general.checkingUpdate
                        : t.general.checkUpdate}
                    </span>
                  </button>
                </div>

                {updateError && (
                  <p className="mt-2.5 text-xs text-red-500">{updateError}</p>
                )}

                {updateResult?.hasUpdate && (
                  <div className="mt-3 rounded-lg border border-accent/30 bg-accent-soft/50 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-ink">
                        {t.general.newVersion} v{updateResult.latestVersion}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void openExternalUrl(
                            updateResult.downloadUrl ?? updateResult.releaseUrl
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-accent px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-accent-hover"
                      >
                        <Download className="h-3 w-3" />
                        <span>{t.general.download}</span>
                      </button>
                    </div>
                    {updateResult.notes && (
                      <p className="mt-2 whitespace-pre-wrap text-[11px] leading-relaxed text-ink-secondary">
                        {updateResult.notes}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "shortcuts" && (
            <div className="space-y-4">
              <div>
                <h1 className="text-lg font-semibold">{t.shortcuts.title}</h1>
                <p className="mt-1 text-xs text-ink-secondary">
                  {t.shortcuts.subtitle}
                </p>
              </div>

              <div className="space-y-3">
                <ShortcutRecorder
                  label={t.shortcuts.selectionLabel}
                  description={t.shortcuts.selectionDesc}
                  value={config.shortcuts.selectionTranslate}
                  defaultValue={DEFAULT_CONFIG.shortcuts.selectionTranslate}
                  conflictsWith={[
                    config.shortcuts.inputTranslate,
                    config.shortcuts.screenshotOcr,
                  ]}
                  onChange={(selectionTranslate) =>
                    void setShortcuts({ ...config.shortcuts, selectionTranslate })
                  }
                />

                <ShortcutRecorder
                  label={t.shortcuts.inputLabel}
                  description={t.shortcuts.inputDesc}
                  value={config.shortcuts.inputTranslate}
                  defaultValue={DEFAULT_CONFIG.shortcuts.inputTranslate}
                  conflictsWith={[
                    config.shortcuts.selectionTranslate,
                    config.shortcuts.screenshotOcr,
                  ]}
                  onChange={(inputTranslate) =>
                    void setShortcuts({ ...config.shortcuts, inputTranslate })
                  }
                />

                <ShortcutRecorder
                  label={t.shortcuts.ocrLabel}
                  description={t.shortcuts.ocrDesc}
                  value={config.shortcuts.screenshotOcr}
                  defaultValue={DEFAULT_CONFIG.shortcuts.screenshotOcr}
                  conflictsWith={[
                    config.shortcuts.selectionTranslate,
                    config.shortcuts.inputTranslate,
                  ]}
                  onChange={(screenshotOcr) =>
                    void setShortcuts({ ...config.shortcuts, screenshotOcr })
                  }
                />
              </div>
            </div>
          )}

          {activeTab === "engines" && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-lg font-semibold">{t.engines.title}</h1>
                  <p className="mt-1 text-xs text-ink-secondary">
                    {t.engines.subtitle}
                  </p>
                </div>
                {keySavedMsg && (
                  <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-500">
                    {keySavedMsg}
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {config.engines.map((engine) => (
                  <div key={engine.id} className="glass-card rounded-xl p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">
                            {getEngineDisplayName(engine, config.uiLanguage)}
                          </span>
                          <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] text-ink-muted">
                            {engine.kind === "free_web"
                              ? t.engines.freeWeb
                              : engine.kind === "dictionary"
                                ? t.engines.dictionary
                                : t.engines.openaiCompatible}
                          </span>
                        </div>
                        {engine.model && (
                          <div className="mt-0.5 font-mono text-[11px] text-ink-muted">
                            {engine.model} · {engine.baseUrl}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={engine.enabled}
                        onClick={() => {
                          const engines = config.engines.map((e) =>
                            e.id === engine.id ? { ...e, enabled: !e.enabled } : e
                          );
                          void updateConfig({ engines });
                        }}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                          engine.enabled ? "bg-accent" : "bg-line-strong"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                            engine.enabled
                              ? "translate-x-[18px]"
                              : "translate-x-0.5"
                          }`}
                        />
                      </button>
                    </div>

                    {engine.id === "custom" && (
                      <div className="mt-3 grid grid-cols-1 gap-2 border-t border-line pt-3 sm:grid-cols-3">
                        <label className="space-y-1">
                          <span className="text-[10px] text-ink-muted">
                            {t.engines.displayName}
                          </span>
                          <input
                            type="text"
                            value={engine.name}
                            onChange={(e) => {
                              const engines = config.engines.map((item) =>
                                item.id === engine.id
                                  ? { ...item, name: e.target.value }
                                  : item
                              );
                              void updateConfig({ engines });
                            }}
                            placeholder={t.engines.displayNamePlaceholder}
                            className="w-full rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] text-ink-muted">Base URL</span>
                          <input
                            type="text"
                            value={engine.baseUrl ?? ""}
                            onChange={(e) => {
                              const engines = config.engines.map((item) =>
                                item.id === engine.id
                                  ? { ...item, baseUrl: e.target.value }
                                  : item
                              );
                              void updateConfig({ engines });
                            }}
                            placeholder="https://openrouter.ai/api/v1"
                            className="w-full rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] text-ink-muted">Model</span>
                          <input
                            type="text"
                            value={engine.model ?? ""}
                            onChange={(e) => {
                              const engines = config.engines.map((item) =>
                                item.id === engine.id
                                  ? { ...item, model: e.target.value }
                                  : item
                              );
                              void updateConfig({ engines });
                            }}
                            placeholder="openai/gpt-4o-mini"
                            className="w-full rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                          />
                        </label>
                      </div>
                    )}

                    {engine.kind === "openai_compatible" &&
                      engine.id !== "ollama" && (
                        <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
                          <input
                            type="password"
                            value={keyDrafts[engine.id] ?? ""}
                            onChange={(e) =>
                              setKeyDrafts((prev) => ({
                                ...prev,
                                [engine.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              engine.hasApiKey
                                ? t.engines.keyPlaceholderSet.replace(
                                    "{masked}",
                                    engine.maskedKey ?? ""
                                  )
                                : t.engines.keyPlaceholderEmpty
                            }
                            className="flex-1 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveApiKey(engine.id)}
                            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
                          >
                            {t.engines.saveKey}
                          </button>
                          {engine.hasApiKey && (
                            <button
                              type="button"
                              onClick={() => void handleClearApiKey(engine.id)}
                              className="rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-secondary hover:bg-surface-subtle"
                            >
                              {t.engines.clearKey}
                            </button>
                          )}
                        </div>
                      )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "ocr" && (
            <div className="space-y-4">
              <div>
                <h1 className="text-lg font-semibold">{t.ocr.title}</h1>
                <p className="mt-1 text-xs text-ink-secondary">
                  {t.ocr.subtitle}
                </p>
              </div>

              <div className="glass-card space-y-3 rounded-xl p-4">
                <label className="flex cursor-pointer items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">
                      {t.ocr.visionToggleTitle}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-secondary">
                      {t.ocr.visionToggleDesc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.ocr.fallbackToVision}
                    onChange={(e) =>
                      void updateConfig({
                        ocr: { ...config.ocr, fallbackToVision: e.target.checked },
                      })
                    }
                    className="mt-1 h-4 w-4 accent-accent"
                  />
                </label>

                {config.ocr.fallbackToVision && (
                  <div className="border-t border-line pt-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-medium text-ink">
                          {t.ocr.visionModelTitle}
                        </div>
                        <div className="mt-0.5 text-[11px] text-ink-muted">
                          {t.ocr.visionModelDesc}
                        </div>
                      </div>
                      <select
                        value={config.ocr.preferredVisionEngineId ?? "gemini"}
                        onChange={(e) =>
                          void updateConfig({
                            ocr: {
                              ...config.ocr,
                              preferredVisionEngineId: e.target.value,
                            },
                          })
                        }
                        className="shrink-0 rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                      >
                        {config.engines
                          .filter((e) => e.kind === "openai_compatible")
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {getEngineDisplayName(e, config.uiLanguage)}
                              {e.id !== "ollama" && e.hasApiKey
                                ? t.ocr.hasKeyTag
                                : ""}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "history" && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-lg font-semibold">{t.history.title}</h1>
                  <p className="mt-1 text-xs text-ink-secondary">
                    {t.history.subtitle}
                  </p>
                </div>

                {historyItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      void clearHistory().then(() => setHistoryItems([]));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-secondary transition-colors hover:border-red-500/40 hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t.history.clearAll}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="text"
                    value={historyQuery}
                    onChange={(e) => setHistoryQuery(e.target.value)}
                    placeholder={t.history.searchPlaceholder}
                    className="w-full rounded-lg border border-line bg-surface-subtle py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>
                <select
                  value={historyOrigin}
                  onChange={(e) => setHistoryOrigin(e.target.value)}
                  className="rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-ink-secondary focus:border-accent focus:outline-none"
                >
                  <option value="all">{t.history.filterAll}</option>
                  <option value="selection">{t.history.filterSelection}</option>
                  <option value="input">{t.history.filterInput}</option>
                  <option value="ocr">{t.history.filterOcr}</option>
                </select>
              </div>

              {historyItems.length === 0 ? (
                <div className="glass-card flex h-44 flex-col items-center justify-center rounded-xl text-center">
                  <History className="h-6 w-6 text-ink-muted" />
                  <div className="mt-2 text-xs font-medium text-ink-secondary">
                    {t.history.emptyTitle}
                  </div>
                  <div className="mt-1 text-[11px] text-ink-muted">
                    {t.history.emptyDesc}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {historyItems.map((entry) => {
                    const primaryText = entry.results[0]?.text ?? "";
                    const copied = copiedId === entry.id;
                    return (
                      <article
                        key={entry.id}
                        className="glass-card rounded-xl p-3.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-[10px] text-ink-muted">
                              <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-medium text-ink-secondary">
                                {originLabel[entry.origin] ?? entry.origin}
                              </span>
                              <span>{entry.createdAt}</span>
                            </div>
                            <p className="mt-1.5 text-xs font-medium text-ink">
                              {entry.sourceText}
                            </p>
                            {primaryText && (
                              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                                {primaryText}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {primaryText && (
                              <button
                                type="button"
                                title={t.history.copyResult}
                                onClick={() => {
                                  void navigator.clipboard.writeText(primaryText);
                                  setCopiedId(entry.id);
                                  window.setTimeout(() => setCopiedId(null), 1500);
                                }}
                                className="rounded-md p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                              >
                                {copied ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              title={t.history.delete}
                              onClick={() => {
                                void deleteHistoryEntry(entry.id).then(() =>
                                  setHistoryItems((prev) =>
                                    prev.filter((i) => i.id !== entry.id)
                                  )
                                );
                              }}
                              className="rounded-md p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-red-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
