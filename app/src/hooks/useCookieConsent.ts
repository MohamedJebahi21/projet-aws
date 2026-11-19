import type { CookieConsentChoice } from "@/lib/cookieConsent";

export function useCookieConsent() {
  return {
    choice: "accepted" as CookieConsentChoice,
    hasAcceptedConsent: true,
    acceptAll: () => {},
    rejectNonEssential: () => {},
  };
}
