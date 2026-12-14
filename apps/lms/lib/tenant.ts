/**
 * The organisation behind this LMS, in ONE place (CLAUDE.md tenancy rules:
 * no hard-coded names, domains or emails elsewhere). Public contact details
 * only, as printed on GRIT Hub's own syllabi and website; never a person's
 * name or private number. Moves to tenant settings with the tenancy phase.
 */
export const ORG = {
  shortName: "GRIT Hub",
  legalName: "Garden Route Innovation & Technology Hub, NPC",
  /** Postal/street address, one line per entry. */
  address: [
    "Suite #2,",
    "York Street Blvd Shopping Center",
    "George South, George 6529",
    "South Africa",
  ],
  phones: ["+27 (063) 070-7572", "+1 (678) 777-3231"],
  website: "https://grithub.org.za",
  /** Where course questions go (syllabus footer, course page "Questions?"). */
  email: "workforce@grithub.org.za",
  /** Order numbers: GRIT-1001 (design.md §14, 2026-12-13); also the start of each Paystack payment reference. */
  orderPrefix: "GRIT",
} as const;

/** "grithub.org.za" for display. */
export const orgWebsiteLabel = () => ORG.website.replace(/^https?:\/\//, "").replace(/\/$/, "");
