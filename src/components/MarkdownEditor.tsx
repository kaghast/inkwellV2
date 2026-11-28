import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OutputData } from "@bloklabs/core";
import { BlokEditor, useBlokHandle } from "@bloklabs/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTheme } from "@/contexts/ThemeContext";
import api from "@/lib/api";
import type { Tag, Person, Note } from "@/types";
import {
  blokToPlainText,
  createEmptyBlokDoc,
  markdownToBlokDataSync,
  parseBlokContent,
  serializeBlokContent,
  type BlokDocument,
} from "@/lib/blokContent";
import { parseTimeSlotBlock } from "@/lib/timeslot";
import { createInkwellBlokTools } from "@/components/blok/blokTools";
import ReminderDialog from "@/components/ReminderDialog";
import ImageUploadDialog from "@/components/ImageUploadDialog";
import FileUploadDialog from "@/components/FileUploadDialog";
import TimeSlotDialog from "@/components/TimeSlotDialog";
import MergeNoteDialog from "@/components/MergeNoteDialog";
import { toast } from "sonner";
import {
  Hash,
  AtSign,
  Link2,
  Image as ImageIcon,
  BellRing,
  CalendarClock,
  Paperclip,
  GitMerge,
  Maximize2,
  Minimize2,
  Save,
  Search,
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
}

function toBlokDoc(raw: string): BlokDocument {
  if (!raw || !raw.trim()) return createEmptyBlokDoc();
  const parsed = parseBlokContent(raw);
  if (parsed) return parsed;
  return markdownToBlokDataSync(raw);
}

