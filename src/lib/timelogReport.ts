// Pure aggregation for the timelog report (Reports > Timelog).
// Entries come from GET /api/reports/timelog: one per note of the built-in
// "Timelog" note type, whose created_at / updated_at are the start / end of the
// logged time. Everything here is synchronous so filters and grouping react
// instantly in the browser.

export interface TimelogEntry {
  note_id: string;
  title: string;
  /** Start / end of the logged time, ISO (the note's created_at / updated_at). */
  start?: string;
  end?: string;
  day: string; // YYYY-MM-DD
  minutes: number;
  area_ids: string[];
  /** The note's tags (lowercase, no '#'). */
  tags: string[];
}

export interface TimelogAreaRef {
  area_id: string;
  name: string;
  parent_id: string | null;
}

/** Whole minutes from start to end (ISO strings or Dates); 0 when the end is not after the start. */
export function timelogSpanMinutes(start: string | Date | null | undefined, end: string | Date | null | undefined): number {
  const s = start ? new Date(start).getTime() : NaN;
  const e = end ? new Date(end).getTime() : NaN;
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return 0;
  return Math.round((e - s) / 60000);
}

/** YYYY-MM-DD of a moment in this device's time zone. */
export function localDay(iso: string | Date): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Entries regrouped by the local day of their start, keeping only days inside [from, to]. */
export function withLocalDays(entries: TimelogEntry[], from: string, to: string): TimelogEntry[] {
  return entries
    .map((e) => (e.start ? { ...e, day: localDay(e.start) } : e))
    .filter((e) => (!from || e.day >= from) && (!to || e.day <= to));
}

export type Granularity = "day" | "month" | "quarter";
export type GroupBy = "tag" | "area";

/** Most series drawn as their own colour; the rest fold into "Diğer". */
export const MAX_SERIES = 8;
export const OTHER_KEY = "__other__";
export const NO_AREA_KEY = "__none__";
export const NO_TAG_KEY = "__notag__";

const TR_MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

export function bucketKey(day: string, g: Granularity): string {
  if (g === "day") return day;
  const y = day.slice(0, 4);
  const m = Number(day.slice(5, 7));
  if (g === "month") return `${y}-${String(m).padStart(2, "0")}`;
  return `${y}-Q${Math.ceil(m / 3)}`;
}

