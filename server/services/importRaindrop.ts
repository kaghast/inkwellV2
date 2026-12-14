// Imports a Raindrop.io backup as notes. Runs as a background job in this
// process (big backups take a while); the client polls its progress.
// Each bookmark becomes a "Yer İmi" note: title from the bookmark, the
// link shown as a bookmark card, note/excerpt/highlights, Raindrop tags as
// #tags, the created date as the note date. Folders can become areas.
import { and, eq, sql } from "drizzle-orm";
import { db, areas, notes } from "../../src/db/index";
import { genId } from "./notesCore";
import { createObject } from "./objects";
import { AccessError, itemSpaceFor } from "./workspaces";
import { BOOKMARK_TYPE_ID } from "../../src/lib/objectTypes";
import { raindropNoteContent, type RaindropBookmark } from "./raindrop";

export interface ImportOptions {
  folders_as_areas: boolean;
  skip_duplicates: boolean;
  space_id?: string | null;
}

export interface ImportJob {
  job_id: string;
  user_id: string;
  source: "raindrop";
  file_name: string;
  status: "running" | "done" | "failed";
  total: number;
  created: number;
  skipped: number;
  failed: number;
  areas_created: number;
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

const jobs = new Map<string, ImportJob>();
const MAX_JOBS_KEPT = 200;

export function getImportJob(userId: string, jobId: string): ImportJob {
  const j = jobs.get(jobId);
  if (!j || j.user_id !== userId) throw new AccessError(404, "İçe aktarma işi bulunamadı");
  return j;
}

/** One import at a time per user. */
function runningJobOf(userId: string): ImportJob | null {
  for (const j of jobs.values()) if (j.user_id === userId && j.status === "running") return j;
  return null;
}

/** URLs and Raindrop ids already in the user's notes (so a re-import adds only what is new). */
async function existingKeys(userId: string): Promise<{ urls: Set<string>; ids: Set<string> }> {
  const rows = (await db
    .select({ url: sql<string | null>`${notes.source}->>'url'`, rid: sql<string | null>`${notes.source}->>'raindrop_id'`, field: sql<string | null>`${notes.customFields}->>'url'` })
    .from(notes)
    .where(eq(notes.userId, userId))) as { url: string | null; rid: string | null; field: string | null }[];
  const urls = new Set<string>();
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.url) urls.add(normUrl(r.url));
    if (r.field) urls.add(normUrl(r.field));
    if (r.rid) ids.add(r.rid);
  }
  return { urls, ids };
}

export function normUrl(u: string): string {
  return u.trim().replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
}

/** Finds or creates the area path ["İş", "Okuma"], returning the deepest area's id. */
async function ensureAreaPath(userId: string, path: string[], spaceId: string | null, cache: Map<string, string>, job: ImportJob): Promise<string | null> {
  let parent: string | null = null;
  let key = "";
  for (const raw of path) {
    const name = raw.trim().slice(0, 120);
    if (!name) continue;
    key = `${key}/${name.toLocaleLowerCase("tr-TR")}`;
    const hit = cache.get(key);
    if (hit) {
      parent = hit;
      continue;
    }
    const siblings = (await db
      .select({ id: areas.areaId, name: areas.name, parentId: areas.parentId })
      .from(areas)
      .where(eq(areas.userId, userId))) as { id: string; name: string; parentId: string | null }[];
    const found = siblings.find((a) => (a.parentId || null) === parent && a.name.trim().toLocaleLowerCase("tr-TR") === name.toLocaleLowerCase("tr-TR"));
    let id: string;
    if (found) id = found.id;
    else {
      id = genId("area");
      await db.insert(areas).values({
        areaId: id,
        userId,
        spaceId,
        parentId: parent,
        name,
        description: "Raindrop klasöründen",
        orderIndex: siblings.filter((a) => (a.parentId || null) === parent).length,
      });
      job.areas_created++;
    }
    cache.set(key, id);
    parent = id;
  }
  return parent;
}

export function startRaindropImport(userId: string, fileName: string, items: RaindropBookmark[], opts: ImportOptions): ImportJob {
  const running = runningJobOf(userId);
  if (running) throw new AccessError(409, "Devam eden bir içe aktarma var; bitmesini bekle");
  const job: ImportJob = {
    job_id: genId("imp"),
    user_id: userId,
    source: "raindrop",
    file_name: fileName,
    status: "running",
    total: items.length,
    created: 0,
    skipped: 0,
    failed: 0,
    areas_created: 0,
    error: null,
    started_at: new Date().toISOString(),
    finished_at: null,
  };
  jobs.set(job.job_id, job);
  if (jobs.size > MAX_JOBS_KEPT) jobs.delete(jobs.keys().next().value as string);
  void runImport(job, items, opts);
  return job;
}

async function runImport(job: ImportJob, items: RaindropBookmark[], opts: ImportOptions) {
  const userId = job.user_id;
  try {
    const seen = opts.skip_duplicates ? await existingKeys(userId) : { urls: new Set<string>(), ids: new Set<string>() };
    const areaSpace = await itemSpaceFor(userId, opts.space_id);
    const areaCache = new Map<string, string>();
    for (const b of items) {
      const key = normUrl(b.url);
      if (opts.skip_duplicates && ((b.id && seen.ids.has(b.id)) || seen.urls.has(key))) {
        job.skipped++;
        continue;
      }
      try {
        const areaId = opts.folders_as_areas && b.folder.length ? await ensureAreaPath(userId, b.folder, areaSpace, areaCache, job) : null;
        let site: string | null = null;
        try {
          site = new URL(b.url).hostname.replace(/^www\./, "");
        } catch {
          site = null;
        }
        await createObject(userId, {
          title: (b.title || b.url).slice(0, 300),
          content: raindropNoteContent(b, b.favorite ? ["favori"] : []),
          note_type_id: BOOKMARK_TYPE_ID,
          custom_fields: { url: b.url, ...(site ? { site } : {}) },
          date: b.created || undefined,
          space_id: opts.space_id || null,
          area_ids: areaId ? [areaId] : [],
          source: {
            kind: "import",
            provider: "raindrop",
            url: b.url,
            raindrop_id: b.id,
            folder: b.folder.join(" / ") || null,
            cover: b.cover,
            file: job.file_name,
          },
          version_summary: "Raindrop yedeğinden içe aktarıldı (v1)",
        });
        job.created++;
        seen.urls.add(key);
        if (b.id) seen.ids.add(b.id);
      } catch (e) {
        // A full quota stops the import: every later note would fail the same way
        if (e instanceof AccessError && e.status === 402) {
          job.error = e.message;
          job.failed += items.length - (job.created + job.skipped + job.failed);
          break;
        }
        job.failed++;
      }
    }
    job.status = job.error && job.created === 0 ? "failed" : "done";
  } catch (e) {
    job.status = "failed";
    job.error = (e as Error).message || "İçe aktarma başarısız oldu";
  } finally {
    job.finished_at = new Date().toISOString();
  }
}

/** For tests: how many notes this user has from Raindrop. */
export async function raindropNoteCount(userId: string): Promise<number> {
  const r = (await db
    .select({ n: sql<number>`count(*)` })
    .from(notes)
    .where(and(eq(notes.userId, userId), sql`${notes.source}->>'provider' = 'raindrop'`))) as { n: number }[];
  return Number(r[0]?.n || 0);
}
