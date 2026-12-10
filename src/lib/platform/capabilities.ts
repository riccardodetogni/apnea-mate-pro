// The ONLY module in src/ allowed to statically import from @capacitor/core.
//
// @capacitor/core is a tiny web-safe shim: on a browser it reports platform
// "web" and isNativePlatform() === false. Every other module in this folder
// must dynamic-import its plugin *inside* a native branch, so that no native
// plugin code is ever pulled into the web bundle.
import { Capacitor } from "@capacitor/core";

/** Running inside a Capacitor native shell (iOS or Android). */
export const isNative = Capacitor.isNativePlatform();

/** "ios" | "android" | "web" */
export const platform = Capacitor.getPlatform();

export const isIOS = platform === "ios";
export const isAndroid = platform === "android";

/** Running in a normal browser (apneamate.com, or the Lovable preview). */
export const isWeb = !isNative;
