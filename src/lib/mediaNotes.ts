// Media notes: a bookmark, a single image or several images. Each has a fixed
// built-in type (see objectTypes.ts) and its own look in note lists. The type
// follows the content: a note that is mostly a link or pictures gets it when
// it is saved, unless the user picked another type.
import { imageEditOf, type ImageEdit } from "./imageEdit";
import { parseBlokContent, ensureBlokJsonSync, richTextToPlain } from "./blokContent";
import { BOOKMARK_TYPE_ID, GALLERY_TYPE_ID, IMAGE_TYPE_ID, PLAIN_TYPE_ID, isMediaType } from "./objectTypes";

export interface MediaImage {
  url: string;
  caption: string;
  /** Crop, turn and colours given in the editor. */
  edit?: ImageEdit;
}

export interface MediaLink {
  url: string;
  title: string;
  description: string;
  image: string;
}

export interface NoteMedia {
  images: MediaImage[];
  links: MediaLink[];
  /** Text besides the links and pictures, without #tags and @people. */
  text: string;
  /** The note has blocks that are neither text, links nor pictures (tasks, tables, files…). */
  other: boolean;
  /** The first block with content is a link. */
  linkFirst: boolean;
}

/** Longer texts make the note an article with pictures (or links), not a media note. */
const IMAGE_TEXT_MAX = 300;
const BOOKMARK_TEXT_MAX = 600;

const TEXT_BLOCKS = new Set(["paragraph", "header", "quote", "callout"]);
const SILENT_BLOCKS = new Set(["divider", "spacer"]);
const TOKENS = /(^|\s)[#@][\p{L}\p{N}_-]+/gu;

const isHttp = (u: string) => /^https?:\/\//i.test(u);
const isImageUrl = (u: string) => isHttp(u) || /^\/(?!\/)/.test(u);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function noteMedia(content: string | null | undefined): NoteMedia {
  const out: NoteMedia = { images: [], links: [], text: "", other: false, linkFirst: false };
  if (!content || !content.trim()) return out;
  const doc = parseBlokContent(content) || parseBlokContent(ensureBlokJsonSync(content));
  const texts: string[] = [];
  for (const b of doc?.blocks || []) {
    const d: any = b.data || {};
    if (b.type === "image") {
      const url = str(d.url) || str(d.file?.url);
      if (isImageUrl(url)) out.images.push({ url, caption: richTextToPlain(d.caption).trim() || str(d.alt), edit: imageEditOf(d) });
    } else if (b.type === "bookmark" || b.type === "embed") {
      const url = str(b.type === "embed" ? d.source : d.url);
      if (!isHttp(url)) continue;
      if (!out.links.length && !out.images.length && !texts.length) out.linkFirst = true;
      const image = str(d.image) || str(d.image?.url);
      out.links.push({ url, title: str(d.title), description: str(d.description), image: isHttp(image) ? image : "" });
    } else if (TEXT_BLOCKS.has(b.type || "")) {
      const t = richTextToPlain(d.text).replace(TOKENS, " ").replace(/\s+/g, " ").trim();
      if (t) texts.push(t);
    } else if (!SILENT_BLOCKS.has(b.type || "")) {
      out.other = true;
    }
  }
  out.text = texts.join(" ");
  return out;
}

/**
 * Block of a media note that takes an item dropped on its card. Tags, people
 * and places are attached to the first picture or link; emojis and phrases are
 * text, so they get a paragraph of their own (null).
 */
export function mediaDropBlockId(content: string | null | undefined, itemType: string): string | null {
  if (itemType === "sticker" || itemType === "phrase") return null;
  const doc = parseBlokContent(content || "");
  return doc?.blocks.find((b) => b.type === "image" || b.type === "bookmark" || b.type === "embed")?.id || null;
}

/** The media type a note's content calls for, or null when it is an ordinary note. */
export function mediaTypeOf(content: string | null | undefined): string | null {
  const m = noteMedia(content);
  if (m.other) return null;
  if (m.images.length && !m.links.length && m.text.length <= IMAGE_TEXT_MAX) {
    return m.images.length === 1 ? IMAGE_TYPE_ID : GALLERY_TYPE_ID;
  }
  if (m.linkFirst && m.links.length === 1 && !m.images.length && m.text.length <= BOOKMARK_TEXT_MAX) return BOOKMARK_TYPE_ID;
  return null;
}

/**
 * Type of a note after its content was edited and the type was left alone
 * (null = plain). One picture becomes several and back; a plain note turns
 * into a media note only by this edit, so a type reset by hand stays reset.
 */
export function mediaTypeAfterEdit(current: string | null, before: string, after: string): string | null {
  if (before === after) return current;
  if (!current || current === PLAIN_TYPE_ID) {
    const next = mediaTypeOf(after);
    return next && !mediaTypeOf(before) ? next : current;
  }
  if (!isMediaType(current)) return current;
  const m = noteMedia(after);
  if (current === BOOKMARK_TYPE_ID) return m.links.length ? current : mediaTypeOf(after);
  if (m.images.length) return m.images.length === 1 ? IMAGE_TYPE_ID : GALLERY_TYPE_ID;
  return mediaTypeOf(after);
}
