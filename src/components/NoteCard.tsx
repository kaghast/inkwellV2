import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  Pin,
  Trash2,
  Edit3,
  Calendar,
  MapPin,
  CheckSquare,
  Clock,
  MoreVertical,
  Layers,
  Boxes,
  ExternalLink,
  Check,
  X,
  Archive,
  ArchiveRestore,
  History,
  Lock,
  Unlock,
  Key,
  Scissors,
  MessageSquare,
} from "lucide-react";
import api, { formatApiError } from "@/lib/api";
import { countTasks, taskPatchBody, type TaskState } from "@/lib/tasks";
import { periodLabel } from "@/lib/period";
import type { Note, LocationItem, Category, NoteType } from "@/types";
import LocationOptions from "@/components/LocationOptions";
import MarkdownView from "@/components/MarkdownView";
import MarkdownEditor from "@/components/MarkdownEditor";
import NoteCommentsSection from "@/components/NoteCommentsSection";
import NoteVersionsDialog from "@/components/NoteVersionsDialog";
import EncryptNoteDialog from "@/components/EncryptNoteDialog";
import { verifyPassword } from "@/lib/crypto";
import { extractCommentsFromContent, embedCommentsIntoContent } from "@/lib/comments";
import NoteSplitView, { canSplitNote } from "@/components/NoteSplitView";
import NoteAreasBar from "@/components/areas/NoteAreasBar";
import { DriveFileChips } from "@/components/drive/DriveFiles";
import { CustomFieldsForm, CustomFieldsView } from "@/components/CustomFieldsRenderer";
import { formatDisplayDatetime, toDateTimeLocal } from "@/lib/datetime";
import { useLinkTitleSync } from "@/lib/linkTitles";
import {
  applySidebarItemToBlock,
  convertLegacyModeContentToBlokDoc,
  hasBlokContent,
  parseBlokContent,
  serializeBlokContent,
  getActiveSidebarDragItem,
  isSidebarDragEvent,
  takeDroppedSidebarItem,
  type SidebarDropItem,
} from "@/lib/blokContent";
import TagValueDialog from "@/components/TagValueDialog";
import { formatTagWithValue } from "@/lib/tagValues";
import MediaNoteBody, { type MediaView } from "@/components/media/MediaNoteBody";
import { mediaDropBlockId, noteMedia } from "@/lib/mediaNotes";
import { BOOKMARK_TYPE_ID, isMediaType } from "@/lib/objectTypes";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";

interface Props {
  note: Note;
  noteTypeMap?: Record<string, NoteType>;
  noteTypes?: NoteType[];
  locationMap: Record<string, LocationItem>;
  locations: LocationItem[];
  categoryMap?: Record<string, any>;
  categories?: any[];
  highlight?: string;
  onDelete: (id: string) => void;
  onChanged: () => void;
  onLocationsChanged?: () => void;
  /** Look of bookmark and picture notes; "grid" when the list shows one media type in columns. */
  mediaView?: MediaView;
}

