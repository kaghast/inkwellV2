// Tag-backed habit tracker & daily mood/energy.
// Habits live directly on the existing `tags` table (`tag_type = 'habit'`) — no separate table.
// Daily habit completion / numeric progress is aggregated from notes containing `#<tag>(<value>)`.
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db, tags, notes, habitLogs, dayRatings } from "../../src/db/index";
import { habitStreaks, monthDays } from "../../src/lib/journal";
import {
  appendPlainTextBlockToBlokContent,
  blokToPlainText,
  parseBlokContent,
  serializeBlokContent,
} from "../../src/lib/blokContent";
import {
  formatTagWithValue,
  normalizeTagCustomField,
  normalizeTagName,
  parseBooleanHabitValue,
  parseNumericTagValue,
  parseTagOccurrences,
  type TagCustomField,
} from "../../src/lib/tagValues";
import { extractTags, genId, generateSlugForNote } from "./notesCore";
import { AccessError, resolveTargetSpace } from "./workspaces";

const COLORS = ["#0d9488", "#d97706", "#7c3aed", "#db2777", "#2563eb", "#16a34a", "#dc2626", "#0891b2"];

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function ownedHabitTag(userId: string, habitId: string) {
  const r = (
    await db
      .select()
      .from(tags)
      .where(and(eq(tags.tagId, habitId), eq(tags.userId, userId), eq(tags.tagType, "habit")))
      .limit(1)
  )[0];
  if (!r) throw new AccessError(404, "Alışkanlık bulunamadı");
  return r;
}

