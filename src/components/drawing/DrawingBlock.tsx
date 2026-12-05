// Drawing (Excalidraw) UI used by the Blok "drawing" block and the read-only note views.
import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, Maximize2, Minimize2, PenTool } from "lucide-react";

const ExcalidrawEditor = lazy(() => import("./ExcalidrawDrawing").then((m) => ({ default: m.ExcalidrawEditor })));
const ExcalidrawPreview = lazy(() => import("./ExcalidrawDrawing").then((m) => ({ default: m.ExcalidrawPreview })));

/**
 * The app theme, read from <html class="dark">. Blok renders custom blocks in their
 * own React roots, so app contexts are not available here.
 */
export function useDocumentTheme(): "light" | "dark" {
  const read = () => (typeof document !== "undefined" && document.documentElement.classList.contains("dark") ? "dark" : "light");
  const [theme, setTheme] = useState<"light" | "dark">(read);
  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(read()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return theme;
}

function Loading({ height }: { height: number }) {
  return (
    <div className="flex w-full items-center justify-center gap-2 text-xs text-muted-foreground" style={{ height }}>
      <Loader2 className="h-4 w-4 animate-spin" /> Çizim yükleniyor…
    </div>
  );
}

/** Read-only drawing card; shows an edit button when `onEdit` is given. */
export function DrawingView({ raw, height = 260, onEdit }: { raw: string; height?: number; onEdit?: () => void }) {
  const theme = useDocumentTheme();
  return (
    <div className="group relative overflow-hidden rounded-xl border border-border bg-card" data-testid="drawing-view">
      <Suspense fallback={<Loading height={height} />}>
        <ExcalidrawPreview raw={raw} theme={theme} height={height} />
      </Suspense>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="absolute right-2 top-2 inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-border bg-background/90 px-2.5 text-xs font-medium shadow-sm transition-opacity hover:bg-secondary sm:opacity-0 sm:group-hover:opacity-100"
          data-testid="drawing-edit-btn"
        >
          <PenTool className="h-3.5 w-3.5" /> Düzenle
        </button>
      )}
    </div>
  );
}

/** Excalidraw canvas with a small header (full screen, done). */
export function DrawingEditorPanel({
  raw,
  onChange,
  onDone,
  height,
}: {
  raw: string;
  onChange: (raw: string) => void;
  onDone: () => void;
  height: number;
}) {
  const theme = useDocumentTheme();
  const [fullScreen, setFullScreen] = useState(false);
  // The panel always renders into this element; only the element moves (into
  // <body> for full screen, back into the note otherwise). The React tree stays
  // the same, so the canvas never remounts and no stroke is lost.
  const [host] = useState(() => {
    const el = document.createElement("div");
    el.className = "inkwell-drawing-host";
    return el;
  });
  const slot = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (fullScreen) document.body.appendChild(host);
    else slot.current?.appendChild(host);
  }, [fullScreen, host]);
  useEffect(() => () => host.remove(), [host]);

  useEffect(() => {
    if (!fullScreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [fullScreen]);

  const panel = (
    <div
      className={
        fullScreen
          ? "fixed inset-0 z-[70] flex flex-col bg-background"
          : "my-2.5 flex flex-col overflow-hidden rounded-xl border border-border bg-card"
      }
      contentEditable={false}
      // Keep keystrokes and pointer events inside the canvas, away from the block editor
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
      data-testid="drawing-editor"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-secondary/40 px-3 py-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 truncate font-medium text-muted-foreground">
          <PenTool className="h-3.5 w-3.5 shrink-0" /> Çizim
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFullScreen((f) => !f)}
            className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-md border border-border bg-background px-2.5 text-xs text-foreground hover:bg-secondary sm:min-h-[28px]"
            data-testid="drawing-fullscreen-btn"
          >
            {fullScreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {fullScreen ? "Küçült" : "Tam ekran"}
          </button>
          <button
            type="button"
            onClick={onDone}
            className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-md bg-foreground px-3 text-xs text-background hover:opacity-90 sm:min-h-[28px]"
            data-testid="drawing-done-btn"
          >
            <Check className="h-3.5 w-3.5" /> Bitti
          </button>
        </div>
      </div>
      {/* Inline: fixed height (flex-1 would override it). Full screen: fill the rest of the viewport. */}
      <div className={fullScreen ? "relative min-h-0 flex-1" : "relative"} style={fullScreen ? undefined : { height }}>
        <Suspense fallback={<Loading height={height} />}>
          <ExcalidrawEditor raw={raw} theme={theme} onChange={onChange} />
        </Suspense>
      </div>
    </div>
  );

  return (
    <>
      <div ref={slot} />
      {createPortal(panel, host)}
    </>
  );
}
