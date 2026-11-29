import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Clock,
  Flame,
  Hash,
  Loader2,
  Trash2,
  Check,
  ToggleLeft,
  SlidersHorizontal,
} from "lucide-react";
import api, { formatApiError } from "@/lib/api";
import { toast } from "sonner";
import type { Tag, TagType, TagCustomField } from "@/types";
import {
  TAG_TYPE_DESCRIPTIONS,
  TAG_TYPE_LABELS,
  normalizeTagCustomField,
  normalizeTagName,
  normalizeTagType,
  type HabitValueType,
} from "@/lib/tagValues";

interface TagSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Existing tag to edit; pass null to create a new tag. */
  tag: Tag | null;
  onSaved: (tag: Tag) => void;
  onDeleted?: (tagId: string) => void;
}

const TYPE_OPTIONS: Array<{
  type: TagType;
  label: string;
  desc: string;
  example: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    type: "plain",
    label: TAG_TYPE_LABELS.plain,
    desc: TAG_TYPE_DESCRIPTIONS.plain,
    example: "#proje",
    icon: Hash,
  },
  {
    type: "habit",
    label: TAG_TYPE_LABELS.habit,
    desc: TAG_TYPE_DESCRIPTIONS.habit,
    example: "#koşu(true) · #kitap(20)",
    icon: Flame,
  },
  {
    type: "timelog",
    label: TAG_TYPE_LABELS.timelog,
    desc: TAG_TYPE_DESCRIPTIONS.timelog,
    example: "#kodlama(45)",
    icon: Clock,
  },
];