export default function NoteCard({
  note: noteProp,
  noteTypeMap = {},
  noteTypes = [],
  locationMap,
  locations,
  highlight,
  onDelete,
  onChanged,
  onLocationsChanged,
  mediaView = "feed",
}: Props) {
  // Link titles fetched in the background are written into the note's markdown;
  // the card shows that content right away instead of reloading the whole list.
  const [linkedContent, setLinkedContent] = useState<{ base: string; content: string } | null>(null);
  const note = React.useMemo(
    () =>
      linkedContent && linkedContent.base === noteProp.content
        ? { ...noteProp, content: linkedContent.content }
        : noteProp,
    [noteProp, linkedContent]
  );
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [date, setDate] = useState(note.date);
  const [locationId, setLocationId] = useState<string | null>(note.location_id || null);
  const [noteTypeId, setNoteTypeId] = useState<string>(note.note_type_id || "type_plain");
  const [customFields, setCustomFields] = useState<Record<string, any>>(note.custom_fields || {});
  const [saving, setSaving] = useState(false);
  const [editingDateInline, setEditingDateInline] = useState(false);
  const [inlineDateTimeVal, setInlineDateTimeVal] = useState(toDateTimeLocal(note.date));
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [encryptOpen, setEncryptOpen] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [unlockPass, setUnlockPass] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [areaIds, setAreaIds] = useState<string[]>(note.area_ids || []);
  React.useEffect(() => setAreaIds(note.area_ids || []), [note.area_ids]);

  const isArchived = Boolean(note.archived);
  const isEncrypted = Boolean(note.is_encrypted);

  useLinkTitleSync(note.note_id, note.content, !isArchived && !isEncrypted && !editing, (next) => {
    setLinkedContent({ base: noteProp.content, content: next });
  });
  const loc = note.location_id ? locationMap[note.location_id] : null;
  const currentType = (editing ? noteTypeMap[noteTypeId] : noteTypeMap[note.note_type_id || "type_plain"]) ||
    noteTypes.find((nt) => nt.type_id === (editing ? noteTypeId : (note.note_type_id || "type_plain")));

  const detailPath = `/note/${note.slug || note.note_id}`;

  // Bookmark and picture notes have their own look; a locked note, or one whose
  // link or pictures are gone, keeps the ordinary card.
  const media = React.useMemo(() => {
    if (isEncrypted || !isMediaType(note.note_type_id)) return null;
    const m = noteMedia(note.content);
    return (note.note_type_id === BOOKMARK_TYPE_ID ? m.links : m.images).length ? m : null;
  }, [isEncrypted, note.note_type_id, note.content]);
  const mediaComments = media ? extractCommentsFromContent(note.content).comments.length : 0;
  const showMedia = Boolean(media) && !editing && !splitting;

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!unlockPass.trim()) return;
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

  async function handleTogglePin() {
    if (isArchived) {
      toast.error("Arşivlenmiş notlar panoya sabitlenemez");
      return;
    }
    try {
      await api.patch(`/notes/${note.note_id}/pin`);
      toast.success(note.pinned ? "Sabitleme kaldırıldı" : "Not panoya sabitlendi");
      onChanged();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Sabitleme işlemi başarısız");
    }
  }

  async function handleToggleArchive() {
    try {
      const id = encodeURIComponent(note.note_id);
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
      toast.success(nextArchived ? "Not arşivlendi" : "Not arşivden çıkarıldı");
      if (editing) setEditing(false);
      onChanged();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Arşivleme işlemi başarısız");
    }
  }

  async function handleSaveEdit() {
    if (isArchived) {
      toast.error("Arşivlenmiş notlar düzenlenemez. Lütfen önce arşivden çıkarın.");
      return;
    }
    if (!hasBlokContent(content) && !title.trim()) {
      toast.error("Not içeriği boş olamaz");
      return;
    }
    setSaving(true);
    try {
      const { comments: existingComments } = extractCommentsFromContent(note.content);

      const fullContentToSave = embedCommentsIntoContent(content, existingComments);

      const { content_mode: _ignoredMode, ...cleanFields } = customFields || {};
      await api.put(`/notes/${note.note_id}`, {
        title: title.trim() || undefined,
        content: fullContentToSave,
        date,
        location_id: locationId,
        note_type_id: noteTypeId !== "type_plain" ? noteTypeId : null,
        custom_fields: cleanFields,
      });
      toast.success("Not güncellendi");
      setEditing(false);
      onChanged();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Not güncellenirken hata oluştu");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveInlineDate() {
    if (isArchived) {
      toast.error("Arşivlenmiş notlar düzenlenemez");
      return;
    }
    if (!inlineDateTimeVal) return;
    try {
      await api.put(`/notes/${note.note_id}`, {
        date: inlineDateTimeVal,
      });
      setDate(inlineDateTimeVal);
      setEditingDateInline(false);
      toast.success("Tarih güncellendi");
      onChanged();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Tarih güncellenemedi");
    }
  }

  /** Text of the side bar item held over a media card. */
  const [dropHint, setDropHint] = useState<string | null>(null);
  const [pendingBlockDrop, setPendingBlockDrop] = useState<{
    blockId: string | null;
    item: SidebarDropItem;
  } | null>(null);

  async function commitDropOnBlock(blockId: string | null, item: SidebarDropItem) {
    if (isArchived) {
      toast.error("Arşivlenmiş notlar güncellenemez");
      return;
    }

    try {
      const { mainContent, comments } = extractCommentsFromContent(note.content || "");
      const result = applySidebarItemToBlock(
        mainContent,
        blockId,
        item,
        note.custom_fields?.content_mode
      );

      const updatedTags = Array.isArray(note.tags) ? [...note.tags] : [];
      const updatedPeople = Array.isArray(note.people) ? [...note.people] : [];
      let updatedLocationId = note.location_id || null;

      if (item.type === "tag") {
        const tagName = item.label.replace(/^#/, "").trim().toLowerCase();
        if (tagName && !updatedTags.includes(tagName)) updatedTags.push(tagName);
      } else if (item.type === "person") {
        const personName = item.label.replace(/^@/, "").trim().toLowerCase();
        if (personName && !updatedPeople.includes(personName)) updatedPeople.push(personName);
      } else if (item.type === "location" && item.id && !updatedLocationId) {
        updatedLocationId = item.id;
      }

      const serialized = embedCommentsIntoContent(result.content, comments);
      const { content_mode: _ignoredMode, ...cleanFields } = note.custom_fields || {};
      const { data } = await api.put<Note>(`/notes/${note.note_id}`, {
        title: note.title,
        content: serialized,
        date: note.date,
        tags: updatedTags,
        people: updatedPeople,
        location_id: updatedLocationId,
        category_id: note.category_id,
        note_type_id: note.note_type_id,
        custom_fields: cleanFields,
        pinned: note.pinned,
        change_summary: result.addedText ? `Bloğa eklendi: ${result.addedText}` : "Blok güncellendi",
      });

      applyServerContent(data.content);
      if (updatedLocationId) setLocationId(updatedLocationId);
      if (result.addedText) {
        toast.success(`"${result.addedText}" bloğa eklendi`);
      }
      onChanged();
    } catch (err: any) {
      console.error("Drop on note block failed:", err);
      toast.error(formatApiError(err) || "Blok güncellenirken bir hata oluştu");
    }
  }

  function handleDropOnBlock(blockId: string | null, item: SidebarDropItem) {
    if (isArchived) {
      toast.error("Arşivlenmiş notlar güncellenemez");
      return;
    }
    if (
      item.type === "tag" &&
      !item.value &&
      item.tagType === "habit"
    ) {
      setPendingBlockDrop({ blockId, item });
      return;
    }
    void commitDropOnBlock(blockId, item);
  }

  // Check if content has task items
  const { total: taskTotal, done: taskDone } = countTasks(note.content);

  // Tasks can be ticked straight from the card, with the same limits as editing
  const canUpdateTasks = !isArchived && (!isEncrypted || isUnlocked) && !editing && !splitting;

  function applyServerContent(next: string) {
    setLinkedContent({ base: noteProp.content, content: next });
    setContent(extractCommentsFromContent(next).mainContent);
  }

  async function handleTaskToggle(index: number, next: boolean | TaskState) {
    try {
      const { data } = await api.patch<Note>(`/notes/${note.note_id}/tasks`, taskPatchBody(index, next, note.content));
      applyServerContent(data.content);
    } catch (err: any) {
      toast.error(formatApiError(err) || "Görev güncellenemedi");
      if (err?.response?.status === 409) onChanged();
    }
  }

  async function handleUpdateBlock(blockId: string, nextData: Record<string, any>) {
    try {
      const { mainContent, comments } = extractCommentsFromContent(note.content || "");
      const doc =
        parseBlokContent(mainContent) ||
        convertLegacyModeContentToBlokDoc(mainContent, note.custom_fields?.content_mode);
      const nextDoc = {
        ...doc,
        blocks: doc.blocks.map((b) =>
          b.id === blockId ? { ...b, data: { ...(b.data || {}), ...nextData } } : b
        ),
      };
      const serialized = embedCommentsIntoContent(serializeBlokContent(nextDoc), comments);
      const { content_mode: _ignoredMode, ...cleanFields } = note.custom_fields || {};
      const { data } = await api.put<Note>(`/notes/${note.note_id}`, {
        content: serialized,
        custom_fields: cleanFields,
        change_summary: "Blok güncellendi",
      });
      applyServerContent(data.content);
    } catch (err: any) {
      toast.error(formatApiError(err) || "Blok güncellenemedi");
    }
  }

  // Pin and menu: the same buttons on every kind of card
  const actions = (
    <>
      {!isArchived && (
        <Button
          variant="ghost"
          size="icon"
          onClick={handleTogglePin}
          className={`h-9 w-9 sm:h-7 sm:w-7 rounded-lg sm:rounded-md cursor-pointer ${
            note.pinned
              ? "text-primary hover:text-primary/80"
              : "text-muted-foreground hover:text-foreground opacity-80 sm:opacity-60 group-hover:opacity-100"
          }`}
          data-testid={`pin-btn-${note.note_id}`}
          title={note.pinned ? "Sabitlemeyi Kaldır" : "Panoya Sabitle"}
        >
          <Pin className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${note.pinned ? "fill-primary" : ""}`} strokeWidth={1.5} />
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 sm:h-7 sm:w-7 rounded-lg sm:rounded-md text-muted-foreground hover:text-foreground opacity-80 sm:opacity-60 group-hover:opacity-100 cursor-pointer"
            data-testid={`note-menu-btn-${note.note_id}`}
          >
            <MoreVertical className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44 bg-popover border-border p-1 shadow-lg">
          <DropdownMenuItem asChild className="text-xs cursor-pointer">
            <Link to={detailPath} data-testid={`note-detail-link-${note.note_id}`}>
              <ExternalLink className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
              Detay Sayfası
            </Link>
          </DropdownMenuItem>

          {/* Version History Action */}
          <DropdownMenuItem
            onClick={() => setVersionsOpen(true)}
            className="text-xs cursor-pointer"
            data-testid={`note-versions-btn-${note.note_id}`}
          >
            <History className="w-3.5 h-3.5 mr-2 text-primary" />
            Versiyon Geçmişi
          </DropdownMenuItem>

          {/* Archive / Unarchive Action */}
          <DropdownMenuItem
            onClick={handleToggleArchive}
            className="text-xs cursor-pointer"
            data-testid={`note-archive-btn-${note.note_id}`}
          >
            {isArchived ? (
              <>
                <ArchiveRestore className="w-3.5 h-3.5 mr-2 text-emerald-500" />
                <span>Arşivden Çıkar</span>
              </>
            ) : (
              <>
                <Archive className="w-3.5 h-3.5 mr-2 text-amber-500" />
                <span>Arşivle</span>
              </>
            )}
          </DropdownMenuItem>

          {/* Encryption Action - Disabled when archived */}
          {!isArchived && (
            <DropdownMenuItem
              onClick={() => setEncryptOpen(true)}
              className="text-xs cursor-pointer text-amber-600 dark:text-amber-400"
              data-testid={`note-encrypt-btn-${note.note_id}`}
            >
              {isEncrypted ? (
                <>
                  <Key className="w-3.5 h-3.5 mr-2 text-amber-500" />
                  <span>Parola Kilidini Yönet</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 mr-2 text-amber-500" />
                  <span>Parola ile Kilitle</span>
                </>
              )}
            </DropdownMenuItem>
          )}

          {/* Split Action: cut the note into several notes right inside the card */}
          {!editing && canSplitNote(note) && (
            <DropdownMenuItem
              onClick={() => setSplitting(true)}
              className="text-xs cursor-pointer text-amber-700 dark:text-amber-400"
              data-testid={`note-split-btn-${note.note_id}`}
            >
              <Scissors className="w-3.5 h-3.5 mr-2" />
              Notu Böl
            </DropdownMenuItem>
          )}

          {/* Edit Action - Disabled when archived */}
          {!isArchived && (
            <DropdownMenuItem
              onClick={() => {
                if (!editing) {
                  setContent(extractCommentsFromContent(note.content).mainContent);
                  setSplitting(false);
                }
                setEditing(!editing);
              }}
              className="text-xs cursor-pointer"
              data-testid={`note-edit-btn-${note.note_id}`}
            >
              <Edit3 className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
              {editing ? "Düzenlemeyi Kapat" : "Düzenle"}
            </DropdownMenuItem>
          )}

          {/* Delete Action - Disabled when archived */}
          {!isArchived && (
            <DropdownMenuItem
              onClick={() => {
                // Deleting is permanent (versions and relations go with it), so ask first
                if (window.confirm(`"${note.title || "Başlıksız not"}" kalıcı olarak silinsin mi? Bu işlem geri alınamaz.`)) onDelete(note.note_id);
              }}
              className="text-xs text-destructive hover:text-destructive cursor-pointer"
              data-testid={`note-delete-btn-${note.note_id}`}
            >
              <Trash2 className="w-3.5 h-3.5 mr-2" />
              Sil
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  return (
    <article
      {...(showMedia && canUpdateTasks
        ? {
            // Ordinary notes take drops block by block; a media card takes them as a whole
            onDragOver: (e: React.DragEvent) => {
              if (!isSidebarDragEvent(e)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              if (!dropHint) setDropHint(getActiveSidebarDragItem()?.text || "Nota ekle");
            },
            onDragLeave: (e: React.DragEvent) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropHint(null);
            },
            onDrop: (e: React.DragEvent) => {
              if (!isSidebarDragEvent(e)) return;
              e.preventDefault();
              setDropHint(null);
              const item = takeDroppedSidebarItem(e);
              if (item) handleDropOnBlock(mediaDropBlockId(extractCommentsFromContent(note.content || "").mainContent, item.type), item);
            },
          }
        : {})}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement;
        if (
          target.closest("button") ||
          target.closest("a") ||
          target.closest("input") ||
          target.closest("select") ||
          target.closest("textarea") ||
          target.closest("[role='menuitem']") ||
          target.closest("[data-radix-popper-content-wrapper]")
        ) {
          return;
        }
        if (!editing && !splitting && !isArchived) {
          setEditing(true);
        }
      }}
      className={`relative group rounded-xl border transition-all duration-200 cursor-default ${
        showMedia ? "overflow-hidden" : "p-3.5 sm:p-5"
      } ${mediaView === "grid" && !showMedia ? "col-span-full [column-span:all]" : ""} ${
        isArchived
          ? "opacity-60 grayscale-[40%] bg-muted/30 border-dashed border-border/80 hover:opacity-85 hover:grayscale-[15%]"
          : note.pinned
          ? "bg-card border-primary/40 shadow-xs ring-1 ring-primary/20"
          : "bg-card border-border/70 hover:border-border hover:shadow-2xs"
      } ${dropHint && showMedia ? "ring-2 ring-primary/70" : ""}`}
      data-testid={`note-card-${note.note_id}`}
    >
      {dropHint && showMedia && (
        <span className="pointer-events-none absolute right-2 top-2 z-10 rounded bg-primary px-1.5 py-0.5 text-[11px] font-medium text-primary-foreground" data-testid="media-drop-hint">
          + {dropHint}
        </span>
      )}
      {showMedia && media ? (
        <MediaNoteBody
          note={note}
          media={media}
          view={mediaView}
          detailPath={detailPath}
          location={loc}
          actions={actions}
          extras={
            areaIds.length > 0 || mediaComments > 0 || (note.drive_files?.length ?? 0) > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {areaIds.length > 0 && <NoteAreasBar variant="card" noteId={note.note_id} value={areaIds} onChange={setAreaIds} disabled={isArchived} />}
                {(note.drive_files?.length ?? 0) > 0 && <DriveFileChips files={note.drive_files || []} />}
                {mediaComments > 0 && (
                  <Link to={detailPath} className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
                    <MessageSquare className="h-3 w-3" /> {mediaComments} yorum
                  </Link>
                )}
              </div>
            ) : null
          }
        />
      ) : (
        <>
      {/* Top Header Row */}
      <div className="flex items-start justify-between gap-3 mb-2.5">
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="space-y-2 mb-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Not başlığı (isteğe bağlı)"
                className="w-full font-serif text-lg font-bold bg-transparent border-b border-border focus:border-foreground outline-none pb-1 text-foreground"
                data-testid="edit-title-input"
              />

              {/* Note Type Selector in Edit Mode */}
              {noteTypes.length > 0 && (
                <div className="flex items-center gap-1.5 pt-1">
                  <Boxes className="w-3.5 h-3.5 text-primary shrink-0" />
                  <select
                    value={noteTypeId}
                    onChange={(e) => setNoteTypeId(e.target.value)}
                    className="bg-muted/70 border border-border text-xs rounded px-2 py-0.5 text-foreground cursor-pointer font-medium"
                  >
                    <option value="type_plain">Düz Metin (Varsayılan)</option>
                    {noteTypes
                      .filter((nt) => nt.type_id !== "type_plain" && nt.type_id !== "default")
                      .map((nt) => (
                        <option key={nt.type_id} value={nt.type_id}>
                          {nt.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 group/title">
              <Link
                to={detailPath}
                className="hover:underline decoration-foreground/30 font-serif text-lg font-bold text-foreground leading-snug tracking-tight flex items-center gap-1.5"
                data-testid={`note-title-link-${note.note_id}`}
              >
                <span>{note.title || "Başlıksız Not"}</span>
                <ExternalLink className="w-3 h-3 text-muted-foreground opacity-0 group-hover/title:opacity-100 transition-opacity" />
              </Link>
            </div>
          )}

          {/* Date, Category, Note Type & Location metadata */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground font-mono mt-1">
            {/* Clickable / Editable Datetime */}
            {editingDateInline ? (
              <div className="inline-flex items-center gap-1 bg-secondary border border-border rounded px-1.5 py-0.5">
                <input
                  type="datetime-local"
                  value={inlineDateTimeVal}
                  onChange={(e) => setInlineDateTimeVal(e.target.value)}
                  className="bg-transparent text-xs text-foreground font-mono outline-none cursor-pointer"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleSaveInlineDate}
                  className="text-emerald-600 hover:text-emerald-500 p-0.5 cursor-pointer"
                  title="Tarihi Kaydet"
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingDateInline(false);
                    setInlineDateTimeVal(toDateTimeLocal(note.date));
                  }}
                  className="text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
                  title="İptal"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (isArchived) {
                    toast.error("Arşivlenmiş notların tarihi düzenlenemez");
                    return;
                  }
                  setInlineDateTimeVal(toDateTimeLocal(note.date));
                  setEditingDateInline(true);
                }}
                disabled={isArchived}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
                  isArchived
                    ? "opacity-75 cursor-default text-muted-foreground"
                    : "hover:text-foreground hover:bg-secondary/60 cursor-pointer"
                }`}
                title={isArchived ? "Arşivlenmiş not (tarih düzenlenemez)" : "Tarih ve saati düzenlemek için tıklayın"}
                data-testid={`note-datetime-btn-${note.note_id}`}
              >
                <Calendar className="w-3 h-3" />
                <span>
                  {note.period && note.period !== "day"
                    ? periodLabel(note.date.slice(0, 10), note.period)
                    : formatDisplayDatetime(note.date) || note.date}
                </span>
                {!isArchived && <Edit3 className="w-2.5 h-2.5 opacity-40 hover:opacity-100" />}
              </button>
            )}

            {/* Archived Badge */}
            {isArchived && (
              <span className="inline-flex items-center gap-1 font-sans font-semibold px-2 py-0.5 rounded-full text-[11px] border border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10">
                <Archive className="w-3 h-3 shrink-0" />
                Arşivlendi
              </span>
            )}

            {/* Note Type Badge */}
            {!editing && currentType && currentType.type_id !== "type_plain" && currentType.type_id !== "default" && (
              <span
                className="inline-flex items-center gap-1 font-sans font-semibold px-2 py-0.5 rounded-full text-[11px] border"
                style={{
                  color: currentType.color || "#3b82f6",
                  borderColor: `${currentType.color || "#3b82f6"}40`,
                  backgroundColor: `${currentType.color || "#3b82f6"}10`,
                }}
              >
                <Boxes className="w-3 h-3 shrink-0" />
                {currentType.name}
              </span>
            )}

            {loc && (
              <Link
                to={`/location/${loc.location_id}`}
                className="flex items-center gap-1 text-primary hover:underline"
              >
                <MapPin className="w-3 h-3" />
                {loc.name}
              </Link>
            )}

            {taskTotal > 0 && (
              <span className="flex items-center gap-1 text-muted-foreground">
                <CheckSquare className="w-3 h-3" />
                {taskDone}/{taskTotal}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">{actions}</div>
      </div>

      {/* Encryption Status Bar (When Unlocked) */}
      {isEncrypted && isUnlocked && (
        <div className="flex items-center justify-between px-2.5 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 mt-2">
          <div className="flex items-center gap-1.5 font-medium">
            <Unlock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Parola Kilitli Not (Açık)</span>
          </div>
          <button
            type="button"
            onClick={() => setIsUnlocked(false)}
            className="text-[11px] underline hover:text-foreground cursor-pointer"
          >
            Yeniden Kilitle
          </button>
        </div>
      )}

      {/* When Note is Encrypted and Locked */}
      {isEncrypted && !isUnlocked ? (
        <div className="p-5 my-3 rounded-lg border border-amber-500/30 bg-amber-500/5 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-foreground">Bu Not Parola ile Kilitli</p>
            <p className="text-[11px] text-muted-foreground">İçeriği ve yorumları görüntülemek için parolayı girin</p>
          </div>
          <form onSubmit={handleUnlock} className="flex items-center gap-1.5 w-full max-w-xs mt-1">
            <input
              type="password"
              value={unlockPass}
              onChange={(e) => setUnlockPass(e.target.value)}
              placeholder="Parola..."
              className="flex-1 text-xs bg-background border border-border rounded px-2.5 py-1.5 text-foreground outline-none focus:border-amber-500"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!unlockPass.trim() || unlocking}
              className="h-8 text-xs bg-amber-500 text-amber-950 hover:bg-amber-400 cursor-pointer"
            >
              {unlocking ? "Açılıyor..." : "Kilidi Aç"}
            </Button>
          </form>
        </div>
      ) : (
        <>
          {/* Dynamic Custom Fields in Read Mode */}
          {!editing && currentType && currentType.fields && currentType.fields.length > 0 && (
            <CustomFieldsView fields={currentType.fields} values={note.custom_fields} />
          )}

          {/* Content Area (Splitting, Viewing or Editing) */}
          {splitting && !editing ? (
            <NoteSplitView
              note={note}
              compact
              onCancel={() => setSplitting(false)}
              onDone={() => {
                setSplitting(false);
                onChanged();
              }}
            />
          ) : editing ? (
            <div className="space-y-3 mt-3">
              {/* Dynamic Custom Fields Form in Edit Mode */}
              {currentType && currentType.fields && currentType.fields.length > 0 && (
                <CustomFieldsForm
                  fields={currentType.fields}
                  values={customFields}
                  onChange={(fieldId, val) =>
                    setCustomFields((prev) => ({ ...prev, [fieldId]: val }))
                  }
                  disabled={saving}
                />
              )}

              <MarkdownEditor
                value={content}
                onChange={setContent}
                title={title}
                onTitleChange={setTitle}
                onSubmit={handleSaveEdit}
                placeholder="Yazmaya başlayın veya '/' tuşu ile blok ekleyin..."
                noteId={note.note_id}
                contentMode={note.custom_fields?.content_mode}
                onSidebarItemDropped={(item) => {
                  if (item.type === "location" && item.id && !locationId) {
                    setLocationId(item.id);
                  }
                  if (item.text) toast.success(`"${item.text}" bloğa eklendi`);
                }}
                minHeight={180}
                autoFocus
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  {/* Edit Date & Time */}
                  <input
                    type="datetime-local"
                    value={toDateTimeLocal(date)}
                    onChange={(e) => setDate(e.target.value)}
                    className="bg-muted/70 border border-border px-2 py-1 rounded text-xs text-foreground font-mono"
                    data-testid="edit-datetime-input"
                  />

                  {/* Edit Location */}
                  {locations.length > 0 && (
                    <select
                      value={locationId || ""}
                      onChange={(e) => setLocationId(e.target.value || null)}
                      className="bg-muted/70 border border-border px-2 py-1 rounded text-xs text-foreground"
                    >
                      <option value="">— Konum Yok —</option>
                      <LocationOptions locations={locations} />
                    </select>
                  )}
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="min-h-[42px] sm:min-h-0 flex-1 sm:flex-none rounded-lg sm:rounded-md"
                    onClick={() => {
                      setEditing(false);
                      setTitle(note.title);
                      setContent(extractCommentsFromContent(note.content).mainContent);
                      setDate(note.date);
                      setLocationId(note.location_id || null);
                      setNoteTypeId(note.note_type_id || "type_plain");
                      setCustomFields(note.custom_fields || {});
                    }}
                  >
                    İptal
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSaveEdit}
                    disabled={saving}
                    className="min-h-[42px] sm:min-h-0 flex-1 sm:flex-none rounded-lg sm:rounded-md"
                  >
                    {saving ? "Kaydediliyor..." : "Kaydet"}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <MarkdownView
              content={note.content}
              contentMode={note.custom_fields?.content_mode}
              highlight={highlight}
              onTaskToggle={canUpdateTasks ? handleTaskToggle : undefined}
              onUpdateBlock={canUpdateTasks ? handleUpdateBlock : undefined}
              onDropOnBlock={canUpdateTasks ? handleDropOnBlock : undefined}
            />
          )}

          {/* Note footer: areas, tags & people */}
          {!splitting && (note.drive_files?.length ?? 0) > 0 && (
            <div className="mt-3">
              <DriveFileChips files={note.drive_files || []} />
            </div>
          )}

          {!splitting && (!isArchived || areaIds.length > 0 || note.tags?.length > 0 || note.people?.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-2.5 border-t border-border/40">
              <NoteAreasBar
                variant="card"
                noteId={note.note_id}
                value={areaIds}
                onChange={setAreaIds}
                disabled={isArchived}
              />
              {note.tags?.map((t) => (
                <Link
                  key={t}
                  to={`/tag/${encodeURIComponent(t)}`}
                  className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20 transition-colors"
                >
                  #{t}
                </Link>
              ))}
              {note.people?.map((p) => (
                <Link
                  key={p}
                  to={`/person/${encodeURIComponent(p)}`}
                  className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                >
                  @{p}
                </Link>
              ))}
            </div>
          )}

          {/* Embedded Comments Section (Read Mode) */}
          {!editing && !splitting && (
            <NoteCommentsSection
              noteId={note.note_id}
              content={note.content}
              contentMode={note.custom_fields?.content_mode}
              disabled={isArchived}
              onContentChange={async (newContent, summary) => {
                try {
                  const { data } = await api.put<Note>(`/notes/${note.note_id}`, {
                    content: newContent,
                    change_summary: summary || "Yorum bloğu eklendi",
                  });
                  applyServerContent(data.content);
                  onChanged();
                } catch (err: any) {
                  toast.error("Yorum kaydedilemedi: " + (formatApiError(err) || err.message));
                }
              }}
            />
          )}
        </>
      )}

        </>
      )}

      {/* Version History Modal */}
      <NoteVersionsDialog
        open={versionsOpen}
        onOpenChange={setVersionsOpen}
        noteId={note.note_id}
        noteTitle={note.title}
        onRestored={() => onChanged()}
      />

      {/* Note Encryption Modal */}
      <EncryptNoteDialog
        open={encryptOpen}
        onOpenChange={setEncryptOpen}
        note={note}
        onSuccess={() => {
          setIsUnlocked(false);
          onChanged();
        }}
      />

      {/* Required Tag Value Modal (Habit dropped onto a block) */}
      <TagValueDialog
        open={Boolean(pendingBlockDrop)}
        target={
          pendingBlockDrop && pendingBlockDrop.item.tagType
            ? {
                name: pendingBlockDrop.item.label,
                tagType: pendingBlockDrop.item.tagType,
                customField: pendingBlockDrop.item.customField,
              }
            : null
        }
        onCancel={() => setPendingBlockDrop(null)}
        onConfirm={(canonicalValue, formattedToken) => {
          const pending = pendingBlockDrop;
          setPendingBlockDrop(null);
          if (!pending) return;
          void commitDropOnBlock(pending.blockId, {
            ...pending.item,
            value: canonicalValue,
            text: formattedToken || formatTagWithValue(pending.item.label, canonicalValue),
          });
        }}
      />
    </article>
  );
}
