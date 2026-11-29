import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { INBOX_CHANGED, wsApi, type InboxCounts, type Space, type TemplateInfo } from "@/lib/workspaceApi";
import { readStoredSpaceId, resolveActiveSpaceId, writeStoredSpaceId } from "@/lib/activeSpace";
import type { NoteType } from "@/types";

type PaletteMode = "all" | "search" | "actions" | "task" | "template";

interface WorkspaceCtx {
  inbox: InboxCounts | null;
  refreshInbox: () => void;
  spaces: Space[];
  refreshSpaces: () => void;
  activeSpaceId: string | null;
  activeSpace: Space | null;
  setActiveSpaceId: (spaceId: string) => void;
  noteTypes: NoteType[];
  typeById: (id?: string | null) => NoteType | undefined;
  paletteOpen: boolean;
  paletteMode: PaletteMode;
  openPalette: (mode?: PaletteMode) => void;
  closePalette: () => void;
  templateKey: string | null;
  templates: TemplateInfo[];
  refreshTemplates: () => void;
  openTemplate: (key: string | null) => void;
  registerCaptureFocus: (fn: (() => void) | null) => void;
  focusCapture: () => void;
}

const Ctx = createContext<WorkspaceCtx | null>(null);

function isEditable(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null;
  if (!t) return false;
  const tag = t.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [inbox, setInbox] = useState<InboxCounts | null>(null);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [preferredSpaceId, setPreferredSpaceId] = useState<string | null>(() => readStoredSpaceId());
  const [noteTypes, setNoteTypes] = useState<NoteType[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteMode, setPaletteMode] = useState<PaletteMode>("all");
  const [templateKey, setTemplateKey] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);
  const refreshTemplates = useCallback(() => {
    wsApi.templates().then(setTemplates).catch(() => undefined);
  }, []);
  const captureFocus = useRef<(() => void) | null>(null);

  const refreshInbox = useCallback(() => {
    if (!user) return;
    wsApi.inboxCounts().then(setInbox).catch(() => undefined);
  }, [user]);
  const refreshSpaces = useCallback(() => {
    if (!user) return;
    wsApi.spaces().then(setSpaces).catch(() => undefined);
  }, [user]);

  const activeSpaceId = useMemo(
    () => resolveActiveSpaceId(spaces, preferredSpaceId),
    [spaces, preferredSpaceId]
  );

  const activeSpace = useMemo(
    () => (activeSpaceId ? spaces.find((s) => s.space_id === activeSpaceId) ?? null : null),
    [spaces, activeSpaceId]
  );

  const setActiveSpaceId = useCallback((spaceId: string) => {
    setPreferredSpaceId(spaceId);
    writeStoredSpaceId(spaceId);
  }, []);

  // Keep localStorage synced when resolved active space auto-heals (e.g. archived/deleted space)
  useEffect(() => {
    if (spaces.length === 0) return;
    if (activeSpaceId && activeSpaceId !== preferredSpaceId) {
      setPreferredSpaceId(activeSpaceId);
      writeStoredSpaceId(activeSpaceId);
    }
  }, [spaces.length, activeSpaceId, preferredSpaceId]);

  useEffect(() => {
    if (!user) {
      setInbox(null);
      setSpaces([]);
      return;
    }
    refreshInbox();
    refreshSpaces();
    refreshTemplates();
    api.get("/note-types").then((r) => setNoteTypes(r.data || [])).catch(() => undefined);
    const onChange = () => refreshInbox();
    window.addEventListener(INBOX_CHANGED, onChange);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refreshInbox();
    }, 30_000);
    return () => {
      window.removeEventListener(INBOX_CHANGED, onChange);
      window.clearInterval(timer);
    };
  }, [user, refreshInbox, refreshSpaces, refreshTemplates]);

  // While captures are being processed, poll faster so the badge updates.
  useEffect(() => {
    if (!inbox || inbox.new + inbox.processing === 0) return;
    const t = window.setTimeout(refreshInbox, 2500);
    return () => window.clearTimeout(t);
  }, [inbox, refreshInbox]);

  const openPalette = useCallback((mode: PaletteMode = "all") => {
    setPaletteMode(mode);
    setPaletteOpen(true);
  }, []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const focusCapture = useCallback(() => captureFocus.current?.(), []);

  // Global shortcuts. Single keys only fire outside editable fields so the
  // editors keep their own keys; we avoid browser-reserved Ctrl combos.
  useEffect(() => {
    if (!user) return;
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        setPaletteMode("all");
        return;
      }
      if (mod || e.altKey || isEditable(e.target) || document.querySelector("[role=dialog]")) return;
      const now = Date.now();
      if (pendingG && now - pendingG < 1200) {
        pendingG = 0;
        const dest = { h: "/", i: "/inbox", t: "/", k: "/all-notes", s: "/settings?tab=spaces", m: "/journal/month", j: "/journal" }[e.key.toLowerCase()];
        if (dest) {
          e.preventDefault();
          navigate(dest);
        }
        return;
      }
      if (e.key === "g") {
        pendingG = now;
        return;
      }
      if (e.key === "c") {
        e.preventDefault();
        captureFocus.current?.();
      } else if (e.key === "/") {
        e.preventDefault();
        openPalette("search");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [user, navigate, openPalette]);

  const value = useMemo<WorkspaceCtx>(
    () => ({
      inbox,
      refreshInbox,
      spaces,
      refreshSpaces,
      activeSpaceId,
      activeSpace,
      setActiveSpaceId,
      noteTypes,
      typeById: (id) => noteTypes.find((t) => t.type_id === (id || "type_plain")),
      paletteOpen,
      paletteMode,
      openPalette,
      closePalette,
      templateKey,
      templates,
      refreshTemplates,
      openTemplate: setTemplateKey,
      registerCaptureFocus: (fn) => {
        captureFocus.current = fn;
      },
      focusCapture,
    }),
    [inbox, refreshInbox, spaces, refreshSpaces, activeSpaceId, activeSpace, setActiveSpaceId, noteTypes, paletteOpen, paletteMode, openPalette, closePalette, templateKey, templates, refreshTemplates, focusCapture]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): WorkspaceCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return c;
}
