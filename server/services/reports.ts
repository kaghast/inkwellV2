// Reports: timelog entries, one per note of the built-in "Timelog" note type.
// A timelog note's created_at / updated_at are the start / end of the logged
// time; the duration is the gap. Notes of users' own types named "Timelog" are
// not counted. Aggregation (day / month / quarter, by tag or by area) happens
// in the browser so filters react instantly.
import { and, eq, inArray } from "drizzle-orm";
import { db, notes, areas, tags, noteTypes } from "../../src/db/index";
import { blokToPlainText } from "../../src/lib/blokContent";
import { parseNumericTagValue, parseTagOccurrences } from "../../src/lib/tagValues";
import { LEGACY_COLLECTION_TYPE_ID, PLAIN_TYPE_ID, TIMELOG_DURATION_FIELD, TIMELOG_TYPE_ID } from "../../src/lib/objectTypes";
import { timelogSpanMinutes } from "../../src/lib/timelogReport";
import { ensurePersonalWorkspace, ALL_SPACES } from "./workspaces";

export interface TimelogEntry {
  note_id: string;
  title: string;
  /** Start (created_at) and end (updated_at), ISO. */
  start: string;
  end: string;
  /** YYYY-MM-DD of the start in UTC; the browser regroups by its local day. */
  day: string;
  minutes: number;
  area_ids: string[];
  /** The note's tags (lowercase, no '#'). */
  tags: string[];
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export async function timelogReport(
  userId: string,
  opts: { from?: string | null; to?: string | null; spaceId?: string | null }
) {
  // One day of slack each side: the browser keeps entries by its own local day
  const from = opts.from && DAY_RE.test(opts.from) ? shiftDay(opts.from, -1) : null;
  const to = opts.to && DAY_RE.test(opts.to) ? shiftDay(opts.to, 1) : null;

  const [rows, areaRows] = await Promise.all([
    db
      .select({
        noteId: notes.noteId,
        title: notes.title,
        tags: notes.tags,
        areaIds: notes.areaIds,
        spaceId: notes.spaceId,
        createdAt: notes.createdAt,
        updatedAt: notes.updatedAt,
      })
      .from(notes)
      .where(and(eq(notes.userId, userId), eq(notes.noteTypeId, TIMELOG_TYPE_ID))),
    db.select().from(areas).where(eq(areas.userId, userId)),
  ]);

  const scope = opts.spaceId && opts.spaceId !== ALL_SPACES ? opts.spaceId : null;
  const defaultSpaceId = scope ? (await ensurePersonalWorkspace(userId)).defaultSpaceId : null;

  let timelogNotes = 0;
  const entries: TimelogEntry[] = [];
  for (const n of rows) {
    if (scope && (n.spaceId || defaultSpaceId) !== scope) continue;
    timelogNotes += 1;
    const start = n.createdAt.toISOString();
    const end = n.updatedAt.toISOString();
    const day = start.slice(0, 10);
    if ((from && day < from) || (to && day > to)) continue;
    const minutes = timelogSpanMinutes(start, end);
    if (minutes <= 0) continue;
    entries.push({
      note_id: n.noteId,
      title: n.title || "",
      start,
      end,
      day,
      minutes,
      area_ids: n.areaIds || [],
      tags: [...new Set<string>((n.tags || []).map((t: string) => t.toLowerCase()))],
    });
  }

  entries.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  return {
    /** Timelog notes in the space, whatever their date (drives the setup hint). */
    timelog_notes: timelogNotes,
    areas: areaRows.map((a: any) => ({ area_id: a.areaId, name: a.name, parent_id: a.parentId || null, color: a.color || null })),
    entries,
  };
}

/**
 * One-off: time used to be logged with "timelog"-typed tags (`#kodlama(45)`).
 * Timelog is now a note type, so notes that logged minutes that way become
 * Timelog notes (duration = the sum of their logged minutes) and the tags
 * become plain tags. Notes that already have another type keep it.
 */
export async function migrateTimelogTagsToNotes(): Promise<{ notes: number; skipped: number; tags: number }> {
  const timelogTags = await db.select({ userId: tags.userId, name: tags.name }).from(tags).where(eq(tags.tagType, "timelog"));
  const byUser = new Map<string, Set<string>>();
  for (const t of timelogTags) {
    if (!t.userId) continue;
    let set = byUser.get(t.userId);
    if (!set) byUser.set(t.userId, (set = new Set()));
    set.add(String(t.name).toLowerCase());
  }

  let converted = 0;
  let skipped = 0;
  for (const [userId, names] of byUser) {
    const rows = await db
      .select({ noteId: notes.noteId, content: notes.content, noteTypeId: notes.noteTypeId, customFields: notes.customFields, isEncrypted: notes.isEncrypted })
      .from(notes)
      .where(eq(notes.userId, userId));
    for (const n of rows) {
      if (n.isEncrypted || !n.content) continue;
      let minutes = 0;
      for (const occ of parseTagOccurrences(blokToPlainText(n.content, { includeCode: false }))) {
        if (!names.has(occ.tag)) continue;
        const m = parseNumericTagValue(occ.rawValue);
        if (m !== null && m > 0) minutes += m;
      }
      if (minutes <= 0) continue;
      if (n.noteTypeId && n.noteTypeId !== PLAIN_TYPE_ID && n.noteTypeId !== TIMELOG_TYPE_ID) {
        skipped += 1;
        continue;
      }
      await db
        .update(notes)
        .set({ noteTypeId: TIMELOG_TYPE_ID, customFields: { ...(n.customFields || {}), [TIMELOG_DURATION_FIELD]: Math.round(minutes * 100) / 100 } })
        .where(eq(notes.noteId, n.noteId));
      converted += 1;
    }
  }
  await db.update(tags).set({ tagType: "plain" }).where(eq(tags.tagType, "timelog"));
  return { notes: converted, skipped, tags: timelogTags.length };
}

/** Note date ("YYYY-MM-DD" or "YYYY-MM-DDTHH:mm") as a start time; a bare day starts at 09:00. */
function noteDateStart(date: string | null | undefined): Date | null {
  const s = String(date || "").trim();
  if (!s) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T09:00:00Z` : /Z|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * One-off: Timelog notes stored their minutes in a "duration" field. The
 * duration is now created_at → updated_at, so each such note starts at its
 * note date and ends that many minutes later; the field is dropped.
 */
export async function migrateTimelogDurationsToDates(): Promise<{ notes: number }> {
  const rows = await db
    .select({ noteId: notes.noteId, date: notes.date, createdAt: notes.createdAt, customFields: notes.customFields })
    .from(notes)
    .where(eq(notes.noteTypeId, TIMELOG_TYPE_ID));
  let changed = 0;
  for (const n of rows) {
    const cf = { ...((n.customFields as Record<string, any>) || {}) };
    if (!(TIMELOG_DURATION_FIELD in cf)) continue;
    const raw = cf[TIMELOG_DURATION_FIELD];
    delete cf[TIMELOG_DURATION_FIELD];
    const minutes = typeof raw === "number" ? raw : parseNumericTagValue(String(raw ?? ""));
    const start = noteDateStart(n.date) || n.createdAt;
    const set: Record<string, any> = { customFields: cf };
    if (minutes !== null && minutes > 0) {
      set.createdAt = start;
      set.updatedAt = new Date(start.getTime() + Math.round(minutes * 60000));
    }
    await db.update(notes).set(set).where(eq(notes.noteId, n.noteId));
    changed += 1;
  }
  return { notes: changed };
}

/**
 * One-off: the "Koleksiyon" list note type is retired (collections are
 * collection-type tags now). Its notes become plain notes; content is kept.
 */
export async function retireCollectionNoteType(): Promise<{ notes: number }> {
  const rows = await db.select({ noteId: notes.noteId }).from(notes).where(eq(notes.noteTypeId, LEGACY_COLLECTION_TYPE_ID));
  if (rows.length > 0) {
    await db.update(notes).set({ noteTypeId: null }).where(inArray(notes.noteId, rows.map((r: any) => r.noteId)));
  }
  await db.delete(noteTypes).where(eq(noteTypes.typeId, LEGACY_COLLECTION_TYPE_ID));
  return { notes: rows.length };
}
