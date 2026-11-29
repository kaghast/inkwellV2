import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MapPin, Plus, X, Boxes, SlidersHorizontal, ChevronDown, ChevronUp } from "lucide-react";
import MarkdownEditor from "@/components/MarkdownEditor";
import LocationPicker from "@/components/LocationPicker";
import { CustomFieldsForm } from "@/components/CustomFieldsRenderer";
import api, { formatApiError } from "@/lib/api";
import { toDateTimeLocal } from "@/lib/datetime";
import { toast } from "sonner";
import type { Note, LocationItem, Category, NoteType, DriveFileRef } from "@/types";

import AreaField from "@/components/areas/AreaField";
import { DriveFilesField } from "@/components/drive/DriveFiles";
import PeriodPicker from "@/components/PeriodPicker";
import type { NotePeriod } from "@/lib/period";
import { rememberRecentAreas } from "@/lib/areas";
import { appendTextToBlokContent, blokToPlainText, hasBlokContent } from "@/lib/blokContent";
import { useWorkspace } from "@/contexts/WorkspaceContext";

interface Props {
  defaultDate: string;
  defaultLocationId?: string;
  locations: LocationItem[];
  noteTypes?: NoteType[];
  categories?: any[];
  onCreated: (n: Note) => void;
  onLocationsChanged?: () => void;
}

