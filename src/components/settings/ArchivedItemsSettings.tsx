import React, { useEffect, useState } from "react";
import { ArchiveRestore, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatApiError } from "@/lib/api";
import { SIDEBAR_KINDS, fetchArchivedItems, updateSidebarItem, type ArchivedItem, type SidebarItemKind } from "@/lib/sidebarItems";
import type { Space } from "@/lib/workspaceApi";

const KINDS = Object.keys(SIDEBAR_KINDS) as SidebarItemKind[];
const PREFIX: Partial<Record<SidebarItemKind, string>> = { tag: "#", person: "@" };

/** Settings > Çalışma Alanları: archived tags, people, places, emojis and phrases under their space. */
export default function ArchivedItemsSettings({ spaces }: { spaces: Space[] }) {
  const [items, setItems] = useState<ArchivedItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    fetchArchivedItems()
      .then(setItems)
      .catch(() => setFailed(true));
  }, []);

  async function restore(item: ArchivedItem) {
    setBusyId(item.id);
    try {
      await updateSidebarItem(item.kind, item.id, { archived: false });
      setItems((list) => (list || []).filter((i) => i.id !== item.id));
      toast.success(`"${item.name}" arşivden çıkarıldı`);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  // A space the user can no longer see still has to show its items
  const known = new Set(spaces.map((s) => s.space_id));
  const sections = [
    ...spaces.map((s) => ({ id: s.space_id, name: s.name, color: s.color || "#6366f1", items: (items || []).filter((i) => i.space_id === s.space_id) })),
    { id: "other", name: "Diğer", color: "#64748b", items: (items || []).filter((i) => !known.has(i.space_id)) },
  ].filter((s) => s.items.length > 0);

  return (
    <section className="space-y-3 border-t border-border/60 pt-5" data-testid="archived-items">
      <div>
        <h3 className="text-sm font-semibold">Arşivlenen öğeler</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Kenar çubuğunda görünmezler; notlardaki kullanımları sürer ve nota eklerken aramada çıkarlar.
        </p>
      </div>

      {failed ? (
        <p className="text-xs text-destructive">Arşivlenen öğeler alınamadı.</p>
      ) : items === null ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : sections.length === 0 ? (
        <p className="text-xs text-muted-foreground">Arşivde öğe yok. Kenar çubuğunda bir öğenin ayarlarından arşivleyebilirsin.</p>
      ) : (
        sections.map((s) => (
          <div key={s.id} className="rounded-xl border border-border" data-testid={`archived-space-${s.id}`}>
            <div className="flex items-center gap-2 border-b border-border/60 px-4 py-2.5 text-sm font-medium">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="min-w-0 flex-1 truncate">{s.name}</span>
              <span className="text-xs font-normal text-muted-foreground">{s.items.length} öğe</span>
            </div>
            <div className="space-y-3 px-4 py-3">
              {KINDS.map((kind) => {
                const list = s.items.filter((i) => i.kind === kind).sort((a, b) => a.name.localeCompare(b.name, "tr"));
                if (!list.length) return null;
                return (
                  <div key={kind}>
                    <div className="mb-1 text-xs text-muted-foreground">{SIDEBAR_KINDS[kind].many}</div>
                    <ul>
                      {list.map((i) => (
                        <li key={i.id} className="flex items-center gap-2 text-sm" data-testid={`archived-item-${i.id}`}>
                          <span className="min-w-0 flex-1 truncate">
                            {kind === "sticker" && i.detail ? `${i.detail} ` : PREFIX[kind] || ""}
                            {i.name}
                            {kind === "phrase" && i.detail && <span className="text-muted-foreground"> · {i.detail}</span>}
                          </span>
                          <Button size="sm" variant="ghost" className="h-7 shrink-0 text-xs" disabled={busyId === i.id} onClick={() => restore(i)}>
                            <ArchiveRestore className="mr-1 h-3.5 w-3.5" /> Arşivden çıkar
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}
    </section>
  );
}
