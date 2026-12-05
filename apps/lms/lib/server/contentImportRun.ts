import type { AccessContext } from "@/lib/access";
import { readPackageZip } from "@/lib/contentImport/files";
import { parsePackage } from "@/lib/contentImport/parse";
import type { ImportProgress } from "@/lib/contentImport/steps";
import type { Finding } from "@/lib/contentImport/text";
import type { ServerCtx } from "./context";
import { type ExistingCourse, type ImportResult, importPackage } from "./contentImport";

/**
 * Staff → Import a course (design.md §14, 2026-12-03 and 2026-12-05): check
 * (a rolled-back dry run) or import one uploaded package zip, reporting each
 * step. The upload is re-read and re-parsed on every request, so the browser's
 * copy of the report is never trusted. `authorize` (SDP admin or assessor,
 * with a passkey) runs inside importPackage. Nothing here logs file names or
 * package text.
 */

/** Vercel caps request bodies at 4.5 MB; zipped packages are ~200 KB today. */
export const MAX_UPLOAD_BYTES = 3_500_000;

export type PackageSummary = {
  title: string;
  ref: string;
  curriculumCode: string;
  nqfLevel: number;
  modules: number;
  modulesBuilt: number;
  sections: number;
  checkQuestions: number;
  bankQuestions: number;
  briefs: number;
  glossary: number;
};

export type ImportState =
  | { stage: "upload"; error?: string }
  | {
      stage: "checked";
      summary: PackageSummary | null;
      findings: Finding[];
      /** Dry-run counts; null when the package has errors (not tried). */
      counts: ImportResult["counts"] | null;
      existing: ExistingCourse | null;
    }
  | {
      stage: "done";
      summary: PackageSummary;
      qualificationId: string;
      counts: ImportResult["counts"];
      existing: ExistingCourse | null;
      findings: Finding[];
    };

function summarise(
  pkg: NonNullable<ReturnType<typeof parsePackage>["pkg"]>,
): PackageSummary {
  const q = pkg.qualification;
  return {
    title: q.title,
    ref: q.externalRef,
    curriculumCode: q.curriculumCode,
    nqfLevel: q.nqfLevel,
    modules: q.modules.length,
    modulesBuilt: q.modules.filter((m) => m.built).length,
    sections: pkg.sections.length,
    checkQuestions: pkg.questions.filter((x) => x.kind === "check").length,
    bankQuestions: pkg.questions.filter((x) => x.kind === "bank").length,
    briefs: pkg.briefs.length,
    glossary: pkg.glossary.length,
  };
}

export async function runPackageImport(
  ctx: ServerCtx,
  actor: AccessContext | null,
  zip: Uint8Array,
  mode: "check" | "import",
  onProgress: (p: ImportProgress) => void,
): Promise<ImportState> {
  onProgress({ step: "read", status: "running" });
  const read = readPackageZip(zip);
  const parsed = parsePackage(read.files);
  const findings = [...read.findings, ...parsed.findings];
  onProgress({ step: "read", status: "done", done: read.files.size, total: read.files.size });
  const hasErrors = findings.some((f) => f.level === "error");

  if (!parsed.pkg || hasErrors) {
    if (mode === "import")
      return { stage: "upload", error: "The package has errors. Check it again to see them." };
    return {
      stage: "checked",
      summary: parsed.pkg ? summarise(parsed.pkg) : null,
      findings,
      counts: null,
      existing: null,
    };
  }

  const result = await importPackage(ctx, actor, parsed.pkg, findings, {
    dryRun: mode === "check",
    onProgress,
  });
  if (mode === "check") {
    return {
      stage: "checked",
      summary: summarise(parsed.pkg),
      findings: [...findings, ...result.findings],
      counts: result.counts,
      existing: result.existing,
    };
  }
  return {
    stage: "done",
    summary: summarise(parsed.pkg),
    qualificationId: result.qualificationId,
    counts: result.counts,
    existing: result.existing,
    findings: result.findings,
  };
}