export function bucketLabel(key: string, g: Granularity): string {
  if (g === "day") {
    const [, m, d] = key.split("-");
    return `${Number(d)} ${TR_MONTHS[Number(m) - 1]}`;
  }
  if (g === "month") {
    const [y, m] = key.split("-");
    return `${TR_MONTHS[Number(m) - 1]} ${y}`;
  }
  const [y, q] = key.split("-");
  return `${q.replace("Q", "")}. çeyrek ${y}`;
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Every bucket key from `from` to `to` (inclusive), so empty periods still show. */
export function bucketRange(from: string, to: string, g: Granularity, maxBuckets = 400): string[] {
  if (!from || !to || from > to) return [];
  const out: string[] = [];
  let day = from;
  let last = "";
  while (day <= to && out.length < maxBuckets) {
    const k = bucketKey(day, g);
    if (k !== last) {
      out.push(k);
      last = k;
    }
    if (g === "day") day = addDays(day, 1);
    else {
      // jump to the first day of the next month
      const y = Number(day.slice(0, 4));
      const m = Number(day.slice(5, 7));
      day = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
    }
  }
  return out;
}

/** Tag filter: notes carrying at least one selected tag; nothing selected = everything. */
export function filterByTags(entries: TimelogEntry[], selected: string[]): TimelogEntry[] {
  if (selected.length === 0) return entries;
  const want = new Set(selected);
  return entries.filter((e) => e.tags.some((t) => want.has(t)));
}

/** Tags found on timelog notes with their note count and minutes, most used first. */
export function tagUsage(entries: TimelogEntry[]): Array<{ tag: string; notes: number; minutes: number }> {
  const byTag = new Map<string, { notes: number; minutes: number }>();
  for (const e of entries) {
    for (const t of new Set(e.tags)) {
      const cur = byTag.get(t) || { notes: 0, minutes: 0 };
      cur.notes += 1;
      cur.minutes += e.minutes;
      byTag.set(t, cur);
    }
  }
  return [...byTag.entries()]
    .map(([tag, v]) => ({ tag, notes: v.notes, minutes: round(v.minutes) }))
    .sort((a, b) => b.minutes - a.minutes || a.tag.localeCompare(b.tag, "tr"));
}

/**
 * Group keys an entry counts towards. A note with several tags (or areas)
 * counts in each of them. With a tag filter, only the selected tags are series.
 */
export function groupKeys(e: TimelogEntry, by: GroupBy, selectedTags: readonly string[] = []): string[] {
  if (by === "area") return e.area_ids.length > 0 ? e.area_ids : [NO_AREA_KEY];
  const tags = selectedTags.length > 0 ? e.tags.filter((t) => selectedTags.includes(t)) : e.tags;
  return tags.length > 0 ? [...new Set(tags)] : [NO_TAG_KEY];
}

export interface SeriesTotal {
  key: string;
  minutes: number;
}

/** Totals per group, largest first. */
export function seriesTotals(entries: TimelogEntry[], by: GroupBy, selectedTags: readonly string[] = []): SeriesTotal[] {
  const m = new Map<string, number>();
  for (const e of entries) for (const k of groupKeys(e, by, selectedTags)) m.set(k, (m.get(k) || 0) + e.minutes);
  return [...m.entries()]
    .map(([key, minutes]) => ({ key, minutes: round(minutes) }))
    .sort((a, b) => b.minutes - a.minutes || a.key.localeCompare(b.key, "tr"));
}

/**
 * Stable series order: by total, capped at MAX_SERIES, with the rest in "Diğer".
 * Order is fixed by `allEntries` (the unfiltered range) so a tag filter never
 * repaints the surviving series.
 */
export function seriesOrder(allEntries: TimelogEntry[], by: GroupBy): { keys: string[]; folded: Set<string> } {
  const totals = seriesTotals(allEntries, by).map((t) => t.key);
  if (totals.length <= MAX_SERIES) return { keys: totals, folded: new Set() };
  const keep = totals.slice(0, MAX_SERIES - 1);
  return { keys: [...keep, OTHER_KEY], folded: new Set(totals.slice(MAX_SERIES - 1)) };
}

export type ChartRow = { bucket: string; label: string; total: number } & Record<string, number | string>;

export function buildChartRows(
  entries: TimelogEntry[],
  by: GroupBy,
  g: Granularity,
  series: { keys: string[]; folded: Set<string> },
  range: { from: string; to: string } | null,
  selectedTags: readonly string[] = []
): ChartRow[] {
  const keys = range ? bucketRange(range.from, range.to, g) : [];
  const rows = new Map<string, ChartRow>();
  const blank = (bucket: string): ChartRow => {
    const r: ChartRow = { bucket, label: bucketLabel(bucket, g), total: 0 };
    for (const s of series.keys) r[s] = 0;
    return r;
  };
  for (const k of keys) rows.set(k, blank(k));
  for (const e of entries) {
    const b = bucketKey(e.day, g);
    let row = rows.get(b);
    if (!row) {
      row = blank(b);
      rows.set(b, row);
    }
    for (const k of groupKeys(e, by, selectedTags)) {
      const s = series.folded.has(k) ? OTHER_KEY : k;
      if (!series.keys.includes(s)) continue;
      row[s] = round((row[s] as number) + e.minutes);
    }
    row.total = round(row.total + e.minutes);
  }
  return [...rows.values()].sort((a, b) => (a.bucket < b.bucket ? -1 : 1));
}

/** Round y-axis ticks in minutes: steps of 15/30 min or whole hours, at most ~5 ticks. */
export function niceMinuteTicks(maxMinutes: number): number[] {
  if (!(maxMinutes > 0)) return [0, 60];
  const steps = [15, 30, 60, 120, 180, 300, 600, 1200, 3000, 6000, 12000, 30000];
  const step = steps.find((s) => maxMinutes / s <= 5) || Math.ceil(maxMinutes / 5 / 6000) * 6000;
  const top = Math.ceil(maxMinutes / step) * step;
  const out: number[] = [];
  for (let v = 0; v <= top; v += step) out.push(v);
  return out;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/** "2 sa 05 dk", "45 dk", "3 sa". */
export function formatMinutes(min: number): string {
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} dk`;
  if (m === 0) return `${h} sa`;
  return `${h} sa ${String(m).padStart(2, "0")} dk`;
}
