import React from "react";
import { Timer } from "lucide-react";
import { formatMinutes, timelogSpanMinutes } from "@/lib/timelogReport";

/** ISO time → value for <input type="datetime-local"> in this device's time zone. */
export function toLocalInput(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** <input type="datetime-local"> value (local time) → ISO, or null when empty. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export interface TimelogSpan {
  /** Local datetime-local values. */
  start: string;
  end: string;
}

/**
 * Start / end of a Timelog note: its created_at and updated_at, edited by hand.
 * The duration is the gap between them.
 */
export function TimelogSpanFields({ value, onChange, disabled }: { value: TimelogSpan; onChange: (next: TimelogSpan) => void; disabled?: boolean }) {
  const minutes = timelogSpanMinutes(fromLocalInput(value.start), fromLocalInput(value.end));
  const invalid = Boolean(value.start && value.end) && minutes <= 0;
  const input = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground disabled:opacity-60";
  return (
    <div className="rounded-xl border border-border/70 bg-secondary/30 p-3" data-testid="timelog-span">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-foreground">
        <Timer className="h-3.5 w-3.5 text-emerald-500" /> Timelog
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="text-[11px] text-muted-foreground">
          Başlangıç (oluşturma)
          <input
            type="datetime-local"
            value={value.start}
            max={value.end || undefined}
            onChange={(e) => onChange({ ...value, start: e.target.value })}
            disabled={disabled}
            className={`mt-1 ${input}`}
            data-testid="timelog-start"
          />
        </label>
        <label className="text-[11px] text-muted-foreground">
          Bitiş (güncelleme)
          <input
            type="datetime-local"
            value={value.end}
            min={value.start || undefined}
            onChange={(e) => onChange({ ...value, end: e.target.value })}
            disabled={disabled}
            className={`mt-1 ${input}`}
            data-testid="timelog-end"
          />
        </label>
        <div className="flex h-9 items-center rounded-md bg-background/60 px-3 text-sm font-semibold tabular-nums" data-testid="timelog-duration">
          {invalid ? <span className="text-xs font-normal text-destructive">Bitiş başlangıçtan sonra olmalı</span> : formatMinutes(minutes)}
        </div>
      </div>
    </div>
  );
}

/** Read-only line for a Timelog note: start – end · duration. */
export function TimelogSpanView({ start, end }: { start: string; end: string }) {
  const fmt = (iso: string) => new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const minutes = timelogSpanMinutes(start, end);
  return (
    <div className="mb-4 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs" data-testid="timelog-span-view">
      <Timer className="h-3.5 w-3.5 text-emerald-500" />
      <span className="text-foreground/80">
        {fmt(start)} – {fmt(end)}
      </span>
      <span className="font-semibold">· {formatMinutes(minutes)}</span>
    </div>
  );
}
