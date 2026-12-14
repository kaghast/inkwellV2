import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OutputData } from "@bloklabs/core";
import { BlokEditor, useBlokHandle } from "@bloklabs/react";
import { useTheme } from "@/contexts/ThemeContext";
import { suggestionOrder } from "@/lib/suggestionOrder";
import api from "@/lib/api";
import type { Tag, Person, Note } from "@/types";
import {
  applySidebarItemToBlock,
  liftBlockTokens,
  keepLocationIds,
  blokToPlainText,
  convertLegacyModeContentToBlokDoc,
  createEmptyBlokDoc,
  getActiveSidebarDragItem,
  parseBlokContent,
  parseSidebarDragPayload,
  serializeBlokContent,
  setActiveSidebarDragItem,
  type BlokDocument,
  type SidebarDropItem,
} from "@/lib/blokContent";
import { createInkwellBlokTools } from "@/components/blok/blokTools";
import TagValueDialog, { type TagValuePromptTarget } from "@/components/TagValueDialog";
import {
  TAG_TYPE_LABELS,
  formatTagWithValue,
  normalizeTagCustomField,
  normalizeTagType,
  tagRequiresValue,
} from "@/lib/tagValues";
import { toast } from "sonner";
import {
  Hash,
  AtSign,
  Link2,
  Plus,
  PenTool,
  CheckSquare,
  ArrowUp,
  ArrowDown,
  Trash2,
  X,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code2,
  Table2,
  Minus,
  Network,
  ListTree,
  BellRing,
  Clock,
  Image as ImageIcon,
  Paperclip,
  Columns2,
  Database,
  ChevronRight,
  MessageSquareWarning,
  Bookmark,
  LayoutList,
  Type,
} from "lucide-react";

export interface NoteSuggestionItem {
  note_id: string;
  title: string;
  slug?: string;
  date?: string;
  snippet?: string;
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onSubmit?: () => void;
  onCancel?: () => void;
  locations?: any[];
  onLocationsChanged?: () => void;
  title?: string;
  onTitleChange?: (t: string) => void;
  noteId?: string;
  /** Optional legacy content_mode hint for unmigrated notes. */
  contentMode?: string | null;
  /** Clean borderless page-like mode (e.g. NewNotePage / NoteDetail). */
  borderless?: boolean;
  /** Minimum canvas height in pixels. */
  minHeight?: number;
  /** Optional callback invoked when a sidebar item is dropped directly onto a block in Edit mode. */
  onSidebarItemDropped?: (item: SidebarDropItem, blockId: string) => void;
}

type InlineTriggerKind = "tag" | "person" | "wikilink";

interface ActiveInlineTrigger {
  kind: InlineTriggerKind;
  query: string;
  node: Text;
  startOffset: number;
  endOffset: number;
  rect: { top: number; left: number };
}

interface InlineSuggestionOption {
  key: string;
  label: string;
  sublabel?: string;
  insertText: string;
  tag?: Tag;
}

interface MobileBlockCatalogItem {
  id: string;
  type: string;
  label: string;
  description: string;
  data?: Record<string, any>;
  group: "visual" | "text" | "layout" | "media";
  icon: React.ComponentType<{ className?: string }>;
}

