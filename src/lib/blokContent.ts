// Isomorphic Blok JSON document utilities (shared by browser UI, server routes,
// migrations, search, AI, and unit tests).
//
// Blok stores documents as OutputData:
//   { time: number, version: string, blocks: OutputBlockData[] }
// Inkwell also preserves embedded note comments in an optional top-level
// `inkwellComments` array on the JSON root so `blocks` remains 100% pure Blok data.

import type { OutputBlockData, OutputData } from "@bloklabs/core";
import { markdownToBlocks } from "@bloklabs/core/markdown";
import { parseTimeSlotBlock, serializeTimeSlotBlock, type TimeSlotData } from "./timeslot";

export const BLOK_VERSION = "2.1.0";

export interface BlokCommentRecord {
  id: string;
  author: string;
  authorId?: string;
  authorPicture?: string;
  createdAt: string;
  updatedAt?: string;
  content: string;
}

export interface BlokDocument extends OutputData {
  time: number;
  version: string;
  blocks: OutputBlockData[];
  inkwellComments?: BlokCommentRecord[];
}

export interface RichTextSegment {
  text: string;
  marks?: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strikethrough?: boolean;
    code?: boolean;
    link?: { href: string; target?: string; rel?: string };
    color?: string;
    backgroundColor?: string;
    superscript?: boolean;
    subscript?: boolean;
    [key: string]: unknown;
  };
}

let idCounter = 0;
export function blokBlockId(prefix = "blk"): string {
  idCounter = (idCounter + 1) % 100000;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/** Fast check for whether a stored note string is Blok JSON OutputData. */
export function isBlokContent(raw?: string | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return false;
  if (!trimmed.includes('"blocks"')) return false;
  try {
    const parsed = JSON.parse(trimmed);
    return Boolean(parsed && typeof parsed === "object" && Array.isArray(parsed.blocks));
  } catch {
    return false;
  }
}

/** Parse a Blok JSON string into a normalized BlokDocument, or null if not Blok JSON. */
export function parseBlokContent(raw?: string | null): BlokDocument | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.blocks)) {
      return null;
    }
    const doc: BlokDocument = {
      time: typeof parsed.time === "number" ? parsed.time : Date.now(),
      version: typeof parsed.version === "string" ? parsed.version : BLOK_VERSION,
      blocks: parsed.blocks,
    };
    if (Array.isArray(parsed.inkwellComments) && parsed.inkwellComments.length > 0) {
      doc.inkwellComments = parsed.inkwellComments;
    }
    return doc;
  } catch {
    return null;
  }
}

/** Serialize a BlokDocument to canonical JSON string. */
export function serializeBlokContent(doc: Partial<BlokDocument> & { blocks: OutputBlockData[] }): string {
  const out: BlokDocument = {
    time: typeof doc.time === "number" ? doc.time : Date.now(),
    version: typeof doc.version === "string" ? doc.version : BLOK_VERSION,
    blocks: Array.isArray(doc.blocks) ? doc.blocks : [],
  };
  if (Array.isArray(doc.inkwellComments) && doc.inkwellComments.length > 0) {
    out.inkwellComments = doc.inkwellComments;
  }
  return JSON.stringify(out);
}

export function createEmptyBlokDoc(): BlokDocument {
  return {
    time: Date.now(),
    version: BLOK_VERSION,
    blocks: [],
  };
}

/** Strip inline HTML tags to plain text (Blok v1/legacy HTML string fallback). */
function stripHtmlTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Extract plain text from Blok RichText (RichTextSegment[] or HTML/plain string). */
export function richTextToPlain(rt: unknown): string {
  if (typeof rt === "string") {
    return rt.includes("<") ? stripHtmlTags(rt) : rt;
  }
  if (Array.isArray(rt)) {
    return rt
      .map((seg) => {
        if (typeof seg === "string") return seg;
        if (seg && typeof seg === "object" && typeof (seg as any).text === "string") {
          return (seg as any).text;
        }
        return "";
      })
      .join("");
  }
  return "";
}

/** Convert Blok RichText into Markdown inline syntax (preserving [[wikilinks]] unescaped). */
export function richTextToMarkdown(rt: unknown): string {
  if (typeof rt === "string") {
    return rt.includes("<") ? stripHtmlTags(rt) : rt;
  }
  if (!Array.isArray(rt)) return "";
  return rt
    .map((seg) => {
      if (typeof seg === "string") return seg;
      if (!seg || typeof seg !== "object") return "";
      const s = seg as RichTextSegment;
      let text = typeof s.text === "string" ? s.text : "";
      if (!text) return "";
      const m = s.marks;
      if (!m) return text;
      if (m.code) text = `\`${text}\``;
      if (m.bold) text = `**${text}**`;
      if (m.italic) text = `*${text}*`;
      if (m.strikethrough) text = `~~${text}~~`;
      if (m.link && typeof m.link.href === "string" && m.link.href) {
        text = text === m.link.href ? m.link.href : `[${text}](${m.link.href})`;
      }
      return text;
    })
    .join("");
}

