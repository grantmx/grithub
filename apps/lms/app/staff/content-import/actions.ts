"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { readPackageZip } from "@/lib/contentImport/files";
import { parsePackage } from "@/lib/contentImport/parse";
import type { Finding } from "@/lib/contentImport/text";
import { AccessDeniedError } from "@/lib/server/auth";
import {
  type ExistingCourse,
  ImportError,
  type ImportResult,
  importPackage,
} from "@/lib/server/contentImport";
import { InputError, file } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * Staff → Import a course (design.md §14, 2026-12-03). Both steps take the
 * same zip and re-read it on the server, so the browser's copy of the report
 * is never trusted. `authorize` (SDP admin or assessor, with a passkey) runs
 * inside importPackage. Nothing here logs file names or package text.
 */

const PATH = "/staff/content-import";
/** Matches serverActions.bodySizeLimit in next.config.ts (4 MB) with headroom. */
const MAX_UPLOAD_BYTES = 3_500_000;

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

type Upload =
  | { error: string }
  | { pkg: ReturnType<typeof parsePackage>["pkg"]; findings: Finding[] };

async function readUpload(form: FormData): Promise<Upload> {
  let upload: File;
  try {
    upload = file(form, "package", MAX_UPLOAD_BYTES);
  } catch (e) {
    if (e instanceof InputError) return { error: e.message };
    throw e;
  }
  const read = readPackageZip(new Uint8Array(await upload.arrayBuffer()));
  const parsed = parsePackage(read.files);
  return {
    pkg: parsed.pkg,
    findings: [...read.findings, ...parsed.findings],
  };
}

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

async function withAccess(
  fn: () => Promise<ImportState>,
): Promise<ImportState> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(
        e.decision.result === "stepup"
          ? `/account/passkeys?required=1&next=${PATH}`
          : "/forbidden",
      );
    }
    if (e instanceof ImportError) return { stage: "upload", error: e.message };
    throw e;
  }
}

/** Step 1: check the package and measure the import, saving nothing. */
export async function checkPackageAction(form: FormData): Promise<ImportState> {
  return withAccess(async () => {
    const up = await readUpload(form);
    if ("error" in up) return { stage: "upload", error: up.error };
    const hasErrors = up.findings.some((f) => f.level === "error");
    if (!up.pkg || hasErrors) {
      return {
        stage: "checked",
        summary: up.pkg ? summarise(up.pkg) : null,
        findings: up.findings,
        counts: null,
        existing: null,
      };
    }
    const ctx = await getServerCtx();
    const result = await importPackage(
      ctx,
      await getActor(ctx),
      up.pkg,
      up.findings,
      { dryRun: true },
    );
    return {
      stage: "checked",
      summary: summarise(up.pkg),
      findings: [...up.findings, ...result.findings],
      counts: result.counts,
      existing: result.existing,
    };
  });
}

/** Step 2: import for real (everything arrives as draft). */
export async function importPackageAction(
  form: FormData,
): Promise<ImportState> {
  return withAccess(async () => {
    const up = await readUpload(form);
    if ("error" in up) return { stage: "upload", error: up.error };
    if (!up.pkg || up.findings.some((f) => f.level === "error")) {
      return {
        stage: "upload",
        error: "The package has errors. Check it again to see them.",
      };
    }
    const ctx = await getServerCtx();
    const result = await importPackage(
      ctx,
      await getActor(ctx),
      up.pkg,
      up.findings,
    );
    revalidatePath("/admin/courses");
    revalidatePath("/staff/content-review");
    return {
      stage: "done",
      summary: summarise(up.pkg),
      qualificationId: result.qualificationId,
      counts: result.counts,
      existing: result.existing,
      findings: result.findings,
    };
  });
}