/** Habits (typed tags) with done days & numeric values aggregated from notes, streaks, and mood/energy. */
export async function habitMonth(userId: string, month: string, today: string, includeArchived = false) {
  const list = await db
    .select()
    .from(tags)
    .where(
      includeArchived
        ? and(eq(tags.userId, userId), eq(tags.tagType, "habit"))
        : and(eq(tags.userId, userId), eq(tags.tagType, "habit"), eq(tags.archived, false))
    )
    .orderBy(asc(tags.createdAt), asc(tags.name));

  const habitByName = new Map<string, (typeof list)[number]>();
  for (const h of list) {
    habitByName.set(h.name.toLowerCase(), h);
  }

  // Track per-habit per-day state from notes:
  // - boolean habits: true/false (latest occurrence on a day wins)
  // - numeric habits: sum of numeric values logged on that day
  const boolDayState = new Map<string, Map<string, boolean>>();
  const numDayValues = new Map<string, Map<string, number>>();

  if (list.length > 0) {
    const userNotes = await db
      .select({
        date: notes.date,
        content: notes.content,
        isEncrypted: notes.isEncrypted,
      })
      .from(notes)
      .where(eq(notes.userId, userId))
      .orderBy(asc(notes.createdAt));

    for (const n of userNotes) {
      if (n.isEncrypted || !n.content) continue;
      const day = String(n.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      const plain = blokToPlainText(n.content, { includeCode: false });
      const occs = parseTagOccurrences(plain);
      for (const occ of occs) {
        const habit = habitByName.get(occ.tag);
        if (!habit) continue;
        const cf = normalizeTagCustomField("habit", habit.customField);
        if (cf?.valueType === "number") {
          const val = parseNumericTagValue(occ.rawValue);
          if (val !== null) {
            let m = numDayValues.get(habit.tagId);
            if (!m) {
              m = new Map();
              numDayValues.set(habit.tagId, m);
            }
            m.set(day, Math.round(((m.get(day) || 0) + val) * 100) / 100);
          }
        } else {
          const parsedBool = parseBooleanHabitValue(occ.rawValue);
          if (parsedBool !== null) {
            let m = boolDayState.get(habit.tagId);
            if (!m) {
              m = new Map();
              boolDayState.set(habit.tagId, m);
            }
            m.set(day, parsedBool);
          }
        }
      }
    }

    // Merge legacy habit_logs rows (for pre-migration history only; never overrides explicit note entry)
    const ids = list.map((h) => h.tagId);
    try {
      const legacyLogs = await db
        .select({ habitId: habitLogs.habitId, day: habitLogs.day })
        .from(habitLogs)
        .where(and(eq(habitLogs.userId, userId), inArray(habitLogs.habitId, ids)));
      for (const l of legacyLogs) {
        const h = list.find((x) => x.tagId === l.habitId);
        if (!h) continue;
        const cf = normalizeTagCustomField("habit", h.customField);
        if (cf?.valueType === "number") {
          let m = numDayValues.get(h.tagId);
          if (!m) {
            m = new Map();
            numDayValues.set(h.tagId, m);
          }
          if (!m.has(l.day)) m.set(l.day, 1);
        } else {
          let m = boolDayState.get(h.tagId);
          if (!m) {
            m = new Map();
            boolDayState.set(h.tagId, m);
          }
          if (!m.has(l.day)) m.set(l.day, true);
        }
      }
    } catch {
      // Legacy habit_logs table may not have rows or constraints
    }
  }

  const days = monthDays(month);
  const ratings = await db
    .select()
    .from(dayRatings)
    .where(and(eq(dayRatings.userId, userId), gte(dayRatings.day, days[0]), lte(dayRatings.day, days[days.length - 1])));

  return {
    month,
    days,
    habits: list.map((h) => {
      const cf = normalizeTagCustomField("habit", h.customField);
      const isNum = cf?.valueType === "number";
      const allDoneDays: string[] = [];
      const monthDayValues: Record<string, number> = {};
      let monthTotal = 0;

      if (isNum) {
        const m = numDayValues.get(h.tagId);
        if (m) {
          for (const [d, v] of m.entries()) {
            if (v > 0) allDoneDays.push(d);
            if (d.startsWith(month) && v > 0) {
              monthDayValues[d] = v;
              monthTotal += v;
            }
          }
        }
      } else {
        const m = boolDayState.get(h.tagId);
        if (m) {
          for (const [d, done] of m.entries()) {
            if (done) allDoneDays.push(d);
          }
        }
      }

      const inMonth = allDoneDays.filter((d) => d.startsWith(month)).sort();
      return {
        habit_id: h.tagId,
        tag_id: h.tagId,
        name: h.name,
        color: h.color || COLORS[0],
        archived: Boolean(h.archived),
        custom_field: cf,
        done_days: inMonth,
        day_values: monthDayValues,
        month_count: inMonth.length,
        month_total: Math.round(monthTotal * 100) / 100,
        ...habitStreaks(allDoneDays, today),
      };
    }),
    ratings: (ratings as any[]).map((r) => ({ day: r.day, mood: r.mood, energy: r.energy })),
  };
}

export async function createHabit(
  userId: string,
  input: { name: string; color?: string | null; custom_field?: TagCustomField | null }
) {
  const name = normalizeTagName(input.name);
  if (!name) throw new AccessError(400, "Alışkanlık adı gerekli");
  const existingHabits = await db
    .select({ id: tags.tagId })
    .from(tags)
    .where(and(eq(tags.userId, userId), eq(tags.tagType, "habit")));
  if (existingHabits.length >= 30) throw new AccessError(400, "En fazla 30 alışkanlık takip edilebilir");

  const customField = normalizeTagCustomField("habit", input.custom_field);
  const color = input.color || COLORS[existingHabits.length % COLORS.length];

  // If a tag with the same name already exists, promote it to a habit tag instead of duplicating
  const existingTag = (
    await db.select().from(tags).where(and(eq(tags.userId, userId), eq(tags.name, name))).limit(1)
  )[0];
  if (existingTag) {
    await db
      .update(tags)
      .set({ tagType: "habit", customField, color: existingTag.color || color, archived: false })
      .where(and(eq(tags.tagId, existingTag.tagId), eq(tags.userId, userId)));
    return { habit_id: existingTag.tagId, tag_id: existingTag.tagId, name: existingTag.name, custom_field: customField };
  }

  const tagId = genId("tag");
  await db.insert(tags).values({
    tagId,
    userId,
    name,
    tagType: "habit",
    customField,
    color,
    archived: false,
  });
  return { habit_id: tagId, tag_id: tagId, name, custom_field: customField };
}

export async function updateHabit(
  userId: string,
  habitId: string,
  input: {
    name?: string;
    color?: string | null;
    archived?: boolean;
    position?: number;
    custom_field?: TagCustomField | null;
  }
) {
  const cur = await ownedHabitTag(userId, habitId);
  const values: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const clean = normalizeTagName(input.name);
    if (!clean) throw new AccessError(400, "Alışkanlık adı gerekli");
    if (clean !== cur.name) {
      const conflict = await db
        .select({ id: tags.tagId })
        .from(tags)
        .where(and(eq(tags.userId, userId), eq(tags.name, clean)))
        .limit(1);
      if (conflict.length > 0) throw new AccessError(400, "Bu isimde bir etiket zaten var");
      values.name = clean;
    }
  }
  if (input.color !== undefined) values.color = input.color;
  if (input.archived !== undefined) values.archived = input.archived;
  if (input.custom_field !== undefined) {
    values.customField = normalizeTagCustomField("habit", input.custom_field);
  }
  if (Object.keys(values).length) {
    await db.update(tags).set(values).where(and(eq(tags.tagId, habitId), eq(tags.userId, userId)));
  }
  return { habit_id: habitId, ...values };
}

