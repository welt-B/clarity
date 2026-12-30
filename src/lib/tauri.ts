import { invoke } from "@tauri-apps/api/core";
import type { AppConfig, ShortcutConfig } from "../types";
import { DEFAULT_CONFIG } from "../types";

export function isTauriEnv(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function loadConfig(): Promise<AppConfig> {
  if (!isTauriEnv()) {
    const raw = localStorage.getItem("clarity_preview_config");
    return raw ? (JSON.parse(raw) as AppConfig) : DEFAULT_CONFIG;
  }
  return invoke<AppConfig>("get_config");
}

export async function saveConfig(config: AppConfig): Promise<void> {
  if (!isTauriEnv()) {
    localStorage.setItem("clarity_preview_config", JSON.stringify(config));
    return;
  }
  return invoke<void>("save_config", { config });
}

export async function updateShortcuts(shortcuts: ShortcutConfig): Promise<void> {
  if (!isTauriEnv()) {
    return;
  }
  return invoke<void>("update_shortcuts", { shortcuts });
}

export async function setEngineApiKey(engineId: string, apiKey: string): Promise<string> {
  if (!isTauriEnv()) {
    if (!apiKey.trim()) return "";
    const tail = apiKey.slice(-4);
    return `••••••${tail}`;
  }
  return invoke<string>("set_engine_api_key", { engineId, apiKey });
}

export async function deleteEngineApiKey(engineId: string): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("delete_engine_api_key", { engineId });
}

export async function hidePopupWindow(): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("hide_window", { label: "popup" });
}

export async function closeScreenshotOverlay(): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("hide_window", { label: "screenshot" });
}

export async function setPopupPinned(pinned: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("set_popup_pinned", { pinned });
}

export async function openSettingsWindow(): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("show_window", { label: "main" });
}

export async function setTranslucentPanel(enabled: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("set_translucent_panel", { enabled });
}

export async function translateText(params: {
  requestId: string;
  text: string;
  sourceLang: string;
  targetLang: string;
}): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("translate_text", params);
}

export async function triggerScreenshotFlow(): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("open_screenshot_overlay");
}

export async function submitScreenshotRegion(params: {
  x: number;
  y: number;
  width: number;
  height: number;
}): Promise<void> {
  if (!isTauriEnv()) return;
  return invoke<void>("submit_screenshot_region", params);
}

export async function retryOcrWithVision(): Promise<string> {
  if (!isTauriEnv()) {
    throw new Error("请在桌面客户端中使用视觉模型识别");
  }
  return invoke<string>("retry_ocr_with_vision");
}
