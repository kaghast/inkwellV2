import React, { useState, useEffect } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import api, { formatApiError } from "@/lib/api";
import AppMenubar from "@/components/AppMenubar";
import MarkdownEditor from "@/components/MarkdownEditor";
import LocationPicker from "@/components/LocationPicker";
import AreaField from "@/components/areas/AreaField";
import { DriveFilesField } from "@/components/drive/DriveFiles";
import PeriodPicker from "@/components/PeriodPicker";
import { normalizePeriod, type NotePeriod } from "@/lib/period";
import { rememberRecentAreas } from "@/lib/areas";
import { CustomFieldsForm } from "@/components/CustomFieldsRenderer";
import EncryptNoteDialog from "@/components/EncryptNoteDialog";
import { toDateTimeLocal } from "@/lib/datetime";
import { appendTextToBlokContent, blokToPlainText, hasBlokContent } from "@/lib/blokContent";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ArrowLeft,
  Save,
  MapPin,
  Layers,
  Boxes,
  Lock,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import type { Note, LocationItem, NoteType, Category, DriveFileRef } from "@/types";

export default function NewNotePage() {
  const navigate = useNavigate();
  // Prefill from links such as /new?date=2026-11-16&period=week (calendar week number / month title)
  const [searchParams] = useSearchParams();
  const dateParam = searchParams.get("date") || "";
  const initialDate = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : null;

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [dateTime, setDateTime] = useState(() => {
    const now = toDateTimeLocal(new Date().toISOString());
    return initialDate ? `${initialDate}T${now.slice(11, 16) || "09:00"}` : now;
  });
  const [locationId, setLocationId] = useState<string | null>(null);
  const [loc, setLoc] = useState<LocationItem | null>(null);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [noteTypes, setNoteTypes] = useState<NoteType[]>([]);
  const [noteTypeId, setNoteTypeId] = useState<string>("type_plain");
  const [customFields, setCustomFields] = useState<Record<string, any>>({});
  const [picker, setPicker] = useState(false);
  const [areaIds, setAreaIds] = useState<string[]>([]);
  const [period, setPeriod] = useState<NotePeriod>(() => normalizePeriod(searchParams.get("period")));
  const [driveFiles, setDriveFiles] = useState<DriveFileRef[]>([]);
  const [saving, setSaving] = useState(false);
  const [fullFocus, setFullFocus] = useState(false);
  const [showMobileMeta, setShowMobileMeta] = useState(false);
  const [encryptOpen, setEncryptOpen] = useState(false);
  const [isEncrypted, setIsEncrypted] = useState(false);
  const [passwordHash, setPasswordHash] = useState<string | null>(null);

  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  const [savedNoteSlug, setSavedNoteSlug] = useState<string | null>(null);

  useEffect(() => {
    async function loadAux() {
      try {
        const [lRes, cRes, ntRes] = await Promise.all([
          api.get<LocationItem[]>("/locations"),
          api.get<Category[]>("/categories"),
          api.get<NoteType[]>("/note-types"),
        ]);
        setLocations(Array.isArray(lRes.data) ? lRes.data : []);
        setCategories(Array.isArray(cRes.data) ? cRes.data : []);
        setNoteTypes(Array.isArray(ntRes.data) ? ntRes.data : []);
      } catch (err) {
        console.warn("Failed loading aux data:", err);
      }
    }
    loadAux();
  }, []);

  // Keyboard shortcut: Esc to exit full focus, Ctrl+S to save and continue editing, Ctrl+Enter to save & exit
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && fullFocus) {
        setFullFocus(false);
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        handleSave(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        handleSave(false);
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [fullFocus, title, content, dateTime, locationId, categoryId, noteTypeId, customFields, isEncrypted, passwordHash, savedNoteId, areaIds, period, driveFiles]);

  const currentType = noteTypes.find((t) => t.type_id === noteTypeId);

  const handleSave = async (keepAdding = false) => {
    const hasContent = hasBlokContent(content);
    if (!title.trim() && !hasContent) {
      toast.error("Lütfen bir başlık veya içerik giriniz");
      return;
    }

    setSaving(true);
    try {
      const { content_mode: _ignoredMode, ...cleanFields } = customFields;
      const payload: any = {
        title: title.trim() || "Başlıksız Not",
        content,
        // Week/month notes only need a local day inside the period (the server picks its first day)
        date:
          period !== "day" && dateTime
            ? dateTime.slice(0, 10)
            : dateTime ? new Date(dateTime).toISOString() : new Date().toISOString(),
        period,
        location_id: locationId || null,
        category_id: categoryId || null,
        note_type_id: noteTypeId === "type_plain" ? null : noteTypeId,
        custom_fields: cleanFields,
        is_encrypted: isEncrypted,
        password_hash: passwordHash,
        area_ids: areaIds,
        drive_files: driveFiles,
      };
      rememberRecentAreas(areaIds);

      if (savedNoteId) {
        const res = await api.put<Note>(`/notes/${savedNoteId}`, payload);
        const targetSlug = res.data.slug || res.data.note_id;
        setSavedNoteSlug(targetSlug);
        toast.success(keepAdding ? "Değişiklikler kaydedildi" : "Not kaydedildi");
        if (!keepAdding) {
          navigate(`/note/${targetSlug}`);
        }
      } else {
        const res = await api.post<Note>("/notes", payload);
        const createdId = res.data.note_id;
        const targetSlug = res.data.slug || res.data.note_id;
        setSavedNoteId(createdId);
        setSavedNoteSlug(targetSlug);
        toast.success(keepAdding ? "Not kaydedildi (Ekleme/Düzenleme devam ediyor)" : "Yeni not başarıyla oluşturuldu");
        if (keepAdding) {
          window.history.replaceState(null, "", `/note/${targetSlug}?edit=true`);
        } else {
          navigate(`/note/${targetSlug}`);
        }
      }
    } catch (err) {
      toast.error(formatApiError(err) || "Not kaydedilirken bir hata oluştu");
    } finally {
      setSaving(false);
    }
  };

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
        const foundLoc = locations.find((l) => l.location_id === locId) || ({ location_id: locId, name: locName } as LocationItem);
        setLoc(foundLoc);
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
      console.warn("Drop on new note page failed:", err);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background paper">
      <AppMenubar />

      {/* Main Container with desktop left padding for menubar */}
      <div className="pt-14 lg:pl-16 flex-1 flex flex-col min-w-0">
        <main
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`min-w-0 w-full mx-auto px-4 pt-3 pb-24 sm:p-6 lg:p-10 transition-all ${
            fullFocus
              ? "fixed inset-0 z-50 bg-background overflow-y-auto p-4 sm:p-6 lg:p-12 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]"
              : "max-w-4xl"
          } ${isDragOver ? "ring-2 ring-primary/40 border border-primary bg-primary/5 shadow-lg rounded-2xl" : ""}`}
        >
          {/* Sticky Mobile / Standard Desktop Top Bar */}
          <div className="sticky top-14 lg:static z-20 -mx-4 px-4 sm:mx-0 sm:px-0 py-2.5 sm:py-0 sm:pb-4 mb-4 sm:mb-6 border-b border-border/80 bg-background/95 backdrop-blur-md lg:bg-transparent lg:backdrop-blur-none flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate(-1)}
                className="rounded-lg min-h-[40px] sm:min-h-0 sm:h-9 px-2.5 sm:px-2 text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                data-testid="new-note-back-btn"
              >
                <ArrowLeft className="w-4 h-4 sm:mr-1" />
                <span className="text-xs hidden sm:inline">Geri</span>
              </Button>

              <div className="h-4 w-px bg-border hidden sm:block" />

              <span className="font-serif font-bold text-base sm:text-xl text-foreground truncate">
                Yeni Not
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Encrypt Button */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEncryptOpen(true)}
                className={`min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 sm:h-8 px-2.5 text-xs rounded-lg ${
                  isEncrypted
                    ? "border-amber-500/50 bg-amber-500/10 text-amber-600 font-semibold"
                    : "text-muted-foreground"
                }`}
                title={isEncrypted ? "Kilitli" : "Parola kilidi"}
              >
                <Lock className="w-4 h-4 sm:w-3.5 sm:h-3.5 sm:mr-1" />
                <span className="hidden sm:inline">{isEncrypted ? "Kilitli" : "Parola kilidi"}</span>
              </Button>

              {/* Full Focus Button */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setFullFocus(!fullFocus)}
                className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 sm:h-8 px-2.5 text-xs rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                title="Tam Odaklanma Modu (Esc)"
              >
                {fullFocus ? (
                  <Minimize2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 sm:mr-1" />
                ) : (
                  <Maximize2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 sm:mr-1" />
                )}
                <span className="hidden sm:inline">{fullFocus ? "Normal Görünüm" : "Full Focus"}</span>
              </Button>

              {/* Save Button */}
              <Button
                onClick={() => handleSave(false)}
                disabled={saving}
                className="min-h-[40px] sm:min-h-0 sm:h-8 px-4 text-xs font-semibold rounded-lg bg-primary text-primary-foreground shadow-xs hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
                data-testid="new-note-save-btn"
              >
                <Save className="w-3.5 h-3.5 mr-1.5" />
                <span>{saving ? "Kaydediliyor..." : "Kaydet"}</span>
              </Button>
            </div>
          </div>

          {/* Form Fields & Editor */}
          <div className="space-y-4 sm:space-y-5">
            {/* Title Input */}
            <div>
              <Input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Not Başlığı..."
                autoFocus
                className="font-serif text-2xl sm:text-3xl font-bold border-none px-0 h-auto rounded-none focus-visible:ring-0 placeholder:text-muted-foreground/50 bg-transparent"
                data-testid="new-note-title-input"
              />
            </div>

            {/* Mobile Collapsible Metadata Trigger (keeps editor above the fold on 375px screens) */}
            <button
              type="button"
              onClick={() => setShowMobileMeta((v) => !v)}
              className="sm:hidden w-full min-h-[44px] flex items-center justify-between px-3 py-2 rounded-xl bg-secondary/40 border border-border/70 text-xs text-muted-foreground"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Ayrıntılar · {dateTime ? dateTime.slice(0, 10) : "Bugün"}
                  {loc ? ` · ${loc.name}` : ""}
                  {areaIds.length > 0 ? ` · ${areaIds.length} alan` : ""}
                </span>
              </span>
              {showMobileMeta ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
            </button>

            {/* Note Metadata Row: Date, Category, Note Type */}
            <div
              className={`${
                showMobileMeta ? "flex" : "hidden sm:flex"
              } items-center flex-wrap gap-2.5 p-3 rounded-xl bg-secondary/40 border border-border/70 text-xs`}
            >
              {/* Date & Time */}
              <PeriodPicker
                period={period}
                onPeriodChange={setPeriod}
                dateTime={dateTime}
                onDateTimeChange={setDateTime}
                testIdPrefix="new-note-period"
              />

              {/* Note Type Selector */}
              {noteTypes.length > 0 && (
                <div className="flex items-center gap-1.5 bg-background px-2.5 py-1.5 rounded-lg border border-border">
                  <Boxes className="w-3.5 h-3.5 text-muted-foreground" />
                  <select
                    value={noteTypeId}
                    onChange={(e) => setNoteTypeId(e.target.value)}
                    className="bg-transparent border-none text-xs text-foreground font-medium outline-none cursor-pointer"
                  >
                    <option value="type_plain">Düz Metin (Standart)</option>
                    {noteTypes
                      .filter((t) => t.type_id !== "type_plain")
                      .map((t) => (
                        <option key={t.type_id} value={t.type_id}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Category Selector */}
              {categories.length > 0 && (
                <div className="flex items-center gap-1.5 bg-background px-2.5 py-1.5 rounded-lg border border-border">
                  <Layers className="w-3.5 h-3.5 text-muted-foreground" />
                  <select
                    value={categoryId || ""}
                    onChange={(e) => setCategoryId(e.target.value || null)}
                    className="bg-transparent border-none text-xs text-foreground font-medium outline-none cursor-pointer"
                  >
                    <option value="">Kategorisiz</option>
                    {categories.map((c) => (
                      <option key={c.category_id} value={c.category_id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Location Selector */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPicker(true)}
                className="h-8 text-xs bg-background rounded-lg border-border cursor-pointer text-muted-foreground hover:text-foreground"
              >
                <MapPin className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                <span>{loc ? loc.name : "Konum Ekle"}</span>
              </Button>

              {/* Knowledge areas (Alanlar) */}
              <AreaField value={areaIds} onChange={setAreaIds} />
              <DriveFilesField value={driveFiles} onChange={setDriveFiles} />
            </div>

            {/* Custom Fields if Note Type has fields */}
            {currentType && currentType.fields && currentType.fields.length > 0 && (
              <div className="p-3 bg-secondary/30 border border-border/70 rounded-xl">
                <CustomFieldsForm
                  fields={currentType.fields}
                  values={customFields}
                  onChange={(fieldId, val) =>
                    setCustomFields((prev) => ({ ...prev, [fieldId]: val }))
                  }
                  disabled={saving}
                />
              </div>
            )}

            {/* Unified Notion-like Blok Editor (includes mindmap, drawing, outline, database, columns, tabs via '/') */}
            <MarkdownEditor
              value={content}
              onChange={setContent}
              title={title}
              onTitleChange={setTitle}
              onSubmit={() => handleSave(true)}
              borderless
              minHeight={360}
            />
          </div>
        </main>
      </div>

      {/* Location Picker Dialog */}
      <LocationPicker
        open={picker}
        onOpenChange={setPicker}
        onSave={async (newLoc) => {
          try {
            const { data } = await api.post("/locations", newLoc);
            setLocationId(data.location_id);
            setLoc(data);
            setLocations((prev) => [data, ...prev]);
            setPicker(false);
            toast.success("Konum eklendi");
          } catch (err: any) {
            toast.error(formatApiError(err) || "Konum eklenemedi");
          }
        }}
      />

      {/* Encrypt Dialog */}
      <EncryptNoteDialog
        open={encryptOpen}
        onOpenChange={setEncryptOpen}
        note={{
          note_id: "draft",
          user_id: "",
          title: title || "Yeni Not",
          content: content,
          date: dateTime,
          tags: [],
          people: [],
          pinned: false,
          archived: false,
          is_encrypted: isEncrypted,
          password_hash: passwordHash,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }}
        onSuccess={(updated) => {
          setIsEncrypted(Boolean(updated.is_encrypted));
          setPasswordHash(updated.password_hash || null);
          setEncryptOpen(false);
          toast.success(updated.is_encrypted ? "Not kilitlendi" : "Kilit kaldırıldı");
        }}
      />
    </div>
  );
}
