import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, Bookmark, CheckCircle2, FileText, FolderTree, HardDrive, Laptop, Link2Off, Loader2, RefreshCw, Search, Tags, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatApiError } from "@/lib/api";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  connectDriveImport,
  disconnectDriveImport,
  driveImportStatus,
  importJob,
  listRaindropBackups,
  previewRaindrop,
  previewRaindropUpload,
  startRaindropImport,
  startRaindropUploadImport,
  type DriveBackupFile,
  type DriveImportStatus,
  type ImportJob,
  type RaindropPreview,
} from "@/lib/driveImport";

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" }) : "—";
const fmtSize = (n: number | null) => (n == null ? "" : n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Settings > Veri içe aktar. First source: a Raindrop.io backup (CSV or HTML)
 * read from the user's Google Drive and turned into notes.
 */
export default function ImportSettings() {
  return (
    <div className="space-y-6 animate-in fade-in duration-200" data-testid="settings-import">
      <div>
        <h2 className="font-serif text-2xl font-bold flex items-center gap-2">
          <Upload className="w-5 h-5 text-sky-500" strokeWidth={1.5} /> Veri içe aktar
        </h2>
        <p className="text-xs text-muted-foreground mt-1">
          Başka uygulamalardaki verilerini Inkwell'e taşı. İçe aktarılan her kayıt bir not olur; kaynağındaki hiçbir şey değişmez.
        </p>
      </div>
      <RaindropImport />
    </div>
  );
}

const MAX_LOCAL_BYTES = 20 * 1024 * 1024;

function RaindropImport() {
  const { activeSpaceId } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<DriveImportStatus | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [files, setFiles] = useState<DriveBackupFile[] | null>(null);
  const [listing, setListing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<DriveBackupFile | null>(null);
  // A Raindrop export chosen from the computer (its text is sent as is)
  const [local, setLocal] = useState<{ name: string; text: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [preview, setPreview] = useState<RaindropPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [foldersAsAreas, setFoldersAsAreas] = useState(true);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [starting, setStarting] = useState(false);

  const refreshStatus = useCallback(() => driveImportStatus().then(setStatus).catch(() => setStatus(null)), []);
  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  // Result of the no-popup fallback (?gimport=connected|error)
  useEffect(() => {
    const r = searchParams.get("gimport");
    if (!r) return;
    if (r === "connected") toast.success("Google Drive izni verildi");
    else toast.error("Google Drive izni verilmedi");
    const next = new URLSearchParams(searchParams);
    next.delete("gimport");
    setSearchParams(next, { replace: true });
    refreshStatus();
  }, [searchParams, setSearchParams, refreshStatus]);

  const loadFiles = useCallback(async (query?: string) => {
    setListing(true);
    setListError(null);
    try {
      setFiles(await listRaindropBackups(query));
    } catch (e: any) {
      if (e?.response?.data?.code === "reconnect_required") refreshStatus();
      setListError(formatApiError(e));
      setFiles([]);
    } finally {
      setListing(false);
    }
  }, [refreshStatus]);

  useEffect(() => {
    if (status?.connected && files === null) loadFiles();
  }, [status?.connected, files, loadFiles]);

  // Follow the running import
  useEffect(() => {
    if (!job || job.status !== "running") return;
    const t = window.setTimeout(() => {
      importJob(job.job_id)
        .then((j) => {
          setJob(j);
          if (j.status === "done") toast.success(`${j.created} yer imi not olarak eklendi`);
          if (j.status === "failed") toast.error(j.error || "İçe aktarma başarısız oldu");
        })
        .catch(() => undefined);
    }, 800);
    return () => window.clearTimeout(t);
  }, [job]);

  async function connect() {
    setConnecting(true);
    try {
      const s = await connectDriveImport();
      setStatus(s);
      toast.success("Google Drive izni verildi");
    } catch (e) {
      toast.error(formatApiError(e) || "Google Drive izni verilmedi");
    } finally {
      setConnecting(false);
    }
  }

  async function disconnect() {
    await disconnectDriveImport().catch((e) => toast.error(formatApiError(e)));
    setFiles(null);
    if (picked) {
      setPicked(null);
      setPreview(null);
    }
    refreshStatus();
  }

  async function pickLocal(file: File | undefined | null) {
    if (!file) return;
    if (!/\.(csv|html?)$/i.test(file.name)) {
      toast.error("Raindrop'un CSV ya da HTML dışa aktarım dosyasını seç");
      return;
    }
    if (file.size > MAX_LOCAL_BYTES) {
      toast.error("Dosya çok büyük (en fazla 20 MB)");
      return;
    }
    setPicked(null);
    setPreview(null);
    setJob(null);
    setPreviewing(true);
    try {
      const text = await file.text();
      const p = await previewRaindropUpload(file.name, text);
      setLocal({ name: file.name, text });
      setPreview(p);
    } catch (e) {
      toast.error(formatApiError(e));
      setLocal(null);
    } finally {
      setPreviewing(false);
    }
  }

  async function pick(f: DriveBackupFile) {
    setLocal(null);
    setPicked(f);
    setPreview(null);
    setJob(null);
    setPreviewing(true);
    try {
      setPreview(await previewRaindrop(f.id));
    } catch (e) {
      toast.error(formatApiError(e));
      setPicked(null);
    } finally {
      setPreviewing(false);
    }
  }

  async function start() {
    if (!picked && !local) return;
    setStarting(true);
    const opts = { folders_as_areas: foldersAsAreas, skip_duplicates: skipDuplicates, space_id: activeSpaceId || null };
    try {
      setJob(local ? await startRaindropUploadImport(local.name, local.text, opts) : await startRaindropImport(picked!.id, opts));
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setStarting(false);
    }
  }

  const done = job ? job.created + job.skipped + job.failed : 0;

  return (
    <section className="rounded-xl border border-border bg-card/40 p-4 space-y-4" data-testid="import-raindrop">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-sky-500/15 flex items-center justify-center shrink-0">
          <Bookmark className="w-4.5 h-4.5 text-sky-500" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Raindrop.io</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Raindrop dışa aktarımını (CSV ya da HTML) bilgisayarından ya da Google Drive'daki yedekten seç. Her yer imi bir "Makale / Web" notu
            olur: başlığı yer iminin başlığı, bağlantısı önizleme kartı; notu, alıntısı ve vurguları içeriğe, etiketleri #etiket olarak eklenir.
          </p>
        </div>
      </div>

      {/* From the computer */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Laptop className="w-3.5 h-3.5" /> Bilgisayardan
        </h4>
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            pickLocal(e.dataTransfer.files?.[0]);
          }}
          className={`flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-4 py-5 text-center cursor-pointer transition-colors ${
            dragOver ? "border-primary bg-primary/10" : local ? "border-primary/50 bg-primary/5" : "border-border hover:border-primary/60 bg-muted/20"
          }`}
          data-testid="import-local-drop"
        >
          <Upload className="w-5 h-5 text-muted-foreground" />
          <span className="text-xs font-medium">{local ? local.name : "Raindrop dışa aktarım dosyasını seç ya da buraya sürükle"}</span>
          <span className="text-[11px] text-muted-foreground">CSV ya da HTML · en fazla 20 MB · Raindrop › Ayarlar › Dışa aktar</span>
          <input
            type="file"
            accept=".csv,.html,.htm,text/csv,text/html"
            className="hidden"
            disabled={previewing || job?.status === "running"}
            onChange={(e) => {
              pickLocal(e.target.files?.[0]);
              e.target.value = "";
            }}
            data-testid="import-local-input"
          />
        </label>
      </div>

      {/* From Google Drive */}
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 pt-1">
        <HardDrive className="w-3.5 h-3.5" /> Google Drive'dan
      </h4>

      {status === null ? (
        <div className="text-xs text-muted-foreground flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Kontrol ediliyor…
        </div>
      ) : !status.configured ? (
        <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
          <AlertTriangle className="w-4 h-4 shrink-0" /> Google entegrasyonu sunucuda yapılandırılmamış (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).
        </div>
      ) : !status.connected ? (
        <div className="rounded-lg border border-dashed border-border p-4 space-y-3">
          <p className="text-xs text-muted-foreground">
            İçe aktarmak için Inkwell'in Drive'ındaki dosyaları <b>okumasına</b> izin vermen gerekiyor. Inkwell yalnızca senin seçtiğin yedeği
            indirir; Drive'ında hiçbir şeyi değiştirmez ya da silmez. İzni istediğin zaman buradan kaldırabilirsin.
          </p>
          <Button size="sm" onClick={connect} disabled={connecting} data-testid="import-drive-connect">
            {connecting ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5 mr-1.5" />}
            Google Drive'a izin ver
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            <span className="text-muted-foreground truncate">
              Drive okuma izni verildi{status.email ? ` · ${status.email}` : ""}
            </span>
            <Button variant="ghost" size="sm" className="ml-auto h-7 text-xs text-muted-foreground" onClick={disconnect} data-testid="import-drive-disconnect">
              <Link2Off className="w-3.5 h-3.5 mr-1" /> İzni kaldır
            </Button>
          </div>

          {/* Backup files */}
          <div className="space-y-2">
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                loadFiles(q.trim() || undefined);
              }}
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Raindrop yedekleri otomatik bulunur; başka bir dosya adı ara…"
                  className="w-full rounded-md border border-border bg-background pl-7 pr-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                  data-testid="import-drive-search"
                />
              </div>
              <Button type="submit" variant="outline" size="sm" className="h-8 text-xs" disabled={listing}>
                {listing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              </Button>
            </form>

            {listError && <p className="text-xs text-destructive">{listError}</p>}
            {files && files.length === 0 && !listing && !listError && (
              <p className="text-xs text-muted-foreground py-2">
                Drive'da Raindrop yedeği bulunamadı. Raindrop'ta Ayarlar › Yedekler'den Google Drive yedeğini aç ya da dışa aktardığın CSV/HTML
                dosyasını Drive'a yükleyip adını ara.
              </p>
            )}
            {files && files.length > 0 && (
              <ul className="divide-y divide-border/60 rounded-lg border border-border/70 max-h-64 overflow-y-auto" data-testid="import-drive-files">
                {files.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => pick(f)}
                      disabled={previewing || job?.status === "running"}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-muted/60 cursor-pointer ${picked?.id === f.id ? "bg-primary/10" : ""}`}
                      data-testid={`import-drive-file-${f.id}`}
                    >
                      <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                      <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                      <span className="shrink-0 text-muted-foreground">{fmtSize(f.size)}</span>
                      <span className="shrink-0 text-muted-foreground w-24 text-right">{fmtDate(f.modified_time)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

        </>
      )}

      {previewing && (
        <div className="text-xs text-muted-foreground flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Yedek okunuyor…
        </div>
      )}

      {/* Preview and options */}
      {preview && (picked || local) && (
        <div className="rounded-lg border border-border bg-background/60 p-3 space-y-3" data-testid="import-raindrop-preview">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat icon={Bookmark} value={preview.summary.bookmarks} label="yer imi" />
            <Stat icon={FolderTree} value={preview.summary.folders.length} label="klasör" />
            <Stat icon={Tags} value={preview.summary.tags.length} label="etiket" />
          </div>
          <p className="text-[11px] text-muted-foreground">
            {preview.file_name} · {fmtDate(preview.summary.oldest)} – {fmtDate(preview.summary.newest)}
          </p>
          <ul className="space-y-1">
            {preview.sample.map((s, i) => (
              <li key={i} className="text-xs truncate">
                <span className="font-medium">{s.title}</span>
                {s.folder && <span className="text-muted-foreground"> · {s.folder}</span>}
                {s.tags.length > 0 && <span className="text-sky-600 dark:text-sky-400"> {s.tags.map((t) => `#${t}`).join(" ")}</span>}
              </li>
            ))}
            {preview.summary.bookmarks > preview.sample.length && (
              <li className="text-[11px] text-muted-foreground">ve {preview.summary.bookmarks - preview.sample.length} yer imi daha…</li>
            )}
          </ul>

          <div className="space-y-1.5 border-t border-border/60 pt-3">
            <label className="flex items-start gap-2 text-xs cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={foldersAsAreas} onChange={(e) => setFoldersAsAreas(e.target.checked)} data-testid="import-folders-as-areas" />
              <span>
                Raindrop klasörlerini <b>alan</b> olarak ekle <span className="text-muted-foreground">(aynı adda alan varsa onu kullanır; alt klasörler alt alan olur)</span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-xs cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} data-testid="import-skip-duplicates" />
              <span>
                Notlarında zaten olan bağlantıları atla <span className="text-muted-foreground">(yedeği tekrar içe aktarınca yalnız yeniler eklenir)</span>
              </span>
            </label>
          </div>

          {!job && (
            <Button size="sm" onClick={start} disabled={starting} data-testid="import-raindrop-start">
              {starting ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 mr-1.5" />}
              {preview.summary.bookmarks} yer imini içe aktar
            </Button>
          )}
        </div>
      )}

      {/* Progress and result */}
      {job && (
        <div className="rounded-lg border border-border p-3 space-y-2" data-testid="import-raindrop-job">
          <div className="flex items-center gap-2 text-xs font-medium">
            {job.status === "running" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
            ) : job.status === "done" ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-destructive" />
            )}
            {job.status === "running" ? `İçe aktarılıyor… ${done} / ${job.total}` : job.status === "done" ? "İçe aktarma tamamlandı" : "İçe aktarma başarısız"}
          </div>
          <Progress value={job.total ? (done / job.total) * 100 : 0} className="h-1.5" />
          <p className="text-xs text-muted-foreground" data-testid="import-raindrop-result">
            {job.created} not eklendi · {job.skipped} zaten vardı, atlandı
            {job.failed > 0 ? ` · ${job.failed} eklenemedi` : ""}
            {job.areas_created > 0 ? ` · ${job.areas_created} yeni alan` : ""}
          </p>
          {job.error && <p className="text-xs text-destructive">{job.error}</p>}
          {job.status !== "running" && job.created > 0 && (
            <Link to="/all-notes" className="text-xs text-primary hover:underline">
              Notlara git
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function Stat({ icon: Icon, value, label }: { icon: React.ComponentType<{ className?: string }>; value: number; label: string }) {
  return (
    <div className="rounded-md bg-muted/50 py-2">
      <div className="flex items-center justify-center gap-1 text-base font-semibold">
        <Icon className="w-3.5 h-3.5 text-muted-foreground" /> {value}
      </div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
    </div>
  );
}
