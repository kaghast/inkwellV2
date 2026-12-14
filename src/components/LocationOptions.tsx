import React from "react";
import type { LocationItem } from "@/types";

/** Options of a place <select>: saved places first, archived ones in their own part. */
export default function LocationOptions({ locations }: { locations: LocationItem[] }) {
  const option = (l: LocationItem) => (
    <option key={l.location_id} value={l.location_id}>
      {l.name}
    </option>
  );
  const archived = locations.filter((l) => l.archived);
  return (
    <>
      {locations.filter((l) => !l.archived).map(option)}
      {archived.length > 0 && <optgroup label="Arşivden">{archived.map(option)}</optgroup>}
    </>
  );
}
