// One process at a time on the embedded database (PGlite). PGlite is a single
// process Postgres: two processes opening the same data folder corrupt it. That
// happens on a deploy that starts the new container before stopping the old one
// on the same volume. The holder writes a lock file in the data folder and
// refreshes it every few seconds; a newcomer waits until the holder releases
// it (on shutdown) or stops refreshing it (crashed).
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

export interface DataDirLockOptions {
  /** A lock not refreshed for this long belongs to a dead process. */
  staleMs?: number;
  heartbeatMs?: number;
  pollMs?: number;
  /** How long to wait for the holder before giving up (0 = forever). */
  timeoutMs?: number;
  log?: (message: string) => void;
}

interface LockBody {
  owner: string;
  host: string;
  pid: number;
  beat: number;
}

export const LOCK_FILE = "inkwell-db.lock";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function readLock(file: string): LockBody | null {
  try {
    const body = JSON.parse(fs.readFileSync(file, "utf8"));
    return body && typeof body.owner === "string" && typeof body.beat === "number" ? body : null;
  } catch {
    return null;
  }
}

function writeLock(file: string, body: LockBody) {
  const tmp = `${file}.${body.owner}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(body));
  fs.renameSync(tmp, file);
}

/**
 * Waits until this process holds the data folder's lock, then keeps it fresh.
 * Returns the function that releases it.
 */
export async function acquireDataDirLock(dir: string, opts: DataDirLockOptions = {}): Promise<() => void> {
  const staleMs = opts.staleMs ?? 45_000;
  const heartbeatMs = opts.heartbeatMs ?? 5_000;
  const pollMs = opts.pollMs ?? 2_000;
  const timeoutMs = opts.timeoutMs ?? 0;
  const log = opts.log ?? ((m: string) => console.log(m));
  const file = path.join(dir, LOCK_FILE);
  const me = { owner: crypto.randomBytes(8).toString("hex"), host: os.hostname(), pid: process.pid };
  const started = Date.now();
  let told = false;

  for (;;) {
    const cur = readLock(file);
    const free = !cur || Date.now() - cur.beat > staleMs;
    if (free) {
      writeLock(file, { ...me, beat: Date.now() });
      // Two newcomers may write at once: the one whose write stayed wins
      await sleep(Math.min(300, pollMs));
      if (readLock(file)?.owner === me.owner) break;
    } else if (!told) {
      told = true;
      log(`[Database] The database is open in another server (${cur!.host}, pid ${cur!.pid}); waiting for it to stop`);
    }
    if (timeoutMs && Date.now() - started > timeoutMs) {
      throw new Error("Veritabanı başka bir sunucuda açık ve kapanmadı; ikisini aynı anda çalıştırmayın");
    }
    await sleep(pollMs);
  }

  const timer = setInterval(() => {
    try {
      if (readLock(file)?.owner !== me.owner) {
        log("[Database] Another server took over the database lock");
        return;
      }
      writeLock(file, { ...me, beat: Date.now() });
    } catch {
      // A missed beat is retried on the next tick
    }
  }, heartbeatMs);
  timer.unref();
  if (told) log("[Database] The other server stopped; opening the database");

  let released = false;
  return () => {
    if (released) return;
    released = true;
    clearInterval(timer);
    try {
      if (readLock(file)?.owner === me.owner) fs.unlinkSync(file);
    } catch {
      // Already gone
    }
  };
}
