// Tags (and, with an AI model, one area) for notes made automatically from a
// pasted bookmark or image. Pure: rules, the model prompt and reply parsing.

export interface AutoTagInput {
  kind: "bookmark" | "image" | "text";
  title: string;
  url?: string | null;
  site?: string | null;
  description?: string | null;
  fileName?: string | null;
  contentType?: string | null;
  /** Text read from the image (OCR), when a model read it. */
  imageText?: string | null;
}

export interface AreaChoice {
  area_id: string;
  /** Full path, e.g. "İş / Müşteriler". */
  path: string;
  description?: string | null;
}

const TAG_TOKEN = /^[\p{L}\p{N}_-]+$/u;
export const AUTO_TAG_MARKER = "### OTOMATIK_ETIKET";

/** "Yapay Zekâ" → "yapay-zekâ"; returns "" for anything that is not a valid tag. */
export function normalizeTag(raw: string): string {
  const t = String(raw || "")
    .replace(/^#+/, "")
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}_-]/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return t && t.length <= 40 && TAG_TOKEN.test(t) ? t : "";
}

const uniq = (xs: string[]) => Array.from(new Set(xs.filter(Boolean)));

function hostOf(url?: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

// Well-known sites → a tag describing what the link is
const SITE_TAGS: Array<[RegExp, string]> = [
  [/(^|\.)(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|twitch\.tv)$/, "video"],
  [/(^|\.)(github\.com|gitlab\.com|bitbucket\.org|stackoverflow\.com|stackexchange\.com|npmjs\.com|pypi\.org)$/, "yazılım"],
  [/(^|\.)(medium\.com|substack\.com|dev\.to|hashnode\.com)$/, "makale"],
  [/(^|\.)(arxiv\.org|doi\.org|scholar\.google\.com|researchgate\.net|ieee\.org|acm\.org|springer\.com|sciencedirect\.com)$/, "akademik"],
  [/(^|\.)(wikipedia\.org|wikiwand\.com)$/, "ansiklopedi"],
  [/(^|\.)(twitter\.com|x\.com|linkedin\.com|instagram\.com|facebook\.com|threads\.net|reddit\.com|bsky\.app|mastodon\.social)$/, "sosyal-medya"],
  [/(^|\.)(amazon\.[a-z.]+|trendyol\.com|hepsiburada\.com|n11\.com|etsy\.com|aliexpress\.com|ebay\.[a-z.]+)$/, "alışveriş"],
  [/(^|\.)(spotify\.com|soundcloud\.com|music\.apple\.com)$/, "müzik"],
  [/(^|\.)(podcasts\.apple\.com|podcasts\.google\.com|overcast\.fm)$/, "podcast"],
  [/(^|\.)(docs\.google\.com|notion\.so|dropbox\.com|drive\.google\.com|onedrive\.live\.com)$/, "doküman"],
  [/(^|\.)(maps\.google\.com|maps\.apple\.com|openstreetmap\.org)$/, "harita"],
  [/(^|\.)(udemy\.com|coursera\.org|edx\.org|khanacademy\.org|btkakademi\.gov\.tr)$/, "eğitim"],
  [/(^|\.)(figma\.com|dribbble\.com|behance\.net)$/, "tasarım"],
  [/(^|\.)(bbc\.(com|co\.uk)|cnn\.com|reuters\.com|nytimes\.com|theguardian\.com|hurriyet\.com\.tr|ntv\.com\.tr|bbc\.com\.tr|sozcu\.com\.tr|milliyet\.com\.tr|aa\.com\.tr)$/, "haber"],
];

/** Escaped word match that works with Turkish letters. */
function mentions(haystack: string, word: string): boolean {
  if (word.length < 3) return false;
  const w = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/-/g, "[-\\s]");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${w}([^\\p{L}\\p{N}]|$)`, "iu").test(haystack);
}

/**
 * Rule-based tags, used when no AI model is set up (or it fails): what kind of
 * thing it is, what the site is known for, and the user's own tags that the
 * title or description mention.
 */
export function ruleTags(input: AutoTagInput, existingTags: string[] = [], max = 5): string[] {
  const out: string[] = [];
  const host = hostOf(input.url);
  if (input.kind === "bookmark") out.push("yer-imi");
  if (input.kind === "image") out.push("görsel");
  for (const [re, tag] of SITE_TAGS) if (host && re.test(host)) out.push(tag);
  if (input.url && /\.pdf($|[?#])/i.test(input.url)) out.push("pdf");
  const name = (input.fileName || "").toLocaleLowerCase("tr-TR");
  if (input.kind === "image" && /(screenshot|ekran[ -_]?g[öo]r[üu]nt[üu]s[üu]|screen[ -_]?shot|ekran-alıntısı|snip)/i.test(name)) out.push("ekran-görüntüsü");
  if (input.kind === "image" && /(diagram|şema|sema|flow|akış)/i.test(name)) out.push("diyagram");
  const haystack = [input.title, input.description, input.site, input.imageText, input.fileName].filter(Boolean).join(" \n ");
  for (const t of existingTags) {
    const n = normalizeTag(t);
    if (n && !out.includes(n) && mentions(haystack, n)) out.push(n);
  }
  return uniq(out.map(normalizeTag)).slice(0, max);
}

/** The model prompt: the item, the user's tags to reuse, and the areas to choose from. */
export function buildAutoTagPrompt(input: AutoTagInput, existingTags: string[], areas: AreaChoice[]): { system: string; prompt: string } {
  const lines = [
    AUTO_TAG_MARKER,
    `Tür: ${input.kind === "bookmark" ? "yer imi (web bağlantısı)" : input.kind === "image" ? "görsel" : "metin"}`,
    `Başlık: ${input.title}`,
  ];
  if (input.url) lines.push(`Adres: ${input.url}`);
  if (input.site) lines.push(`Site: ${input.site}`);
  if (input.description) lines.push(`Açıklama: ${input.description.slice(0, 600)}`);
  if (input.fileName) lines.push(`Dosya adı: ${input.fileName}`);
  if (input.imageText) lines.push(`Görseldeki metin: ${input.imageText.slice(0, 1500)}`);
  lines.push("", "Kullanıcının mevcut etiketleri (uygunsa bunları tercih et):", existingTags.slice(0, 80).join(", ") || "(yok)");
  lines.push("", "Alanlar (yalnızca bu listeden bir area_id seç; hiçbiri uymuyorsa null):");
  if (areas.length === 0) lines.push("(alan yok)");
  for (const a of areas.slice(0, 120)) lines.push(`- ${a.area_id}: ${a.path}${a.description ? ` — ${a.description.slice(0, 80)}` : ""}`);
  lines.push(
    "",
    'Yanıt biçimi: {"tags": ["etiket1", "etiket2"], "area_id": "area_..." | null}',
    "Kurallar: 1-5 etiket; küçük harf, Türkçe, boşluk yerine tire; # işareti yok; içerikle doğrudan ilgili olsun."
  );
  return {
    system: "Bir not uygulamasında yeni notlar için etiket ve tek bir alan seçiyorsun. Yalnızca geçerli JSON döndür.",
    prompt: lines.join("\n"),
  };
}

/** Reads the model reply defensively; an area is kept only if it was offered. */
export function parseAutoTagReply(reply: string, areas: AreaChoice[], max = 5): { tags: string[]; area_id: string | null } | null {
  const m = String(reply || "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: any;
  try {
    j = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const tags = uniq((Array.isArray(j?.tags) ? j.tags : []).map((t: unknown) => normalizeTag(String(t)))).slice(0, max);
  const id = typeof j?.area_id === "string" ? j.area_id.trim() : null;
  const area_id = id && areas.some((a) => a.area_id === id) ? id : null;
  return { tags, area_id };
}

/** Note title for an image: its file name without the extension; generic names get a dated one. */
export function imageTitle(fileName: string | null | undefined, now = new Date()): string {
  const base = String(fileName || "").replace(/\.[a-z0-9]{2,5}$/i, "").trim();
  if (base && !/^(image|img|blob|clipboard|unknown|untitled|yapistirilan-[\d-]+)$/i.test(base)) return base.slice(0, 200);
  const d = now.toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return `Görsel · ${d}`;
}

/** Area paths ("Üst / Alt") for non-archived areas; archived ancestors hide their subtree. */
export function areaChoices(rows: Array<{ areaId: string; parentId: string | null; name: string; description?: string | null; archived: boolean }>): AreaChoice[] {
  const byId = new Map(rows.map((r) => [r.areaId, r]));
  const out: AreaChoice[] = [];
  for (const r of rows) {
    const names: string[] = [];
    let cur: typeof r | undefined = r;
    let hidden = false;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.areaId)) {
      if (cur.archived) hidden = true;
      seen.add(cur.areaId);
      names.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    if (!hidden) out.push({ area_id: r.areaId, path: names.join(" / "), description: r.description || null });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path, "tr"));
}
