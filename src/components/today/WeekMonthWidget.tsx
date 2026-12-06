import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { addDays, isoWeekNumber, monthWeeks, weekDays } from "@/lib/agenda";
import type { CalendarCounts } from "@/types";

const DOW = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

interface Props {
  /** Selected day (YYYY-MM-DD). */
  date: string;
  today: string;
  /** Note counts per day of the shown month(s), for the small dots. */
  counts: CalendarCounts;
  onSelect: (day: string) => void;
  /** The month the widget shows changed (to load its counts). */
  onMonthChange?: (month: string) => void;
}

/**
 * Week number and the days of the selected week. Scrolling down over it (or the
 * chevron) opens the month view; scrolling up closes it again.
 */
export default function WeekMonthWidget({ date, today, counts, onSelect, onMonthChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  // The day whose week / month is shown; arrows browse without changing the selection
  const [cursor, setCursor] = useState(date);
  useEffect(() => setCursor(date), [date]);
  const month = cursor.slice(0, 7);
  const monthRef = useRef(month);
  useEffect(() => {
    if (monthRef.current !== month) {
      monthRef.current = month;
      onMonthChange?.(month);
    }
  }, [month, onMonthChange]);

  const wheelLock = useRef(0);
  function onWheel(e: React.WheelEvent) {
    const now = Date.now();
    if (now - wheelLock.current < 350 || Math.abs(e.deltaY) < 4) return;
    if (e.deltaY > 0 && !expanded) {
      wheelLock.current = now;
      setExpanded(true);
    } else if (e.deltaY < 0 && expanded) {
      wheelLock.current = now;
      setExpanded(false);
    }
  }

  const step = (dir: number) => {
    if (expanded) {
      const [y, m] = month.split("-").map(Number);
      const d = new Date(y, m - 1 + dir, 1);
      setCursor(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`);
    } else setCursor(addDays(cursor, dir * 7));
  };

  const monthLabel = new Date(`${month}-01T12:00:00`).toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
  const week = isoWeekNumber(cursor);

  const DayCell = ({ day, dim }: { day: string; dim?: boolean }) => {
    const selected = day === date;
    const isToday = day === today;
    const n = counts[day] || 0;
    return (
      <button
        type="button"
        onClick={() => onSelect(day)}
        className={`relative flex h-9 flex-col items-center justify-center rounded-md text-xs tabular-nums transition-colors ${
          selected
            ? "bg-primary text-primary-foreground font-semibold"
            : isToday
            ? "text-primary font-semibold ring-1 ring-primary/40 hover:bg-primary/10"
            : dim
            ? "text-muted-foreground/50 hover:bg-muted"
            : "text-foreground hover:bg-muted"
        }`}
        aria-pressed={selected}
        aria-label={new Date(`${day}T12:00:00`).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })}
        data-testid={`wm-day-${day}`}
      >
        {+day.slice(8)}
        {n > 0 && <span className={`absolute bottom-1 h-1 w-1 rounded-full ${selected ? "bg-primary-foreground" : "bg-primary/70"}`} />}
      </button>
    );
  };

  return (
    <section className="rounded-lg border border-border bg-card p-2.5" onWheel={onWheel} data-testid="week-month-widget" data-expanded={expanded}>
      <div className="mb-2 flex items-center gap-1">
        <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary" data-testid="wm-week-number">
          {expanded ? monthLabel : `${week}. hafta`}
        </span>
        {!expanded && <span className="truncate text-[11px] text-muted-foreground">{monthLabel}</span>}
        <div className="ml-auto flex items-center">
          <button type="button" className="rounded p-1 hover:bg-muted" aria-label={expanded ? "Önceki ay" : "Önceki hafta"} onClick={() => step(-1)}>
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button type="button" className="rounded p-1 hover:bg-muted" aria-label={expanded ? "Sonraki ay" : "Sonraki hafta"} onClick={() => step(1)}>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded p-1 hover:bg-muted"
            aria-label={expanded ? "Haftalık görünüm" : "Aylık görünüm"}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            data-testid="wm-toggle"
          >
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      <div className={`grid gap-0.5 ${expanded ? "grid-cols-[1.6rem_repeat(7,minmax(0,1fr))]" : "grid-cols-7"}`}>
        {expanded && <span />}
        {DOW.map((d) => (
          <span key={d} className="text-center text-[10px] font-medium uppercase text-muted-foreground">
            {d}
          </span>
        ))}
        {expanded
          ? monthWeeks(cursor).map((w) => (
              <React.Fragment key={w.days[0]}>
                <span className="flex items-center justify-center text-[10px] tabular-nums text-muted-foreground/70">{w.week}</span>
                {w.days.map((d) => (
                  <DayCell key={d} day={d} dim={d.slice(0, 7) !== month} />
                ))}
              </React.Fragment>
            ))
          : weekDays(cursor).map((d) => <DayCell key={d} day={d} />)}
      </div>
    </section>
  );
}
