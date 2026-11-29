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
