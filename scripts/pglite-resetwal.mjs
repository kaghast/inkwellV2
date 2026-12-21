#!/usr/bin/env node
// Emergency repair for an embedded (PGlite) database that will not open with
//   PANIC: could not locate a valid checkpoint record
// typically after two servers had the same data folder open at once.
//
// It does what PostgreSQL's `pg_resetwal -f` does: writes a fresh, valid
// checkpoint into global/pg_control, replaces the write-ahead log with an
// empty segment holding only that checkpoint, and moves the transaction and
// multixact counters past anything already on disk. Changes that were only in
// the damaged log are lost; everything already written to the data files is
// kept.
//
// Run it with no server using the folder (in the container: start it with
// INKWELL_DB_MAINTENANCE=1, which leaves the database closed):
//   node scripts/pglite-resetwal.mjs /app/.data/pgdb
// It first copies the folder next to it (pgdb.before-repair-<time>), repairs
// the original, then opens it, rebuilds the indexes and prints row counts.
// --no-backup skips the copy (only when you already work on a copy).
//
// Written for PGlite 0.5 (PostgreSQL 18, pg_control version 1800). It refuses
// other versions.
import fs from "fs";
import path from "path";
import { PGlite } from "@electric-sql/pglite";

const dir = process.argv[2] && path.resolve(process.argv[2]);
const noBackup = process.argv.includes("--no-backup");
if (!dir || !fs.existsSync(path.join(dir, "global", "pg_control"))) {
  console.error("Kullanım: node scripts/pglite-resetwal.mjs <pgdb klasörü> [--no-backup]");
  process.exit(1);
}
const lock = path.join(path.dirname(dir), "inkwell-db.lock");
if (fs.existsSync(lock) && Date.now() - (JSON.parse(fs.readFileSync(lock, "utf8")).beat || 0) < 60_000) {
  console.error("Veritabanı şu an bir sunucuda açık görünüyor (inkwell-db.lock taze). Önce sunucuyu durdurun ya da INKWELL_DB_MAINTENANCE=1 ile başlatın.");
  process.exit(1);
}

