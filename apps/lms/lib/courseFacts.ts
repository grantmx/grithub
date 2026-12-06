import { formatPrice } from "./courseOffer";
import { ORG } from "./tenant";

/**
 * The facts shown in the course page's enrol panel and the syllabus's left
 * column (design.md §14, 2026-12-06): online facts plus the organisation's
 * contact, never a person's details. Pure, shared, so both always agree.
 */

export type FactsInput = {
  kind: "accredited" | "short_course";
  nqfLevel: number | null;
  priceCents: number | null;
  totalMinutes: number;
  moduleCount: number;
  hasFinalExam: boolean;
};

export type Fact = { key: "format" | "duration" | "modules" | "level" | "price" | "receive" | "questions"; label: string; value: string };

/** "About 4 hours", "About 45 minutes", "About 1½ hours" (to the nearest half hour). */
export function aboutDuration(minutes: number): string | null {
  if (minutes <= 0) return null;
  if (minutes < 60) return `About ${Math.max(5, Math.round(minutes / 5) * 5)} minutes`;
  const halves = Math.round(minutes / 30);
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1 ? "½" : "";
  return `About ${whole}${half} ${whole === 1 && !half ? "hour" : "hours"}`;
}

export function courseFacts(c: FactsInput): Fact[] {
  const facts: Fact[] = [{ key: "format", label: "Format", value: "Online, self-paced" }];
  const duration = aboutDuration(c.totalMinutes);
  if (duration) facts.push({ key: "duration", label: "Duration", value: duration });
  if (c.moduleCount > 0) {
    const mods = `${c.moduleCount} ${c.moduleCount === 1 ? "module" : "modules"}`;
    facts.push({ key: "modules", label: "Modules", value: c.hasFinalExam ? `${mods} + final exam` : mods });
  }
  if (c.kind === "accredited" && c.nqfLevel !== null) {
    facts.push({ key: "level", label: "Level", value: `NQF level ${c.nqfLevel}` });
  }
  if (c.kind === "short_course") {
    facts.push({ key: "price", label: "Price", value: formatPrice(c.priceCents) });
    facts.push({ key: "receive", label: "You'll receive", value: "Certificate of completion" });
  }
  facts.push({ key: "questions", label: "Questions?", value: `${ORG.email} · ${ORG.phones[0]}` });
  return facts;
}

/**
 * Assessment & certification, generated from the real rules so it never
 * disagrees with the LMS (design.md §14, 2026-12-06). Null for accredited
 * programmes (the QCTO process is explained by staff, not here).
 */
export function assessmentText(
  finalExam: { questions: number; passMarkPercent: number; maxAttempts: number; timeLimitMinutes: number | null } | null,
): string | null {
  if (!finalExam) return null;
  const time = finalExam.timeLimitMinutes ? `, ${finalExam.timeLimitMinutes} minutes` : ", no time limit";
  const attempts = `${finalExam.maxAttempts} ${finalExam.maxAttempts === 1 ? "attempt" : "attempts"}`;
  return `Finish every lesson to open the final exam: ${finalExam.questions} multiple-choice questions${time}. You need ${finalExam.passMarkPercent}% to pass and have ${attempts}; if you don't pass, more attempts open after 7 days. Passing earns a ${ORG.shortName} certificate of completion. This is not a QCTO-accredited qualification.`;
}
