import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Hash } from "lucide-react";
import PageShell, { Empty } from "@/components/PageShell";
import TagCollectionPanel from "@/components/journal/TagCollectionPanel";
import api from "@/lib/api";
import { JOURNAL_CHANGED } from "@/lib/workspaceApi";
import { tagPath } from "@/lib/tagCollections";

interface CollectionTag {
  archived?: boolean;
  tag_id: string;
  name: string;
  color?: string | null;
  note_count?: number;
}

/**
 * Collections: tags of type "Koleksiyon". Each one gathers the notes that
 * carry the tag into a list; archived notes are hidden.
 */
export default function CollectionsPage() {
  const { tag } = useParams();
  const [tagList, setTagList] = useState<CollectionTag[] | null>(null);

  const loadList = useCallback(() => {
    api
      .get<CollectionTag[]>("/tags", { params: { tag_type: "collection", with_counts: "1" } })
      .then((r) => setTagList(Array.isArray(r.data) ? r.data.filter((t) => !t.archived) : []))
      .catch(() => setTagList([]));
  }, []);

  useEffect(() => {
    loadList();
    window.addEventListener(JOURNAL_CHANGED, loadList);
    return () => window.removeEventListener(JOURNAL_CHANGED, loadList);
  }, [loadList]);

  return (
    <PageShell title="Koleksiyonlar" subtitle="Koleksiyon türündeki etiketler ve onları taşıyan notlar" wide>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)]">
        <div className="min-w-0 space-y-2">
          {tagList === null ? (
            <div className="text-sm text-muted-foreground">Yükleniyor…</div>
          ) : tagList.length === 0 ? (
            <Empty>Etiket ayarlarından bir etiketin türünü “Koleksiyon” yapınca o etiketi taşıyan notlar burada listelenir.</Empty>
          ) : (
            <ul className="space-y-1.5" data-testid="tag-collection-index">
              {tagList.map((t) => (
                <li key={t.tag_id}>
                  <Link
                    to={tagPath({ name: t.name, tag_type: "collection" })}
                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
                      tag && tag.toLowerCase() === t.name.toLowerCase() ? "border-primary/40 bg-primary/5" : "border-border bg-card hover:border-primary/30"
                    }`}
                  >
                    <Hash className="w-4 h-4 shrink-0 text-teal-600" style={t.color ? { color: t.color } : undefined} />
                    <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{t.note_count ?? 0} not</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="min-w-0">{tag ? <TagCollectionPanel tag={tag} /> : <Empty>Soldan bir koleksiyon seç.</Empty>}</div>
      </div>
    </PageShell>
  );
}
