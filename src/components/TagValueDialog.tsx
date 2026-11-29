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
import { Check, Clock, Flame, X } from "lucide-react";
import {
  TAG_TYPE_LABELS,
  formatTagWithValue,
  normalizeTagCustomField,
  normalizeTagType,
  validateTagValue,
  type TagCustomField,
  type TagType,
} from "@/lib/tagValues";

export interface TagValuePromptTarget {
  name: string;
  tagType: TagType;
  customField?: TagCustomField | null;
}

interface TagValueDialogProps {
  open: boolean;
  target: TagValuePromptTarget | null;
  initialValue?: string;
  subtitle?: string;
  descriptionOverride?: string;
  confirmLabel?: string;
  onClear?: () => void;
  onCancel: () => void;
  onConfirm: (canonicalValue: string, formattedToken: string) => void;
}

const TIMELOG_PRESETS = [15, 30, 45, 60, 90];

export default function TagValueDialog({
  open,
  target,
  initialValue,
  subtitle,
  descriptionOverride,
  confirmLabel = "Bloğa Ekle",
  onClear,
  onCancel,
  onConfirm,
}: TagValueDialogProps) {
  const tagType = normalizeTagType(target?.tagType);
  const customField = normalizeTagCustomField(tagType, target?.customField);
  const isBoolHabit = tagType === "habit" && customField?.valueType === "boolean";
  const isTimelog = tagType === "timelog";

  const [boolVal, setBoolVal] = useState<"true" | "false">("true");
  const [numVal, setNumVal] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialValue === "false") {
      setBoolVal("false");
    } else {
      setBoolVal("true");
    }
    setNumVal(initialValue !== undefined ? initialValue : isTimelog ? "30" : "");
    setError(null);
  }, [open, target?.name, isTimelog, initialValue]);

  if (!target) return null;

  const rawInput = isBoolHabit ? boolVal : numVal;
  const preview = formatTagWithValue(target.name, rawInput || (isTimelog ? "30" : "0"));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    const res = validateTagValue(tagType, customField, rawInput);
    if (!res.ok || !res.canonical) {
      setError(res.error || "Geçerli bir değer girin");
      return;
    }
    onConfirm(res.canonical, formatTagWithValue(target.name, res.canonical));
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent
        className="sm:max-w-sm bg-card border-border text-foreground"
        data-testid="tag-value-dialog"
      >
        <DialogHeader>
          <DialogTitle className="font-serif text-base flex items-center gap-2">
            {isTimelog ? (
              <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
            <span className="font-mono">#{target.name}</span>
            <span className="text-xs font-sans font-normal text-muted-foreground">
              · {TAG_TYPE_LABELS[tagType]}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {descriptionOverride || subtitle
              ? descriptionOverride || subtitle
              : isTimelog
              ? "Bu blok için harcanan süreyi dakika cinsinden girin."
              : isBoolHabit
              ? customField?.name
                ? `${customField.name} (Evet / Hayır)`
                : "Bu alışkanlık için değeri seçin."
              : customField?.name
              ? `${customField.name}${customField.unit ? ` (${customField.unit})` : ""}`
              : "Bu alışkanlık için sayısal değeri girin."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3.5 pt-1">
          {isBoolHabit ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setBoolVal("true");
                  setError(null);
                }}
                data-testid="tag-value-true"
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2.5 text-xs font-semibold cursor-pointer transition-colors ${
                  boolVal === "true"
                    ? "border-emerald-600 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                    : "border-border bg-background hover:bg-muted/60 text-muted-foreground"
                }`}
              >
                <Check className="w-4 h-4" />
                <span>Evet (true)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBoolVal("false");
                  setError(null);
                }}
                data-testid="tag-value-false"
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2.5 text-xs font-semibold cursor-pointer transition-colors ${
                  boolVal === "false"
                    ? "border-rose-500 bg-rose-500/12 text-rose-700 dark:text-rose-300"
                    : "border-border bg-background hover:bg-muted/60 text-muted-foreground"
                }`}
              >
                <X className="w-4 h-4" />
                <span>Hayır (false)</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min={isTimelog ? "1" : "0"}
                  value={numVal}
                  onChange={(e) => {
                    setNumVal(e.target.value);
                    setError(null);
                  }}
                  placeholder={isTimelog ? "Dakika (ör. 45)" : "Sayısal değer (ör. 20)"}
                  autoFocus
                  className="text-sm font-mono"
                  data-testid="tag-value-number-input"
                />
                <span className="text-xs font-mono text-muted-foreground shrink-0">
                  {isTimelog ? "dk" : customField?.unit || "adet"}
                </span>
              </div>

              {isTimelog && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {TIMELOG_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        setNumVal(String(mins));
                        setError(null);
                      }}
                      className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer transition-colors ${
                        numVal === String(mins)
                          ? "border-primary bg-primary/10 text-primary font-semibold"
                          : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {mins} dk
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex items-center justify-between rounded-md bg-muted/40 border border-border/60 px-2.5 py-1.5 text-[11px]">
            <span className="text-muted-foreground">Bloğa eklenecek:</span>
            <code className="font-mono font-semibold text-foreground">{preview}</code>
          </div>

          <DialogFooter className="gap-2">
            {onClear && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClear}
                className="h-8 text-xs text-destructive hover:text-destructive mr-auto cursor-pointer"
              >
                Temizle
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={onCancel} className="h-8 text-xs cursor-pointer">
              İptal
            </Button>
            <Button type="submit" size="sm" data-testid="tag-value-confirm-btn" className="h-8 text-xs cursor-pointer">
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
