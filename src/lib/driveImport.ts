import api from "@/lib/api";

// Google Drive access for importing data (Settings > Veri Dışa / İçe Aktar). A
// separate permission from linking Drive files to notes: it reads file
// contents, so it is asked for only when the user imports.

export interface DriveImportStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  connected_at: string | null;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  mime_type: string;
  size: number | null;
  modified_time: string | null;
}

export interface RaindropPreview {
  file_name: string;
  summary: { bookmarks: number; folders: string[]; tags: string[]; oldest: string | null; newest: string | null };
  sample: Array<{ title: string; url: string; folder: string; tags: string[] }>;
}

export interface ImportJob {
  job_id: string;
  source: "raindrop";
  file_name: string;
  status: "running" | "done" | "failed";
  total: number;
  created: number;
  skipped: number;
  failed: number;
  areas_created: number;
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

const BASE = "/integrations/google-drive-import";

export const driveImportStatus = () => api.get<DriveImportStatus>(BASE).then((r) => r.data);

/** Opens Google's consent screen in a popup and resolves when the permission is granted. */
export async function connectDriveImport(): Promise<DriveImportStatus> {
  const popup = window.open("about:blank", "inkwell-gimport", "width=520,height=680");
  try {
    const { data } = await api.post<{ url: string }>(`${BASE}/connect`);
    if (popup && !popup.closed) popup.location.href = data.url;
    else {
      // Popup blocked: continue in this tab; the callback returns to Settings
      window.location.href = data.url;
      return new Promise(() => undefined);
    }
  } catch (err) {
    popup?.close();
    throw err;
  }
  return new Promise<DriveImportStatus>((resolve, reject) => {
    let done = false;
    const finish = async (error?: string) => {
      if (done) return;
      done = true;
      window.removeEventListener("message", onMessage);
      clearInterval(timer);
      const s = await driveImportStatus().catch(() => null);
      if (error) reject(new Error(error));
      else if (s?.connected) resolve(s);
      else reject(new Error("Google Drive izni tamamlanmadı"));
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "GIMPORT_CONNECTED") finish();
      else if (event.data?.type === "GIMPORT_ERROR") finish(event.data?.message || "Google Drive izni verilmedi");
    };
    window.addEventListener("message", onMessage);
    const timer = window.setInterval(() => {
      if (popup?.closed) finish();
    }, 700);
  });
}

export const disconnectDriveImport = () => api.delete(BASE).then(() => undefined);

export const listRaindropBackups = (q?: string) =>
  api.get<{ files: DriveBackupFile[] }>("/import/raindrop/drive-files", { params: { q: q || undefined } }).then((r) => r.data.files);

export const previewRaindrop = (fileId: string) => api.post<RaindropPreview>("/import/raindrop/preview", { file_id: fileId }).then((r) => r.data);

export const startRaindropImport = (fileId: string, opts: { folders_as_areas: boolean; skip_duplicates: boolean; space_id?: string | null }) =>
  api.post<ImportJob>("/import/raindrop", { file_id: fileId, ...opts }).then((r) => r.data);

export const importJob = (jobId: string) => api.get<ImportJob>(`/import/jobs/${jobId}`).then((r) => r.data);

// A Raindrop export from the user's computer (CSV or HTML), sent as text
export const previewRaindropUpload = (fileName: string, text: string) =>
  api.post<RaindropPreview>("/import/raindrop/upload/preview", { file_name: fileName, text }).then((r) => r.data);

export const startRaindropUploadImport = (fileName: string, text: string, opts: { folders_as_areas: boolean; skip_duplicates: boolean; space_id?: string | null }) =>
  api.post<ImportJob>("/import/raindrop/upload", { file_name: fileName, text, ...opts }).then((r) => r.data);
