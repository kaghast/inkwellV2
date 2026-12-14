// Date helpers of the admin panel: how long someone has been a member and
// how much of a plan is left.
const DAY = 24 * 3600 * 1000;

export const fmtDate = (s: string | Date | null | undefined) =>
  s ? new Date(s).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" }) : "—";

/** Calendar months added; the day is clamped to the target month (31 Jan + 1 = 28/29 Feb). */
export function addMonths(from: Date, n: number): Date {
  const d = new Date(from.getTime());
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d;
}

/** Last second of a YYYY-MM-DD day in the admin's own time zone. */
export function endOfLocalDay(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 59);
}

export function toDateInput(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "bugün", "12 gün", "5 ay", "2 yıl 3 ay": time passed since a date. */
export function elapsed(from: string | Date, now = new Date()): string {
  const start = new Date(from);
  let months = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth();
  if (months > 0 && addMonths(start, months) > now) months--;
  if (months < 1) {
    const days = Math.max(0, Math.floor((now.getTime() - start.getTime()) / DAY));
    return days === 0 ? "bugün" : `${days} gün`;
  }
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years ? `${years} yıl` : "", rest ? `${rest} ay` : ""].filter(Boolean).join(" ");
}

/** "bugün katıldı", "12 gündür üye", "2 yıl 3 aydır üye" */
export function memberFor(from: string | Date, now = new Date()): string {
  const t = elapsed(from, now);
  return t === "bugün" ? "bugün katıldı" : `${t}${t.endsWith("gün") ? "dür" : "dır"} üye`;
}

/** Whole days left until a date (a started day counts), 0 when it has passed. */
export function daysLeft(end: string | Date, now = new Date()): number {
  return Math.max(0, Math.ceil((new Date(end).getTime() - now.getTime()) / DAY));
}
