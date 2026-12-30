import { useState } from "react";
import {
  Cpu,
  History,
  Keyboard,
  Monitor,
  Moon,
  ScanText,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { DEFAULT_CONFIG, type ThemeMode } from "../../types";
import { useAppStore } from "../../stores/appStore";
import { ShortcutRecorder } from "../../components/ShortcutRecorder";
import { deleteEngineApiKey, setEngineApiKey } from "../../lib/tauri";

type TabId = "general" | "shortcuts" | "engines" | "ocr" | "history";

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Monitor }> = [
  { id: "general", label: "常规与外观", icon: Monitor },
  { id: "shortcuts", label: "自定义快捷键", icon: Keyboard },
  { id: "engines", label: "翻译与大模型", icon: Cpu },
  { id: "ocr", label: "截图 OCR", icon: ScanText },
  { id: "history", label: "历史记录", icon: History },
];

export function SettingsWindow() {
  const { config, setTheme, setTranslucentPanel, setShortcuts, updateConfig } = useAppStore();
  const [activeTab, setActiveTab] = useState<TabId>("shortcuts");
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [keySavedMsg, setKeySavedMsg] = useState<string | null>(null);

  const handleSaveApiKey = async (engineId: string) => {
    const raw = (keyDrafts[engineId] ?? "").trim();
    if (!raw) return;
    const masked = await setEngineApiKey(engineId, raw);
    const engines = config.engines.map((eng) =>
      eng.id === engineId ? { ...eng, hasApiKey: true, maskedKey: masked } : eng
    );
    await updateConfig({ engines });
    setKeyDrafts((prev) => ({ ...prev, [engineId]: "" }));
    setKeySavedMsg(`已安全存入系统凭据管理器 (${masked})`);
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
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight">Clarity</div>
            <div className="text-[11px] text-ink-muted">v0.1.0</div>
          </div>
        </div>

        <nav className="space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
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

        <div className="mt-auto rounded-lg border border-line bg-surface-elevated/60 p-2.5 text-[11px] leading-relaxed text-ink-secondary">
          <div className="flex items-center gap-1.5 font-medium text-ink">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>凭据隔离</span>
          </div>
          <p className="mt-1 text-ink-muted">
            API Key 仅写入 Windows 凭据管理器，不落盘明文配置。
          </p>
        </div>
      </aside>

      {/* 右侧内容区 */}
      <main className="flex-1 overflow-y-auto px-8 py-6">
        <div className="mx-auto max-w-2xl">
          {activeTab === "general" && (
            <div className="space-y-5">
              <div>
                <h1 className="text-lg font-semibold">常规与外观</h1>
                <p className="mt-1 text-xs text-ink-secondary">
                  自定义主题亮暗色与窗口面板透明度。
                </p>
              </div>

              <div className="glass-card rounded-xl p-4">
                <div className="text-sm font-medium">主题模式</div>
                <div className="mt-3 grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: "system", label: "跟随系统", icon: Monitor },
                      { id: "light", label: "浅色", icon: Sun },
                      { id: "dark", label: "深色", icon: Moon },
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
                    <div className="text-sm font-medium">透明毛玻璃面板</div>
                    <div className="mt-0.5 text-xs text-ink-secondary">
                      开启后主窗口与翻译弹窗将启用 Windows Mica / Acrylic 透明效果；关闭可获得更清晰的纯色背景。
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
                        config.translucentPanel ? "translate-x-[18px]" : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "shortcuts" && (
            <div className="space-y-4">
              <div>
                <h1 className="text-lg font-semibold">自定义全局快捷键</h1>
                <p className="mt-1 text-xs text-ink-secondary">
                  点击右侧按键区域即可录制新组合键，保存后立即热更新注册。
                </p>
              </div>

              <div className="space-y-3">
                <ShortcutRecorder
                  label="全局划词翻译"
                  description="选中任意应用文字后按下，自动取词并弹出翻译窗口"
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
                  label="输入翻译（唤醒空窗）"
                  description="快速唤出翻译弹窗，手动输入或粘贴待翻译内容"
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
                  label="截图 OCR 翻译"
                  description="框选屏幕区域，离线提取文字并弹出翻译结果"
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
                  <h1 className="text-lg font-semibold">翻译与大模型引擎</h1>
                  <p className="mt-1 text-xs text-ink-secondary">
                    内置免费翻译源，也可填入自己的 API Key 接入 OpenAI 兼容模型。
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
                          <span className="text-sm font-medium">{engine.name}</span>
                          <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] text-ink-muted">
                            {engine.kind === "free_web"
                              ? "免 Key"
                              : engine.kind === "dictionary"
                                ? "词典"
                                : "OpenAI 兼容"}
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
                            engine.enabled ? "translate-x-[18px]" : "translate-x-0.5"
                          }`}
                        />
                      </button>
                    </div>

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
                                ? `已保存 ${engine.maskedKey}，输入可覆盖`
                                : "输入 API Key（安全写入系统凭据管理器）"
                            }
                            className="flex-1 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveApiKey(engine.id)}
                            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
                          >
                            保存 Key
                          </button>
                          {engine.hasApiKey && (
                            <button
                              type="button"
                              onClick={() => void handleClearApiKey(engine.id)}
                              className="rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-secondary hover:bg-surface-subtle"
                            >
                              清除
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
                <h1 className="text-lg font-semibold">截图 OCR 设置</h1>
                <p className="mt-1 text-xs text-ink-secondary">
                  默认使用 Windows 系统自带 OCR 离线识别，无需额外下载模型。
                </p>
              </div>

              <div className="glass-card space-y-3 rounded-xl p-4">
                <label className="flex cursor-pointer items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">
                      允许使用视觉模型重新识别（复杂排版 / 艺术字）
                    </div>
                    <div className="mt-0.5 text-xs text-ink-secondary">
                      开启后，可在翻译弹窗中一键将截图发送给视觉模型识别并翻译。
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
              </div>
            </div>
          )}

          {activeTab === "history" && (
            <div className="space-y-4">
              <div>
                <h1 className="text-lg font-semibold">翻译历史记录</h1>
                <p className="mt-1 text-xs text-ink-secondary">
                  自动保存本地翻译记录，支持搜索、筛选与清空。
                </p>
              </div>

              <div className="glass-card flex h-44 flex-col items-center justify-center rounded-xl text-center">
                <History className="h-6 w-6 text-ink-muted" />
                <div className="mt-2 text-xs font-medium text-ink-secondary">
                  暂无历史记录
                </div>
                <div className="mt-1 text-[11px] text-ink-muted">
                  划词、输入或截图 OCR 的翻译结果将自动保存在这里
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
