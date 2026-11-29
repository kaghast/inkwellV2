import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OutputData } from "@bloklabs/core";
import { BlokEditor, useBlokHandle } from "@bloklabs/react";
import { useTheme } from "@/contexts/ThemeContext";
import api from "@/lib/api";
import type { Tag, Person, Note } from "@/types";
import {
  blokToPlainText,
  convertLegacyModeContentToBlokDoc,
  createEmptyBlokDoc,
  parseBlokContent,
  serializeBlokContent,
  type BlokDocument,
} from "@/lib/blokContent";
import { createInkwellBlokTools } from "@/components/blok/blokTools";
import { Hash, AtSign, Link2 } from "lucide-react";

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
}

function toBlokDoc(raw: string, contentMode?: string | null): BlokDocument {
  if (!raw || !raw.trim()) return createEmptyBlokDoc();
  const parsed = parseBlokContent(raw);
  if (parsed) return parsed;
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
    // Avoid hijacking Markdown heading shortcuts (# , ## , ### ) when query is empty at col 0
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
        blocks: saved.blocks || [],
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
          const opts: InlineSuggestionOption[] = (Array.isArray(data) ? data : []).slice(0, 8).map((t) => ({
            key: `tag-${t.tag_id || t.name}`,
            label: `#${t.name}`,
            insertText: `#${t.name} `,
          }));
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
          const opts: InlineSuggestionOption[] = (Array.isArray(data) ? data : []).slice(0, 8).map((p) => ({
            key: `person-${p.person_id || p.name}`,
            label: `@${p.name}`,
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

  const applySuggestion = useCallback(
    (option: InlineSuggestionOption) => {
      if (!trigger) return;
      try {
        const { node, startOffset, endOffset } = trigger;
        const val = node.nodeValue || "";
        const nextVal = val.slice(0, startOffset) + option.insertText + val.slice(endOffset);
        node.nodeValue = nextVal;

        const caretPos = startOffset + option.insertText.length;
        const sel = window.getSelection();
        if (sel) {
          const r = document.createRange();
          r.setStart(node, caretPos);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
        }

        // Notify Blok contenteditable that text mutated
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
    [trigger, scheduleSave]
  );

  const handleKeyUp = useCallback(() => {
    const active = detectInlineTrigger(containerRef.current);
    setTrigger(active);
  }, []);

  const handleKeyDownCapture = async (e: React.KeyboardEvent) => {
    // Handle floating inline suggestion navigation first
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

  // Clamp popup position safely within viewport
  const popupStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (!trigger) return undefined;
    const width = 264;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
    const vh = typeof window !== "undefined" ? window.innerHeight : 768;
    const left = Math.max(12, Math.min(trigger.rect.left, vw - width - 16));
    const top = Math.min(trigger.rect.top, vh - 260);
    return { top, left, width };
  }, [trigger]);

  return (
    <div
      ref={containerRef}
      className={
        borderless
          ? "relative inkwell-blok-surface inkwell-blok-surface--borderless"
          : "relative inkwell-blok-surface rounded-lg border border-border/80 bg-card/50 transition-colors focus-within:border-foreground/25"
      }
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

      {/* Notion-style floating inline autocomplete for #tags, @people, [[wikilinks]] */}
      {trigger && popupStyle && (suggestions.length > 0 || loadingSuggestions) && (
        <div
          style={popupStyle}
          className="fixed z-[80] rounded-lg border border-border bg-popover text-popover-foreground shadow-lg p-1.5 animate-in fade-in zoom-in-95 duration-100"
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
            <div className="px-2 py-2 text-xs text-muted-foreground">Aranıyor...</div>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-0.5">
              {suggestions.map((opt, idx) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => applySuggestion(opt)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full text-left px-2 py-1.5 rounded-md text-xs transition-colors flex flex-col gap-0.5 cursor-pointer ${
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
                    <span className="text-[10px] text-muted-foreground truncate">{opt.sublabel}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
