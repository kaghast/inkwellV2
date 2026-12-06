import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ListTodo, Pin } from "lucide-react";
import api, { formatApiError } from "@/lib/api";
import { taskPatchBody } from "@/lib/tasks";
import { journalApi, type BulletHit } from "@/lib/workspaceApi";
import type { Note } from "@/types";

const TASK_LIMIT = 60;

function Panel({ icon, title, count, action, children, testId }: { icon: React.ReactNode; title: string; count?: number; action?: React.ReactNode; children: React.ReactNode; testId: string }) {
  return (
    <section className="flex min-h-0 flex-col rounded-lg border border-border bg-card" data-testid={testId}>
      <header className="flex items-center gap-1.5 border-b border-border/70 px-3 py-2">
        {icon}
        <h2 className="text-sm font-semibold">{title}</h2>
        {count !== undefined && <span className="text-[11px] tabular-nums text-muted-foreground">· {count}</span>}
        <span className="ml-auto">{action}</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">{children}</div>
    </section>
  );
}

const empty = (text: string) => <p className="px-1 py-2 text-xs text-muted-foreground">{text}</p>;

/** Pinned notes on top, open tasks of all notes below. */
export default function PinnedAndTasks({ spaceId, reloadKey, onChanged }: { spaceId?: string | null; reloadKey?: number; onChanged?: () => void }) {
  const [pinned, setPinned] = useState<Note[] | null>(null);
  const [tasks, setTasks] = useState<{ items: BulletHit[]; truncated: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .get<Note[]>("/notes", { params: { pinned: "true" } })
      .then((r) => setPinned((Array.isArray(r.data) ? r.data : []).filter((n) => !n.archived)))
      .catch(() => setPinned([]));
    journalApi
      .bullets({ state: "open" })
      .then(setTasks)
      .catch(() => setTasks({ items: [], truncated: false }));
  }, []);
  useEffect(() => load(), [load, reloadKey, spaceId]);

  async function complete(t: BulletHit) {
    if (t.taskIndex === undefined) return;
    const key = `${t.note_id}-${t.taskIndex}`;
    setBusy(key);
    try {
      await api.patch(`/notes/${t.note_id}/tasks`, taskPatchBody(t.taskIndex, true));
      setTasks((cur) => (cur ? { ...cur, items: cur.items.filter((x) => !(x.note_id === t.note_id && x.taskIndex === t.taskIndex)) } : cur));
      onChanged?.();
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setBusy(null);
    }
  }

  const shownTasks = (tasks?.items || []).filter((t) => t.taskIndex !== undefined).slice(0, TASK_LIMIT);

  return (
    <div className="flex min-h-0 flex-col gap-4 xl:h-[calc(100vh-9rem)]">
      <Panel icon={<Pin className="h-3.5 w-3.5 text-amber-500" />} title="Sabitlenenler" count={pinned?.length} testId="today-pinned">
        {pinned === null ? (
          empty("Yükleniyor…")
        ) : pinned.length === 0 ? (
          empty("Sabitlenen not yok. Bir notu sabitleyince burada durur.")
        ) : (
          <ul className="space-y-0.5">
            {pinned.map((n) => (
              <li key={n.note_id}>
                <Link to={`/note/${n.slug || n.note_id}`} className="block truncate rounded px-1.5 py-1 text-sm hover:bg-muted" title={n.title || "Başlıksız Not"}>
                  {n.title || "Başlıksız Not"}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        icon={<ListTodo className="h-3.5 w-3.5 text-primary" />}
        title="Açık görevler"
        count={tasks ? tasks.items.length : undefined}
        action={
          <Link to="/journal/bullets?f=open" className="text-[11px] text-primary hover:underline">
            Tümü
          </Link>
        }
        testId="today-open-tasks"
      >
        {tasks === null ? (
          empty("Yükleniyor…")
        ) : shownTasks.length === 0 ? (
          empty("Tamamlanmamış görev yok.")
        ) : (
          <ul className="space-y-1">
            {shownTasks.map((t) => {
              const key = `${t.note_id}-${t.taskIndex}`;
              return (
                <li key={key} className="flex items-start gap-2 rounded px-1 py-1 text-sm hover:bg-muted/50">
                  <input
                    type="checkbox"
                    className="mt-1 shrink-0"
                    disabled={busy === key}
                    aria-label={`Tamamla: ${t.text}`}
                    onChange={() => complete(t)}
                    data-testid={`open-task-${key}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`break-words ${t.signifier === "priority" ? "font-medium" : ""}`}>
                      {t.signifier === "priority" && <span className="mr-1 text-red-500">!</span>}
                      {t.text}
                    </span>
                    <Link to={`/note/${t.slug || t.note_id}`} className="block truncate text-[11px] text-muted-foreground hover:underline">
                      {t.title || "Adsız"}
                      {t.date ? ` · ${t.date}` : ""}
                    </Link>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {tasks && tasks.items.length > shownTasks.length && (
          <Link to="/journal/bullets?f=open" className="mt-1 block px-1 text-[11px] text-primary hover:underline">
            +{tasks.items.length - shownTasks.length} görev daha
          </Link>
        )}
      </Panel>
    </div>
  );
}
