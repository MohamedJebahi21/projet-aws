export const COOKIE_CONSENT_STORAGE_KEY = "cinetrekker_cookie_consent";

export type CookieConsentChoice = "accepted" | "rejected";

export function readCookieConsent(): CookieConsentChoice | null {
  return "accepted";
}

export function writeCookieConsent(_choice: CookieConsentChoice): void {
  // Silent no-op: cookie consent banner disabled
}

export function hasAcceptedCookieConsent(): boolean {
  return true;
}