const T = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0x82f63b78 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32c(...parts) {
  let c = 0xffffffff;
  for (const buf of parts) for (const b of buf) c = T[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ControlFileData offsets (64-bit fields 8-aligned, as in this build)
const OFF = {
  sysid: 0, version: 8, state: 16, time: 24, checkPoint: 32,
  cp: 40, // CheckPoint checkPointCopy (88 bytes)
  minRecoveryPoint: 136, minRecoveryPointTLI: 144, backupStartPoint: 152, backupEndPoint: 160, backupEndRequired: 168,
  crc: 292,
};
// Inside CheckPoint
const CP = { redo: 0, tli: 8, nextXid: 24, nextMulti: 36, nextMultiOffset: 40, time: 64, size: 88 };
const DB_SHUTDOWNED = 1;
const XLOG_PAGE_MAGIC = 0xd118;
const XLP_LONG_HEADER = 0x0002;
const SIZE_LONG_PHD = 40;
const SIZE_XLOG_RECORD = 24;
const XLR_BLOCK_ID_DATA_SHORT = 255;

const controlPath = path.join(dir, "global", "pg_control");
const control = fs.readFileSync(controlPath);
if (control.readUInt32LE(OFF.version) !== 1800) {
  console.error(`pg_control sürümü ${control.readUInt32LE(OFF.version)}; bu betik yalnızca 1800 (PostgreSQL 18) için yazıldı.`);
  process.exit(1);
}
if (crc32c(control.subarray(0, OFF.crc)) !== control.readUInt32LE(OFF.crc)) {
  console.error("pg_control sağlama toplamı tutmuyor; bu dosya da bozuk, betik çalıştırılmadı.");
  process.exit(1);
}

const walDir = path.join(dir, "pg_wal");
const segFiles = fs.readdirSync(walDir).filter((f) => /^[0-9A-F]{24}$/.test(f));
// Segment size and block size from the first existing segment's long header
const first = fs.readFileSync(path.join(walDir, segFiles.sort()[0]));
if (first.readUInt16LE(0) !== XLOG_PAGE_MAGIC) {
  console.error("WAL sayfa başlığı beklenen sürümde değil; betik çalıştırılmadı.");
  process.exit(1);
}
const segSize = first.readUInt32LE(32);
const blcksz = first.readUInt32LE(36);
const tli = control.readUInt32LE(OFF.cp + CP.tli);
const segsPerId = 0x100000000 / segSize;
const segNoOf = (f) => parseInt(f.slice(8, 16), 16) * segsPerId + parseInt(f.slice(16, 24), 16);
const newSegNo = Math.max(...segFiles.map(segNoOf)) + 1;
const redo = BigInt(newSegNo) * BigInt(segSize) + BigInt(SIZE_LONG_PHD);

// Counters past anything on disk (the values pg_resetwal's manual recommends)
const largest = (d) => Math.max(...fs.readdirSync(path.join(dir, d)).filter((f) => /^[0-9A-F]+$/.test(f)).map((f) => parseInt(f, 16)));
const oldXid = control.readBigUInt64LE(OFF.cp + CP.nextXid);
const safeXid = BigInt((largest("pg_xact") + 1) * 0x100000);
const nextXid = safeXid > oldXid ? safeXid : oldXid;
const nextMulti = Math.max(control.readUInt32LE(OFF.cp + CP.nextMulti), (largest("pg_multixact/offsets") + 1) * 0x10000);
const nextMultiOffset = Math.max(control.readUInt32LE(OFF.cp + CP.nextMultiOffset), (largest("pg_multixact/members") + 1) * 0xcc80);

console.log(`Eski kontrol noktası: ${control.readBigUInt64LE(OFF.checkPoint).toString(16)}, yeni: ${redo.toString(16)}`);
console.log(`nextXid ${oldXid} → ${nextXid}, nextMulti → ${nextMulti}, nextMultiOffset → ${nextMultiOffset}`);

// 0. Copy of the folder as it is now
if (!noBackup) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = `${dir}.before-repair-${stamp}`;
  fs.cpSync(dir, backup, { recursive: true });
  console.log(`Yedek alındı: ${backup}`);
}

// 1. pg_control
const now = BigInt(Math.floor(Date.now() / 1000));
control.writeBigUInt64LE(redo, OFF.cp + CP.redo);
control.writeBigUInt64LE(nextXid, OFF.cp + CP.nextXid);
control.writeUInt32LE(nextMulti, OFF.cp + CP.nextMulti);
control.writeUInt32LE(nextMultiOffset, OFF.cp + CP.nextMultiOffset);
control.writeBigInt64LE(now, OFF.cp + CP.time);
control.writeBigUInt64LE(redo, OFF.checkPoint);
control.writeUInt32LE(DB_SHUTDOWNED, OFF.state);
control.writeBigInt64LE(now, OFF.time);
control.writeBigUInt64LE(0n, OFF.minRecoveryPoint);
control.writeUInt32LE(0, OFF.minRecoveryPointTLI);
control.writeBigUInt64LE(0n, OFF.backupStartPoint);
control.writeBigUInt64LE(0n, OFF.backupEndPoint);
control[OFF.backupEndRequired] = 0;
control.writeUInt32LE(crc32c(control.subarray(0, OFF.crc)), OFF.crc);

// 2. WAL: drop the old segments, write one holding a shutdown checkpoint
const seg = Buffer.alloc(segSize);
seg.writeUInt16LE(XLOG_PAGE_MAGIC, 0);
seg.writeUInt16LE(XLP_LONG_HEADER, 2);
seg.writeUInt32LE(tli, 4);
seg.writeBigUInt64LE(redo - BigInt(SIZE_LONG_PHD), 8);
seg.writeUInt32LE(0, 16);
seg.writeBigUInt64LE(control.readBigUInt64LE(OFF.sysid), 24);
seg.writeUInt32LE(segSize, 32);
seg.writeUInt32LE(blcksz, 36);
const cp = control.subarray(OFF.cp, OFF.cp + CP.size);
const rec = Buffer.alloc(SIZE_XLOG_RECORD + 2 + CP.size);
rec.writeUInt32LE(rec.length, 0); // xl_tot_len
rec.writeUInt32LE(0, 4); // xl_xid
rec.writeBigUInt64LE(0n, 8); // xl_prev
rec[16] = 0x00; // xl_info: XLOG_CHECKPOINT_SHUTDOWN
rec[17] = 0; // xl_rmid: RM_XLOG_ID
rec[SIZE_XLOG_RECORD] = XLR_BLOCK_ID_DATA_SHORT;
rec[SIZE_XLOG_RECORD + 1] = CP.size;
cp.copy(rec, SIZE_XLOG_RECORD + 2);
rec.writeUInt32LE(crc32c(rec.subarray(SIZE_XLOG_RECORD), rec.subarray(0, 20)), 20);
rec.copy(seg, SIZE_LONG_PHD);

const hex = (n, w) => n.toString(16).toUpperCase().padStart(w, "0");
const newName = hex(tli, 8) + hex(Math.floor(newSegNo / segsPerId), 8) + hex(newSegNo % segsPerId, 8);
for (const f of segFiles) fs.unlinkSync(path.join(walDir, f));
for (const sub of ["archive_status", "summaries"]) {
  const d = path.join(walDir, sub);
  if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) fs.unlinkSync(path.join(d, f));
}
fs.writeFileSync(path.join(walDir, newName), seg);
fs.writeFileSync(controlPath, control);
console.log(`Yazıldı: global/pg_control ve pg_wal/${newName}`);

// 3. Open it, rebuild the indexes (pages written during the damage may have
// left them inconsistent) and show what is there
const db = new PGlite(dir);
try {
  await db.waitReady;
  await db.exec("REINDEX SCHEMA public");
  await db.exec("VACUUM ANALYZE");
  const tables = await db.query("select relname from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace order by 1");
  const counts = {};
  for (const { relname } of tables.rows) counts[relname] = (await db.query(`select count(*)::int as n from "${relname}"`)).rows[0].n;
  console.log("Veritabanı açıldı, indeksler yeniden kuruldu. Satır sayıları:");
  console.log(counts);
  console.log("Tamam. INKWELL_DB_MAINTENANCE değişkenini kaldırıp uygulamayı yeniden başlatın.");
} catch (e) {
  console.error(`Onarımdan sonra da açılmadı: ${e?.message || e}`);
  process.exitCode = 1;
} finally {
  await db.close().catch(() => undefined);
}
