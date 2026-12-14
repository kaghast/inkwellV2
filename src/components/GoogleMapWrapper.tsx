import React, { useState, useEffect } from "react";
import { APIProvider, Map, AdvancedMarker, useMap } from "@vis.gl/react-google-maps";
import { embedUrl, useMapsKey } from "@/lib/googleMaps";
import type { MapMouseEvent } from "@vis.gl/react-google-maps";

export type MapMaskTheme = "auto" | "dark" | "light" | "paper" | "standard" | "satellite";

export interface GoogleMapWrapperProps {
  center: { lat: number; lng: number };
  zoom?: number;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  maskTheme?: MapMaskTheme;
  interactive?: boolean;
  gestureHandling?: "greedy" | "cooperative" | "none";
  currentLocation?: { lat: number; lng: number } | null;
}

function MapCenterController({ center, zoom }: { center: { lat: number; lng: number }; zoom?: number }) {
  const map = useMap();
  useEffect(() => {
    if (map && center && typeof center.lat === "number" && typeof center.lng === "number") {
      map.panTo(center);
      if (zoom) map.setZoom(zoom);
    }
  }, [map, center.lat, center.lng, zoom]);
  return null;
}

/** Without a key (or when the script cannot load): Google's own embedded map, for looking only. */
function EmbeddedMap({ center, zoom = 12, className = "", style, onMapClick }: GoogleMapWrapperProps) {
  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} style={style} data-testid="google-map-embed">
      <iframe src={embedUrl(center.lat, center.lng, zoom)} title="Google Haritalar" className="h-full w-full border-0 bg-muted" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
      {onMapClick && (
        <p className="absolute inset-x-2 top-2 z-10 rounded-md border border-border bg-background/95 px-3 py-1.5 text-[11px] text-muted-foreground shadow-sm">
          Haritada tıklama, iğneler ve yer araması için Google Haritalar anahtarı (GOOGLE_MAPS_PLATFORM_KEY) gerekir.
        </p>
      )}
    </div>
  );
}

export default function GoogleMapWrapper(props: GoogleMapWrapperProps) {
  const {
    center,
    zoom = 12,
    className = "",
    style,
    children,
    onMapClick,
    maskTheme = "auto",
    interactive = true,
    currentLocation,
    gestureHandling = "greedy",
  } = props;

  const apiKey = useMapsKey();

  const [isDarkMode, setIsDarkMode] = useState(false);
  const [gmapError, setGmapError] = useState(false);

  useEffect(() => {
    const checkDark = () => {
      setIsDarkMode(document.documentElement.classList.contains("dark"));
    };
    checkDark();
    const observer = new MutationObserver(checkDark);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  if (apiKey === null) return <div className={`absolute inset-0 bg-muted ${className}`} />;
  if (!apiKey || gmapError) return <EmbeddedMap {...props} />;

  let mapTypeId = "roadmap";
  if (maskTheme === "satellite") {
    mapTypeId = "satellite";
  }

  return (
    <div className={`absolute inset-0 rounded-xl overflow-hidden ${className}`}>
      <APIProvider
        apiKey={apiKey}
        version="weekly"
        onError={(err) => {
          console.warn("[GoogleMaps] Failed loading Google Maps, showing the embedded map:", err);
          setGmapError(true);
        }}
      >
        <Map
          defaultCenter={center}
          defaultZoom={zoom}
          mapTypeId={mapTypeId}
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
          style={{ width: "100%", height: "100%", ...style }}
          disableDefaultUI={!interactive}
          gestureHandling={interactive ? gestureHandling : "none"}
          onClick={(e: MapMouseEvent) => {
            if (onMapClick && e.detail.latLng) {
              onMapClick(e.detail.latLng);
            }
          }}
        >
          <MapCenterController center={center} zoom={zoom} />
          {currentLocation && (
            <AdvancedMarker position={currentLocation} title="Mevcut Konumunuz">
              <div className="relative flex items-center justify-center">
                <div className="absolute w-6 h-6 rounded-full bg-blue-500 animate-ping opacity-75" />
                <div className="relative w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md" />
              </div>
            </AdvancedMarker>
          )}
          {children}
        </Map>
      </APIProvider>

      {/* Elegant Theme Mask Overlay */}
      <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-border/50 shadow-inner" />
      {isDarkMode && maskTheme !== "satellite" && (
        <div className="pointer-events-none absolute inset-0 bg-blue-950/5 mix-blend-color" />
      )}
    </div>
  );
}
