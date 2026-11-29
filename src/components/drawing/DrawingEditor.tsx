import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  MousePointer,
  Pencil,
  Highlighter,
  Square,
  Circle,
  Diamond,
  ArrowRight,
  Minus,
  Type,
  StickyNote,
  Eraser,
  Hand,
  Undo2,
  Redo2,
  Trash2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Grid,
  Check,
  PenTool,
  SlidersHorizontal,
  RotateCcw,
} from "lucide-react";

export interface DrawingPoint {
  x: number;
  y: number;
  /** Normalized stylus/pen pressure (0..1). Optional for backward compatibility. */
  p?: number;
}

export interface DrawingElement {
  id: string;
  type:
    | "pencil"
    | "highlighter"
    | "rectangle"
    | "ellipse"
    | "diamond"
    | "arrow"
    | "line"
    | "text"
    | "sticky";
  x: number;
  y: number;
  width: number;
  height: number;
  points?: DrawingPoint[];
  strokeColor: string;
  fillColor?: string;
  fillStyle?: "none" | "semi" | "solid";
  strokeWidth: number;
  opacity?: number;
  text?: string;
  fontSize?: number;
}

export interface DrawingData {
  version: number;
  elements: DrawingElement[];
  gridMode?: "dots" | "grid" | "plain";
}

export function parseDrawingMarkdown(content: string): DrawingData {
  if (!content) return { version: 1, elements: [], gridMode: "dots" };
  const match = content.match(/```drawing\s*([\s\S]*?)\s*```/);
  if (match && match[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      return {
        version: parsed.version || 1,
        elements: Array.isArray(parsed.elements) ? parsed.elements : [],
        gridMode: parsed.gridMode || "dots",
      };
    } catch {
      // fallback
    }
  }
  return { version: 1, elements: [], gridMode: "dots" };
}

export function serializeDrawingMarkdown(data: DrawingData): string {
  return "```drawing\n" + JSON.stringify(data, null, 2) + "\n```";
}

