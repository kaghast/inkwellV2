import React from "react";
import { AdvancedMarker, Pin } from "@vis.gl/react-google-maps";
import GoogleMapWrapper from "@/components/GoogleMapWrapper";

interface Props {
  lat: number;
  lng: number;
  height?: number;
}

export default function MiniMap({ lat, lng, height = 160 }: Props) {
  const center = { lat: Number(lat), lng: Number(lng) };
  return (
    <div style={{ height: `${height}px` }} className="relative w-full overflow-hidden rounded-lg border border-border" data-testid="mini-map">
      <GoogleMapWrapper center={center} zoom={14} gestureHandling="cooperative">
        <AdvancedMarker position={center}>
          <Pin background="#e11d48" glyphColor="#ffffff" borderColor="#ffe4e6" />
        </AdvancedMarker>
      </GoogleMapWrapper>
    </div>
  );
}
