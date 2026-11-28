import React, { useState } from "react";
import type { BlokConfig } from "@bloklabs/core";
import {
  Paragraph,
  Header,
  List,
  Table,
  Toggle,
  Callout,
  Quote,
  Code,
  Divider,
  Image as BlokImage,
  File as BlokFile,
  Embed,
  Bookmark,
  Columns,
  Tabs,
} from "@bloklabs/core/tools";
import { createReactBlock } from "@bloklabs/react";
import { BellRing, CalendarClock, PenTool, Network, Pencil, Check } from "lucide-react";
import { uploadImage, uploadFile } from "@/lib/uploads";
import TimeSlotCard from "@/components/TimeSlotCard";
import { calculateDuration, TIME_SLOT_PRESET_COLORS, type TimeSlotData } from "@/lib/timeslot";
import DrawingViewer from "@/components/drawing/DrawingViewer";
import DrawingEditor from "@/components/drawing/DrawingEditor";
import MindmapViewer from "@/components/mindmap/MindmapViewer";
import MindmapEditor from "@/components/mindmap/MindmapEditor";
import { toast } from "sonner";

// ---------------------------------------------------------------------------
// Custom Inkwell React Blocks (native Blok blocks via createReactBlock)
// ---------------------------------------------------------------------------

type ReminderBlockData = {
  at: string;
  text: string;
};

function toDatetimeLocalValue(iso: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso.slice(0, 16);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return "";
  }
}

export const InkwellReminderBlock = createReactBlock<ReminderBlockData>({
  type: "reminder",
  toolbox: {
    title: "Hatırlatma",
    icon: <BellRing className="w-4 h-4" />,
  },
  propSchema: {
    at: { default: "" },
    text: { default: "Hatırlatma" },
  },
  component: ({ data, commit, readOnly }) => {
    const atVal = data.at || "";
    const textVal = data.text ?? "";
    const displayDate = atVal
      ? (() => {
          const d = new Date(atVal);
          return isNaN(d.getTime())
            ? atVal
            : d.toLocaleString("tr-TR", {
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              });
        })()
      : "Tarih seçilmedi";

    if (readOnly) {
      return (
        <div
          className="my-2 flex items-start gap-3 px-3.5 py-2.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-foreground"
          contentEditable={false}
        >
          <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300">{displayDate}</div>
            <div className="text-sm font-medium">{textVal || "Hatırlatma"}</div>
          </div>
        </div>
      );
    }

    return (
      <div
        className="my-2 flex flex-col sm:flex-row sm:items-center gap-2.5 px-3.5 py-2.5 rounded-md border border-amber-500/35 bg-amber-500/10"
        contentEditable={false}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 shrink-0">
          <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <input
            type="datetime-local"
            value={toDatetimeLocalValue(atVal)}
            onChange={(e) => {
              const raw = e.target.value;
              const iso = raw ? new Date(raw).toISOString() : "";
              commit({ at: iso, text: textVal });
            }}
            className="text-xs font-mono bg-background/80 border border-border rounded px-2 py-1 text-foreground outline-none focus:border-foreground/40"
          />
        </div>
        <input
          type="text"
          value={textVal}
          placeholder="Hatırlatma metni..."
          onChange={(e) => commit({ at: atVal, text: e.target.value })}
          className="flex-1 min-w-0 text-sm bg-transparent border-b border-transparent focus:border-border outline-none text-foreground placeholder:text-muted-foreground"
        />
      </div>
    );
  },
});

interface TimeSlotBlockData extends TimeSlotData {
  [key: string]: unknown;
}

