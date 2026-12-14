import React, { useState } from "react";
import { Archive, ArchiveRestore, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatApiError } from "@/lib/api";
import { SIDEBAR_KINDS, deleteSidebarItem, updateSidebarItem, type SidebarItemKind } from "@/lib/sidebarItems";
import type { ItemGroup } from "@/types";

/** Group of an item ("Gruba taşı"); empty = no group. */
export function GroupSelect({
  kind,
  groups,
  value,
  onChange,
  disabled,
}: {
  kind: SidebarItemKind;
  groups: ItemGroup[];
  value: string;
  onChange: (groupId: string) => void;
  disabled?: boolean;
}) {
  const own = groups.filter((g) => g.type === SIDEBAR_KINDS[kind].path);
  return (
    <div className="space-y-1.5">
      <label htmlFor="item-settings-group" className="text-xs font-medium text-foreground">
        Gruba taşı
      </label>
      <select
        id="item-settings-group"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || own.length === 0}
        className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
        data-testid="item-settings-group"
      >
        <option value="">{own.length ? "Grupsuz" : "Henüz grup yok"}</option>
        {own.map((g) => (
          <option key={g.group_id} value={g.group_id}>
            {g.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Archive (or bring back) and delete, on the left of a settings dialog's footer. */
export function ItemFooterActions({
  kind,
  id,
  name,
  archived,
  disabled,
  onDone,
}: {
  kind: SidebarItemKind;
  id: string;
  name: string;
  archived: boolean;
  disabled?: boolean;
  /** The item was archived, brought back or deleted. */
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function run(work: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await work();
      toast.success(message);
      onDone();
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  if (confirming) {
    return (
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={busy || disabled}
          onClick={() => run(() => deleteSidebarItem(kind, id), `"${name}" silindi`)}
          data-testid="tag-settings-confirm-delete"
          className="h-8 text-xs"
        >
          {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Trash2 className="mr-1 h-3.5 w-3.5" />}
          Evet, sil
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(false)} className="h-8 text-xs">
          Vazgeç
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={busy || disabled}
        onClick={() =>
          run(
            () => updateSidebarItem(kind, id, { archived: !archived }),
            archived ? `"${name}" arşivden çıkarıldı` : `"${name}" arşivlendi. Ayarlar › Çalışma Alanları'nda bulabilirsin.`
          )
        }
        title={archived ? undefined : "Kenar çubuğundan kaldırır; notlardaki kullanımı değişmez"}
        data-testid="item-settings-archive"
        className="h-8 px-2 text-xs"
      >
        {archived ? <ArchiveRestore className="mr-1.5 h-3.5 w-3.5" /> : <Archive className="mr-1.5 h-3.5 w-3.5" />}
        {archived ? "Arşivden çıkar" : "Arşivle"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={busy || disabled}
        onClick={() => setConfirming(true)}
        data-testid="tag-settings-delete-btn"
        className="h-8 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
      >
        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
        Sil
      </Button>
    </div>
  );
}
