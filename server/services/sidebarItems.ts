// Tags, people, places, emojis and phrases of the side bar: how many notes
// carry each, and which of them are archived (shown under Settings > Çalışma
// alanları). Archived items keep their notes; they only leave the side bar.
import { and, eq, or, like } from "drizzle-orm";
import { db } from "../../src/db";
import { notes, tags, people, locations, stickers, phrases } from "../../src/db/schema";
import { extractBlockLocationIds } from "../../src/lib/blokContent";
import { ensurePersonalWorkspace, type SpaceScope } from "./workspaces";

interface NoteRefs {
  noteId: string;
  locationId: string | null;
  spaceId: string | null;
  archived: boolean | null;
}

/** Places of each note: its own one and those attached to its blocks. */
async function notePlaces(userId: string, rows: NoteRefs[]): Promise<Map<string, Set<string>>> {
  const withBlocks: Array<{ noteId: string; content: string | null }> = await db
    .select({ noteId: notes.noteId, content: notes.content })
    .from(notes)
    .where(and(eq(notes.userId, userId), or(like(notes.content, "%inkwellLocationIds%"), like(notes.content, "%inkwellTokens%"))));
  const inBlocks = new Map(withBlocks.map((r) => [r.noteId, extractBlockLocationIds(r.content)]));
  return new Map(rows.map((n) => [n.noteId, new Set([...(n.locationId ? [n.locationId] : []), ...(inBlocks.get(n.noteId) || [])])]));
}

export interface ItemNoteCounts {
  /** By lower-case name. */
  tags: Record<string, number>;
  people: Record<string, number>;
  /** By location id. */
  locations: Record<string, number>;
}

/** Non-archived notes per tag, person and place, limited to one space when scoped. */
export async function itemNoteCounts(userId: string, scope: SpaceScope | null): Promise<ItemNoteCounts> {
  const all: Array<NoteRefs & { tags: string[] | null; people: string[] | null }> = await db
    .select({ noteId: notes.noteId, tags: notes.tags, people: notes.people, locationId: notes.locationId, spaceId: notes.spaceId, archived: notes.archived })
    .from(notes)
    .where(eq(notes.userId, userId));
  const rows = all.filter((n) => !n.archived && (!scope || (n.spaceId || scope.defaultSpaceId) === scope.spaceId));
  const places = await notePlaces(userId, rows);
  const out: ItemNoteCounts = { tags: {}, people: {}, locations: {} };
  const add = (to: Record<string, number>, keys: Iterable<string>) => {
    for (const k of new Set(keys)) to[k] = (to[k] || 0) + 1;
  };
  for (const n of rows) {
    add(out.tags, (n.tags || []).map((t) => String(t).toLowerCase()));
    add(out.people, (n.people || []).map((p) => String(p).toLowerCase()));
    add(out.locations, places.get(n.noteId) || []);
  }
  return out;
}

export interface ArchivedItem {
  kind: "tag" | "person" | "location" | "sticker" | "phrase";
  id: string;
  name: string;
  /** Emoji of a sticker, text of a phrase. */
  detail: string | null;
  space_id: string;
}

/**
 * Archived items with the space they belong to. Places have no space of their
 * own: they go to the space where most of their notes are.
 */
export async function archivedItems(userId: string): Promise<ArchivedItem[]> {
  const { defaultSpaceId } = await ensurePersonalWorkspace(userId);
  const [t, p, l, s, f] = await Promise.all([
    db.select().from(tags).where(and(eq(tags.userId, userId), eq(tags.archived, true))),
    db.select().from(people).where(and(eq(people.userId, userId), eq(people.archived, true))),
    db.select().from(locations).where(and(eq(locations.userId, userId), eq(locations.archived, true))),
    db.select().from(stickers).where(and(eq(stickers.userId, userId), eq(stickers.archived, true))),
    db.select().from(phrases).where(and(eq(phrases.userId, userId), eq(phrases.archived, true))),
  ]);

  const placeSpace = new Map<string, string>();
  if (l.length) {
    const rows: NoteRefs[] = await db
      .select({ noteId: notes.noteId, locationId: notes.locationId, spaceId: notes.spaceId, archived: notes.archived })
      .from(notes)
      .where(eq(notes.userId, userId));
    const places = await notePlaces(userId, rows);
    const uses = new Map<string, Map<string, number>>();
    for (const n of rows) {
      const space = n.spaceId || defaultSpaceId;
      for (const id of places.get(n.noteId) || []) {
        const m = uses.get(id) || new Map<string, number>();
        m.set(space, (m.get(space) || 0) + 1);
        uses.set(id, m);
      }
    }
    for (const [id, m] of uses) placeSpace.set(id, [...m].sort((a, b) => b[1] - a[1])[0][0]);
  }

  const out: ArchivedItem[] = [
    ...t.map((x: typeof tags.$inferSelect) => ({ kind: "tag" as const, id: x.tagId, name: x.name, detail: null, space_id: x.spaceId || defaultSpaceId })),
    ...p.map((x: typeof people.$inferSelect) => ({ kind: "person" as const, id: x.personId, name: x.name, detail: null, space_id: x.spaceId || defaultSpaceId })),
    ...l.map((x: typeof locations.$inferSelect) => ({ kind: "location" as const, id: x.locationId, name: x.name, detail: null, space_id: placeSpace.get(x.locationId) || defaultSpaceId })),
    ...s.map((x: typeof stickers.$inferSelect) => ({ kind: "sticker" as const, id: x.stickerId, name: x.name, detail: x.content, space_id: x.spaceId || defaultSpaceId })),
    ...f.map((x: typeof phrases.$inferSelect) => ({ kind: "phrase" as const, id: x.phraseId, name: x.name, detail: x.phrase, space_id: x.spaceId || defaultSpaceId })),
  ];
  return out;
}
