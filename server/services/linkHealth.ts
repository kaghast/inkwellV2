// Looks for dead links in notes. Every link is visited now and then in the
// background; lists show a "dead link" mark for the ones that are gone.
//
// Gone at once: the page answers 404/410, or its domain does not exist.
// Gone after three failed visits hours apart: no answer, or a server error.
// Everything else counts as alive: a site that turns robots away (401, 403,
// 429…) still opens in a browser.
import dns from "node:dns/promises";
import axios from "axios";
import { and, asc, eq, gt, inArray, like, lt, lte } from "drizzle-orm";
import { db, linkChecks, notes } from "../../src/db/index";
import { HOUR, classifyLink, nextState, type LinkResult } from "../lib/linkVerdict";
import { linkKey, noteLinks } from "../../src/lib/noteLinks";

const CONCURRENCY = 5;
const TIMEOUT = 12_000;

let assertPublicUrl: (url: string) => Promise<unknown> = async () => {
  throw new Error("linkHealth is not configured");
};

/** A domain that cannot be found means nothing when this server itself is offline. */
async function online(): Promise<boolean> {
  const tries = await Promise.allSettled(["example.com", "one.one.one.one"].map((h) => dns.lookup(h)));
  return tries.some((t) => t.status === "fulfilled");
}

// A site may refuse a checker that says what it is, another one a checker that
// pretends to be a browser: when the first is turned away, the second is tried.
const AGENTS = [
  "Mozilla/5.0 (compatible; InkwellLinkCheck/1.0)",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
];

/** Final status of an address after its redirects. */
async function finalStatus(url: string, agent: string): Promise<number> {
  const signal = AbortSignal.timeout(TIMEOUT);
  let current = url;
  for (let hop = 0; hop <= 6; hop++) {
    try {
      await assertPublicUrl(current);
    } catch (e: any) {
      // DNS errors have a code; a refused (private) address has none
      throw Object.assign(new Error("blocked"), { code: e?.code || "NOT_ALLOWED" });
    }
    const res = await axios.get(current, {
      signal,
      timeout: TIMEOUT,
      maxRedirects: 0, // every hop is checked to be a public address
      responseType: "stream",
      validateStatus: () => true,
      headers: { "User-Agent": agent, Accept: "text/html,application/xhtml+xml,*/*;q=0.8", "Accept-Language": "tr,en;q=0.8" },
    });
    res.data.on("error", () => {});
    res.data.destroy(); // the status is enough
    if (res.status < 300 || res.status >= 400 || !res.headers.location) return res.status;
    current = new URL(String(res.headers.location), current).toString();
  }
  return 302; // endless redirects are usually a cookie wall
}

/** Visit a link; null when nothing can be said about it now. */
async function visit(url: string): Promise<LinkResult | null> {
  try {
    let status = await finalStatus(url, AGENTS[0]);
    if (status >= 400 && status !== 404 && status !== 410) status = await finalStatus(url, AGENTS[1]);
    return classifyLink({ status });
  } catch (e: any) {
    const r = classifyLink({ code: e?.code });
    return r.verdict === "ok" || (await online()) ? r : null;
  }
}

/** Remember links so that they get visited; known ones are only marked as still in use. */
async function remember(urls: string[]) {
  const now = new Date();
  for (let i = 0; i < urls.length; i += 200) {
    await db
      .insert(linkChecks)
      .values(urls.slice(i, i + 200).map((url) => ({ url, checkAfter: now, seenAt: now })))
      .onConflictDoUpdate({ target: linkChecks.url, set: { seenAt: now } });
  }
}

let working = false;
/** Visit every link whose time has come. */
async function work() {
  if (working) return;
  working = true;
  try {
    for (;;) {
      const due = await db.select().from(linkChecks).where(lte(linkChecks.checkAfter, new Date())).orderBy(asc(linkChecks.checkAfter)).limit(40);
      if (!due.length) return;
      const queue = [...due];
      await Promise.all(
        Array.from({ length: CONCURRENCY }, async () => {
          for (let row = queue.shift(); row; row = queue.shift()) {
            const r = await visit(row.url);
            const now = Date.now();
            if (!r) {
              await db.update(linkChecks).set({ checkAfter: new Date(now + HOUR) }).where(eq(linkChecks.url, row.url));
              continue;
            }
            const n = nextState(row.fails, r);
            await db
              .update(linkChecks)
              .set({ state: n.state, fails: n.fails, reason: n.state === "dead" ? r.reason : null, checkedAt: new Date(now), checkAfter: new Date(now + n.waitMs) })
              .where(eq(linkChecks.url, row.url));
          }
        })
      );
    }
  } finally {
    working = false;
  }
}
const kick = () => void work().catch((e) => console.warn("[Links] check failed:", (e as Error).message));

export interface LinkStatus {
  state: "pending" | "ok" | "dead";
  reason?: string;
}

/** What is known about these links; unknown ones are queued and come back as "pending". */
export async function linkStatuses(urls: string[]): Promise<Record<string, LinkStatus>> {
  const keys = new Map<string, string>();
  for (const u of urls) {
    const k = linkKey(u);
    if (k) keys.set(u, k);
  }
  const wanted = [...new Set(keys.values())];
  const rows: (typeof linkChecks.$inferSelect)[] = wanted.length ? await db.select().from(linkChecks).where(inArray(linkChecks.url, wanted)) : [];
  const byUrl = new Map(rows.map((r) => [r.url, r]));
  const missing = wanted.filter((u) => !byUrl.has(u));
  if (missing.length) {
    await remember(missing);
    kick();
  }
  const out: Record<string, LinkStatus> = {};
  for (const [u, k] of keys) {
    const r = byUrl.get(k);
    out[u] = !r || !r.checkedAt ? { state: "pending" } : r.state === "dead" ? { state: "dead", reason: r.reason || undefined } : { state: "ok" };
  }
  return out;
}

/** Collect the links of all readable notes and forget the ones no note has any more. */
async function sweep() {
  let last = "";
  for (;;) {
    const page: { noteId: string; content: string }[] = await db
      .select({ noteId: notes.noteId, content: notes.content })
      .from(notes)
      .where(and(gt(notes.noteId, last), eq(notes.isEncrypted, false), like(notes.content, "%http%")))
      .orderBy(asc(notes.noteId))
      .limit(200);
    if (!page.length) break;
    last = page[page.length - 1].noteId;
    await remember([...new Set(page.flatMap((n) => noteLinks(n.content)))]);
  }
  await db.delete(linkChecks).where(lt(linkChecks.seenAt, new Date(Date.now() - 14 * 24 * HOUR)));
}

/** Daily sweep of all notes, and a look at what is due every ten minutes. */
export function startLinkChecks(deps: { assertPublicUrl: (url: string) => Promise<unknown> }) {
  assertPublicUrl = deps.assertPublicUrl;
  if (process.env.LINK_CHECKS === "off") return;
  const daily = () => sweep().then(kick, (e) => console.warn("[Links] sweep failed:", (e as Error).message));
  setTimeout(daily, 15_000).unref();
  setInterval(daily, 24 * HOUR).unref();
  setInterval(kick, 10 * 60_000).unref();
}
