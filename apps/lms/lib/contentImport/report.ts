import type { ParsedPackage, TraceDiff } from "./parse";
import type { Finding } from "./text";

/**
 * Plain-text import report. Lists ids, counts and findings only: never
 * question stems, options, answers, explanations or review-note text.
 */

export type ReportCounts = Record<string, Record<string, number> | number>;

export function formatReport(input: {
  mode: "dry-run" | "import";
  dir: string;
  pkg: ParsedPackage | null;
  findings: Finding[];
  traceability: TraceDiff[];
  counts?: ReportCounts;
  flags?: { created: number; existing: number };
}): string {
  const out: string[] = [];
  const h = (t: string) => out.push("", t, "-".repeat(t.length));
  const { pkg, findings } = input;
  const errors = findings.filter((f) => f.level === "error");
  const warnings = findings.filter((f) => f.level === "warning");
  const infos = findings.filter((f) => f.level === "info");

  out.push(`Content import ${input.mode === "dry-run" ? "DRY RUN (nothing written)" : "REPORT"}: ${input.dir}`);
  if (pkg) {
    out.push(`Package hash: ${pkg.hash}`);
    h("Package contents");
    const checks = pkg.questions.filter((q) => q.kind === "check").length;
    const bank = pkg.questions.filter((q) => q.kind === "bank").length;
    if (pkg.kind === "short_course") {
      const fe = pkg.finalExam;
      const mods = pkg.qualification.modules;
      out.push(
        `Short course ${pkg.qualification.externalRef}: ${pkg.qualification.title}`,
        `Modules: ${mods.length} (${mods.map((m) => m.ref).join(", ")})`,
        `Lessons: ${pkg.sections.length} (audio scripts ${pkg.sections.filter((s) => s.audioScript).length})`,
        `Lesson-check questions: ${checks}`,
        `Final-exam bank: ${bank} (${mods.map((m) => `${m.ref} ${pkg.questions.filter((q) => q.kind === "bank" && q.componentRef === m.ref).length}`).join(", ")})`,
        fe
          ? `Final exam: ${fe.questions} questions (${fe.rules.map((r) => `${r.moduleRef} ${r.count}`).join(", ")}), pass mark ${fe.passMarkPercent}%, ${fe.maxAttempts} attempts, ${fe.timeLimitMinutes ? `${fe.timeLimitMinutes} minutes` : "no time limit"}`
          : "Final exam: not set up (see the errors below)",
        `Glossary terms: ${pkg.glossary.length}`,
        `Review flags: ${pkg.flags.length} (from ADDED comments)`,
      );
    } else {
    out.push(
      `Qualification ${pkg.qualification.externalRef} (${pkg.qualification.curriculumCode}), NQF ${pkg.qualification.nqfLevel}, ${pkg.qualification.credits ?? "?"} credits`,
      `Modules: ${pkg.qualification.modules.length} (${pkg.qualification.modules.filter((m) => m.built).map((m) => m.ref).join(", ") || "none"} built)`,
      `Curriculum components: ${pkg.components.length}`,
      `Sections: ${pkg.sections.length} (audio scripts ${pkg.sections.filter((s) => s.audioScript).length}, video outlines ${pkg.sections.filter((s) => s.videoOutline).length})`,
      `Section-check questions: ${checks}`,
      `Assessment-bank questions: ${bank}`,
      `Glossary terms: ${pkg.glossary.length}`,
      `Practical briefs: ${pkg.briefs.length} (${pkg.briefs.map((b) => `${b.ref}: ${b.variants.length} variants, ${b.criteria.length} rubric criteria`).join("; ")})`,
      `Review flags: ${pkg.flags.length} (${pkg.flags.filter((f) => f.source === "inline_comment").length} from ADDED comments, ${pkg.flags.filter((f) => f.source === "added_log").length} from added-content-log.csv)`,
    );
    const byTarget = new Map<string, number>();
    for (const f of pkg.flags) byTarget.set(f.targetType, (byTarget.get(f.targetType) ?? 0) + 1);
    out.push(`  by target: ${[...byTarget].map(([k, v]) => `${k} ${v}`).join(", ")}`);

    h("Gaps (modules not built yet)");
    const gaps = pkg.qualification.modules.filter((m) => !m.built);
    out.push(gaps.length ? gaps.map((m) => `${m.ref} ${m.title}`).join("\n") : "None.");

    }

    if (pkg.kind === "accredited") {
    h("TODO values (imported as empty)");
    const todos = [...pkg.qualification.todos.map((t) => `qualification.yaml: ${t}`), ...pkg.briefs.flatMap((b) => b.todos.map((t) => `${b.file}: ${t}`))];
    out.push(todos.length ? todos.join("\n") : "None.");
    if (pkg.qualification.notStored.length) out.push(`Not stored (no LMS field yet): ${pkg.qualification.notStored.join(", ")}`);
    }
  }

  h(`Validation: ${errors.length} error(s), ${warnings.length} warning(s), ${infos.length} note(s)`);
  const print = (list: Finding[], label: string) => {
    if (!list.length) return;
    out.push(`${label}:`);
    const bankNone = list.filter((f) => f.code === "bank_none");
    for (const f of list.filter((x) => x.code !== "bank_none" && x.code !== "todo" && x.code !== "gap" && x.code !== "skipped_file")) out.push(`  [${f.code}] ${f.where}: ${f.message}`);
    if (bankNone.length) out.push(`  [bank_none] ${bankNone.length} component(s) have no assessment-bank questions: ${bankNone.map((f) => f.where).join(", ")}`);
  };
  print(errors, "Errors (block the import)");
  print(warnings, "Warnings");
  print(infos, "Notes");

  // Short courses have no traceability matrix.
  if (pkg?.kind !== "short_course") {
  h(`Traceability (recomputed vs traceability-matrix.csv): ${input.traceability.length} difference(s)`);
  if (input.traceability.length === 0) out.push("No differences.");
  else {
    const groups = new Map<string, TraceDiff[]>();
    for (const d of input.traceability) {
      const kind = d.component.match(/-(IAC|PA|AK|KT|PS)\d*$/)?.[1] ?? "other";
      const key = `${kind}:${d.column}`;
      groups.set(key, [...(groups.get(key) ?? []), d]);
    }
    for (const [key, list] of groups) {
      const [kind, column] = key.split(":");
      out.push(`  ${list.length} ${kind} component(s), column ${column}:`);
      for (const d of list.slice(0, 12)) {
        const parts = [];
        if (d.extraInMatrix.length) parts.push(`matrix lists ${d.extraInMatrix.length} not linked in the data (${d.extraInMatrix.slice(0, 4).join(" ")}${d.extraInMatrix.length > 4 ? " ..." : ""})`);
        if (d.missingFromMatrix.length) parts.push(`data links ${d.missingFromMatrix.length} the matrix omits (${d.missingFromMatrix.slice(0, 4).join(" ")}${d.missingFromMatrix.length > 4 ? " ..." : ""})`);
        out.push(`    ${d.component}: ${parts.join("; ")}`);
      }
      if (list.length > 12) out.push(`    ... and ${list.length - 12} more`);
    }
  }

  }

  if (input.counts) {
    h("Imported (current tenant)");
    for (const [k, v] of Object.entries(input.counts)) {
      out.push(typeof v === "number" ? `${k}: ${v}` : `${k}: ${Object.entries(v).map(([a, b]) => `${a} ${b}`).join(", ")}`);
    }
    if (input.flags) out.push(`Review flags: ${input.flags.created} created, ${input.flags.existing} already present`);
    out.push(
      "",
      pkg?.kind === "short_course"
        ? "Everything imported is DRAFT. An SDP admin or super admin approves the short course once before learners see it (ADR-022)."
        : "Everything imported is DRAFT. Each section text, question version and the practical brief needs assessor approval, then approval by a different moderator, before learners see it (ADR-019).",
    );
  }
  if (input.mode === "dry-run") {
    out.push("", errors.length ? "Result: the package would NOT import until the errors above are fixed." : "Result: the package is valid and would import (run again without --dry-run).");
  }
  return out.join("\n");
}
