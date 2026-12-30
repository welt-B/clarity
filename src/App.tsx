import { useEffect, useState } from "react";
import { PopupWindow } from "./windows/Popup/PopupWindow";
import { ScreenshotOverlay } from "./windows/Screenshot/ScreenshotOverlay";
import { SettingsWindow } from "./windows/Settings/SettingsWindow";
import { TrayMenuWindow } from "./windows/TrayMenu/TrayMenuWindow";
import { applyTheme, useAppStore } from "./stores/appStore";
import { isTauriEnv } from "./lib/tauri";

type WindowKind = "popup" | "screenshot" | "tray_menu" | "main";

function getWindowKindFromUrl(): WindowKind {
  const params = new URLSearchParams(window.location.search);
  const w = params.get("window");
  if (w === "popup" || w === "screenshot" || w === "tray_menu" || w === "main") {
    return w;
  }
  return "main";
}

export default function App() {
  const { init, config } = useAppStore();
  const [kind, setKind] = useState<WindowKind>(getWindowKindFromUrl);
  const tauri = isTauriEnv();

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => {
      if (config.theme === "system") applyTheme("system");
    };
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [config.theme]);

  if (kind === "screenshot") {
    return <ScreenshotOverlay />;
  }

  if (kind === "tray_menu") {
    return <TrayMenuWindow />;
  }

  return (
    <div className="relative h-full w-full">
      {kind === "popup" ? (
        <div className={tauri ? "h-full w-full" : "flex h-full w-full items-center justify-center bg-slate-200/60 p-6 dark:bg-zinc-900"}>
          <div className={tauri ? "h-full w-full" : "h-[520px] w-[420px]"}>
            <PopupWindow />
          </div>
        </div>
      ) : (
        <SettingsWindow />
      )}

      {/* 纯浏览器预览模式下的窗口切换条 */}
      {!tauri && (
        <div className="fixed bottom-3 right-3 z-50 flex items-center gap-1 rounded-full border border-line bg-surface-elevated/90 p-1 text-[11px] shadow-lg backdrop-blur">
          {(["main", "popup", "screenshot"] as WindowKind[]).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setKind(w)}
              className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                kind === w
                  ? "bg-accent text-white"
                  : "text-ink-secondary hover:bg-surface-subtle"
              }`}
            >
              {w === "main" ? "设置" : w === "popup" ? "弹窗" : "截图"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
