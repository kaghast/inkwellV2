import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CalendarDays, Check, FilePlus2, Loader2, Timer } from "lucide-react";
import api, { formatApiError } from "@/lib/api";
import { TIMELOG_TYPE_ID } from "@/lib/objectTypes";
import { formatMinutes } from "@/lib/timelogReport";
import type { CalendarEvent } from "@/lib/calendar";
import {
  convertEventToNote, fetchConvertedEvents, fetchGcalEventsForDate, GcalReconnectRequired, useGcalStatus, type ConvertedEvents,
} from "@/lib/googleCalendar";
import { DAY_MINUTES, agendaItems, clamp, hhmmOf, isoAt, localNoteDate, minutesInDay, snap, type AgendaItem, type AgendaSource } from "@/lib/agenda";

const HOUR_PX = 48;
const PX_PER_MIN = HOUR_PX / 60;
const STEP = 15;
const MIN_LEN = 15;
/** Calendar events share the agenda's lanes with timelogs under this id prefix. */
const GCAL = "gcal:";

type Drag =
  | { kind: "create"; anchor: number; top: number; bottom: number; moved: boolean }
  | { kind: "move" | "resize"; item: AgendaItem; originY: number; s: number; f: number; ns: number; nf: number; top: number; bottom: number; moved: boolean };

interface Props {
  date: string;
  today: string;
  spaceId?: string | null;
  reloadKey?: number;
  /** A timelog was created or changed. */
  onChanged?: () => void;
}

/**
 * The day split into hourly slots, holding the day's Timelog notes (start =
 * created_at, end = updated_at). Drag on an empty slot to add one, drag a block
 * to move it, drag its bottom edge to change its end. With Google Calendar
 * connected, the day's events sit beside them (all-day ones above the hours)
 * and each is made into a note with one click.
 */
