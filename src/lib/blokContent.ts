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
import {
  formatTagWithValue,
  normalizeTagCustomField,
  normalizeTagType,
  type TagCustomField,
  type TagType,
} from "./tagValues";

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

export type SidebarDropItemType = "tag" | "person" | "location" | "sticker" | "phrase";

export interface BlockMetaToken {
  type: SidebarDropItemType;
  label: string;
  text: string;
  id?: string;
}

export interface SidebarDropItem {
  type: SidebarDropItemType;
  label: string;
  text: string;
  id?: string;
  tagType?: TagType;
  customField?: TagCustomField | null;
  value?: string | null;
}

let activeSidebarDragItem: SidebarDropItem | null = null;

/** Track the currently dragged sidebar item so dragOver can highlight individual blocks reliably. */
export function setActiveSidebarDragItem(item: SidebarDropItem | null): void {
  activeSidebarDragItem = item;
}

export function getActiveSidebarDragItem(): SidebarDropItem | null {
  return activeSidebarDragItem;
}

/** Build the canonical display/inline text for a sidebar drag item. */
export function formatSidebarDropText(
  item: Pick<SidebarDropItem, "type" | "label" | "text" | "value">
): string {
  if (item.type === "tag") {
    const clean = String(item.label || item.text || "")
      .replace(/^#/, "")
      .split("(")[0]
      .trim()
      .toLowerCase();
    if (!clean) return "";
    return formatTagWithValue(clean, item.value);
  }
  if (item.type === "person") {
    const clean = String(item.label || item.text || "").replace(/^@/, "").trim().toLowerCase();
    return clean ? `@${clean}` : "";
  }
  if (item.type === "location") {
    const clean = String(item.label || item.text || "").replace(/^📍\s*/, "").trim();
    return clean ? `📍 ${clean}` : "";
  }
  return String(item.text || item.label || "").trim();
}

/** Parse a sidebar drag-and-drop JSON payload into a normalized SidebarDropItem. */
export function parseSidebarDragPayload(rawJson: string): SidebarDropItem | null {
  if (!rawJson || typeof rawJson !== "string") return null;
  try {
    const payload = JSON.parse(rawJson);
    if (!payload || typeof payload !== "object") return null;
    const rawType = String(payload.type || payload.filterType || "").toLowerCase();
    if (
      rawType !== "tag" &&
      rawType !== "person" &&
      rawType !== "location" &&
      rawType !== "sticker" &&
      rawType !== "phrase"
    ) {
      return null;
    }
    const type = rawType as SidebarDropItemType;
    const rawName = payload.name || payload.label || payload.filterValue || payload.itemId || "";
    const label = String(rawName).trim();
    if (!label && !payload.content && !payload.phrase) return null;

    if (type === "tag") {
      const clean = label.replace(/^#/, "").split("(")[0].trim().toLowerCase();
      if (!clean) return null;
      const tagType = normalizeTagType(payload.tag_type || payload.tagType);
      const customField = normalizeTagCustomField(tagType, payload.custom_field || payload.customField);
      const val = typeof payload.value === "string" && payload.value.trim() ? payload.value.trim() : null;
      return {
        type,
        label: clean,
        text: formatTagWithValue(clean, val),
        id: payload.tag_id || payload.itemId,
        tagType,
        customField,
        ...(val ? { value: val } : {}),
      };
    }
    if (type === "person") {
      const clean = label.replace(/^@/, "").trim().toLowerCase();
      if (!clean) return null;
      return { type, label: clean, text: `@${clean}`, id: payload.person_id || payload.itemId };
    }
    if (type === "location") {
      const clean = label.replace(/^📍\s*/, "").trim() || "Konum";
      return {
        type,
        label: clean,
        text: `📍 ${clean}`,
        id: payload.location_id || payload.itemId,
      };
    }
    if (type === "sticker") {
      const content = String(payload.content || label).trim();
      if (!content) return null;
      return { type, label: label || content, text: content, id: payload.sticker_id || payload.itemId };
    }
    // phrase
    const phraseText = String(payload.phrase || payload.content || label).trim();
    if (!phraseText) return null;
    return { type, label: label || phraseText, text: phraseText, id: payload.phrase_id || payload.itemId };
  } catch {
    return null;
  }
}

type DragEventLike = { dataTransfer: DataTransfer | null };

/** A side bar item (not a file or a link) is being dragged. */
export function isSidebarDragEvent(e: DragEventLike): boolean {
  return Boolean(activeSidebarDragItem) || Array.from(e.dataTransfer?.types || []).includes("application/json");
}

/** The side bar item of a drop event, or null when something else was dropped. Ends the drag. */
export function takeDroppedSidebarItem(e: DragEventLike): SidebarDropItem | null {
  const item = parseSidebarDragPayload(e.dataTransfer?.getData("application/json") || "") || activeSidebarDragItem;
  activeSidebarDragItem = null;
  return item;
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
    if (Array.isArray(d.inkwellTokens) && d.inkwellTokens.length > 0) return true;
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

/** The link of a paragraph that holds nothing but one titled http(s) link. */
function soleLink(rt: unknown): { url: string; title: string } | null {
  if (Array.isArray(rt)) {
    const segs = rt.filter((x: any) => String(x?.text ?? "").trim() !== "");
    const href = segs[0]?.marks?.link?.href;
    if (segs.length !== 1 || typeof href !== "string" || !/^https?:\/\//i.test(href)) return null;
    return { url: href, title: String(segs[0].text).trim() };
  }
  const m = String(rt || "").trim().match(/^<a\s+href="(https?:\/\/[^"\s]+)"[^>]*>([^<]*)<\/a>$/i);
  return m ? { url: m[1].replace(/&amp;/g, "&"), title: m[2].trim() } : null;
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
      // A paragraph that is only a titled link ([Title](url)) is a bookmark too, so a
      // bookmark saved with its page title comes back as a bookmark.
      const lone = soleLink((b.data as any)?.text);
      if (lone && !matchEmbedUrl(lone.url)) {
        result.push({ id: b.id || blokBlockId("bmk"), type: "bookmark", data: lone.title && lone.title !== lone.url ? lone : { url: lone.url } });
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
        // Any other link on its own line is a bookmark (shown as a preview card)
        result.push({ id: b.id || blokBlockId("bmk"), type: "bookmark", data: { url: plain } });
        continue;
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

    if (Array.isArray(d.inkwellTokens) && d.inkwellTokens.length > 0) {
      const tokenText = d.inkwellTokens
        .map((tok: any) => (tok && typeof tok.text === "string" ? tok.text.trim() : ""))
        .filter(Boolean)
        .join(" ");
      if (tokenText) lines.push(tokenText);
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

    if (Array.isArray(d.inkwellTokens) && d.inkwellTokens.length > 0) {
      const tokenLine = d.inkwellTokens
        .map((tok: any) => (tok && typeof tok.text === "string" ? tok.text.trim() : ""))
        .filter(Boolean)
        .join(" ");
      if (tokenLine) parts.push(tokenLine);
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

/**
 * Append a pure plain-text paragraph block directly into `doc.blocks`.
 * Used when adding a comment to a note so every piece of content lives as a native block
 * in plain text (no markdown parsing, no quote/comment wrappers).
 */
export function appendPlainTextBlockToBlokContent(
  raw: string,
  plainText: string,
  contentMode?: string | null
): string {
  const cleaned = (plainText || "").replace(/\r\n/g, "\n").trim();
  if (!cleaned) return raw || "";

  const doc =
    parseBlokContent(raw) ||
    convertLegacyModeContentToBlokDoc(raw, contentMode);

  // Split by blank lines into clean plain-text paragraph blocks (single newlines stay in block text)
  const chunks = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const newBlocks: OutputBlockData[] = (chunks.length > 0 ? chunks : [cleaned]).map((chunk) => ({
    id: blokBlockId("p"),
    type: "paragraph",
    data: {
      text: [{ text: chunk }],
    },
  }));

  const merged: BlokDocument = {
    ...doc,
    time: Date.now(),
    blocks: [...doc.blocks, ...newBlocks],
  };

  return serializeBlokContent(merged);
}

const INLINE_TEXT_BLOCK_TYPES = new Set([
  "paragraph",
  "header",
  "list",
  "quote",
  "callout",
  "toggle",
]);

function appendTokenToRichText(existing: unknown, tokenText: string): RichTextSegment[] {
  const cleanToken = tokenText.trim();
  if (!cleanToken) return Array.isArray(existing) ? (existing as RichTextSegment[]) : [];

  let segments: RichTextSegment[];
  if (Array.isArray(existing)) {
    segments = existing
      .map((s) => (typeof s === "string" ? { text: s } : ({ ...(s as RichTextSegment) })))
      .filter((s) => s && typeof s.text === "string");
  } else if (typeof existing === "string" && existing.trim()) {
    segments = [{ text: existing.includes("<") ? stripHtmlTags(existing) : existing }];
  } else {
    segments = [];
  }

  const currentPlain = segments.map((s) => s.text).join("");
  if (!currentPlain.trim()) {
    return [{ text: cleanToken }];
  }

  const needsSpace = !/\s$/.test(currentPlain);
  const suffix = (needsSpace ? " " : "") + cleanToken;

  // Append onto the last unmarked segment if possible, otherwise push a clean segment
  const last = segments[segments.length - 1];
  if (last && (!last.marks || Object.keys(last.marks).length === 0)) {
    segments[segments.length - 1] = { ...last, text: last.text + suffix };
  } else {
    segments.push({ text: suffix });
  }
  return segments;
}

/** Only dropped items on this line: #tags, @people, 📍 places and emojis. */
function isItemLine(text: string): boolean {
  return !text
    .replace(/📍\s*[^#@📍]+/gu, " ")
    .replace(/(^|\s)[#@][\p{L}\p{N}_/-]+(?:\([^()\n]*\))?/gu, " ")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, " ")
    .trim();
}

/** The token as a word of its own: "#gez" is not in "#gezi". */
function hasToken(text: string, token: string): boolean {
  const escaped = token.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\s)${escaped}(?![\\p{L}\\p{N}_/-])`, "u").test(text.toLowerCase());
}

const isDedupedItem = (type: SidebarDropItemType, value?: string | null) =>
  type === "person" || type === "location" || (type === "tag" && !value);

function withLocationId(data: Record<string, any>, id: string | undefined): Record<string, any> {
  if (!id) return data;
  const prev: string[] = Array.isArray(data.inkwellLocationIds) ? data.inkwellLocationIds.filter((x: unknown) => typeof x === "string") : [];
  return prev.includes(id) ? data : { ...data, inkwellLocationIds: [...prev, id] };
}

/**
 * Write an item on the note's last line. Items share one line; a phrase, or an
 * item after ordinary text, starts a new one. Empty lines at the end are used up.
 */
function appendItemLine(
  blocks: OutputBlockData[],
  item: { type: SidebarDropItemType; text: string; id?: string; value?: string | null },
  newBlockId = blokBlockId("p")
): { blocks: OutputBlockData[]; blockId: string; alreadyPresent: boolean } {
  const locId = item.type === "location" && item.id ? String(item.id) : undefined;
  const last = blocks[blocks.length - 1];
  const lastText = last && last.type === "paragraph" && !last.parent ? richTextToPlain((last.data as any)?.text).trim() : null;
  if (last?.id && lastText !== null && (lastText === "" || (item.type !== "phrase" && isItemLine(lastText)))) {
    const alreadyPresent = isDedupedItem(item.type, item.value) && hasToken(lastText, item.text);
    const data: Record<string, any> = { ...(last.data as any) };
    if (!alreadyPresent) data.text = appendTokenToRichText(data.text, item.text);
    return { blocks: [...blocks.slice(0, -1), { ...last, data: withLocationId(data, locId) }], blockId: last.id, alreadyPresent };
  }
  const id = newBlockId;
  return {
    blocks: [...blocks, { id, type: "paragraph", data: withLocationId({ text: [{ text: item.text }] }, locId) }],
    blockId: id,
    alreadyPresent: false,
  };
}

/**
 * Items once dropped on a picture, drawing or other block without text were
 * kept in a hidden field (`inkwellTokens`) the editor cannot show. Moves them
 * to the note's last line. The line gets the same id each time, so a place on
 * it is recognised after an edit (keepLocationIds).
 */
export function liftBlockTokens(doc: BlokDocument): BlokDocument {
  const tokens: BlockMetaToken[] = [];
  let blocks = doc.blocks.map((b) => {
    const d: any = b.data || {};
    if (!Array.isArray(d.inkwellTokens)) return b;
    const { inkwellTokens, ...data } = d;
    tokens.push(...inkwellTokens.filter((t: any) => t && typeof t.text === "string" && t.text.trim()));
    return { ...b, data };
  });
  if (!tokens.length) return doc;
  const source = doc.blocks.find((b) => Array.isArray((b.data as any)?.inkwellTokens));
  tokens.forEach((t, i) => {
    blocks = appendItemLine(blocks, { ...t, text: t.text.trim() }, source?.id ? `items_${source.id}_${i}` : undefined).blocks;
  });
  return { ...doc, blocks };
}

/**
 * Add a sidebar item (#tag, @person, 📍 location, emoji/sticker, or phrase) to a
 * note: into the text of the target block when it has text, else (picture,
 * drawing, table…, or no target) on the note's last line.
 */
export function applySidebarItemToBlock(
  raw: string,
  targetBlockId: string | null,
  item: SidebarDropItem,
  contentMode?: string | null
): {
  content: string;
  blockId: string;
  addedText: string;
  locationId?: string;
  alreadyPresent?: boolean;
} {
  const tokenText = formatSidebarDropText(item);
  const parsed =
    parseBlokContent(raw) ||
    convertLegacyModeContentToBlokDoc(raw, contentMode);
  // Guarantee stable block IDs
  const doc = liftBlockTokens({ ...parsed, blocks: parsed.blocks.map((b) => (b.id ? b : { ...b, id: blokBlockId() })) });

  if (!tokenText) {
    return { content: serializeBlokContent(doc), blockId: targetBlockId || "", addedText: "" };
  }

  const locId = item.type === "location" && item.id ? String(item.id) : undefined;
  const target = targetBlockId ? doc.blocks.find((b) => b.id === targetBlockId) : undefined;
  let result: { blocks: OutputBlockData[]; blockId: string; alreadyPresent: boolean };

  if (target?.id && (INLINE_TEXT_BLOCK_TYPES.has(target.type) || target.type === "reminder")) {
    const data: Record<string, any> = { ...(target.data as any) };
    const plain = richTextToPlain(data.text).trim();
    const alreadyPresent = isDedupedItem(item.type, item.value) && hasToken(plain, tokenText);
    if (!alreadyPresent) {
      data.text = target.type === "reminder" ? `${plain} ${tokenText}`.trim() : appendTokenToRichText(data.text, tokenText);
    }
    const next = { ...target, data: withLocationId(data, locId) };
    result = { blocks: doc.blocks.map((b) => (b === target ? next : b)), blockId: target.id, alreadyPresent };
  } else {
    result = appendItemLine(doc.blocks, { type: item.type, text: tokenText, id: item.id, value: item.value });
  }

  return {
    content: serializeBlokContent({ ...doc, time: Date.now(), blocks: result.blocks }),
    blockId: result.blockId,
    addedText: tokenText,
    locationId: locId,
    alreadyPresent: result.alreadyPresent,
  };
}

/**
 * The editor drops fields it does not know when it saves. Puts the place ids of
 * the previous version back on blocks that still show a 📍 place.
 */
export function keepLocationIds(blocks: OutputBlockData[], previousRaw: string | null | undefined): OutputBlockData[] {
  const ids = new Map<string, string[]>();
  const previous = parseBlokContent(previousRaw);
  for (const b of previous ? liftBlockTokens(previous).blocks : []) {
    const own = (b.data as any)?.inkwellLocationIds;
    if (b.id && Array.isArray(own) && own.length) ids.set(b.id, own);
  }
  if (!ids.size) return blocks;
  return blocks.map((b) => {
    const own = b.id ? ids.get(b.id) : undefined;
    return own && richTextToPlain((b.data as any)?.text).includes("📍") ? { ...b, data: { ...(b.data as any), inkwellLocationIds: own } } : b;
  });
}

/** Extract all location IDs attached to any block inside a note (via inkwellLocationIds or inkwellTokens). */
export function extractBlockLocationIds(raw?: string | null): string[] {
  const doc = parseBlokContent(raw);
  if (!doc) return [];
  const ids = new Set<string>();
  for (const b of doc.blocks) {
    const d: any = b.data || {};
    if (Array.isArray(d.inkwellLocationIds)) {
      for (const id of d.inkwellLocationIds) {
        if (typeof id === "string" && id.trim()) ids.add(id.trim());
      }
    }
    if (Array.isArray(d.inkwellTokens)) {
      for (const tok of d.inkwellTokens) {
        if (tok && tok.type === "location" && typeof tok.id === "string" && tok.id.trim()) {
          ids.add(tok.id.trim());
        }
      }
    }
  }
  return Array.from(ids);
}
