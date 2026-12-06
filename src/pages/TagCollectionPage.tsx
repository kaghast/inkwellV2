import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Hash, Library, Loader2, Lock, Pin, Search } from "lucide-react";
import PageShell, { Empty } from "@/components/PageShell";
import TypeIcon from "@/components/TypeIcon";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import api, { formatApiError } from "@/lib/api";
import { objectPath } from "@/lib/workspaceApi";
import { collectionNotes, tagPath, type CollectionSort } from "@/lib/tagCollections";
import type { Note } from "@/types";

const SORTS: Array<{ key: CollectionSort; label: string }> = [
  { key: "newest", label: "Yeniden eskiye" },
  { key: "oldest", label: "Eskiden yeniye" },
  { key: "title", label: "Başlığa göre" },
];

function formatDay(date: string): string {
  const d = new Date(`${String(date).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });
}

/** Notes linked to a collection tag, as a list. Archived notes are hidden. */
export default function TagCollectionPage() {
  const { name = "" } = useParams();
  const tag = decodeURIComponent(name).replace(/^#/, "").toLowerCase();
  const { noteTypes } = useWorkspace();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<CollectionSort>("newest");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    setNotes(null);
    setError(null);
    api
      .get<Note[]>("/notes", { params: { tag } })
      .then((r) => alive && setNotes(Array.isArray(r.data) ? r.data : []))
      .catch((e) => alive && setError(formatApiError(e)));
    return () => {
      alive = false;
    };
  }, [tag]);

  const all = useMemo(() => collectionNotes(notes || [], tag), [notes, tag]);
  const list = useMemo(() => collectionNotes(notes || [], tag, { sort, query }), [notes, tag, sort, query]);
  const archivedCount = (notes || []).filter((n) => n.archived).length;
  const typeOf = (id?: string | null) => noteTypes.find((t) => t.type_id === (id || "type_plain"));

  return (
    <PageShell
      title={`#${tag}`}
      subtitle={
        <span className="inline-flex items-center gap-1.5">
          <Library className="h-3.5 w-3.5 text-teal-600" /> Koleksiyon · {all.length} not
          {archivedCount > 0 && <span className="text-muted-foreground/80">· {archivedCount} arşivlenmiş not gizli</span>}
        </span>
      }
      actions={
        <Link to={tagPath({ name: tag })} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <Hash className="h-3.5 w-3.5" /> Etiket akışı
        </Link>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Koleksiyonda ara…"
            className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-2 text-sm"
            data-testid="tag-collection-search"
          />
        </label>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as CollectionSort)}
          className="h-9 rounded-md border border-border bg-background px-2 text-sm"
          aria-label="Sıralama"
          data-testid="tag-collection-sort"
        >
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">{error}</div>
      ) : notes === null ? (
        <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Yükleniyor…
        </div>
      ) : list.length === 0 ? (
        <Empty>
          {query ? "Aramaya uyan not yok." : `Bu koleksiyonda henüz not yok. Bir nota #${tag} etiketini ekleyince burada listelenir.`}
        </Empty>
      ) : (
        <ul className="divide-y divide-border/60 rounded-lg border border-border bg-card" data-testid="tag-collection-list">
          {list.map((n) => {
            const t = typeOf(n.note_type_id);
            const otherTags = (n.tags || []).filter((x) => x.toLowerCase() !== tag);
            return (
              <li key={n.note_id}>
                <Link to={objectPath(n)} className="flex items-start gap-3 px-3 py-2.5 hover:bg-muted/50" data-testid="tag-collection-item">
                  <TypeIcon icon={t?.icon} color={t?.color} className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{n.title || "Adsız"}</span>
                      {n.pinned && <Pin className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="Sabitlenmiş" />}
                      {n.is_encrypted && <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="Kilitli" />}
                    </span>
                    {otherTags.length > 0 && (
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{otherTags.map((x) => `#${x}`).join(" ")}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-right text-[11px] text-muted-foreground">
                    <span className="block">{formatDay(n.date)}</span>
                    {t && t.type_id !== "type_plain" && <span className="block">{t.name}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </PageShell>
  );
}