export const InkwellTimeSlotBlock = createReactBlock<TimeSlotBlockData>({
  type: "timeslot",
  toolbox: {
    title: "Zaman Dilimi",
    icon: <CalendarClock className="w-4 h-4" />,
  },
  propSchema: {
    start: { default: "09:00" },
    end: { default: "10:00" },
    duration: { default: "1 saat" },
    title: { default: "Zaman Dilimi" },
    description: { default: "" },
    color: { default: "rgba(59, 130, 246, 1)" },
  },
  component: ({ data, commit, readOnly }) => {
    const [editing, setEditing] = useState(false);

    const slotData: TimeSlotData = {
      start: String(data.start || "09:00"),
      end: String(data.end || "10:00"),
      duration: String(data.duration || calculateDuration(String(data.start || ""), String(data.end || "")).durationText || ""),
      title: String(data.title || "Zaman Dilimi"),
      description: String(data.description || ""),
      color: String(data.color || "rgba(59, 130, 246, 1)"),
    };

    if (readOnly || !editing) {
      return (
        <div className="my-2 relative group" contentEditable={false}>
          <TimeSlotCard data={slotData} />
          {!readOnly && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-border bg-background/90 text-foreground hover:bg-muted"
            >
              <Pencil className="w-3 h-3" /> Düzenle
            </button>
          )}
        </div>
      );
    }

    const update = (patch: Partial<TimeSlotData>) => {
      const next = { ...slotData, ...patch };
      if (next.start && next.end) {
        const calc = calculateDuration(next.start, next.end);
        if (calc.durationText) next.duration = calc.durationText;
      }
      commit(next);
    };

    return (
      <div
        className="my-2 p-3 rounded-md border border-border bg-card space-y-2.5"
        contentEditable={false}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5" /> Zaman Dilimi
          </span>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded bg-foreground text-background hover:opacity-90"
          >
            <Check className="w-3 h-3" /> Tamam
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input
            type="time"
            value={slotData.start}
            onChange={(e) => update({ start: e.target.value })}
            className="text-xs font-mono bg-background border border-border rounded px-2 py-1.5 text-foreground"
          />
          <input
            type="time"
            value={slotData.end}
            onChange={(e) => update({ end: e.target.value })}
            className="text-xs font-mono bg-background border border-border rounded px-2 py-1.5 text-foreground"
          />
          <input
            type="text"
            value={slotData.title}
            placeholder="Başlık..."
            onChange={(e) => update({ title: e.target.value })}
            className="col-span-2 text-xs bg-background border border-border rounded px-2 py-1.5 text-foreground"
          />
        </div>
        <input
          type="text"
          value={slotData.description || ""}
          placeholder="Açıklama (opsiyonel)..."
          onChange={(e) => update({ description: e.target.value })}
          className="w-full text-xs bg-background border border-border rounded px-2 py-1.5 text-foreground"
        />
        <div className="flex items-center gap-1.5 flex-wrap">
          {TIME_SLOT_PRESET_COLORS.map((c) => (
            <button
              key={c.name}
              type="button"
              title={c.name}
              onClick={() => update({ color: c.rgba })}
              className={`w-4 h-4 rounded-full border transition-transform ${
                slotData.color === c.rgba ? "scale-125 ring-2 ring-foreground/40" : "border-border"
              }`}
              style={{ backgroundColor: c.rgba }}
            />
          ))}
        </div>
      </div>
    );
  },
});

type RawEmbedData = {
  raw: string;
};

export const InkwellDrawingBlock = createReactBlock<RawEmbedData>({
  type: "drawing",
  toolbox: {
    title: "Çizim",
    icon: <PenTool className="w-4 h-4" />,
  },
  propSchema: {
    raw: { default: '{\n  "version": 1,\n  "elements": [],\n  "gridMode": "dots"\n}' },
  },
  component: ({ data, commit, readOnly }) => {
    const [editing, setEditing] = useState(false);
    const fenced = "```drawing\n" + (data.raw || "{}") + "\n```";

    if (readOnly || !editing) {
      return (
        <div className="my-2" contentEditable={false}>
          <DrawingViewer content={fenced} onEdit={readOnly ? undefined : () => setEditing(true)} height={240} />
        </div>
      );
    }

    return (
      <div className="my-2 space-y-2" contentEditable={false} onKeyDown={(e) => e.stopPropagation()}>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-foreground text-background hover:opacity-90"
          >
            <Check className="w-3 h-3" /> Çizimi Kapat
          </button>
        </div>
        <DrawingEditor
          initialContent={fenced}
          onChange={(nextMd) => {
            const cleaned = nextMd.replace(/^```drawing\s*\n?/i, "").replace(/\n?```\s*$/, "");
            commit({ raw: cleaned });
          }}
          height={380}
        />
      </div>
    );
  },
});

