import { useEffect, useState } from "react";
import { Keyboard, RotateCcw, X } from "lucide-react";
import { useAppStore } from "../stores/appStore";
import { getMessages } from "../i18n";

interface ShortcutRecorderProps {
  label: string;
  description: string;
  value: string;
  defaultValue: string;
  conflictsWith?: string[];
  onChange: (nextShortcut: string) => void;
}

function formatKeyEvent(e: KeyboardEvent): string | null {
  const modifiers: string[] = [];
  if (e.ctrlKey) modifiers.push("Ctrl");
  if (e.altKey) modifiers.push("Alt");
  if (e.shiftKey) modifiers.push("Shift");
  if (e.metaKey) modifiers.push("Super");

  const ignoredKeys = new Set(["Control", "Alt", "Shift", "Meta"]);
  if (ignoredKeys.has(e.key)) return null;
  if (modifiers.length === 0) return null;

  let key = e.key;
  if (key.length === 1) {
    key = key.toUpperCase();
  } else if (key === " ") {
    key = "Space";
  }

  return [...modifiers, key].join("+");
}

export function ShortcutRecorder({
  label,
  description,
  value,
  defaultValue,
  conflictsWith = [],
  onChange,
}: ShortcutRecorderProps) {
  const uiLanguage = useAppStore((s) => s.config.uiLanguage);
  const t = getMessages(uiLanguage).shortcuts;
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!recording) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        setRecording(false);
        setError(null);
        return;
      }

      const combo = formatKeyEvent(e);
      if (!combo) {
        setError(t.needModifier);
        return;
      }

      if (conflictsWith.filter(Boolean).includes(combo)) {
        setError(`${t.conflictPrefix}${combo}`);
        return;
      }

      setError(null);
      setRecording(false);
      onChange(combo);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [recording, conflictsWith, onChange, t]);

  return (
    <div className="glass-card rounded-xl px-4 py-3.5 transition-colors">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm font-medium text-ink">{label}</div>
          <div className="mt-0.5 text-xs text-ink-secondary">{description}</div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setRecording((prev) => !prev);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition-all ${
              recording
                ? "border-accent bg-accent-soft text-accent ring-2 ring-accent/20"
                : "border-line-strong bg-surface-subtle text-ink hover:border-accent/50"
            }`}
          >
            <Keyboard className="h-3.5 w-3.5 opacity-70" />
            <span>{recording ? t.recording : value || t.unset}</span>
          </button>

          {value && (
            <button
              type="button"
              title={t.disable}
              onClick={() => {
                setError(null);
                setRecording(false);
                onChange("");
              }}
              className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-red-500"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          {value !== defaultValue && (
            <button
              type="button"
              title={t.reset}
              onClick={() => {
                setError(null);
                setRecording(false);
                onChange(defaultValue);
              }}
              className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
    </div>
  );
}
