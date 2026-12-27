import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter, Playfair_Display } from "next/font/google";
import "./styles/globals.css";
import clsx from "clsx";
import { Analytics } from "@/components/analytics/Analytics";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

// Serif for h1/h2 and headline text, as on apps/web (design.md §2, 2026-11-14).
// One static weight keeps it to a single small font file.
const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["600"],
  display: "swap",
  variable: "--font-playfair",
});

export const metadata: Metadata = {
  title: {
    template: "%s - Learn - GRIT Hub",
    default: "Learn - GRIT Hub",
  },
  description: "GRIT Hub Learn Platform.",
  // Private, invite-only platform: keep it out of search engines.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // White by default; dark only when chosen in the Display menu.
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  // Unset (local, preview): no cookie banner and nothing sent to Google.
  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  return (
    <html lang="en-ZA" className={clsx(inter.variable, playfair.variable)}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
        {gaId ? <Analytics gaId={gaId} /> : null}
      </body>
    </html>
  );
}