const MOBILE_BLOCK_CATALOG: MobileBlockCatalogItem[] = [
  // Visual & Inkwell Smart Blocks
  {
    id: "drawing",
    type: "drawing",
    label: "Çizim (Excalidraw)",
    description: "Şekil, ok, metin ve kalemle serbest çizim",
    group: "visual",
    icon: PenTool,
  },
  {
    id: "checklist",
    type: "list",
    label: "Yapılacaklar",
    description: "İşaretlenebilir görev maddesi",
    data: { style: "checklist", text: "", checked: false },
    group: "visual",
    icon: CheckSquare,
  },
  {
    id: "mindmap",
    type: "mindmap",
    label: "Zihin Haritası",
    description: "Görsel fikir ve dallanma haritası",
    group: "visual",
    icon: Network,
  },
  {
    id: "outline",
    type: "outline",
    label: "Outline (Hiyerarşik)",
    description: "İç içe katlanabilir madde ağacı",
    group: "visual",
    icon: ListTree,
  },
  {
    id: "reminder",
    type: "reminder",
    label: "Hatırlatma",
    description: "Tarih ve saatli hatırlatıcı bloğu",
    group: "visual",
    icon: BellRing,
  },
  {
    id: "timeslot",
    type: "timeslot",
    label: "Zaman Dilimi",
    description: "Günlük planlama zaman aralığı",
    group: "visual",
    icon: Clock,
  },
  // Text & Structure
  {
    id: "paragraph",
    type: "paragraph",
    label: "Paragraf",
    description: "Düz metin bloğu",
    group: "text",
    icon: Type,
  },
  {
    id: "h1",
    type: "header",
    label: "Başlık 1",
    description: "Büyük bölüm başlığı",
    data: { text: "", level: 1 },
    group: "text",
    icon: Heading1,
  },
  {
    id: "h2",
    type: "header",
    label: "Başlık 2",
    description: "Orta alt başlık",
    data: { text: "", level: 2 },
    group: "text",
    icon: Heading2,
  },
  {
    id: "h3",
    type: "header",
    label: "Başlık 3",
    description: "Küçük başlık",
    data: { text: "", level: 3 },
    group: "text",
    icon: Heading3,
  },
  {
    id: "bullet",
    type: "list",
    label: "Madde Liste",
    description: "Noktalı liste öğesi",
    data: { style: "unordered", text: "" },
    group: "text",
    icon: List,
  },
  {
    id: "ordered",
    type: "list",
    label: "Numaralı Liste",
    description: "Sıralı liste öğesi",
    data: { style: "ordered", text: "" },
    group: "text",
    icon: ListOrdered,
  },
  {
    id: "toggle",
    type: "toggle",
    label: "Açılır Blok",
    description: "Gizlenebilir alt içerik",
    group: "text",
    icon: ChevronRight,
  },
  {
    id: "callout",
    type: "callout",
    label: "Uyarı / Not Kutusu",
    description: "Vurgulu bilgi bloğu",
    group: "text",
    icon: MessageSquareWarning,
  },
  {
    id: "quote",
    type: "quote",
    label: "Alıntı",
    description: "Söz veya kaynak alıntısı",
    group: "text",
    icon: Quote,
  },
  {
    id: "code",
    type: "code",
    label: "Kod Bloğu",
    description: "Biçimlendirilmiş kod alanı",
    group: "text",
    icon: Code2,
  },
  {
    id: "divider",
    type: "divider",
    label: "Ayırıcı Çizgi",
    description: "Bölümler arası ince ayırıcı",
    group: "text",
    icon: Minus,
  },
  // Layout & Data
  {
    id: "table",
    type: "table",
    label: "Tablo",
    description: "Satır ve sütunlu tablo",
    group: "layout",
    icon: Table2,
  },
  {
    id: "columns",
    type: "column_list",
    label: "Sütunlar",
    description: "Yan yana çoklu sütun düzeni",
    group: "layout",
    icon: Columns2,
  },
  {
    id: "tabs",
    type: "tabs",
    label: "Sekmeler",
    description: "Sekmeli içerik alanı",
    group: "layout",
    icon: LayoutList,
  },
  {
    id: "database",
    type: "database",
    label: "Veritabanı",
    description: "Özellikli tablo ve kayıtlar",
    group: "layout",
    icon: Database,
  },
  // Media & Web
  {
    id: "image",
    type: "image",
    label: "Görsel",
    description: "Fotoğraf veya resim yükle",
    group: "media",
    icon: ImageIcon,
  },
  {
    id: "file",
    type: "file",
    label: "Dosya Eki",
    description: "PDF veya belge ekle",
    group: "media",
    icon: Paperclip,
  },
  {
    id: "bookmark",
    type: "bookmark",
    label: "Yer İmi (Link)",
    description: "Önizlemeli web bağlantısı",
    group: "media",
    icon: Bookmark,
  },
];

const MOBILE_GROUP_LABELS: Record<MobileBlockCatalogItem["group"], string> = {
  visual: "Çizim & Akıllı Bloklar",
  text: "Metin & Liste",
  layout: "Düzen & Tablo",
  media: "Medya & Bağlantı",
};

function toBlokDoc(raw: string, contentMode?: string | null): BlokDocument {
  if (!raw || !raw.trim()) return createEmptyBlokDoc();
  const parsed = parseBlokContent(raw);
  if (parsed) return liftBlockTokens(parsed);
  return convertLegacyModeContentToBlokDoc(raw, contentMode);
}

