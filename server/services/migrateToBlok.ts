// One-time idempotent data migrations:
// 1. migrateMarkdownNotesToBlok: converts standard Markdown notes & versions into Blok JSON.
// 2. migrateVisualModesToBlokBlocks: converts legacy visual-mode notes (drawing, outline, mindmap)
//    into unified Blok JSON documents containing native drawing / outline / mindmap blocks.

import { eq } from "drizzle-orm";
import { db, notes, noteVersions } from "../../src/db/index";
import {
  convertLegacyModeContentToBlokDoc,
  isBlokContent,
  markdownToBlokData,
  serializeBlokContent,
} from "../../src/lib/blokContent";

const SPECIAL_CANVAS_MODES = new Set(["drawing", "outline", "mindmap"]);

function getSpecialCanvasMode(customFields: unknown): string | null {
  if (!customFields || typeof customFields !== "object") return null;
  const mode = (customFields as Record<string, unknown>).content_mode;
  return typeof mode === "string" && SPECIAL_CANVAS_MODES.has(mode) ? mode : null;
}

function stripLegacyContentMode(customFields: unknown): Record<string, any> {
  if (!customFields || typeof customFields !== "object") return {};
  const next = { ...(customFields as Record<string, any>) };
  delete next.content_mode;
  return next;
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
    if (!raw.trim() || isBlokContent(raw) || getSpecialCanvasMode(row.customFields)) {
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
    if (!raw.trim() || isBlokContent(raw) || getSpecialCanvasMode(ver.customFields)) {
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

/**
 * Converts legacy drawing / outline / mindmap notes & versions into unified
 * Blok JSON documents with native `drawing` / `outline` / `mindmap` blocks
 * and removes the legacy `content_mode` switch from `custom_fields`.
 */
export async function migrateVisualModesToBlokBlocks(): Promise<{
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
    const mode = getSpecialCanvasMode(row.customFields);
    const raw = row.content || "";
    const needsContentConvert = raw.trim().length > 0 && !isBlokContent(raw);
    if (!mode && !needsContentConvert) continue;

    try {
      const nextContent = needsContentConvert
        ? serializeBlokContent(convertLegacyModeContentToBlokDoc(raw, mode))
        : raw;
      const nextCustomFields = mode ? stripLegacyContentMode(row.customFields) : (row.customFields as any);
      await db
        .update(notes)
        .set({
          content: nextContent,
          customFields: nextCustomFields,
        })
        .where(eq(notes.noteId, row.noteId));
      migratedNotes++;
    } catch (err) {
      console.warn(`[Migration] Failed converting visual note ${row.noteId} to Blok block:`, err);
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
    const mode = getSpecialCanvasMode(ver.customFields);
    const raw = ver.content || "";
    const needsContentConvert = raw.trim().length > 0 && !isBlokContent(raw);
    if (!mode && !needsContentConvert) continue;

    try {
      const nextContent = needsContentConvert
        ? serializeBlokContent(convertLegacyModeContentToBlokDoc(raw, mode))
        : raw;
      const nextCustomFields = mode ? stripLegacyContentMode(ver.customFields) : (ver.customFields as any);
      await db
        .update(noteVersions)
        .set({
          content: nextContent,
          customFields: nextCustomFields,
        })
        .where(eq(noteVersions.versionId, ver.versionId));
      migratedVersions++;
    } catch (err) {
      console.warn(`[Migration] Failed converting visual note version ${ver.versionId} to Blok block:`, err);
    }
  }

  console.log(
    `[Migration] Visual modes -> Blok blocks completed: ${migratedNotes} notes, ${migratedVersions} versions migrated.`
  );
  return { migratedNotes, migratedVersions };
}
