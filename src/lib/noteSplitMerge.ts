/**
 * Note Split & Merge Utilities (supports both Blok JSON and legacy Markdown)
 */

import type { OutputBlockData } from "@bloklabs/core";
import {
  blokToPlainText,
  isBlokContent,
  parseBlokContent,
  richTextToPlain,
  serializeBlokContent,
} from "./blokContent";

export const SPLIT_MARKER = "<!-- inkwell:split -->";
const SPLIT_REGEX = /(?:\r?\n|^)\s*<!--\s*inkwell:split\s*-->\s*(?:\r?\n|$)/i;

/**
 * Checks if the given markdown content contains a split marker.
 */
export function hasSplitMarker(content: string): boolean {
  if (!content || isBlokContent(content)) return false;
  return SPLIT_REGEX.test(content) || content.includes(SPLIT_MARKER);
}

/**
 * Splits markdown content at the first split marker.
 * Extracts a sensible title for the second part (from heading or first line).
 */
export function splitNoteContent(
  content: string,
  originalTitle?: string
): { part1: string; part2: string; title2: string } {
  if (!hasSplitMarker(content)) {
    return { part1: content, part2: "", title2: "" };
  }

  const parts = content.split(SPLIT_REGEX);
  const part1 = (parts[0] || "").trim();
  const part2 = parts.slice(1).join("\n\n").trim();

  let title2 = "";
  if (part2) {
    const lines = part2.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length > 0) {
      const firstLine = lines[0];
      const headingMatch = firstLine.match(/^#{1,6}\s+(.+)$/);
      if (headingMatch && headingMatch[1]) {
        title2 = headingMatch[1].trim();
      } else {
        if (firstLine.length <= 60) {
          title2 = firstLine.replace(/^[*-_~`>#\s]+/, "");
        }
      }
    }
  }

  if (!title2) {
    title2 = originalTitle ? originalTitle + " (Bölüm 2)" : "Bölünen Not";
  }

  return { part1, part2, title2 };
}

/**
 * Strips all split markers from content
 */
export function stripSplitMarkers(content: string): string {
  if (!content) return "";
  if (isBlokContent(content)) return content;
  return content.replace(SPLIT_REGEX, "\n\n").trim();
}

/* ------------------------------------------------------------------ */
/* Block/line-based splitting used by the "Notu Böl" mode on cards.    */
/* ------------------------------------------------------------------ */

export type SplitUnitKind = "heading" | "task" | "list" | "quote" | "code" | "table" | "hr" | "text";

/** A piece of a note that is never cut in the middle (a Blok block, line, code block, or table). */
export interface SplitUnit {
  /** Raw markdown or serialized Blok block slice for this unit. */
  raw: string;
  kind: SplitUnitKind;
  /** Short plain-text label for the split preview. */
  preview: string;
  /** Heading level (1-6) for heading units. */
  level?: number;
  /** For task units: whether the box is ticked. */
  checked?: boolean;
  /** Internal Blok blocks belonging to this unit when splitting Blok JSON notes. */
  blokBlocks?: OutputBlockData[];
}

function plainPreview(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt) => `🖼 ${alt || "görsel"}`)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|~~|`/g, "")
    .trim();
}

function classifyLine(line: string): Omit<SplitUnit, "raw"> {
  const t = line.trim();
  const heading = t.match(/^(#{1,6})\s+(.*)$/);
  if (heading) return { kind: "heading", level: heading[1].length, preview: plainPreview(heading[2]) };
  const task = t.match(/^[-*+]\s+\[([ xX])\]\s*(.*)$/);
  if (task) return { kind: "task", checked: task[1] !== " ", preview: plainPreview(task[2]) };
  if (/^([-*_])(\s*\1){2,}$/.test(t)) return { kind: "hr", preview: "" };
  if (/^([-*+]|\d+[.)])\s+/.test(t)) return { kind: "list", preview: plainPreview(t.replace(/^([-*+]|\d+[.)])\s+/, "")) };
  if (t.startsWith(">")) return { kind: "quote", preview: plainPreview(t.replace(/^>+\s?/, "")) };
  return { kind: "text", preview: plainPreview(t) };
}

function classifyBlokBlock(b: OutputBlockData, allBlocks: OutputBlockData[]): SplitUnit {
  const d: any = b.data || {};
  // Collect any descendant blocks (e.g., table cell paragraphs, toggle/callout children)
  const owned: OutputBlockData[] = [b];
  if (b.id) {
    const ownedIds = new Set<string>([b.id]);
    let added = true;
    while (added) {
      added = false;
      for (const candidate of allBlocks) {
        if (candidate.parent && ownedIds.has(candidate.parent) && candidate.id && !ownedIds.has(candidate.id)) {
          ownedIds.add(candidate.id);
          owned.push(candidate);
          added = true;
        }
      }
    }
  }

  const raw = serializeBlokContent({ blocks: owned });

  switch (b.type) {
    case "header":
      return {
        raw,
        kind: "heading",
        level: Number(d.level) || 2,
        preview: richTextToPlain(d.text).trim(),
        blokBlocks: owned,
      };
    case "list":
      if (d.style === "checklist") {
        return {
          raw,
          kind: "task",
          checked: Boolean(d.checked),
          preview: richTextToPlain(d.text).trim(),
          blokBlocks: owned,
        };
      }
      return {
        raw,
        kind: "list",
        preview: richTextToPlain(d.text).trim(),
        blokBlocks: owned,
      };
    case "quote":
    case "callout":
      return { raw, kind: "quote", preview: richTextToPlain(d.text).trim(), blokBlocks: owned };
    case "code":
      return {
        raw,
        kind: "code",
        preview: d.language ? `${d.language} bloğu` : "Kod bloğu",
        blokBlocks: owned,
      };
    case "table": {
      const rowCount = Array.isArray(d.content) ? d.content.length : 0;
      return { raw, kind: "table", preview: `Tablo (${rowCount} satır)`, blokBlocks: owned };
    }
    case "divider":
      return { raw, kind: "hr", preview: "", blokBlocks: owned };
    case "image":
      return { raw, kind: "text", preview: `Görsel: ${d.caption || d.alt || "Görsel"}`, blokBlocks: owned };
    case "mindmap":
      return { raw, kind: "text", preview: "Zihin Haritası bloğu", blokBlocks: owned };
    case "drawing":
      return { raw, kind: "text", preview: "Çizim & Şema bloğu", blokBlocks: owned };
    case "outline":
      return { raw, kind: "list", preview: "Outline bloğu", blokBlocks: owned };
    case "database":
      return { raw, kind: "table", preview: `Veritabanı: ${d.title || "Tablo"}`, blokBlocks: owned };
    case "tabs":
      return { raw, kind: "text", preview: "Sekmeler bloğu", blokBlocks: owned };
    case "column_list":
    case "columns":
      return { raw, kind: "text", preview: "Sütunlar bloğu", blokBlocks: owned };
    case "bookmark":
      return { raw, kind: "text", preview: d.meta?.title || d.link || "Yer imi", blokBlocks: owned };
    case "file":
      return { raw, kind: "text", preview: d.title || d.name || "Dosya eki", blokBlocks: owned };
    case "audio":
      return { raw, kind: "text", preview: d.caption || "Ses kaydı", blokBlocks: owned };
    case "video":
      return { raw, kind: "text", preview: d.caption || "Video", blokBlocks: owned };
    case "reminder":
      return { raw, kind: "text", preview: `Hatırlatma: ${d.text || "Hatırlatma"}`, blokBlocks: owned };
    case "timeslot":
      return { raw, kind: "text", preview: `Zaman dilimi: ${d.title || "Zaman dilimi"}`, blokBlocks: owned };
    default:
      return {
        raw,
        kind: "text",
        preview: richTextToPlain(d.text).trim() || blokToPlainText(raw).slice(0, 80),
        blokBlocks: owned,
      };
  }
}

/**
 * Breaks note content (Blok JSON or Markdown) into cut-able units.
 */
export function splitIntoUnits(content: string): SplitUnit[] {
  const doc = parseBlokContent(content);
  if (doc) {
    const units: SplitUnit[] = [];
    for (const b of doc.blocks) {
      // Child blocks stay bundled with their parent unit
      if (b.parent) continue;
      units.push(classifyBlokBlock(b, doc.blocks));
    }
    return units;
  }

  const lines = (content || "").replace(/\r\n/g, "\n").split("\n");
  const units: SplitUnit[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t || /^<!--\s*inkwell:split\s*-->$/i.test(t)) {
      if (units.length && t === "") units[units.length - 1].raw += "\n";
      i++;
      continue;
    }
    const fence = t.match(/^(```|~~~)/);
    if (fence) {
      const block = [line];
      i++;
      while (i < lines.length) {
        block.push(lines[i]);
        if (lines[i].trim().startsWith(fence[1])) {
          i++;
          break;
        }
        i++;
      }
      const lang = t.slice(3).trim();
      units.push({ raw: block.join("\n"), kind: "code", preview: lang ? `${lang} bloğu` : "Kod bloğu" });
      continue;
    }
    if (t.startsWith("|")) {
      const block = [line];
      i++;
      while (i < lines.length && lines[i].trim().startsWith("|")) block.push(lines[i++]);
      units.push({ raw: block.join("\n"), kind: "table", preview: `Tablo (${block.length} satır)` });
      continue;
    }
    units.push({ raw: line, ...classifyLine(line) });
    i++;
  }
  return units;
}

/** Title for a part that becomes a new note: its heading, a short first line, or a numbered fallback. */
export function titleForPart(units: SplitUnit[], originalTitle: string, partNumber: number): string {
  const first = units.find((u) => u.preview.trim());
  if (first) {
    if (first.kind === "heading") return first.preview.slice(0, 120);
    const text = first.preview.replace(/^[*\-_~`>#\s]+/, "").trim();
    if (text && text.length <= 60 && first.kind !== "code" && first.kind !== "table") return text;
  }
  const base = (originalTitle || "").trim() || "Bölünen Not";
  return `${base} (Bölüm ${partNumber})`;
}

/**
 * Groups units into parts. `cuts` holds unit indexes that start a new part
 * (index 0 is ignored, it always starts the first part).
 */
export function groupUnits(units: SplitUnit[], cuts: Iterable<number>): SplitUnit[][] {
  const starts = new Set<number>([...cuts].filter((c) => c > 0 && c < units.length));
  const parts: SplitUnit[][] = [];
  units.forEach((u, idx) => {
    if (idx === 0 || starts.has(idx)) parts.push([]);
    parts[parts.length - 1].push(u);
  });
  return parts;
}

export function joinUnits(units: SplitUnit[]): string {
  if (units.length === 0) return "";
  if (units.some((u) => Array.isArray(u.blokBlocks))) {
    const blocks: OutputBlockData[] = [];
    for (const u of units) {
      if (u.blokBlocks) blocks.push(...u.blokBlocks);
    }
    return serializeBlokContent({ blocks });
  }
  return units.map((u) => u.raw).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
