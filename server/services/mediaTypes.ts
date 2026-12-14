// One-time: existing bookmark and picture notes get their fixed types.
import { eq, isNull, or, sql, and } from "drizzle-orm";
import { db, notes } from "../../src/db/index";
import { BOOKMARK_TYPE_ID, PLAIN_TYPE_ID } from "../../src/lib/objectTypes";
import { mediaTypeOf } from "../../src/lib/mediaNotes";

/** Only plain notes and Raindrop imports change; a type the user chose is kept. Dates and versions stay as they are. */
export async function assignMediaTypes(): Promise<{ notes: number }> {
  const raindrop = sql`(${notes.noteTypeId} = 'type_article' AND ${notes.source}->>'provider' = 'raindrop')`;
  const rows = await db
    .select({ noteId: notes.noteId, content: notes.content, typeId: notes.noteTypeId })
    .from(notes)
    .where(and(eq(notes.isEncrypted, false), or(isNull(notes.noteTypeId), eq(notes.noteTypeId, PLAIN_TYPE_ID), raindrop)));
  let changed = 0;
  for (const r of rows as any[]) {
    const next = r.typeId === "type_article" ? BOOKMARK_TYPE_ID : mediaTypeOf(r.content);
    if (!next) continue;
    await db.update(notes).set({ noteTypeId: next }).where(eq(notes.noteId, r.noteId));
    changed++;
  }
  return { notes: changed };
}
