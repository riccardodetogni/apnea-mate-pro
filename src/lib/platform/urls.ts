import { APP_SCHEME, SITE_URL } from "@/lib/env";
import { isNative } from "./capabilities";

/**
 * Canonical public URL for an in-app route.
 *
 * Under Capacitor, window.location.origin is "capacitor://localhost" (iOS) or
 * "http://localhost" (Android). Any URL built from it and then shared, emailed,
 * or embedded is useless to the recipient. Always build outward-facing links
 * from SITE_URL instead.
 */
export const appUrl = (path: string) => new URL(path, SITE_URL).toString();

/**
 * Where Supabase should send the user back to after an email flow.
 *
 * On web this returns exactly what the code did before (the real origin), so
 * apneamate.com, the staging deploy, and Lovable previews all keep working
 * against their own origin. On native it falls back to the canonical site,
 * because capacitor://localhost is not a routable URL.
 */
export const authRedirectUrl = (path: string) =>
  isNative ? appUrl(path) : `${window.location.origin}${path}`;

/**
 * A link that opens the native app on an in-app route, for use on web pages
 * (apneamate-staging://auth?confirmed=1). NativeBridge routes it on arrival.
 */
export const appDeepLink = (path: string) => `${APP_SCHEME}://${path.replace(/^\//, "")}`;
