import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Check, Flame, Plus, X } from "lucide-react";
import api, { formatApiError } from "@/lib/api";
import { habitApi, type HabitMonthData, type HabitRow } from "@/lib/workspaceApi";
import { appendPlainTextBlockToBlokContent } from "@/lib/blokContent";
import { formatTagWithValue } from "@/lib/tagValues";

interface Props {
  date: string;
  today: string;
  spaceId?: string | null;
  reloadKey?: number;
  /** A habit was ticked or a habit note was added. */
  onChanged?: () => void;
}

/**
 * The day's active habits: tick them, or add a note to one. The note is dated
 * that day and carries `#habit(true)` (or `#habit(<value>)` for numeric
 * habits), which also marks the habit done for the day.
 */
export default function DayHabits({ date, today, spaceId, reloadKey, onChanged }: Props) {
  const [data, setData] = useState<HabitMonthData | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    habitApi
      .month(date.slice(0, 7), today)
      .then(setData)
      .catch(() => setData(null));
  }, [date, today]);
  useEffect(() => load(), [load, reloadKey]);
  useEffect(() => setOpen(null), [date]);

  const future = date > today;

  async function toggle(h: HabitRow, done: boolean) {
    try {
      await habitApi.setDay(h.habit_id, date, done);
      load();
      onChanged?.();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  }

  async function addNote(h: HabitRow) {
    const body = text.trim();
    if (!body || busy) return;
    const isNum = h.custom_field?.valueType === "number";
    const num = Number(value.replace(",", "."));
    if (isNum && !(num > 0)) {
      toast.error(`${h.custom_field?.name || "Değer"} gir`);
      return;
    }
    const token = formatTagWithValue(h.name, isNum ? String(num) : "true");
    const title = body.split("\n")[0].slice(0, 120);
    setBusy(true);
    try {
      await api.post("/notes", {
        title,
        content: appendPlainTextBlockToBlokContent(appendPlainTextBlockToBlokContent("", body), token),
        date,
        period: "day",
        ...(spaceId ? { space_id: spaceId } : {}),
      });
      toast.success(`“${h.name}” için not eklendi`);
      setText("");
      setValue("");
      setOpen(null);
      load();
      onChanged?.();
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <div className="text-sm text-muted-foreground">Yükleniyor…</div>;
  if (data.habits.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Takip ettiğin alışkanlık yok. <Link to="/journal/habits" className="text-primary hover:underline">Alışkanlık ekle</Link>
      </p>
    );
  }

  return (
    <ul className="space-y-1.5" data-testid="day-habits">
      {data.habits.map((h) => {
        const done = h.done_days.includes(date);
        const color = h.color || "hsl(var(--primary))";
        const isNum = h.custom_field?.valueType === "number";
        const dayValue = h.day_values?.[date];
        return (
          <li key={h.habit_id} className="rounded-md border border-border/70 bg-background/60">
            <div className="flex items-center gap-2 px-2 py-1.5">
              <button
                type="button"
                disabled={future}
                onClick={() => toggle(h, !done)}
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-40 ${done ? "border-transparent text-white" : "border-border hover:border-foreground/40"}`}
                style={done ? { background: color } : undefined}
                aria-pressed={done}
                aria-label={`${h.name}: ${done ? "yapıldı" : "yapılmadı"}`}
                data-testid={`day-habit-${h.habit_id}`}
              >
                {done ? <Check className="h-3 w-3" strokeWidth={3} /> : <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
              </button>
              <span className="min-w-0 flex-1 truncate text-sm">{h.name}</span>
              {isNum && dayValue ? (
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {dayValue} {h.custom_field?.unit || ""}
                </span>
              ) : null}
              {h.current > 1 && (
                <span className="inline-flex items-center text-[11px] text-muted-foreground">
                  <Flame className="h-3 w-3 text-orange-500" />
                  {h.current}
                </span>
              )}
              <button
                type="button"
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={() => {
                  setOpen(open === h.habit_id ? null : h.habit_id);
                  setText("");
                  setValue("");
                }}
                aria-label={`${h.name} için not ekle`}
                data-testid={`habit-note-btn-${h.habit_id}`}
              >
                {open === h.habit_id ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              </button>
            </div>
            {open === h.habit_id && (
              <form
                className="space-y-1.5 border-t border-border/60 p-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  addNote(h);
                }}
              >
                <textarea
                  autoFocus
                  rows={2}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) addNote(h);
                  }}
                  placeholder={`${h.name} hakkında bir not…`}
                  className="w-full resize-y rounded border border-border bg-background px-2 py-1 text-sm"
                  data-testid={`habit-note-text-${h.habit_id}`}
                />
                <div className="flex items-center gap-2">
                  {isNum && (
                    <input
                      inputMode="decimal"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      placeholder={`${h.custom_field?.name || "Değer"}${h.custom_field?.unit ? ` (${h.custom_field.unit})` : ""}`}
                      className="h-7 w-28 rounded border border-border bg-background px-2 text-xs"
                    />
                  )}
                  <span className="text-[10px] text-muted-foreground">Not bu güne eklenir ve alışkanlığı işaretler</span>
                  <button
                    type="submit"
                    disabled={busy || !text.trim()}
                    className="ml-auto h-7 rounded bg-primary px-2.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
                    data-testid={`habit-note-save-${h.habit_id}`}
                  >
                    Ekle
                  </button>
                </div>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