/** Deletes the habit tag (and any legacy log rows). */
export async function deleteHabit(userId: string, habitId: string) {
  await ownedHabitTag(userId, habitId);
  try {
    await db.delete(habitLogs).where(and(eq(habitLogs.habitId, habitId), eq(habitLogs.userId, userId)));
  } catch {
    // ignore if no legacy rows
  }
  await db.delete(tags).where(and(eq(tags.tagId, habitId), eq(tags.userId, userId)));
  return { deleted: true };
}

/** Replace or strip `#tagName(...)` inside a note's Blok JSON or Markdown content. */
function replaceHabitTagInContent(content: string, tagName: string, replacement: string | null): { next: string; changed: boolean } {
  const tokenRe = new RegExp(`(?<!\\S)#${escapeRe(tagName)}(?:\\([^()\\n]*\\))?(?=$|[\\s.,;:!?\\]})"'])`, "giu");
  const doc = parseBlokContent(content);
  if (doc) {
    let changed = false;
    const nextBlocks = doc.blocks
      .map((block) => {
        const d: any = block.data || {};
        if (typeof d.text === "string" && tokenRe.test(d.text)) {
          tokenRe.lastIndex = 0;
          changed = true;
          const updated =
            replacement !== null
              ? d.text.replace(tokenRe, replacement)
              : d.text.replace(tokenRe, "").replace(/\s{2,}/g, " ").trim();
          return { ...block, data: { ...d, text: updated } };
        }
        if (Array.isArray(d.inkwellTokens)) {
          const filtered = d.inkwellTokens.filter((tok: any) => {
            if (tok?.type !== "tag") return true;
            const tokName = String(tok.label || tok.text || "").replace(/^#/, "").split("(")[0].toLowerCase();
            if (tokName === tagName.toLowerCase()) {
              changed = true;
              return false;
            }
            return true;
          });
          if (filtered.length !== d.inkwellTokens.length) {
            if (replacement !== null) {
              filtered.push({ type: "tag", label: tagName, text: replacement });
            }
            return { ...block, data: { ...d, inkwellTokens: filtered } };
          }
        }
        return block;
      })
      .filter((block) => {
        // Drop completely empty paragraph blocks left behind when removing a standalone habit tag
        if (block.type === "paragraph" && typeof (block.data as any)?.text === "string") {
          const hasTokens = Array.isArray((block.data as any)?.inkwellTokens) && (block.data as any).inkwellTokens.length > 0;
          return (block.data as any).text.trim().length > 0 || hasTokens;
        }
        return true;
      });
    if (!changed) return { next: content, changed: false };
    return { next: serializeBlokContent({ ...doc, blocks: nextBlocks }), changed: true };
  }

  if (!tokenRe.test(content)) return { next: content, changed: false };
  tokenRe.lastIndex = 0;
  const next =
    replacement !== null
      ? content.replace(tokenRe, replacement)
      : content.replace(tokenRe, "").replace(/[ \t]{2,}/g, " ").trim();
  return { next, changed: true };
}

/**
 * Toggle or log a habit for a specific day by updating/creating that day's note with
 * `#<tag>(true)` / `#<tag>(<value>)`, keeping habits 100% unified with notes.
 */
export async function setHabitDay(
  userId: string,
  habitId: string,
  day: string,
  done: boolean,
  value?: number | null
) {
  const habit = await ownedHabitTag(userId, habitId);
  const cf = normalizeTagCustomField("habit", habit.customField);
  const isNum = cf?.valueType === "number";

  // Clear any legacy habit_logs entry for this day so note state is authoritative
  try {
    await db
      .delete(habitLogs)
      .where(and(eq(habitLogs.habitId, habitId), eq(habitLogs.userId, userId), eq(habitLogs.day, day)));
  } catch {
    // ignore
  }

  const userNotes = await db.select().from(notes).where(eq(notes.userId, userId));
  const dayNotes = userNotes.filter((n) => !n.isEncrypted && String(n.date || "").slice(0, 10) === day);

  if (!done) {
    // Remove all occurrences of #habit(...) from notes on `day`
    for (const n of dayNotes) {
      const { next, changed } = replaceHabitTagInContent(n.content || "", habit.name, null);
      if (changed) {
        const nextTags = extractTags(next);
        await db
          .update(notes)
          .set({ content: next, tags: nextTags, updatedAt: new Date() })
          .where(and(eq(notes.noteId, n.noteId), eq(notes.userId, userId)));
      }
    }
    return { habit_id: habitId, day, done: false };
  }

  const canonicalValue = isNum ? String(typeof value === "number" && value > 0 ? value : 1) : "true";
  const token = formatTagWithValue(habit.name, canonicalValue);

  // If a note on `day` already mentions this habit tag, update its value in place (idempotent!)
  for (const n of dayNotes) {
    const { next, changed } = replaceHabitTagInContent(n.content || "", habit.name, token);
    if (changed) {
      const nextTags = Array.from(new Set([...extractTags(next), habit.name]));
      await db
        .update(notes)
        .set({ content: next, tags: nextTags, updatedAt: new Date() })
        .where(and(eq(notes.noteId, n.noteId), eq(notes.userId, userId)));
      return { habit_id: habitId, day, done: true, value: canonicalValue };
    }
  }

  // Otherwise append a plain-text block to the day's daily note (or first note on that day), creating daily note if none exists
  const targetNote = dayNotes.find((n) => n.noteTypeId === "type_daily") || dayNotes[0];
  if (targetNote) {
    const nextContent = appendPlainTextBlockToBlokContent(targetNote.content || "", token);
    const nextTags = Array.from(new Set([...extractTags(nextContent), habit.name]));
    await db
      .update(notes)
      .set({ content: nextContent, tags: nextTags, updatedAt: new Date() })
      .where(and(eq(notes.noteId, targetNote.noteId), eq(notes.userId, userId)));
    return { habit_id: habitId, day, done: true, value: canonicalValue };
  }

  // Create a daily note for `day` with the habit block
  const { workspaceId, spaceId } = await resolveTargetSpace(userId);
  const noteId = genId("note");
  const title = `Günlük not · ${day}`;
  const content = appendPlainTextBlockToBlokContent("", token);
  const slug = generateSlugForNote(title, day, noteId);
  await db.insert(notes).values({
    noteId,
    userId,
    workspaceId,
    spaceId,
    slug,
    title,
    content,
    date: `${day}T09:00:00`,
    tags: [habit.name],
    people: [],
    noteTypeId: "type_daily",
    customFields: {},
    areaIds: [],
    period: "day",
  });

  return { habit_id: habitId, day, done: true, value: canonicalValue };
}

/** Mood/energy for a day; null clears a value. */
export async function setDayRating(userId: string, day: string, input: { mood?: number | null; energy?: number | null }) {
  const cur = (await db.select().from(dayRatings).where(and(eq(dayRatings.userId, userId), eq(dayRatings.day, day))).limit(1))[0] as any;
  const mood = input.mood !== undefined ? input.mood : cur?.mood ?? null;
  const energy = input.energy !== undefined ? input.energy : cur?.energy ?? null;
  if (cur) await db.update(dayRatings).set({ mood, energy, updatedAt: new Date() }).where(and(eq(dayRatings.userId, userId), eq(dayRatings.day, day)));
  else await db.insert(dayRatings).values({ userId, day, mood, energy });
  return { day, mood, energy };
}

export async function dayRatingsBetween(userId: string, from: string, to: string) {
  return (await db
    .select()
    .from(dayRatings)
    .where(and(eq(dayRatings.userId, userId), gte(dayRatings.day, from), lte(dayRatings.day, to)))) as Array<{ day: string; mood: number | null; energy: number | null }>;
}