/** Shared Inkwell-matched drawing renderer used by both DrawingEditor and DrawingViewer. */
export function renderDrawingCanvas(
  canvas: HTMLCanvasElement,
  options: {
    elements: DrawingElement[];
    gridMode: "dots" | "grid" | "plain";
    pan: { x: number; y: number };
    zoom: number;
    selectedElementId?: string | null;
    width: number;
    height: number;
  }
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const { elements, gridMode, pan, zoom, selectedElementId, width, height } = options;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const targetW = Math.max(1, Math.round(width * dpr));
  const targetH = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const isDark = document.documentElement.classList.contains("dark");
  // Inkwell warm paper light / charcoal dark canvas
  ctx.fillStyle = isDark ? "#141514" : "#FAF9F6";
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(pan.x, pan.y);
  ctx.scale(zoom, zoom);

  // Subtle paper grid
  if (gridMode === "dots") {
    ctx.fillStyle = isDark ? "rgba(234,229,217,0.09)" : "rgba(26,26,26,0.09)";
    const gridSize = 24;
    const startX = Math.floor(-pan.x / zoom / gridSize) * gridSize - gridSize;
    const endX = startX + width / zoom + gridSize * 2;
    const startY = Math.floor(-pan.y / zoom / gridSize) * gridSize - gridSize;
    const endY = startY + height / zoom + gridSize * 2;
    for (let x = startX; x < endX; x += gridSize) {
      for (let y = startY; y < endY; y += gridSize) {
        ctx.beginPath();
        ctx.arc(x, y, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (gridMode === "grid") {
    ctx.strokeStyle = isDark ? "rgba(234,229,217,0.055)" : "rgba(26,26,26,0.055)";
    ctx.lineWidth = 1;
    const gridSize = 24;
    const startX = Math.floor(-pan.x / zoom / gridSize) * gridSize - gridSize;
    const endX = startX + width / zoom + gridSize * 2;
    const startY = Math.floor(-pan.y / zoom / gridSize) * gridSize - gridSize;
    const endY = startY + height / zoom + gridSize * 2;
    ctx.beginPath();
    for (let x = startX; x < endX; x += gridSize) {
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
    }
    for (let y = startY; y < endY; y += gridSize) {
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
    }
    ctx.stroke();
  }

  // Render elements
  for (const el of elements) {
    ctx.save();

    // Auto-adapt pure dark ink on dark canvas so handwriting stays legible across theme switches
    const effectiveStroke =
      isDark && (el.strokeColor === "#1A1A1A" || el.strokeColor === "#1e293b")
        ? "#EAE5D9"
        : !isDark && el.strokeColor === "#EAE5D9"
        ? "#1A1A1A"
        : el.strokeColor;

    ctx.strokeStyle = effectiveStroke;
    ctx.lineWidth = el.strokeWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (el.type === "highlighter") {
      ctx.globalAlpha = el.opacity ?? 0.32;
    } else if (typeof el.opacity === "number") {
      ctx.globalAlpha = el.opacity;
    }

    let fill = "transparent";
    if (el.fillStyle === "solid") {
      fill = effectiveStroke;
    } else if (el.fillStyle === "semi") {
      fill = effectiveStroke + "22";
    }
    ctx.fillStyle = fill;

    if ((el.type === "pencil" || el.type === "highlighter") && el.points && el.points.length > 0) {
      const pts = el.points;
      if (pts.length === 1) {
        const p = pts[0];
        const r = Math.max(0.8, (el.strokeWidth * (0.45 + (p.p ?? 0.5) * 1.1)) / 2);
        ctx.fillStyle = effectiveStroke;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const hasPressure = el.type === "pencil" && pts.some((pt) => typeof pt.p === "number");
        if (hasPressure) {
          // Smooth quadratic midpoint ink with pressure-modulated stroke width
          for (let i = 1; i < pts.length; i++) {
            const prev = pts[i - 1];
            const curr = pts[i];
            const prevMidX = i === 1 ? prev.x : (pts[i - 2].x + prev.x) / 2;
            const prevMidY = i === 1 ? prev.y : (pts[i - 2].y + prev.y) / 2;
            const currMidX = i === pts.length - 1 ? curr.x : (prev.x + curr.x) / 2;
            const currMidY = i === pts.length - 1 ? curr.y : (prev.y + curr.y) / 2;

            const pVal = Math.max(0.12, Math.min(1, ((prev.p ?? 0.5) + (curr.p ?? 0.5)) / 2));
            ctx.lineWidth = Math.max(0.8, el.strokeWidth * (0.4 + pVal * 1.25));
            ctx.beginPath();
            ctx.moveTo(prevMidX, prevMidY);
            ctx.quadraticCurveTo(prev.x, prev.y, currMidX, currMidY);
            ctx.stroke();
          }
        } else {
          // Smooth quadratic curve for uniform strokes & highlighters
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length - 1; i++) {
            const midX = (pts[i].x + pts[i + 1].x) / 2;
            const midY = (pts[i].y + pts[i + 1].y) / 2;
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
          }
          const last = pts[pts.length - 1];
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
        }
      }
    } else if (el.type === "rectangle") {
      ctx.beginPath();
      ctx.roundRect(el.x, el.y, el.width, el.height, 6);
      if (el.fillStyle !== "none") ctx.fill();
      ctx.stroke();
    } else if (el.type === "ellipse") {
      ctx.beginPath();
      const rx = Math.abs(el.width / 2);
      const ry = Math.abs(el.height / 2);
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (el.fillStyle !== "none") ctx.fill();
      ctx.stroke();
    } else if (el.type === "diamond") {
      ctx.beginPath();
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      ctx.moveTo(cx, el.y);
      ctx.lineTo(el.x + el.width, cy);
      ctx.lineTo(cx, el.y + el.height);
      ctx.lineTo(el.x, cy);
      ctx.closePath();
      if (el.fillStyle !== "none") ctx.fill();
      ctx.stroke();
    } else if (el.type === "line") {
      ctx.beginPath();
      ctx.moveTo(el.x, el.y);
      ctx.lineTo(el.x + el.width, el.y + el.height);
      ctx.stroke();
    } else if (el.type === "arrow") {
      const fromX = el.x;
      const fromY = el.y;
      const toX = el.x + el.width;
      const toY = el.y + el.height;
      const headLen = Math.max(12, el.strokeWidth * 4.5);
      const angle = Math.atan2(toY - fromY, toX - fromX);

      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(toX, toY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(toX, toY);
      ctx.lineTo(
        toX - headLen * Math.cos(angle - Math.PI / 6),
        toY - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        toX - headLen * Math.cos(angle + Math.PI / 6),
        toY - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fillStyle = effectiveStroke;
      ctx.fill();
    } else if (el.type === "text") {
      ctx.fillStyle = effectiveStroke;
      ctx.font = `${el.fontSize || 16}px 'Geist', system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = "top";
      ctx.fillText(el.text || "Metin", el.x, el.y);
    } else if (el.type === "sticky") {
      ctx.fillStyle = isDark ? "#282A24" : "#FEF3C7";
      ctx.strokeStyle = isDark ? "#3F4238" : "#FDE68A";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(el.x, el.y, el.width, el.height, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDark ? "#EAE5D9" : "#1A1A1A";
      ctx.font = "14px 'Geist', system-ui, sans-serif";
      ctx.textBaseline = "top";
      ctx.fillText(el.text || "Not...", el.x + 12, el.y + 12, el.width - 24);
    }

    if (selectedElementId && el.id === selectedElementId) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#E07A5F";
      ctx.lineWidth = 1.5 / zoom;
      ctx.setLineDash([4 / zoom, 4 / zoom]);
      ctx.strokeRect(el.x - 4, el.y - 4, (el.width || 40) + 8, (el.height || 40) + 8);
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  ctx.restore();
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

function hitTestElement(el: DrawingElement, x: number, y: number, tolerance = 12): boolean {
  if ((el.type === "pencil" || el.type === "highlighter") && el.points && el.points.length > 0) {
    const r = Math.max(tolerance, el.strokeWidth * 1.4);
    const rSq = r * r;
    if (el.points.length === 1) {
      const dx = x - el.points[0].x;
      const dy = y - el.points[0].y;
      return dx * dx + dy * dy <= rSq;
    }
    for (let i = 1; i < el.points.length; i++) {
      if (
        pointToSegmentDistSq(
          x,
          y,
          el.points[i - 1].x,
          el.points[i - 1].y,
          el.points[i].x,
          el.points[i].y
        ) <= rSq
      ) {
        return true;
      }
    }
    return false;
  }

  if (el.type === "line" || el.type === "arrow") {
    const rSq = Math.max(tolerance, el.strokeWidth * 2) ** 2;
    return pointToSegmentDistSq(x, y, el.x, el.y, el.x + el.width, el.y + el.height) <= rSq;
  }

  const minX = Math.min(el.x, el.x + el.width) - tolerance;
  const maxX = Math.max(el.x, el.x + el.width) + tolerance;
  const minY = Math.min(el.y, el.y + el.height) - tolerance;
  const maxY = Math.max(el.y, el.y + el.height) + tolerance;
  return x >= minX && x <= maxX && y >= minY && y <= maxY;
}

const COLOR_PALETTE = [
  { label: "Mürekkep", value: "#1A1A1A" },
  { label: "Terracotta", value: "#E07A5F" },
  { label: "Mavi", value: "#2563EB" },
  { label: "Zümrüt", value: "#059669" },
  { label: "Mor", value: "#7C3AED" },
  { label: "Gül Kırmızı", value: "#E11D48" },
  { label: "Amber", value: "#D97706" },
  { label: "Gri", value: "#64748B" },
];

type ActiveTool = DrawingElement["type"] | "select" | "eraser" | "pan";

export interface DrawingEditorProps {
  initialContent: string;
  onChange: (markdown: string) => void;
  height?: number | string;
  isFullFocus?: boolean;
  onToggleFullFocus?: () => void;
}

export default function DrawingEditor({
  initialContent,
  onChange,
  height = 460,
  isFullFocus,
  onToggleFullFocus,
}: DrawingEditorProps) {
  const [data, setData] = useState<DrawingData>(() => parseDrawingMarkdown(initialContent));
  const [history, setHistory] = useState<DrawingElement[][]>([data.elements]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [internalFullFocus, setInternalFullFocus] = useState(false);

  const fullFocus = isFullFocus !== undefined ? isFullFocus : internalFullFocus;
  const toggleFullFocus = onToggleFullFocus || (() => setInternalFullFocus((f) => !f));

  // Active Tool & Style
  const [activeTool, setActiveTool] = useState<ActiveTool>("pencil");
  const [strokeColor, setStrokeColor] = useState("#1A1A1A");
  const [strokeWidth, setStrokeWidth] = useState(2.5);
  const [fillStyle, setFillStyle] = useState<"none" | "semi" | "solid">("semi");
  const [gridMode, setGridMode] = useState<"dots" | "grid" | "plain">(data.gridMode || "dots");

  // Stylus & Mobile ergonomics
  const [penOnlyMode, setPenOnlyMode] = useState(false);
  const [stylusDetected, setStylusDetected] = useState(false);
  const [showStyleDrawer, setShowStyleDrawer] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  // Canvas Viewport
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: typeof height === "number" ? height : 460 });

  // Live drawing state
  const [currentElement, setCurrentElement] = useState<DrawingElement | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);

  // Refs for low-latency pointer handling
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number; type: string }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    pan: { x: number; y: number };
    midX: number;
    midY: number;
  } | null>(null);
  const isPanningRef = useRef(false);
  const lastPanPosRef = useRef({ x: 0, y: 0 });
  const isErasingRef = useRef(false);
  const erasedAnyRef = useRef(false);
  const isDraggingElementRef = useRef(false);
  const dragStartWorldRef = useRef({ x: 0, y: 0 });
  const elementStartPosRef = useRef({ x: 0, y: 0 });
  const drawingPointerIdRef = useRef<number | null>(null);
  const currentElementRef = useRef<DrawingElement | null>(null);
  const dataRef = useRef<DrawingData>(data);
  dataRef.current = data;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const lastPointTimeRef = useRef<number>(0);

  // Text Editing Input
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [textInputVal, setTextInputVal] = useState("");
  const [textInputPos, setTextInputPos] = useState({ x: 0, y: 0 });

  // Commit changes to history + parent
  const commitElements = useCallback(
    (newElements: DrawingElement[], nextGrid?: "dots" | "grid" | "plain") => {
      const effectiveGrid = nextGrid ?? gridMode;
      const updated: DrawingData = { version: 1, elements: newElements, gridMode: effectiveGrid };
      setData(updated);
      dataRef.current = updated;
      setHistory((prevHist) => {
        const sliced = prevHist.slice(0, historyIndex + 1);
        sliced.push(newElements);
        return sliced.slice(-60);
      });
      setHistoryIndex((idx) => Math.min(idx + 1, 59));
      onChange(serializeDrawingMarkdown(updated));
    },
    [gridMode, historyIndex, onChange]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      const elements = history[newIndex];
      setHistoryIndex(newIndex);
      const updated: DrawingData = { version: 1, elements, gridMode };
      setData(updated);
      dataRef.current = updated;
      onChange(serializeDrawingMarkdown(updated));
    }
  }, [historyIndex, history, gridMode, onChange]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      const elements = history[newIndex];
      setHistoryIndex(newIndex);
      const updated: DrawingData = { version: 1, elements, gridMode };
      setData(updated);
      dataRef.current = updated;
      onChange(serializeDrawingMarkdown(updated));
    }
  }, [historyIndex, history, gridMode, onChange]);

  // Keyboard shortcuts (Esc for full focus, Ctrl+Z / Ctrl+Y)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && fullFocus) {
        if (onToggleFullFocus) onToggleFullFocus();
        else setInternalFullFocus(false);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        if (editingTextId) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        if (editingTextId) return;
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullFocus, onToggleFullFocus, handleUndo, handleRedo, editingTextId]);

  // Observe surface resize (tablet rotation, Full Focus toggle, responsive container)
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || 320;
      const h = el.clientHeight || (typeof height === "number" ? height : 420);
      setCanvasSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [fullFocus, height]);

  // Render canvas whenever state or size changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const allElements = currentElement ? [...data.elements, currentElement] : data.elements;
    renderDrawingCanvas(canvas, {
      elements: allElements,
      gridMode,
      pan,
      zoom,
      selectedElementId,
      width: canvasSize.width,
      height: canvasSize.height,
    });
  }, [data.elements, currentElement, selectedElementId, pan, zoom, gridMode, canvasSize]);

  // Convert client coordinates -> canvas world coordinates
  const toWorld = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const screenX = clientX - rect.left;
    const screenY = clientY - rect.top;
    return {
      x: (screenX - panRef.current.x) / zoomRef.current,
      y: (screenY - panRef.current.y) / zoomRef.current,
    };
  }, []);

  const eraseAtPoint = useCallback((wx: number, wy: number) => {
    const curr = dataRef.current.elements;
    const remaining = curr.filter((el) => !hitTestElement(el, wx, wy, 14 / zoomRef.current));
    if (remaining.length !== curr.length) {
      erasedAnyRef.current = true;
      const updated = { ...dataRef.current, elements: remaining };
      setData(updated);
      dataRef.current = updated;
    }
  }, []);

  // Unified Pointer Events: supports Apple Pencil, S-Pen, Surface Pen, Touch, and Mouse
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Prevent browser text selection / callout / scrolling during ink
    if (e.pointerType !== "mouse") {
      e.preventDefault();
    }

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }

    // Track active pointers for two-finger pinch-zoom & pan
    activePointersRef.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      type: e.pointerType,
    });

    const touchPointers = Array.from(activePointersRef.current.values()).filter((p) => p.type === "touch");
    if (touchPointers.length === 2) {
      // Transition cleanly into two-finger pinch/zoom; discard any 1-point accidental stroke
      if (currentElementRef.current && (currentElementRef.current.points?.length ?? 0) <= 3) {
        currentElementRef.current = null;
        setCurrentElement(null);
      }
      drawingPointerIdRef.current = null;
      isPanningRef.current = false;
      isErasingRef.current = false;

      const [p1, p2] = touchPointers;
      const rect = canvas.getBoundingClientRect();
      pinchStartRef.current = {
        dist: Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1,
        zoom: zoomRef.current,
        pan: { ...panRef.current },
        midX: (p1.x + p2.x) / 2 - rect.left,
        midY: (p1.y + p2.y) / 2 - rect.top,
      };
      return;
    }

    // Auto-detect Apple Pencil / S-Pen -> activate smart palm rejection automatically
    if (e.pointerType === "pen" && !stylusDetected) {
      setStylusDetected(true);
      setPenOnlyMode(true);
    }

    // Palm Rejection: when Pen-Only mode is active, single finger pans smoothly instead of marking
    const isPalmOrFingerInPenMode = penOnlyMode && e.pointerType === "touch";
    if (
      isPalmOrFingerInPenMode ||
      activeTool === "pan" ||
      e.button === 1 ||
      e.altKey
    ) {
      isPanningRef.current = true;
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      return;
    }

    // Ignore secondary right-click for drawing
    if (e.pointerType === "mouse" && e.button === 2) return;

    const coords = toWorld(e.clientX, e.clientY);

    // Stylus tail/side-button eraser (button === 5 or buttons === 32)
    const isStylusEraser = e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32) !== 0);

    if (activeTool === "eraser" || isStylusEraser) {
      isErasingRef.current = true;
      erasedAnyRef.current = false;
      drawingPointerIdRef.current = e.pointerId;
      eraseAtPoint(coords.x, coords.y);
      return;
    }

    if (activeTool === "select") {
      const clicked = [...dataRef.current.elements]
        .reverse()
        .find((el) => hitTestElement(el, coords.x, coords.y, 12 / zoomRef.current));
      if (clicked) {
        setSelectedElementId(clicked.id);
        isDraggingElementRef.current = true;
        drawingPointerIdRef.current = e.pointerId;
        dragStartWorldRef.current = { x: coords.x, y: coords.y };
        elementStartPosRef.current = { x: clicked.x, y: clicked.y };
      } else {
        setSelectedElementId(null);
      }
      return;
    }

    if (activeTool === "text") {
      const newId = "el_" + Date.now();
      setEditingTextId(newId);
      setTextInputVal("");
      setTextInputPos({ x: coords.x, y: coords.y });
      return;
    }

    if (activeTool === "sticky") {
      const newEl: DrawingElement = {
        id: "el_" + Date.now(),
        type: "sticky",
        x: coords.x,
        y: coords.y,
        width: 150,
        height: 105,
        strokeColor,
        strokeWidth: 1,
        text: "Yeni Not",
      };
      commitElements([...dataRef.current.elements, newEl]);
      setActiveTool("select");
      return;
    }

    // Start ink stroke or shape
    const isPen = e.pointerType === "pen";
    const initialPressure =
      activeTool === "pencil"
        ? isPen && e.pressure > 0
          ? Math.max(0.1, Math.min(1, e.pressure))
          : 0.5
        : undefined;

    const id = "el_" + Date.now();
    const isFreehand = activeTool === "pencil" || activeTool === "highlighter";
    const newEl: DrawingElement = {
      id,
      type: activeTool,
      x: coords.x,
      y: coords.y,
      width: 0,
      height: 0,
      points: isFreehand ? [{ x: coords.x, y: coords.y, ...(initialPressure !== undefined ? { p: initialPressure } : {}) }] : undefined,
      strokeColor,
      fillStyle,
      strokeWidth: activeTool === "highlighter" ? Math.max(14, strokeWidth * 5.5) : strokeWidth,
      opacity: activeTool === "highlighter" ? 0.32 : undefined,
    };

    drawingPointerIdRef.current = e.pointerId;
    lastPointTimeRef.current = performance.now();
    currentElementRef.current = newEl;
    setCurrentElement(newEl);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        type: e.pointerType,
      });
    }

    // Two-finger pinch zoom & pan
    const touchPointers = Array.from(activePointersRef.current.values()).filter((p) => p.type === "touch");
    if (touchPointers.length === 2 && pinchStartRef.current && canvasRef.current) {
      e.preventDefault();
      const [p1, p2] = touchPointers;
      const rect = canvasRef.current.getBoundingClientRect();
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const currMidX = (p1.x + p2.x) / 2 - rect.left;
      const currMidY = (p1.y + p2.y) / 2 - rect.top;

      const start = pinchStartRef.current;
      const nextZoom = Math.max(0.35, Math.min(4, start.zoom * (dist / start.dist)));
      const scaleRatio = nextZoom / start.zoom;

      // Anchor zoom to the pinch midpoint
      const nextPanX = currMidX - (start.midX - start.pan.x) * scaleRatio;
      const nextPanY = currMidY - (start.midY - start.pan.y) * scaleRatio;

      setZoom(nextZoom);
      setPan({ x: nextPanX, y: nextPanY });
      return;
    }

    if (isPanningRef.current) {
      const dx = e.clientX - lastPanPosRef.current.x;
      const dy = e.clientY - lastPanPosRef.current.y;
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      return;
    }

    if (drawingPointerIdRef.current !== e.pointerId) return;

    // Continuous path eraser
    if (isErasingRef.current) {
      const coalesced =
        typeof e.nativeEvent.getCoalescedEvents === "function"
          ? e.nativeEvent.getCoalescedEvents()
          : [e.nativeEvent];
      const samples = coalesced.length > 0 ? coalesced : [e.nativeEvent];
      for (const sample of samples) {
        const pt = toWorld(sample.clientX, sample.clientY);
        eraseAtPoint(pt.x, pt.y);
      }
      return;
    }

    // Dragging selected element
    if (isDraggingElementRef.current && selectedElementId) {
      const coords = toWorld(e.clientX, e.clientY);
      const dx = coords.x - dragStartWorldRef.current.x;
      const dy = coords.y - dragStartWorldRef.current.y;
      setData((prev) => ({
        ...prev,
        elements: prev.elements.map((el) => {
          if (el.id !== selectedElementId) return el;
          const shiftX = elementStartPosRef.current.x + dx - el.x;
          const shiftY = elementStartPosRef.current.y + dy - el.y;
          return {
            ...el,
            x: elementStartPosRef.current.x + dx,
            y: elementStartPosRef.current.y + dy,
            points: el.points
              ? el.points.map((pt) => ({ ...pt, x: pt.x + shiftX, y: pt.y + shiftY }))
              : undefined,
          };
        }),
      }));
      return;
    }

    const active = currentElementRef.current;
    if (!active) return;

    if (active.type === "pencil" || active.type === "highlighter") {
      // Use hardware coalesced events for ultra-smooth Apple Pencil / S-Pen handwriting
      const coalesced =
        typeof e.nativeEvent.getCoalescedEvents === "function"
          ? e.nativeEvent.getCoalescedEvents()
          : [e.nativeEvent];
      const samples = coalesced.length > 0 ? coalesced : [e.nativeEvent];

      const existingPts = active.points ? [...active.points] : [];
      const isPen = e.pointerType === "pen";
      const minStep = isPen ? 0.8 : 1.5;

      for (const sample of samples) {
        const pt = toWorld(sample.clientX, sample.clientY);
        const last = existingPts[existingPts.length - 1];
        if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < minStep / zoomRef.current) {
          continue;
        }
        let pressure: number | undefined;
        if (active.type === "pencil") {
          if (isPen && sample.pressure > 0) {
            pressure = Math.max(0.08, Math.min(1, sample.pressure));
          } else if (last) {
            // Subtle velocity-based natural ink taper for finger/mouse
            const now = performance.now();
            const dt = Math.max(1, now - lastPointTimeRef.current);
            const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
            const speed = dist / dt;
            const prevP = last.p ?? 0.5;
            const targetP = Math.max(0.28, Math.min(0.75, 0.65 - speed * 0.12));
            pressure = prevP * 0.7 + targetP * 0.3;
            lastPointTimeRef.current = now;
          } else {
            pressure = 0.5;
          }
        }
        existingPts.push({ x: pt.x, y: pt.y, ...(pressure !== undefined ? { p: pressure } : {}) });
      }

      if (existingPts.length !== (active.points?.length || 0)) {
        const nextEl: DrawingElement = {
          ...active,
          points: existingPts,
        };
        currentElementRef.current = nextEl;
        setCurrentElement(nextEl);
      }
    } else {
      const coords = toWorld(e.clientX, e.clientY);
      const nextEl: DrawingElement = {
        ...active,
        width: coords.x - active.x,
        height: coords.y - active.y,
      };
      currentElementRef.current = nextEl;
      setCurrentElement(nextEl);
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    activePointersRef.current.delete(e.pointerId);

    const remainingTouch = Array.from(activePointersRef.current.values()).filter((p) => p.type === "touch");
    if (remainingTouch.length < 2) {
      pinchStartRef.current = null;
    }

    if (isPanningRef.current && activePointersRef.current.size === 0) {
      isPanningRef.current = false;
      return;
    }

    if (drawingPointerIdRef.current !== e.pointerId) return;
    drawingPointerIdRef.current = null;

    if (isErasingRef.current) {
      isErasingRef.current = false;
      if (erasedAnyRef.current) {
        erasedAnyRef.current = false;
        commitElements(dataRef.current.elements);
      }
      return;
    }

    if (isDraggingElementRef.current) {
      isDraggingElementRef.current = false;
      commitElements(dataRef.current.elements);
      return;
    }

    const active = currentElementRef.current;
    if (active) {
      const el = { ...active };
      if (el.type === "pencil" || el.type === "highlighter") {
        // Compute tight bounding box for selection & eraser
        if (el.points && el.points.length > 0) {
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const pt of el.points) {
            if (pt.x < minX) minX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y > maxY) maxY = pt.y;
          }
          el.x = minX;
          el.y = minY;
          el.width = Math.max(4, maxX - minX);
          el.height = Math.max(4, maxY - minY);
          commitElements([...dataRef.current.elements, el]);
        }
      } else {
        if (el.type !== "line" && el.type !== "arrow") {
          if (el.width < 0) {
            el.x += el.width;
            el.width = Math.abs(el.width);
          }
          if (el.height < 0) {
            el.y += el.height;
            el.height = Math.abs(el.height);
          }
        }
        if (Math.abs(el.width) > 3 || Math.abs(el.height) > 3) {
          commitElements([...dataRef.current.elements, el]);
        }
      }
      currentElementRef.current = null;
      setCurrentElement(null);
    }
  };

  // Mouse wheel zoom (desktop trackpad / Ctrl+wheel)
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.35, Math.min(4, zoomRef.current * factor));
    const ratio = nextZoom / zoomRef.current;
    setZoom(nextZoom);
    setPan({
      x: mx - (mx - panRef.current.x) * ratio,
      y: my - (my - panRef.current.y) * ratio,
    });
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (textInputVal.trim()) {
      const newEl: DrawingElement = {
        id: editingTextId || "el_" + Date.now(),
        type: "text",
        x: textInputPos.x,
        y: textInputPos.y,
        width: Math.max(40, textInputVal.length * 10),
        height: 24,
        strokeColor,
        strokeWidth: 1,
        text: textInputVal.trim(),
        fontSize: 16,
      };
      commitElements([...dataRef.current.elements, newEl]);
    }
    setEditingTextId(null);
    setTextInputVal("");
    setActiveTool("select");
  };

  const toolButtonClass = (isActive: boolean, danger = false) =>
    `min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
      isActive
        ? danger
          ? "bg-destructive text-destructive-foreground"
          : "bg-foreground text-background"
        : "text-muted-foreground hover:bg-secondary hover:text-foreground"
    }`;

  return (
    <div
      className={`flex flex-col border border-border bg-card overflow-hidden select-none ${
        fullFocus
          ? "fixed inset-0 z-[100] bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] rounded-none"
          : "rounded-xl"
      }`}
      data-testid="drawing-editor"
    >
      {/* Top Ergonomic Drawing Bar: Horizontally scrollable on phones, full touch targets */}
      <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-border bg-secondary/40 text-xs">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 flex-1 min-w-0">
          {/* Primary Stylus & Touch Tools */}
          <button
            type="button"
            onClick={() => setActiveTool("pencil")}
            className={toolButtonClass(activeTool === "pencil")}
            title="Kalem (Basınç Duyarlı)"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("highlighter")}
            className={toolButtonClass(activeTool === "highlighter")}
            title="Fosforlu Kalem"
          >
            <Highlighter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("eraser")}
            className={toolButtonClass(activeTool === "eraser", true)}
            title="Silgi (Sürükleyerek Sil)"
          >
            <Eraser className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("select")}
            className={toolButtonClass(activeTool === "select")}
            title="Seç / Taşı"
          >
            <MousePointer className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("pan")}
            className={toolButtonClass(activeTool === "pan")}
            title="Kaydır (El)"
          >
            <Hand className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-border mx-1 shrink-0" />

          {/* Shapes & Text */}
          <button
            type="button"
            onClick={() => setActiveTool("rectangle")}
            className={toolButtonClass(activeTool === "rectangle")}
            title="Dikdörtgen"
          >
            <Square className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("ellipse")}
            className={toolButtonClass(activeTool === "ellipse")}
            title="Daire / Elips"
          >
            <Circle className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("diamond")}
            className={toolButtonClass(activeTool === "diamond")}
            title="Baklava"
          >
            <Diamond className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("arrow")}
            className={toolButtonClass(activeTool === "arrow")}
            title="Ok"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("line")}
            className={toolButtonClass(activeTool === "line")}
            title="Çizgi"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("text")}
            className={toolButtonClass(activeTool === "text")}
            title="Metin"
          >
            <Type className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTool("sticky")}
            className={toolButtonClass(activeTool === "sticky")}
            title="Yapışkan Not"
          >
            <StickyNote className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-border mx-1 shrink-0" />

          {/* Palm Rejection / Pen-Only Mode Toggle */}
          <button
            type="button"
            onClick={() => setPenOnlyMode((p) => !p)}
            className={`min-h-[40px] sm:min-h-[32px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
              penOnlyMode
                ? "bg-[hsl(var(--accent-tag))]/15 text-[hsl(var(--accent-tag))] border-[hsl(var(--accent-tag))]/40"
                : "bg-background/60 text-muted-foreground border-border hover:text-foreground"
            }`}
            title="Açıkken sadece kalem (Apple Pencil / S-Pen) çizer; parmakla tuvali kaydırabilirsiniz"
            data-testid="drawing-pen-only-btn"
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>Sadece Kalem</span>
          </button>

          {/* Style Drawer Toggle (Mobile compact swatch trigger) */}
          <button
            type="button"
            onClick={() => setShowStyleDrawer((s) => !s)}
            className={`min-h-[40px] sm:min-h-[32px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
              showStyleDrawer
                ? "bg-foreground text-background border-foreground"
                : "bg-background/60 text-muted-foreground border-border hover:text-foreground"
            }`}
            title="Renk, kalınlık ve dolgu ayarları"
          >
            <span
              className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
              style={{ backgroundColor: strokeColor }}
            />
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Fixed Quick Actions: Undo, Redo, Full Screen */}
        <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-border/70">
          <button
            type="button"
            onClick={handleUndo}
            disabled={historyIndex <= 0}
            className="min-w-[38px] min-h-[38px] sm:min-w-[30px] sm:min-h-[30px] flex items-center justify-center rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
            title="Geri Al"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyIndex >= history.length - 1}
            className="min-w-[38px] min-h-[38px] sm:min-w-[30px] sm:min-h-[30px] flex items-center justify-center rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
            title="İleri Al"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullFocus}
            className={`min-h-[38px] sm:min-h-[30px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              fullFocus
                ? "bg-foreground text-background"
                : "bg-secondary text-foreground hover:bg-secondary/80 border border-border"
            }`}
            title="Tam Ekran Çizim (Esc ile çıkış)"
            data-testid="drawing-full-focus-btn"
          >
            {fullFocus ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{fullFocus ? "Küçült" : "Tam Ekran"}</span>
          </button>
        </div>
      </div>

      {/* Collapsible / Always-Accessible Style Strip (Color, Stroke Width, Fill, Grid, Zoom, Clear) */}
      <div
        className={`${
          showStyleDrawer ? "flex" : "hidden sm:flex"
        } items-center justify-between gap-2 px-2.5 py-1.5 border-b border-border/70 bg-background/80 overflow-x-auto no-scrollbar text-xs`}
      >
        <div className="flex items-center gap-2 shrink-0">
          {/* Color Swatches */}
          <div className="flex items-center gap-1.5">
            {COLOR_PALETTE.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setStrokeColor(c.value)}
                style={{ backgroundColor: c.value }}
                className={`w-6 h-6 sm:w-5 sm:h-5 rounded-full transition-transform cursor-pointer shrink-0 border border-border/50 ${
                  strokeColor === c.value
                    ? "scale-115 ring-2 ring-foreground ring-offset-1 ring-offset-background"
                    : "opacity-85 hover:opacity-100"
                }`}
                title={c.label}
                aria-label={c.label}
              />
            ))}
          </div>

          <div className="h-4 w-px bg-border shrink-0" />

          {/* Stroke Width */}
          <div className="flex items-center gap-0.5 bg-secondary/70 p-0.5 rounded-lg">
            {[
              { label: "İnce", w: 1.5 },
              { label: "Orta", w: 2.5 },
              { label: "Kalın", w: 4.5 },
              { label: "Fırça", w: 7.5 },
            ].map((item) => (
              <button
                key={item.w}
                type="button"
                onClick={() => setStrokeWidth(item.w)}
                className={`min-h-[32px] sm:min-h-[24px] px-2 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  strokeWidth === item.w
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="h-4 w-px bg-border shrink-0" />

          {/* Fill Style */}
          <div className="flex items-center gap-0.5 bg-secondary/70 p-0.5 rounded-lg">
            {(
              [
                { id: "none", label: "Boş" },
                { id: "semi", label: "Yarı" },
                { id: "solid", label: "Dolu" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFillStyle(f.id)}
                className={`min-h-[32px] sm:min-h-[24px] px-2 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  fillStyle === f.id
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Grid, Zoom, Reset & Clear */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              const nextMode = gridMode === "dots" ? "grid" : gridMode === "grid" ? "plain" : "dots";
              setGridMode(nextMode);
              onChange(serializeDrawingMarkdown({ version: 1, elements: dataRef.current.elements, gridMode: nextMode }));
            }}
            className="min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            title={`Arka plan: ${gridMode === "dots" ? "Noktalı" : gridMode === "grid" ? "Kareli" : "Düz"}`}
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(z + 0.25, 4))}
            className="min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            title="Yakınlaş"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(z - 0.25, 0.35))}
            className="min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            title="Uzaklaş"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
            title="Görünümü Sıfırla"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {confirmClear ? (
            <button
              type="button"
              onClick={() => {
                commitElements([]);
                setConfirmClear(false);
              }}
              onBlur={() => setConfirmClear(false)}
              className="min-h-[32px] sm:min-h-[26px] px-2 rounded-md bg-destructive text-destructive-foreground text-[11px] font-medium cursor-pointer whitespace-nowrap"
            >
              Temizle?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (data.elements.length > 0) setConfirmClear(true);
              }}
              disabled={data.elements.length === 0}
              className="min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive disabled:opacity-30 cursor-pointer"
              title="Tuvali Temizle"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Canvas Drawing Surface (touch-action: none prevents Safari/Chrome scroll & bounce during stylus ink) */}
      <div
        ref={surfaceRef}
        className="relative w-full flex-1 min-h-0 overflow-hidden touch-none"
        style={{
          height: fullFocus ? undefined : height,
          WebkitUserSelect: "none",
          WebkitTouchCallout: "none",
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
          onWheel={handleWheel}
          className={`w-full h-full touch-none block ${
            activeTool === "pan" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"
          }`}
        />

        {/* Inline Text Input Overlay */}
        {editingTextId && (
          <form
            onSubmit={handleTextSubmit}
            style={{
              position: "absolute",
              left: Math.max(8, Math.min(textInputPos.x * zoom + pan.x, canvasSize.width - 220)),
              top: Math.max(8, Math.min(textInputPos.y * zoom + pan.y, canvasSize.height - 52)),
            }}
            className="z-20 flex items-center gap-1.5 bg-background border border-foreground/30 p-1.5 rounded-lg shadow-lg"
          >
            <input
              type="text"
              value={textInputVal}
              onChange={(e) => setTextInputVal(e.target.value)}
              placeholder="Metin yazın..."
              className="px-2 py-1 text-base sm:text-xs bg-transparent border-none outline-none font-medium text-foreground w-40"
              autoFocus
            />
            <button
              type="submit"
              className="min-w-[34px] min-h-[34px] sm:min-w-[26px] sm:min-h-[26px] flex items-center justify-center bg-foreground text-background rounded-md cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        {/* Quiet Corner Indicator: Zoom & Stylus Hint */}
        <div className="absolute bottom-2 right-2 flex items-center gap-2 bg-background/85 backdrop-blur-xs px-2.5 py-1 rounded-md text-[11px] font-mono tabular-nums text-muted-foreground border border-border/70 pointer-events-none">
          <span>{Math.round(zoom * 100)}%</span>
          <span aria-hidden="true">·</span>
          <span>{data.elements.length} öğe</span>
          {penOnlyMode && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[hsl(var(--accent-tag))]">Kalem</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
