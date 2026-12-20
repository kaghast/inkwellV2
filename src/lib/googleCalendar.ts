import { useEffect, useState } from "react";
import api from "@/lib/api";
import { convertEventToNoteDraft, type CalendarEvent } from "@/lib/calendar";

export interface GcalStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  connected_at: string | null;
}

let statusCache: GcalStatus | null = null;
let statusRequest: Promise<GcalStatus> | null = null;
const listeners = new Set<(s: GcalStatus) => void>();

function publish(s: GcalStatus) {
  statusCache = s;
  listeners.forEach((fn) => fn(s));
}

export function loadGcalStatus(force = false): Promise<GcalStatus> {
  if (statusCache && !force) return Promise.resolve(statusCache);
  if (!statusRequest || force) {
    statusRequest = api
      .get<GcalStatus>("/integrations/google-calendar")
      .then(({ data }) => {
        publish(data);
        return data;
      })
      .finally(() => {
        statusRequest = null;
      });
  }
  return statusRequest;
}

/** Shared connection status (Settings page and calendar panel stay in sync). */
export function useGcalStatus(): { status: GcalStatus | null; refresh: () => Promise<GcalStatus> } {
  const [status, setStatus] = useState<GcalStatus | null>(statusCache);
  useEffect(() => {
    listeners.add(setStatus);
    loadGcalStatus().then(setStatus).catch(() => undefined);
    return () => {
      listeners.delete(setStatus);
    };
  }, []);
  return { status, refresh: () => loadGcalStatus(true) };
}

/**
 * Opens Google's consent screen in a popup. The server keeps the resulting
 * refresh token, so this is needed only once per account.
 */
export async function connectGoogleCalendar(): Promise<GcalStatus> {
  // Open the popup synchronously (before any await) so it is not blocked.
  const popup = window.open("about:blank", "inkwell-gcal", "width=520,height=680");
  try {
    const { data } = await api.post<{ url: string }>("/integrations/google-calendar/connect");
    if (popup && !popup.closed) {
      popup.location.href = data.url;
    } else {
      // Popup blocked: continue in this tab; the callback returns to Settings.
      window.location.href = data.url;
      return new Promise(() => undefined);
    }
  } catch (err) {
    popup?.close();
    throw err;
  }

  return new Promise<GcalStatus>((resolve, reject) => {
    let done = false;
    const finish = async (error?: string) => {
      if (done) return;
      done = true;
      window.removeEventListener("message", onMessage);
      clearInterval(timer);
      const s = await loadGcalStatus(true).catch(() => statusCache);
      if (error) reject(new Error(error));
      else if (s?.connected) resolve(s);
      else reject(new Error("Google Takvim bağlantısı tamamlanmadı"));
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const t = event.data?.type;
      if (t === "GCAL_CONNECTED") finish();
      else if (t === "GCAL_ERROR") finish(event.data?.message || "Google Takvim bağlantısı kurulamadı");
    };
    window.addEventListener("message", onMessage);
    // The user may simply close the popup
    const timer = window.setInterval(() => {
      if (popup.closed) finish();
    }, 700);
  });
}

export async function disconnectGoogleCalendar(): Promise<void> {
  await api.delete("/integrations/google-calendar");
  await loadGcalStatus(true).catch(() => undefined);
}

export type ConvertedEvents = Record<string, { note_id: string; slug: string | null }>;

/** Which of these events were already made into notes. */
export async function fetchConvertedEvents(ids: string[]): Promise<ConvertedEvents> {
  if (!ids.length) return {};
  const { data } = await api.get<ConvertedEvents>("/integrations/google-calendar/converted", { params: { ids: ids.join(",") } });
  return data || {};
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * Makes a note of a calendar event, dated at its start (an all-day event at the
 * day). The note keeps the event id, so the event is made into a note only once.
 */
export async function convertEventToNote(event: CalendarEvent, isoDate: string, spaceId?: string | null): Promise<{ note_id: string; slug: string | null; title: string }> {
  const draft = convertEventToNoteDraft(event, isoDate);
  let date = `${isoDate}T00:00:00`;
  if (event.start.dateTime) {
    const d = new Date(event.start.dateTime);
    date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:00`;
  }
  const { data } = await api.post<{ note_id: string; slug: string | null }>("/notes", {
    title: draft.title,
    content: draft.content,
    date,
    period: "day",
    custom_fields: { gcal_event_id: event.id, ...(event.htmlLink ? { gcal_link: event.htmlLink } : {}) },
    ...(spaceId ? { space_id: spaceId } : {}),
  });
  return { note_id: data.note_id, slug: data.slug, title: draft.title };
}

export class GcalReconnectRequired extends Error {}

/** Events of one local day (YYYY-MM-DD), read through the server. */
export async function fetchGcalEventsForDate(isoDate: string): Promise<CalendarEvent[]> {
  const start = new Date(`${isoDate}T00:00:00`);
  const end = new Date(`${isoDate}T23:59:59.999`);
  try {
    const { data } = await api.get<CalendarEvent[]>("/integrations/google-calendar/events", {
      params: { time_min: start.toISOString(), time_max: end.toISOString() },
    });
    return Array.isArray(data) ? data : [];
  } catch (err: any) {
    if (err?.response?.status === 409) {
      await loadGcalStatus(true).catch(() => undefined);
      throw new GcalReconnectRequired(err.response.data?.detail || "Google Takvim yeniden bağlanmalı");
    }
    throw err;
  }
}
