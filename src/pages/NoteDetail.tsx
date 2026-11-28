import NoteAiPanel from "@/components/NoteAiPanel";
import ObjectRelationsPanel from "@/components/ObjectRelationsPanel";
import React, { useEffect, useState, useMemo, useCallback } from "react";
import { useParams, useNavigate, Link, useSearchParams } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";
import AppMenubar from "@/components/AppMenubar";
import MarkdownEditor from "@/components/MarkdownEditor";
import { taskToCard } from "@/components/journal/taskToCard";
import MarkdownView from "@/components/MarkdownView";
import { FilterProvider, type FilterCtx } from "@/contexts/FilterContext";
import { useDrawerTabs } from "@/contexts/DrawerTabsContext";
import { periodLabel } from "@/lib/period";
import MiniMap from "@/components/MiniMap";
import NoteAreasBar from "@/components/areas/NoteAreasBar";
import { DriveFilesField } from "@/components/drive/DriveFiles";
import LocationPicker from "@/components/LocationPicker";
import { CustomFieldsForm, CustomFieldsView } from "@/components/CustomFieldsRenderer";
import { formatDisplayDatetime, toDateTimeLocal } from "@/lib/datetime";
import { appendTextToBlokContent, blokToPlainText, isBlokContent } from "@/lib/blokContent";
import { extractWikilinkTargets } from "@/lib/wikilinks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  ArrowLeft,
  MapPin,
  Pencil,
  Save,
  Trash2,
  X,
  Boxes,
  Calendar,
  Layers,
  Pin,
  Copy,
  Check,
  Link as LinkIcon,
  Network,
  Kanban,
  Link2,
  ArrowUpRight,
  FileText,
  PenTool,
  ListTree,
  Archive,
  ArchiveRestore,
  Maximize2,
  Minimize2,
  Sparkles,
  History,
  Lock,
  Unlock,
  Key,
  Plus,
  MoreVertical,
  Scissors,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import NoteSplitView, { canSplitNote } from "@/components/NoteSplitView";
import { toast } from "sonner";
import type { Note, LocationItem, NoteType, Category } from "@/types";
import DrawingEditor from "@/components/drawing/DrawingEditor";
import DrawingViewer from "@/components/drawing/DrawingViewer";
import OutlineEditor from "@/components/outline/OutlineEditor";
import OutlineViewer from "@/components/outline/OutlineViewer";
import MindmapEditor from "@/components/mindmap/MindmapEditor";
import MindmapViewer from "@/components/mindmap/MindmapViewer";
import NoteCommentsSection from "@/components/NoteCommentsSection";
import NoteVersionsDialog from "@/components/NoteVersionsDialog";
import EncryptNoteDialog from "@/components/EncryptNoteDialog";
import { verifyPassword } from "@/lib/crypto";
import { extractCommentsFromContent, embedCommentsIntoContent } from "@/lib/comments";
import { useLinkTitleSync } from "@/lib/linkTitles";
import { taskPatchBody } from "@/lib/tasks";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export type ContentMode = "markdown" | "drawing" | "outline" | "mindmap";

function detectContentMode(content: string, customFields?: Record<string, any>): ContentMode {
  if (customFields?.content_mode) {
    return customFields.content_mode as ContentMode;
  }
  if (isBlokContent(content)) {
    return "markdown";
  }
  if (/```drawing\s*[\s\S]*?```/.test(content)) {
    return "drawing";
  }
  if (/```mindmap\s*[\s\S]*?```/.test(content)) {
    return "mindmap";
  }
  const lines = (content || "").trim().split("\n").filter((l) => l.trim().length > 0);
  if (lines.length >= 2 && lines.every((l) => /^([ \t]*[-*+]|\d+\.)/.test(l))) {
    return "outline";
  }
  return "markdown";
}

