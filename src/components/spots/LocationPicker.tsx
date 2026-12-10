import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ChevronDown, ChevronUp, Crosshair, Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { getCurrentPosition } from "@/lib/platform";
import { reverseGeocodeShort } from "@/lib/geocode";

import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

// @ts-expect-error private Leaflet field, same bundler fix as SpotMiniMap
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const DEFAULT_CENTER: L.LatLngExpression = [44.4056, 8.9463]; // Genova, like the other maps
const PIN_ZOOM = 14;

const isCoord = (v: number | null | undefined): v is number =>
  typeof v === "number" && Number.isFinite(v);

export interface LocationPickerProps {
  latitude: number | null;
  longitude: number | null;
  /**
   * Fired on tap, drag end and "use my location". `label` is a short
   * reverse-geocoded address, only when `reverseGeocode` is on.
   */
  onChange: (lat: number, lng: number, label?: string) => void;
  /** Look up a short address for every pin move (spot creator). Off by default to spare Nominatim. */
  reverseGeocode?: boolean;
  /** Show the lat/lng readout under the map. */
  showCoordinates?: boolean;
  /** Classes for the map container (height is required). */
  className?: string;
}

/**
 * Click-to-pin Leaflet map with a draggable marker. Extracted from SpotCreator
 * so events and courses can refine the centroid that LocationAutocomplete
 * returns (e.g. "Lanzarote") down to the actual beach or pier.
 */
export const LocationPicker = ({
  latitude,
  longitude,
  onChange,
  reverseGeocode = false,
  showCoordinates = true,
  className = "h-[220px] rounded-xl overflow-hidden border border-border",
}: LocationPickerProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const reverseRef = useRef(reverseGeocode);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  onChangeRef.current = onChange;
  reverseRef.current = reverseGeocode;

  const hasPin = isCoord(latitude) && isCoord(longitude);

  const emit = async (lat: number, lng: number) => {
    if (reverseRef.current) {
      const label = await reverseGeocodeShort(lat, lng);
      onChangeRef.current(lat, lng, label ?? undefined);
    } else {
      onChangeRef.current(lat, lng);
    }
  };

  // Init once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current).setView(
      hasPin ? [latitude as number, longitude as number] : DEFAULT_CENTER,
      hasPin ? PIN_ZOOM : 6,
    );

    const cartoApiKey = import.meta.env.VITE_CARTO_API_KEY;
    const tiles = cartoApiKey
      ? `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${cartoApiKey}`
      : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";
    L.tileLayer(tiles, {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
      maxZoom: 19,
    }).addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      void emit(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;

    // A picker usually mounts inside a panel that has just expanded: size it once layout settles.
    requestAnimationFrame(() => map.invalidateSize());
    const timer = window.setTimeout(() => map.invalidateSize(), 200);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow external coordinate changes (autocomplete pick, my location, edit form hydration)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!hasPin) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    const pos: L.LatLngExpression = [latitude as number, longitude as number];
    if (!markerRef.current) {
      const marker = L.marker(pos, { draggable: true }).addTo(map);
      marker.on("dragend", () => {
        const p = marker.getLatLng();
        void emit(p.lat, p.lng);
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(pos);
    }
    map.setView(pos, Math.max(map.getZoom(), PIN_ZOOM), { animate: false });
  }, [latitude, longitude, hasPin]);

  const useMyLocation = async () => {
    setLocating(true);
    setLocateError(null);
    try {
      const pos = await getCurrentPosition();
      await emit(pos.latitude, pos.longitude);
    } catch {
      setLocateError(t("positionUnavailable"));
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="space-y-2">
      <div ref={containerRef} className={className} />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground min-w-0 truncate">
          {locateError
            ? locateError
            : hasPin && showCoordinates
              ? `${(latitude as number).toFixed(5)}, ${(longitude as number).toFixed(5)}`
              : hasPin
                ? t("locationPinSet")
                : t("locationNoPin")}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 gap-1.5"
          onClick={useMyLocation}
          disabled={locating}
        >
          {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
          {t("useMyLocation")}
        </Button>
      </div>
    </div>
  );
};

type LocationPickerFieldProps = Pick<
  LocationPickerProps,
  "latitude" | "longitude" | "onChange" | "reverseGeocode"
> & {
  /** Start expanded (forms where the pin is the main way to set the place). */
  defaultOpen?: boolean;
  /** Overrides the row title and the hint shown above the map. */
  title?: string;
  hint?: string;
};

/**
 * Collapsible form row for event/course forms: sits under LocationAutocomplete,
 * summarises whether a precise pin exists, and expands into the picker.
 */
export const LocationPickerField = ({
  latitude,
  longitude,
  onChange,
  reverseGeocode = false,
  defaultOpen = false,
  title,
  hint,
}: LocationPickerFieldProps) => {
  const [open, setOpen] = useState(defaultOpen);
  const hasPin = isCoord(latitude) && isCoord(longitude);

  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-3 py-2.5 text-left"
        aria-expanded={open}
      >
        <MapPin className="w-4 h-4 text-primary shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium text-foreground">{title ?? t("refineLocationOnMap")}</span>
          <span className="block text-xs text-muted-foreground truncate">
            {hasPin
              ? `${t("locationPinSet")} · ${(latitude as number).toFixed(4)}, ${(longitude as number).toFixed(4)}`
              : t("locationNoPin")}
          </span>
        </span>
        {open ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-2">
          <p className="text-xs text-muted-foreground">{hint ?? t("refineLocationHint")}</p>
          <LocationPicker
            latitude={latitude}
            longitude={longitude}
            onChange={onChange}
            reverseGeocode={reverseGeocode}
            showCoordinates={false}
          />
        </div>
      )}
    </div>
  );
};
