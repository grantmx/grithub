/**
 * The steps of a content import, in order, as the Import a course page lists
 * them while it runs (design.md §14, 2026-12-05). Shared by the server
 * (importPackage reports progress) and the browser (the step list).
 */
export const IMPORT_STEPS = [
  { id: "read", label: "Reading the package" },
  { id: "course", label: "Course and modules" },
  { id: "components", label: "Curriculum components" },
  { id: "sections", label: "Sections and lesson text" },
  { id: "glossary", label: "Glossary" },
  { id: "questions", label: "Questions" },
  { id: "briefs", label: "Practical briefs" },
  { id: "flags", label: "Review notes" },
  { id: "finish", label: "Finishing" },
] as const;

export type ImportStep = (typeof IMPORT_STEPS)[number]["id"];

/**
 * One progress report. `done`/`total` count items within the step (e.g. 212 of
 * 310 questions); a step with `status: "done"` is finished.
 */
export type ImportProgress = {
  step: ImportStep;
  status: "running" | "done";
  done?: number;
  total?: number;
};
