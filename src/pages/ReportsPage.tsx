import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { BarChart3, Clock, Filter, Hash, Loader2, RotateCcw, Tags, Timer, X } from "lucide-react";
import AppMenubar from "@/components/AppMenubar";
import api, { formatApiError } from "@/lib/api";
import { useTheme } from "@/contexts/ThemeContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  MAX_SERIES,
  NO_AREA_KEY,
  OTHER_KEY,
  buildChartRows,
  filterByTags,
  formatMinutes,
  niceMinuteTicks,
  noteTagCounts,
  seriesOrder,
  seriesTotals,
  type ChartRow,
  type Granularity,
  type GroupBy,
  type TimelogAreaRef,
  type TimelogEntry,
} from "@/lib/timelogReport";

interface ReportData {
  timelog_tags: Array<{ tag_id: string; name: string; color: string | null; archived: boolean }>;
  areas: TimelogAreaRef[];
  entries: TimelogEntry[];
}

/* Categorical palette (fixed order, validated for light and dark surfaces). */
const SERIES_LIGHT = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const SERIES_DARK = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];
const OTHER_LIGHT = "#9ca3af";
const OTHER_DARK = "#6b7280";

const REPORTS = [{ key: "timelog", label: "Timelog", icon: Timer, description: "Süre kayıtları" }] as const;

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function shiftDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const PRESETS: Array<{ key: string; label: string; range: () => { from: string; to: string } }> = [
  { key: "30d", label: "Son 30 gün", range: () => ({ from: shiftDays(today(), -29), to: today() }) },
  { key: "month", label: "Bu ay", range: () => ({ from: `${today().slice(0, 7)}-01`, to: today() }) },
  {
    key: "quarter",
    label: "Bu çeyrek",
    range: () => {
      const t = today();
      const q = Math.floor((Number(t.slice(5, 7)) - 1) / 3);
      return { from: `${t.slice(0, 4)}-${String(q * 3 + 1).padStart(2, "0")}-01`, to: t };
    },
  },
  { key: "year", label: "Bu yıl", range: () => ({ from: `${today().slice(0, 4)}-01-01`, to: today() }) },
  { key: "12m", label: "Son 12 ay", range: () => ({ from: shiftDays(today(), -364), to: today() }) },
];

const CHARTS: Array<{ g: Granularity; title: string; subtitle: string }> = [
  { g: "day", title: "Günlük dağılım", subtitle: "Her gün kaydedilen süre" },
  { g: "month", title: "Aylık dağılım", subtitle: "Ay başına toplam süre" },
  { g: "quarter", title: "Çeyreklik dağılım", subtitle: "Üç aylık dönemlere göre toplam" },
];

