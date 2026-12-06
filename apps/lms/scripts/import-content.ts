// Import a course content package (docs/lms/content-import.md).
//
// Dry run (validates and prints a report; reads the package only, writes nothing,
// needs no database):
//   yarn workspace lms content:import content/SP-220373-js-programmer --dry-run
//
// Real import (an SDP admin with an active passkey; one transaction; audited).
// --actor is your sign-in email (or your user id):
//   DATABASE_URL=<url> yarn workspace lms content:import content/SP-220373-js-programmer --actor you@example.org
//
// The package directory is never changed. Output lists ids, counts and
// findings only: never question text, answers or personal data.
import { createDb } from "db";
import { readPackageDir } from "@/lib/contentImport/files";
import { packageCover } from "@/lib/server/courseCover";
import { computeTraceability, diffTraceability, parsePackage, traceInputFromPackage } from "@/lib/contentImport/parse";
import { formatReport } from "@/lib/contentImport/report";
import { AccessDeniedError } from "@/lib/server/auth";
import { ImportError, actorContextForCli, importPackage } from "@/lib/server/contentImport";

function usage(): never {
  console.error("Usage: yarn workspace lms content:import <package-dir> [--dry-run] [--actor <your sign-in email>]");
  process.exit(2);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const actorIdx = args.indexOf("--actor");
  const actorId = actorIdx >= 0 ? args[actorIdx + 1] : undefined;
  const dir = args.find((x, i) => !x.startsWith("--") && (actorIdx < 0 || i !== actorIdx + 1));
  if (!dir || (actorIdx >= 0 && !actorId)) usage();

  const read = await readPackageDir(dir);
  const parsed = parsePackage(read.files, new Set(read.assets.keys()));
  const prepared = await packageCover(parsed.pkg?.coursePage.cover?.file, read.assets);
  const findings = [...read.findings, ...parsed.findings, ...prepared.findings];
  const errors = findings.filter((f) => f.level === "error").length;

  if (dryRun) {
    const trace = parsed.pkg?.matrix ? diffTraceability(computeTraceability(traceInputFromPackage(parsed.pkg)), parsed.pkg.matrix) : [];
    console.log(formatReport({ mode: "dry-run", dir, pkg: parsed.pkg, findings, traceability: trace }));
    process.exitCode = errors ? 1 : 0;
    return;
  }

  if (!actorId) {
    console.error("A real import needs --actor <your sign-in email> (an SDP admin). Use --dry-run to validate only.");
    process.exit(2);
  }
  if (!parsed.pkg || errors) {
    console.log(formatReport({ mode: "dry-run", dir, pkg: parsed.pkg, findings, traceability: [] }));
    console.error("\nNot imported: fix the errors above first.");
    process.exitCode = 1;
    return;
  }
  const { db, close } = createDb();
  try {
    const ctx = { db, ipHash: null, now: () => new Date() };
    const actor = await actorContextForCli(db, actorId);
    const result = await importPackage(ctx, actor, parsed.pkg, findings, { cover: prepared.cover });
    const { flagsCreated, flagsExisting, ...counts } = result.counts;
    console.log(
      formatReport({
        mode: "import",
        dir,
        pkg: parsed.pkg,
        findings: [...findings, ...result.findings],
        traceability: result.traceability,
        counts,
        flags: { created: flagsCreated, existing: flagsExisting },
      }),
    );
    console.log(`\nQualification id: ${result.qualificationId}`);
  } catch (e) {
    if (e instanceof ImportError) {
      console.error(e.message);
      process.exitCode = 1;
    } else if (e instanceof AccessDeniedError) {
      console.error(`Not allowed (${e.decision.result}): the actor must be an active SDP admin with a passkey.`);
      process.exitCode = 1;
    } else throw e;
  } finally {
    await close();
  }
}

void main();
