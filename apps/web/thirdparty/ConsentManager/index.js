'use client'

import { Suspense } from "react";
import { ConsentManagerDialog, ConsentManagerProvider, CookieBanner } from "@c15t/nextjs/client";
import GoogleEventTracker from "../google/GoogleEventTracker";

/** One choice for the website and learn.grithub.org.za: the cookie is set on the shared domain. */
function sharedCookieDomain() {
	if (typeof window === "undefined") return undefined;
	const host = window.location.hostname;
	return host === "grithub.org.za" || host.endsWith(".grithub.org.za") ? ".grithub.org.za" : undefined;
}

export default function ConsentManager({ children }) {
	return (
		<ConsentManagerProvider
			options={{
				mode: "c15t",
				backendURL: "https://grit-hub-garden-route-innovat.inth.app/",
				consentCategories: ["necessary", "measurement", "marketing"], // Optional: Specify which consent categories to show in the banner.
				ignoreGeoLocation: true, // Useful for development to always view the banner.
				storageConfig: { defaultDomain: sharedCookieDomain() },
			}}
		>
			<CookieBanner />
			<ConsentManagerDialog />
			{/* Google loads only after consent. */}
			<Suspense>
				<GoogleEventTracker />
			</Suspense>

			{children}
		</ConsentManagerProvider>
	);
}