export const InkwellMindmapBlock = createReactBlock<RawEmbedData>({
  type: "mindmap",
  toolbox: {
    title: "Zihin Haritası",
    icon: <Network className="w-4 h-4" />,
  },
  propSchema: {
    raw: { default: "# Ana Konu\n## Fikir 1\n- Alt madde\n## Fikir 2\n- Alt madde" },
  },
  component: ({ data, commit, readOnly }) => {
    const [editing, setEditing] = useState(false);
    const fenced = "```mindmap\n" + (data.raw || "") + "\n```";

    if (readOnly || !editing) {
      return (
        <div className="my-2" contentEditable={false}>
          <MindmapViewer content={fenced} onEdit={readOnly ? undefined : () => setEditing(true)} height={260} />
        </div>
      );
    }

    return (
      <div className="my-2 space-y-2" contentEditable={false} onKeyDown={(e) => e.stopPropagation()}>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-foreground text-background hover:opacity-90"
          >
            <Check className="w-3 h-3" /> Zihin Haritasını Kapat
          </button>
        </div>
        <MindmapEditor
          initialContent={fenced}
          onChange={(nextMd) => {
            const cleaned = nextMd.replace(/^```mindmap\s*\n?/i, "").replace(/\n?```\s*$/, "");
            commit({ raw: cleaned });
          }}
          height={380}
        />
      </div>
    );
  },
});

// ---------------------------------------------------------------------------
// Complete Blok tools registry for Inkwell
// ---------------------------------------------------------------------------

export function createInkwellBlokTools(): NonNullable<BlokConfig["tools"]> {
  return {
    paragraph: {
      class: Paragraph as any,
      inlineToolbar: true,
    },
    header: {
      class: Header as any,
      inlineToolbar: true,
      config: {
        levels: [1, 2, 3, 4],
        defaultLevel: 2,
      },
    },
    list: {
      class: List as any,
      inlineToolbar: true,
    },
    table: {
      class: Table as any,
      inlineToolbar: true,
    },
    toggle: {
      class: Toggle as any,
      inlineToolbar: true,
    },
    callout: {
      class: Callout as any,
      inlineToolbar: true,
    },
    quote: {
      class: Quote as any,
      inlineToolbar: true,
    },
    code: {
      class: Code as any,
    },
    divider: Divider as any,
    image: {
      class: BlokImage as any,
      config: {
        captionPlaceholder: "Görsel açıklaması...",
        uploader: {
          async uploadByFile(file: File) {
            try {
              const res = await uploadImage(file);
              return { url: res.url, fileName: res.filename || file.name };
            } catch (err: any) {
              toast.error(err?.response?.data?.detail || "Görsel yüklenemedi");
              throw err;
            }
          },
          async uploadByUrl(url: string) {
            return { url };
          },
        },
      },
    },
    file: {
      class: BlokFile as any,
      config: {
        captionPlaceholder: "Dosya açıklaması...",
        uploader: {
          async uploadByFile(file: File) {
            try {
              const res = await uploadFile(file);
              return {
                url: res.url,
                fileName: res.filename || file.name,
                size: res.size ?? file.size,
                mimeType: res.content_type || file.type,
              };
            } catch (err: any) {
              toast.error(err?.response?.data?.detail || "Dosya yüklenemedi");
              throw err;
            }
          },
          async uploadByUrl(url: string) {
            return { url };
          },
        },
      },
    },
    embed: Embed as any,
    bookmark: Bookmark as any,
    columns: Columns as any,
    tabs: Tabs as any,
    reminder: InkwellReminderBlock as any,
    timeslot: InkwellTimeSlotBlock as any,
    drawing: InkwellDrawingBlock as any,
    mindmap: InkwellMindmapBlock as any,
  };
}
