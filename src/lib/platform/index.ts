/**
 * Platform abstraction layer.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CONTRACT — please keep this intact:
 *
 *   1. App code (pages, components, hooks) NEVER imports a Capacitor plugin
 *      directly. It imports from "@/lib/platform" only.
 *
 *   2. Only ./capabilities.ts may statically import from "@capacitor/core".
 *      Every other module here dynamic-imports its plugin *inside* a
 *      `if (isNative)` branch.
 *
 * Why: apneamate.com and the Lovable browser preview must keep working. A
 * top-level `import { Camera } from "@capacitor/camera"` pulls native plugin
 * code into the web bundle and can break the preview at import time. The
 * dynamic-import pattern guarantees the web path never touches native code, and
 * keeps those plugins out of the web bundle entirely.
 *
 * If you add a capability, follow the same shape: a web implementation, a native
 * implementation behind a dynamic import, and one exported function that hides
 * the difference.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export { isNative, isWeb, isIOS, isAndroid, platform } from "./capabilities";
export { appUrl, appDeepLink, authRedirectUrl } from "./urls";
export { onResume, onPause, onBackButton, exitApp } from "./appState";
export { share, type ShareOpts, type ShareResult } from "./share";
export { writeText } from "./clipboard";
export { saveAndShareFile } from "./files";
export {
  getCurrentPosition,
  LocationError,
  type Position,
  type PositionOpts,
} from "./geolocation";
export { keepAwake, allowSleep } from "./keepAwake";
export { speak, stopSpeaking, primeVoices, type SpeakOpts } from "./speech";
export { get as storageGet, set as storageSet, remove as storageRemove } from "./storage";
export { getPreferredLanguage, getDeviceMeta, type DeviceMeta } from "./device";
export { onAppUrlOpen, routeFromUrl, openExternal } from "./deepLinks";
export { initNativeUi, hideSplash, syncStatusBarToRoute, tapFeedback, haptic, type HapticKind } from "./ui";
export {
  checkPermission as checkPushPermission,
  ensurePushChannels,
  requestPermissionAndRegister as requestPushPermission,
  registerIfPermitted as registerPushIfPermitted,
  onToken as onPushToken,
  onForegroundPush,
  onPushTapped,
  clearBadge as clearPushBadge,
  getLastToken as getLastPushToken,
  type PushPermission,
  type PushPayload,
} from "./push";
