import { useEffect } from "react";
import { Languages, LayoutDashboard, Power, ScanText } from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { ClarityLogo } from "../../components/ClarityLogo";
import {
  hideTrayMenu,
  openSettingsWindow,
  quitApp,
  triggerScreenshotFlow,
} from "../../lib/tauri";
import { invoke } from "@tauri-apps/api/core";
import { isTauriEnv } from "../../lib/tauri";

export function TrayMenuWindow() {
  const { config } = useAppStore();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        void hideTrayMenu();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleOpenPopup = async () => {
    await hideTrayMenu();
    if (isTauriEnv()) {
      await invoke("show_window", { label: "popup" });
    }
  };

  const handleScreenshot = async () => {
    await hideTrayMenu();
    await triggerScreenshotFlow();
  };

  const handleOpenMain = async () => {
    await hideTrayMenu();
    await openSettingsWindow();
  };

  const handleQuit = async () => {
    await hideTrayMenu();
    await quitApp();
  };

  return (
    <div className="glass-panel flex h-full w-full flex-col overflow-hidden rounded-xl border border-line p-1.5 shadow-xl">
      <div className="flex items-center gap-2 border-b border-line px-2.5 pb-2 pt-1.5">
        <ClarityLogo style={config.logoStyle} size={18} />
        <span className="text-xs font-semibold tracking-tight text-ink">
          Clarity
        </span>
      </div>

      <div className="mt-1 space-y-0.5">
        <button
          type="button"
          onClick={() => void handleOpenPopup()}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-ink transition-colors hover:bg-surface-subtle"
        >
          <span className="flex items-center gap-2">
            <Languages className="h-3.5 w-3.5 text-ink-secondary" />
            <span>打开翻译弹窗</span>
          </span>
          {config.shortcuts.inputTranslate && (
            <kbd className="font-mono text-[10px] text-ink-muted">
              {config.shortcuts.inputTranslate}
            </kbd>
          )}
        </button>

        <button
          type="button"
          onClick={() => void handleScreenshot()}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-ink transition-colors hover:bg-surface-subtle"
        >
          <span className="flex items-center gap-2">
            <ScanText className="h-3.5 w-3.5 text-ink-secondary" />
            <span>截图 OCR 翻译</span>
          </span>
          {config.shortcuts.screenshotOcr && (
            <kbd className="font-mono text-[10px] text-ink-muted">
              {config.shortcuts.screenshotOcr}
            </kbd>
          )}
        </button>

        <button
          type="button"
          onClick={() => void handleOpenMain()}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-ink transition-colors hover:bg-surface-subtle"
        >
          <LayoutDashboard className="h-3.5 w-3.5 text-ink-secondary" />
          <span>打开主面板</span>
        </button>
      </div>

      <div className="my-1 border-t border-line" />

      <button
        type="button"
        onClick={() => void handleQuit()}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-red-500 transition-colors hover:bg-red-500/10"
      >
        <Power className="h-3.5 w-3.5" />
        <span>退出 Clarity</span>
      </button>
    </div>
  );
}