/** Detect an active #tag, @person, or [[wikilink trigger right before the caret. */
function detectInlineTrigger(container: HTMLElement | null): ActiveInlineTrigger | null {
  if (!container) return null;
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!container.contains(range.startContainer)) return null;
  if (range.startContainer.nodeType !== Node.TEXT_NODE) return null;

  const textNode = range.startContainer as Text;
  // Never trigger inside code blocks or inputs
  const parentEl = textNode.parentElement;
  if (!parentEl || parentEl.closest("code, pre, [data-blok-tool='code']")) return null;

  const offset = range.startOffset;
  const before = (textNode.nodeValue || "").slice(0, offset);

  // 1. [[wikilink trigger
  const wikiMatch = before.match(/\[\[([^\]\n]{0,60})$/);
  if (wikiMatch) {
    const rect = range.getBoundingClientRect();
    return {
      kind: "wikilink",
      query: wikiMatch[1],
      node: textNode,
      startOffset: offset - wikiMatch[0].length,
      endOffset: offset,
      rect: { top: rect.bottom + 6, left: rect.left },
    };
  }

  // 2. #tag trigger (must follow start of line or whitespace, never `# ` heading shortcut)
  const tagMatch = before.match(/(?:^|\s)(#([a-zA-Z0-9_\-ğüşıöçĞÜŞİÖÇ]*))$/);
  if (tagMatch) {
    const isLineStartEmptyHash = tagMatch[0] === "#" && before === "#";
    if (!isLineStartEmptyHash) {
      const rect = range.getBoundingClientRect();
      return {
        kind: "tag",
        query: tagMatch[2],
        node: textNode,
        startOffset: offset - tagMatch[1].length,
        endOffset: offset,
        rect: { top: rect.bottom + 6, left: rect.left },
      };
    }
  }

  // 3. @person trigger (must follow start of line or whitespace)
  const personMatch = before.match(/(?:^|\s)(@([a-zA-Z0-9_\-ğüşıöçĞÜŞİÖÇ]*))$/);
  if (personMatch) {
    const rect = range.getBoundingClientRect();
    return {
      kind: "person",
      query: personMatch[2],
      node: textNode,
      startOffset: offset - personMatch[1].length,
      endOffset: offset,
      rect: { top: rect.bottom + 6, left: rect.left },
    };
  }

  return null;
}

export default function MarkdownEditor({
  value,
  onChange,
  placeholder,
  autoFocus,
  onSubmit,
  onCancel,
  noteId,
  contentMode,
  borderless = false,
  minHeight = 220,
  onSidebarItemDropped,
}: Props) {
  const { theme } = useTheme();
  const blok = useBlokHandle();
  const tools = useMemo(() => createInkwellBlokTools(), []);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Seed initial document only once on mount; external prop updates sync via blok.render()
  const initialData = useMemo<OutputData>(() => {
    const doc = toBlokDoc(value, contentMode);
    return {
      time: doc.time,
      version: doc.version,
      blocks: doc.blocks,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lastEmittedRef = useRef<string>(value || "");
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const saveTimerRef = useRef<number | null>(null);
  const isApplyingExternalRef = useRef(false);

  // Seamless Notion-style floating autocomplete for #tag, @person, [[wikilink]]
  const [trigger, setTrigger] = useState<ActiveInlineTrigger | null>(null);
  const [suggestions, setSuggestions] = useState<InlineSuggestionOption[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // Mobile/Tablet Block Picker Bottom Sheet
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileBlockFilter, setMobileBlockFilter] = useState("");
  const dragHighlightElRef = useRef<HTMLElement | null>(null);

  // Pending parenthesized value prompt for habit tags (via drop or # autocomplete)
  const [pendingTagPrompt, setPendingTagPrompt] = useState<
    | { mode: "drop"; target: TagValuePromptTarget; item: SidebarDropItem; targetBlockId: string | null; baseSerialized: string }
    | { mode: "inline"; target: TagValuePromptTarget; triggerSnapshot: ActiveInlineTrigger }
    | null
  >(null);

  const clearBlockDragHighlight = useCallback(() => {
    if (dragHighlightElRef.current) {
      dragHighlightElRef.current.classList.remove("inkwell-blok-drop-target");
      dragHighlightElRef.current = null;
    }
  }, []);

  const flushSave = useCallback(async (): Promise<string | null> => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!blok.isReady) return null;
    try {
      const saved = await blok.save();
      if (!saved) return null;
      const serialized = serializeBlokContent({
        time: saved.time || Date.now(),
        version: saved.version || "2.1.0",
        blocks: keepLocationIds(saved.blocks || [], lastEmittedRef.current),
      });
      lastEmittedRef.current = serialized;
      onChangeRef.current(serialized);
      return serialized;
    } catch {
      return null;
    }
  }, [blok]);

  const scheduleSave = useCallback(() => {
    if (isApplyingExternalRef.current) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void flushSave();
    }, 120);
  }, [flushSave]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  // Sync external `value` changes (reset to "", drag-drop tag/person, restore version)
  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value || "";
    if (!blok.isReady) return;

    const nextDoc = toBlokDoc(value || "", contentMode);
    isApplyingExternalRef.current = true;
    const op = nextDoc.blocks.length === 0 ? blok.clear() : blok.render(nextDoc);
    Promise.resolve(op)
      .catch(() => undefined)
      .finally(() => {
        window.setTimeout(() => {
          isApplyingExternalRef.current = false;
        }, 60);
      });
  }, [value, contentMode, blok]);

  // Fetch inline autocomplete suggestions when trigger changes
  useEffect(() => {
    if (!trigger) {
      setSuggestions([]);
      setSelectedIndex(0);
      return;
    }
    let cancelled = false;
    setLoadingSuggestions(true);
    const q = trigger.query.trim();
    const timer = window.setTimeout(async () => {
      try {
        if (trigger.kind === "tag") {
          const { data } = await api.get<Tag[]>("/tags", { params: { q: q || undefined } });
          if (cancelled) return;
          const opts: InlineSuggestionOption[] = suggestionOrder(Array.isArray(data) ? data : [], q.replace(/^#/, "")).slice(0, 8).map((t) => {
            const tt = normalizeTagType(t.tag_type);
            return {
              key: `tag-${t.tag_id || t.name}`,
              label: `#${t.name}`,
              sublabel: [tt !== "plain" ? TAG_TYPE_LABELS[tt] : "", t.archived ? "Arşivde" : ""].filter(Boolean).join(" · ") || undefined,
              insertText: `#${t.name} `,
              tag: t,
            };
          });
          if (q && !opts.some((o) => o.label.toLowerCase() === `#${q.toLowerCase()}`)) {
            const clean = q.replace(/^#/, "").replace(/\s+/g, "-").toLowerCase();
            opts.unshift({
              key: `new-tag-${clean}`,
              label: `#${clean}`,
              sublabel: "Yeni etiket",
              insertText: `#${clean} `,
            });
          }
          setSuggestions(opts);
          setSelectedIndex(0);
        } else if (trigger.kind === "person") {
          const { data } = await api.get<Person[]>("/people", { params: { q: q || undefined } });
          if (cancelled) return;
          const opts: InlineSuggestionOption[] = suggestionOrder(Array.isArray(data) ? data : [], q.replace(/^@/, "")).slice(0, 8).map((p) => ({
            key: `person-${p.person_id || p.name}`,
            label: `@${p.name}`,
            sublabel: p.archived ? "Arşivde" : undefined,
            insertText: `@${p.name} `,
          }));
          if (q && !opts.some((o) => o.label.toLowerCase() === `@${q.toLowerCase()}`)) {
            const clean = q.replace(/^@/, "").replace(/\s+/g, "-").toLowerCase();
            opts.unshift({
              key: `new-person-${clean}`,
              label: `@${clean}`,
              sublabel: "Yeni kişi",
              insertText: `@${clean} `,
            });
          }
          setSuggestions(opts);
          setSelectedIndex(0);
        } else if (trigger.kind === "wikilink") {
          const { data } = await api.get<Note[]>("/notes", { params: { q: q || undefined } });
          if (cancelled) return;
          const list = Array.isArray(data) ? data : [];
          const opts: InlineSuggestionOption[] = list
            .filter((n) => n.note_id !== noteId)
            .slice(0, 8)
            .map((n) => ({
              key: `note-${n.note_id}`,
              label: n.title || "Başlıksız Not",
              sublabel: blokToPlainText(n.content || "").slice(0, 56),
              insertText: `[[${n.title || n.slug || n.note_id}]] `,
            }));
          setSuggestions(opts);
          setSelectedIndex(0);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setLoadingSuggestions(false);
      }
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trigger?.kind, trigger?.query, noteId]);

  const insertTextAtTrigger = useCallback(
    (snap: ActiveInlineTrigger, textToInsert: string) => {
      try {
        const { node, startOffset, endOffset } = snap;
        const val = node.nodeValue || "";
        const nextVal = val.slice(0, startOffset) + textToInsert + val.slice(endOffset);
        node.nodeValue = nextVal;

        const caretPos = startOffset + textToInsert.length;
        const sel = window.getSelection();
        if (sel) {
          const r = document.createRange();
          r.setStart(node, caretPos);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
        }

        const editable = node.parentElement?.closest('[contenteditable="true"]');
        if (editable) {
          editable.dispatchEvent(new Event("input", { bubbles: true }));
        }
        setTrigger(null);
        scheduleSave();
      } catch {
        setTrigger(null);
      }
    },
    [scheduleSave]
  );

  const applySuggestion = useCallback(
    (option: InlineSuggestionOption) => {
      if (!trigger) return;
      if (option.tag && tagRequiresValue(option.tag)) {
        const tagType = normalizeTagType(option.tag.tag_type);
        const customField = normalizeTagCustomField(tagType, option.tag.custom_field);
        const snap = trigger;
        setTrigger(null);
        setPendingTagPrompt({
          mode: "inline",
          target: { name: option.tag.name, tagType, customField },
          triggerSnapshot: snap,
        });
        return;
      }
      insertTextAtTrigger(trigger, option.insertText);
    },
    [trigger, insertTextAtTrigger]
  );

  const handleKeyUp = useCallback(() => {
    const active = detectInlineTrigger(containerRef.current);
    setTrigger(active);
  }, []);

  // Mobile/Tablet programmatic block insertion & block manipulation
  const insertBlockAtCursor = useCallback(
    (type: string, data?: Record<string, any>) => {
      const editor = blok.current;
      if (!editor) return;
      try {
        const currentIdx = editor.blocks.getCurrentBlockIndex();
        const count = editor.blocks.getBlocksCount();
        let insertIndex = currentIdx >= 0 ? currentIdx + 1 : count;
        let replace = false;

        // If current block is an empty paragraph, replace it cleanly instead of leaving blank space
        if (currentIdx >= 0) {
          const currBlock = editor.blocks.getBlockByIndex(currentIdx);
          if (currBlock && currBlock.name === "paragraph" && currBlock.isEmpty) {
            insertIndex = currentIdx;
            replace = true;
          }
        }

        editor.blocks.insert(
          type,
          data || {},
          undefined,
          insertIndex,
          true,
          replace,
          undefined,
          undefined,
          "user"
        );
        scheduleSave();
      } catch (err) {
        console.warn("Block insert failed:", err);
      }
    },
    [blok, scheduleSave]
  );

  const moveCurrentBlock = useCallback(
    (delta: -1 | 1) => {
      const editor = blok.current;
      if (!editor) return;
      try {
        const idx = editor.blocks.getCurrentBlockIndex();
        const count = editor.blocks.getBlocksCount();
        const target = idx + delta;
        if (idx < 0 || target < 0 || target >= count) return;
        editor.blocks.move(target, idx);
        scheduleSave();
      } catch {
        // ignore
      }
    },
    [blok, scheduleSave]
  );

  const deleteCurrentBlock = useCallback(() => {
    const editor = blok.current;
    if (!editor) return;
    try {
      const idx = editor.blocks.getCurrentBlockIndex();
      const count = editor.blocks.getBlocksCount();
      if (idx < 0 || count <= 1) return;
      void editor.blocks.delete(idx, true);
      scheduleSave();
    } catch {
      // ignore
    }
  }, [blok, scheduleSave]);

  const insertInlineToken = useCallback(
    (token: string) => {
      const container = containerRef.current;
      if (!container) return;
      const sel = window.getSelection();
      let range: Range | null = null;

      if (sel && sel.rangeCount > 0 && container.contains(sel.getRangeAt(0).startContainer)) {
        range = sel.getRangeAt(0);
      } else {
        // Focus last contenteditable inside editor
        const editables = container.querySelectorAll<HTMLElement>('[contenteditable="true"]');
        const target = editables[editables.length - 1];
        if (target) {
          target.focus();
          const r = document.createRange();
          r.selectNodeContents(target);
          r.collapse(false);
          sel?.removeAllRanges();
          sel?.addRange(r);
          range = r;
        }
      }
      if (!range || !sel) return;

      // Prefix with a space if immediately after a non-whitespace character
      const needsSpace =
        range.startContainer.nodeType === Node.TEXT_NODE &&
        range.startOffset > 0 &&
        !/\s$/.test((range.startContainer.nodeValue || "").slice(0, range.startOffset));

      const toInsert = (needsSpace ? " " : "") + token;
      const textNode = document.createTextNode(toInsert);
      range.deleteContents();
      range.insertNode(textNode);
      const after = document.createRange();
      after.setStart(textNode, toInsert.length);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);

      const editable = textNode.parentElement?.closest('[contenteditable="true"]');
      if (editable) {
        editable.dispatchEvent(new Event("input", { bubbles: true }));
      }
      setTrigger(detectInlineTrigger(container));
      scheduleSave();
    },
    [scheduleSave]
  );

  const handleKeyDownCapture = async (e: React.KeyboardEvent) => {
    if (trigger && suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        const chosen = suggestions[selectedIndex] || suggestions[0];
        if (chosen) applySuggestion(chosen);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setTrigger(null);
        return;
      }
    }

    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && onSubmit) {
      e.preventDefault();
      await flushSave();
      onSubmit();
    } else if (e.key === "Escape" && onCancel) {
      const activePopover = document.querySelector("[data-blok-popover-opened='true'], .ce-popover--opened");
      if (!activePopover) {
        onCancel();
      }
    }
  };

  // Clamp popup position safely within visual viewport (accounts for mobile virtual keyboard)
  const popupStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (!trigger) return undefined;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
    const vh =
      typeof window !== "undefined"
        ? window.visualViewport?.height || window.innerHeight
        : 768;
    const width = Math.min(280, vw - 24);
    const left = Math.max(12, Math.min(trigger.rect.left, vw - width - 12));
    const top = Math.max(12, Math.min(trigger.rect.top, vh - 240));
    return { top, left, width };
  }, [trigger]);

  const filteredMobileBlocks = useMemo(() => {
    const q = mobileBlockFilter.trim().toLowerCase();
    if (!q) return MOBILE_BLOCK_CATALOG;
    return MOBILE_BLOCK_CATALOG.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q)
    );
  }, [mobileBlockFilter]);

  const findBlokBlockElement = (target: EventTarget | null): HTMLElement | null => {
    if (!(target instanceof HTMLElement)) return null;
    return (
      target.closest<HTMLElement>("[data-blok-id]") ||
      target.closest<HTMLElement>("[data-id]") ||
      target.closest<HTMLElement>('[data-blok-component="block"]') ||
      target.closest<HTMLElement>(".ce-block")
    );
  };

  const handleEditorDragOver = (e: React.DragEvent) => {
    const active = getActiveSidebarDragItem();
    const hasJson = Array.from(e.dataTransfer?.types || []).includes("application/json");
    if (!active && !hasJson) return;

    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";

    const blockEl = findBlokBlockElement(e.target);
    if (dragHighlightElRef.current !== blockEl) {
      clearBlockDragHighlight();
      if (blockEl) {
        blockEl.classList.add("inkwell-blok-drop-target");
        dragHighlightElRef.current = blockEl;
      }
    }
  };

  const handleEditorDragLeave = (e: React.DragEvent) => {
    if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
      clearBlockDragHighlight();
    }
  };

  const handleEditorDrop = async (e: React.DragEvent) => {
    const blockEl = findBlokBlockElement(e.target);
    clearBlockDragHighlight();

    const raw = e.dataTransfer?.getData("application/json") || "";
    const parsed = parseSidebarDragPayload(raw);
    const fallback = getActiveSidebarDragItem();
    setActiveSidebarDragItem(null);

    const item = parsed || fallback;
    if (!item) return;

    e.preventDefault();
    e.stopPropagation();

    try {
      const saved = blok.isReady ? await blok.save() : null;
      const baseSerialized = saved
        ? serializeBlokContent({
            time: saved.time || Date.now(),
            version: saved.version || "2.1.0",
            blocks: keepLocationIds(saved.blocks || [], lastEmittedRef.current),
          })
        : value || "";

      // Resolve exact target block id from DOM attribute or index among rendered Blok blocks
      let targetBlockId: string | null =
        blockEl?.getAttribute("data-blok-id") || blockEl?.getAttribute("data-id") || null;

      if (!targetBlockId && blockEl && containerRef.current && saved?.blocks?.length) {
        const allBlockEls = Array.from(
          containerRef.current.querySelectorAll<HTMLElement>(
            '[data-blok-id], [data-blok-component="block"], .ce-block'
          )
        );
        const topLevelBlocks = saved.blocks.filter((b) => !b.parent);
        const domIdx = allBlockEls.indexOf(blockEl);
        if (domIdx >= 0 && topLevelBlocks[domIdx]?.id) {
          targetBlockId = topLevelBlocks[domIdx].id!;
        }
      }

      // If a habit tag is dropped without a value, prompt the user for the value first
      if (
        item.type === "tag" &&
        !item.value &&
        item.tagType === "habit"
      ) {
        setPendingTagPrompt({
          mode: "drop",
          target: {
            name: item.label,
            tagType: item.tagType,
            customField: item.customField,
          },
          item,
          targetBlockId,
          baseSerialized,
        });
        return;
      }

      const result = applySidebarItemToBlock(baseSerialized, targetBlockId, item, contentMode);
      const nextDoc = parseBlokContent(result.content);
      if (nextDoc && blok.isReady) {
        isApplyingExternalRef.current = true;
        try {
          await blok.render(nextDoc);
        } finally {
          window.setTimeout(() => {
            isApplyingExternalRef.current = false;
          }, 60);
        }
      }
      lastEmittedRef.current = result.content;
      onChangeRef.current(result.content);

      if (onSidebarItemDropped) {
        onSidebarItemDropped(item, result.blockId);
      } else if (result.addedText) {
        toast.success(`"${result.addedText}" nota eklendi`);
      }
    } catch (err) {
      console.warn("Sidebar drop onto Blok editor block failed:", err);
    }
  };

  const handleConfirmPendingTagValue = async (canonicalValue: string, formattedToken: string) => {
    const pending = pendingTagPrompt;
    setPendingTagPrompt(null);
    if (!pending) return;

    if (pending.mode === "inline") {
      insertTextAtTrigger(pending.triggerSnapshot, `${formattedToken} `);
      return;
    }

    const enrichedItem: SidebarDropItem = {
      ...pending.item,
      value: canonicalValue,
      text: formatTagWithValue(pending.item.label, canonicalValue),
    };
    const result = applySidebarItemToBlock(
      pending.baseSerialized,
      pending.targetBlockId,
      enrichedItem,
      contentMode
    );
    const nextDoc = parseBlokContent(result.content);
    if (nextDoc && blok.isReady) {
      isApplyingExternalRef.current = true;
      try {
        await blok.render(nextDoc);
      } finally {
        window.setTimeout(() => {
          isApplyingExternalRef.current = false;
        }, 60);
      }
    }
    lastEmittedRef.current = result.content;
    onChangeRef.current(result.content);
    if (onSidebarItemDropped) {
      onSidebarItemDropped(enrichedItem, result.blockId);
    } else if (result.addedText) {
      toast.success(`"${result.addedText}" nota eklendi`);
    }
  };

  return (
    <div
      ref={containerRef}
      className={
        borderless
          ? "relative inkwell-blok-surface inkwell-blok-surface--borderless"
          : "relative inkwell-blok-surface rounded-lg border border-border/80 bg-card/50 transition-colors focus-within:border-foreground/25"
      }
      onDragOver={handleEditorDragOver}
      onDragLeave={handleEditorDragLeave}
      onDrop={handleEditorDrop}
      onKeyDownCapture={handleKeyDownCapture}
      onKeyUp={handleKeyUp}
      onClick={() => {
        if (trigger) setTrigger(null);
      }}
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
          setTrigger(null);
          void flushSave();
        }
      }}
      data-testid="blok-note-editor"
    >
      <div className={borderless ? "inkwell-blok-shell inkwell-blok-shell--borderless" : "inkwell-blok-shell"}>
        <BlokEditor
          ref={blok.ref}
          tools={tools}
          data={initialData}
          theme={theme}
          locale="tr"
          autofocus={Boolean(autoFocus)}
          placeholder={placeholder || "Yazmaya başlayın veya '/' tuşu ile blok ekleyin..."}
          minHeight={minHeight}
          onChange={() => {
            scheduleSave();
          }}
          data-testid="blok-editor-surface"
        />
      </div>

      {/* Mobile & Tablet Touch Block Quick-Bar (hidden on desktop to preserve zero-toolbar Notion feel) */}
      <div
        className="lg:hidden flex items-center gap-1.5 px-2 py-1.5 mt-2 rounded-xl border border-border/80 bg-secondary/50 overflow-x-auto no-scrollbar"
        onMouseDown={(e) => e.preventDefault()}
        data-testid="mobile-blok-quickbar"
      >
        <button
          type="button"
          onClick={() => {
            setMobileBlockFilter("");
            setMobileSheetOpen(true);
          }}
          className="min-h-[40px] px-3 rounded-lg bg-foreground text-background text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] transition-transform cursor-pointer"
          data-testid="mobile-add-block-btn"
        >
          <Plus className="w-4 h-4" />
          <span>Blok Ekle</span>
        </button>

        <button
          type="button"
          onClick={() => insertBlockAtCursor("drawing")}
          className="min-h-[40px] px-3 rounded-lg bg-background border border-border text-foreground text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] transition-transform cursor-pointer"
          title="Çizim Bloğu Ekle"
          data-testid="mobile-quick-drawing-btn"
        >
          <PenTool className="w-3.5 h-3.5 text-[hsl(var(--accent-tag))]" />
          <span>Çizim</span>
        </button>

        <button
          type="button"
          onClick={() => insertBlockAtCursor("list", { style: "checklist", text: "", checked: false })}
          className="min-h-[40px] px-2.5 rounded-lg bg-background border border-border text-foreground text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          title="Yapılacaklar Maddesi Ekle"
        >
          <CheckSquare className="w-3.5 h-3.5" />
          <span>Görev</span>
        </button>

        <div className="h-5 w-px bg-border mx-0.5 shrink-0" />

        <button
          type="button"
          onClick={() => insertInlineToken("#")}
          className="min-w-[40px] min-h-[40px] rounded-lg bg-background border border-border text-[hsl(var(--accent-tag))] font-mono text-sm font-semibold inline-flex items-center justify-center shrink-0 cursor-pointer"
          title="Etiket Ekle (#)"
        >
          #
        </button>
        <button
          type="button"
          onClick={() => insertInlineToken("@")}
          className="min-w-[40px] min-h-[40px] rounded-lg bg-background border border-border text-[hsl(var(--accent-mention))] font-mono text-sm font-semibold inline-flex items-center justify-center shrink-0 cursor-pointer"
          title="Kişi Ekle (@)"
        >
          @
        </button>
        <button
          type="button"
          onClick={() => insertInlineToken("[[")}
          className="min-w-[40px] min-h-[40px] rounded-lg bg-background border border-border text-foreground font-mono text-xs font-semibold inline-flex items-center justify-center shrink-0 cursor-pointer"
          title="Not Bağlantısı ([[)"
        >
          [[
        </button>

        <div className="h-5 w-px bg-border mx-0.5 shrink-0" />

        <button
          type="button"
          onClick={() => moveCurrentBlock(-1)}
          className="min-w-[40px] min-h-[40px] rounded-lg bg-background border border-border text-muted-foreground hover:text-foreground inline-flex items-center justify-center shrink-0 cursor-pointer"
          title="Bloğu Yukarı Taşı"
          aria-label="Bloğu Yukarı Taşı"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => moveCurrentBlock(1)}
          className="min-w-[40px] min-h-[40px] rounded-lg bg-background border border-border text-muted-foreground hover:text-foreground inline-flex items-center justify-center shrink-0 cursor-pointer"
          title="Bloğu Aşağı Taşı"
          aria-label="Bloğu Aşağı Taşı"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={deleteCurrentBlock}
          className="min-w-[40px] min-h-[40px] rounded-lg bg-background border border-border text-muted-foreground hover:text-destructive inline-flex items-center justify-center shrink-0 cursor-pointer"
          title="Aktif Bloğu Sil"
          aria-label="Aktif Bloğu Sil"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Mobile & Tablet Block Picker Bottom Sheet */}
      {mobileSheetOpen && (
        <div
          className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-end justify-center lg:hidden"
          onClick={() => setMobileSheetOpen(false)}
          data-testid="mobile-block-picker-sheet"
        >
          <div
            className="w-full max-w-lg max-h-[82vh] bg-card border-t border-border rounded-t-3xl flex flex-col overflow-hidden pb-[max(1rem,env(safe-area-inset-bottom))] animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag Handle */}
            <div className="w-10 h-1.5 bg-border rounded-full mx-auto mt-3 mb-2 shrink-0" />

            {/* Sheet Header + Filter */}
            <div className="px-4 pb-3 border-b border-border/70 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-base font-semibold text-foreground">Blok Ekle</h3>
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
                  aria-label="Kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="search"
                value={mobileBlockFilter}
                onChange={(e) => setMobileBlockFilter(e.target.value)}
                placeholder="Blok ara (çizim, tablo, başlık, outline...)"
                className="w-full min-h-[44px] px-3 rounded-xl bg-secondary/60 border border-border text-base sm:text-sm text-foreground outline-none focus:border-foreground/30"
              />
            </div>

            {/* Scrollable Block List */}
            <div className="overflow-y-auto px-4 py-3 space-y-4">
              {(["visual", "text", "layout", "media"] as const).map((groupKey) => {
                const items = filteredMobileBlocks.filter((i) => i.group === groupKey);
                if (items.length === 0) return null;
                return (
                  <div key={groupKey} className="space-y-1.5">
                    <div className="text-xs font-medium text-muted-foreground px-1">
                      {MOBILE_GROUP_LABELS[groupKey]}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setMobileSheetOpen(false);
                              insertBlockAtCursor(item.type, item.data);
                            }}
                            className="min-h-[52px] w-full flex items-center gap-3 px-3 py-2 rounded-xl border border-border/70 bg-background/70 hover:bg-secondary/70 active:scale-[0.99] transition-all text-left cursor-pointer"
                          >
                            <div className="w-9 h-9 rounded-lg bg-secondary flex items-center justify-center text-foreground shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-medium text-foreground truncate">{item.label}</div>
                              <div className="text-xs text-muted-foreground truncate">{item.description}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {filteredMobileBlocks.length === 0 && (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  Aramanızla eşleşen blok bulunamadı.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Notion-style floating inline autocomplete for #tags, @people, [[wikilinks]] */}
      {trigger && popupStyle && (suggestions.length > 0 || loadingSuggestions) && (
        <div
          style={popupStyle}
          className="fixed z-[80] rounded-xl border border-border bg-popover text-popover-foreground shadow-lg p-1.5 animate-in fade-in zoom-in-95 duration-100"
          onMouseDown={(e) => e.preventDefault()}
          data-testid="blok-inline-autocomplete"
        >
          <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-muted-foreground border-b border-border/60 mb-1">
            {trigger.kind === "tag" && <Hash className="w-3 h-3 text-[hsl(var(--accent-tag))]" />}
            {trigger.kind === "person" && <AtSign className="w-3 h-3 text-[hsl(var(--accent-mention))]" />}
            {trigger.kind === "wikilink" && <Link2 className="w-3 h-3 text-foreground/70" />}
            <span>
              {trigger.kind === "tag"
                ? "Etiketler"
                : trigger.kind === "person"
                ? "Kişiler"
                : "Not Bağlantısı"}
            </span>
          </div>

          {loadingSuggestions && suggestions.length === 0 ? (
            <div className="px-2 py-2.5 text-xs text-muted-foreground">Aranıyor...</div>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-0.5">
              {suggestions.map((opt, idx) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => applySuggestion(opt)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full min-h-[42px] sm:min-h-0 text-left px-2.5 py-2 sm:py-1.5 rounded-lg text-sm sm:text-xs transition-colors flex flex-col justify-center gap-0.5 cursor-pointer ${
                    idx === selectedIndex
                      ? "bg-secondary text-foreground"
                      : "text-foreground/85 hover:bg-secondary/60"
                  }`}
                >
                  <span
                    className={`truncate font-medium ${
                      trigger.kind === "tag"
                        ? "font-mono text-[hsl(var(--accent-tag))]"
                        : trigger.kind === "person"
                        ? "font-mono text-[hsl(var(--accent-mention))]"
                        : "text-foreground"
                    }`}
                  >
                    {opt.label}
                  </span>
                  {opt.sublabel && (
                    <span className="text-[11px] sm:text-[10px] text-muted-foreground truncate">{opt.sublabel}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <TagValueDialog
        open={Boolean(pendingTagPrompt)}
        target={pendingTagPrompt?.target || null}
        onCancel={() => setPendingTagPrompt(null)}
        onConfirm={handleConfirmPendingTagValue}
      />
    </div>
  );
}