export default function TagSettingsDialog({
  open,
  onOpenChange,
  tag,
  onSaved,
  onDeleted,
}: TagSettingsDialogProps) {
  const isCreate = !tag;
  const [name, setName] = useState("");
  const [tagType, setTagType] = useState<TagType>("plain");
  const [habitValueType, setHabitValueType] = useState<HabitValueType>("boolean");
  const [fieldName, setFieldName] = useState("");
  const [fieldUnit, setFieldUnit] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    if (tag) {
      const resolvedType = normalizeTagType(tag.tag_type);
      const cf = normalizeTagCustomField(resolvedType, tag.custom_field);
      setName(tag.name || "");
      setTagType(resolvedType);
      setHabitValueType(cf?.valueType || "boolean");
      setFieldName(cf?.name || "");
      setFieldUnit(cf?.unit || "");
    } else {
      setName("");
      setTagType("plain");
      setHabitValueType("boolean");
      setFieldName("");
      setFieldUnit("");
    }
  }, [open, tag]);

  const normalizedPreview = normalizeTagName(name);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const clean = normalizeTagName(name);
    if (!clean) {
      toast.error("Geçerli bir etiket adı girin");
      return;
    }

    const customField: TagCustomField | null =
      tagType === "habit"
        ? {
            valueType: habitValueType,
            ...(fieldName.trim() ? { name: fieldName.trim().slice(0, 48) } : {}),
            ...(habitValueType === "number" && fieldUnit.trim()
              ? { unit: fieldUnit.trim().slice(0, 24) }
              : {}),
          }
        : null;

    setSaving(true);
    try {
      if (isCreate) {
        const { data } = await api.post<Tag>("/tags", {
          name: clean,
          tag_type: tagType,
          custom_field: customField,
        });
        toast.success(`#${data.name} etiketi oluşturuldu`);
        onSaved(data);
        onOpenChange(false);
      } else {
        const { data } = await api.put<Tag>(`/tags/${tag.tag_id}`, {
          name: clean,
          tag_type: tagType,
          custom_field: customField,
        });
        toast.success("Etiket ayarları kaydedildi");
        onSaved(data);
        onOpenChange(false);
      }
    } catch (err: any) {
      toast.error(formatApiError(err) || "Etiket kaydedilemedi");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!tag) return;
    setDeleting(true);
    try {
      await api.delete(`/tags/${tag.tag_id}`);
      toast.success(`#${tag.name} silindi`);
      onDeleted?.(tag.tag_id);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(formatApiError(err) || "Etiket silinemedi");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg bg-card border-border text-foreground"
        data-testid="tag-settings-dialog"
      >
        <DialogHeader>
          <DialogTitle className="font-serif text-lg flex items-center gap-2">
            <Hash className="w-4 h-4 text-primary" />
            <span>{isCreate ? "Yeni Etiket" : `#${tag.name} · Etiket Ayarları`}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Etiket adını, türünü ve not bloklarında kullanılacak değer kuralını buradan yönetebilirsiniz.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4 pt-1">
          {/* Tag Name (Edit/Rename) */}
          <div className="space-y-1.5">
            <label htmlFor="tag-settings-name" className="text-xs font-medium text-foreground">
              Etiket Adı
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-mono text-xs">
                #
              </span>
              <Input
                id="tag-settings-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ör. okuma, kosu, kodlama"
                className="pl-7 text-sm font-mono"
                autoFocus
                disabled={saving || deleting}
                data-testid="tag-settings-name-input"
              />
            </div>
            {name.trim() && normalizedPreview && normalizedPreview !== name.trim() && (
              <p className="text-[11px] text-muted-foreground font-mono">
                Kaydedilecek biçim: #{normalizedPreview}
              </p>
            )}
          </div>

          {/* Fixed Tag Type Selector */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-foreground">Etiket Türü</div>
            <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Etiket türü">
              {TYPE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = tagType === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setTagType(opt.type)}
                    disabled={saving || deleting}
                    data-testid={`tag-type-option-${opt.type}`}
                    className={`w-full text-left rounded-lg border px-3 py-2.5 transition-colors cursor-pointer ${
                      active
                        ? "border-primary bg-primary/8 text-foreground"
                        : "border-border bg-background/50 hover:bg-muted/50 text-foreground"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            opt.type === "habit"
                              ? "text-amber-600 dark:text-amber-400"
                              : opt.type === "timelog"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-sky-600 dark:text-sky-400"
                          }`}
                        />
                        <span className="text-xs font-semibold">{opt.label}</span>
                      </div>
                      <span className="text-[11px] font-mono text-muted-foreground">{opt.example}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Single Custom Field Configuration (ONLY for Habit tags) */}
          {tagType === "habit" && (
            <div
              className="rounded-lg border border-border bg-muted/35 p-3 space-y-3"
              data-testid="habit-custom-field-panel"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Alışkanlık Ölçüm Alanı (1 Özel Alan)</span>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground">
                  #{normalizedPreview || "etiket"}(
                  {habitValueType === "boolean" ? "true" : "20"})
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHabitValueType("boolean")}
                  disabled={saving || deleting}
                  data-testid="habit-field-type-boolean"
                  className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                    habitValueType === "boolean"
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-background hover:bg-muted/60 text-muted-foreground"
                  }`}
                >
                  <ToggleLeft className="w-4 h-4 shrink-0 text-primary" />
                  <div className="text-left">
                    <div className="font-semibold text-foreground">Evet / Hayır</div>
                    <div className="text-[10px] font-mono text-muted-foreground">true / false</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setHabitValueType("number")}
                  disabled={saving || deleting}
                  data-testid="habit-field-type-number"
                  className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                    habitValueType === "number"
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-background hover:bg-muted/60 text-muted-foreground"
                  }`}
                >
                  <Hash className="w-4 h-4 shrink-0 text-primary" />
                  <div className="text-left">
                    <div className="font-semibold text-foreground">Sayısal</div>
                    <div className="text-[10px] font-mono text-muted-foreground">numeric</div>
                  </div>
                </button>
              </div>

              <div className={`grid gap-2 ${habitValueType === "number" ? "grid-cols-2" : "grid-cols-1"}`}>
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">
                    Alan Etiketi (isteğe bağlı)
                  </label>
                  <Input
                    value={fieldName}
                    onChange={(e) => setFieldName(e.target.value)}
                    placeholder={habitValueType === "boolean" ? "ör. Yapıldı mı?" : "ör. Okunan sayfa"}
                    maxLength={48}
                    className="h-8 text-xs"
                    disabled={saving || deleting}
                  />
                </div>
                {habitValueType === "number" && (
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground">
                      Birim (isteğe bağlı)
                    </label>
                    <Input
                      value={fieldUnit}
                      onChange={(e) => setFieldUnit(e.target.value)}
                      placeholder="ör. sayfa, km, bardak"
                      maxLength={24}
                      className="h-8 text-xs"
                      disabled={saving || deleting}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Timelog Note */}
          {tagType === "timelog" && (
            <div className="rounded-lg border border-border bg-muted/35 px-3 py-2.5 text-xs text-muted-foreground flex items-center justify-between gap-2">
              <span>Bloğa eklendiğinde dakika cinsinden sayısal süre istenir.</span>
              <span className="font-mono text-foreground shrink-0">
                #{normalizedPreview || "etiket"}(45)
              </span>
            </div>
          )}

          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-border/60">
            {/* Delete action moved inside Settings modal */}
            {!isCreate ? (
              confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={deleting || saving}
                    onClick={handleDelete}
                    data-testid="tag-settings-confirm-delete"
                    className="h-8 text-xs cursor-pointer"
                  >
                    {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Trash2 className="w-3.5 h-3.5 mr-1" />}
                    Evet, Sil
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    className="h-8 text-xs cursor-pointer"
                  >
                    Vazgeç
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving || deleting}
                  onClick={() => setConfirmDelete(true)}
                  data-testid="tag-settings-delete-btn"
                  className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                  Etiketi Sil
                </Button>
              )
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2 justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={saving || deleting}
                className="h-8 text-xs cursor-pointer"
              >
                İptal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={saving || deleting || !normalizedPreview}
                data-testid="tag-settings-save-btn"
                className="h-8 text-xs cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                ) : (
                  <Check className="w-3.5 h-3.5 mr-1.5" />
                )}
                {isCreate ? "Oluştur" : "Kaydet"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