export default function DayAgenda({ date, today, spaceId, reloadKey, onChanged }: Props) {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<AgendaSource[] | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [draft, setDraft] = useState<{ top: number; bottom: number } | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;

  const load = useCallback(() => {
    api
      .get<{ entries: AgendaSource[] }>("/reports/timelog", { params: { from: date, to: date } })
      .then((r) => setEntries(r.data?.entries || []))
      .catch(() => setEntries([]));
  }, [date]);
  useEffect(() => load(), [load, reloadKey, spaceId]);

  // Google Calendar events of the day and the notes already made of them
  const { status: gcal } = useGcalStatus();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [converted, setConverted] = useState<ConvertedEvents>({});
  const [gcalWarning, setGcalWarning] = useState<string | null>(null);
  const [converting, setConverting] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setEvents([]);
    setConverted({});
    if (!gcal?.connected) return;
    fetchGcalEventsForDate(date)
      .then(async (list) => {
        const live = list.filter((e) => e.status !== "cancelled");
        if (cancelled) return;
        setEvents(live);
        setGcalWarning(null);
        const done = await fetchConvertedEvents(live.map((e) => e.id)).catch(() => ({}));
        if (!cancelled) setConverted(done);
      })
      .catch((err) => {
        if (!cancelled) setGcalWarning(err instanceof GcalReconnectRequired ? err.message : "Google Takvim etkinlikleri alınamadı");
      });
    return () => {
      cancelled = true;
    };
  }, [date, gcal?.connected, reloadKey]);

  async function convert(ev: CalendarEvent) {
    const existing = converted[ev.id];
    if (existing) return navigate(`/note/${existing.slug || existing.note_id}`);
    if (converting) return;
    setConverting(ev.id);
    try {
      const note = await convertEventToNote(ev, date, spaceId);
      setConverted((m) => ({ ...m, [ev.id]: { note_id: note.note_id, slug: note.slug } }));
      toast.success(`"${note.title}" nota dönüştürüldü`, {
        action: { label: "Aç", onClick: () => navigate(`/note/${note.slug || note.note_id}`) },
      });
      onChanged?.();
    } catch (e) {
      toast.error(formatApiError(e) || "Nota dönüştürülemedi");
    } finally {
      setConverting(null);
    }
  }

  // Open at the morning (or around now on today)
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const now = new Date();
    const minute = date === today ? Math.max(0, now.getHours() * 60 + now.getMinutes() - 90) : 7 * 60;
    el.scrollTop = minute * PX_PER_MIN;
  }, [date, today]);

  const [nowMin, setNowMin] = useState(() => new Date().getHours() * 60 + new Date().getMinutes());
  useEffect(() => {
    const t = window.setInterval(() => setNowMin(new Date().getHours() * 60 + new Date().getMinutes()), 60000);
    return () => window.clearInterval(t);
  }, []);

  const minuteAt = (clientY: number) => {
    const rect = gridRef.current!.getBoundingClientRect();
    return clamp((clientY - rect.top) / PX_PER_MIN, 0, DAY_MINUTES);
  };

  async function saveSpan(item: AgendaItem, s: number, f: number) {
    const start = isoAt(date, s);
    const end = isoAt(date, f);
    // Optimistic: show the new span right away
    setEntries((list) => (list || []).map((e) => (e.note_id === item.note_id ? { ...e, start, end } : e)));
    try {
      await api.put(`/notes/${item.note_id}`, { created_at: start, updated_at: end, date: localNoteDate(start), period: "day" });
      onChanged?.();
    } catch (e) {
      toast.error(formatApiError(e));
    }
    load();
  }

  // Window listeners while a drag is in progress
  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const m = minuteAt(e.clientY);
      if (d.kind === "create") {
        const a = d.anchor;
        const cur = snap(m, STEP);
        const top = Math.min(a, cur);
        const bottom = Math.max(top + MIN_LEN, Math.max(a, cur));
        setDrag({ ...d, top, bottom: Math.min(bottom, DAY_MINUTES), moved: d.moved || Math.abs(m - a) >= STEP / 2 });
        return;
      }
      const delta = snap(m - d.originY, STEP);
      // ns / nf: the new real start / end (may reach outside the day); top / bottom: clipped for display
      if (d.kind === "move") {
        const len = d.f - d.s;
        const ns = clamp(d.s + delta, MIN_LEN - len, DAY_MINUTES - MIN_LEN);
        setDrag({ ...d, ns, nf: ns + len, top: Math.max(0, ns), bottom: Math.min(DAY_MINUTES, ns + len), moved: d.moved || delta !== 0 });
      } else {
        const nf = clamp(d.f + delta, Math.max(d.s, 0) + MIN_LEN, Math.max(d.f, DAY_MINUTES));
        setDrag({ ...d, nf, bottom: Math.min(DAY_MINUTES, nf), moved: d.moved || delta !== 0 });
      }
    };
    const onUp = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      if (d.kind === "create") {
        const bottom = d.moved ? d.bottom : Math.min(DAY_MINUTES, d.top + 60);
        setDraft({ top: d.top, bottom });
        setDraftTitle("");
        return;
      }
      if (!d.moved) {
        if (d.kind === "move") navigate(`/note/${d.item.note_id}`);
        return;
      }
      saveSpan(d.item, d.ns, d.nf);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null]);

  function startCreate(e: React.PointerEvent) {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    e.preventDefault();
    const top = Math.floor(minuteAt(e.clientY) / STEP) * STEP;
    setDraft(null);
    setDrag({ kind: "create", anchor: top, top, bottom: Math.min(DAY_MINUTES, top + MIN_LEN), moved: false });
  }

  function startItem(e: React.PointerEvent, item: AgendaItem, kind: "move" | "resize") {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setDraft(null);
    const s = minutesInDay(item.start, date);
    const f = minutesInDay(item.end, date);
    setDrag({ kind, item, originY: minuteAt(e.clientY), s, f, ns: s, nf: f, top: item.top, bottom: item.bottom, moved: false });
  }

  async function createDraft() {
    if (!draft || saving) return;
    const title = draftTitle.trim() || "Timelog";
    const start = isoAt(date, draft.top);
    const end = isoAt(date, draft.bottom);
    setSaving(true);
    try {
      await api.post("/notes", {
        title,
        content: "",
        note_type_id: TIMELOG_TYPE_ID,
        created_at: start,
        updated_at: end,
        date: localNoteDate(start),
        period: "day",
        ...(spaceId ? { space_id: spaceId } : {}),
      });
      setDraft(null);
      setDraftTitle("");
      load();
      onChanged?.();
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setSaving(false);
    }
  }

  const timedEvents = events.filter((e) => e.start.dateTime && e.end.dateTime);
  const allDayEvents = events.filter((e) => !e.start.dateTime);
  const eventById = new Map(events.map((e) => [e.id, e]));
  const items = agendaItems(
    [...(entries || []), ...timedEvents.map((e) => ({ note_id: GCAL + e.id, title: e.summary, start: e.start.dateTime!, end: e.end.dateTime! }))],
    date
  );
  const logs = items.filter((it) => !it.note_id.startsWith(GCAL));
  const total = logs.reduce((sum, it) => sum + (it.bottom - it.top), 0);

  /** The convert button of an event, or a link to the note already made of it. */
  const convertButton = (ev: CalendarEvent, small = false, iconOnly = false) => {
    const done = converted[ev.id];
    const busy = converting === ev.id;
    const size = small ? "h-3 w-3" : "h-3.5 w-3.5";
    return done ? (
      <Link
        to={`/note/${done.slug || done.note_id}`}
        onPointerDown={(e) => e.stopPropagation()}
        className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 text-[10px] font-medium text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
        title="Bu etkinliğin notunu aç"
        data-testid={`agenda-event-note-${ev.id}`}
      >
        <Check className={size} /> {!iconOnly && "Not"}
      </Link>
    ) : (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => convert(ev)}
        disabled={busy}
        className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 text-[10px] font-medium text-sky-700 hover:bg-sky-500/20 disabled:opacity-60 dark:text-sky-300"
        title="Nota dönüştür"
        aria-label={`"${ev.summary}" etkinliğini nota dönüştür`}
        data-testid={`agenda-event-convert-${ev.id}`}
      >
        {busy ? <Loader2 className={`${size} animate-spin`} /> : <FilePlus2 className={size} />} {!iconOnly && "Not yap"}
      </button>
    );
  };

  return (
    <section className="flex min-h-0 flex-col rounded-lg border border-border bg-card" data-testid="day-agenda">
      <header className="flex items-center gap-1.5 border-b border-border/70 px-3 py-2">
        <Timer className="h-3.5 w-3.5 text-emerald-500" />
        <h2 className="text-sm font-semibold">Ajanda</h2>
        <span className="ml-auto text-[11px] tabular-nums text-muted-foreground" data-testid="agenda-total">
          {[logs.length > 0 ? `${logs.length} kayıt · ${formatMinutes(total)}` : "", events.length > 0 ? `${events.length} etkinlik` : ""].filter(Boolean).join(" · ") ||
            "Sürükleyerek timelog ekle"}
        </span>
      </header>
      {gcalWarning && (
        <div className="border-b border-border/70 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300" data-testid="agenda-gcal-warning">
          {gcalWarning} · <Link to="/settings?tab=integrations" className="text-primary hover:underline">Ayarlar</Link>
        </div>
      )}
      {allDayEvents.length > 0 && (
        <ul className="space-y-1 border-b border-border/70 px-3 py-2" data-testid="agenda-allday">
          {allDayEvents.map((ev) => (
            <li
              key={ev.id}
              className="flex items-center gap-1.5 rounded-md border border-sky-600/40 bg-sky-500/15 px-1.5 py-0.5 text-[11px]"
              data-testid={`agenda-event-${ev.id}`}
            >
              <CalendarDays className="h-3 w-3 shrink-0 text-sky-600" />
              <span className="min-w-0 flex-1 truncate font-medium" title={ev.summary}>{ev.summary}</span>
              <span className="shrink-0 text-muted-foreground">Tüm gün</span>
              {convertButton(ev)}
            </li>
          ))}
        </ul>
      )}
      <div ref={scrollRef} className="relative h-[calc(100vh-22rem)] min-h-[360px] overflow-y-auto" data-testid="agenda-scroll">
        <div className="relative flex select-none" style={{ height: DAY_MINUTES * PX_PER_MIN }}>
          <div className="w-11 shrink-0">
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="relative text-right text-[10px] tabular-nums text-muted-foreground" style={{ height: HOUR_PX }}>
                {h > 0 && <span className="absolute -top-1.5 right-1.5">{String(h).padStart(2, "0")}:00</span>}
              </div>
            ))}
          </div>
          <div
            ref={gridRef}
            className="relative flex-1 cursor-crosshair border-l border-border/60"
            style={{
              backgroundImage: `linear-gradient(to bottom, hsl(var(--border) / 0.7) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--border) / 0.3) 1px, transparent 1px)`,
              backgroundSize: `100% ${HOUR_PX}px, 100% ${HOUR_PX / 2}px`,
            }}
            onPointerDown={startCreate}
            data-testid="agenda-grid"
          >
            {date === today && (
              <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: nowMin * PX_PER_MIN }}>
                <span className="-ml-1 h-2 w-2 rounded-full bg-red-500" />
                <span className="h-px flex-1 bg-red-500" />
              </div>
            )}

            {items.map((it) => {
              const ev = it.note_id.startsWith(GCAL) ? eventById.get(it.note_id.slice(GCAL.length)) : undefined;
              if (ev) {
                const height = Math.max(MIN_LEN, it.bottom - it.top) * PX_PER_MIN;
                const width = 100 / it.lanes;
                return (
                  <div
                    key={it.note_id}
                    className="absolute z-10 overflow-hidden rounded-md border border-sky-600/40 bg-sky-500/15 px-1.5 text-left text-[11px] leading-tight text-foreground shadow-sm"
                    style={{ top: it.top * PX_PER_MIN, height, left: `calc(${it.lane * width}% + 2px)`, width: `calc(${width}% - 4px)` }}
                    onPointerDown={(e) => e.stopPropagation()}
                    title={`${ev.summary} · ${hhmmOf(it.top)}–${hhmmOf(it.bottom)}${ev.location ? ` · ${ev.location}` : ""}`}
                    data-testid={`agenda-event-${ev.id}`}
                  >
                    <div className="flex items-center gap-1 pt-0.5">
                      <CalendarDays className="h-3 w-3 shrink-0 text-sky-600" />
                      <span className="min-w-0 flex-1 truncate font-medium">{ev.summary}</span>
                      {convertButton(ev, height < 28, it.lanes > 1)}
                    </div>
                    {height >= 28 && (
                      <div className="truncate tabular-nums text-muted-foreground">
                        {hhmmOf(it.top)}–{hhmmOf(it.bottom)}
                        {ev.location ? ` · ${ev.location}` : ""}
                      </div>
                    )}
                  </div>
                );
              }
              const live = drag && drag.kind !== "create" && drag.item.note_id === it.note_id ? drag : null;
              const top = live ? live.top : it.top;
              const bottom = live ? live.bottom : it.bottom;
              const height = Math.max(MIN_LEN, bottom - top) * PX_PER_MIN;
              const width = 100 / it.lanes;
              return (
                <div
                  key={it.note_id}
                  className={`group absolute z-10 overflow-hidden rounded-md border border-emerald-600/40 bg-emerald-500/15 px-1.5 text-left text-[11px] leading-tight text-foreground shadow-sm ${
                    live?.moved ? "z-30 cursor-grabbing ring-2 ring-emerald-500/60" : "cursor-grab hover:bg-emerald-500/25"
                  }`}
                  style={{ top: top * PX_PER_MIN, height, left: `calc(${it.lane * width}% + 2px)`, width: `calc(${width}% - 4px)`, touchAction: "none" }}
                  onPointerDown={(e) => startItem(e, it, "move")}
                  title={`${it.title} · ${hhmmOf(top)}–${hhmmOf(bottom)}`}
                  data-testid={`agenda-item-${it.note_id}`}
                >
                  <div className="truncate pt-0.5 font-medium">{it.title || "Timelog"}</div>
                  {height >= 28 && (
                    <div className="truncate tabular-nums text-muted-foreground">
                      {hhmmOf(top)}–{hhmmOf(bottom)} · {formatMinutes(bottom - top)}
                    </div>
                  )}
                  <div
                    className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 transition-opacity group-hover:opacity-100"
                    onPointerDown={(e) => startItem(e, it, "resize")}
                    aria-label="Bitişi uzat"
                    data-testid={`agenda-resize-${it.note_id}`}
                  >
                    <div className="mx-auto mt-0.5 h-1 w-8 rounded-full bg-emerald-600/60" />
                  </div>
                </div>
              );
            })}

            {drag?.kind === "create" && (
              <div
                className="pointer-events-none absolute inset-x-0.5 z-30 rounded-md border border-dashed border-emerald-600 bg-emerald-500/20 px-1.5 text-[11px] tabular-nums"
                style={{ top: drag.top * PX_PER_MIN, height: (drag.bottom - drag.top) * PX_PER_MIN }}
              >
                {hhmmOf(drag.top)}–{hhmmOf(drag.bottom)}
              </div>
            )}

            {draft && (
              <div
                className="absolute inset-x-0.5 z-30 rounded-md border border-emerald-600 bg-card p-1 shadow-lg"
                style={{ top: draft.top * PX_PER_MIN, minHeight: Math.max(44, (draft.bottom - draft.top) * PX_PER_MIN) }}
                onPointerDown={(e) => e.stopPropagation()}
                data-testid="agenda-draft"
              >
                <div className="mb-1 text-[10px] tabular-nums text-muted-foreground">
                  {hhmmOf(draft.top)}–{hhmmOf(draft.bottom)} · {formatMinutes(draft.bottom - draft.top)}
                </div>
                <input
                  autoFocus
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") createDraft();
                    if (e.key === "Escape") setDraft(null);
                  }}
                  onBlur={() => {
                    if (!draftTitle.trim() && !saving) setDraft(null);
                  }}
                  placeholder="Ne yaptın? (Enter)"
                  disabled={saving}
                  className="h-7 w-full rounded border border-border bg-background px-1.5 text-xs"
                  data-testid="agenda-draft-input"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
