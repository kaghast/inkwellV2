// Excalidraw-backed drawing editor and preview. Loaded lazily (see DrawingBlock.tsx):
// the library is large and only needed when a note actually contains a drawing.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Excalidraw, convertToExcalidrawElements, exportToSvg, restoreElements, serializeAsJSON } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { parseDrawingRaw, liveElementCount, type DrawingScene } from "@/lib/drawingScene";

/**
 * Full Excalidraw elements for a stored scene. Drawings from the former canvas tool
 * arrive as partial elements: shapes and text go through convertToExcalidrawElements
 * (which measures text), pen strokes through restoreElements. Order is kept.
 */
function sceneElements(scene: DrawingScene): any[] {
  if (!scene.legacy) return restoreElements(scene.elements as any, null) as any[];
  const out: any[] = [];
  for (const el of scene.elements) {
    try {
      out.push(...(el.type === "freedraw" ? restoreElements([el] as any, null) : convertToExcalidrawElements([el] as any, { regenerateIds: false })));
    } catch {
      /* skip an element that cannot be converted */
    }
  }
  return out;
}

type Theme = "light" | "dark";

/** Scene JSON as stored in the block (Excalidraw's own file format). */
function serializeScene(elements: readonly any[], appState: any, files: any): string {
  return serializeAsJSON(elements as any, appState, files, "local");
}

export function ExcalidrawEditor({
  raw,
  theme,
  onChange,
}: {
  raw: string;
  theme: Theme;
  onChange: (raw: string) => void;
}) {
  // Read the stored scene once; Excalidraw owns the state while editing
  const initialData = useMemo(() => {
    const scene = parseDrawingRaw(raw);
    return {
      elements: sceneElements(scene),
      appState: { ...scene.appState, collaborators: new Map() },
      files: scene.files,
      scrollToContent: true,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lastSaved = useRef<string>(raw);
  const timer = useRef<number | null>(null);
  const pending = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const flush = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (pending.current !== null && pending.current !== lastSaved.current) {
      lastSaved.current = pending.current;
      onChangeRef.current(pending.current);
    }
    pending.current = null;
  };

  // Save what is left when the editor closes
  useEffect(() => () => flush(), []);

  return (
    <Excalidraw
      initialData={initialData as any}
      theme={theme}
      langCode="tr-TR"
      UIOptions={{
        canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false },
        // Pasted images would be stored inside the note as base64; keep notes small
        tools: { image: false },
      }}
      onChange={(elements, appState, files) => {
        const next = serializeScene(elements, appState, files);
        if (next === lastSaved.current) return;
        pending.current = next;
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, 400);
      }}
    />
  );
}

export function ExcalidrawPreview({ raw, theme, height }: { raw: string; theme: Theme; height: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [empty, setEmpty] = useState(false);

  useEffect(() => {
    let alive = true;
    const scene = parseDrawingRaw(raw);
    if (liveElementCount(scene) === 0) {
      setEmpty(true);
      if (host.current) host.current.innerHTML = "";
      return;
    }
    setEmpty(false);
    exportToSvg({
      elements: sceneElements(scene).filter((e: any) => !e.isDeleted) as any,
      appState: {
        ...scene.appState,
        exportBackground: false,
        exportWithDarkMode: theme === "dark",
        exportPadding: 16,
      } as any,
      files: scene.files as any,
    })
      .then((svg) => {
        if (!alive || !host.current) return;
        svg.removeAttribute("width");
        svg.removeAttribute("height");
        svg.style.width = "100%";
        svg.style.height = "100%";
        svg.style.maxHeight = `${height}px`;
        svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
        host.current.replaceChildren(svg);
      })
      .catch(() => alive && setEmpty(true));
    return () => {
      alive = false;
    };
  }, [raw, theme, height]);

  return (
    <div className="relative flex w-full items-center justify-center" style={{ height }}>
      <div ref={host} className="flex h-full w-full items-center justify-center" data-testid="drawing-preview-svg" />
      {empty && <span className="absolute text-xs text-muted-foreground">Boş çizim</span>}
    </div>
  );
}
