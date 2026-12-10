import * as React from "react";
import { useState, useEffect, useRef } from "react";
import { MapPin, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";

interface NominatimResult {
  display_name: string;
  name?: string;
  lat?: string;
  lon?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    hamlet?: string;
    municipality?: string;
    suburb?: string;
    neighbourhood?: string;
    island?: string;
    archipelago?: string;
    county?: string;
    state?: string;
    region?: string;
    country?: string;
  };
}

interface LocationAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onCoordinatesChange?: (lat: number | null, lng: number | null) => void;
  placeholder?: string;
  id?: string;
  /**
   * Report every keystroke through `onChange`, not only a picked suggestion.
   * For fields that accept a free description (a group's "main zone").
   */
  allowFreeText?: boolean;
}

// Build a short, specific label. Nominatim often returns no city/town for
// islands or natural places: in that case fall back to the island name or to
// the first (most specific) segment of the full display name, so we never end
// up labelling e.g. Lanzarote as just "Canarie".
const formatResult = (result: NominatimResult): string => {
  const addr = result.address;
  const firstSegment = result.display_name.split(",")[0]?.trim() || "";

  const primary =
    addr?.city ||
    addr?.town ||
    addr?.village ||
    addr?.hamlet ||
    addr?.municipality ||
    addr?.island ||
    addr?.suburb ||
    addr?.neighbourhood ||
    result.name ||
    firstSegment ||
    addr?.county ||
    "";

  const region = addr?.state || addr?.region || addr?.archipelago || addr?.county || "";

  if (primary && region && primary.toLowerCase() !== region.toLowerCase()) {
    return `${primary}, ${region}`;
  }
  if (primary) return primary;
  if (region) return region;
  return result.display_name.split(",").slice(0, 2).join(",").trim();
};


export const LocationAutocomplete = ({
  value,
  onChange,
  onCoordinatesChange,
  placeholder = "Milano, Lombardia",
  id = "location",
  allowFreeText = false,
}: LocationAutocompleteProps) => {
  const [query, setQuery] = useState(value);
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  // Last text that came from outside or from a picked suggestion: no lookup for it.
  const settledRef = useRef(value);

  // Sync external value changes
  useEffect(() => {
    setQuery((current) => {
      if (current === value) return current;
      settledRef.current = value;
      return value;
    });
  }, [value]);

  // Debounced search
  useEffect(() => {
    if (query.length < 3 || query === settledRef.current) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&accept-language=it&addressdetails=1&limit=5`
        );
        const data: NominatimResult[] = await res.json();
        setResults(data);
        setOpen(data.length > 0);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Close on click outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSelect = (result: NominatimResult) => {
    const formatted = formatResult(result);
    settledRef.current = formatted;
    setQuery(formatted);
    onChange(formatted);
    if (onCoordinatesChange) {
      const lat = result.lat ? Number(result.lat) : null;
      const lng = result.lon ? Number(result.lon) : null;
      onCoordinatesChange(
        Number.isFinite(lat) ? lat : null,
        Number.isFinite(lng) ? lng : null,
      );
    }
    setOpen(false);
    setResults([]);
  };

  return (
    <div ref={containerRef} className="relative flex-1">
      <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted z-10" />
      {loading && (
        <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted animate-spin z-10" />
      )}
      <Input
        id={id}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          // Without allowFreeText the value only changes when a suggestion is picked.
          if (allowFreeText) onChange(e.target.value);
        }}
        onFocus={() => {
          if (results.length > 0) setOpen(true);
        }}
        placeholder={placeholder}
        className="rounded-xl h-12 pl-10"
        autoComplete="off"
      />
      {open && results.length > 0 && (
        <ul className="absolute z-50 top-full mt-1 w-full bg-card border border-border rounded-xl shadow-lg overflow-hidden">
          {results.map((result, i) => (
            <li
              key={i}
              className="px-4 py-3 text-sm cursor-pointer hover:bg-accent/20 flex items-start gap-2 text-card-foreground"
              onMouseDown={() => handleSelect(result)}
            >
              <MapPin className="w-4 h-4 text-muted flex-shrink-0 mt-0.5" />
              <span className="min-w-0">
                <span className="block truncate">{formatResult(result)}</span>
                <span className="block text-xs text-muted-foreground truncate">
                  {result.display_name}
                </span>
              </span>
            </li>

          ))}
        </ul>
      )}
    </div>
  );
};
