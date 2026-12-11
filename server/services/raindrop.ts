// Raindrop.io backup parsing (pure). Raindrop writes its backups (and manual
// exports) as CSV and as a Netscape bookmark HTML file; both are read here
// into one shape.

export interface RaindropBookmark {
  /** Raindrop's own id, when the file has one (CSV). */
  id: string | null;
  url: string;
  title: string;
  note: string;
  excerpt: string;
  /** Folder path from the root, e.g. ["İş", "Okuma"]; empty when unsorted. */
  folder: string[];
  tags: string[];
  /** ISO date-time, or null. */
  created: string | null;
  cover: string | null;
  highlights: string[];
  favorite: boolean;
}

export interface RaindropSummary {
  bookmarks: number;
  folders: string[];
  tags: string[];
  oldest: string | null;
  newest: string | null;
}

/** RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}

const isHttpUrl = (u: string) => /^https?:\/\/\S+$/i.test(u.trim());

function splitTags(raw: string): string[] {
  return Array.from(
    new Set(
      String(raw || "")
        .split(/[,;]/)
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean)
    )
  );
}

function splitFolder(raw: string): string[] {
  const parts = String(raw || "")
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  // Raindrop's built-in "Unsorted" collection is not a folder of the user's
  return parts.length === 1 && /^(unsorted|sıralanmamış|sırasız)$/i.test(parts[0]) ? [] : parts;
}

function toIso(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : /^\d+$/.test(String(raw).trim()) ? Number(raw) : NaN;
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(raw));
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Raindrop CSV: id,title,note,excerpt,url,folder,tags,created,cover,highlights,favorite (order may vary). */
export function parseRaindropCsv(text: string): RaindropBookmark[] {
  const rows = parseCsv(text);
  if (rows.length === 0) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const iUrl = col("url");
  if (iUrl < 0) throw new Error("Bu CSV bir Raindrop yedeği gibi görünmüyor (url sütunu yok).");
  const get = (r: string[], name: string) => {
    const i = col(name);
    return i >= 0 ? (r[i] ?? "").trim() : "";
  };
  const out: RaindropBookmark[] = [];
  for (const r of rows.slice(1)) {
    const url = (r[iUrl] ?? "").trim();
    if (!isHttpUrl(url)) continue;
    out.push({
      id: get(r, "id") || null,
      url,
      title: get(r, "title") || url,
      note: get(r, "note"),
      excerpt: get(r, "excerpt"),
      folder: splitFolder(get(r, "folder")),
      tags: splitTags(get(r, "tags")),
      created: toIso(get(r, "created")),
      cover: isHttpUrl(get(r, "cover")) ? get(r, "cover") : null,
      highlights: get(r, "highlights")
        .split(/\n(?=Highlight:)|\n{2,}/)
        .map((h) => h.replace(/^Highlight:\s*/i, "").trim())
        .filter(Boolean),
      favorite: /^(true|1|yes)$/i.test(get(r, "favorite")),
    });
  }
  return out;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();

function attr(tag: string, name: string): string {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? decodeEntities(m[2] ?? m[3] ?? m[4] ?? "") : "";
}

/** Netscape bookmark HTML (Raindrop's HTML backup/export): folders from <H3>, links from <A>, notes from <DD>. */
export function parseRaindropHtml(html: string): RaindropBookmark[] {
  const out: RaindropBookmark[] = [];
  const stack: string[] = [];
  let pendingFolder: string | null = null;
  let last: RaindropBookmark | null = null;
  const re = /<h3\b[^>]*>([\s\S]*?)<\/h3>|<dl\b[^>]*>|<\/dl>|(<a\b[^>]*>)([\s\S]*?)<\/a>|<dd>([\s\S]*?)(?=<dt|<\/dl|<dd|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tok = m[0].toLowerCase();
    if (tok.startsWith("<h3")) {
      pendingFolder = stripTags(m[1]);
      last = null;
    } else if (tok.startsWith("<dl")) {
      // The first <DL> is the root list; each one after an <H3> opens that folder
      if (pendingFolder !== null) stack.push(pendingFolder);
      else stack.push("");
      pendingFolder = null;
    } else if (tok.startsWith("</dl")) {
      stack.pop();
      last = null;
    } else if (m[2]) {
      const tag = m[2];
      const url = attr(tag, "href").trim();
      last = null;
      if (!isHttpUrl(url)) continue;
      const folder = stack.filter(Boolean);
      const b: RaindropBookmark = {
        id: null,
        url,
        title: stripTags(m[3]) || url,
        note: "",
        excerpt: "",
        folder: folder.length === 1 && /^(unsorted|sıralanmamış|sırasız)$/i.test(folder[0]) ? [] : folder,
        tags: splitTags(attr(tag, "tags")),
        created: toIso(attr(tag, "add_date") || null),
        cover: isHttpUrl(attr(tag, "data-cover")) ? attr(tag, "data-cover") : null,
        highlights: [],
        favorite: /^(true|1)$/i.test(attr(tag, "data-important")),
      };
      out.push(b);
      last = b;
    } else if (m[4] !== undefined && last) {
      last.note = stripTags(m[4]);
      last = null;
    }
  }
  return out;
}

/** Picks the parser from the file name or the content. */
export function parseRaindropBackup(text: string, fileName = ""): RaindropBookmark[] {
  const looksHtml = /\.html?$/i.test(fileName) || /^\s*<!doctype netscape-bookmark|<dl\b/i.test(text.slice(0, 2000));
  return looksHtml ? parseRaindropHtml(text) : parseRaindropCsv(text);
}

export function summarizeRaindrop(items: RaindropBookmark[]): RaindropSummary {
  const folders = new Set<string>();
  const tags = new Set<string>();
  let oldest: string | null = null;
  let newest: string | null = null;
  for (const b of items) {
    if (b.folder.length) folders.add(b.folder.join(" / "));
    b.tags.forEach((t) => tags.add(t));
    if (b.created) {
      if (!oldest || b.created < oldest) oldest = b.created;
      if (!newest || b.created > newest) newest = b.created;
    }
  }
  const sortTr = (a: string, b: string) => a.localeCompare(b, "tr");
  return { bookmarks: items.length, folders: [...folders].sort(sortTr), tags: [...tags].sort(sortTr), oldest, newest };
}

/** A Raindrop tag as an Inkwell #tag ("Yapay Zeka" → "yapay-zeka"); "" when nothing usable is left. */
export function raindropTag(raw: string): string {
  return String(raw || "")
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}_-]/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

/** Markdown of the note made from a bookmark: the link (shown as a bookmark card), note, excerpt, highlights, tags. */
export function raindropNoteContent(b: RaindropBookmark, extraTags: string[] = []): string {
  const parts: string[] = [b.url];
  if (b.note) parts.push(b.note);
  if (b.excerpt && b.excerpt !== b.note) parts.push(`> ${b.excerpt.replace(/\n+/g, " ")}`);
  if (b.highlights.length) parts.push(`## Vurgular\n\n${b.highlights.map((h) => `> ${h.replace(/\n+/g, " ")}`).join("\n\n")}`);
  const tags = Array.from(new Set([...b.tags.map(raindropTag), ...extraTags.map(raindropTag)].filter(Boolean)));
  if (tags.length) parts.push(tags.map((t) => `#${t}`).join(" "));
  return parts.join("\n\n");
}

/** File looks like a Raindrop backup by name and type (for listing Drive files). */
export function isRaindropBackupFile(name: string, mime: string): boolean {
  const n = (name || "").toLowerCase();
  const typeOk = /\.(csv|html?)$/.test(n) || /^(text\/csv|text\/html|application\/vnd\.ms-excel)$/.test(mime || "");
  return typeOk;
}
