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
  Spacer,
  TableOfContents,
  Database,
  DatabaseRow,
  DatabaseComment,
  Image as BlokImage,
  File as BlokFile,
  Audio as BlokAudio,
  Video as BlokVideo,
  Embed,
  Bookmark,
  ColumnList,
  Column,
  TabsTool,
  TabTool,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  InlineCode,
  Link as BlokLink,
  Marker,
  Equation,
  SupSub,
  ClearFormat,
  Convert,
} from "@bloklabs/core/tools";
import { createReactBlock } from "@bloklabs/react";
import {
  BellRing,
  CalendarClock,
  PenTool,
  Network,
  ListTree,
  Pencil,
  Check,
} from "lucide-react";
import { API } from "@/lib/api";
import { uploadImage, uploadFile } from "@/lib/uploads";
import TimeSlotCard from "@/components/TimeSlotCard";
import { calculateDuration, TIME_SLOT_PRESET_COLORS, type TimeSlotData } from "@/lib/timeslot";
import DrawingViewer from "@/components/drawing/DrawingViewer";
import DrawingEditor from "@/components/drawing/DrawingEditor";
import MindmapViewer from "@/components/mindmap/MindmapViewer";
import MindmapEditor from "@/components/mindmap/MindmapEditor";
import OutlineViewer from "@/components/outline/OutlineViewer";
import OutlineEditor from "@/components/outline/OutlineEditor";
import { toast } from "sonner";

