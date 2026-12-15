/**
 * How a module is named on screen. Short courses use the import ids M01, M02…
 * as their module code; learners read those as "Module 1", "Module 2". QCTO
 * codes on accredited programmes (e.g. "900219-000-00-KM-02") are kept as they are.
 */
export function moduleName(code: string): string {
  const m = /^M(\d{1,3})$/.exec(code.trim());
  return m ? `Module ${Number(m[1])}` : code;
}

/** "Module 1: How AI works" / "900219-000-00-KM-02: Title". */
export function moduleHeading(code: string, title: string): string {
  return `${moduleName(code)}: ${title}`;
}

/**
 * What a Practical module asks of the learner, shown on the course page in
 * place of a section count when the module has no lessons.
 */
export const PRACTICAL_MODULE_SUMMARY =
  "Put what you've learnt into practice: complete the practical tasks and submit your evidence for an assessor to mark.";