/** Parse basic inline Markdown (bold, italic, code, strike, links) to Blok RichText segments. */
export function inlineMarkdownToRichText(input: string): RichTextSegment[] {
  if (!input) return [];
  const segments: RichTextSegment[] = [];
  // Tokenize inline markdown constructs in left-to-right order
  const re =
    /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(__[^_\n]+?__)|(~~[^~\n]+?~~)|(\*[^*\n]+?\*)|(\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\))|(https?:\/\/[^\s<>()[\]]+[^\s<>()[\].,:;"'!?*_~])/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    if (match.index > last) {
      segments.push({ text: input.slice(last, match.index) });
    }
    if (match[1]) {
      segments.push({ text: match[1].slice(1, -1), marks: { code: true } });
    } else if (match[2] || match[3]) {
      const raw = match[2] || match[3];
      segments.push({ text: raw.slice(2, -2), marks: { bold: true } });
    } else if (match[4]) {
      segments.push({ text: match[4].slice(2, -2), marks: { strikethrough: true } });
    } else if (match[5]) {
      segments.push({ text: match[5].slice(1, -1), marks: { italic: true } });
    } else if (match[6]) {
      segments.push({
        text: match[7],
        marks: {
          link: {
            href: match[8],
            target: "_blank",
            rel: "noopener noreferrer nofollow",
          },
        },
      });
    } else if (match[9]) {
      segments.push({
        text: match[9],
        marks: {
          link: {
            href: match[9],
            target: "_blank",
            rel: "noopener noreferrer nofollow",
          },
        },
      });
    }
    last = match.index + match[0].length;
  }
  if (last < input.length) {
    segments.push({ text: input.slice(last) });
  }
  return segments.length > 0 ? segments : [{ text: input }];
}

