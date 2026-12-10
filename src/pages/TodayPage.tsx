import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Bell, ChevronLeft, ChevronRight, ExternalLink, LayoutTemplate, CalendarDays, Plus, FilePlus2, Sun, Timer } from "lucide-react";
import { taskPatchBody, type TaskState } from "@/lib/tasks";
import QuickLog, { type QuickKind } from "@/components/journal/QuickLog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import PageShell, { Empty, Section } from "@/components/PageShell";
import { taskToCard } from "@/components/journal/taskToCard";
import MarkdownView from "@/components/MarkdownView";
import TypeIcon from "@/components/TypeIcon";
import { Button } from "@/components/ui/button";
import api, { formatApiError } from "@/lib/api";
import { TIMELOG_TYPE_ID } from "@/lib/objectTypes";
import { INBOX_CHANGED, JOURNAL_CHANGED, notifyInboxChanged, objectPath, wsApi, type TodayData } from "@/lib/workspaceApi";
import PeriodNotesStrip from "@/components/PeriodNotesStrip";
import WeekMonthWidget from "@/components/today/WeekMonthWidget";
import DayAgenda from "@/components/today/DayAgenda";
import DayHabits from "@/components/today/DayHabits";
import PinnedAndTasks from "@/components/today/PinnedAndTasks";
import DayInbox from "@/components/today/DayInbox";
import { addDays, agendaItems, hhmmOf, ymd, type AgendaSource } from "@/lib/agenda";
import { formatMinutes } from "@/lib/timelogReport";
import type { CalendarCounts } from "@/types";

/**
 * Today: three columns.
 *  1. Week (scroll down for the month) and the hourly agenda of Timelog notes.
 *  2. The selected day's notes (Timelogs left out) under the week and month notes, the Inbox
 *     (inside the daily note section) and the day's habits.
 *  3. Pinned notes and open tasks.
 */
