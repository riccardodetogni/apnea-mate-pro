import { ExternalLink } from "lucide-react";
import { SpotMiniMap } from "@/components/spots/SpotMiniMap";
import { openExternal } from "@/lib/platform";
import { t } from "@/lib/i18n";

/** Google's universal search URL: opens the Maps app where installed, the web map elsewhere. */
const mapsUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

interface LocationPreviewProps {
  latitude: number;
  longitude: number;
  className?: string;
}

/** Mini map + "open in Maps" for event/course detail pages. */
export const LocationPreview = ({ latitude, longitude, className = "" }: LocationPreviewProps) => {
  const open = () => void openExternal(mapsUrl(latitude, longitude));
  return (
    <div className={`space-y-2 ${className}`}>
      <SpotMiniMap
        latitude={latitude}
        longitude={longitude}
        className="h-[140px] rounded-xl overflow-hidden border border-white/10"
        onClick={open}
      />
      <button
        type="button"
        onClick={open}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
      >
        <ExternalLink className="w-3.5 h-3.5" />
        {t("openInMaps")}
      </button>
    </div>
  );
};
