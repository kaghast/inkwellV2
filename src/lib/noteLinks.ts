// Web links inside a note, whatever block they sit in. Used to look for dead links.
import { parseBlokContent } from "./blokContent";

const URL_IN_TEXT = /https?:\/\/[^\s"'<>\\\]]+/gi;
const LINK_KEYS = new Set(["url", "href", "source", "link"]);
/** Blocks whose URL is a file or a picture, not a page someone would visit. */
const FILE_BLOCKS = new Set(["image", "file", "audio", "video", "drawing"]);
/** Pictures that belong to a link's preview. */
const PREVIEW_KEYS = new Set(["image", "favicon", "thumbnail", "cover"]);
const MAX_URL = 2000;

/** Same page for checking purposes: without the #fragment. "" when it is not a web address. */
export function linkKey(raw: string): string {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    u.hash = "";
    const s = u.toString();
    return s.length <= MAX_URL ? s : "";
  } catch {
    return "";
  }
}

/** Drop sentence punctuation and a closing bracket that was not opened inside the address. */
function trimUrl(url: string): string {
  let s = url;
  for (;;) {
    const last = s.slice(-1);
    if (/[.,;:!?*_`|]/.test(last)) s = s.slice(0, -1);
    else if (last === ")" && s.split(")").length > s.split("(").length) s = s.slice(0, -1);
    else return s;
  }
}

export function noteLinks(content: string | null | undefined): string[] {
  if (!content || !/https?:\/\//i.test(content)) return [];
  const found = new Set<string>();
  const add = (raw: string) => {
    const k = linkKey(raw);
    if (k) found.add(k);
  };
  const fromText = (t: string) => {
    for (const m of t.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").match(URL_IN_TEXT) || []) add(trimUrl(m));
  };
  const walk = (v: unknown, key = "") => {
    if (typeof v === "string") {
      if (LINK_KEYS.has(key) && /^https?:\/\/\S+$/i.test(v.trim())) add(v);
      else fromText(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!PREVIEW_KEYS.has(k)) walk(x, k);
  };
  const doc = parseBlokContent(content);
  if (!doc) fromText(content);
  else for (const b of doc.blocks) if (!FILE_BLOCKS.has(b.type || "")) walk(b.data);
  return [...found];
}