export default function NoteDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { openTab } = useDrawerTabs();
  // Inline #tag / @person links in the note body open a drawer tab instead of a filter page
  const drawerFilter = useMemo<FilterCtx>(
    () => ({
      tryAddFilter: (type, value, e) => {
        if (e.ctrlKey || e.metaKey) return false;
        if (type === "tag") openTab({ kind: "tag", value, label: `#${value}` });
        else if (type === "person") openTab({ kind: "person", value, label: `@${value}` });
        else return false;
        return true;
      },
    }),
    [openTab]
  );
  const [note, setNote] = useState<Note | null>(null);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [loc, setLoc] = useState<LocationItem | null>(null);
  const [noteTypes, setNoteTypes] = useState<NoteType[]>([]);
  const [editing, setEditing] = useState(searchParams.get("edit") === "true");
  const [contentMode, setContentMode] = useState<ContentMode>("markdown");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [dateTime, setDateTime] = useState("");
  const [slug, setSlug] = useState("");
  const [locationId, setLocationId] = useState<string | null>(null);
  const [noteTypeId, setNoteTypeId] = useState<string>("type_plain");
  const [customFields, setCustomFields] = useState<Record<string, any>>({});
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [editingDateInline, setEditingDateInline] = useState(false);
  const [inlineDateVal, setInlineDateVal] = useState("");
  const [detailFullFocus, setDetailFullFocus] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [encryptOpen, setEncryptOpen] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [unlockPass, setUnlockPass] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [createRelatedOpen, setCreateRelatedOpen] = useState(false);
  const [newRelatedTitle, setNewRelatedTitle] = useState("");
  const [newRelatedType, setNewRelatedType] = useState("type_plain");
  const [newRelatedContent, setNewRelatedContent] = useState("");
  const [creatingRelated, setCreatingRelated] = useState(false);

  async function handleCreateRelatedNote(e: React.FormEvent) {
    e.preventDefault();
    if (!note) return;
    setCreatingRelated(true);
    try {
      const { data: newNote } = await api.post<Note>("/notes", {
        title: newRelatedTitle.trim() || "İlişkili Not",
        content: newRelatedContent.trim(),
        date: new Date().toISOString(),
        note_type_id: newRelatedType !== "type_plain" ? newRelatedType : null,
      });

      setAllNotes((prev) => [newNote, ...prev]);
      toast.success(`"${newNote.title || 'İlişkili Not'}" başarıyla oluşturuldu ve bağlandı`);
      setCreateRelatedOpen(false);
      setNewRelatedTitle("");
      setNewRelatedContent("");
    } catch (err: any) {
      toast.error(formatApiError(err) || "İlişkili not oluşturulamadı");
    } finally {
      setCreatingRelated(false);
    }
  }

  const isEncrypted = Boolean(note?.is_encrypted);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!unlockPass.trim() || !note) return;
    setUnlocking(true);
    try {
      const ok = await verifyPassword(unlockPass.trim(), note.password_hash || "");
      if (ok) {
        setIsUnlocked(true);
        setUnlockPass("");
        toast.success("Not kilidi açıldı");
      } else {
        toast.error("Hatalı parola");
      }
    } catch {
      toast.error("Kilit açılırken hata oluştu");
    } finally {
      setUnlocking(false);
    }
  }

  useEffect(() => {
    if (!detailFullFocus) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailFullFocus(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailFullFocus]);

  useEffect(() => {
    if (searchParams.get("edit") === "true") {
      setEditing(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const [noteRes, locsRes, typesRes, allNotesRes] = await Promise.all([
          api.get<Note>(`/notes/${id}`),
          api.get<LocationItem[]>("/locations"),
          api.get<NoteType[]>("/note-types"),
          api.get<Note[]>("/notes"),
        ]);
        const data = noteRes.data;
        setNote(data);
        setAllNotes(Array.isArray(allNotesRes.data) ? allNotesRes.data : []);
        setTitle(data.title || "");
        setContent(data.content || "");
        setContentMode(detectContentMode(data.content || "", data.custom_fields));
        setDateTime(toDateTimeLocal(data.date));
        setInlineDateVal(toDateTimeLocal(data.date));
        setSlug(data.slug || "");
        setLocationId(data.location_id || null);
        setNoteTypeId(data.note_type_id || "type_plain");
        setCustomFields(data.custom_fields || {});
        setLocations(locsRes.data || []);
        setNoteTypes(typesRes.data || []);

        if (data.location_id) {
          const found = (locsRes.data || []).find((l) => l.location_id === data.location_id);
          setLoc(found || null);
        }
      } catch {
        toast.error("Not bulunamadı");
        navigate("/");
      }
    })();
  }, [id, navigate]);

  // Write page titles of untitled links into the note's markdown ([Title](url))
  useLinkTitleSync(
    note?.note_id,
    note?.content,
    Boolean(note) && !note?.archived && !note?.is_encrypted && !editing,
    (next) => {
      setNote((prev) => (prev ? { ...prev, content: next } : prev));
      setContent(next);
    }
  );

  // Compute backlinks and referenced notes
  const relatedNotes = useMemo(() => {
    if (!note || !allNotes.length) return [];
    const currentTitle = (note.title || "").toLowerCase().trim();
    const currentSlug = (note.slug || "").toLowerCase().trim();
    const currentId = note.note_id.toLowerCase().trim();

    // 1. Backlinks: Other notes referencing this note via [[...]]
    const backlinks = allNotes.filter((other) => {
      if (other.note_id === note.note_id || !other.content) return false;
      const targets = extractWikilinkTargets(other.content);
      return targets.some((t) => {
        const target = t.toLowerCase().trim();
        return (
          (currentTitle && target === currentTitle) ||
          (currentSlug && target === currentSlug) ||
          target === currentId
        );
      });
    });

    // 2. Outgoing links: Notes referenced in this note's content via [[...]]
    const outgoingTargets = note.content
      ? extractWikilinkTargets(note.content).map((t) => t.toLowerCase().trim())
      : [];

    const outgoingNotes = allNotes.filter((other) => {
      if (other.note_id === note.note_id) return false;
      const oTitle = (other.title || "").toLowerCase().trim();
      const oSlug = (other.slug || "").toLowerCase().trim();
      const oId = other.note_id.toLowerCase().trim();
      return (
        (oTitle && outgoingTargets.includes(oTitle)) ||
        (oSlug && outgoingTargets.includes(oSlug)) ||
        outgoingTargets.includes(oId)
      );
    });

    // Merge and deduplicate
    const map = new Map<string, { note: Note; isBacklink: boolean; isOutgoing: boolean }>();
    backlinks.forEach((n) => {
      map.set(n.note_id, { note: n, isBacklink: true, isOutgoing: false });
    });
    outgoingNotes.forEach((n) => {
      if (map.has(n.note_id)) {
        map.get(n.note_id)!.isOutgoing = true;
      } else {
        map.set(n.note_id, { note: n, isBacklink: false, isOutgoing: true });
      }
    });

    return Array.from(map.values());
  }, [note, allNotes]);

  const currentType = noteTypes.find(
    (nt) => nt.type_id === (editing ? noteTypeId : note?.note_type_id || "type_plain")
  );

  async function save(keepEditing = false) {
    if (!note) return;
    setBusy(true);
    try {
      const updatedFields = {
        ...customFields,
        content_mode: contentMode,
      };
      const { comments: existingComments } = extractCommentsFromContent(note.content);

      const fullContentToSave = embedCommentsIntoContent(content, existingComments);

      const { data } = await api.put<Note>(`/notes/${note.note_id}`, {
        title,
        content: fullContentToSave,
        date: dateTime,
        slug: slug.trim() || undefined,
        location_id: locationId,
        note_type_id: noteTypeId !== "type_plain" ? noteTypeId : null,
        custom_fields: updatedFields,
      });
      setNote(data);
      setDateTime(toDateTimeLocal(data.date));
      setInlineDateVal(toDateTimeLocal(data.date));
      setSlug(data.slug || "");
      if (!keepEditing) setEditing(false);
      setContent(extractCommentsFromContent(data.content || "").mainContent);
      setContentMode(detectContentMode(data.content || "", data.custom_fields));
      setLoc(locations.find((l) => l.location_id === data.location_id) || null);
      toast.success(keepEditing ? "Değişiklikler kaydedildi" : "Not kaydedildi");

      if (data.slug && data.slug !== id) {
        navigate(`/note/${data.slug}`, { replace: true });
      }
    } catch {
      toast.error("Kayıt başarısız");
    } finally {
      setBusy(false);
    }
  }

  // Global Ctrl+S shortcut: Save note without exiting editing mode, regardless of active content mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        if (note && !note.archived) {
          save(true);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [note, content, title, dateTime, slug, locationId, noteTypeId, customFields, contentMode, editing]);

  async function handleTogglePin() {
    if (!note) return;
    if (note.archived) {
      toast.error("Arşivlenmiş notlar panoya sabitlenemez");
      return;
    }
    try {
      await api.patch(`/notes/${note.note_id}/pin`);
      const newPinned = !note.pinned;
      setNote((prev) => (prev ? { ...prev, pinned: newPinned } : prev));
      toast.success(newPinned ? "Not panoya sabitlendi" : "Sabitleme kaldırıldı");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Sabitleme durumu değiştirilemedi");
    }
  }

  async function handleToggleArchive() {
    if (!note) return;
    try {
      const id = encodeURIComponent(note.note_id);
      const isArchived = Boolean(note.archived);
      let res;
      try {
        res = await api.patch(`/notes/${id}/archive`);
      } catch (err: any) {
        if (err?.response?.status === 404 || err?.response?.status === 405) {
          try {
            res = await api.post(`/notes/${id}/archive`);
          } catch {
            res = await api.put(`/notes/${id}`, { archived: !isArchived });
          }
        } else {
          throw err;
        }
      }
      const nextArchived = Boolean(res?.data?.archived !== undefined ? res.data.archived : !isArchived);
      setNote((prev) => (prev ? { ...prev, archived: nextArchived } : prev));
      if (editing) setEditing(false);
      toast.success(nextArchived ? "Not arşivlendi" : "Not arşivden çıkarıldı");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Arşivleme işlemi başarısız");
    }
  }

  async function handleSaveInlineDate() {
    if (!note || !inlineDateVal) return;
    try {
      const { data } = await api.put<Note>(`/notes/${note.note_id}`, {
        date: inlineDateVal,
      });
      setNote(data);
      setDateTime(toDateTimeLocal(data.date));
      setEditingDateInline(false);
      toast.success("Tarih güncellendi");
    } catch {
      toast.error("Tarih güncellenemedi");
    }
  }

  async function copyNoteUrl() {
    if (!note) return;
    const noteSlugOrId = note.slug || note.note_id;
    const fullUrl = `${window.location.origin}/note/${noteSlugOrId}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      toast.success("Not bağlantısı kopyalandı");
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast.error("Bağlantı kopyalanamadı");
    }
  }

  async function deleteNote() {
    if (!note) return;
    await api.delete(`/notes/${note.note_id}`);
    toast.success("Not silindi");
    navigate("/");
  }

  async function saveNewLocation({ name, lat, lng }: { name: string; lat: number; lng: number }) {
    try {
      const { data } = await api.post<LocationItem>("/locations", { name, lat, lng });
      setLocations((prev) => [data, ...prev]);
      setLocationId(data.location_id);
      setLoc(data);
      toast.success("Konum eklendi");
    } catch (err: any) {
      toast.error(formatApiError(err) || "Konum kaydedilemedi");
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (!note || note.archived) {
      toast.error("Arşivlenmiş veya geçersiz not güncellenemez");
      return;
    }

    const rawData = e.dataTransfer.getData("application/json");
    if (!rawData) return;

    try {
      const payload = JSON.parse(rawData);
      const itemType = payload.type || payload.filterType;
      const itemName = payload.name || payload.label || payload.filterValue || payload.itemId;

      if (!itemName) return;

      if (editing) {
        const plainLower = blokToPlainText(content).toLowerCase();
        if (itemType === "tag") {
          const tagName = String(itemName).replace(/^#/, "").trim().toLowerCase();
          const tagStr = `#${tagName}`;
          if (!plainLower.includes(tagStr)) {
            setContent((prev) => appendTextToBlokContent(prev, tagStr));
          }
          toast.success(`"#${tagName}" etiketi not içeriğine eklendi`);
        } else if (itemType === "person") {
          const personName = String(itemName).replace(/^@/, "").trim().toLowerCase();
          const personStr = `@${personName}`;
          if (!plainLower.includes(personStr)) {
            setContent((prev) => appendTextToBlokContent(prev, personStr));
          }
          toast.success(`"@${personName}" kişi bilgisi not içeriğine eklendi`);
        } else if (itemType === "location") {
          const locId = payload.location_id || payload.itemId;
          const locName = payload.name || payload.label || "Konum";
          setLocationId(locId);
          const foundLoc = locations.find((l) => l.location_id === locId) || ({ location_id: locId, name: locName } as LocationItem);
          setLoc(foundLoc);
          const locTag = `📍 ${locName}`;
          if (!blokToPlainText(content).includes(locTag)) {
            setContent((prev) => appendTextToBlokContent(prev, locTag));
          }
          toast.success(`"${locName}" konumu nota eklendi`);
        } else if (itemType === "sticker") {
          const stickerContent = payload.content || itemName;
          setContent((prev) => appendTextToBlokContent(prev, String(stickerContent)));
          toast.success(`"${stickerContent}" sticker/emoji nota eklendi`);
        } else if (itemType === "phrase") {
          const phraseText = payload.phrase || payload.content || itemName;
          setContent((prev) => appendTextToBlokContent(prev, String(phraseText)));
          toast.success(`"${itemName}" cümlesi nota eklendi`);
        }
      } else {
        let updatedTags = Array.isArray(note.tags) ? [...note.tags] : [];
        let updatedPeople = Array.isArray(note.people) ? [...note.people] : [];
        let updatedLocationId = note.location_id;
        let updatedContent = note.content || "";
        const plainLower = blokToPlainText(updatedContent).toLowerCase();

        if (itemType === "tag") {
          const tagName = String(itemName).replace(/^#/, "").trim().toLowerCase();
          if (!updatedTags.includes(tagName)) updatedTags.push(tagName);
          if (!plainLower.includes(`#${tagName}`)) {
            updatedContent = appendTextToBlokContent(updatedContent, `#${tagName}`);
          }
          toast.success(`"#${tagName}" etiketi nota eklendi`);
        } else if (itemType === "person") {
          const personName = String(itemName).replace(/^@/, "").trim().toLowerCase();
          if (!updatedPeople.includes(personName)) updatedPeople.push(personName);
          if (!plainLower.includes(`@${personName}`)) {
            updatedContent = appendTextToBlokContent(updatedContent, `@${personName}`);
          }
          toast.success(`"@${personName}" kişi bilgisi nota eklendi`);
        } else if (itemType === "location") {
          const locId = payload.location_id || payload.itemId;
          const locName = payload.name || payload.label || "Konum";
          updatedLocationId = locId;
          const locTag = `📍 ${locName}`;
          if (!blokToPlainText(updatedContent).includes(locTag)) {
            updatedContent = appendTextToBlokContent(updatedContent, locTag);
          }
          toast.success(`"${locName}" konumu nota eklendi`);
        } else if (itemType === "sticker") {
          const stickerContent = payload.content || itemName;
          updatedContent = appendTextToBlokContent(updatedContent, String(stickerContent));
          toast.success(`"${stickerContent}" sticker/emoji nota eklendi`);
        } else if (itemType === "phrase") {
          const phraseText = payload.phrase || payload.content || itemName;
          updatedContent = appendTextToBlokContent(updatedContent, String(phraseText));
          toast.success(`"${itemName}" cümlesi nota eklendi`);
        } else {
          return;
        }

        const { data: updatedNote } = await api.put<Note>(`/notes/${note.note_id}`, {
          title: note.title,
          content: updatedContent,
          date: note.date,
          tags: updatedTags,
          people: updatedPeople,
          location_id: updatedLocationId,
          note_type_id: note.note_type_id,
          custom_fields: note.custom_fields,
        });

        setNote(updatedNote);
        setContent(extractCommentsFromContent(updatedNote.content || "").mainContent);
        if (updatedLocationId) {
          setLocationId(updatedLocationId);
          setLoc(locations.find((l) => l.location_id === updatedLocationId) || null);
        }
      }
    } catch (err: any) {
      console.error("Drop on note detail failed:", err);
      toast.error("Not güncellenirken bir hata oluştu");
    }
  };

  if (!note) {
    return (
      <div className="paper min-h-screen flex flex-col">
        <AppMenubar />
        <div className="pt-14 lg:pl-16 flex-1 flex items-center justify-center">
          <div className="animate-pulse text-muted-foreground text-sm font-mono">Not yükleniyor...</div>
        </div>
      </div>
    );
  }

  const formattedDate =
    note.period && note.period !== "day"
      ? periodLabel(note.date.slice(0, 10), note.period)
      : formatDisplayDatetime(note.date) || note.date;

  return (
    <div className="paper min-h-screen flex flex-col">
      <AppMenubar />
      <div className="pt-14 lg:pl-16 flex-1 flex flex-col min-w-0">
        <main
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex-1 max-w-3xl w-full mx-auto px-5 py-8 transition-all duration-200 rounded-2xl ${
            isDragOver ? "ring-2 ring-primary/40 border border-primary bg-primary/5 shadow-lg" : ""
          }`}
          data-testid="note-detail"
        >
          {/* Navigation & Actions Top Bar */}
          <div className="flex items-center justify-between gap-2 mb-6">
            <button
              className="flex items-center gap-1.5 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
              onClick={() => navigate(-1)}
              data-testid="note-back-btn"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.25} /> Geri
            </button>

          <div className="flex items-center gap-2">
            {/* Direct Slug Share Button */}
            <button
              onClick={copyNoteUrl}
              className="inline-flex items-center gap-1 text-xs font-mono px-2 py-1 rounded border border-border/80 bg-secondary/60 hover:bg-secondary text-foreground hover:border-foreground/40 transition-colors cursor-pointer"
              title="Notun slug bağlantısını kopyala"
              data-testid="copy-slug-btn"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3 h-3 text-emerald-500" />
                  <span className="text-emerald-500">Kopyalandı</span>
                </>
              ) : (
                <>
                  <LinkIcon className="w-3 h-3 text-muted-foreground" />
                  <span className="truncate max-w-[140px]">/{note.slug || note.note_id}</span>
                  <Copy className="w-3 h-3 ml-0.5 text-muted-foreground" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Archived Alert Banner */}
        {note.archived && (
          <div className="mb-4 p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Bu not arşivlendi. Notu düzenlemek veya silmek için lütfen önce arşivden çıkarın.</span>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={handleToggleArchive}
              className="h-7 text-xs border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 cursor-pointer shrink-0"
            >
              <ArchiveRestore className="w-3.5 h-3.5 mr-1" /> Arşivden Çıkar
            </Button>
          </div>
        )}

        {/* Metadata Header (Date, Category, Note Type) */}
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          {/* Editable Date in read mode */}
          {editingDateInline ? (
            <div className="inline-flex items-center gap-1 bg-secondary border border-border rounded px-2 py-1">
              <input
                type="datetime-local"
                value={inlineDateVal}
                onChange={(e) => setInlineDateVal(e.target.value)}
                className="bg-transparent text-xs text-foreground font-mono outline-none cursor-pointer"
                autoFocus
              />
              <button
                type="button"
                onClick={handleSaveInlineDate}
                className="text-emerald-600 hover:text-emerald-500 p-0.5 cursor-pointer"
                title="Tarihi Kaydet"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingDateInline(false);
                  setInlineDateVal(toDateTimeLocal(note.date));
                }}
                className="text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
                title="İptal"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                if (note.archived) {
                  toast.error("Arşivlenmiş notların tarihi düzenlenemez");
                  return;
                }
                setInlineDateVal(toDateTimeLocal(note.date));
                setEditingDateInline(true);
              }}
              disabled={Boolean(note.archived)}
              className={`inline-flex items-center gap-1.5 text-xs font-mono px-2 py-1 rounded transition-colors ${
                note.archived
                  ? "opacity-75 cursor-default text-muted-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary/60 cursor-pointer"
              }`}
              title={note.archived ? "Arşivlenmiş not (tarih düzenlenemez)" : "Tarih ve saati düzenlemek için tıklayın"}
              data-testid="detail-datetime-btn"
            >
              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
              <span>{formattedDate}</span>
              {!note.archived && <Pencil className="w-2.5 h-2.5 opacity-40 hover:opacity-100" />}
            </button>
          )}

          <div className="flex items-center gap-2">
            {/* Archived Badge in View Mode */}
            {note.archived && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 shadow-2xs">
                <Archive className="w-3.5 h-3.5" />
                <span>Arşivlendi</span>
              </div>
            )}

            {/* Note Type Badge in View Mode */}
            {!editing &&
              currentType &&
              currentType.type_id !== "type_plain" &&
              currentType.type_id !== "default" && (
                <div
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border shadow-2xs"
                  style={{
                    color: currentType.color || "#3b82f6",
                    borderColor: `${currentType.color || "#3b82f6"}40`,
                    backgroundColor: `${currentType.color || "#3b82f6"}15`,
                  }}
                >
                  <Boxes className="w-3.5 h-3.5" />
                  <span>{currentType.name}</span>
                </div>
              )}
          </div>
        </div>

        {editing ? (
          <div className="space-y-4">
            {/* Note Type & Date Selectors in Edit Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-md bg-secondary/50 border border-border/80 text-xs">
              {/* Note Type */}
              <div className="flex items-center gap-1.5">
                <Boxes className="w-4 h-4 text-primary shrink-0" />
                <select
                  value={noteTypeId}
                  onChange={(e) => setNoteTypeId(e.target.value)}
                  className="w-full bg-background border border-border text-xs rounded px-2 py-1 text-foreground cursor-pointer font-medium"
                  data-testid="edit-note-type-select"
                >
                  <option value="type_plain">Düz Metin (Varsayılan)</option>
                  {noteTypes
                    .filter(
                      (nt) =>
                        nt.type_id !== "type_plain" &&
                        nt.type_id !== "default"
                    )
                    .map((nt) => (
                      <option key={nt.type_id} value={nt.type_id}>
                        {nt.name}
                      </option>
                    ))}
                </select>
              </div>

              {/* DateTime */}
              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
                <input
                  type="datetime-local"
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                  className="w-full bg-background border border-border text-xs rounded px-2 py-1 text-foreground font-mono cursor-pointer"
                  data-testid="edit-datetime-input"
                />
              </div>
            </div>

            {/* Title & Slug */}
            <div className="space-y-2">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Başlık"
                data-testid="edit-title-input"
                className="font-serif text-3xl border-0 px-0 focus-visible:ring-0 shadow-none"
              />

              <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                <span className="shrink-0">Slug adresi:</span>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="ornek-not-slug"
                  className="flex-1 bg-secondary/60 border border-border px-2 py-0.5 rounded text-foreground text-xs font-mono"
                  data-testid="edit-slug-input"
                />
              </div>
            </div>

            {/* Custom fields form if note type has parameters */}
            {currentType && currentType.fields && currentType.fields.length > 0 && (
              <CustomFieldsForm
                fields={currentType.fields}
                values={customFields}
                onChange={(fieldId, val) =>
                  setCustomFields((prev) => ({ ...prev, [fieldId]: val }))
                }
                disabled={busy}
              />
            )}

            {/* 3-Mode Content Switcher in Edit Mode */}
            <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-secondary/60 border border-border/80 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground px-1.5">
                <span>İçerik Düzenleme Modu:</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1 bg-background p-0.5 rounded-md border border-border">
                  <button
                    type="button"
                    onClick={() => {
                      setContentMode("markdown");
                      setCustomFields((prev) => ({ ...prev, content_mode: "markdown" }));
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                      contentMode === "markdown"
                        ? "bg-primary text-primary-foreground font-bold shadow-xs"
                        : "hover:bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" /> Metin (Markdown)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContentMode("drawing");
                      setCustomFields((prev) => ({ ...prev, content_mode: "drawing" }));
                      if (!/```drawing/.test(content)) {
                        setContent("```drawing\n{\n  \"version\": 1,\n  \"elements\": [],\n  \"gridMode\": \"dots\"\n}\n```");
                      }
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                      contentMode === "drawing"
                        ? "bg-primary text-primary-foreground font-bold shadow-xs"
                        : "hover:bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <PenTool className="w-3.5 h-3.5" /> Çizim & Şema
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContentMode("outline");
                      setCustomFields((prev) => ({ ...prev, content_mode: "outline" }));
                      if (!content.trim() || /```drawing/.test(content)) {
                        setContent("- [ ] İlk ana madde\n  - [ ] Alt görev veya not\n- [ ] İkinci ana madde");
                      }
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                      contentMode === "outline"
                        ? "bg-primary text-primary-foreground font-bold shadow-xs"
                        : "hover:bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <ListTree className="w-3.5 h-3.5" /> Hiyerarşik Outline
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContentMode("mindmap");
                      setCustomFields((prev) => ({ ...prev, content_mode: "mindmap" }));
                      if (!content.trim() || /```drawing/.test(content)) {
                        setContent("# " + (title || "Ana Konu") + "\n## Fikir 1\n- Alt madde 1\n- Alt madde 2\n## Fikir 2\n- Alt madde 3");
                      }
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                      contentMode === "mindmap"
                        ? "bg-primary text-primary-foreground font-bold shadow-xs"
                        : "hover:bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Network className="w-3.5 h-3.5" /> Zihin Haritası
                  </button>
                </div>

                {/* Global Full Focus Button */}
                <button
                  type="button"
                  onClick={() => setDetailFullFocus(!detailFullFocus)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                    detailFullFocus
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 shadow-2xs"
                  }`}
                  title="Tam Odaklanma Modu (Esc ile çıkış)"
                  data-testid="detail-full-focus-toggle-btn"
                >
                  {detailFullFocus ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  <span>Full Focus</span>
                </button>
              </div>
            </div>

            {/* Active Editor */}
            {contentMode === "drawing" ? (
              <DrawingEditor initialContent={content} onChange={setContent} height={520} />
            ) : contentMode === "outline" ? (
              <OutlineEditor initialContent={content} onChange={setContent} />
            ) : contentMode === "mindmap" ? (
              <MindmapEditor initialContent={content} onChange={setContent} height={520} isFullFocus={detailFullFocus} />
            ) : (
              <MarkdownEditor
                value={content}
                onChange={setContent}
                title={title}
                onTitleChange={setTitle}
                onSubmit={() => save(true)}
                noteId={note.note_id}
              />
            )}

            <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-border/60">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPicker(true)}
                  data-testid="edit-location-btn"
                  className="rounded-sm"
                >
                  <MapPin className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.25} />
                  {loc ? loc.name : "Konum ekle"}
                </Button>
                {locations.length > 0 && (
                  <select
                    value={locationId || ""}
                    onChange={(e) => {
                      setLocationId(e.target.value || null);
                      setLoc(locations.find((l) => l.location_id === e.target.value) || null);
                    }}
                    className="bg-secondary border border-border text-xs rounded-sm px-2 py-1 font-mono"
                  >
                    <option value="">— konum yok —</option>
                    {locations.map((l) => (
                      <option key={l.location_id} value={l.location_id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setEditing(false);
                    setTitle(note.title);
                    setContent(extractCommentsFromContent(note.content).mainContent);
                    setContentMode(detectContentMode(note.content, note.custom_fields));
                    setDateTime(toDateTimeLocal(note.date));
                    setSlug(note.slug || "");
                    setNoteTypeId(note.note_type_id || "type_plain");
                    setCustomFields(note.custom_fields || {});
                  }}
                >
                  <X className="w-3.5 h-3.5 mr-1.5" /> İptal
                </Button>
                <Button
                  onClick={() => save(false)}
                  disabled={busy}
                  data-testid="save-edit-btn"
                  className="bg-foreground text-background hover:bg-foreground/90 rounded-sm cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 mr-1.5" /> {busy ? "Kaydediliyor..." : "Kaydet"}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4 mb-4">
              <h1
                onDoubleClick={() => {
                  if (!note.archived && (!note.is_encrypted || isUnlocked)) {
                    setContent(extractCommentsFromContent(note.content).mainContent);
                    setEditing(true);
                  }
                }}
                className="font-serif text-4xl sm:text-5xl tracking-tight leading-[1.05] cursor-default select-text"
                data-testid="note-title"
                title="Düzenlemek için çift tıklayın"
              >
                {note.title || <span className="text-muted-foreground">Başlıksız Not</span>}
              </h1>
              <div className="flex items-center gap-1 shrink-0">
                {/* Version History Button */}
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setVersionsOpen(true)}
                  title="Versiyon Geçmişi"
                  data-testid="versions-note-btn"
                >
                  <History className="w-4 h-4 text-muted-foreground hover:text-primary" strokeWidth={1.5} />
                </Button>

                {!note.archived && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={handleTogglePin}
                    title={note.pinned ? "Sabitlemeyi Kaldır" : "Panoya Sabitle"}
                    data-testid="pin-note-btn"
                  >
                    <Pin
                      className={`w-4 h-4 ${note.pinned ? "fill-primary text-primary" : "text-muted-foreground"}`}
                      strokeWidth={1.5}
                    />
                  </Button>
                )}

                {/* Archive / Unarchive Button */}
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={handleToggleArchive}
                  title={note.archived ? "Arşivden Çıkar" : "Arşivle"}
                  data-testid="archive-note-btn"
                  className={note.archived ? "text-amber-500 hover:text-amber-600 hover:bg-amber-500/10" : "text-muted-foreground hover:text-foreground"}
                >
                  {note.archived ? (
                    <ArchiveRestore className="w-4 h-4" strokeWidth={1.5} />
                  ) : (
                    <Archive className="w-4 h-4" strokeWidth={1.5} />
                  )}
                </Button>

                {/* Encryption Action - Disabled when archived */}
                {!note.archived && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setEncryptOpen(true)}
                    title={isEncrypted ? "Parola Kilidini Yönet" : "Parola ile Kilitle"}
                    data-testid="encrypt-note-btn"
                    className={isEncrypted ? "text-amber-500 hover:text-amber-600 hover:bg-amber-500/10" : "text-muted-foreground hover:text-foreground"}
                  >
                    {isEncrypted ? <Key className="w-4 h-4" strokeWidth={1.5} /> : <Lock className="w-4 h-4" strokeWidth={1.5} />}
                  </Button>
                )}

                {/* Edit & Delete are disabled / hidden when archived */}
                {!note.archived && (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        setContent(extractCommentsFromContent(note.content).mainContent);
                        setEditing(true);
                      }}
                      title="Düzenle"
                      data-testid="edit-note-btn"
                    >
                      <Pencil className="w-4 h-4" strokeWidth={1.25} />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-muted-foreground hover:text-destructive"
                          title="Sil"
                          data-testid="delete-note-btn"
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.25} />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="bg-card border-border rounded-sm">
                        <AlertDialogHeader>
                          <AlertDialogTitle className="font-serif">Notu sil?</AlertDialogTitle>
                          <AlertDialogDescription>Bu işlem geri alınamaz.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>İptal</AlertDialogCancel>
                          <AlertDialogAction onClick={deleteNote} className="bg-destructive">
                            Sil
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>

                    {/* More actions */}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" title="Diğer işlemler" data-testid="note-more-btn">
                          <MoreVertical className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52 bg-popover border-border p-1 shadow-lg">
                        <DropdownMenuItem
                          disabled={!canSplitNote(note)}
                          onClick={() => setSplitting(true)}
                          className="text-xs cursor-pointer text-amber-700 dark:text-amber-400"
                          data-testid="note-split-btn"
                        >
                          <Scissors className="w-3.5 h-3.5 mr-2" />
                          <div className="flex flex-col">
                            <span>Notu Böl</span>
                            {!canSplitNote(note) && (
                              <span className="text-[10px] text-muted-foreground">
                                {note.is_encrypted ? "Kilitli notlar bölünemez" : "Bu içerik satırlara bölünemez"}
                              </span>
                            )}
                          </div>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setVersionsOpen(true)}
                          className="text-xs cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5 mr-2 text-primary" />
                          Versiyon Geçmişi
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </>
                )}
              </div>
            </div>

            {/* Encryption Status Bar (When Unlocked) */}
            {isEncrypted && isUnlocked && (
              <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 mb-6">
                <div className="flex items-center gap-2 font-medium">
                  <Unlock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Parola Kilitli Not (Açık)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsUnlocked(false)}
                  className="text-xs underline hover:text-foreground cursor-pointer"
                >
                  Yeniden Kilitle
                </button>
              </div>
            )}

            {/* When Note is Encrypted and Locked */}
            {isEncrypted && !isUnlocked ? (
              <div className="p-8 my-6 rounded-xl border border-amber-500/30 bg-amber-500/5 flex flex-col items-center justify-center text-center gap-4 max-w-md mx-auto">
                <div className="w-14 h-14 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
                  <Lock className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-serif font-bold text-foreground">Bu Not Parola ile Kilitli</h3>
                  <p className="text-xs text-muted-foreground">İçeriği, ekleri ve yorumları görüntülemek için parolayı girin</p>
                </div>
                <form onSubmit={handleUnlock} className="flex items-center gap-2 w-full mt-2">
                  <input
                    type="password"
                    value={unlockPass}
                    onChange={(e) => setUnlockPass(e.target.value)}
                    placeholder="Parola..."
                    className="flex-1 text-xs bg-background border border-border rounded-md px-3 py-2 text-foreground outline-none focus:border-amber-500"
                    autoFocus
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!unlockPass.trim() || unlocking}
                    className="h-9 text-xs bg-amber-500 text-amber-950 hover:bg-amber-400 cursor-pointer font-medium"
                  >
                    {unlocking ? "Açılıyor..." : "Kilidi Aç"}
                  </Button>
                </form>
              </div>
            ) : (
              <>
                {/* Knowledge areas (Alanlar) — editable without entering edit mode */}
                <NoteAreasBar
                  noteId={note.note_id}
                  value={note.area_ids || []}
                  onChange={(ids) => setNote((prev) => (prev ? { ...prev, area_ids: ids } : prev))}
                />

                {/* Google Drive files linked to the note — editable without entering edit mode */}
                {(!note.archived || (note.drive_files?.length ?? 0) > 0) && (
                  <div className="mt-2">
                    <DriveFilesField
                      value={note.drive_files || []}
                      disabled={Boolean(note.archived)}
                      onChange={async (files) => {
                        const before = note.drive_files || [];
                        setNote((prev) => (prev ? { ...prev, drive_files: files } : prev));
                        try {
                          const { data } = await api.put<Note>(`/notes/${note.note_id}`, {
                            drive_files: files,
                            change_summary: "Drive dosya bağlantıları güncellendi",
                          });
                          setNote((prev) => (prev ? { ...prev, drive_files: data.drive_files || [] } : prev));
                        } catch (err: any) {
                          setNote((prev) => (prev ? { ...prev, drive_files: before } : prev));
                          toast.error(formatApiError(err) || "Drive bağlantısı kaydedilemedi");
                        }
                      }}
                    />
                  </div>
                )}

                {/* Custom fields view in read mode */}
                {currentType && currentType.fields && currentType.fields.length > 0 && (
                  <CustomFieldsView fields={currentType.fields} values={note.custom_fields} />
                )}

                {loc && (
                  <div className="mb-6">
                    <button
                      type="button"
                      onClick={() => openTab({ kind: "location", value: loc.location_id, label: loc.name })}
                      className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground mb-2"
                      title="Bu konumdaki notları panelde aç"
                      data-testid="note-location-chip"
                    >
                      <MapPin className="w-3 h-3" strokeWidth={1.5} /> {loc.name}
                    </button>
                    <MiniMap lat={loc.lat} lng={loc.lng} height={180} />
                  </div>
                )}

            {/* Split mode: pick lines where new notes start */}
            {splitting ? (
              <NoteSplitView
                note={note}
                onCancel={() => setSplitting(false)}
                onDone={(updated, created) => {
                  setSplitting(false);
                  setNote(updated);
                  setContent(extractCommentsFromContent(updated.content || "").mainContent);
                  setAllNotes((prev) => [...created, ...prev]);
                }}
              />
            ) : (
            /* Content View Modes with Double-Click to Edit */
            <div
              onDoubleClick={(e) => {
                const target = e.target as HTMLElement;
                // Avoid triggering edit if double clicking on links, task checkboxes, buttons, or inputs
                if (
                  target.closest("a") ||
                  target.closest("button") ||
                  target.closest("input") ||
                  target.closest("textarea") ||
                  target.closest("select") ||
                  target.closest("[role='checkbox']")
                ) {
                  return;
                }
                if (!editing && !note.archived && (!note.is_encrypted || isUnlocked)) {
                  setContent(extractCommentsFromContent(note.content).mainContent);
                  setEditing(true);
                }
              }}
              className="cursor-default select-text"
              data-testid="note-content-view-container"
              title="Düzenlemek için çift tıklayın"
            >
              {contentMode === "drawing" || /```drawing\s*[\s\S]*?```/.test(note.content) ? (
                <DrawingViewer
                  content={note.content}
                  onEdit={() => {
                    setContentMode("drawing");
                    setEditing(true);
                  }}
                />
              ) : contentMode === "outline" ? (
                <OutlineViewer
                  content={note.content}
                  onEdit={() => {
                    setContentMode("outline");
                    setEditing(true);
                  }}
                  onUpdateContent={note.archived ? undefined : async (newContent) => {
                    try {
                      const { data } = await api.put<Note>(`/notes/${note.note_id}`, {
                        title: note.title,
                        content: newContent,
                        date: note.date,
                        location_id: note.location_id,
                        note_type_id: note.note_type_id,
                        custom_fields: note.custom_fields,
                      });
                      setNote(data);
                      setContent(newContent);
                    } catch {
                      toast.error("Güncellenemedi");
                    }
                  }}
                />
              ) : contentMode === "mindmap" || /```mindmap\s*[\s\S]*?```/.test(note.content) ? (
                <MindmapViewer
                  content={note.content}
                  onEdit={() => {
                    setContentMode("mindmap");
                    setEditing(true);
                  }}
                />
              ) : (
                <FilterProvider value={drawerFilter}>
                <MarkdownView
                  content={note.content}
                  onTaskToggle={
                    note.archived || (note.is_encrypted && !isUnlocked)
                      ? undefined
                      : async (idx, next) => {
                          try {
                            const { data } = await api.patch<Note>(`/notes/${note.note_id}/tasks`, taskPatchBody(idx, next, note.content));
                            setNote(data);
                            setContent(extractCommentsFromContent(data.content).mainContent);
                          } catch (err: any) {
                            toast.error(formatApiError(err) || "Görev güncellenemedi");
                            if (err?.response?.status === 409) {
                              try {
                                const { data } = await api.get<Note>(`/notes/${note.note_id}`);
                                setNote(data);
                              } catch {}
                            }
                          }
                        }
                  }
                  onTaskToCard={
                    note.archived || note.is_encrypted
                      ? undefined
                      : async (idx) => {
                          if (!(await taskToCard(note.note_id, idx, note.content, navigate))) return;
                          try {
                            const { data } = await api.get<Note>(`/notes/${note.note_id}`);
                            setNote(data);
                            setContent(extractCommentsFromContent(data.content).mainContent);
                          } catch {}
                        }
                  }
                />
                </FilterProvider>
              )}
            </div>
            )}

            {/* Tags and People */}
            {(note.tags?.length > 0 || note.people?.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5 mt-8 pt-4 border-t border-border/40">
                {note.tags?.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => openTab({ kind: "tag", value: t, label: `#${t}` })}
                    className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20 transition-colors"
                    title="İlişkili notları panelde aç"
                    data-testid={`note-tag-${t}`}
                  >
                    #{t}
                  </button>
                ))}
                {note.people?.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => openTab({ kind: "person", value: p, label: `@${p}` })}
                    className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                    title="İlişkili notları panelde aç"
                    data-testid={`note-person-${p}`}
                  >
                    @{p}
                  </button>
                ))}
              </div>
            )}

            {/* Embedded Markdown Comments Section */}
            <div className="mt-8">
              <NoteCommentsSection
                noteId={note.note_id}
                content={note.content}
                disabled={Boolean(note.archived)}
                onContentChange={async (newContent, summary) => {
                  try {
                    const { data } = await api.put<Note>(`/notes/${note.note_id}`, {
                      title: note.title,
                      content: newContent,
                      date: note.date,
                      location_id: note.location_id,
                      note_type_id: note.note_type_id,
                      custom_fields: note.custom_fields,
                      change_summary: summary || "Yorum güncellendi",
                    });
                    setNote(data);
                    setContent(newContent);
                  } catch (err: any) {
                    toast.error("Yorum kaydedilemedi: " + err.message);
                  }
                }}
              />
            </div>

            {/* Typed relations, backlinks and Space (Phase 1 object model) */}
            <NoteAiPanel
              key={`ai-${note.note_id}`}
              noteId={note.note_id}
              locked={Boolean(note.is_encrypted)}
              archived={Boolean(note.archived)}
              onAppended={(newContent) => {
                setNote({ ...note, content: newContent });
                setContent(newContent);
              }}
            />

            <ObjectRelationsPanel
              key={note.note_id}
              noteId={note.note_id}
              spaceId={note.space_id}
              onSpaceChange={(space_id) => setNote({ ...note, space_id })}
            />

            {/* Related Notes & Backlinks Section */}
            <div className="mt-10 pt-6 border-t border-border/60 space-y-3.5" data-testid="related-notes-section">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Network className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  <h3 className="font-serif text-base font-bold text-foreground">
                    {note.note_type_id === "type_card"
                      ? "İlişkili Notlar & Kart Referansları"
                      : "İlişkili Notlar & Bağlantılar"}
                  </h3>
                  <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400">
                    {relatedNotes.length} Referans
                  </span>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={() => {
                    const refTag = `[[${note.title || note.slug || "Bu Not"}]]`;
                    setNewRelatedTitle("");
                    setNewRelatedType(note.note_type_id === "type_card" ? "type_card" : "type_plain");
                    setNewRelatedContent(`\n\n${refTag}\n`);
                    setCreateRelatedOpen(true);
                  }}
                  className="h-7 px-2.5 text-xs text-purple-600 dark:text-purple-400 border-purple-500/30 hover:bg-purple-500/10 hover:text-purple-600 cursor-pointer flex items-center gap-1.5 font-medium"
                  data-testid="add-related-note-btn"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yeni Referans Ekle</span>
                </Button>
              </div>

              {relatedNotes.length === 0 ? (
                <div className="p-5 rounded-lg border border-dashed border-border/80 bg-muted/20 text-xs text-muted-foreground text-center space-y-1.5">
                  <p className="font-medium text-foreground">Henüz referans verilmiş bir not bulunmuyor</p>
                  <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                    Herhangi bir notun içinde <code className="px-1.5 py-0.5 bg-muted rounded border border-border">[[{note.title || "Bu Not"}]]</code> yazarak veya bu not içerisinden <code className="px-1.5 py-0.5 bg-muted rounded border border-border">[[</code> ile diğer notları seçip ilişkilendirebilirsiniz.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {relatedNotes.map(({ note: rNote, isBacklink, isOutgoing }) => {
                    const isCard = rNote.note_type_id === "type_card";
                    const detailPath = `/note/${rNote.slug || rNote.note_id}`;

                    return (
                      <Link
                        key={rNote.note_id}
                        to={detailPath}
                        className="p-3.5 rounded-lg border border-border hover:border-purple-500/50 bg-card hover:bg-muted/20 transition-all shadow-2xs group flex flex-col justify-between gap-2.5"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="font-serif font-bold text-sm text-foreground group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors truncate">
                              {rNote.title || "Başlıksız Not"}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {isCard && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center gap-1">
                                  <Kanban className="w-3 h-3" /> Kart
                                </span>
                              )}
                              <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground opacity-40 group-hover:opacity-100 group-hover:text-purple-600 transition-all" />
                            </div>
                          </div>

                          <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                            {rNote.content?.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, "$1") || "İçerik yok..."}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-border/40 text-[10px] text-muted-foreground font-mono">
                          <div className="flex items-center gap-1.5">
                            {isBacklink && (
                              <span
                                className="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded font-sans font-medium"
                                title="Bu nota referans veren not"
                              >
                                ← Bu nota referans verdi
                              </span>
                            )}
                            {isOutgoing && !isBacklink && (
                              <span
                                className="text-blue-600 dark:text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded font-sans font-medium"
                                title="Bu notun bağlantı verdiği not"
                              >
                                → İçerikte bağlandı
                              </span>
                            )}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
            </>
          )}
          </>
        )}
      </main>

      {/* Detail Full Focus Overlay for all 3 Content Editing Modes */}
      {detailFullFocus && editing && (
        <div
          className="fixed inset-0 z-[100] bg-background flex flex-col p-3 sm:p-6 md:p-8 animate-in fade-in zoom-in-95 duration-150 overflow-hidden"
          data-testid="detail-full-focus-overlay"
        >
          {/* Full Focus Top Header */}
          <div className="max-w-6xl w-full mx-auto flex items-center justify-between pb-3 mb-3 border-b border-border/50 select-none shrink-0 flex-wrap gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary font-semibold text-xs border border-primary/20 shadow-2xs">
                <Sparkles className="w-3.5 h-3.5" /> Full Focus Modu
              </span>

              {/* 3-Mode Content Switcher inside Full Focus */}
              <div className="flex items-center gap-1 bg-secondary/80 p-0.5 rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => {
                    setContentMode("markdown");
                    setCustomFields((prev) => ({ ...prev, content_mode: "markdown" }));
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                    contentMode === "markdown"
                      ? "bg-primary text-primary-foreground font-bold shadow-xs"
                      : "hover:bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" /> Metin (Markdown)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContentMode("drawing");
                    setCustomFields((prev) => ({ ...prev, content_mode: "drawing" }));
                    if (!/```drawing/.test(content)) {
                      setContent("```drawing\n{\n  \"version\": 1,\n  \"elements\": [],\n  \"gridMode\": \"dots\"\n}\n```");
                    }
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                    contentMode === "drawing"
                      ? "bg-primary text-primary-foreground font-bold shadow-xs"
                      : "hover:bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5" /> Çizim & Şema
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContentMode("outline");
                    setCustomFields((prev) => ({ ...prev, content_mode: "outline" }));
                    if (!content.trim() || /```drawing/.test(content)) {
                      setContent("- [ ] İlk ana madde\n  - [ ] Alt görev veya not\n- [ ] İkinci ana madde");
                    }
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                    contentMode === "outline"
                      ? "bg-primary text-primary-foreground font-bold shadow-xs"
                      : "hover:bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <ListTree className="w-3.5 h-3.5" /> Outline
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => {
                  save();
                  setDetailFullFocus(false);
                }}
                disabled={busy}
                className="h-8 text-xs bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer shadow-xs"
                data-testid="detail-full-focus-save-btn"
              >
                <Save className="w-3.5 h-3.5 mr-1" /> Kaydet
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setDetailFullFocus(false)}
                className="h-8 text-xs cursor-pointer"
                title="Odaktan Çık (Esc)"
                data-testid="detail-exit-full-focus-btn"
              >
                <Minimize2 className="w-3.5 h-3.5 mr-1.5" /> Odaktan Çık
              </Button>
            </div>
          </div>

          {/* Full Focus Editor Body */}
          <div className="max-w-6xl w-full mx-auto flex-1 flex flex-col min-h-0">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Not Başlığı (isteğe bağlı)..."
              className="text-2xl sm:text-3xl font-serif border-0 px-0 focus-visible:ring-0 shadow-none bg-transparent mb-3 placeholder:text-muted-foreground/40 font-bold shrink-0"
            />

            <div className="flex-1 min-h-0 flex flex-col">
              {contentMode === "drawing" ? (
                <DrawingEditor initialContent={content} onChange={setContent} isFullFocus={false} height="100%" />
              ) : contentMode === "outline" ? (
                <OutlineEditor initialContent={content} onChange={setContent} isFullFocus={false} />
              ) : (
                <MarkdownEditor
                  value={content}
                  onChange={setContent}
                  title={title}
                  onTitleChange={setTitle}
                  onSubmit={save}
                  noteId={note.note_id}
                />
              )}
            </div>
          </div>
        </div>
      )}

      <LocationPicker open={picker} onOpenChange={setPicker} onSave={saveNewLocation} />

      {/* Version History Modal */}
      <NoteVersionsDialog
        open={versionsOpen}
        onOpenChange={setVersionsOpen}
        noteId={note.note_id}
        noteTitle={note.title}
        onRestored={(restoredNote) => {
          setNote(restoredNote);
          setTitle(restoredNote.title);
          setContent(restoredNote.content);
          setDateTime(toDateTimeLocal(restoredNote.date));
          setCustomFields(restoredNote.custom_fields || {});
          setContentMode(detectContentMode(restoredNote.content, restoredNote.custom_fields));
        }}
      />

      {/* Note Encryption Modal */}
      <EncryptNoteDialog
        open={encryptOpen}
        onOpenChange={setEncryptOpen}
        note={note}
        onSuccess={(updatedNote) => {
          setNote(updatedNote);
          setIsUnlocked(false);
        }}
      />

      {/* Create Related Note / Reference Modal */}
      <Dialog open={createRelatedOpen} onOpenChange={setCreateRelatedOpen}>
        <DialogContent className="max-w-md bg-card border-border shadow-2xl p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-bold text-foreground flex items-center gap-2">
              <Network className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>Yeni İlişkili Not / Referans Ekle</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              <strong className="text-foreground">"{note.title || "Bu Not"}"</strong> notuna referans veren yeni bir not veya kart oluşturun.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateRelatedNote} className="space-y-3.5 mt-2">
            <div>
              <label className="text-xs font-medium text-foreground block mb-1">
                Not Başlığı <span className="text-destructive">*</span>
              </label>
              <Input
                value={newRelatedTitle}
                onChange={(e) => setNewRelatedTitle(e.target.value)}
                placeholder="Örn: Toplantı Notu, Proje Adımı, Detay..."
                className="text-xs font-serif"
                required
                autoFocus
                data-testid="related-note-title-input"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1">
                Not Tipi
              </label>
              <select
                value={newRelatedType}
                onChange={(e) => setNewRelatedType(e.target.value)}
                className="w-full text-xs rounded-md border border-input bg-background px-3 py-2 text-foreground shadow-xs focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer font-sans"
              >
                <option value="type_plain">📄 Standart Metin Notu</option>
                <option value="type_card">📋 Kanban Kartı</option>
                {noteTypes
                  .filter((nt) => nt.type_id !== "type_plain" && nt.type_id !== "type_card" && nt.type_id !== "default")
                  .map((nt) => (
                    <option key={nt.type_id} value={nt.type_id}>
                      📦 {nt.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1">
                İçerik & Referans Bağlantısı
              </label>
              <Textarea
                value={newRelatedContent}
                onChange={(e) => setNewRelatedContent(e.target.value)}
                placeholder="İçerik..."
                rows={4}
                className="text-xs font-mono resize-none leading-relaxed"
                data-testid="related-note-content-input"
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                İçerikteki <code className="bg-muted px-1 rounded">[[...]]</code> ifadesi mevcut nota otomatik çift yönlü referans bağı kurar.
              </p>
            </div>

            <DialogFooter className="pt-2 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateRelatedOpen(false)}
                disabled={creatingRelated}
                className="text-xs h-8"
              >
                İptal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={creatingRelated || !newRelatedTitle.trim()}
                className="text-xs h-8 bg-purple-600 hover:bg-purple-700 text-white shadow-xs"
                data-testid="submit-related-note-btn"
              >
                {creatingRelated ? "Oluşturuluyor..." : "Oluştur ve Bağla"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}
