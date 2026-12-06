// Distances between saved locations (pins) and the device position.

/** Great-circle distance in metres (haversine). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Pins farther than this from the device are not picked automatically. */
export const AUTO_LOCATION_RADIUS_M = 2000;

/** The saved location closest to `pos`, if one lies within `maxMeters`. */
export function nearestLocation<T extends { lat: number; lng: number }>(
  locations: T[],
  pos: { lat: number; lng: number },
  maxMeters = AUTO_LOCATION_RADIUS_M
): { location: T; meters: number } | null {
  let best: { location: T; meters: number } | null = null;
  for (const l of locations) {
    if (!Number.isFinite(l.lat) || !Number.isFinite(l.lng)) continue;
    const meters = distanceMeters(pos, l);
    if (meters <= maxMeters && (!best || meters < best.meters)) best = { location: l, meters };
  }
  return best;
}
