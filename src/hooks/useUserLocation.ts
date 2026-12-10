import { useState, useEffect, useCallback } from "react";
import { getCurrentPosition, LocationError } from "@/lib/platform";

export interface UserLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface LocationState {
  location: UserLocation | null;
  loading: boolean;
  error: string | null;
  permissionDenied: boolean;
}

const LOCATION_STORAGE_KEY = "apnea-mate-user-location";
const LOCATION_EXPIRY_MS = 30 * 60 * 1000; // 30 minutes

export const useUserLocation = () => {
  const [state, setState] = useState<LocationState>({
    location: null,
    loading: true,
    error: null,
    permissionDenied: false,
  });

  const loadCachedLocation = useCallback(() => {
    try {
      const cached = localStorage.getItem(LOCATION_STORAGE_KEY);
      if (cached) {
        const { location, timestamp } = JSON.parse(cached);
        if (Date.now() - timestamp < LOCATION_EXPIRY_MS) {
          return location as UserLocation;
        }
      }
    } catch (e) {
      // Invalid cache, ignore
    }
    return null;
  }, []);

  const cacheLocation = useCallback((location: UserLocation) => {
    try {
      localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify({
        location,
        timestamp: Date.now(),
      }));
    } catch (e) {
      // Storage not available, ignore
    }
  }, []);

  const requestLocation = useCallback(() => {
    setState(prev => ({ ...prev, loading: true, error: null }));

    getCurrentPosition({
      enableHighAccuracy: false,
      timeout: 10000,
      maximumAge: 300000, // 5 minutes
    })
      .then((position) => {
        const location: UserLocation = {
          latitude: position.latitude,
          longitude: position.longitude,
          accuracy: position.accuracy,
        };
        cacheLocation(location);
        setState({
          location,
          loading: false,
          error: null,
          permissionDenied: false,
        });
      })
      .catch((error: unknown) => {
        const permissionDenied =
          error instanceof LocationError ? error.permissionDenied : false;
        setState({
          location: null,
          loading: false,
          error: error instanceof Error ? error.message : "Location unavailable",
          permissionDenied,
        });
      });
  }, [cacheLocation]);

  useEffect(() => {
    // Try to load cached location first
    const cached = loadCachedLocation();
    if (cached) {
      setState({
        location: cached,
        loading: false,
        error: null,
        permissionDenied: false,
      });
      // Still request fresh location in background
      getCurrentPosition()
        .then((position) => {
          const location: UserLocation = {
            latitude: position.latitude,
            longitude: position.longitude,
            accuracy: position.accuracy,
          };
          cacheLocation(location);
          setState(prev => ({ ...prev, location }));
        })
        .catch(() => {
          // Ignore errors when refreshing cached location
        });
    } else {
      requestLocation();
    }
  }, [loadCachedLocation, requestLocation, cacheLocation]);

  return {
    ...state,
    requestLocation,
    hasLocation: !!state.location,
  };
};

/**
 * The user's position, looked up only once `enabled` turns true (e.g. when a
 * "nearby" filter is picked), so opening a page never triggers the location
 * prompt by itself. Shares the 30-minute cache with useUserLocation.
 */
export const useLocationWhen = (enabled: boolean) => {
  const [location, setLocation] = useState<UserLocation | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || location) return;
    try {
      const cached = localStorage.getItem(LOCATION_STORAGE_KEY);
      if (cached) {
        const { location: loc, timestamp } = JSON.parse(cached);
        if (Date.now() - timestamp < LOCATION_EXPIRY_MS) {
          setLocation(loc as UserLocation);
          return;
        }
      }
    } catch {
      // Invalid cache, ask the device
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    getCurrentPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 })
      .then((position) => {
        if (cancelled) return;
        const loc: UserLocation = {
          latitude: position.latitude,
          longitude: position.longitude,
          accuracy: position.accuracy,
        };
        try {
          localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify({ location: loc, timestamp: Date.now() }));
        } catch {
          // Storage not available
        }
        setLocation(loc);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, location, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  return { location, loading, failed, retry };
};

// Calculate distance between two points in km using Haversine formula
export const calculateDistance = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};
