import React, { useEffect, useState } from "react";
import { Check, Loader2, Settings } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { GroupSelect, ItemFooterActions } from "@/components/sidebar/ItemPlacement";
import { formatApiError } from "@/lib/api";
import { SIDEBAR_KINDS, updateSidebarItem, type SidebarItemKind } from "@/lib/sidebarItems";
import type { ItemGroup } from "@/types";

const PHRASE_MAX = 120;

export interface SidebarItemRef {
  kind: Exclude<SidebarItemKind, "tag">;
  id: string;
  name: string;
  /** Emoji of a sticker, text of a phrase. */
  detail?: string;
  groupId?: string | null;
  archived?: boolean;
}

/** Settings of a person, place, emoji or phrase (tags have TagSettingsDialog). */
export default function ItemSettingsDialog({
  item,
  groups,
  onClose,
  onChanged,
}: {
  item: SidebarItemRef | null;
  groups: ItemGroup[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [detail, setDetail] = useState("");
  const [groupId, setGroupId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setName(item.name);
    setDetail(item.detail || "");
    setGroupId(item.groupId || "");
  }, [item]);

  if (!item) return null;
  const kind = SIDEBAR_KINDS[item.kind];
  const hasDetail = item.kind === "sticker" || item.kind === "phrase";
  const valid = Boolean(name.trim()) && (!hasDetail || Boolean(detail.trim()));

  const done = () => {
    onChanged();
    onClose();
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!item || !valid) return;
    setSaving(true);
    try {
      await updateSidebarItem(item.kind, item.id, {
        name: name.trim(),
        group_id: groupId || null,
        ...(item.kind === "sticker" ? { content: detail.trim() } : {}),
        ...(item.kind === "phrase" ? { phrase: detail.trim() } : {}),
      });
      toast.success("Ayarlar kaydedildi");
      done();
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-card border-border text-foreground sm:max-w-md" data-testid="item-settings-dialog">
        <DialogHeader>
          <DialogTitle className="flex min-w-0 items-center gap-2 font-serif text-lg">
            {item.kind === "sticker" ? <span className="text-base leading-none">{item.detail}</span> : <Settings className="h-4 w-4 shrink-0 text-primary" />}
            <span className="truncate">
              {item.name} · {kind.one} ayarları
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            {item.archived ? "Bu öğe arşivde: kenar çubuğunda görünmez, notlardaki kullanımı sürer." : "Adını, grubunu ve arşiv durumunu buradan değiştir."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={save} className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <label htmlFor="item-settings-name" className="text-xs font-medium">
              {kind.nameLabel}
            </label>
            <Input id="item-settings-name" value={name} onChange={(e) => setName(e.target.value)} disabled={saving} data-testid="item-settings-name" />
          </div>

          {item.kind === "sticker" && (
            <div className="space-y-1.5">
              <label htmlFor="item-settings-detail" className="text-xs font-medium">
                Emoji veya simge
              </label>
              <Input id="item-settings-detail" value={detail} onChange={(e) => setDetail(e.target.value)} disabled={saving} className="w-24 text-center text-base" />
            </div>
          )}

          {item.kind === "phrase" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="item-settings-detail" className="font-medium">
                  Cümle
                </label>
                <span className="text-muted-foreground">
                  {detail.length}/{PHRASE_MAX}
                </span>
              </div>
              <textarea
                id="item-settings-detail"
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                maxLength={PHRASE_MAX}
                disabled={saving}
                className="h-20 w-full resize-none rounded-md border border-input bg-background p-2 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
          )}

          <GroupSelect kind={item.kind} groups={groups} value={groupId} onChange={setGroupId} disabled={saving} />

          <DialogFooter className="flex flex-col-reverse gap-2 border-t border-border/60 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <ItemFooterActions kind={item.kind} id={item.id} name={item.name} archived={Boolean(item.archived)} disabled={saving} onDone={done} />
            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving} className="h-8 text-xs">
                İptal
              </Button>
              <Button type="submit" size="sm" disabled={saving || !valid} className="h-8 text-xs" data-testid="item-settings-save">
                {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1.5 h-3.5 w-3.5" />}
                Kaydet
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
