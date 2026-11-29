import React, { ReactNode, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { OutputBlockData } from "@bloklabs/core";
import { useFilter } from "@/contexts/FilterContext";
import {
  BellRing,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Database as DatabaseIcon,
  Download,
  ExternalLink,
  FileText,
  List as ListIcon,
  Loader2,
  MoreHorizontal,
  Volume2,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { highlightText } from "@/lib/highlight";
import { inspectBlokLists, type Signifier, type TaskState } from "@/lib/tasks";
import {
  getActiveSidebarDragItem,
  parseSidebarDragPayload,
  richTextToPlain,
  setActiveSidebarDragItem,
  type BlockMetaToken,
  type BlokDocument,
  type RichTextSegment,
  type SidebarDropItem,
} from "@/lib/blokContent";
import { isGmap, isYoutube, extractYoutubeId } from "@/lib/blocks";
import TimeSlotCard from "@/components/TimeSlotCard";
import DrawingViewer from "@/components/drawing/DrawingViewer";
import MindmapViewer from "@/components/mindmap/MindmapViewer";
import OutlineViewer from "@/components/outline/OutlineViewer";
import { InlineLink, LinkPreviewCard } from "@/components/LinkPreview";
import type { TimeSlotData } from "@/lib/timeslot";
import { TAG_WITH_VALUE_RE } from "@/lib/tagValues";

const TAG_RE = TAG_WITH_VALUE_RE;
const MEN_RE = /(?<!\S)@([a-zA-Z0-9_\-ğüşıöçĞÜŞİÖÇ]+)(?=$|[\s.,;:!?\]})"'])/gu;
const WIKI_RE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/gu;
const SIGNIFIER_RE = /^\s*[!?](?=\s)\s*/;
const BOX_PREFIX_RE = /^\s*\[[ xX<>oO-]\]\s*/;

function isSafeHref(url: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return true;
  return /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
}

function isSafeEmbedUrl(url: string): boolean {
  if (!url) return false;
  return /^https:\/\//i.test(url.trim());
}

function WikiLinkChip({ target, label }: { target: string; label?: string }) {
  const displayText = label || target;
  return (
    <Link
      to={`/note/${encodeURIComponent(target.trim())}`}
      className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-primary/10 hover:bg-primary/20 text-primary font-medium text-[0.92em] border border-primary/25 transition-all no-underline align-baseline cursor-pointer break-all [overflow-wrap:anywhere]"
      title={`İlişkili Not: ${displayText}`}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="opacity-60 text-[0.8em]">[[</span>
      <span className="underline decoration-primary/40 underline-offset-2">{displayText}</span>
      <span className="opacity-60 text-[0.8em]">]]</span>
    </Link>
  );
}

function TagLinkChip({ name, value }: { name: string; value?: string | null }) {
  const { tryAddFilter } = useFilter();
  const cleanName = name.toLowerCase();
  const trimmedVal = value !== undefined && value !== null ? value.trim() : "";
  return (
    <Link
      to={`/tag/${encodeURIComponent(cleanName)}`}
      className="inline-tag"
      onClick={(e) => {
        if (tryAddFilter("tag", cleanName, e)) e.preventDefault();
      }}
    >
      <span>#{name}</span>
      {trimmedVal && (
        <span className="ml-0.5 font-mono text-[0.85em] opacity-80">({trimmedVal})</span>
      )}
    </Link>
  );
}

function MentionLinkChip({ name }: { name: string }) {
  const { tryAddFilter } = useFilter();
  return (
    <Link
      to={`/person/${encodeURIComponent(name)}`}
      className="inline-mention"
      onClick={(e) => {
        if (tryAddFilter("person", name, e)) e.preventDefault();
      }}
    >
      @{name}
    </Link>
  );
}

function LocationLinkChip({ id, label }: { id?: string; label: string }) {
  const { tryAddFilter } = useFilter();
  const cleanLabel = label.replace(/^📍\s*/, "").trim() || "Konum";
  if (!id) {
    return <span className="text-xs text-muted-foreground">📍 {cleanLabel}</span>;
  }
  return (
    <Link
      to={`/location/${encodeURIComponent(id)}`}
      className="text-xs text-primary hover:underline inline-flex items-center gap-0.5"
      onClick={(e) => {
        e.stopPropagation();
        if (tryAddFilter("location", id, e)) e.preventDefault();
      }}
    >
      <span>📍 {cleanLabel}</span>
    </Link>
  );
}

function BlockTokensBar({
  tokens,
  onRemove,
}: {
  tokens: BlockMetaToken[];
  onRemove?: (idx: number) => void;
}) {
  if (!tokens || tokens.length === 0) return null;
  return (
    <div
      className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground not-prose"
      data-testid="block-meta-tokens"
    >
      {tokens.map((tok, idx) => (
        <span key={`${tok.type}-${tok.text}-${idx}`} className="group/tok inline-flex items-center gap-1">
          {idx > 0 && (
            <span className="text-border select-none" aria-hidden="true">
              ·
            </span>
          )}
          {tok.type === "tag" ? (
            (() => {
              const m = tok.text.match(/^#([^\s(]+)(?:\(([^()]+)\))?/);
              const tagName = (m?.[1] || tok.label || tok.text.replace(/^#/, "")).trim();
              const tagVal = m?.[2]?.trim() || null;
              return <TagLinkChip name={tagName} value={tagVal} />;
            })()
          ) : tok.type === "person" ? (
            <MentionLinkChip name={tok.label || tok.text.replace(/^@/, "")} />
          ) : tok.type === "location" ? (
            <LocationLinkChip id={tok.id} label={tok.label || tok.text} />
          ) : (
            <span className="text-foreground/85">{tok.text}</span>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(idx);
              }}
              className="opacity-0 group-hover/tok:opacity-100 focus:opacity-100 text-muted-foreground hover:text-destructive transition-opacity p-0.5 cursor-pointer"
              title="Bloktan kaldır"
              aria-label="Bloktan kaldır"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

/** Transform plain text into React nodes with #tag, #tag(val), @mention, [[wikilink]], and search highlighting. */
function renderDecoratedText(text: string, highlight?: string, keyPrefix = "t"): ReactNode[] {
  if (!text) return [];
  const combined = new RegExp(
    `(${WIKI_RE.source})|(${TAG_RE.source})|(${MEN_RE.source})`,
    "gu"
  );
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = combined.exec(text)) !== null) {
    if (m.index > last) {
      const chunk = text.slice(last, m.index);
      out.push(
        <React.Fragment key={`${keyPrefix}-p-${idx++}`}>
          {highlight ? highlightText(chunk, highlight) : chunk}
        </React.Fragment>
      );
    }
    if (m[1]) {
      out.push(<WikiLinkChip key={`${keyPrefix}-w-${idx++}`} target={m[2]} label={m[3]} />);
    } else if (m[4]) {
      // TAG_RE has 2 capture groups: m[5] = tag name, m[6] = optional value inside (...)
      out.push(<TagLinkChip key={`${keyPrefix}-t-${idx++}`} name={m[5]} value={m[6]} />);
    } else if (m[7]) {
      out.push(<MentionLinkChip key={`${keyPrefix}-m-${idx++}`} name={m[8]} />);
    }
    last = m.index + m[0].length;
  }

  if (last < text.length) {
    const tail = text.slice(last);
    out.push(
      <React.Fragment key={`${keyPrefix}-e-${idx++}`}>
        {highlight ? highlightText(tail, highlight) : tail}
      </React.Fragment>
    );
  }
  return out;
}

/** Render Blok RichText (RichTextSegment[] or plain/HTML string) with full mark & Inkwell token support. */
function renderRichText(
  rt: unknown,
  opts: { highlight?: string; stripPrefixRe?: RegExp } = {}
): ReactNode {
  if (!rt) return null;

  let segments: RichTextSegment[];
  if (typeof rt === "string") {
    const clean = rt.includes("<") ? richTextToPlain(rt) : rt;
    segments = [{ text: clean }];
  } else if (Array.isArray(rt)) {
    segments = rt
      .map((s) => (typeof s === "string" ? { text: s } : (s as RichTextSegment)))
      .filter((s) => s && typeof s.text === "string");
  } else {
    return null;
  }

  // Optionally strip leading box/signifier prefix from the first non-empty text segment
  if (opts.stripPrefixRe && segments.length > 0) {
    let stripped = false;
    segments = segments.map((seg) => {
      if (stripped || !seg.text) return seg;
      stripped = true;
      return { ...seg, text: seg.text.replace(opts.stripPrefixRe!, "") };
    });
  }

  return segments.map((seg, i) => {
    const m = seg.marks || {};
    const content: ReactNode = m.code
      ? seg.text
      : renderDecoratedText(seg.text, opts.highlight, `rt-${i}`);

    let node: ReactNode = content;
    if (m.code) {
      node = <code className="font-mono text-[0.88em] px-1 py-0.5 rounded bg-muted">{node}</code>;
    }
    if (m.bold) node = <strong>{node}</strong>;
    if (m.italic) node = <em>{node}</em>;
    if (m.underline) node = <u>{node}</u>;
    if (m.strikethrough) node = <s>{node}</s>;
    if (m.superscript) node = <sup>{node}</sup>;
    if (m.subscript) node = <sub>{node}</sub>;

    if (m.color || m.backgroundColor) {
      node = (
        <span
          style={{
            color: typeof m.color === "string" ? m.color : undefined,
            backgroundColor: typeof m.backgroundColor === "string" ? m.backgroundColor : undefined,
            padding: m.backgroundColor ? "0 3px" : undefined,
            borderRadius: m.backgroundColor ? "3px" : undefined,
          }}
        >
          {node}
        </span>
      );
    }

    if (m.link && typeof m.link.href === "string" && isSafeHref(m.link.href)) {
      const href = m.link.href;
      if (/^https?:\/\//i.test(href)) {
        node = <InlineLink href={href}>{node}</InlineLink>;
      } else {
        node = (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-primary underline underline-offset-2"
          >
            {node}
          </a>
        );
      }
    }

    return <React.Fragment key={i}>{node}</React.Fragment>;
  });
}

function SignifierBadge({ s }: { s?: Signifier }) {
  if (!s) return null;
  return s === "priority" ? (
    <span
      className="mr-1 inline-flex h-4 min-w-4 items-center justify-center rounded bg-red-500/15 px-1 text-[10px] font-bold text-red-600 dark:text-red-400"
      title="Öncelikli"
      aria-label="Öncelikli"
      data-testid="signifier-priority"
    >
      !
    </span>
  ) : (
    <span
      className="mr-1 inline-flex h-4 min-w-4 items-center justify-center rounded bg-sky-500/15 px-1 text-[10px] font-bold text-sky-600 dark:text-sky-400"
      title="Araştırılacak"
      aria-label="Araştırılacak"
      data-testid="signifier-explore"
    >
      ?
    </span>
  );
}

function TaskStateMenu({
  state,
  disabled,
  onPick,
  idx,
  onCard,
}: {
  state: TaskState;
  disabled: boolean;
  onPick: (s: TaskState) => void;
  idx: number;
  onCard?: () => void;
}) {
  const items: Array<{ s: TaskState; label: string }> = [
    { s: "done", label: "Tamamlandı" },
    { s: "migrated", label: "Taşındı  ›" },
    { s: "scheduled", label: "İleriye planlandı  ‹" },
    { s: "cancelled", label: "İptal" },
    { s: "open", label: "Yeniden aç" },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          onClick={(e) => e.stopPropagation()}
          className="ml-auto mt-0.5 h-5 w-5 shrink-0 inline-flex items-center justify-center rounded text-muted-foreground opacity-0 group-hover/task:opacity-100 focus:opacity-100 hover:bg-muted hover:text-foreground transition-opacity"
          aria-label="Görev durumu"
          data-testid={`task-state-menu-${idx}`}
        >
          <MoreHorizontal className="w-3.5 h-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {items
          .filter((i) => i.s !== state)
          .map((i) => (
            <DropdownMenuItem key={i.s} onClick={() => onPick(i.s)} className="text-xs">
              {i.label}
            </DropdownMenuItem>
          ))}
        {onCard && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onCard} className="text-xs" data-testid={`task-to-card-${idx}`}>
              Kanban kartı yap
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LightboxImage({ url, caption, alt }: { url: string; caption?: string; alt?: string }) {
  const [open, setOpen] = useState(false);
  if (!isSafeHref(url)) return null;
  return (
    <>
      <figure className="my-3 not-prose">
        <img
          src={url}
          alt={alt || caption || "Görsel"}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
          className="max-w-full rounded-md border border-border cursor-zoom-in hover:opacity-95 transition-opacity max-h-[480px] object-contain"
          loading="lazy"
        />
        {caption && <figcaption className="text-xs text-muted-foreground mt-1.5">{caption}</figcaption>}
      </figure>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl p-2 bg-background border-border">
          <DialogHeader className="sr-only">
            <DialogTitle>{caption || alt || "Görsel önizleme"}</DialogTitle>
          </DialogHeader>
          <div className="relative flex items-center justify-center">
            <img src={url} alt={alt || caption || "Görsel"} className="max-h-[82vh] max-w-full object-contain rounded" />
          </div>
          {caption && <p className="text-xs text-center text-muted-foreground pb-1">{caption}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}

function CodeBlockView({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  const langLabel = language && language !== "plain text" ? language : "";

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(code || "").then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="my-2.5 rounded-md border border-border bg-muted/70 overflow-hidden not-prose">
      <div className="flex items-center justify-between px-3 py-1 border-b border-border/60 bg-secondary/50 text-[11px] font-mono text-muted-foreground">
        <span>{langLabel || "kod"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? "Kopyalandı" : "Kopyala"}</span>
        </button>
      </div>
      <pre className="!m-0 !p-3 !bg-transparent overflow-x-auto text-xs font-mono leading-relaxed">
        <code className="!bg-transparent !p-0">{code}</code>
      </pre>
    </div>
  );
}

function ToggleBlockView({
  block,
  childrenBlocks,
  renderChild,
  highlight,
}: {
  block: OutputBlockData;
  childrenBlocks: OutputBlockData[];
  renderChild: (b: OutputBlockData, idx: number) => ReactNode;
  highlight?: string;
}) {
  const [open, setOpen] = useState(Boolean((block.data as any)?.isOpen ?? true));
  return (
    <div className="my-2 rounded-md border border-border/70 bg-card/40">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="w-full flex items-center gap-2 px-3 py-2 text-left font-medium text-sm text-foreground hover:bg-muted/40 transition-colors"
      >
        {open ? <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />}
        <span className="flex-1 min-w-0">{renderRichText((block.data as any)?.text, { highlight })}</span>
      </button>
      {open && childrenBlocks.length > 0 && (
        <div className="pl-7 pr-3 pb-2.5 pt-0.5 space-y-1">
          {childrenBlocks.map((child, idx) => renderChild(child, idx))}
        </div>
      )}
    </div>
  );
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function TabsBlockView({
  tabBlocks,
  childrenByParent,
  renderChild,
}: {
  tabBlocks: OutputBlockData[];
  childrenByParent: Map<string, OutputBlockData[]>;
  renderChild: (b: OutputBlockData, idx: number) => ReactNode;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  if (tabBlocks.length === 0) return null;
  const safeIdx = Math.min(activeIdx, tabBlocks.length - 1);
  const currentTab = tabBlocks[safeIdx];
  const currentKids = currentTab?.id ? childrenByParent.get(currentTab.id) || [] : [];

  return (
    <div className="my-3 rounded-lg border border-border bg-card/40 overflow-hidden not-prose">
      <div className="flex items-center gap-1 px-2 pt-2 border-b border-border/70 bg-secondary/35 overflow-x-auto no-scrollbar">
        {tabBlocks.map((tab, i) => {
          const td: any = tab.data || {};
          const label = String(td.label || td.title || `Sekme ${i + 1}`);
          const active = i === safeIdx;
          return (
            <button
              key={tab.id || i}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveIdx(i);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? "border-foreground text-foreground bg-background/70"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="p-3 space-y-1 prose-paper">
        {currentKids.length > 0 ? (
          currentKids.map((child, idx) => renderChild(child, idx))
        ) : (
          <p className="text-xs text-muted-foreground">Boş sekme</p>
        )}
      </div>
    </div>
  );
}

function DatabaseBlockView({
  block,
  rowBlocks,
}: {
  block: OutputBlockData;
  rowBlocks: OutputBlockData[];
}) {
  const d: any = block.data || {};
  const title = richTextToPlain(d.title).trim() || "Veritabanı";
  const schema: any[] = Array.isArray(d.schema) ? d.schema : [];
  const visibleProps = schema.filter((p) => p && p.id).slice(0, 6);

  const formatPropVal = (prop: any, rowData: any): string => {
    if (prop.type === "title") {
      return richTextToPlain(rowData?.title).trim() || "—";
    }
    const val = rowData?.properties?.[prop.id];
    if (val === null || val === undefined || val === "") return "—";
    if (typeof val === "boolean") return val ? "✓" : "—";
    if (Array.isArray(val)) {
      const options: any[] = prop?.config?.options || [];
      return val
        .map((v) => options.find((o) => o.id === v)?.label || String(v))
        .join(", ");
    }
    if (typeof val === "string" && prop?.config?.options) {
      const opt = prop.config.options.find((o: any) => o.id === val);
      if (opt?.label) return opt.label;
    }
    if (typeof val === "object") {
      return richTextToPlain(val) || JSON.stringify(val);
    }
    return String(val);
  };

  return (
    <div className="my-3 rounded-lg border border-border bg-card/50 overflow-hidden not-prose">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border/70 bg-secondary/40">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <DatabaseIcon className="w-3.5 h-3.5 text-muted-foreground" />
          {title}
        </span>
        <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
          {rowBlocks.length} kayıt
        </span>
      </div>
      {rowBlocks.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            {visibleProps.length > 0 && (
              <thead>
                <tr className="border-b border-border/60 bg-secondary/20">
                  {visibleProps.map((prop) => (
                    <th
                      key={prop.id}
                      className="px-3 py-1.5 text-left font-medium text-muted-foreground whitespace-nowrap"
                    >
                      {prop.name || prop.type}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {rowBlocks.map((row, ri) => (
                <tr key={row.id || ri} className="border-b last:border-b-0 border-border/40">
                  {visibleProps.length > 0 ? (
                    visibleProps.map((prop) => (
                      <td key={prop.id} className="px-3 py-1.5 text-foreground align-top">
                        {formatPropVal(prop, row.data)}
                      </td>
                    ))
                  ) : (
                    <td className="px-3 py-1.5 text-foreground">
                      {richTextToPlain((row.data as any)?.title) || `Kayıt ${ri + 1}`}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="px-3 py-3 text-xs text-muted-foreground">Henüz kayıt eklenmedi</div>
      )}
    </div>
  );
}

export interface BlokNoteViewProps {
  doc: BlokDocument;
  onTaskToggle?: (taskIndex: number, next: boolean | TaskState) => void | Promise<void>;
  onTaskToCard?: (taskIndex: number) => void | Promise<void>;
  /** Optional callback to update an interactive block's data (e.g. Outline checkboxes) in read mode. */
  onUpdateBlock?: (blockId: string, nextData: Record<string, any>) => void | Promise<void>;
  /** Optional callback when a sidebar item (#tag, @person, location, emoji, phrase) is dropped onto a specific block (or null for a new block). */
  onDropOnBlock?: (blockId: string | null, item: SidebarDropItem) => void | Promise<void>;
  highlight?: string;
}

export default function BlokNoteView({
  doc,
  onTaskToggle,
  onTaskToCard,
  onUpdateBlock,
  onDropOnBlock,
  highlight,
}: BlokNoteViewProps) {
  const [pendingIdx, setPendingIdx] = useState<number | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | "__new__" | null>(null);

  const isSidebarDragEvent = (e: React.DragEvent): boolean => {
    if (getActiveSidebarDragItem()) return true;
    const types = Array.from(e.dataTransfer?.types || []);
    return types.includes("application/json");
  };

  const resolveDroppedSidebarItem = (e: React.DragEvent): SidebarDropItem | null => {
    const raw = e.dataTransfer?.getData("application/json") || "";
    const parsed = parseSidebarDragPayload(raw);
    const fallback = getActiveSidebarDragItem();
    setActiveSidebarDragItem(null);
    return parsed || fallback;
  };

  const activeDragPreview = dragOverTarget ? getActiveSidebarDragItem() : null;

  const byId = useMemo(() => {
    const map = new Map<string, OutputBlockData>();
    for (const b of doc.blocks) {
      if (b.id) map.set(b.id, b);
    }
    return map;
  }, [doc.blocks]);

  const childrenByParent = useMemo(() => {
    const map = new Map<string, OutputBlockData[]>();
    for (const b of doc.blocks) {
      if (b.parent) {
        const list = map.get(b.parent) || [];
        list.push(b);
        map.set(b.parent, list);
      }
    }
    return map;
  }, [doc.blocks]);

  const listMetaByBlockIndex = useMemo(() => {
    const map = new Map<number, ReturnType<typeof inspectBlokLists>[number]>();
    for (const item of inspectBlokLists(doc)) {
      map.set(item.blockIndex, item);
    }
    return map;
  }, [doc]);

  const blockIndexById = useMemo(() => {
    const map = new Map<string, number>();
    doc.blocks.forEach((b, i) => {
      if (b.id) map.set(b.id, i);
    });
    return map;
  }, [doc.blocks]);

  async function handleTaskAction(idx: number, next: boolean | TaskState) {
    if (pendingIdx !== null || !onTaskToggle) return;
    setPendingIdx(idx);
    try {
      await Promise.resolve(onTaskToggle(idx, next));
    } finally {
      setPendingIdx(null);
    }
  }

  async function handleCardAction(idx: number) {
    if (pendingIdx !== null || !onTaskToCard) return;
    setPendingIdx(idx);
    try {
      await Promise.resolve(onTaskToCard(idx));
    } finally {
      setPendingIdx(null);
    }
  }

  // Track ordered list numbering among top-level siblings
  const orderedNumberByIndex = useMemo(() => {
    const map = new Map<number, number>();
    let counter = 0;
    doc.blocks.forEach((b, i) => {
      if (b.parent) return;
      if (b.type === "list" && (b.data as any)?.style === "ordered") {
        counter++;
        map.set(i, counter);
      } else {
        counter = 0;
      }
    });
    return map;
  }, [doc.blocks]);

  const renderBlock = (block: OutputBlockData, idx: number): ReactNode => {
    const d: any = block.data || {};
    const key = block.id || `blk-${idx}`;
    const docIdx = block.id && blockIndexById.has(block.id) ? blockIndexById.get(block.id)! : idx;

    switch (block.type) {
      case "header": {
        const level = Math.min(Math.max(Number(d.level) || 2, 1), 6);
        const Tag = `h${level}` as keyof JSX.IntrinsicElements;
        return (
          <Tag
            key={key}
            id={block.id ? `blok-h-${block.id}` : undefined}
            className="break-words [overflow-wrap:anywhere]"
          >
            {renderRichText(d.text, { highlight })}
          </Tag>
        );
      }

      case "paragraph": {
        const plain = richTextToPlain(d.text).trim();
        if (!plain) return <div key={key} className="h-2" />;
        // Standalone YouTube / Google Maps / HTTP link renders nicely
        if (/^https?:\/\/\S+$/i.test(plain)) {
          if (isYoutube(plain)) {
            const vid = extractYoutubeId(plain);
            if (vid) {
              return (
                <div key={key} className="my-3 aspect-video rounded-md overflow-hidden border border-border not-prose">
                  <iframe
                    src={`https://www.youtube.com/embed/${vid}`}
                    title="YouTube video"
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              );
            }
          }
          if (isGmap(plain)) {
            return (
              <div key={key} className="my-2 not-prose">
                <LinkPreviewCard href={plain} />
              </div>
            );
          }
          return (
            <div key={key} className="my-2 not-prose">
              <LinkPreviewCard href={plain} />
            </div>
          );
        }
        return (
          <p key={key} className="break-words [overflow-wrap:anywhere]">
            {renderRichText(d.text, { highlight })}
          </p>
        );
      }

      case "list": {
        const depth = Math.max(0, Math.min(Number(d.depth) || 0, 6));
        const info = listMetaByBlockIndex.get(docIdx);
        const indentStyle = depth > 0 ? { marginLeft: `${depth * 1.25}rem` } : undefined;

        if (info?.kind === "task") {
          const taskIdx = info.taskIndex ?? -1;
          const state = info.state || "open";
          const checked = state === "done";
          const interactive = Boolean(onTaskToggle) && taskIdx >= 0;
          const isPending = pendingIdx === taskIdx;
          const isLinked = /→\s*\[\[[^\]]+\]\]\s*$/.test(info.entry);

          const stripRe =
            d.style === "checklist"
              ? info.signifier
                ? SIGNIFIER_RE
                : undefined
              : info.signifier
                ? new RegExp(`^\\s*\\[[ xX<>oO-]\\]\\s*[!?]\\s*`)
                : BOX_PREFIX_RE;

          if (state === "open" || state === "done") {
            return (
              <div
                key={key}
                style={indentStyle}
                className="group/task flex items-start gap-2 my-1 break-words [overflow-wrap:anywhere]"
                data-testid={`task-item-${taskIdx}`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (interactive) void handleTaskAction(taskIdx, !checked);
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  disabled={!interactive || pendingIdx !== null}
                  className={`mt-1 w-4 h-4 rounded-sm border flex items-center justify-center transition-colors shrink-0 ${
                    checked
                      ? "bg-[hsl(var(--accent-tag))] border-[hsl(var(--accent-tag))]"
                      : "border-border hover:border-foreground/40"
                  } ${!interactive ? "cursor-default" : pendingIdx !== null ? "opacity-70 cursor-wait" : "cursor-pointer"}`}
                  data-testid={`task-toggle-${taskIdx}`}
                  aria-label={!interactive ? (checked ? "Tamamlandı" : "Tamamlanmadı") : checked ? "İşareti kaldır" : "İşaretle"}
                  role="checkbox"
                  aria-checked={checked}
                  aria-busy={isPending}
                >
                  {isPending ? (
                    <Loader2 className={`w-3 h-3 animate-spin ${checked ? "text-white" : "text-muted-foreground"}`} />
                  ) : checked ? (
                    <Check className="w-3 h-3 text-white" strokeWidth={3} />
                  ) : null}
                </button>
                <span className={`min-w-0 flex-1 leading-relaxed ${checked ? "line-through text-muted-foreground" : ""}`}>
                  <SignifierBadge s={info.signifier} />
                  {renderRichText(d.text, { highlight, stripPrefixRe: stripRe })}
                </span>
                {interactive && (
                  <TaskStateMenu
                    state={state}
                    disabled={pendingIdx !== null}
                    onPick={(st) => void handleTaskAction(taskIdx, st)}
                    idx={taskIdx}
                    onCard={onTaskToCard && !checked && !isLinked ? () => void handleCardAction(taskIdx) : undefined}
                  />
                )}
              </div>
            );
          }

          // Journal states: migrated / scheduled / cancelled
          const glyph =
            state === "migrated" ? (
              <ChevronRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            ) : state === "scheduled" ? (
              <ChevronLeft className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            ) : (
              <X className="w-3.5 h-3.5 text-muted-foreground" />
            );
          return (
            <div
              key={key}
              style={indentStyle}
              className="group/task flex items-start gap-2 my-1 break-words [overflow-wrap:anywhere]"
              data-testid={`task-item-${taskIdx}`}
            >
              <span className="mt-1 w-4 h-4 inline-flex items-center justify-center shrink-0">
                {isPending ? <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" /> : glyph}
              </span>
              <span
                className={`min-w-0 flex-1 leading-relaxed ${
                  state === "cancelled" ? "line-through text-muted-foreground" : "text-muted-foreground"
                }`}
              >
                <SignifierBadge s={info.signifier} />
                {renderRichText(d.text, { highlight, stripPrefixRe: stripRe })}
              </span>
              {interactive && (
                <TaskStateMenu
                  state={state}
                  disabled={pendingIdx !== null}
                  onPick={(st) => void handleTaskAction(taskIdx, st)}
                  idx={taskIdx}
                />
              )}
            </div>
          );
        }

        if (info?.kind === "event") {
          const stripRe = info.signifier ? /^\s*\[[oO]\]\s*[!?]\s*/ : BOX_PREFIX_RE;
          return (
            <div key={key} style={indentStyle} className="flex items-start gap-2 my-1">
              <Circle className="w-3.5 h-3.5 mt-1.5 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 leading-relaxed">
                <SignifierBadge s={info.signifier} />
                {renderRichText(d.text, { highlight, stripPrefixRe: stripRe })}
              </span>
            </div>
          );
        }

        if (d.style === "ordered") {
          const num = orderedNumberByIndex.get(docIdx) ?? 1;
          return (
            <div key={key} style={indentStyle} className="flex items-start gap-2 my-1">
              <span className="font-mono text-xs text-muted-foreground mt-1 min-w-[1.25rem] text-right shrink-0">
                {num}.
              </span>
              <span className="min-w-0 flex-1 leading-relaxed">
                <SignifierBadge s={info?.signifier} />
                {renderRichText(d.text, { highlight, stripPrefixRe: info?.signifier ? SIGNIFIER_RE : undefined })}
              </span>
            </div>
          );
        }

        return (
          <div key={key} style={indentStyle} className="flex items-start gap-2 my-1">
            <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-foreground/50 shrink-0" />
            <span className="min-w-0 flex-1 leading-relaxed">
              <SignifierBadge s={info?.signifier} />
              {renderRichText(d.text, { highlight, stripPrefixRe: info?.signifier ? SIGNIFIER_RE : undefined })}
            </span>
          </div>
        );
      }

      case "quote":
        return (
          <blockquote key={key}>
            {renderRichText(d.text, { highlight })}
          </blockquote>
        );

      case "callout": {
        const kids = block.id ? childrenByParent.get(block.id) || [] : [];
        return (
          <aside
            key={key}
            className="my-2.5 flex items-start gap-2.5 rounded-md border border-border bg-secondary/60 px-3.5 py-2.5"
          >
            {d.emoji && <span className="text-base leading-snug shrink-0">{String(d.emoji)}</span>}
            <div className="min-w-0 flex-1">
              {d.text && <div>{renderRichText(d.text, { highlight })}</div>}
              {kids.map((c, i) => renderBlock(c, i))}
            </div>
          </aside>
        );
      }

      case "toggle": {
        const kids = block.id ? childrenByParent.get(block.id) || [] : [];
        return (
          <ToggleBlockView
            key={key}
            block={block}
            childrenBlocks={kids}
            renderChild={renderBlock}
            highlight={highlight}
          />
        );
      }

      case "code":
        return <CodeBlockView key={key} code={String(d.code || "")} language={d.language} />;

      case "divider":
        return <hr key={key} />;

      case "image":
        return d.url ? (
          <LightboxImage key={key} url={String(d.url)} caption={d.caption} alt={d.alt} />
        ) : null;

      case "file": {
        const url = String(d.url || "");
        if (!isSafeHref(url)) return null;
        return (
          <a
            key={key}
            href={url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="my-2 flex items-center justify-between gap-3 px-3 py-2 rounded-md border border-border bg-secondary/40 hover:bg-secondary/80 transition-colors no-underline not-prose"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 text-primary shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-foreground truncate">
                  {d.fileName || d.caption || "Ekli Dosya"}
                </div>
                {d.size ? <div className="text-[10px] font-mono text-muted-foreground">{formatFileSize(Number(d.size))}</div> : null}
              </div>
            </div>
            <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          </a>
        );
      }

      case "embed": {
        const embedUrl = String(d.embed || "");
        const sourceUrl = String(d.source || "");
        if (embedUrl && isSafeEmbedUrl(embedUrl)) {
          return (
            <div key={key} className="my-3 not-prose">
              <div className="aspect-video rounded-md overflow-hidden border border-border bg-black/5">
                <iframe
                  src={embedUrl}
                  title={d.caption || d.service || "Gömülü içerik"}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
              {d.caption && <p className="text-xs text-muted-foreground mt-1">{String(d.caption)}</p>}
            </div>
          );
        }
        if (sourceUrl && isSafeHref(sourceUrl)) {
          return (
            <div key={key} className="my-2 not-prose">
              <LinkPreviewCard href={sourceUrl} />
            </div>
          );
        }
        return null;
      }

      case "bookmark": {
        const url = String(d.url || "");
        if (!isSafeHref(url)) return null;
        return (
          <a
            key={key}
            href={url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="my-2 flex items-start justify-between gap-3 p-3 rounded-md border border-border bg-card hover:bg-muted/40 transition-colors no-underline not-prose"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-xs font-semibold text-foreground truncate">{d.title || url}</div>
              {d.description && <p className="text-[11px] text-muted-foreground line-clamp-2">{String(d.description)}</p>}
              <div className="text-[10px] font-mono text-muted-foreground truncate">{url}</div>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
          </a>
        );
      }

      case "table": {
        const rows: any[][] = Array.isArray(d.content) ? d.content : [];
        if (rows.length === 0) return null;
        const withHeadings = Boolean(d.withHeadings);
        const renderCell = (cell: any): ReactNode => {
          if (typeof cell === "string") return renderRichText(cell, { highlight });
          if (cell && Array.isArray(cell.blocks)) {
            return cell.blocks.map((cid: string, ci: number) => {
              const child = byId.get(cid);
              if (!child) return null;
              return <React.Fragment key={cid || ci}>{renderRichText((child.data as any)?.text, { highlight })}</React.Fragment>;
            });
          }
          return null;
        };
        return (
          <div key={key} className="my-3 overflow-x-auto not-prose">
            <table className="w-full border-collapse text-xs border border-border rounded">
              {withHeadings && rows.length > 0 && (
                <thead>
                  <tr className="bg-secondary/60">
                    {rows[0].map((cell, ci) => (
                      <th key={ci} className="border border-border px-2.5 py-1.5 text-left font-semibold text-foreground">
                        {renderCell(cell)}
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {(withHeadings ? rows.slice(1) : rows).map((row, ri) => (
                  <tr key={ri} className="even:bg-muted/20">
                    {(Array.isArray(row) ? row : []).map((cell, ci) => (
                      <td key={ci} className="border border-border px-2.5 py-1.5 text-foreground align-top">
                        {renderCell(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      case "column_list":
      case "columns": {
        const kids = block.id ? childrenByParent.get(block.id) || [] : [];
        return (
          <div
            key={key}
            className="my-3 grid gap-4 grid-cols-1 md:grid-cols-2"
            style={
              kids.length > 2
                ? { gridTemplateColumns: `repeat(${kids.length}, minmax(0, 1fr))` }
                : undefined
            }
          >
            {kids.map((col, ci) => {
              const colKids = col.id ? childrenByParent.get(col.id) || [] : [];
              return (
                <div key={col.id || ci} className="min-w-0 space-y-1">
                  {colKids.map((b, bi) => renderBlock(b, bi))}
                </div>
              );
            })}
          </div>
        );
      }

      case "tabs": {
        const tabBlocks = block.id ? childrenByParent.get(block.id) || [] : [];
        return (
          <TabsBlockView
            key={key}
            tabBlocks={tabBlocks}
            childrenByParent={childrenByParent}
            renderChild={renderBlock}
          />
        );
      }

      case "database": {
        const rows = block.id
          ? (childrenByParent.get(block.id) || []).filter((c) => c.type === "database-row")
          : [];
        return <DatabaseBlockView key={key} block={block} rowBlocks={rows} />;
      }

      case "spacer": {
        const h = Math.max(8, Math.min(Number(d.height) || 24, 600));
        return <div key={key} style={{ height: `${h}px` }} aria-hidden="true" />;
      }

      case "table_of_contents": {
        const headings = doc.blocks.filter((b) => b.type === "header");
        if (headings.length === 0) return null;
        return (
          <nav
            key={key}
            aria-label="İçindekiler"
            className="my-3 rounded-lg border border-border/70 bg-secondary/35 px-3.5 py-2.5 not-prose"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground mb-1.5">
              <ListIcon className="w-3.5 h-3.5" />
              <span>İçindekiler</span>
            </div>
            <ul className="space-y-1">
              {headings.map((h, hi) => {
                const hd: any = h.data || {};
                const lvl = Math.min(Math.max(Number(hd.level) || 2, 1), 4);
                const text = richTextToPlain(hd.text).trim();
                if (!text) return null;
                return (
                  <li key={h.id || hi} style={{ paddingLeft: `${(lvl - 1) * 0.75}rem` }}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (h.id) {
                          document.getElementById(`blok-h-${h.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                      className="text-xs text-muted-foreground hover:text-foreground transition-colors text-left cursor-pointer"
                    >
                      {text}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        );
      }

      case "audio": {
        const url = String(d.url || "");
        if (!isSafeHref(url)) return null;
        return (
          <div
            key={key}
            className="my-2.5 rounded-lg border border-border bg-secondary/35 p-3 space-y-2 not-prose"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-medium text-foreground">
                {d.caption || d.fileName || "Ses Kaydı"}
              </span>
            </div>
            <audio src={url} controls className="w-full h-9" />
          </div>
        );
      }

      case "video": {
        const url = String(d.url || "");
        if (!isSafeHref(url)) return null;
        return (
          <figure key={key} className="my-3 not-prose" onClick={(e) => e.stopPropagation()}>
            <video
              src={url}
              controls={!d.hideControls}
              loop={Boolean(d.loop)}
              muted={Boolean(d.autoplay)}
              autoPlay={Boolean(d.autoplay)}
              className="w-full max-h-[480px] rounded-lg border border-border bg-black/5"
            />
            {d.caption && <figcaption className="text-xs text-muted-foreground mt-1.5">{String(d.caption)}</figcaption>}
          </figure>
        );
      }

      case "reminder": {
        const at = String(d.at || "");
        const displayDate = at
          ? (() => {
              const dt = new Date(at);
              return isNaN(dt.getTime())
                ? at
                : dt.toLocaleString("tr-TR", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  });
            })()
          : "";
        return (
          <div
            key={key}
            className="my-2 flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border border-border bg-secondary/45 not-prose"
            data-testid="reminder-block"
          >
            <BellRing className="w-4 h-4 text-[hsl(var(--accent-tag))] mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              {displayDate && (
                <div className="text-[11px] font-mono tabular-nums text-muted-foreground">{displayDate}</div>
              )}
              <div className="text-sm font-medium text-foreground">
                {renderDecoratedText(String(d.text || "Hatırlatma"), highlight, `${key}-rem`)}
              </div>
            </div>
          </div>
        );
      }

      case "timeslot":
        return (
          <div key={key} className="my-2 not-prose">
            <TimeSlotCard data={d as TimeSlotData} />
          </div>
        );

      case "drawing":
        return (
          <div key={key} className="my-2.5 not-prose">
            <DrawingViewer content={"```drawing\n" + String(d.raw || "{}") + "\n```"} height={240} />
          </div>
        );

      case "mindmap":
        return (
          <div key={key} className="my-2.5 not-prose">
            <MindmapViewer content={"```mindmap\n" + String(d.raw || "") + "\n```"} height={280} />
          </div>
        );

      case "outline":
        return (
          <div key={key} className="my-2.5 not-prose">
            <OutlineViewer
              content={String(d.raw || "")}
              onUpdateContent={
                onUpdateBlock && block.id
                  ? (nextMd) => {
                      void onUpdateBlock(block.id!, { raw: nextMd });
                    }
                  : undefined
              }
            />
          </div>
        );

      default: {
        if (d.text) {
          return (
            <p key={key} className="break-words [overflow-wrap:anywhere]">
              {renderRichText(d.text, { highlight })}
            </p>
          );
        }
        return null;
      }
    }
  };

  const topLevelBlocks = useMemo(
    () => doc.blocks.map((block, idx) => ({ block, idx })).filter(({ block }) => !block.parent),
    [doc.blocks]
  );

  const handleRemoveBlockToken = (block: OutputBlockData, tokenIdx: number) => {
    if (!onUpdateBlock || !block.id) return;
    const d: any = block.data || {};
    const prevTokens: BlockMetaToken[] = Array.isArray(d.inkwellTokens) ? d.inkwellTokens : [];
    const removed = prevTokens[tokenIdx];
    const nextTokens = prevTokens.filter((_, i) => i !== tokenIdx);
    const nextData: Record<string, any> = { inkwellTokens: nextTokens };
    if (removed?.type === "location" && removed.id && Array.isArray(d.inkwellLocationIds)) {
      const stillReferenced = nextTokens.some((t) => t.type === "location" && t.id === removed.id);
      if (!stillReferenced) {
        nextData.inkwellLocationIds = d.inkwellLocationIds.filter((id: string) => id !== removed.id);
      }
    }
    void onUpdateBlock(block.id, nextData);
  };

  return (
    <div
      className="prose-paper break-words [overflow-wrap:anywhere] [word-break:break-word] max-w-full"
      data-testid="markdown-view"
      data-blok-view="true"
    >
      {topLevelBlocks.length === 0 && onDropOnBlock ? (
        <div
          onDragOver={(e) => {
            if (!isSidebarDragEvent(e)) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "copy";
            if (dragOverTarget !== "__new__") setDragOverTarget("__new__");
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setDragOverTarget((cur) => (cur === "__new__" ? null : cur));
            }
          }}
          onDrop={(e) => {
            const item = resolveDroppedSidebarItem(e);
            setDragOverTarget(null);
            if (!item) return;
            e.preventDefault();
            e.stopPropagation();
            void onDropOnBlock(null, item);
          }}
          className={`rounded-lg border border-dashed px-3 py-3 text-xs text-muted-foreground transition-colors ${
            dragOverTarget === "__new__"
              ? "border-primary bg-primary/10 text-foreground"
              : "border-border/60 bg-muted/20"
          }`}
          data-testid="blok-empty-dropzone"
        >
          {dragOverTarget === "__new__"
            ? `${activeDragPreview?.text || "Öğe"} yeni blok olarak eklenecek`
            : "İçerik yok"}
        </div>
      ) : (
        topLevelBlocks.map(({ block, idx }) => {
          const blockId = block.id || `blk-${idx}`;
          const rendered = renderBlock(block, idx);
          if (!rendered) return null;

          const d: any = block.data || {};
          const tokens: BlockMetaToken[] = Array.isArray(d.inkwellTokens) ? d.inkwellTokens : [];

          if (!onDropOnBlock) {
            return (
              <div key={blockId} data-blok-block-id={blockId}>
                {rendered}
                {tokens.length > 0 && (
                  <BlockTokensBar
                    tokens={tokens}
                    onRemove={onUpdateBlock && block.id ? (ti) => handleRemoveBlockToken(block, ti) : undefined}
                  />
                )}
              </div>
            );
          }

          const isTarget = dragOverTarget === blockId;
          return (
            <div
              key={blockId}
              data-blok-block-id={blockId}
              data-testid={`blok-block-${blockId}`}
              onDragOver={(e) => {
                if (!isSidebarDragEvent(e)) return;
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = "copy";
                if (dragOverTarget !== blockId) setDragOverTarget(blockId);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragOverTarget((cur) => (cur === blockId ? null : cur));
                }
              }}
              onDrop={(e) => {
                const item = resolveDroppedSidebarItem(e);
                setDragOverTarget(null);
                if (!item) return;
                e.preventDefault();
                e.stopPropagation();
                void onDropOnBlock(block.id || null, item);
              }}
              className={`relative rounded-md transition-all duration-150 ${
                isTarget
                  ? "ring-2 ring-primary/70 bg-primary/[0.07] px-2 -mx-2 py-1"
                  : ""
              }`}
            >
              {isTarget && (
                <span
                  className="pointer-events-none absolute -top-2.5 right-2 z-10 rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground shadow-xs"
                  data-testid="blok-drop-hint"
                >
                  {activeDragPreview?.text ? `+ ${activeDragPreview.text}` : "Bu bloğa ekle"}
                </span>
              )}
              {rendered}
              {tokens.length > 0 && (
                <BlockTokensBar
                  tokens={tokens}
                  onRemove={onUpdateBlock && block.id ? (ti) => handleRemoveBlockToken(block, ti) : undefined}
                />
              )}
            </div>
          );
        })
      )}

      {/* Subtle new-block drop target below the last block (active only when dragging over it) */}
      {topLevelBlocks.length > 0 && onDropOnBlock && (
        <div
          onDragOver={(e) => {
            if (!isSidebarDragEvent(e)) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "copy";
            if (dragOverTarget !== "__new__") setDragOverTarget("__new__");
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setDragOverTarget((cur) => (cur === "__new__" ? null : cur));
            }
          }}
          onDrop={(e) => {
            const item = resolveDroppedSidebarItem(e);
            setDragOverTarget(null);
            if (!item) return;
            e.preventDefault();
            e.stopPropagation();
            void onDropOnBlock(null, item);
          }}
          className={`mt-1 transition-all duration-150 rounded-md ${
            dragOverTarget === "__new__"
              ? "h-8 border border-dashed border-primary bg-primary/10 flex items-center justify-center text-[11px] font-medium text-primary"
              : "h-2.5"
          }`}
          data-testid="blok-append-dropzone"
        >
          {dragOverTarget === "__new__"
            ? `+ ${activeDragPreview?.text || "Öğe"} (yeni blok)`
            : null}
        </div>
      )}
    </div>
  );
}