export default function MarkdownEditor({
  value,
  onChange,
  placeholder,
  autoFocus,
  onSubmit,
  onCancel,
  title,
  onTitleChange,
  noteId,
}: Props) {
  const { theme } = useTheme();
  const blok = useBlokHandle();
  const tools = useMemo(() => createInkwellBlokTools(), []);

  // Seed initial document only once on mount; external prop updates sync via blok.render()
  const initialData = useMemo<OutputData>(() => {
    const doc = toBlokDoc(value);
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

  const [reminderOpen, setReminderOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [fileOpen, setFileOpen] = useState(false);
  const [timeSlotOpen, setTimeSlotOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [fullFocus, setFullFocus] = useState(false);

  // Quick-insert popovers (#tag, @person, [[wikilink]])
  const [pickerKind, setPickerKind] = useState<null | "tag" | "person" | "wikilink">(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerTags, setPickerTags] = useState<Tag[]>([]);
  const [pickerPeople, setPickerPeople] = useState<Person[]>([]);
  const [pickerNotes, setPickerNotes] = useState<NoteSuggestionItem[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);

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

  // Sync external `value` changes (e.g., reset to "", drag-drop tag/person, restore version)
  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value || "";
    if (!blok.isReady) return;

    const nextDoc = toBlokDoc(value || "");
    isApplyingExternalRef.current = true;
    const op = nextDoc.blocks.length === 0 ? blok.clear() : blok.render(nextDoc);
    Promise.resolve(op)
      .catch(() => undefined)
      .finally(() => {
        window.setTimeout(() => {
          isApplyingExternalRef.current = false;
        }, 60);
      });
  }, [value, blok]);

  // Escape exits full focus; Ctrl/Cmd+Enter saves & submits
  useEffect(() => {
    if (!fullFocus) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFullFocus(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullFocus]);

  // Load suggestions when quick-insert popover opens or query changes
  useEffect(() => {
    if (!pickerKind) return;
    let cancelled = false;
    setPickerLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        if (pickerKind === "tag") {
          const { data } = await api.get<Tag[]>("/tags", { params: { q: pickerQuery || undefined } });
          if (!cancelled) setPickerTags(Array.isArray(data) ? data : []);
        } else if (pickerKind === "person") {
          const { data } = await api.get<Person[]>("/people", { params: { q: pickerQuery || undefined } });
          if (!cancelled) setPickerPeople(Array.isArray(data) ? data : []);
        } else if (pickerKind === "wikilink") {
          const { data } = await api.get<Note[]>("/notes", { params: { q: pickerQuery || undefined } });
          if (!cancelled) {
            const list = Array.isArray(data) ? data : [];
            setPickerNotes(
              list
                .filter((n) => n.note_id !== noteId)
                .slice(0, 15)
                .map((n) => ({
                  note_id: n.note_id,
                  title: n.title || "Başlıksız Not",
                  slug: n.slug,
                  date: n.date,
                  snippet: blokToPlainText(n.content || "").slice(0, 70),
                }))
            );
          }
        }
      } catch {
        // ignore network errors in suggestions
      } finally {
        if (!cancelled) setPickerLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pickerKind, pickerQuery, noteId]);

  const insertBlokBlock = useCallback(
    async (type: string, data: Record<string, any>) => {
      const editor = blok.current;
      if (!editor) return;
      try {
        const count = editor.blocks.getBlocksCount();
        const currentIdx = editor.blocks.getCurrentBlockIndex();
        const targetIdx = currentIdx >= 0 && currentIdx < count ? currentIdx + 1 : count;
        editor.blocks.insert(type, data, undefined, targetIdx, true);
        await flushSave();
      } catch (err) {
        console.warn("Could not insert Blok block:", err);
      }
    },
    [blok, flushSave]
  );

  const appendBlokBlocks = useCallback(
    async (blocksToAppend: Array<{ type: string; data: Record<string, any> }>) => {
      const editor = blok.current;
      if (!editor || blocksToAppend.length === 0) return;
      try {
        let insertAt = editor.blocks.getBlocksCount();
        for (const b of blocksToAppend) {
          editor.blocks.insert(b.type, b.data, undefined, insertAt++, false);
        }
        await flushSave();
      } catch (err) {
        console.warn("Could not append Blok blocks:", err);
      }
    },
    [blok, flushSave]
  );

  const insertInlineToken = useCallback(
    async (token: string) => {
      const editor = blok.current;
      if (!editor) return;
      try {
        const saved = await editor.save();
        const blocks = [...(saved.blocks || [])];
        const idx = editor.blocks.getCurrentBlockIndex();
        const targetIdx = idx >= 0 && idx < blocks.length ? idx : blocks.length - 1;
        const target = targetIdx >= 0 ? blocks[targetIdx] : null;

        if (target && (target.type === "paragraph" || target.type === "list" || target.type === "header" || target.type === "quote")) {
          const prevText = (target.data as any)?.text;
          const nextSegs = Array.isArray(prevText)
            ? [...prevText, { text: prevText.length > 0 ? ` ${token} ` : `${token} ` }]
            : [{ text: typeof prevText === "string" && prevText ? `${prevText} ${token} ` : `${token} ` }];
          blocks[targetIdx] = {
            ...target,
            data: { ...(target.data || {}), text: nextSegs },
          };
          const nextDoc: BlokDocument = {
            time: Date.now(),
            version: saved.version || "2.1.0",
            blocks,
          };
          isApplyingExternalRef.current = true;
          await blok.render(nextDoc);
          const serialized = serializeBlokContent(nextDoc);
          lastEmittedRef.current = serialized;
          onChangeRef.current(serialized);
          window.setTimeout(() => {
            isApplyingExternalRef.current = false;
          }, 50);
        } else {
          await insertBlokBlock("paragraph", { text: [{ text: `${token} ` }] });
        }
      } catch {
        await insertBlokBlock("paragraph", { text: [{ text: `${token} ` }] });
      }
    },
    [blok, insertBlokBlock]
  );

  const handleKeyDownCapture = async (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && onSubmit) {
      e.preventDefault();
      await flushSave();
      onSubmit();
    } else if (e.key === "Escape" && !fullFocus && onCancel) {
      // Only cancel when no Blok popover/menu is open
      const activePopover = document.querySelector("[data-blok-popover-opened='true'], .ce-popover--opened");
      if (!activePopover) {
        onCancel();
      }
    }
  };

  const handleReminderConfirm = async (isoDateTime: string, text: string) => {
    await insertBlokBlock("reminder", {
      at: isoDateTime,
      text: text || "Hatırlatma",
    });
    toast.success("Hatırlatma bloğu eklendi");
  };

  const handleTimeSlotConfirm = async (markdownBlock: string) => {
    const inner = markdownBlock.replace(/^```timeslot\s*\n?/i, "").replace(/\n?```\s*$/, "");
    const parsed = parseTimeSlotBlock(inner);
    await insertBlokBlock("timeslot", { ...parsed });
    toast.success("Zaman dilimi bloğu eklendi");
  };

  const handleImageConfirm = async (markdownImg: string) => {
    const m = markdownImg.match(/!\[([^\]]*)\]\(([^)\s]+)/);
    const url = m ? m[2] : markdownImg.trim();
    const rawAlt = m ? m[1] : "";
    const alt = rawAlt.split("|")[0].trim();
    if (!url) return;
    await insertBlokBlock("image", {
      url,
      alt,
      caption: alt,
    });
    toast.success("Görsel eklendi");
  };

  const handleFileInsert = async (markdownLink: string) => {
    const m = markdownLink.match(/\[([^\]]+)\]\(([^)\s]+)\)/);
    if (m) {
      const fileName = m[1].replace(/^📎\s*/, "").trim();
      const url = m[2].trim();
      await insertBlokBlock("file", { url, fileName });
      toast.success("Dosya eklendi");
    } else if (markdownLink.trim()) {
      await insertBlokBlock("paragraph", { text: [{ text: markdownLink.trim() }] });
    }
  };

  const handleMergeConfirm = async (mergedMarkdown: string, mergedNote: Note) => {
    const sourceContent = mergedNote?.content || mergedMarkdown;
    const sourceDoc = toBlokDoc(sourceContent);
    const blocksToAdd: Array<{ type: string; data: Record<string, any> }> = [
      { type: "divider", data: {} },
    ];
    if (mergedNote?.title) {
      blocksToAdd.push({
        type: "header",
        data: { level: 3, text: [{ text: mergedNote.title }] },
      });
    }
    for (const b of sourceDoc.blocks) {
      if (b.parent) continue;
      blocksToAdd.push({ type: b.type, data: (b.data as Record<string, any>) || {} });
    }
    await appendBlokBlocks(blocksToAdd);
    toast.success("Not blokları birleştirildi");
  };

  const editorBody = (
    <div
      className={
        fullFocus
          ? "fixed inset-0 z-50 bg-background flex flex-col overflow-hidden"
          : "relative rounded-lg border border-border bg-card/60 transition-colors focus-within:border-foreground/30"
      }
      onKeyDownCapture={handleKeyDownCapture}
      onBlur={() => {
        void flushSave();
      }}
      data-testid="blok-note-editor"
    >
      {/* Compact Editorial Toolbar for Inkwell-specific quick inserts */}
      <div
        className={`flex items-center justify-between gap-1.5 flex-wrap px-2.5 py-1.5 border-b border-border/70 bg-secondary/40 ${
          fullFocus ? "px-6 py-2.5" : "rounded-t-lg"
        }`}
      >
        <div className="flex items-center gap-0.5 flex-wrap">
          {/* #Tag Picker */}
          <Popover
            open={pickerKind === "tag"}
            onOpenChange={(open) => {
              setPickerKind(open ? "tag" : null);
              setPickerQuery("");
            }}
          >
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                title="Etiket ekle (#etiket)"
              >
                <Hash className="w-3.5 h-3.5 text-[hsl(var(--accent-tag))]" />
                <span className="hidden sm:inline">Etiket</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-60 p-2" align="start">
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-muted-foreground" />
                  <Input
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Etiket ara veya yaz..."
                    className="h-7 pl-7 text-xs"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && pickerQuery.trim()) {
                        e.preventDefault();
                        const clean = pickerQuery.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase();
                        void insertInlineToken(`#${clean}`);
                        setPickerKind(null);
                      }
                    }}
                  />
                </div>
                <div className="max-h-44 overflow-y-auto space-y-0.5">
                  {pickerQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        const clean = pickerQuery.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase();
                        void insertInlineToken(`#${clean}`);
                        setPickerKind(null);
                      }}
                      className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-muted font-mono text-[hsl(var(--accent-tag))]"
                    >
                      + #{pickerQuery.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase()}
                    </button>
                  )}
                  {pickerLoading ? (
                    <div className="px-2 py-2 text-[11px] text-muted-foreground">Yükleniyor...</div>
                  ) : (
                    pickerTags.slice(0, 15).map((t) => (
                      <button
                        key={t.tag_id || t.name}
                        type="button"
                        onClick={() => {
                          void insertInlineToken(`#${t.name}`);
                          setPickerKind(null);
                        }}
                        className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-muted font-mono text-foreground"
                      >
                        #{t.name}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {/* @Person Picker */}
          <Popover
            open={pickerKind === "person"}
            onOpenChange={(open) => {
              setPickerKind(open ? "person" : null);
              setPickerQuery("");
            }}
          >
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                title="Kişi ekle (@kişi)"
              >
                <AtSign className="w-3.5 h-3.5 text-[hsl(var(--accent-mention))]" />
                <span className="hidden sm:inline">Kişi</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-60 p-2" align="start">
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-muted-foreground" />
                  <Input
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Kişi ara veya yaz..."
                    className="h-7 pl-7 text-xs"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && pickerQuery.trim()) {
                        e.preventDefault();
                        const clean = pickerQuery.trim().replace(/^@/, "").replace(/\s+/g, "-").toLowerCase();
                        void insertInlineToken(`@${clean}`);
                        setPickerKind(null);
                      }
                    }}
                  />
                </div>
                <div className="max-h-44 overflow-y-auto space-y-0.5">
                  {pickerQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        const clean = pickerQuery.trim().replace(/^@/, "").replace(/\s+/g, "-").toLowerCase();
                        void insertInlineToken(`@${clean}`);
                        setPickerKind(null);
                      }}
                      className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-muted font-mono text-[hsl(var(--accent-mention))]"
                    >
                      + @{pickerQuery.trim().replace(/^@/, "").replace(/\s+/g, "-").toLowerCase()}
                    </button>
                  )}
                  {pickerLoading ? (
                    <div className="px-2 py-2 text-[11px] text-muted-foreground">Yükleniyor...</div>
                  ) : (
                    pickerPeople.slice(0, 15).map((p) => (
                      <button
                        key={p.person_id || p.name}
                        type="button"
                        onClick={() => {
                          void insertInlineToken(`@${p.name}`);
                          setPickerKind(null);
                        }}
                        className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-muted font-mono text-foreground"
                      >
                        @{p.name}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {/* [[Wikilink]] Picker */}
          <Popover
            open={pickerKind === "wikilink"}
            onOpenChange={(open) => {
              setPickerKind(open ? "wikilink" : null);
              setPickerQuery("");
            }}
          >
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                title="Not bağlantısı ekle ([[Not]])"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Bağlantı</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-2" align="start">
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-muted-foreground" />
                  <Input
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Bağlanacak notu ara..."
                    className="h-7 pl-7 text-xs"
                    autoFocus
                  />
                </div>
                <div className="max-h-52 overflow-y-auto space-y-1">
                  {pickerLoading ? (
                    <div className="px-2 py-2 text-[11px] text-muted-foreground">Aranıyor...</div>
                  ) : pickerNotes.length === 0 ? (
                    <div className="px-2 py-2 text-[11px] text-muted-foreground">Not bulunamadı</div>
                  ) : (
                    pickerNotes.map((n) => (
                      <button
                        key={n.note_id}
                        type="button"
                        onClick={() => {
                          void insertInlineToken(`[[${n.title}]]`);
                          setPickerKind(null);
                        }}
                        className="w-full text-left px-2 py-1.5 rounded hover:bg-muted transition-colors"
                      >
                        <div className="text-xs font-medium text-foreground truncate">{n.title}</div>
                        {n.snippet && (
                          <div className="text-[10px] text-muted-foreground truncate">{n.snippet}</div>
                        )}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </PopoverContent>
          </Popover>

          <div className="h-4 w-px bg-border mx-1" />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setReminderOpen(true)}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            title="Hatırlatma bloğu ekle"
          >
            <BellRing className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span className="hidden md:inline">Hatırlatma</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setTimeSlotOpen(true)}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            title="Zaman dilimi bloğu ekle"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Zaman</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setImageOpen(true)}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            title="Görsel ekle"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Görsel</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setFileOpen(true)}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            title="Dosya ekle"
          >
            <Paperclip className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Dosya</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setMergeOpen(true)}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            title="Başka notu buraya birleştir"
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Birleştir</span>
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden xl:inline text-[11px] font-mono text-muted-foreground/80 pr-1">
            Blok eklemek için / yazın
          </span>
          {fullFocus && onSubmit && (
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                await flushSave();
                onSubmit();
              }}
              className="h-7 px-2.5 text-xs gap-1"
            >
              <Save className="w-3.5 h-3.5" /> Kaydet
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setFullFocus((v) => !v)}
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            title={fullFocus ? "Tam ekrandan çık (Esc)" : "Tam ekran odak modu"}
          >
            {fullFocus ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </Button>
        </div>
      </div>

      {/* Full Focus Title Header */}
      {fullFocus && onTitleChange && (
        <div className="max-w-3xl w-full mx-auto px-6 pt-6">
          <Input
            value={title || ""}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Not Başlığı..."
            className="font-serif text-3xl font-semibold border-none px-0 h-auto shadow-none focus-visible:ring-0 bg-transparent"
          />
        </div>
      )}

      {/* Official Blok Editor Canvas */}
      <div
        className={
          fullFocus
            ? "flex-1 overflow-y-auto px-6 py-4"
            : "px-3 sm:px-5 py-3 min-h-[190px]"
        }
      >
        <div className={fullFocus ? "max-w-3xl mx-auto" : "inkwell-blok-shell"}>
          <BlokEditor
            ref={blok.ref}
            tools={tools}
            data={initialData}
            theme={theme}
            locale="tr"
            autofocus={Boolean(autoFocus)}
            placeholder={placeholder || "Yazmaya başlayın veya blok eklemek için '/' tuşuna basın..."}
            minHeight={fullFocus ? 420 : 160}
            onChange={() => {
              scheduleSave();
            }}
            data-testid="blok-editor-surface"
          />
        </div>
      </div>

      {/* Inkwell Insert Dialogs */}
      <ReminderDialog
        open={reminderOpen}
        onOpenChange={setReminderOpen}
        onConfirm={handleReminderConfirm}
      />
      <TimeSlotDialog
        open={timeSlotOpen}
        onOpenChange={setTimeSlotOpen}
        onConfirm={handleTimeSlotConfirm}
      />
      <ImageUploadDialog
        open={imageOpen}
        onOpenChange={setImageOpen}
        onConfirm={handleImageConfirm}
      />
      <FileUploadDialog
        open={fileOpen}
        onOpenChange={setFileOpen}
        onInsert={handleFileInsert}
      />
      <MergeNoteDialog
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        currentNoteId={noteId}
        onConfirm={handleMergeConfirm}
      />
    </div>
  );

  return editorBody;
}
