import { isNative } from "./capabilities";

export interface Position {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface PositionOpts {
  enableHighAccuracy?: boolean;
  timeout?: number;
  maximumAge?: number;
}

export class LocationError extends Error {
  permissionDenied: boolean;
  constructor(message: string, permissionDenied: boolean) {
    super(message);
    this.name = "LocationError";
    this.permissionDenied = permissionDenied;
  }
}

/**
 * Get the device position.
 *
 * navigator.geolocation does work inside a Capacitor webview, but only once the
 * native permission has been granted, and the error reporting is vaguer. Using
 * the plugin on native gives us a real permission prompt driven by the
 * Info.plist / manifest strings and a clearer denied signal.
 */
export async function getCurrentPosition(opts: PositionOpts = {}): Promise<Position> {
  const { enableHighAccuracy = false, timeout = 10_000, maximumAge = 300_000 } = opts;

  if (isNative) {
    const { Geolocation } = await import("@capacitor/geolocation");
    try {
      const perm = await Geolocation.checkPermissions();
      if (perm.location !== "granted") {
        const asked = await Geolocation.requestPermissions({ permissions: ["location"] });
        if (asked.location !== "granted") {
          throw new LocationError("Location permission denied", true);
        }
      }
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy,
        timeout,
        maximumAge,
      });
      return {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      };
    } catch (e) {
      if (e instanceof LocationError) throw e;
      const msg = e instanceof Error ? e.message : String(e);
      // The plugin surfaces denial as a message rather than a code.
      throw new LocationError(msg, /denied|permission/i.test(msg));
    }
  }

  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw new LocationError("Geolocation not supported", false);
  }

  return new Promise<Position>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      (error) =>
        reject(new LocationError(error.message, error.code === error.PERMISSION_DENIED)),
      { enableHighAccuracy, timeout, maximumAge },
    );
  });
}
