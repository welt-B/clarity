import { useEffect, useState } from "react";
import { closeScreenshotOverlay, submitScreenshotRegion } from "../../lib/tauri";
import { useAppStore } from "../../stores/appStore";
import { getMessages } from "../../i18n";

interface Rect {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export function ScreenshotOverlay() {
  const uiLanguage = useAppStore((s) => s.config.uiLanguage);
  const t = getMessages(uiLanguage).screenshot;
  const [rect, setRect] = useState<Rect | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setRect(null);
        setDragging(false);
        void closeScreenshotOverlay();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const normalized = rect
    ? {
        x: Math.min(rect.startX, rect.endX),
        y: Math.min(rect.startY, rect.endY),
        w: Math.abs(rect.endX - rect.startX),
        h: Math.abs(rect.endY - rect.startY),
      }
    : null;

  return (
    <div
      className="relative h-full w-full cursor-crosshair select-none bg-black/30"
      onMouseDown={(e) => {
        setDragging(true);
        setRect({
          startX: e.clientX,
          startY: e.clientY,
          endX: e.clientX,
          endY: e.clientY,
        });
      }}
      onMouseMove={(e) => {
        if (!dragging) return;
        setRect((prev) =>
          prev ? { ...prev, endX: e.clientX, endY: e.clientY } : null
        );
      }}
      onMouseUp={() => {
        setDragging(false);
        if (normalized && normalized.w > 8 && normalized.h > 8) {
          const dpr = window.devicePixelRatio || 1;
          const x = Math.round((window.screenX + normalized.x) * dpr);
          const y = Math.round((window.screenY + normalized.y) * dpr);
          const width = Math.round(normalized.w * dpr);
          const height = Math.round(normalized.h * dpr);
          setRect(null);
          void submitScreenshotRegion({ x, y, width, height });
        } else {
          setRect(null);
        }
      }}
    >
      <div className="pointer-events-none fixed left-1/2 top-6 -translate-x-1/2 rounded-full border border-white/20 bg-black/65 px-4 py-1.5 text-xs text-white backdrop-blur-md">
        {t.hint}
      </div>

      {normalized && normalized.w > 2 && normalized.h > 2 && (
        <div
          className="pointer-events-none absolute border-2 border-blue-400 bg-blue-500/10"
          style={{
            left: normalized.x,
            top: normalized.y,
            width: normalized.w,
            height: normalized.h,
          }}
        >
          <span className="absolute -top-6 left-0 rounded bg-blue-600 px-1.5 py-0.5 font-mono text-[10px] text-white">
            {Math.round(normalized.w)} × {Math.round(normalized.h)}
          </span>
        </div>
      )}
    </div>
  );
}