export default function TodayPage() {
  const { date: param } = useParams();
  const navigate = useNavigate();
  const todayKey = ymd(new Date());
  const date = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : todayKey;
  const isToday = date === todayKey;
  const [data, setData] = useState<TodayData | null>(null);
  const { templates, openTemplate, activeSpaceId, refreshSpaces } = useWorkspace();
  const [reloadKey, setReloadKey] = useState(0);
  const bump = useCallback(() => setReloadKey((k) => k + 1), []);
  const [calMonth, setCalMonth] = useState(date.slice(0, 7));
  const [counts, setCounts] = useState<CalendarCounts>({});

  useEffect(() => setCalMonth(date.slice(0, 7)), [date]);
  useEffect(() => {
    api
      .get<CalendarCounts>("/notes/calendar", { params: { year: +calMonth.slice(0, 4), month: +calMonth.slice(5, 7) } })
      .then((r) => setCounts(r.data || {}))
      .catch(() => setCounts({}));
  }, [calMonth, reloadKey]);

  const load = useCallback(async () => {
    try {
      // The daily note is never created automatically; the user adds it.
      setData(await wsApi.today(date));
    } catch (e) {
      toast.error(formatApiError(e));
    }
  }, [date]);

  // The day's Timelog notes (start = created_at, end = updated_at), listed under the day's notes
  const [timelogs, setTimelogs] = useState<AgendaSource[]>([]);
  useEffect(() => {
    api
      .get<{ entries: AgendaSource[] }>("/reports/timelog", { params: { from: date, to: date } })
      .then((r) => setTimelogs(r.data?.entries || []))
      .catch(() => setTimelogs([]));
  }, [date, reloadKey, activeSpaceId]);
  const dayTimelogs = agendaItems(timelogs, date);
  const timelogTotal = dayTimelogs.reduce((sum, it) => sum + (it.bottom - it.top), 0);

  useEffect(() => {
    setData(null);
    load();
    const onChange = () => {
      load();
      bump();
    };
    window.addEventListener(INBOX_CHANGED, onChange);
    window.addEventListener(JOURNAL_CHANGED, onChange);
    return () => {
      window.removeEventListener(INBOX_CHANGED, onChange);
      window.removeEventListener(JOURNAL_CHANGED, onChange);
    };
  }, [load, bump]);

  const changed = useCallback(() => {
    load();
    bump();
  }, [load, bump]);

  async function toggleTask(noteId: string, index: number, next: boolean | TaskState) {
    try {
      await api.patch(`/notes/${noteId}/tasks`, taskPatchBody(index, next));
      changed();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  }

  async function addToDay(text: string, kind: QuickKind) {
    if (kind === "object") {
      await wsApi.capture({ text: text.trim(), mode: "direct", source: "quick", captured_on: date, space_id: activeSpaceId || undefined });
      notifyInboxChanged();
      refreshSpaces();
      toast.success("Ayrı not olarak eklendi ve günlük nota bağlandı");
      return;
    }
    await wsApi.logToDay({ text, kind, date });
    changed();
  }

  /** Adds the day's daily note from the daily template and stays on the page. */
  async function createDaily() {
    try {
      await wsApi.ensureDailyNote(date);
      changed();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  }

  const goTo = (day: string) => navigate(day === todayKey ? "/" : `/today/${day}`);
  const title = new Date(`${date}T12:00:00`).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const dayNotes = (data?.objects || []).filter((o) => o.note_type_id !== TIMELOG_TYPE_ID);

  return (
    <PageShell
      title={isToday ? "Bugün" : title}
      subtitle={isToday ? title : undefined}
      full
      actions={
        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" className="mr-2 h-8 gap-1.5" data-testid="today-template-btn">
                <LayoutTemplate className="w-4 h-4" /> <span className="hidden sm:inline">Şablondan oluştur</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {templates.filter((t) => t.id !== "daily").map((t) => (
                <DropdownMenuItem key={t.id} onClick={() => openTemplate(t.id)} className="cursor-pointer">
                  {t.name}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("/settings?tab=templates")} className="cursor-pointer text-muted-foreground">
                Şablonları yönet…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="icon" variant="ghost" aria-label="Önceki gün" onClick={() => goTo(addDays(date, -1))}><ChevronLeft className="w-4 h-4" /></Button>
          {!isToday && <Button size="sm" variant="outline" onClick={() => navigate("/")}>Bugün</Button>}
          <Button size="icon" variant="ghost" aria-label="Sonraki gün" onClick={() => goTo(addDays(date, 1))}><ChevronRight className="w-4 h-4" /></Button>
        </div>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_340px] 2xl:grid-cols-[380px_minmax(0,1fr)_380px]" data-testid="today-columns">
        {/* 1 — week / month and the hourly agenda */}
        <div className="min-w-0 space-y-3 lg:sticky lg:top-4 lg:self-start" data-testid="today-col-agenda">
          <WeekMonthWidget date={date} today={todayKey} counts={counts} onSelect={goTo} onMonthChange={setCalMonth} />
          <DayAgenda date={date} today={todayKey} spaceId={activeSpaceId} reloadKey={reloadKey} onChanged={changed} />
        </div>

        {/* 2 — the day's notes */}
        <div className="min-w-0 space-y-4" data-testid="today-col-notes">
          <Section
            title="Hafta ve ay"
            action={
              <Link to={`/journal/month/${date.slice(0, 7)}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline" data-testid="today-month-link">
                <CalendarDays className="w-3 h-3" /> Aylık kayıt
              </Link>
            }
          >
            <PeriodNotesStrip date={date} reloadKey={reloadKey} showEmpty />
          </Section>

          {!data ? (
            <div className="text-sm text-muted-foreground">Yükleniyor…</div>
          ) : (
            <>
              <Section
                title="Günlük not"
                action={
                  data.daily_note && (
                    <Link to={objectPath(data.daily_note)} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                      Düzenle <ExternalLink className="w-3 h-3" />
                    </Link>
                  )
                }
              >
                {data.daily_note ? (
                  <div className="prose-sm max-w-none" data-testid="today-daily-note">
                    <MarkdownView
                      content={data.daily_note.content}
                      onTaskToggle={(i, c) => toggleTask(data.daily_note!.note_id, i, c)}
                      onTaskToCard={async (i) => {
                        if (await taskToCard(data.daily_note!.note_id, i, undefined, navigate)) changed();
                      }}
                    />
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <Empty>Bu gün için günlük not yok.</Empty>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="outline" className="gap-1.5" data-testid="today-add-note">
                          <Plus className="w-4 h-4" /> Ekle
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-60">
                        <DropdownMenuItem onClick={() => navigate(`/new?date=${date}`)} className="cursor-pointer" data-testid="today-add-blank">
                          <FilePlus2 className="w-4 h-4 mr-2" /> Boş not
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={createDaily} className="cursor-pointer" data-testid="today-add-daily">
                          <Sun className="w-4 h-4 mr-2" /> Günlük not şablonuyla
                        </DropdownMenuItem>
                        {templates.some((t) => t.id !== "daily") && <DropdownMenuSeparator />}
                        {templates.filter((t) => t.id !== "daily").map((t) => (
                          <DropdownMenuItem key={t.id} onClick={() => openTemplate(t.id)} className="cursor-pointer">
                            <LayoutTemplate className="w-4 h-4 mr-2" /> {t.name}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
                {/* The Inbox lives here: what was captured, waiting to become notes */}
                <DayInbox date={date} isToday={isToday} dayCaptures={data.captures || []} onChanged={changed} />
                {data.daily_note && (
                  <div className="mt-3 border-t border-border/60 pt-3">
                    <QuickLog onSubmit={addToDay} kinds={["task", "event", "note", "object"]} testId="today-log-form" />
                  </div>
                )}
              </Section>

              <Section
                title={`Bu günün notları · ${dayNotes.length}`}
                action={
                  timelogTotal > 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground" data-testid="today-timelog-total">
                      <Timer className="w-3.5 h-3.5 text-emerald-500" /> {formatMinutes(timelogTotal)}
                    </span>
                  ) : undefined
                }
              >
                {dayTimelogs.length > 0 && (
                  <div className="mb-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 px-2 py-1.5" data-testid="today-timelogs">
                    <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                      <Timer className="w-3 h-3 text-emerald-500" /> Timelog
                      <span className="ml-auto tabular-nums">
                        {dayTimelogs.length} kayıt · toplam <b className="text-foreground">{formatMinutes(timelogTotal)}</b>
                      </span>
                    </div>
                    <ul className="space-y-0.5">
                      {dayTimelogs.map((it) => (
                        <li key={it.note_id}>
                          <Link to={`/note/${it.note_id}`} className="flex items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-emerald-500/10">
                            <span className="w-[5.5rem] shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                              {hhmmOf(it.top)}–{hhmmOf(it.bottom)}
                            </span>
                            <span className="min-w-0 flex-1 truncate">{it.title || "Timelog"}</span>
                            <span className="shrink-0 tabular-nums text-muted-foreground">{formatMinutes(it.bottom - it.top)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {dayNotes.length === 0 ? (
                  <Empty>Bu gün oluşturulan ya da tarihlenen not yok.</Empty>
                ) : (
                  <ul className="divide-y divide-border/60" data-testid="today-day-notes">
                    {dayNotes.map((o) => (
                      <li key={o.note_id}>
                        <Link to={objectPath(o)} className="flex items-center gap-2.5 rounded-md px-1 py-2 hover:bg-muted/50">
                          <TypeIcon icon={o.type_icon} color={o.type_color} className="w-4 h-4" />
                          <span className="flex-1 truncate text-sm">{o.title}</span>
                          <span className="text-[11px] text-muted-foreground">{o.type_name}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              {data.reminders.length > 0 && (
                <Section title="Hatırlatmalar">
                  <ul className="space-y-1.5">
                    {data.reminders.map((r) => (
                      <li key={r.reminder_id} className="flex items-center gap-2 text-sm">
                        <Bell className="w-3.5 h-3.5 text-amber-500" />
                        <span className="font-mono text-xs text-muted-foreground">{new Date(r.at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</span>
                        <Link to={`/note/${r.note_id}`} className="truncate hover:underline">{r.text}</Link>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
            </>
          )}

          <Section
            title="Alışkanlıklar"
            action={
              <Link to={`/journal/habits/${date.slice(0, 7)}`} className="text-xs text-primary hover:underline">
                Aylık tablo
              </Link>
            }
          >
            <DayHabits date={date} today={todayKey} spaceId={activeSpaceId} reloadKey={reloadKey} onChanged={changed} />
          </Section>
        </div>

        {/* 3 — pinned notes and open tasks */}
        <div className="min-w-0 lg:col-span-2 xl:col-span-1 xl:sticky xl:top-4 xl:self-start" data-testid="today-col-side">
          <PinnedAndTasks spaceId={activeSpaceId} reloadKey={reloadKey} onChanged={changed} />
        </div>
      </div>
    </PageShell>
  );
}
