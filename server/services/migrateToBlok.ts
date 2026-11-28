// One-time idempotent data migration: converts existing Markdown notes and
// note_versions in PostgreSQL / PGlite into Blok JSON (`OutputData`).
//
// Dedicated visual-editor notes (`content_mode` in drawing / outline / mindmap)
// keep their specialized canvas/tree payloads untouched, while all standard
// Markdown notes (including embedded reminders, timeslots, drawings, mindmaps,
// checklists, tables, headings, images, and comments) are converted cleanly.

import { eq } from "drizzle-orm";
import { db, notes, noteVersions } from "../../src/db/index";
import { isBlokContent, markdownToBlokData, serializeBlokContent } from "../../src/lib/blokContent";

const SPECIAL_CANVAS_MODES = new Set(["drawing", "outline", "mindmap"]);

function isSpecialCanvasNote(customFields: unknown): boolean {
  if (!customFields || typeof customFields !== "object") return false;
  const mode = (customFields as Record<string, unknown>).content_mode;
  return typeof mode === "string" && SPECIAL_CANVAS_MODES.has(mode);
}

export async function migrateMarkdownNotesToBlok(): Promise<{
  migratedNotes: number;
  migratedVersions: number;
}> {
  let migratedNotes = 0;
  let migratedVersions = 0;

  const allNotes = await db
    .select({
      noteId: notes.noteId,
      content: notes.content,
      customFields: notes.customFields,
    })
    .from(notes);

  for (const row of allNotes) {
    const raw = row.content || "";
    if (!raw.trim() || isBlokContent(raw) || isSpecialCanvasNote(row.customFields)) {
      continue;
    }
    try {
      const doc = await markdownToBlokData(raw);
      const serialized = serializeBlokContent(doc);
      await db
        .update(notes)
        .set({ content: serialized })
        .where(eq(notes.noteId, row.noteId));
      migratedNotes++;
    } catch (err) {
      console.warn(`[Migration] Failed converting note ${row.noteId} to Blok JSON:`, err);
    }
  }

  const allVersions = await db
    .select({
      versionId: noteVersions.versionId,
      content: noteVersions.content,
      customFields: noteVersions.customFields,
    })
    .from(noteVersions);

  for (const ver of allVersions) {
    const raw = ver.content || "";
    if (!raw.trim() || isBlokContent(raw) || isSpecialCanvasNote(ver.customFields)) {
      continue;
    }
    try {
      const doc = await markdownToBlokData(raw);
      const serialized = serializeBlokContent(doc);
      await db
        .update(noteVersions)
        .set({ content: serialized })
        .where(eq(noteVersions.versionId, ver.versionId));
      migratedVersions++;
    } catch (err) {
      console.warn(`[Migration] Failed converting note version ${ver.versionId} to Blok JSON:`, err);
    }
  }

  console.log(
    `[Migration] Blok JSON conversion completed: ${migratedNotes} notes, ${migratedVersions} versions migrated.`
  );
  return { migratedNotes, migratedVersions };
}
