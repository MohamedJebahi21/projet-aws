// AWS deployment: browserPush subscription stored locally.
import {
  readNotificationPreferences,
  syncNotificationPreferences,
} from "@/lib/notificationPreferences";

const VAPID_PUBLIC_KEY = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY?.trim() || "";
const SERVICE_WORKER_READY_TIMEOUT_MS = 8_000;

export type BrowserPushReadiness = {
  supported: boolean;
  configured: boolean;
  secure: boolean;
  permission: NotificationPermission | "unsupported";
};

export class BrowserPushError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "unsupported"
      | "insecure"
      | "not_configured"
      | "permission_denied"
      | "subscription_failed",
  ) {
    super(message);
    this.name = "BrowserPushError";
  }
}

function hasWindow() {
  return typeof window !== "undefined";
}

function canUseBrowserPush() {
  return (
    hasWindow() &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const normalized = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = window.atob(normalized);
  return Uint8Array.from(rawData, (character) => character.charCodeAt(0));
}

function getSubscriptionKeys(subscription: PushSubscription) {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;

  if (!subscription.endpoint || !p256dh || !auth) {
    throw new BrowserPushError(
      "The browser did not return a complete notification subscription.",
      "subscription_failed",
    );
  }

  return { endpoint: subscription.endpoint, p256dh, auth };
}

export function getBrowserPushReadiness(): BrowserPushReadiness {
  const supported = canUseBrowserPush();
  return {
    supported,
    configured: Boolean(VAPID_PUBLIC_KEY),
    secure: hasWindow() ? window.isSecureContext : false,
    permission: supported ? Notification.permission : "unsupported",
  };
}

async function waitForActiveServiceWorker() {
  return new Promise<ServiceWorkerRegistration>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(new Error("The service worker did not become active in time."));
    }, SERVICE_WORKER_READY_TIMEOUT_MS);

    void navigator.serviceWorker.ready
      .then((registration) => {
        window.clearTimeout(timeout);
        resolve(registration);
      })
      .catch((error: unknown) => {
        window.clearTimeout(timeout);
        reject(error);
      });
  });
}

export async function registerCineTrekkerServiceWorker() {
  if (!hasWindow() || !("serviceWorker" in navigator) || !window.isSecureContext) {
    return null;
  }

  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return registration.active ? registration : waitForActiveServiceWorker();
}

function savePushSubscriptionLocally(userId: string, subscriptionData: { endpoint: string; p256dh: string; auth: string; is_active: boolean }) {
  try {
    const key = `cinetrekker_push_sub_${userId}`;
    localStorage.setItem(key, JSON.stringify(subscriptionData));
  } catch {
    // ignore
  }
}

export async function enableBrowserPush(userId: string) {
  const readiness = getBrowserPushReadiness();

  if (!readiness.supported) {
    throw new BrowserPushError(
      "This browser does not support browser alerts.",
      "unsupported",
    );
  }
  if (!readiness.secure) {
    throw new BrowserPushError(
      "Browser alerts need a secure connection.",
      "insecure",
    );
  }
  if (!readiness.configured) {
    throw new BrowserPushError(
      "Browser alerts are not configured on this deployment yet.",
      "not_configured",
    );
  }

  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    throw new BrowserPushError(
      "Browser alerts were not enabled. You can change this later in your browser settings.",
      "permission_denied",
    );
  }

  let registration: ServiceWorkerRegistration | null;
  try {
    registration = await registerCineTrekkerServiceWorker();
  } catch (error) {
    const detail = error instanceof Error && error.message
      ? ` (${error.message})`
      : "";
    throw new BrowserPushError(
      `CineTrekker could not start the notification service on this device${detail}`,
      "subscription_failed",
    );
  }

  if (!registration) {
    throw new BrowserPushError(
      "CineTrekker could not start the notification service on this device.",
      "subscription_failed",
    );
  }

  let subscription: PushSubscription | null;
  try {
    subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
  } catch (error) {
    const detail = error instanceof Error && error.message
      ? ` (${error.message})`
      : "";
    throw new BrowserPushError(
      `CineTrekker could not create a browser subscription on this device${detail}`,
      "subscription_failed",
    );
  }

  const { endpoint, p256dh, auth } = getSubscriptionKeys(subscription);
  // Store subscription locally in browser
  savePushSubscriptionLocally(userId, { endpoint, p256dh, auth, is_active: true });

  const preferences = readNotificationPreferences(userId);
  await syncNotificationPreferences(userId, {
    ...preferences,
    browserPushEnabled: true,
  });

  return getBrowserPushReadiness();
}

export async function disableBrowserPush(userId: string) {
  const readiness = getBrowserPushReadiness();

  if (!readiness.supported || !readiness.secure) {
    return readiness;
  }

  const registration = await registerCineTrekkerServiceWorker();
  const subscription = await registration?.pushManager.getSubscription();

  if (subscription) {
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    // Update locally stored subscription status
    try {
      const key = `cinetrekker_push_sub_${userId}`;
      const raw = localStorage.getItem(key);
      if (raw) {
        const data = JSON.parse(raw) as { endpoint: string; p256dh: string; auth: string; is_active: boolean };
        if (data.endpoint === endpoint) {
          localStorage.setItem(key, JSON.stringify({ ...data, is_active: false }));
        }
      }
    } catch {
      // ignore
    }
  }

  const preferences = readNotificationPreferences(userId);
  await syncNotificationPreferences(userId, {
    ...preferences,
    browserPushEnabled: false,
  });

  return getBrowserPushReadiness();
}
