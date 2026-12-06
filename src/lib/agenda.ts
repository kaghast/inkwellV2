// Today page agenda: pure helpers for the hourly day view of Timelog notes and
// the week / month widget. Times are in the device's local time zone.

const pad = (n: number) => String(n).padStart(2, "0");

export const DAY_MINUTES = 24 * 60;

/** YYYY-MM-DD of a Date in local time. */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight of a YYYY-MM-DD day. */
export function dayStart(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function addDays(day: string, n: number): string {
  const d = dayStart(day);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** Minutes from the local midnight of `day` (negative before it, ≥ 1440 after it). */
export function minutesInDay(iso: string, day: string): number {
  return Math.round((new Date(iso).getTime() - dayStart(day).getTime()) / 60000);
}

/** ISO time of `minutes` after the local midnight of `day`. */
export function isoAt(day: string, minutes: number): string {
  const d = dayStart(day);
  d.setMinutes(minutes);
  return d.toISOString();
}

/** Local "YYYY-MM-DDTHH:mm:00" (the note date format) of an ISO time. */
export function localNoteDate(iso: string): string {
  const d = new Date(iso);
  return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

export function snap(minutes: number, step = 15): number {
  return Math.round(minutes / step) * step;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function hhmmOf(minutes: number): string {
  const m = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export interface AgendaSource {
  note_id: string;
  title: string;
  start: string;
  end: string;
}

export interface AgendaItem extends AgendaSource {
  /** Minutes from the day's midnight, clipped to the day. */
  top: number;
  bottom: number;
  /** Side-by-side placement for overlapping items. */
  lane: number;
  lanes: number;
}

/**
 * The items of `day`: everything overlapping it, clipped to the day and laid out
 * in lanes so overlapping items sit side by side.
 */
export function agendaItems(entries: AgendaSource[], day: string): AgendaItem[] {
  const items = entries
    .map((e) => ({ ...e, s: minutesInDay(e.start, day), f: minutesInDay(e.end, day) }))
    .filter((e) => e.f > e.s && e.f > 0 && e.s < DAY_MINUTES)
    .map((e) => ({ ...e, top: Math.max(0, e.s), bottom: Math.min(DAY_MINUTES, e.f) }))
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);

  const out: AgendaItem[] = [];
  let cluster: Array<(typeof items)[number] & { lane: number }> = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = cluster.reduce((m, c) => Math.max(m, c.lane + 1), 0);
    for (const { s: _s, f: _f, ...c } of cluster) out.push({ ...c, lanes });
    cluster = [];
  };
  for (const it of items) {
    if (cluster.length && it.top >= clusterEnd) flush();
    const laneEnds: number[] = [];
    for (const c of cluster) laneEnds[c.lane] = Math.max(laneEnds[c.lane] ?? -1, c.bottom);
    let lane = laneEnds.findIndex((end) => end <= it.top);
    if (lane < 0) lane = laneEnds.length;
    cluster.push({ ...it, lane });
    clusterEnd = Math.max(clusterEnd, it.bottom);
  }
  if (cluster.length) flush();
  return out;
}

/** ISO 8601 week number of a YYYY-MM-DD day. */
export function isoWeekNumber(day: string): number {
  const d = dayStart(day);
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/** Monday of the week of `day`. */
export function mondayOf(day: string): string {
  const dow = dayStart(day).getDay() || 7;
  return addDays(day, 1 - dow);
}

/** The seven days (Monday first) of the week of `day`. */
export function weekDays(day: string): string[] {
  const mon = mondayOf(day);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}

/** Weeks (Monday first) covering the month of `day`, each with its ISO week number. */
export function monthWeeks(day: string): Array<{ week: number; days: string[] }> {
  const first = `${day.slice(0, 7)}-01`;
  const last = addDays(`${addDays(first, 31).slice(0, 7)}-01`, -1);
  const out: Array<{ week: number; days: string[] }> = [];
  for (let mon = mondayOf(first); mon <= last; mon = addDays(mon, 7)) {
    out.push({ week: isoWeekNumber(mon), days: weekDays(mon) });
  }
  return out;
}
