// Drawing blocks store an Excalidraw scene as JSON in `data.raw`
// ({ "type": "excalidraw", "elements": [...], "appState": {...}, "files": {} }).
// Drawings made with Inkwell's former canvas tool ({ "version": 1, "elements": [...] })
// are converted on read, so old notes keep their sketches.

export interface DrawingScene {
  elements: any[];
  appState: Record<string, any>;
  files: Record<string, any>;
  /** True when the scene came from the former canvas tool. */
  legacy: boolean;
}

export const EMPTY_SCENE_RAW = JSON.stringify({ type: "excalidraw", version: 2, source: "inkwell", elements: [], appState: {}, files: {} });

interface LegacyPoint {
  x: number;
  y: number;
  p?: number;
}
interface LegacyElement {
  id?: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  points?: LegacyPoint[];
  strokeColor?: string;
  fillColor?: string;
  fillStyle?: "none" | "semi" | "solid";
  strokeWidth?: number;
  opacity?: number;
  text?: string;
  fontSize?: number;
}

function num(v: unknown, d = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

let seq = 0;
function legacyId(el: LegacyElement, suffix = ""): string {
  return `${el.id || `legacy_${Date.now().toString(36)}_${seq++}`}${suffix}`;
}

/** Positive-size box from a possibly negative width/height. */
function box(el: LegacyElement) {
  const w = num(el.width);
  const h = num(el.height);
  return { x: w < 0 ? num(el.x) + w : num(el.x), y: h < 0 ? num(el.y) + h : num(el.y), width: Math.abs(w), height: Math.abs(h) };
}

/**
 * Partial Excalidraw elements for a legacy drawing. They are completed with
 * Excalidraw's `restoreElements` (which fills every default) before use.
 */
export function legacyElementsToExcalidraw(elements: LegacyElement[]): any[] {
  const out: any[] = [];
  for (const el of elements || []) {
    if (!el || typeof el !== "object") continue;
    const stroke = el.strokeColor || "#1e1e1e";
    const strokeWidth = Math.max(1, Math.min(8, Math.round(num(el.strokeWidth, 2))));
    const opacity = Math.round(Math.max(0.05, Math.min(1, num(el.opacity, 1))) * 100);
    const base = { id: legacyId(el), strokeColor: stroke, strokeWidth, opacity, roughness: 0 };

    if ((el.type === "pencil" || el.type === "highlighter") && Array.isArray(el.points) && el.points.length > 0) {
      const pts = el.points.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
      if (pts.length === 0) continue;
      const x0 = Math.min(...pts.map((p) => p.x));
      const y0 = Math.min(...pts.map((p) => p.y));
      const hasPressure = pts.some((p) => typeof p.p === "number");
      out.push({
        ...base,
        type: "freedraw",
        x: x0,
        y: y0,
        width: Math.max(...pts.map((p) => p.x)) - x0,
        height: Math.max(...pts.map((p) => p.y)) - y0,
        points: pts.map((p) => [p.x - x0, p.y - y0]),
        pressures: hasPressure ? pts.map((p) => (typeof p.p === "number" ? p.p : 0.5)) : [],
        simulatePressure: !hasPressure,
        ...(el.type === "highlighter" ? { opacity: 40, strokeWidth: Math.max(strokeWidth, 4) } : {}),
      });
      continue;
    }

    if (el.type === "rectangle" || el.type === "ellipse" || el.type === "diamond") {
      const filled = el.fillStyle && el.fillStyle !== "none" && el.fillColor;
      out.push({
        ...base,
        ...box(el),
        type: el.type,
        backgroundColor: filled ? el.fillColor : "transparent",
        fillStyle: "solid",
        ...(filled && el.fillStyle === "semi" ? { opacity: Math.round(opacity * 0.6) } : {}),
        ...(el.type === "rectangle" ? { roundness: { type: 3 } } : {}),
      });
      continue;
    }

    if (el.type === "line" || el.type === "arrow") {
      const w = num(el.width);
      const h = num(el.height);
      out.push({
        ...base,
        type: el.type,
        x: num(el.x),
        y: num(el.y),
        width: Math.abs(w),
        height: Math.abs(h),
        points: [
          [0, 0],
          [w, h],
        ],
        ...(el.type === "arrow" ? { endArrowhead: "arrow", startArrowhead: null } : {}),
      });
      continue;
    }

    if (el.type === "text" || el.type === "sticky") {
      const fontSize = Math.max(10, Math.min(72, num(el.fontSize, el.type === "sticky" ? 16 : 20)));
      const text = String(el.text || "").trim();
      if (el.type === "sticky") {
        out.push({
          ...base,
          ...box(el),
          type: "rectangle",
          backgroundColor: el.fillColor || "#ffec99",
          fillStyle: "solid",
          strokeColor: "transparent",
          roundness: { type: 3 },
        });
      }
      if (!text) continue;
      const pad = el.type === "sticky" ? 12 : 0;
      out.push({
        ...base,
        id: legacyId(el, el.type === "sticky" ? "_text" : ""),
        type: "text",
        x: num(el.x) + pad,
        y: num(el.y) + pad,
        text,
        originalText: text,
        fontSize,
        fontFamily: 5,
        textAlign: "left",
        verticalAlign: "top",
        strokeColor: el.type === "sticky" ? "#1e1e1e" : stroke,
      });
    }
  }
  return out;
}

/** Read a drawing block's raw JSON (Excalidraw scene or legacy canvas data). */
export function parseDrawingRaw(raw: string | null | undefined): DrawingScene {
  let parsed: any = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== "object") return { elements: [], appState: {}, files: {}, legacy: false };
  if (parsed.type === "excalidraw") {
    return {
      elements: Array.isArray(parsed.elements) ? parsed.elements : [],
      appState: parsed.appState && typeof parsed.appState === "object" ? parsed.appState : {},
      files: parsed.files && typeof parsed.files === "object" ? parsed.files : {},
      legacy: false,
    };
  }
  const legacy = Array.isArray(parsed.elements) ? parsed.elements : [];
  return { elements: legacyElementsToExcalidraw(legacy), appState: {}, files: {}, legacy: legacy.length > 0 };
}

/** Elements that are still on the canvas (deleted ones stay in the scene for undo). */
export function liveElementCount(scene: Pick<DrawingScene, "elements">): number {
  return scene.elements.filter((e) => e && !e.isDeleted).length;
}
