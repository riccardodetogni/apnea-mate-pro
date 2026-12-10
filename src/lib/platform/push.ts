import { isNative, platform as currentPlatform } from "./capabilities";

export type PushPermission = "granted" | "denied" | "prompt";

export interface PushPayload {
  title?: string;
  body?: string;
  route?: string;
  notificationId?: string;
  type?: string;
}

type Unsub = () => void;

/** Last token we registered, kept so logout can revoke exactly that row. */
let lastToken: string | null = null;
export const getLastToken = () => lastToken;

/** Current permission state, without prompting. */
export async function checkPermission(): Promise<PushPermission> {
  if (!isNative) return "denied";
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const res = await PushNotifications.checkPermissions();
    return res.receive as PushPermission;
  } catch {
    return "denied";
  }
}

/**
 * Show the OS permission prompt and, if granted, register with APNs/FCM.
 *
 * iOS gives an app exactly ONE shot at this prompt, ever — once denied it can
 * only be changed in Settings. Callers must therefore gate this behind an
 * in-app explanation rather than firing it on launch.
 */
export async function requestPermissionAndRegister(): Promise<PushPermission> {
  if (!isNative) return "denied";
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    let status = (await PushNotifications.checkPermissions()).receive as PushPermission;
    if (status === "prompt") {
      status = (await PushNotifications.requestPermissions()).receive as PushPermission;
    }
    if (status === "granted") {
      await ensurePushChannels();
      await PushNotifications.register();
    }
    return status;
  } catch {
    return "denied";
  }
}

/**
 * Android notification channels.
 *
 * The dispatcher sends android.notification.channel_id of "chat" or "social".
 * If a channel does not exist the notification is posted silently with default
 * importance, so these must be created before the first push arrives. No-op on iOS.
 */
export async function ensurePushChannels(): Promise<void> {
  if (!isNative || currentPlatform !== "android") return;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    await PushNotifications.createChannel({
      id: "chat",
      name: "Messaggi",
      description: "Nuovi messaggi in chat",
      importance: 5,
      visibility: 1,
      vibration: true,
    });
    await PushNotifications.createChannel({
      id: "social",
      name: "Attività",
      description: "Richieste di partecipazione, gruppi, eventi e corsi",
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch {
    /* no-op */
  }
}

/** Register with the OS without prompting (safe when already granted). */
export async function registerIfPermitted(): Promise<void> {
  if (!isNative) return;
  if ((await checkPermission()) !== "granted") return;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    await ensurePushChannels();
    await PushNotifications.register();
  } catch {
    /* no-op */
  }
}

/** Fires with the APNs (iOS) or FCM (Android) token once registration succeeds. */
export async function onToken(cb: (token: string, platform: string) => void): Promise<Unsub> {
  if (!isNative) return () => {};
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const handle = await PushNotifications.addListener("registration", (t) => {
      lastToken = t.value;
      cb(t.value, currentPlatform);
    });
    const errHandle = await PushNotifications.addListener("registrationError", (e) => {
      // Never throw: a device without push must still run the app.
      console.warn("[push] registration error", e);
    });
    return () => {
      handle.remove();
      errHandle.remove();
    };
  } catch {
    return () => {};
  }
}

/** A push arriving while the app is in the foreground. */
export async function onForegroundPush(cb: (payload: PushPayload) => void): Promise<Unsub> {
  if (!isNative) return () => {};
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const handle = await PushNotifications.addListener("pushNotificationReceived", (n) => {
      cb(toPayload(n.title, n.body, n.data));
    });
    return () => handle.remove();
  } catch {
    return () => {};
  }
}

/** The user tapped a notification. Also fires for a cold start from a tap. */
export async function onPushTapped(cb: (payload: PushPayload) => void): Promise<Unsub> {
  if (!isNative) return () => {};
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const handle = await PushNotifications.addListener("pushNotificationActionPerformed", (a) => {
      const n = a.notification;
      cb(toPayload(n.title, n.body, n.data));
    });
    return () => handle.remove();
  } catch {
    return () => {};
  }
}

function toPayload(
  title: string | undefined,
  body: string | undefined,
  data: Record<string, unknown> | undefined,
): PushPayload {
  const d = data ?? {};
  return {
    title,
    body,
    // APNs puts our custom keys at the top level; FCM nests them under data.
    route: typeof d.route === "string" && d.route ? d.route : undefined,
    notificationId: typeof d.notification_id === "string" ? d.notification_id : undefined,
    type: typeof d.type === "string" ? d.type : undefined,
  };
}

/** Clear the iOS app-icon badge. Android launcher badges are OEM-dependent. */
export async function clearBadge(): Promise<void> {
  if (!isNative) return;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    await PushNotifications.removeAllDeliveredNotifications();
  } catch {
    /* no-op */
  }
}
