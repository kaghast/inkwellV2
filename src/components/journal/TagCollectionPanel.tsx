import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Hash, Library, Loader2, Lock, Pin, Search } from "lucide-react";
import { Empty } from "@/components/PageShell";
import TypeIcon from "@/components/TypeIcon";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import api, { formatApiError } from "@/lib/api";
import { objectPath } from "@/lib/workspaceApi";
import { collectionNotes, type CollectionSort } from "@/lib/tagCollections";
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

/** The notes of a collection tag, as a list. Archived notes are hidden. */
export default function TagCollectionPanel({ tag }: { tag: string }) {
  const name = tag.replace(/^#/, "").toLowerCase();
  const { noteTypes } = useWorkspace();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<CollectionSort>("newest");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    setNotes(null);
    setError(null);
    setQuery("");
    api
      .get<Note[]>("/notes", { params: { tag: name } })
      .then((r) => alive && setNotes(Array.isArray(r.data) ? r.data : []))
      .catch((e) => alive && setError(formatApiError(e)));
    return () => {
      alive = false;
    };
  }, [name]);

  const all = useMemo(() => collectionNotes(notes || [], name), [notes, name]);
  const list = useMemo(() => collectionNotes(notes || [], name, { sort, query }), [notes, name, sort, query]);
  const archivedCount = (notes || []).filter((n) => n.archived).length;
  const typeOf = (id?: string | null) => noteTypes.find((t) => t.type_id === (id || "type_plain"));

  return (
    <section className="min-w-0 rounded-lg border border-border bg-card" data-testid="tag-collection">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="truncate font-semibold">#{name}</h2>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Library className="h-3 w-3 text-teal-600" /> Etiket koleksiyonu · {all.length} not
            {archivedCount > 0 && <span>· {archivedCount} arşivlenmiş not gizli</span>}
          </p>
        </div>
        <Link to={`/tag/${encodeURIComponent(name)}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
          <Hash className="h-3 w-3" /> Etiket akışı
        </Link>
      </div>

      <div className="space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Koleksiyonda ara…"
              className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-2 text-sm"
              data-testid="tag-collection-search"
            />
          </label>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as CollectionSort)}
            className="h-8 rounded-md border border-border bg-background px-2 text-sm"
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
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">{error}</div>
        ) : notes === null ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Yükleniyor…
          </div>
        ) : list.length === 0 ? (
          <Empty>{query ? "Aramaya uyan not yok." : `Bu koleksiyonda henüz not yok. Bir nota #${name} etiketini ekleyince burada listelenir.`}</Empty>
        ) : (
          <ul className="divide-y divide-border/60" data-testid="tag-collection-list">
            {list.map((n) => {
              const t = typeOf(n.note_type_id);
              const otherTags = (n.tags || []).filter((x) => x.toLowerCase() !== name);
              return (
                <li key={n.note_id}>
                  <Link to={objectPath(n)} className="flex items-start gap-3 rounded-md px-1 py-2 hover:bg-muted/50" data-testid="tag-collection-item">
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
      </div>
    </section>
  );
}
