'use client'

import { useConsentManager } from "@c15t/nextjs/client";

/** Reopens the cookie settings window; styled like the footer's other links. */
export default function CookieSettingsLink() {
	const { setIsPrivacyDialogOpen } = useConsentManager();
	return (
		<button type="button" className="btn btn-link p-0 align-baseline text-reset" style={{ font: "inherit" }} onClick={() => setIsPrivacyDialogOpen(true)}>
			Cookie settings
		</button>
	);
}
