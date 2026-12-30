import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import type { AppConfig, LogoStyle, ShortcutConfig, ThemeMode } from "../types";
import { DEFAULT_CONFIG } from "../types";
import {
  isTauriEnv,
  loadConfig,
  saveConfig,
  setTranslucentPanel as setTranslucentPanelIpc,
  updateShortcuts,
} from "../lib/tauri";

interface AppState {
  config: AppConfig;
  loaded: boolean;
  pinned: boolean;
  init: () => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setTranslucentPanel: (enabled: boolean) => Promise<void>;
  setLogoStyle: (logoStyle: LogoStyle) => Promise<void>;
  setShortcuts: (shortcuts: ShortcutConfig) => Promise<void>;
  updateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  setPinned: (pinned: boolean) => void;
}

let listenerRegistered = false;

export const useAppStore = create<AppState>((set, get) => ({
  config: DEFAULT_CONFIG,
  loaded: false,
  pinned: false,

  init: async () => {
    try {
      const cfg = await loadConfig();
      const merged = { ...DEFAULT_CONFIG, ...cfg };
      set({ config: merged, loaded: true });
      applyTheme(merged.theme);
      applyTranslucent(Boolean(merged.translucentPanel));
    } catch {
      set({ loaded: true });
      applyTheme(DEFAULT_CONFIG.theme);
      applyTranslucent(DEFAULT_CONFIG.translucentPanel);
    }

    if (isTauriEnv() && !listenerRegistered) {
      listenerRegistered = true;
      void listen<AppConfig>("config-updated", (event) => {
        const merged = { ...DEFAULT_CONFIG, ...event.payload };
        set({ config: merged });
        applyTheme(merged.theme);
        applyTranslucent(Boolean(merged.translucentPanel));
      });
    }
  },

  setTheme: async (theme) => {
    const next = { ...get().config, theme };
    set({ config: next });
    applyTheme(theme);
    await saveConfig(next);
  },

  setTranslucentPanel: async (enabled) => {
    const next = { ...get().config, translucentPanel: enabled };
    set({ config: next });
    applyTranslucent(enabled);
    if (isTauriEnv()) {
      await setTranslucentPanelIpc(enabled);
    } else {
      await saveConfig(next);
    }
  },

  setLogoStyle: async (logoStyle) => {
    const next = { ...get().config, logoStyle };
    set({ config: next });
    await saveConfig(next);
  },

  setShortcuts: async (shortcuts) => {
    const next = { ...get().config, shortcuts };
    set({ config: next });
    await saveConfig(next);
    await updateShortcuts(shortcuts);
  },

  updateConfig: async (patch) => {
    const next = { ...get().config, ...patch };
    set({ config: next });
    await saveConfig(next);
  },

  setPinned: (pinned) => set({ pinned }),
}));

export function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = theme === "dark" || (theme === "system" && prefersDark);
  root.classList.toggle("dark", isDark);
}

export function applyTranslucent(enabled: boolean) {
  document.documentElement.classList.toggle("translucent", enabled);
}
