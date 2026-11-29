// Shared isomorphic helpers for typed tags (plain, habit, timelog) and
// parenthesized block tag values: `#etiket`, `#etiket(true)`, `#etiket(25)`, `#kodlama(45)`.

export type TagType = "plain" | "habit" | "timelog";
export type HabitValueType = "boolean" | "number";

export interface TagCustomField {
  /** Single custom field type for habit tags: true/false or numeric. */
  valueType: HabitValueType;
  /** Optional human-readable label (e.g. "Sayfa", "Mesafe"). */
  name?: string;
  /** Optional unit shown alongside numeric values (e.g. "sayfa", "km", "bardak"). */
  unit?: string;
}

export interface TypedTagLike {
  name: string;
  tag_type?: TagType | null;
  custom_field?: TagCustomField | null;
}

export interface TagOccurrence {
  /** Normalized lowercase tag name without '#'. */
  tag: string;
  /** Raw text inside parentheses, or null if no parentheses were provided. */
  rawValue: string | null;
  /** Full matched token, e.g. `#koşu(true)` or `#genel`. */
  raw: string;
  /** Start index inside the scanned text. */
  index: number;
}

export const TAG_TYPES: ReadonlyArray<TagType> = ["plain", "habit", "timelog"];

export const TAG_TYPE_LABELS: Record<TagType, string> = {
  plain: "Düz Metin",
  habit: "Alışkanlık",
  timelog: "Timelog",
};

export const TAG_TYPE_DESCRIPTIONS: Record<TagType, string> = {
  plain: "Standart etiket. Bloğa eklendiğinde herhangi bir değer gerekmez.",
  habit: "Not içinden günlük takip edilir. Bloğa eklendiğinde parantez içinde değer girilir.",
  timelog: "Süre takibi etiketi. Bloğa eklendiğinde dakika cinsinden sayısal değer girilir.",
};

/**
 * Matches `#tag` and `#tag(value)` tokens preceded by start-of-string or whitespace.
 * Group 1: tag name
 * Group 2: optional value inside straight parentheses `(...)`
 */
export const TAG_WITH_VALUE_RE =
  /(?<!\S)#([a-zA-Z0-9_\-ğüşıöçĞÜŞİÖÇ]+)(?:\(([^()\n]*)\))?(?=$|[\s.,;:!?\]})"'])/gu;

/** Normalize a user-supplied tag name into a clean lowercase slug-like token. */
export function normalizeTagName(raw: string): string {
  return String(raw || "")
    .replace(/^#+/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_\-ğüşıöç]/gi, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function normalizeTagType(raw: unknown): TagType {
  if (raw === "habit" || raw === "timelog" || raw === "plain") return raw;
  return "plain";
}

export function normalizeTagCustomField(
  tagType: TagType,
  raw: unknown
): TagCustomField | null {
  if (tagType !== "habit") return null;
  if (!raw || typeof raw !== "object") {
    return { valueType: "boolean" };
  }
  const obj = raw as Record<string, unknown>;
  const valueType: HabitValueType = obj.valueType === "number" ? "number" : "boolean";
  const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 48) : "";
  const unit = typeof obj.unit === "string" ? obj.unit.trim().slice(0, 24) : "";
  const out: TagCustomField = { valueType };
  if (name) out.name = name;
  if (valueType === "number" && unit) out.unit = unit;
  return out;
}

export function tagRequiresValue(tag?: Pick<TypedTagLike, "tag_type"> | null): boolean {
  const t = normalizeTagType(tag?.tag_type);
  return t === "habit" || t === "timelog";
}

export function parseBooleanHabitValue(raw: string | null | undefined): boolean | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().toLowerCase();
  if (s === "true" || s === "evet" || s === "1" || s === "yes" || s === "✓" || s === "x") {
    return true;
  }
  if (s === "false" || s === "hayır" || s === "hayir" || s === "0" || s === "no") {
    return false;
  }
  return null;
}

export function parseNumericTagValue(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw)
    .trim()
    .replace(/\s*(dk|dak|dakika|min|m)$/i, "")
    .replace(",", ".");
  if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return n;
}

export interface TagValueValidationResult {
  ok: boolean;
  canonical: string | null;
  error?: string;
}

/** Validate and canonicalize a block tag value based on the tag's configured type & custom field. */
export function validateTagValue(
  tagType: TagType,
  customField: TagCustomField | null | undefined,
  rawValue: string
): TagValueValidationResult {
  if (tagType === "plain") {
    const trimmed = String(rawValue || "").trim();
    return { ok: true, canonical: trimmed ? trimmed : null };
  }

  if (tagType === "timelog") {
    const num = parseNumericTagValue(rawValue);
    if (num === null || num <= 0) {
      return { ok: false, canonical: null, error: "Timelog için dakika cinsinden pozitif bir sayı girin." };
    }
    return { ok: true, canonical: String(Math.round(num * 100) / 100) };
  }

  // habit
  const fieldType: HabitValueType = customField?.valueType === "number" ? "number" : "boolean";
  if (fieldType === "boolean") {
    const parsed = parseBooleanHabitValue(rawValue);
    if (parsed === null) {
      return { ok: false, canonical: null, error: "Alışkanlık değeri true veya false olmalıdır." };
    }
    return { ok: true, canonical: parsed ? "true" : "false" };
  }

  const num = parseNumericTagValue(rawValue);
  if (num === null || num < 0) {
    return { ok: false, canonical: null, error: "Geçerli bir sayısal değer girin." };
  }
  return { ok: true, canonical: String(Math.round(num * 100) / 100) };
}

/** Format `#tag` or `#tag(value)` cleanly for insertion into a block. */
export function formatTagWithValue(tagName: string, value?: string | null): string {
  const clean = normalizeTagName(tagName);
  if (!clean) return "";
  const val = value !== undefined && value !== null ? String(value).trim() : "";
  return val ? `#${clean}(${val})` : `#${clean}`;
}

/** Scan plain text and return all `#tag` and `#tag(value)` occurrences in order. */
export function parseTagOccurrences(text: string): TagOccurrence[] {
  if (!text) return [];
  const out: TagOccurrence[] = [];
  const re = new RegExp(TAG_WITH_VALUE_RE.source, "gu");
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const tag = m[1].toLowerCase();
    const rawValue = m[2] !== undefined ? m[2].trim() : null;
    out.push({
      tag,
      rawValue: rawValue === "" ? null : rawValue,
      raw: m[0],
      index: m.index,
    });
  }
  return out;
}

/** Extract unique lowercase tag names from plain text (supports both `#tag` and `#tag(value)`). */
export function extractTagNamesFromText(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const occ of parseTagOccurrences(text)) {
    if (!seen.has(occ.tag)) {
      seen.add(occ.tag);
      out.push(occ.tag);
    }
  }
  return out;
}

/** Format a parenthesized tag value for compact display inside rendered blocks. */
export function formatDisplayTagValue(
  rawValue: string,
  tag?: Pick<TypedTagLike, "tag_type" | "custom_field"> | null
): string {
  const type = normalizeTagType(tag?.tag_type);
  if (type === "timelog") {
    const n = parseNumericTagValue(rawValue);
    return n !== null ? `${n} dk` : rawValue;
  }
  if (type === "habit") {
    if (tag?.custom_field?.valueType === "number") {
      const unit = tag.custom_field.unit ? ` ${tag.custom_field.unit}` : "";
      return `${rawValue}${unit}`;
    }
    const b = parseBooleanHabitValue(rawValue);
    if (b === true) return "✓";
    if (b === false) return "✕";
  }
  return rawValue;
}