// ---------------------------------------------------------------------------
// Custom Inkwell React Blocks (native Notion-like Blok blocks)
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
    searchTerms: ["reminder", "hatırlatma", "alarm", "tarih", "uyarı"],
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
          className="my-2 flex items-start gap-3 px-3.5 py-2.5 rounded-lg border border-border bg-secondary/45 text-foreground"
          contentEditable={false}
        >
          <BellRing className="w-4 h-4 text-[hsl(var(--accent-tag))] mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-mono tabular-nums text-muted-foreground">{displayDate}</div>
            <div className="text-sm font-medium">{textVal || "Hatırlatma"}</div>
          </div>
        </div>
      );
    }

    return (
      <div
        className="my-2 flex flex-col sm:flex-row sm:items-center gap-2.5 px-3.5 py-2.5 rounded-lg border border-border bg-secondary/40 transition-colors focus-within:border-foreground/30"
        contentEditable={false}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 shrink-0">
          <BellRing className="w-4 h-4 text-[hsl(var(--accent-tag))]" />
          <input
            type="datetime-local"
            value={toDatetimeLocalValue(atVal)}
            onChange={(e) => {
              const raw = e.target.value;
              const iso = raw ? new Date(raw).toISOString() : "";
              commit({ at: iso, text: textVal });
            }}
            className="text-xs font-mono tabular-nums bg-background border border-border rounded px-2 py-1 text-foreground outline-none focus:border-foreground/40"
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
    searchTerms: ["timeslot", "zaman", "dilim", "program", "saat", "schedule"],
  },
  propSchema: {
    start: { default: "09:00" },
    end: { default: "10:00" },
    duration: { default: "1 saat" },
    title: { default: "Zaman Dilimi" },
    description: { default: "" },
    color: { default: "rgba(224, 122, 95, 1)" },
  },
  component: ({ data, commit, readOnly }) => {
    const [editing, setEditing] = useState(false);

    const slotData: TimeSlotData = {
      start: String(data.start || "09:00"),
      end: String(data.end || "10:00"),
      duration: String(
        data.duration || calculateDuration(String(data.start || ""), String(data.end || "")).durationText || ""
      ),
      title: String(data.title || "Zaman Dilimi"),
      description: String(data.description || ""),
      color: String(data.color || "rgba(224, 122, 95, 1)"),
    };

    if (readOnly || !editing) {
      return (
        <div className="my-2 relative group" contentEditable={false}>
          <TimeSlotCard data={slotData} />
          {!readOnly && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md border border-border bg-background/95 text-foreground hover:bg-muted cursor-pointer"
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
        className="my-2 p-3.5 rounded-lg border border-border bg-card space-y-2.5"
        contentEditable={false}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5" /> Zaman Dilimi
          </span>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-foreground text-background hover:opacity-90 cursor-pointer"
          >
            <Check className="w-3 h-3" /> Tamam
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input
            type="time"
            value={slotData.start}
            onChange={(e) => update({ start: e.target.value })}
            className="text-xs font-mono tabular-nums bg-background border border-border rounded px-2 py-1.5 text-foreground"
          />
          <input
            type="time"
            value={slotData.end}
            onChange={(e) => update({ end: e.target.value })}
            className="text-xs font-mono tabular-nums bg-background border border-border rounded px-2 py-1.5 text-foreground"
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
              className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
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

const DEFAULT_DRAWING_RAW = '{\n  "version": 1,\n  "elements": [],\n  "gridMode": "dots"\n}';

export const InkwellDrawingBlock = createReactBlock<RawEmbedData>({
  type: "drawing",
  toolbox: {
    title: "Çizim",
    icon: <PenTool className="w-4 h-4" />,
    searchTerms: ["drawing", "çizim", "eskiz", "canvas", "şema", "sketch", "whiteboard", "kalem", "pencil"],
  },
  propSchema: {
    raw: { default: DEFAULT_DRAWING_RAW },
  },
  component: ({ data, commit, readOnly }) => {
    const isFreshEmpty = (() => {
      try {
        const parsed = JSON.parse(data.raw || "{}");
        return !Array.isArray(parsed.elements) || parsed.elements.length === 0;
      } catch {
        return false;
      }
    })();
    const [editing, setEditing] = useState(!readOnly && isFreshEmpty);
    const [fullScreen, setFullScreen] = useState(false);
    const fenced = "```drawing\n" + (data.raw || "{}") + "\n```";
    const responsiveHeight =
      typeof window !== "undefined" && window.innerWidth < 640 ? 320 : 420;

    if (readOnly || !editing) {
      return (
        <div
          className="my-2.5 group relative inkwell-custom-block"
          contentEditable={false}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <DrawingViewer
            content={fenced}
            onEdit={readOnly ? undefined : () => setEditing(true)}
            height={typeof window !== "undefined" && window.innerWidth < 640 ? 240 : 280}
          />
        </div>
      );
    }

    return (
      <div
        className="my-2.5 rounded-xl border border-border bg-card overflow-hidden inkwell-custom-block"
        contentEditable={false}
        onKeyDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border/70 bg-secondary/40 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground truncate">
            <PenTool className="w-3.5 h-3.5 shrink-0" />
            <span>Çizim</span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setFullScreen(true)}
              className="min-h-[36px] sm:min-h-[28px] inline-flex items-center gap-1 px-2.5 text-xs rounded-md border border-border bg-background text-foreground hover:bg-secondary cursor-pointer whitespace-nowrap"
            >
              Tam Ekran
            </button>
            <button
              type="button"
              onClick={() => {
                setFullScreen(false);
                setEditing(false);
              }}
              className="min-h-[36px] sm:min-h-[28px] inline-flex items-center gap-1 px-3 text-xs rounded-md bg-foreground text-background hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" /> Bitti
            </button>
          </div>
        </div>
        <div className="p-1.5 sm:p-2">
          <DrawingEditor
            initialContent={fenced}
            onChange={(nextMd) => {
              const cleaned = nextMd.replace(/^```drawing\s*\n?/i, "").replace(/\n?```\s*$/, "");
              commit({ raw: cleaned });
            }}
            height={responsiveHeight}
            isFullFocus={fullScreen}
            onToggleFullFocus={() => setFullScreen((f) => !f)}
          />
        </div>
      </div>
    );
  },
});

const DEFAULT_MINDMAP_RAW = "# Ana Konu\n## Fikir 1\n- Alt madde\n## Fikir 2\n- Alt madde";

export const InkwellMindmapBlock = createReactBlock<RawEmbedData>({
  type: "mindmap",
  toolbox: {
    title: "Zihin Haritası",
    icon: <Network className="w-4 h-4" />,
    searchTerms: ["mindmap", "zihin", "harita", "diyagram", "fikir", "şema", "brainstorm"],
  },
  propSchema: {
    raw: { default: DEFAULT_MINDMAP_RAW },
  },
  component: ({ data, commit, readOnly }) => {
    const [editing, setEditing] = useState(false);
    const fenced = "```mindmap\n" + (data.raw || DEFAULT_MINDMAP_RAW) + "\n```";

    if (readOnly || !editing) {
      return (
        <div className="my-2.5 group relative" contentEditable={false}>
          <MindmapViewer content={fenced} onEdit={readOnly ? undefined : () => setEditing(true)} height={280} />
        </div>
      );
    }

    return (
      <div
        className="my-2.5 rounded-lg border border-border bg-card overflow-hidden"
        contentEditable={false}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-border/70 bg-secondary/40 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
            <Network className="w-3.5 h-3.5" /> Zihin Haritası Bloğu
          </span>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-foreground text-background hover:opacity-90 cursor-pointer"
          >
            <Check className="w-3 h-3" /> Bitti
          </button>
        </div>
        <div className="p-2">
          <MindmapEditor
            initialContent={fenced}
            onChange={(nextMd) => {
              const cleaned = nextMd.replace(/^```mindmap\s*\n?/i, "").replace(/\n?```\s*$/, "");
              commit({ raw: cleaned });
            }}
            height={420}
          />
        </div>
      </div>
    );
  },
});

const DEFAULT_OUTLINE_RAW = "- [ ] İlk ana madde\n  - [ ] Alt görev veya not\n- [ ] İkinci ana madde";

export const InkwellOutlineBlock = createReactBlock<RawEmbedData>({
  type: "outline",
  toolbox: {
    title: "Outline (Hiyerarşik)",
    icon: <ListTree className="w-4 h-4" />,
    searchTerms: ["outline", "hiyerarşi", "taslak", "ağaç", "tree", "madde", "görev"],
  },
  propSchema: {
    raw: { default: DEFAULT_OUTLINE_RAW },
  },
  component: ({ data, commit, readOnly }) => {
    const [editing, setEditing] = useState(false);
    const rawContent = data.raw || DEFAULT_OUTLINE_RAW;

    if (readOnly || !editing) {
      return (
        <div className="my-2.5" contentEditable={false} onKeyDown={(e) => e.stopPropagation()}>
          <OutlineViewer
            content={rawContent}
            onUpdateContent={readOnly ? undefined : (nextMd) => commit({ raw: nextMd })}
            onEdit={readOnly ? undefined : () => setEditing(true)}
          />
        </div>
      );
    }

    return (
      <div
        className="my-2.5 rounded-lg border border-border bg-card overflow-hidden"
        contentEditable={false}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-border/70 bg-secondary/40 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
            <ListTree className="w-3.5 h-3.5" /> Hiyerarşik Outline Bloğu
          </span>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-foreground text-background hover:opacity-90 cursor-pointer"
          >
            <Check className="w-3 h-3" /> Bitti
          </button>
        </div>
        <div className="p-2">
          <OutlineEditor
            initialContent={rawContent}
            onChange={(nextMd) => commit({ raw: nextMd })}
          />
        </div>
      </div>
    );
  },
});

// ---------------------------------------------------------------------------
// Shared media uploader helper
// ---------------------------------------------------------------------------

function getAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const token = localStorage.getItem("inkwell_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ---------------------------------------------------------------------------
// Complete Notion-like Blok tools registry for Inkwell (ALL built-in + custom)
// ---------------------------------------------------------------------------

export function createInkwellBlokTools(): NonNullable<BlokConfig["tools"]> {
  return {
    // --- Core Text & Structure ---
    paragraph: {
      class: Paragraph as any,
      inlineToolbar: true,
      config: {
        preserveBlank: true,
      },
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
      inlineToolbar: false,
    },
    table: {
      class: Table as any,
      inlineToolbar: true,
    },
    divider: Divider as any,
    spacer: Spacer as any,
    table_of_contents: TableOfContents as any,

    // --- Layout & Notion-like Organization ---
    column_list: ColumnList as any,
    column: Column as any,
    tabs: TabsTool as any,
    tab: TabTool as any,
    database: Database as any,
    "database-row": DatabaseRow as any,
    "database-comment": DatabaseComment as any,

    // --- Rich Media & Web ---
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
    audio: {
      class: BlokAudio as any,
      config: {
        captionPlaceholder: "Ses açıklaması...",
        uploader: {
          async uploadByFile(file: File) {
            try {
              const res = await uploadFile(file);
              return { url: res.url, fileName: res.filename || file.name };
            } catch (err: any) {
              toast.error(err?.response?.data?.detail || "Ses dosyası yüklenemedi");
              throw err;
            }
          },
          async uploadByUrl(url: string) {
            return { url };
          },
        },
      },
    },
    video: {
      class: BlokVideo as any,
      config: {
        captionPlaceholder: "Video açıklaması...",
        uploader: {
          async uploadByFile(file: File) {
            try {
              const res = await uploadFile(file);
              return { url: res.url, fileName: res.filename || file.name };
            } catch (err: any) {
              toast.error(err?.response?.data?.detail || "Video yüklenemedi");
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
    bookmark: {
      class: Bookmark as any,
      config: {
        endpoint: `${API}/blok/bookmark-meta`,
        headers: async () => getAuthHeaders(),
      },
    },

    // --- Inline Formatting & Math Tools ---
    convert: Convert as any,
    bold: Bold as any,
    italic: Italic as any,
    underline: Underline as any,
    strikethrough: Strikethrough as any,
    inlineCode: InlineCode as any,
    link: BlokLink as any,
    marker: Marker as any,
    equation: Equation as any,
    supSub: SupSub as any,
    clearFormat: ClearFormat as any,

    // --- Inkwell Visual & Productivity Blocks ---
    mindmap: InkwellMindmapBlock as any,
    drawing: InkwellDrawingBlock as any,
    outline: InkwellOutlineBlock as any,
    reminder: InkwellReminderBlock as any,
    timeslot: InkwellTimeSlotBlock as any,
  };
}
