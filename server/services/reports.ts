// Reports: timelog entries (`#tag(45)` = 45 minutes on a timelog-typed tag)
// collected from the user's notes. Aggregation (day / month / quarter, by tag
// or by area) happens in the browser so filters react instantly.
import { and, eq } from "drizzle-orm";
import { db, notes, tags, areas } from "../../src/db/index";
import { blokToPlainText } from "../../src/lib/blokContent";
import { parseTagOccurrences, parseNumericTagValue } from "../../src/lib/tagValues";
import { ensurePersonalWorkspace, ALL_SPACES } from "./workspaces";

export interface TimelogEntry {
  note_id: string;
  title: string;
  /** YYYY-MM-DD of the note. */
  day: string;
  /** Timelog tag name (lowercase, no '#'). */
  tag: string;
  minutes: number;
  area_ids: string[];
  /** Every tag of the note, for filtering. */
  note_tags: string[];
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function timelogReport(
  userId: string,
  opts: { from?: string | null; to?: string | null; spaceId?: string | null }
) {
  const from = opts.from && DAY_RE.test(opts.from) ? opts.from : null;
  const to = opts.to && DAY_RE.test(opts.to) ? opts.to : null;

  const [tagRows, areaRows] = await Promise.all([
    db.select().from(tags).where(and(eq(tags.userId, userId), eq(tags.tagType, "timelog"))),
    db.select().from(areas).where(eq(areas.userId, userId)),
  ]);
  const timelogTags = new Map<string, (typeof tagRows)[number]>(tagRows.map((t: any) => [t.name.toLowerCase(), t]));

  const entries: TimelogEntry[] = [];
  if (timelogTags.size > 0) {
    const rows = await db
      .select({
        noteId: notes.noteId,
        title: notes.title,
        date: notes.date,
        content: notes.content,
        tags: notes.tags,
        areaIds: notes.areaIds,
        spaceId: notes.spaceId,
        isEncrypted: notes.isEncrypted,
      })
      .from(notes)
      .where(eq(notes.userId, userId));

    let defaultSpaceId: string | null = null;
    const scope = opts.spaceId && opts.spaceId !== ALL_SPACES ? opts.spaceId : null;
    if (scope) defaultSpaceId = (await ensurePersonalWorkspace(userId)).defaultSpaceId;

    for (const n of rows) {
      if (n.isEncrypted || !n.content) continue;
      if (scope && (n.spaceId || defaultSpaceId) !== scope) continue;
      const day = String(n.date || "").slice(0, 10);
      if (!DAY_RE.test(day)) continue;
      if ((from && day < from) || (to && day > to)) continue;
      const plain = blokToPlainText(n.content, { includeCode: false });
      for (const occ of parseTagOccurrences(plain)) {
        if (!timelogTags.has(occ.tag)) continue;
        const minutes = parseNumericTagValue(occ.rawValue);
        if (minutes === null || minutes <= 0) continue;
        entries.push({
          note_id: n.noteId,
          title: n.title || "",
          day,
          tag: occ.tag,
          minutes,
          area_ids: n.areaIds || [],
          note_tags: (n.tags || []).map((t: string) => t.toLowerCase()),
        });
      }
    }
  }

  entries.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return {
    timelog_tags: [...timelogTags.values()].map((t: any) => ({ tag_id: t.tagId, name: t.name, color: t.color || null, archived: Boolean(t.archived) })),
    areas: areaRows.map((a: any) => ({ area_id: a.areaId, name: a.name, parent_id: a.parentId || null, color: a.color || null })),
    entries,
  };
}
