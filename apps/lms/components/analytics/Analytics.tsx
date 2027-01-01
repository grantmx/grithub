"use client";

import { ConsentManagerDialog, ConsentManagerProvider, CookieBanner, useConsentManager } from "@c15t/nextjs/client";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { pauseAnalytics, syncAnalytics, trackPageView } from "@/lib/analytics";
import { isMeasuredPath } from "@/lib/analyticsPaths";
import { ORG } from "@/lib/tenant";

/** Profile asks for the settings window with this (components/analytics/CookieSettingsButton). */
export const OPEN_SETTINGS_EVENT = "lms:cookie-settings";

const noSubscribe = () => () => {};

/** One choice for the website and the LMS: the cookie is set on the shared parent domain. */
function sharedCookieDomain(): string | undefined {
  const site = new URL(ORG.website).hostname.replace(/^www\./, "");
  const host = window.location.hostname;
  return host === site || host.endsWith(`.${site}`) ? `.${site}` : undefined;
}

/**
 * The c15t cookie banner and Google Analytics (design.md §14, 2026-12-27):
 * mounted beside the page, only on the buying journey and Profile. Offline
 * mode keeps the choice in the browser, with no consent service to call.
 */
export function Analytics({ gaId }: { gaId: string }) {
  const pathname = usePathname();
  const measured = isMeasuredPath(pathname);
  // False while the server renders: consent lives in the browser only.
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const show = measured || pathname === "/profile";

  useEffect(() => {
    if (!show) pauseAnalytics(gaId);
  }, [gaId, show, pathname]);

  if (!mounted || !show) return null;
  return (
    <ConsentManagerProvider
      options={{
        mode: "offline",
        consentCategories: ["necessary", "measurement", "marketing"],
        ignoreGeoLocation: true,
        storageConfig: { defaultDomain: sharedCookieDomain() },
      }}
    >
      <CookieBanner />
      <ConsentManagerDialog />
      <Consent gaId={gaId} pathname={pathname} />
    </ConsentManagerProvider>
  );
}

function Consent({ gaId, pathname }: { gaId: string; pathname: string }) {
  const { consents, setIsPrivacyDialogOpen } = useConsentManager();
  const analytics = Boolean(consents.measurement);
  const marketing = Boolean(consents.marketing);

  useEffect(() => {
    syncAnalytics({ gaId, analytics, marketing });
  }, [gaId, analytics, marketing, pathname]);

  useEffect(() => {
    trackPageView();
  }, [analytics, pathname]);

  useEffect(() => {
    const open = () => setIsPrivacyDialogOpen(true);
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, [setIsPrivacyDialogOpen]);

  return null;
}
