// Google Maps is the only map provider: key, place search and place names.
import { useEffect, useState } from "react";
import api from "@/lib/api";

const usable = (k: unknown) => (typeof k === "string" && k.trim() && k !== "YOUR_API_KEY" ? k.trim() : "");

/** Key baked in at build time; when there is none the server is asked for the one it runs with. */
const BUILD_KEY =
  usable(process.env.GOOGLE_MAPS_PLATFORM_KEY) || usable((import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY);

let keyRequest: Promise<string> | null = null;
export function loadMapsKey(): Promise<string> {
  if (BUILD_KEY) return Promise.resolve(BUILD_KEY);
  keyRequest ||= api
    .get<{ key: string }>("/maps-config")
    .then(({ data }) => usable(data?.key))
    .catch(() => {
      keyRequest = null; // signed out or offline: ask again next time
      return "";
    });
  return keyRequest;
}

/** null while loading, "" when no key is configured. */
export function useMapsKey(): string | null {
  const [key, setKey] = useState<string | null>(BUILD_KEY || null);
  useEffect(() => {
    if (BUILD_KEY) return;
    let alive = true;
    loadMapsKey().then((k) => alive && setKey(k));
    return () => {
      alive = false;
    };
  }, []);
  return key;
}

export interface PlaceResult {
  id: string;
  name: string;
  display_name: string;
  lat: number;
  lng: number;
}

export class PlaceSearchError extends Error {}

/** The map on the page loads the Google script; wait for it. */
async function geocoder(): Promise<google.maps.Geocoder> {
  if (!(await loadMapsKey())) throw new PlaceSearchError("Yer araması için Google Haritalar anahtarı tanımlı değil.");
  const end = Date.now() + 8000;
  while (!(window as any).google?.maps?.importLibrary) {
    if (Date.now() > end) throw new PlaceSearchError("Google Haritalar yüklenemedi.");
    await new Promise((r) => setTimeout(r, 150));
  }
  const { Geocoder } = (await google.maps.importLibrary("geocoding")) as google.maps.GeocodingLibrary;
  return new Geocoder();
}

async function run(request: google.maps.GeocoderRequest): Promise<google.maps.GeocoderResult[]> {
  const g = await geocoder();
  try {
    return (await g.geocode({ ...request, language: "tr" })).results;
  } catch (e: any) {
    if (e?.code === "ZERO_RESULTS") return [];
    if (e?.code === "REQUEST_DENIED") {
      throw new PlaceSearchError("Google yer aramasını reddetti. Anahtar için Google Cloud'da “Geocoding API” açık olmalı.");
    }
    if (e?.code === "OVER_QUERY_LIMIT") throw new PlaceSearchError("Google Haritalar kullanım sınırı doldu.");
    throw e;
  }
}

type Component = { long_name: string; types: string[] };

/** Short name of a place from its address parts: the place itself, else street and district. */
export function placeName(components: Component[], formatted: string): string {
  const part = (...types: string[]) => components.find((c) => types.some((t) => c.types.includes(t)))?.long_name;
  const place = part("point_of_interest", "establishment", "premise", "park", "airport");
  if (place && !/^[\d/\s-]+$/.test(place)) return place;
  const street = part("route");
  const district = part("neighborhood", "sublocality", "administrative_area_level_4");
  if (street) return district ? `${street}, ${district}` : street;
  return district || part("locality", "administrative_area_level_2", "administrative_area_level_1") || formatted.split(",")[0].trim();
}

export async function searchPlaces(query: string, limit = 6): Promise<PlaceResult[]> {
  const results = await run({ address: query, region: "tr" });
  return results.slice(0, limit).map((r) => ({
    id: r.place_id,
    // An address result does not repeat the name of the business that was searched for
    name: r.types.some((t) => t === "point_of_interest" || t === "establishment") ? query : r.formatted_address.split(",")[0].trim(),
    display_name: r.formatted_address,
    lat: r.geometry.location.lat(),
    lng: r.geometry.location.lng(),
  }));
}

export async function nameOfPoint(lat: number, lng: number): Promise<string | null> {
  const [first] = await run({ location: { lat, lng } });
  return first ? placeName(first.address_components, first.formatted_address) : null;
}

/** Keyless Google map of one point, used when no key is configured. */
export const embedUrl = (lat: number, lng: number, zoom: number) =>
  `https://maps.google.com/maps?q=${lat},${lng}&z=${zoom}&hl=tr&output=embed`;
