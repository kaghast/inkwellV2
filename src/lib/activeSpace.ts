import type { Space } from "@/lib/workspaceApi";

export const ACTIVE_SPACE_STORAGE_KEY = "inkwell_active_space_id";

export const SPACE_COLORS = [
  "#6366f1",
  "#0ea5e9",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#64748b",
] as const;

/**
 * Resolves the effective active workspace (space) ID from available spaces and a persisted preference.
 * Always skips archived spaces, falling back to the default space or the first active space.
 */
export function resolveActiveSpaceId(
  spaces: ReadonlyArray<Pick<Space, "space_id" | "is_default" | "archived">>,
  storedId: string | null | undefined
): string | null {
  const active = spaces.filter((s) => !s.archived);
  if (active.length === 0) return null;
  if (storedId && active.some((s) => s.space_id === storedId)) {
    return storedId;
  }
  const def = active.find((s) => s.is_default);
  return (def ?? active[0]).space_id;
}

export function readStoredSpaceId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SPACE_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function writeStoredSpaceId(spaceId: string | null): void {
  try {
    if (spaceId) {
      localStorage.setItem(ACTIVE_SPACE_STORAGE_KEY, spaceId);
    } else {
      localStorage.removeItem(ACTIVE_SPACE_STORAGE_KEY);
    }
  } catch {
    /* storage may be unavailable */
  }
}

/** Stored/selected value meaning "Tüm çalışma alanları" (no filter). */
export const ALL_SPACES_ID = "all";

/*
 * The space list requests are limited to (null = all spaces). Set by
 * WorkspaceProvider; read by the api interceptor so every page's tag, people,
 * sticker, phrase, area and note lists follow the header selection.
 */
let currentScope: string | null = null;
const scopeListeners = new Set<(scope: string | null) => void>();

export function getSpaceScope(): string | null {
  return currentScope;
}

export function setSpaceScope(scope: string | null): void {
  if (scope === currentScope) return;
  currentScope = scope;
  scopeListeners.forEach((fn) => fn(scope));
}

export function subscribeSpaceScope(fn: (scope: string | null) => void): () => void {
  scopeListeners.add(fn);
  return () => {
    scopeListeners.delete(fn);
  };
}

/** GET lists filtered by the active space, and POST endpoints that create a space-owned item. */
const SCOPED_LISTS = new Set(["/tags", "/people", "/stickers", "/phrases", "/areas", "/notes", "/item-counts"]);
const SCOPED_CREATES = new Set(["/tags", "/stickers", "/phrases", "/areas"]);

export function scopedRequestKind(method: string | undefined, url: string | undefined): "list" | "create" | null {
  if (!url) return null;
  const path = url.split("?")[0].replace(/\/+$/, "") || "/";
  const m = (method || "get").toLowerCase();
  if (m === "get" && SCOPED_LISTS.has(path)) return "list";
  if (m === "post" && SCOPED_CREATES.has(path)) return "create";
  return null;
}