function hoursTick(v: number): string {
  if (v === 0) return "0";
  if (v < 60) return `${Math.round(v)} dk`;
  const h = v / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} sa`;
}

export default function ReportsPage() {
  const { theme } = useTheme();
  const { scopeSpaceId, allSpaces, activeSpace } = useWorkspace();
  const dark = theme === "dark";

  const initial = PRESETS.find((p) => p.key === "year")!.range();
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [preset, setPreset] = useState<string | null>("year");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [groupBy, setGroupBy] = useState<GroupBy>("tag");
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const rangeValid = Boolean(from && to && from <= to);

  useEffect(() => {
    if (!rangeValid) return;
    let alive = true;
    setLoading(true);
    setError(null);
    api
      .get<ReportData>("/reports/timelog", { params: { from, to, space_id: scopeSpaceId || "all" } })
      .then((r) => alive && setData(r.data))
      .catch((e) => alive && setError(formatApiError(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [from, to, scopeSpaceId, rangeValid]);

  const timelogSet = useMemo(() => new Set((data?.timelog_tags || []).map((t) => t.name.toLowerCase())), [data]);
  const allEntries = data?.entries || [];
  const entries = useMemo(() => filterByTags(allEntries, selectedTags, timelogSet), [allEntries, selectedTags, timelogSet]);

  // Series identity is fixed by the date range, so a tag filter never repaints the survivors
  const series = useMemo(() => seriesOrder(allEntries, groupBy), [allEntries, groupBy]);
  const palette = dark ? SERIES_DARK : SERIES_LIGHT;
  const colorOf = (key: string) => (key === OTHER_KEY ? (dark ? OTHER_DARK : OTHER_LIGHT) : palette[series.keys.indexOf(key) % MAX_SERIES]);

  const areaById = useMemo(() => new Map((data?.areas || []).map((a) => [a.area_id, a])), [data]);
  const labelOf = (key: string): string => {
    if (key === OTHER_KEY) return "Diğer";
    if (groupBy === "tag") return `#${key}`;
    if (key === NO_AREA_KEY) return "Alansız";
    const a = areaById.get(key);
    if (!a) return "Silinmiş alan";
    const parent = a.parent_id ? areaById.get(a.parent_id) : null;
    return parent ? `${parent.name} › ${a.name}` : a.name;
  };

  const totals = useMemo(() => seriesTotals(entries, groupBy), [entries, groupBy]);
  const totalMinutes = entries.reduce((s, e) => s + e.minutes, 0);
  const activeDays = new Set(entries.map((e) => e.day)).size;
  const noteCount = new Set(entries.map((e) => e.note_id)).size;
  const areaDoubleCount = groupBy === "area" && entries.some((e) => e.area_ids.length > 1);

  const rows = useMemo(() => {
    const out: Record<Granularity, ChartRow[]> = { day: [], month: [], quarter: [] };
    for (const c of CHARTS) out[c.g] = buildChartRows(entries, groupBy, c.g, series, rangeValid ? { from, to } : null);
    return out;
  }, [entries, groupBy, series, from, to, rangeValid]);

  // Stacked height can exceed the real total when a note sits in several areas
  const ticks = useMemo(() => {
    const out = {} as Record<Granularity, number[]>;
    for (const c of CHARTS) {
      const max = Math.max(0, ...rows[c.g].map((r) => series.keys.reduce((s, k) => s + (Number(r[k]) || 0), 0)));
      out[c.g] = niceMinuteTicks(max);
    }
    return out;
  }, [rows, series]);

  const noteTags = useMemo(() => noteTagCounts(allEntries, timelogSet), [allEntries, timelogSet]);
  const usedTimelogTags = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of allEntries) m.set(e.tag, (m.get(e.tag) || 0) + e.minutes);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [allEntries]);

  const toggleTag = (t: string) => setSelectedTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  const applyPreset = (key: string) => {
    const p = PRESETS.find((x) => x.key === key);
    if (!p) return;
    const r = p.range();
    setFrom(r.from);
    setTo(r.to);
    setPreset(key);
  };
  const resetFilters = () => {
    applyPreset("year");
    setSelectedTags([]);
  };
  const filterCount = selectedTags.length + (preset === "year" ? 0 : 1);

  const grid = dark ? "hsl(0 0% 100% / 0.07)" : "hsl(0 0% 0% / 0.07)";
  const axis = dark ? "#9c9c9c" : "#666666";
  const surface = dark ? "#1a1a1a" : "#ffffff";

  const filtersPanel = (
    <div className="space-y-5" data-testid="reports-filters">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tarih aralığı</h3>
          {filterCount > 0 && (
            <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
              <RotateCcw className="h-3 w-3" /> Sıfırla
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] text-muted-foreground">
            Başlangıç
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => {
                setFrom(e.target.value);
                setPreset(null);
              }}
              className="mt-1 h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
              data-testid="reports-from"
            />
          </label>
          <label className="text-[11px] text-muted-foreground">
            Bitiş
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => {
                setTo(e.target.value);
                setPreset(null);
              }}
              className="mt-1 h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
              data-testid="reports-to"
            />
          </label>
        </div>
        {!rangeValid && <p className="mt-1.5 text-[11px] text-destructive">Başlangıç, bitişten sonra olamaz.</p>}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => applyPreset(p.key)}
              className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                preset === p.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Timer className="h-3.5 w-3.5" /> Timelog etiketleri
        </h3>
        {usedTimelogTags.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Bu aralıkta kayıt yok.</p>
        ) : (
          <div className="space-y-0.5">
            {usedTimelogTags.map(([t, min]) => (
              <TagCheck key={t} tag={t} checked={selectedTags.includes(t)} onToggle={toggleTag} meta={formatMinutes(min)} swatch={groupBy === "tag" ? colorOf(series.folded.has(t) ? OTHER_KEY : t) : undefined} />
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Tags className="h-3.5 w-3.5" /> Not etiketleri
        </h3>
        <p className="mb-2 text-[11px] text-muted-foreground">Timelog notlarında geçen diğer etiketler. Seçilirse yalnızca bu etiketleri taşıyan notlar sayılır.</p>
        {noteTags.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Timelog notlarında başka etiket yok.</p>
        ) : (
          <div className="max-h-72 space-y-0.5 overflow-y-auto pr-1">
            {noteTags.map(({ tag, notes }) => (
              <TagCheck key={tag} tag={tag} checked={selectedTags.includes(tag)} onToggle={toggleTag} meta={`${notes} not`} />
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const hasTimelogTags = (data?.timelog_tags.length || 0) > 0;

  return (
    <div className="min-h-screen bg-background text-foreground antialiased">
      <AppMenubar />
      <main className="pt-14 lg:pl-16">
        <div className="mx-auto grid w-full max-w-[1400px] gap-5 px-4 py-6 sm:px-6 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[200px_minmax(0,1fr)_270px]">
          {/* Left: report list */}
          <aside className="lg:sticky lg:top-20 lg:self-start" data-testid="reports-sidebar">
            <h2 className="mb-2 flex items-center gap-2 px-1 font-serif text-lg font-bold tracking-tight">
              <BarChart3 className="h-4 w-4 text-primary" /> Raporlar
            </h2>
            <nav className="flex gap-1 overflow-x-auto lg:flex-col">
              {REPORTS.map((r) => {
                const Icon = r.icon;
                return (
                  <button
                    key={r.key}
                    type="button"
                    aria-current="page"
                    data-testid={`reports-nav-${r.key}`}
                    className="flex shrink-0 items-center gap-2.5 rounded-lg border border-primary/25 bg-primary/10 px-3 py-2 text-left text-sm font-semibold text-primary"
                  >
                    <Icon className="h-4 w-4" />
                    <span className="flex flex-col leading-tight">
                      {r.label}
                      <span className="text-[10px] font-normal text-muted-foreground">{r.description}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Center: charts */}
          <section className="min-w-0 space-y-5" data-testid="reports-timelog">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="font-serif text-2xl font-bold tracking-tight">Timelog</h1>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {allSpaces ? "Tüm çalışma alanları" : activeSpace?.name || "Çalışma alanı"} · {from && to ? `${from} – ${to}` : "Tarih seçin"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-lg border border-border bg-secondary/50 p-0.5 text-xs" role="tablist" aria-label="Gruplama">
                  {(["tag", "area"] as GroupBy[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      role="tab"
                      aria-selected={groupBy === g}
                      onClick={() => setGroupBy(g)}
                      data-testid={`reports-group-${g}`}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors ${groupBy === g ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {g === "tag" ? "Etikete göre" : "Alana göre"}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium xl:hidden"
                >
                  <Filter className="h-3.5 w-3.5" /> Filtreler{filterCount > 0 ? ` (${filterCount})` : ""}
                </button>
              </div>
            </div>

            {selectedTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedTags.map((t) => (
                  <button key={t} type="button" onClick={() => toggleTag(t)} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px]">
                    #{t} <X className="h-3 w-3 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}

            {error ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">{error}</div>
            ) : loading && !data ? (
              <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Rapor hazırlanıyor…
              </div>
            ) : !hasTimelogTags ? (
              <div className="rounded-xl border border-dashed border-border bg-card/40 p-8 text-center" data-testid="reports-empty-setup">
                <Timer className="mx-auto h-8 w-8 text-muted-foreground" />
                <h3 className="mt-3 font-semibold">Henüz Timelog etiketin yok</h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                  Kenar çubuğundaki etiket ayarlarından bir etiketin türünü <b>Timelog</b> yap, sonra notlarına süreyi dakika olarak yaz:{" "}
                  <code className="rounded bg-muted px-1">#kodlama(45)</code>.
                </p>
                <Link to="/all-notes" className="mt-3 inline-block text-sm text-primary hover:underline">
                  Notlara git
                </Link>
              </div>
            ) : (
              <>
                <div className={`grid grid-cols-2 gap-3 sm:grid-cols-4 ${loading ? "opacity-60" : ""}`}>
                  <Stat icon={Clock} label="Toplam süre" value={formatMinutes(totalMinutes)} testId="reports-total" />
                  <Stat icon={Hash} label="Kayıt" value={String(entries.length)} />
                  <Stat icon={BarChart3} label="Not" value={String(noteCount)} />
                  <Stat icon={Timer} label="Günlük ortalama" value={activeDays ? formatMinutes(totalMinutes / activeDays) : "—"} hint={activeDays ? `${activeDays} aktif gün` : undefined} />
                </div>

                {entries.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-card/40 p-8 text-center text-sm text-muted-foreground" data-testid="reports-empty-range">
                    Seçili aralık ve etiketlerde timelog kaydı yok.
                  </div>
                ) : (
                  <>
                    {/* Legend: one shared key for the three charts */}
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-foreground" aria-label="Seriler">
                      {series.keys
                        .filter((k) => totals.some((t) => (series.folded.has(t.key) ? OTHER_KEY : t.key) === k))
                        .map((k) => (
                          <span key={k} className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: colorOf(k) }} />
                            {labelOf(k)}
                          </span>
                        ))}
                    </div>

                    {CHARTS.map((c) => (
                      <div key={c.g} className={`rounded-xl border border-border bg-card p-4 ${loading ? "opacity-60" : ""}`} data-testid={`reports-chart-${c.g}`}>
                        <div className="mb-3">
                          <h3 className="text-sm font-semibold">{c.title}</h3>
                          <p className="text-[11px] text-muted-foreground">{c.subtitle}</p>
                        </div>
                        <div className="h-60">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={rows[c.g]} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={c.g === "day" ? "12%" : "28%"}>
                              <CartesianGrid vertical={false} stroke={grid} />
                              <XAxis
                                dataKey="label"
                                tick={{ fontSize: 10, fill: axis }}
                                tickLine={false}
                                axisLine={{ stroke: grid }}
                                interval="preserveStartEnd"
                                minTickGap={c.g === "day" ? 18 : 6}
                              />
                              <YAxis
                                tick={{ fontSize: 10, fill: axis }}
                                tickLine={false}
                                axisLine={false}
                                width={44}
                                tickFormatter={hoursTick}
                                ticks={ticks[c.g]}
                                domain={[0, ticks[c.g][ticks[c.g].length - 1]]}
                              />
                              <Tooltip
                                cursor={{ fill: dark ? "hsl(0 0% 100% / 0.06)" : "hsl(0 0% 0% / 0.05)" }}
                                content={<ChartTooltip labelOf={labelOf} colorOf={colorOf} />}
                              />
                              {series.keys.map((k) => (
                                <Bar key={k} dataKey={k} stackId="t" fill={colorOf(k)} stroke={surface} strokeWidth={rows[c.g].length > 60 ? 0 : 1} isAnimationActive={false} maxBarSize={48} />
                              ))}
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    ))}

                    {/* Table view of the same totals */}
                    <div className="rounded-xl border border-border bg-card" data-testid="reports-table">
                      <div className="border-b border-border/70 px-4 py-2.5">
                        <h3 className="text-sm font-semibold">{groupBy === "tag" ? "Etiketlere göre toplam" : "Alanlara göre toplam"}</h3>
                        {areaDoubleCount && (
                          <p className="text-[11px] text-muted-foreground">Birden fazla alandaki notların süresi her alanda ayrı sayılır.</p>
                        )}
                      </div>
                      <table className="w-full text-sm">
                        <tbody>
                          {totals.map((t) => {
                            const key = series.folded.has(t.key) ? OTHER_KEY : t.key;
                            const share = totalMinutes ? (t.minutes / totalMinutes) * 100 : 0;
                            return (
                              <tr key={t.key} className="border-t border-border/50 first:border-t-0">
                                <td className="px-4 py-2">
                                  <span className="inline-flex items-center gap-2">
                                    <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: colorOf(key) }} />
                                    {groupBy === "tag" ? `#${t.key}` : labelOf(t.key)}
                                  </span>
                                </td>
                                <td className="w-1/3 px-2 py-2">
                                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, share)}%`, backgroundColor: colorOf(key) }} />
                                  </div>
                                </td>
                                <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs tabular-nums">{formatMinutes(t.minutes)}</td>
                                <td className="w-14 px-4 py-2 text-right font-mono text-xs tabular-nums text-muted-foreground">{share.toFixed(0)}%</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </>
            )}
          </section>

          {/* Right: filters (wide screens) */}
          <aside className="hidden xl:block xl:sticky xl:top-20 xl:self-start rounded-xl border border-border bg-card p-4">
            <h2 className="mb-4 flex items-center gap-1.5 text-sm font-semibold">
              <Filter className="h-4 w-4" /> Filtreler
            </h2>
            {filtersPanel}
          </aside>
        </div>
      </main>

      {/* Filters drawer on smaller screens */}
      {filtersOpen && (
        <div className="fixed inset-0 z-50 xl:hidden" role="dialog" aria-modal="true" aria-label="Filtreler">
          <div className="absolute inset-0 bg-black/40" onClick={() => setFiltersOpen(false)} />
          <div className="absolute right-0 top-0 h-full w-[300px] max-w-[85vw] overflow-y-auto border-l border-border bg-background p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <Filter className="h-4 w-4" /> Filtreler
              </h2>
              <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Kapat" className="rounded-md p-1 hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            {filtersPanel}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint, testId }: { icon: any; label: string; value: string; hint?: string; testId?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3" data-testid={testId}>
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-1 font-serif text-xl font-bold tabular-nums">{value}</div>
      {hint && <div className="text-[10px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function TagCheck({ tag, checked, onToggle, meta, swatch }: { tag: string; checked: boolean; onToggle: (t: string) => void; meta?: string; swatch?: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-muted/60">
      <input type="checkbox" checked={checked} onChange={() => onToggle(tag)} className="h-3.5 w-3.5 accent-primary" data-testid={`reports-tag-${tag}`} />
      {swatch && <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: swatch }} />}
      <span className="min-w-0 flex-1 truncate">#{tag}</span>
      {meta && <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{meta}</span>}
    </label>
  );
}

function ChartTooltip({ active, payload, label, labelOf, colorOf }: any) {
  if (!active || !payload || payload.length === 0) return null;
  const items = payload.filter((p: any) => Number(p.value) > 0).reverse();
  const total = payload[0]?.payload?.total || 0;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <div className="mb-1 font-semibold">{label}</div>
      {items.length === 0 ? (
        <div className="text-muted-foreground">Kayıt yok</div>
      ) : (
        <>
          {items.map((p: any) => (
            <div key={p.dataKey} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: colorOf(p.dataKey) }} />
                {labelOf(p.dataKey)}
              </span>
              <span className="font-mono tabular-nums">{formatMinutes(Number(p.value))}</span>
            </div>
          ))}
          {items.length > 1 && (
            <div className="mt-1 flex justify-between gap-4 border-t border-border pt-1 font-semibold">
              <span>Toplam</span>
              <span className="font-mono tabular-nums">{formatMinutes(total)}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
