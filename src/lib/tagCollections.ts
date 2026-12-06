// Collection tags: a tag of type "collection" gathers the notes that carry it
// into a list, shown in Defter > Koleksiyonlar (/journal/collections/tag/:name).
// Archived notes are left out of the list.

export interface CollectionNoteLike {
  note_id: string;
  title: string;
  date: string;
  tags: string[];
  archived?: boolean;
  pinned?: boolean;
  updated_at?: string;
}

export type CollectionSort = "newest" | "oldest" | "title";

/** Where a sidebar tag opens: the collection list for collection tags, the tag feed otherwise. */
export function tagPath(tag: { name: string; tag_type?: string | null }): string {
  const name = encodeURIComponent(tag.name);
  return tag.tag_type === "collection" ? `/journal/collections/tag/${name}` : `/tag/${name}`;
}

/**
 * The notes of a collection tag: carrying the tag (case-insensitive), not
 * archived, pinned first, then in the chosen order, optionally matching a query.
 */
export function collectionNotes<T extends CollectionNoteLike>(
  notes: T[],
  tag: string,
  opts: { sort?: CollectionSort; query?: string } = {}
): T[] {
  const want = tag.replace(/^#/, "").trim().toLowerCase();
  const q = (opts.query || "").trim().toLocaleLowerCase("tr");
  const sort = opts.sort || "newest";
  const out = notes.filter(
    (n) =>
      !n.archived &&
      (n.tags || []).some((t) => String(t).toLowerCase() === want) &&
      (!q || (n.title || "").toLocaleLowerCase("tr").includes(q))
  );
  out.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    if (sort === "title") return (a.title || "").localeCompare(b.title || "", "tr");
    const cmp = (a.date || "").localeCompare(b.date || "") || (a.updated_at || "").localeCompare(b.updated_at || "");
    return sort === "oldest" ? cmp : -cmp;
  });
  return out;
}