export default function NoteComposer({
  defaultDate,
  defaultLocationId,
  locations,
  noteTypes: initialNoteTypes,
  onCreated,
  onLocationsChanged,
}: Props) {
  const { activeSpace, activeSpaceId, refreshSpaces } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [noteDateTime, setNoteDateTime] = useState(toDateTimeLocal(defaultDate));
  const [locationId, setLocationId] = useState<string | null>(defaultLocationId || null);
  const [noteTypes, setNoteTypes] = useState<NoteType[]>(initialNoteTypes || []);
  const [noteTypeId, setNoteTypeId] = useState<string>("type_plain");
  const [customFields, setCustomFields] = useState<Record<string, any>>({});
  const [areaIds, setAreaIds] = useState<string[]>([]);
  const [period, setPeriod] = useState<NotePeriod>("day");
  const [driveFiles, setDriveFiles] = useState<DriveFileRef[]>([]);
  const [locationDialog, setLocationDialog] = useState(false);
  const [showMobileOptions, setShowMobileOptions] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNoteDateTime(toDateTimeLocal(defaultDate));
  }, [defaultDate]);

  useEffect(() => {
    if (initialNoteTypes && initialNoteTypes.length > 0) {
      setNoteTypes(initialNoteTypes);
    } else {
      (async () => {
        try {
          const { data } = await api.get<NoteType[]>("/note-types");
          setNoteTypes(data);
        } catch (e) {
          console.warn("Could not load note types", e);
        }
      })();
    }
  }, [initialNoteTypes]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [open, content, title, noteDateTime, locationId, noteTypeId, customFields, areaIds, activeSpaceId]);

  function reset() {
    setTitle("");
    setContent("");
    setLocationId(null);
    setNoteTypeId("type_plain");
    setCustomFields({});
    setAreaIds([]);
    setPeriod("day");
    setDriveFiles([]);
    setOpen(false);
  }

  const selectedType = noteTypes.find((nt) => nt.type_id === noteTypeId);

  const handleCustomFieldChange = (fieldId: string, value: any) => {
    setCustomFields((prev) => ({
      ...prev,
      [fieldId]: value,
    }));
  };

  async function save() {
    if (!hasBlokContent(content) && !title.trim()) {
      toast.error("Boş not kaydedilemez");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post<Note>("/notes", {
        title,
        content,
        date: noteDateTime || defaultDate,
        location_id: locationId,
        note_type_id: noteTypeId !== "type_plain" ? noteTypeId : null,
        custom_fields: customFields,
        area_ids: areaIds,
        period,
        drive_files: driveFiles,
        ...(activeSpaceId ? { space_id: activeSpaceId } : {}),
      });
      rememberRecentAreas(areaIds);
      refreshSpaces();
      onCreated(data);
      reset();
      toast.success(
        activeSpace
          ? period === "week"
            ? `Not "${activeSpace.name}" haftasına eklendi`
            : period === "month"
              ? `Not "${activeSpace.name}" ayına eklendi`
              : `Not "${activeSpace.name}" çalışma alanına eklendi`
          : period === "week"
            ? "Not haftaya eklendi"
            : period === "month"
              ? "Not aya eklendi"
              : "Not eklendi"
      );
    } catch (err: any) {
      toast.error(formatApiError(err) || "Kayıt başarısız");
    } finally {
      setBusy(false);
    }
  }

  async function saveNewLocation({ name, lat, lng }: { name: string; lat: number; lng: number }) {
    try {
      const { data } = await api.post<LocationItem>("/locations", { name, lat, lng });
      setLocationId(data.location_id);
      onLocationsChanged && onLocationsChanged();
      toast.success("Konum eklendi");
    } catch (err: any) {
      toast.error(formatApiError(err) || "Konum kaydedilemedi");
    }
  }

  const selectedLoc = locations.find((l) => l.location_id === locationId);

  const [isDragOver, setIsDragOver] = useState(false);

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

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const rawData = e.dataTransfer.getData("application/json");
    if (!rawData) return;

    try {
      const payload = JSON.parse(rawData);
      const itemType = payload.type || payload.filterType;
      const itemName = payload.name || payload.label || payload.filterValue || payload.itemId;

      if (!itemName) return;

      const plainLower = blokToPlainText(content).toLowerCase();
      if (itemType === "tag") {
        const tagName = String(itemName).replace(/^#/, "").trim().toLowerCase();
        const tagStr = `#${tagName}`;
        if (!plainLower.includes(tagStr)) {
          setContent((prev) => appendTextToBlokContent(prev, tagStr));
        }
        toast.success(`"#${tagName}" etiketi eklendi`);
      } else if (itemType === "person") {
        const personName = String(itemName).replace(/^@/, "").trim().toLowerCase();
        const personStr = `@${personName}`;
        if (!plainLower.includes(personStr)) {
          setContent((prev) => appendTextToBlokContent(prev, personStr));
        }
        toast.success(`"@${personName}" kişi bilgisi eklendi`);
      } else if (itemType === "location") {
        const locId = payload.location_id || payload.itemId;
        const locName = payload.name || payload.label || "Konum";
        setLocationId(locId);
        const locTag = `📍 ${locName}`;
        if (!blokToPlainText(content).includes(locTag)) {
          setContent((prev) => appendTextToBlokContent(prev, locTag));
        }
        toast.success(`"${locName}" konumu eklendi`);
      } else if (itemType === "sticker") {
        const stickerContent = payload.content || itemName;
        setContent((prev) => appendTextToBlokContent(prev, String(stickerContent)));
        toast.success(`"${stickerContent}" sticker/emoji eklendi`);
      } else if (itemType === "phrase") {
        const phraseText = payload.phrase || payload.content || itemName;
        setContent((prev) => appendTextToBlokContent(prev, String(phraseText)));
        toast.success(`"${itemName}" cümlesi eklendi`);
      }
    } catch (err) {
      console.warn("Drop on note composer failed:", err);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        data-testid="open-composer-btn"
        className="w-full min-h-[52px] text-left border border-dashed border-border rounded-xl sm:rounded-sm px-4 sm:px-5 py-3.5 sm:py-4 text-muted-foreground hover:border-foreground/40 hover:text-foreground transition-colors flex items-center gap-2.5 cursor-pointer"
      >
        <Plus className="w-4 h-4 shrink-0" strokeWidth={1.5} />
        <span className="font-serif text-base sm:text-lg tracking-tight flex-1 truncate">Bugüne bir şeyler yaz...</span>
        {activeSpace && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground bg-secondary/70 border border-border/70 px-2 py-0.5 rounded-md shrink-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: activeSpace.color || "#6366f1" }}
            />
            <span className="max-w-[110px] truncate">{activeSpace.name}</span>
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`border rounded-xl sm:rounded-sm p-3.5 sm:p-5 bg-card space-y-3 transition-all ${
        isDragOver
          ? "border-primary ring-2 ring-primary/40 bg-primary/5 shadow-md"
          : "border-border"
      }`}
      data-testid="note-composer"
    >
      {/* Mobile Compact Options Toggle */}
      <div className="flex sm:hidden items-center justify-between gap-2 pb-1 border-b border-border/40">
        <button
          type="button"
          onClick={() => setShowMobileOptions((v) => !v)}
          className="min-h-[38px] inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Tarih & Seçenekler</span>
          {showMobileOptions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={reset}
          className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
          aria-label="Kapat"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Note Type & DateTime Top Selectors */}
      <div
        className={`${
          showMobileOptions ? "flex" : "hidden sm:flex"
        } items-center justify-between flex-wrap gap-2 pb-1 border-b border-border/40`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          {/* Note Type Selector */}
          <div className="flex items-center gap-1 bg-secondary/80 border border-border text-xs rounded-md px-2 py-1.5 sm:py-1">
            <Boxes className="w-3.5 h-3.5 text-primary shrink-0" />
            <select
              value={noteTypeId}
              onChange={(e) => {
                const newTypeId = e.target.value;
                setNoteTypeId(newTypeId);
              }}
              className="bg-transparent text-foreground text-sm sm:text-xs outline-none cursor-pointer font-medium"
              data-testid="composer-note-type-select"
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

          {/* Day / week / month + date */}
          <PeriodPicker
            period={period}
            onPeriodChange={setPeriod}
            dateTime={noteDateTime}
            onDateTimeChange={setNoteDateTime}
            testIdPrefix="composer-period"
          />
        </div>

        {activeSpace && (
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground bg-secondary/60 border border-border/70 px-2 py-1 rounded-md"
            title={`Bu not "${activeSpace.name}" çalışma alanına eklenecek`}
            data-testid="composer-active-space"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: activeSpace.color || "#6366f1" }}
            />
            <span className="max-w-[140px] truncate">{activeSpace.name}</span>
          </span>
        )}
      </div>

      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Başlık (opsiyonel)"
        className="font-serif text-lg sm:text-xl border-0 px-0 focus-visible:ring-0 shadow-none"
        data-testid="composer-title-input"
      />

      {/* Dynamic Custom Fields If Note Type is selected */}
      {selectedType && selectedType.fields && selectedType.fields.length > 0 && (
        <CustomFieldsForm
          fields={selectedType.fields}
          values={customFields}
          onChange={handleCustomFieldChange}
          disabled={busy}
        />
      )}

      <MarkdownEditor
        value={content}
        onChange={setContent}
        title={title}
        onTitleChange={setTitle}
        placeholder="Yazmaya başlayın veya '/' tuşu ile blok ekleyin..."
        minHeight={160}
        autoFocus
        onSubmit={save}
      />

      {/* Knowledge areas: picker + last used areas as one-click suggestions */}
      <AreaField value={areaIds} onChange={setAreaIds} />

      {/* Google Drive files linked to the note */}
      <DriveFilesField value={driveFiles} onChange={setDriveFiles} />

      <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Location Picker */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setLocationDialog(true)}
            data-testid="composer-add-location-btn"
            className="rounded-sm text-xs h-7"
          >
            <MapPin className="w-3.5 h-3.5 mr-1 text-rose-500" strokeWidth={1.25} />
            <span className="truncate max-w-[120px]">{selectedLoc ? selectedLoc.name : "Konum ekle"}</span>
          </Button>

          {locations.length > 0 && (
            <select
              value={locationId || ""}
              onChange={(e) => setLocationId(e.target.value || null)}
              className="bg-secondary/70 border border-border text-xs rounded-sm px-2 py-1 font-mono"
              data-testid="composer-location-select"
            >
              <option value="">— önceki konum —</option>
              {locations.map((l) => (
                <option key={l.location_id} value={l.location_id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}

          {selectedLoc && (
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setLocationId(null)}>
              <X className="w-3.5 h-3.5" strokeWidth={1.25} />
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={reset}
            data-testid="composer-cancel-btn"
            className="min-h-[42px] sm:min-h-0 flex-1 sm:flex-none rounded-lg sm:rounded-sm"
          >
            İptal
          </Button>
          <Button
            size="sm"
            onClick={save}
            disabled={busy}
            data-testid="composer-save-btn"
            className="min-h-[42px] sm:min-h-0 flex-1 sm:flex-none bg-foreground text-background hover:bg-foreground/90 rounded-lg sm:rounded-sm cursor-pointer"
          >
            {busy ? "Kaydediliyor..." : "Kaydet"}
          </Button>
        </div>
      </div>
      <LocationPicker open={locationDialog} onOpenChange={setLocationDialog} onSave={saveNewLocation} />
    </div>
  );
}
