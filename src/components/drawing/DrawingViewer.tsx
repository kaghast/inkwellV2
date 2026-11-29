import React, { useRef, useEffect, useState } from "react";
import { parseDrawingMarkdown, renderDrawingCanvas } from "./DrawingEditor";
import { ZoomIn, ZoomOut, RotateCcw, Download, Pencil } from "lucide-react";
import { toast } from "sonner";

export interface DrawingViewerProps {
  content: string;
  onEdit?: () => void;
  height?: number | string;
}

export default function DrawingViewer({ content, onEdit, height = 360 }: DrawingViewerProps) {
  const data = parseDrawingMarkdown(content);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [size, setSize] = useState({
    width: 640,
    height: typeof height === "number" ? height : 360,
  });

  // Touch pinch-zoom / pan state when zoomed
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; zoom: number; pan: { x: number; y: number } } | null>(null);
  const lastDragRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || 320;
      const h = typeof height === "number" ? height : el.clientHeight || 360;
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderDrawingCanvas(canvas, {
      elements: data.elements,
      gridMode: data.gridMode || "dots",
      pan,
      zoom,
      width: size.width,
      height: size.height,
    });
  }, [data, pan, zoom, size]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      pinchRef.current = {
        dist: Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1,
        zoom,
        pan: { ...pan },
      };
      lastDragRef.current = null;
    } else if (zoom > 1) {
      lastDragRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      setZoom(Math.max(0.5, Math.min(3, pinchRef.current.zoom * (dist / pinchRef.current.dist))));
    } else if (lastDragRef.current && zoom > 1) {
      const dx = e.clientX - lastDragRef.current.x;
      const dy = e.clientY - lastDragRef.current.y;
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      lastDragRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size === 0) lastDragRef.current = null;
  };

  const handleDownloadPNG = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `cizim-${Date.now()}.png`;
    a.click();
    toast.success("Çizim PNG olarak indirildi");
  };

  return (
    <div
      ref={wrapRef}
      className="relative border border-border rounded-xl bg-card overflow-hidden group"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className={`w-full block ${zoom > 1 ? "touch-none cursor-grab active:cursor-grabbing" : "touch-pan-y"}`}
        style={{ height: size.height }}
      />

      {/* Touch-friendly Floating Controls (always reachable on mobile/tablet) */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-background/92 backdrop-blur-md px-1.5 py-1 rounded-lg border border-border shadow-sm opacity-100 sm:opacity-80 sm:group-hover:opacity-100 transition-opacity">
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="min-h-[36px] sm:min-h-[28px] flex items-center gap-1.5 text-xs px-3 sm:px-2.5 bg-foreground text-background font-medium rounded-md hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Çiz</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(z + 0.25, 3))}
          className="min-w-[36px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md cursor-pointer"
          title="Yakınlaş"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(z - 0.25, 0.5))}
          className="min-w-[36px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md cursor-pointer"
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
          className="min-w-[36px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md cursor-pointer"
          title="Görünümü Sıfırla"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleDownloadPNG}
          className="min-w-[36px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md cursor-pointer"
          title="PNG Olarak İndir"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      </div>

      {data.elements.length === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-muted-foreground pointer-events-none space-y-2">
          <p className="text-sm font-medium text-foreground/80">Çizim alanı hazır</p>
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="pointer-events-auto min-h-[44px] px-4 rounded-lg bg-secondary border border-border text-xs font-medium text-foreground hover:bg-secondary/80 cursor-pointer"
            >
              Kalem veya dokunarak çizmeye başla
            </button>
          )}
        </div>
      )}
    </div>
  );
}