/** Returns true if a Blok JSON string or legacy Markdown string contains non-empty content. */
export function hasBlokContent(raw?: string | null): boolean {
  if (!raw || typeof raw !== "string" || !raw.trim()) return false;
  const doc = parseBlokContent(raw);
  if (!doc) return raw.trim().length > 0;
  if (doc.blocks.length === 0) return false;
  for (const b of doc.blocks) {
    const t = b.type;
    const d: any = b.data || {};
    if (
      t === "divider" ||
      t === "spacer" ||
      t === "table_of_contents" ||
      t === "image" ||
      t === "file" ||
      t === "embed" ||
      t === "bookmark" ||
      t === "audio" ||
      t === "video" ||
      t === "database" ||
      t === "column_list" ||
      t === "columns" ||
      t === "tabs"
    ) {
      return true;
    }
    if (t === "reminder" || t === "timeslot" || t === "drawing" || t === "mindmap" || t === "outline") {
      return true;
    }
    if (t === "code" && typeof d.code === "string" && d.code.trim()) return true;
    if (t === "table") return true;
    if (richTextToPlain(d.text).trim().length > 0) return true;
    if (typeof d.caption === "string" && d.caption.trim().length > 0) return true;
    if (typeof d.title === "string" && d.title.trim().length > 0) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Legacy comment extraction (inline here to avoid circular imports with comments.ts)
// ---------------------------------------------------------------------------
const LEGACY_COMMENTS_START = "<!-- inkwell:comments:start -->";
const LEGACY_COMMENTS_END = "<!-- inkwell:comments:end -->";
const LEGACY_COMMENT_HEADER_RE =
  /<!--\s*comment:id=([^,]+),author=([^,]+),date=([^,>]+)(?:,updated=([^,>]+))?(?:,authorId=([^,>]+))?\s*-->/i;

function extractLegacyMarkdownComments(raw: string): {
  mainMarkdown: string;
  comments: BlokCommentRecord[];
} {
  if (!raw || !raw.includes(LEGACY_COMMENTS_START)) {
    return { mainMarkdown: raw || "", comments: [] };
  }
  const startIndex = raw.indexOf(LEGACY_COMMENTS_START);
  const endIndex = raw.indexOf(LEGACY_COMMENTS_END);
  let mainMarkdown = raw.substring(0, startIndex).trimEnd();
  if (endIndex !== -1) {
    const after = raw.substring(endIndex + LEGACY_COMMENTS_END.length).trim();
    if (after) mainMarkdown = `${mainMarkdown}\n\n${after}`.trim();
  }
  const block =
    endIndex !== -1
      ? raw.substring(startIndex + LEGACY_COMMENTS_START.length, endIndex)
      : raw.substring(startIndex + LEGACY_COMMENTS_START.length);

  const comments: BlokCommentRecord[] = [];
  for (const part of block.split(/(?=<!--\s*comment:id=)/gi)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const match = trimmed.match(LEGACY_COMMENT_HEADER_RE);
    if (!match) continue;
    let body = trimmed.replace(LEGACY_COMMENT_HEADER_RE, "").trim();
    body = body
      .replace(/^>\s*(?:\*\*[^*]+\*\*\s*•\s*|💬\s*)?\*[^*]+\*(?:\s*\*\([^*]+\)\*)?\s*\n+/i, "")
      .replace(/^>\s?/gm, "")
      .trim();
    comments.push({
      id: match[1].trim(),
      author: decodeURIComponent(match[2].trim()),
      authorId: match[5] ? match[5].trim() : undefined,
      createdAt: match[3].trim(),
      updatedAt: match[4] ? match[4].trim() : undefined,
      content: body,
    });
  }
  return { mainMarkdown, comments };
}

// ---------------------------------------------------------------------------
// Inkwell special fenced blocks -> custom Blok blocks
// ---------------------------------------------------------------------------
interface ExtractedSpecial {
  token: string;
  block: OutputBlockData;
}

const SPECIAL_FENCE_RE = /```(reminder|timeslot|drawing|mindmap|outline)[ \t]*\r?\n([\s\S]*?)```/gi;

function extractSpecialFences(md: string): {
  cleaned: string;
  specials: Map<string, OutputBlockData>;
} {
  const specials = new Map<string, OutputBlockData>();
  let idx = 0;
  const cleaned = md.replace(SPECIAL_FENCE_RE, (_full, rawKind: string, rawBody: string) => {
    const kind = rawKind.toLowerCase();
    const token = `INKWELLSPECIALBLOCKTOKEN${idx++}END`;
    const body = (rawBody || "").trim();
    let block: OutputBlockData;

    if (kind === "reminder") {
      const lines = body.split(/\r?\n/);
      const at = (lines[0] || "").trim();
      const text = lines.slice(1).join("\n").trim() || "Hatırlatma";
      block = {
        id: blokBlockId("rem"),
        type: "reminder",
        data: { at, text },
      };
    } else if (kind === "timeslot") {
      const parsed: TimeSlotData = parseTimeSlotBlock(body);
      block = {
        id: blokBlockId("ts"),
        type: "timeslot",
        data: { ...parsed },
      };
    } else if (kind === "drawing") {
      block = {
        id: blokBlockId("drw"),
        type: "drawing",
        data: { raw: body },
      };
    } else if (kind === "outline") {
      block = {
        id: blokBlockId("out"),
        type: "outline",
        data: { raw: body },
      };
    } else {
      block = {
        id: blokBlockId("mm"),
        type: "mindmap",
        data: { raw: body },
      };
    }

    specials.set(token, block);
    return `\n\n${token}\n\n`;
  });

  return { cleaned, specials };
}

const STANDALONE_URL_RE = /^https?:\/\/[^\s<>()]+$/i;

/** Pure, SSR-safe embed URL matcher (avoids importing browser-only @bloklabs/core/tools in Node.js). */
function matchEmbedUrl(url: string): { service: string; embedUrl: string; kind: "video" | "audio" | "rich" } | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    // YouTube
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be") {
      let id = "";
      if (host === "youtu.be") {
        id = parsed.pathname.slice(1).split("/")[0];
      } else if (parsed.pathname === "/watch") {
        id = parsed.searchParams.get("v") || "";
      } else {
        const m = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{6,})/);
        if (m) id = m[1];
      }
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return { service: "youtube", embedUrl: `https://www.youtube.com/embed/${id}`, kind: "video" };
      }
    }
    // Vimeo
    if (host === "vimeo.com") {
      const m = parsed.pathname.match(/^\/(\d+)/);
      if (m) {
        return { service: "vimeo", embedUrl: `https://player.vimeo.com/video/${m[1]}`, kind: "video" };
      }
    }
    // Loom
    if (host === "loom.com") {
      const m = parsed.pathname.match(/^\/share\/([a-zA-Z0-9]+)/);
      if (m) {
        return { service: "loom", embedUrl: `https://www.loom.com/embed/${m[1]}`, kind: "video" };
      }
    }
    // Spotify
    if (host === "open.spotify.com") {
      const m = parsed.pathname.match(/^\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/);
      if (m) {
        return { service: "spotify", embedUrl: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, kind: "audio" };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function postProcessBlocks(
  rawBlocks: OutputBlockData[],
  specials: Map<string, OutputBlockData>
): OutputBlockData[] {
  const result: OutputBlockData[] = [];
  for (const b of rawBlocks) {
    // 1. Replace special block placeholder tokens
    if (b.type === "paragraph") {
      const plain = richTextToPlain((b.data as any)?.text).trim();
      if (specials.has(plain)) {
        result.push(specials.get(plain)!);
        continue;
      }
      // 2. Upgrade standalone embed URLs (YouTube, Vimeo, Loom, Spotify) into official Blok Embed blocks
      if (STANDALONE_URL_RE.test(plain)) {
        const match = matchEmbedUrl(plain);
        if (match) {
          result.push({
            id: b.id || blokBlockId("emb"),
            type: "embed",
            data: {
              service: match.service,
              source: plain,
              embed: match.embedUrl,
              kind: match.kind,
            },
          });
          continue;
        }
      }
    }
    // 3. Convert any leftover code block with language reminder/timeslot/drawing/mindmap
    if (b.type === "code") {
      const lang = String((b.data as any)?.language || "").toLowerCase();
      const code = String((b.data as any)?.code || "").trim();
      if (lang === "reminder") {
        const lines = code.split(/\r?\n/);
        result.push({
          id: b.id || blokBlockId("rem"),
          type: "reminder",
          data: { at: (lines[0] || "").trim(), text: lines.slice(1).join("\n").trim() || "Hatırlatma" },
        });
        continue;
      }
      if (lang === "timeslot") {
        result.push({
          id: b.id || blokBlockId("ts"),
          type: "timeslot",
          data: { ...parseTimeSlotBlock(code) },
        });
        continue;
      }
      if (lang === "drawing") {
        result.push({ id: b.id || blokBlockId("drw"), type: "drawing", data: { raw: code } });
        continue;
      }
      if (lang === "mindmap") {
        result.push({ id: b.id || blokBlockId("mm"), type: "mindmap", data: { raw: code } });
        continue;
      }
      if (lang === "outline") {
        result.push({ id: b.id || blokBlockId("out"), type: "outline", data: { raw: code } });
        continue;
      }
    }
    result.push({
      ...b,
      id: b.id || blokBlockId(),
    });
  }
  return result;
}

/**
 * Official async Markdown -> Blok OutputData converter powered by `@bloklabs/core/markdown`.
 * Preserves Inkwell comments, reminders, timeslots, drawings, mindmaps, checklists,
 * journal bullets, headings, tables, quotes, code fences, images, and embeds.
 */
export async function markdownToBlokData(raw: string): Promise<BlokDocument> {
  if (!raw || !raw.trim()) return createEmptyBlokDoc();
  const existing = parseBlokContent(raw);
  if (existing) return existing;

  const { mainMarkdown, comments } = extractLegacyMarkdownComments(raw);
  const withoutSplit = mainMarkdown.replace(/<!--\s*inkwell:split\s*-->/gi, "\n\n---\n\n");
  const { cleaned, specials } = extractSpecialFences(withoutSplit);

  let blocks: OutputBlockData[] = [];
  if (cleaned.trim()) {
    try {
      const converted = await markdownToBlocks(cleaned);
      blocks = postProcessBlocks(converted, specials);
    } catch {
      // Fallback to synchronous parser if remark/unified ever throws on malformed markdown
      return markdownToBlokDataSync(raw);
    }
  }

  const doc: BlokDocument = {
    time: Date.now(),
    version: BLOK_VERSION,
    blocks,
  };
  if (comments.length > 0) {
    doc.inkwellComments = comments;
  }
  return doc;
}

/**
 * Fast synchronous Markdown -> Blok OutputData converter.
 * Used when React components initialize editor state synchronously or in sync utilities.
 */
export function markdownToBlokDataSync(raw: string): BlokDocument {
  if (!raw || !raw.trim()) return createEmptyBlokDoc();
  const existing = parseBlokContent(raw);
  if (existing) return existing;

  const { mainMarkdown, comments } = extractLegacyMarkdownComments(raw);
  const withoutSplit = mainMarkdown.replace(/<!--\s*inkwell:split\s*-->/gi, "\n\n---\n\n");
  const { cleaned, specials } = extractSpecialFences(withoutSplit);

  const lines = cleaned.replace(/\r\n/g, "\n").split("\n");
  const rawBlocks: OutputBlockData[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Special token placeholder
    if (specials.has(trimmed)) {
      rawBlocks.push(specials.get(trimmed)!);
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^(```|~~~)(.*)$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const language = fenceMatch[2].trim() || "plain text";
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      rawBlocks.push({
        id: blokBlockId("code"),
        type: "code",
        data: { code: codeLines.join("\n"), language },
      });
      continue;
    }

    // Horizontal divider
    if (/^([-*_])(\s*\1){2,}$/.test(trimmed)) {
      rawBlocks.push({ id: blokBlockId("div"), type: "divider", data: {} });
      i++;
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = Math.min(Math.max(headingMatch[1].length, 1), 6);
      rawBlocks.push({
        id: blokBlockId("hdr"),
        type: "header",
        data: { text: inlineMarkdownToRichText(headingMatch[2].trim()), level },
      });
      i++;
      continue;
    }

    // Image on its own line: ![alt](url)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/);
    if (imgMatch) {
      rawBlocks.push({
        id: blokBlockId("img"),
        type: "image",
        data: {
          url: imgMatch[2],
          alt: imgMatch[1] || "",
          caption: imgMatch[3] || imgMatch[1] || "",
        },
      });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      rawBlocks.push({
        id: blokBlockId("qt"),
        type: "quote",
        data: { text: inlineMarkdownToRichText(quoteLines.join("\n")), size: "default" },
      });
      continue;
    }

    // Checklist item: - [ ] or - [x]
    const checkMatch = line.match(/^(\s*)(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s*(.*)$/);
    if (checkMatch) {
      const depth = Math.floor((checkMatch[1] || "").replace(/\t/g, "  ").length / 2);
      rawBlocks.push({
        id: blokBlockId("chk"),
        type: "list",
        data: {
          text: inlineMarkdownToRichText(checkMatch[3] || ""),
          style: "checklist",
          depth,
          checked: checkMatch[2].toLowerCase() === "x",
        },
      });
      i++;
      continue;
    }

    // Unordered list item (including journal bullets [>], [<], [-], [o])
    const ulMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
    if (ulMatch) {
      const depth = Math.floor((ulMatch[1] || "").replace(/\t/g, "  ").length / 2);
      rawBlocks.push({
        id: blokBlockId("ul"),
        type: "list",
        data: {
          text: inlineMarkdownToRichText(ulMatch[2] || ""),
          style: "unordered",
          depth,
        },
      });
      i++;
      continue;
    }

    // Ordered list item
    const olMatch = line.match(/^(\s*)\d+[.)]\s+(.*)$/);
    if (olMatch) {
      const depth = Math.floor((olMatch[1] || "").replace(/\t/g, "  ").length / 2);
      rawBlocks.push({
        id: blokBlockId("ol"),
        type: "list",
        data: {
          text: inlineMarkdownToRichText(olMatch[2] || ""),
          style: "ordered",
          depth,
        },
      });
      i++;
      continue;
    }

    // Markdown table
    if (trimmed.startsWith("|") && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1].trim())) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const parseCells = (row: string) =>
        row
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const rows = tableLines
        .filter((r, idx) => !(idx === 1 && /^\|?[\s:|-]+\|?$/.test(r)))
        .map(parseCells);
      if (rows.length > 0) {
        const tableId = blokBlockId("tbl");
        const cellChildren: OutputBlockData[] = [];
        const content = rows.map((row) =>
          row.map((cell) => {
            const cellId = blokBlockId("cell");
            cellChildren.push({
              id: cellId,
              type: "paragraph",
              data: { text: inlineMarkdownToRichText(cell) },
              parent: tableId,
            });
            return { blocks: [cellId] };
          })
        );
        rawBlocks.push({
          id: tableId,
          type: "table",
          data: { withHeadings: rows.length > 1, withHeadingColumn: false, content },
        });
        rawBlocks.push(...cellChildren);
      }
      continue;
    }

    // Paragraph (consume consecutive plain lines)
    const paraLines: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !specials.has(lines[i].trim()) &&
      !/^(```|~~~|#{1,6}\s|>|\s*[-*+]\s|\s*\d+[.)]\s|!\[[^\]]*\]\(|([-*_])(\s*\1){2,}$|\|)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    rawBlocks.push({
      id: blokBlockId("p"),
      type: "paragraph",
      data: { text: inlineMarkdownToRichText(paraLines.join("\n").trim()) },
    });
  }

  const blocks = postProcessBlocks(rawBlocks, specials);
  const doc: BlokDocument = {
    time: Date.now(),
    version: BLOK_VERSION,
    blocks,
  };
  if (comments.length > 0) {
    doc.inkwellComments = comments;
  }
  return doc;
}

/**
 * Convert legacy visual note modes (`drawing` | `outline` | `mindmap`) into a
 * native Blok JSON document containing the corresponding block (preserving comments).
 */
export function convertLegacyModeContentToBlokDoc(
  raw?: string | null,
  contentMode?: string | null
): BlokDocument {
  const input = raw || "";
  const existing = parseBlokContent(input);
  if (existing) return existing;
  if (!input.trim()) return createEmptyBlokDoc();

  const { mainMarkdown, comments } = extractLegacyMarkdownComments(input);
  const trimmed = mainMarkdown.trim();
  const mode = (contentMode || "").toLowerCase();

  let block: OutputBlockData | null = null;
  if (mode === "drawing" || /^```drawing\s*\r?\n[\s\S]*```$/i.test(trimmed)) {
    const cleaned = trimmed.replace(/^```drawing\s*\r?\n?/i, "").replace(/\r?\n?```\s*$/, "").trim();
    block = {
      id: blokBlockId("drw"),
      type: "drawing",
      data: { raw: cleaned || '{\n  "version": 1,\n  "elements": [],\n  "gridMode": "dots"\n}' },
    };
  } else if (mode === "mindmap" || /^```mindmap\s*\r?\n[\s\S]*```$/i.test(trimmed)) {
    const cleaned = trimmed.replace(/^```mindmap\s*\r?\n?/i, "").replace(/\r?\n?```\s*$/, "").trim();
    block = {
      id: blokBlockId("mm"),
      type: "mindmap",
      data: { raw: cleaned || "# Ana Konu\n## Fikir 1\n- Alt madde" },
    };
  } else if (mode === "outline" || /^```outline\s*\r?\n[\s\S]*```$/i.test(trimmed)) {
    const cleaned = trimmed.replace(/^```outline\s*\r?\n?/i, "").replace(/\r?\n?```\s*$/, "").trim();
    block = {
      id: blokBlockId("out"),
      type: "outline",
      data: { raw: cleaned || "- [ ] İlk ana madde" },
    };
  }

  if (block) {
    const doc: BlokDocument = {
      time: Date.now(),
      version: BLOK_VERSION,
      blocks: [block],
    };
    if (comments.length > 0) doc.inkwellComments = comments;
    return doc;
  }

  return markdownToBlokDataSync(input);
}

/** Ensure any non-empty note content is serialized Blok JSON (async, uses official converter). */
export async function ensureBlokJson(raw?: string | null, contentMode?: string | null): Promise<string> {
  if (!raw || !raw.trim()) return "";
  if (isBlokContent(raw)) return raw;
  const mode = (contentMode || "").toLowerCase();
  if (mode === "drawing" || mode === "mindmap" || mode === "outline") {
    return serializeBlokContent(convertLegacyModeContentToBlokDoc(raw, mode));
  }
  const doc = await markdownToBlokData(raw);
  return serializeBlokContent(doc);
}

/** Ensure any non-empty note content is serialized Blok JSON (sync). */
export function ensureBlokJsonSync(raw?: string | null, contentMode?: string | null): string {
  if (!raw || !raw.trim()) return "";
  if (isBlokContent(raw)) return raw;
  const mode = (contentMode || "").toLowerCase();
  if (mode === "drawing" || mode === "mindmap" || mode === "outline") {
    return serializeBlokContent(convertLegacyModeContentToBlokDoc(raw, mode));
  }
  const doc = markdownToBlokDataSync(raw);
  return serializeBlokContent(doc);
}

// ---------------------------------------------------------------------------
// Blok JSON -> Plain text & Markdown
// ---------------------------------------------------------------------------

/**
 * Extract readable plain text from either Blok JSON or legacy Markdown.
 * Used for cards, snippets, full-text ranking, tag/mention/wikilink extraction,
 * embeddings, and AI context.
 */
export function blokToPlainText(
  raw?: string | null,
  opts: { includeCode?: boolean; includeComments?: boolean } = {}
): string {
  if (!raw || typeof raw !== "string") return "";
  const includeCode = opts.includeCode ?? false;
  const includeComments = opts.includeComments ?? false;

  const doc = parseBlokContent(raw);
  if (!doc) {
    // Legacy Markdown fallback
    let md = raw;
    if (!includeComments) {
      md = md.replace(/<!--\s*inkwell:comments:start\s*-->[\s\S]*?(?:<!--\s*inkwell:comments:end\s*-->|$)/gi, " ");
    }
    md = md.replace(/<!--[\s\S]*?-->/g, " ");
    if (!includeCode) {
      md = md
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/~~~[\s\S]*?~~~/g, " ")
        .replace(/`[^`\n]*`/g, " ");
    }
    return md
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX<>oO-]\]\s*/gm, "")
      .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
      .replace(/[*_`~]/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  const lines: string[] = [];
  const blockMap = new Map<string, OutputBlockData>();
  for (const b of doc.blocks) {
    if (b.id) blockMap.set(b.id, b);
  }

  for (const b of doc.blocks) {
    // Table cells are children with parent pointing to table; include their text directly or via table
    const d: any = b.data || {};
    switch (b.type) {
      case "paragraph":
      case "header":
      case "quote":
      case "callout":
      case "toggle": {
        const t = richTextToPlain(d.text).trim();
        if (t) lines.push(t);
        break;
      }
      case "list": {
        const t = richTextToPlain(d.text).trim();
        if (t) lines.push(t);
        break;
      }
      case "code": {
        if (includeCode && typeof d.code === "string" && d.code.trim()) {
          lines.push(d.code.trim());
        }
        break;
      }
      case "image": {
        const cap = (d.caption || d.alt || "").trim();
        if (cap) lines.push(cap);
        break;
      }
      case "file": {
        const label = (d.fileName || d.caption || "").trim();
        if (label) lines.push(label);
        break;
      }
      case "bookmark": {
        const label = (d.title || d.description || d.url || "").trim();
        if (label) lines.push(label);
        break;
      }
      case "embed": {
        const label = (d.caption || d.source || "").trim();
        if (label) lines.push(label);
        break;
      }
      case "reminder": {
        const label = [d.text, d.at].filter(Boolean).join(" ").trim();
        if (label) lines.push(label);
        break;
      }
      case "timeslot": {
        const label = [d.title, d.start && d.end ? `${d.start}-${d.end}` : "", d.description]
          .filter(Boolean)
          .join(" ")
          .trim();
        if (label) lines.push(label);
        break;
      }
      case "table": {
        // Legacy string[][] table content fallback
        if (Array.isArray(d.content)) {
          for (const row of d.content) {
            if (!Array.isArray(row)) continue;
            const cells = row
              .map((c: any) => (typeof c === "string" ? stripHtmlTags(c) : ""))
              .filter(Boolean);
            if (cells.length) lines.push(cells.join(" "));
          }
        }
        break;
      }
      case "mindmap": {
        if (typeof d.raw === "string" && d.raw.trim()) {
          lines.push(d.raw.replace(/^#+\s*|^\s*[-*+]\s+/gm, "").trim());
        }
        break;
      }
      case "outline": {
        if (typeof d.raw === "string" && d.raw.trim()) {
          lines.push(d.raw.replace(/^\s*[-*+]\s+(?:\[[ xX-]\]\s+)?/gm, "").trim());
        }
        break;
      }
      case "audio":
      case "video": {
        const label = (d.caption || d.fileName || "").trim();
        if (label) lines.push(label);
        break;
      }
      case "database": {
        const title = richTextToPlain(d.title).trim();
        if (title) lines.push(title);
        break;
      }
      case "database-row": {
        const title = richTextToPlain(d.title).trim();
        if (title) lines.push(title);
        break;
      }
      case "tab": {
        const label = (d.label || d.title || "").trim();
        if (label) lines.push(label);
        break;
      }
      default: {
        const t = richTextToPlain(d.text).trim();
        if (t) lines.push(t);
        break;
      }
    }
  }

  if (includeComments && Array.isArray(doc.inkwellComments)) {
    for (const c of doc.inkwellComments) {
      if (c.content) lines.push(c.content);
    }
  }

  return lines.join("\n").trim();
}

/**
 * Convert a Blok JSON document back to clean Markdown (preserving Inkwell special fences,
 * checklists, journal bullets, headings, tables, images, and [[wikilinks]] unescaped).
 * If input is already legacy Markdown, returns it as-is.
 */
export function blokToMarkdown(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "";
  const doc = parseBlokContent(raw);
  if (!doc) return raw;

  const byId = new Map<string, OutputBlockData>();
  const childIds = new Set<string>();
  for (const b of doc.blocks) {
    if (b.id) byId.set(b.id, b);
    if (b.parent) childIds.add(b.id || "");
  }

  const parts: string[] = [];
  let orderedCounter = 0;

  for (let idx = 0; idx < doc.blocks.length; idx++) {
    const b = doc.blocks[idx];
    // Skip table cell children (rendered inside their parent table)
    if (b.parent && byId.get(b.parent)?.type === "table") continue;

    const d: any = b.data || {};
    if (b.type !== "list" || d.style !== "ordered") {
      orderedCounter = 0;
    }

    switch (b.type) {
      case "header": {
        const level = Math.min(Math.max(Number(d.level) || 2, 1), 6);
        parts.push(`${"#".repeat(level)} ${richTextToMarkdown(d.text)}`);
        break;
      }
      case "paragraph": {
        const text = richTextToMarkdown(d.text);
        if (text) parts.push(text);
        break;
      }
      case "list": {
        const indent = "  ".repeat(Math.max(0, Number(d.depth) || 0));
        const text = richTextToMarkdown(d.text);
        if (d.style === "checklist") {
          parts.push(`${indent}- [${d.checked ? "x" : " "}] ${text}`);
        } else if (d.style === "ordered") {
          orderedCounter++;
          parts.push(`${indent}${orderedCounter}. ${text}`);
        } else {
          parts.push(`${indent}- ${text}`);
        }
        break;
      }
      case "quote": {
        const text = richTextToMarkdown(d.text);
        parts.push(
          text
            .split("\n")
            .map((l) => `> ${l}`)
            .join("\n")
        );
        break;
      }
      case "callout": {
        const icon = d.emoji ? `${d.emoji} ` : "";
        const text = richTextToMarkdown(d.text);
        parts.push(`> ${icon}${text}`);
        break;
      }
      case "toggle": {
        const text = richTextToMarkdown(d.text);
        parts.push(`### ${text}`);
        break;
      }
      case "code": {
        const lang = d.language && d.language !== "plain text" ? d.language : "";
        parts.push(`\`\`\`${lang}\n${d.code || ""}\n\`\`\``);
        break;
      }
      case "divider": {
        parts.push("---");
        break;
      }
      case "image": {
        if (d.url) {
          parts.push(`![${d.caption || d.alt || "görsel"}](${d.url})`);
        }
        break;
      }
      case "file": {
        if (d.url) {
          parts.push(`[📎 ${d.fileName || d.caption || "Dosya"}](${d.url})`);
        }
        break;
      }
      case "embed": {
        if (d.source || d.embed) {
          parts.push(d.source || d.embed);
        }
        break;
      }
      case "bookmark": {
        if (d.url) {
          parts.push(d.title ? `[${d.title}](${d.url})` : d.url);
        }
        break;
      }
      case "table": {
        if (Array.isArray(d.content) && d.content.length > 0) {
          const rows: string[][] = d.content.map((row: any[]) =>
            (Array.isArray(row) ? row : []).map((cell: any) => {
              if (typeof cell === "string") return stripHtmlTags(cell).replace(/\|/g, "\\|");
              if (cell && Array.isArray(cell.blocks)) {
                return cell.blocks
                  .map((cid: string) => {
                    const cb = byId.get(cid);
                    return cb ? richTextToMarkdown((cb.data as any)?.text) : "";
                  })
                  .join(" ")
                  .replace(/\|/g, "\\|");
              }
              return "";
            })
          );
          if (rows.length > 0 && rows[0].length > 0) {
            const mdRows = [
              `| ${rows[0].join(" | ")} |`,
              `| ${rows[0].map(() => "---").join(" | ")} |`,
              ...rows.slice(1).map((r) => `| ${r.join(" | ")} |`),
            ];
            parts.push(mdRows.join("\n"));
          }
        }
        break;
      }
      case "reminder": {
        parts.push(`\`\`\`reminder\n${d.at || ""}\n${d.text || "Hatırlatma"}\n\`\`\``);
        break;
      }
      case "timeslot": {
        parts.push(serializeTimeSlotBlock(d as TimeSlotData));
        break;
      }
      case "drawing": {
        parts.push(`\`\`\`drawing\n${d.raw || "{}"}\n\`\`\``);
        break;
      }
      case "mindmap": {
        parts.push(`\`\`\`mindmap\n${d.raw || ""}\n\`\`\``);
        break;
      }
      case "outline": {
        parts.push(`\`\`\`outline\n${d.raw || ""}\n\`\`\``);
        break;
      }
      case "audio": {
        if (d.url) {
          parts.push(`[🔊 ${d.fileName || d.caption || "Ses"}](${d.url})`);
        }
        break;
      }
      case "video": {
        if (d.url) {
          parts.push(`[🎬 ${d.fileName || d.caption || "Video"}](${d.url})`);
        }
        break;
      }
      case "database": {
        const title = richTextToPlain(d.title).trim() || "Veritabanı";
        parts.push(`### ${title}`);
        break;
      }
      default: {
        const text = richTextToMarkdown(d.text);
        if (text) parts.push(text);
        break;
      }
    }
  }

  // Group consecutive list items tightly with single newline, others with blank line
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const cur = parts[i];
    const prev = out[out.length - 1];
    const curIsList = /^\s*(?:[-*+]|\d+[.)])\s/.test(cur);
    const prevIsList = prev !== undefined && /^\s*(?:[-*+]|\d+[.)])\s/.test(prev);
    if (out.length === 0) {
      out.push(cur);
    } else if (curIsList && prevIsList) {
      out[out.length - 1] = `${prev}\n${cur}`;
    } else {
      out.push(cur);
    }
  }

  return out.join("\n\n").trim();
}

/**
 * Append Markdown or plain text onto an existing note content (works on both
 * Blok JSON and legacy Markdown, always keeping embedded comments at the end).
 */
export function appendTextToBlokContent(raw: string, addition: string): string {
  const cleanAdd = (addition || "").trim();
  if (!cleanAdd) return raw || "";

  const doc = parseBlokContent(raw);
  if (doc) {
    const addedDoc = markdownToBlokDataSync(cleanAdd);
    const merged: BlokDocument = {
      ...doc,
      time: Date.now(),
      blocks: [...doc.blocks, ...addedDoc.blocks],
    };
    return serializeBlokContent(merged);
  }

  if (!raw || !raw.trim()) {
    return serializeBlokContent(markdownToBlokDataSync(cleanAdd));
  }

  // Legacy Markdown string fallback
  const marker = raw.search(/<!--\s*inkwell:comments:start\s*-->/i);
  return marker >= 0
    ? `${raw.slice(0, marker).trimEnd()}\n\n${cleanAdd}\n\n${raw.slice(marker)}`
    : `${raw.trimEnd()}\n\n${cleanAdd}`;
}
