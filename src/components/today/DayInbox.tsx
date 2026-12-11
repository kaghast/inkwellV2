import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Check, FileText, Inbox as InboxIcon, Loader2, NotebookPen, Paperclip, X } from "lucide-react";
import { LinkPreviewCard } from "@/components/LinkPreview";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { formatApiError } from "@/lib/api";
import { uploadFile } from "@/lib/uploads";
import { INBOX_CHANGED, notifyInboxChanged, notifyJournalChanged, objectPath, wsApi, type Capture } from "@/lib/workspaceApi";

const STATUS: Record<Capture["status"], { label: string; cls: string }> = {
  new: { label: "Yeni", cls: "bg-muted text-muted-foreground" },
  processing: { label: "İşleniyor", cls: "bg-primary/15 text-primary animate-pulse" },
  ready: { label: "Hazır", cls: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  processed: { label: "İşlendi", cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
  failed: { label: "Hata", cls: "bg-destructive/15 text-destructive" },
};

/** True when the capture is only a link: it is shown as a bookmark preview card. */
export function isBookmarkCapture(c: Pick<Capture, "raw_text" | "raw_url">): boolean {
  if (!c.raw_url) return false;
  const t = (c.raw_text || "").trim();
  return !t || t === c.raw_url;
}

/** Pasted or attached image shown as is; other files (or a failed load) as a file link. */
function CaptureFile({ fileId }: { fileId: string }) {
  const [isImage, setIsImage] = useState(true);
  const src = `/api/files/${fileId}`;
  if (isImage) {
    return (
      <a href={src} target="_blank" rel="noreferrer" className="block" data-testid="day-inbox-image">
        <img
          src={src}
          alt="Yakalanan görsel"
          loading="lazy"
          className="max-h-72 w-auto max-w-full rounded-md border border-border/70 bg-muted object-contain"
          onError={() => setIsImage(false)}
        />
      </a>
    );
  }
  return (
    <a href={src} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
      <Paperclip className="h-3.5 w-3.5" /> Ekli dosyayı aç
    </a>
  );
}

function titleOf(c: Capture): string {
  const s = c.suggestion || {};
  const text = (c.raw_text || "").trim();
  let t = s.title && s.title !== "Adsız yakalama" ? s.title.trim() : "";
  // A pasted image is named after its file ("image.png"): nothing worth showing
  if (c.file_id && !text && (!t || /^(image|yapistirilan-[\d-]+)(\.\w+)?$/i.test(t))) return "";
  // The text below already starts with it
  if (t && text.startsWith(t.replace(/…$/, ""))) return "";
  return t;
}

/**
 * The Inbox inside Today's daily-note column. Today shows everything still
 * waiting; another day shows what was captured on it. Bookmarks render as
 * preview cards and pasted images inline; each item can become a note, a
 * line in the daily log, or be dropped.
 */
export default function DayInbox({
  date,
  isToday,
  dayCaptures,
  onChanged,
}: {
  date: string;
  isToday: boolean;
  dayCaptures: Capture[];
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const { refreshInbox, activeSpaceId } = useWorkspace();
  const [open, setOpen] = useState<Capture[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!isToday) return;
    wsApi
      .inbox("open")
      .then((r) => setOpen(r.items))
      .catch(() => setOpen([]));
  }, [isToday]);

  useEffect(() => {
    setOpen(null);
    load();
    window.addEventListener(INBOX_CHANGED, load);
    return () => window.removeEventListener(INBOX_CHANGED, load);
  }, [load]);

  // Paste anywhere on the page (outside a text field): an image or a link lands
  // in the Inbox of this day at once.
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']") || t.isContentEditable)) return;
      const file = Array.from(e.clipboardData?.files || []).find((f) => f.type.startsWith("image/"));
      const text = (e.clipboardData?.getData("text/plain") || "").trim();
      const url = /^https?:\/\/\S+$/i.test(text) ? text : null;
      if (!file && !url) return;
      e.preventDefault();
      try {
        const fileId = file ? (await uploadFile(file)).file_id : undefined;
        await wsApi.capture({
          text: url || undefined,
          file_id: fileId,
          source: file ? "image" : "paste",
          mode: "inbox",
          captured_on: date,
          space_id: activeSpaceId || undefined,
        });
        toast.success(file ? "Görsel gelen kutusuna eklendi" : "Bağlantı gelen kutusuna eklendi");
        notifyInboxChanged();
        refreshInbox();
        onChanged();
      } catch (err) {
        toast.error(formatApiError(err));
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [date, activeSpaceId, refreshInbox, onChanged]);

  const items = (isToday ? open || [] : dayCaptures).filter((c) => c.status !== "processed");

  // Poll while something is still being processed
  useEffect(() => {
    if (!items.some((c) => c.status === "new" || c.status === "processing")) return;
    const t = window.setTimeout(() => (isToday ? load() : onChanged()), 1500);
    return () => window.clearTimeout(t);
  }, [items, isToday, load, onChanged]);

  async function act(c: Capture, what: "note" | "log" | "reject") {
    setBusy(c.capture_id);
    try {
      if (what === "note") {
        const r = c.status === "ready" ? await wsApi.accept(c.capture_id, {}) : await wsApi.saveRaw(c.capture_id);
        toast.success("Not olarak kaydedildi", {
          action: { label: "Aç", onClick: () => navigate(objectPath({ slug: r.slug, note_id: r.object_id })) },
        });
      } else if (what === "log") {
        await wsApi.logCapture(c.capture_id, "note");
        notifyJournalChanged();
        toast.success("Günün kaydına eklendi");
      } else {
        await wsApi.reject(c.capture_id);
        toast.success("Reddedildi; ham metin saklandı");
      }
      notifyInboxChanged();
      refreshInbox();
      onChanged();
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setBusy(null);
    }
  }

  if (isToday && open === null) return null;
  if (items.length === 0) return null;

  return (
    <div className="mt-3 border-t border-border/60 pt-3" data-testid="day-inbox">
      <div className="mb-2 flex items-center gap-2">
        <InboxIcon className="h-3.5 w-3.5 text-amber-500" />
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Gelen kutusu · {items.length}
        </span>
        <Link to="/inbox" className="ml-auto text-xs text-primary hover:underline" data-testid="day-inbox-review-all">
          Ayrıntılı incele
        </Link>
      </div>
      <ul className="space-y-2.5">
        {items.map((c) => {
          const bookmark = isBookmarkCapture(c);
          const title = titleOf(c);
          const working = c.status === "new" || c.status === "processing";
          const text = bookmark ? "" : (c.raw_text || "").trim();
          return (
            <li key={c.capture_id} className="rounded-lg border border-border/70 bg-background/60 p-2.5" data-testid={`day-inbox-item-${c.capture_id}`}>
              <div className="mb-1.5 flex items-center gap-2">
                {c.file_id ? (
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                )}
                {title && !bookmark && <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>}
                {(!title || bookmark) && <span className="flex-1" />}
                {!isToday || c.captured_on === date ? null : (
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(`${c.captured_on}T12:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "short" })}
                  </span>
                )}
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS[c.status].cls}`}>
                  {working && <Loader2 className="mr-1 inline h-2.5 w-2.5 animate-spin" />}
                  {STATUS[c.status].label}
                </span>
              </div>

              {text && (
                <p className="mb-1.5 line-clamp-4 whitespace-pre-wrap text-sm text-foreground/90" data-testid="day-inbox-text">
                  {text}
                </p>
              )}
              {c.raw_url && (
                <div className="[&_.link-card]:my-0" data-testid="day-inbox-bookmark">
                  <LinkPreviewCard href={c.raw_url} label={bookmark && title ? title : undefined} />
                </div>
              )}
              {c.file_id && (
                <div className="mt-1.5">
                  <CaptureFile fileId={c.file_id} />
                </div>
              )}
              {c.error && <p className="mt-1.5 text-xs text-destructive">{c.error}</p>}

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Button size="sm" className="h-7 px-2 text-xs" disabled={!!busy} onClick={() => act(c, "note")} data-testid="day-inbox-save">
                  {busy === c.capture_id ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Check className="mr-1 h-3 w-3" />}
                  {c.status === "ready" ? "Not olarak kaydet" : "Hemen not yap"}
                </Button>
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={!!busy} onClick={() => act(c, "log")} data-testid="day-inbox-log">
                  <NotebookPen className="mr-1 h-3 w-3" /> Günlüğe ekle
                </Button>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" asChild>
                  <Link to={`/inbox?focus=${c.capture_id}`}>Düzenle</Link>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto h-7 px-2 text-xs text-destructive"
                  disabled={!!busy}
                  onClick={() => act(c, "reject")}
                  aria-label="Reddet"
                  data-testid="day-inbox-reject"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
