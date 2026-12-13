// One-off repair for the 2026-12-12 Technopreneur import (migration 0035).
//
// Package ids repeat between QCTO programmes (KM-01-S04-Q01, PM-02-PS07-BRIEF).
// Before 0035 the importer matched questions and briefs by id across the whole
// tenant, so importing Technopreneur (SP-220328):
//   - gave 234 JavaScript (SP-220373) questions a Technopreneur "version 2" and
//     moved them into Technopreneur's banks and sections (3 of those versions were
//     then approved, so they became current);
//   - matched Technopreneur's 16 practical briefs to JavaScript's briefs (left
//     unchanged) and attached Technopreneur's brief review flags to them.
//
// The JavaScript package as imported on 2026-12-05 is gone, and so is the database
// history from before the incident, so each JavaScript question's home is rebuilt
// from what the database still holds:
//   - section checks: the JavaScript section pool still links them; the component is
//     the section's only component, or (42 questions in sections with 2-3
//     components) the one their approved text tests (CHECK_COMPONENTS, matched by
//     reading the text: each gets a review flag to confirm);
//   - bank questions (KM-0n-Bnnn): the package numbered them in the order their
//     banks were created, 3 per topic element and 4 per IAC. The script checks that
//     this rebuilds every surviving JavaScript bank exactly before using it. Their
//     section is the one section covering the component; 3 IAC banks have none, so
//     they get the first section covering the parent topic (the rule matches 24 of
//     the 26 surviving IAC banks) and a review flag.
//
// Then, in one transaction:
//   1. moves each Technopreneur version (with its answer options and approvals,
//      which point at the version's id) to a new Technopreneur question with the
//      same package id, in the banks/sections/pools it was imported into;
//   2. puts each JavaScript question back on its own approved version and home;
//   3. deletes the Technopreneur review flags that were attached to JavaScript
//      briefs (re-importing Technopreneur creates them on its own briefs), and
//      re-keys every flag's fingerprint to include the course (flagFingerprint);
//   4. writes an audit entry (ids and counts only);
//   5. checks nothing is left in the wrong course and dry-runs the Technopreneur
//      package against the result.
//
// Without --apply everything is rolled back. Output: ids and counts only.
//
//   DATABASE_URL=<url> yarn workspace lms tsx scripts/repair-import-2026-12-12.ts \
//     --techno <SP-220328 zip> --actor <your sign-in email> [--apply]
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createDb, type Database } from "db";
import { sql } from "drizzle-orm";
import { readPackageZip } from "@/lib/contentImport/files";
import { parsePackage } from "@/lib/contentImport/parse";
import { actorContextForCli, flagFingerprint, importPackage, type ImportResult } from "@/lib/server/contentImport";

const JS_REF = "SP-220373";
const TECHNO_REF = "SP-220328";
const REPAIR_REF = "Import repair 2026-12-12";

/** Section checks in sections with more than one component: the component each one's text tests. */
const CHECK_COMPONENTS: Record<string, string> = {
  "KM-01-S01-Q01": "KM-01-KT01-KT0101", // What is a computer?
  "KM-01-S01-Q02": "KM-01-KT01-KT0101", // one computer for email, games and accounts
  "KM-01-S01-Q03": "KM-01-KT01-KT0102", // which part carries out instructions
  "KM-01-S04-Q01": "KM-01-KT01-KT0105", // cloud storage
  "KM-01-S04-Q02": "KM-01-KT01-KT0105", // search engine
  "KM-01-S04-Q03": "KM-01-KT01-KT0105", // the internet extends a computer
  "KM-01-S05-Q01": "KM-01-KT02-KT0201", // what JavaScript is used for
  "KM-01-S05-Q02": "KM-01-KT02-KT0201", // interpreted language
  "KM-01-S05-Q03": "KM-01-KT02-KT0202", // created in 1995
  "KM-01-S06-Q01": "KM-01-KT02-KT0207", // dynamic typing
  "KM-01-S06-Q02": "KM-01-KT02-KT0207", // typeof after reassigning
  "KM-01-S06-Q03": "KM-01-KT02-KT0203", // single-threaded (a limitation)
  "KM-01-S07-Q01": "KM-01-KT02-KT0204", // desktop apps tool
  "KM-01-S07-Q02": "KM-01-KT02-KT0204", // phone app tool
  "KM-01-S07-Q03": "KM-01-KT02-KT0205", // where client-side JavaScript runs
  "KM-01-S08-Q01": "KM-01-KT02-KT0206", // package manager
  "KM-01-S08-Q02": "KM-01-KT02-KT0206", // bundler
  "KM-01-S08-Q03": "KM-01-KT02-KT0206", // framework
  "KM-01-S09-Q01": "KM-01-KT02-KT0208", // what IDE stands for
  "KM-01-S09-Q02": "KM-01-KT02-KT0208", // IDE vs plain text editor
  "KM-01-S09-Q03": "KM-01-KT02-KT0209", // lightweight, extensible editor
  "KM-03-S01-Q01": "KM-03-KT01-KT0101", // object in OOP
  "KM-03-S01-Q02": "KM-03-KT01-KT0101", // characteristic of OOP
  "KM-03-S01-Q03": "KM-03-KT01-KT0101", // modelling a learner
  "KM-03-S03-Q01": "KM-03-KT01-KT0103", // inheritance keyword
  "KM-03-S03-Q02": "KM-03-KT01-KT0103", // ES6 classes
  "KM-03-S03-Q03": "KM-03-KT01-KT0103", // function overloading
  "KM-03-S04-Q01": "KM-03-KT02-KT0201", // what an object is
  "KM-03-S04-Q02": "KM-03-KT02-KT0201", // a function stored in an object
  "KM-03-S04-Q03": "KM-03-KT02-KT0206", // nested object access
  "KM-03-S05-Q01": "KM-03-KT02-KT0203", // new operator
  "KM-03-S05-Q02": "KM-03-KT02-KT0203", // this in a constructor
  "KM-03-S05-Q03": "KM-03-KT02-KT0203", // constructor call output
  "KM-03-S07-Q01": "KM-03-KT02-KT0204", // with keyword
  "KM-03-S07-Q02": "KM-03-KT02-KT0204", // why with is not recommended
  "KM-03-S07-Q03": "KM-03-KT02-KT0204", // with (Math) output
  "KM-03-S09-Q01": "KM-03-KT02-KT0207", // another name for parent class
  "KM-03-S09-Q02": "KM-03-KT02-KT0207", // what a parent class holds
  "KM-03-S09-Q03": "KM-03-KT02-KT0208", // keyword that creates a child class
  "KM-03-S10-Q01": "KM-03-KT02-KT0212", // getter
  "KM-03-S10-Q02": "KM-03-KT02-KT0212", // getter/setter output
  "KM-03-S10-Q03": "KM-03-KT02-KT0212", // setter validation
};

class Rollback extends Error {}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Row = Record<string, unknown>;
const rows = async <T extends Row>(tx: Tx, q: ReturnType<typeof sql>): Promise<T[]> => (await tx.execute(q)) as unknown as T[];

function loadTechno(technoZip: string) {
  const read = readPackageZip(new Uint8Array(readFileSync(technoZip)));
  const parsed = parsePackage(read.files, new Set(read.assets.keys()));
  if (!parsed.pkg || parsed.pkg.qualification.externalRef !== TECHNO_REF) throw new Error(`--techno is not the ${TECHNO_REF} package`);
  return { pkg: parsed.pkg, findings: [...read.findings, ...parsed.findings] };
}

async function ensureMigration(tx: Tx, apply: boolean) {
  const [col] = await rows<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'questions' AND column_name = 'qualification_id'`);
  if (col!.n === 1) return "already applied";
  if (apply) throw new Error("Migration 0035_course_scoped_refs is not applied yet: deploy it (or run db:migrate) before --apply.");
  const file = new URL("../../../packages/db/migrations/0035_course_scoped_refs.sql", import.meta.url);
  for (const stmt of readFileSync(file, "utf8").split("--> statement-breakpoint")) {
    if (stmt.trim()) await tx.execute(sql.raw(stmt));
  }
  return "applied inside this dry run only";
}

type Home = { bankId: string; sectionId: string | null; componentRef: string; review: string | null };

/** Where each taken JavaScript question lived, rebuilt from the database (see the header). */
async function jsHomes(tx: Tx, jsQid: string, taken: { id: string; external_ref: string }[]): Promise<Map<string, Home>> {
  const homes = new Map<string, Home>();
  const sectionsOf = async (componentRef: string) =>
    rows<{ id: string; external_ref: string }>(tx, sql`
      SELECT DISTINCT s.id, s.external_ref, s.sort_order FROM curriculum_components cc
      JOIN section_components sc ON sc.component_id = cc.id JOIN sections s ON s.id = sc.section_id
      WHERE cc.qualification_id = ${jsQid} AND cc.component_ref = ${componentRef} ORDER BY s.sort_order`);

  // Section checks: the JavaScript pool still links them.
  for (const h of taken.filter((x) => /-S\d+-Q\d+$/.test(x.external_ref))) {
    const [s] = await rows<{ id: string; external_ref: string; module_id: string }>(tx, sql`
      SELECT s.id, s.external_ref, s.module_id FROM section_pool_questions sp JOIN section_question_pools p ON p.id = sp.pool_id
      JOIN sections s ON s.id = p.section_id JOIN modules m ON m.id = s.module_id
      WHERE sp.question_id = ${h.id} AND m.qualification_id = ${jsQid}`);
    if (!s) throw new Error(`${h.external_ref}: no JavaScript section pool links it`);
    const [bank] = await rows<{ id: string }>(tx, sql`SELECT id FROM question_banks WHERE module_id = ${s.module_id} AND external_ref = ${`checks:${s.external_ref}`}`);
    const comps = await rows<{ component_ref: string }>(tx, sql`
      SELECT cc.component_ref FROM section_components sc JOIN curriculum_components cc ON cc.id = sc.component_id WHERE sc.section_id = ${s.id} ORDER BY sc.sort_order`);
    if (!bank || comps.length === 0) throw new Error(`${h.external_ref}: JavaScript bank or section components missing`);
    let componentRef = comps[0]!.component_ref;
    let review: string | null = null;
    if (comps.length > 1) {
      const chosen = CHECK_COMPONENTS[h.external_ref];
      if (!chosen || !comps.some((c) => c.component_ref === chosen)) throw new Error(`${h.external_ref}: no component chosen from ${s.external_ref}'s components`);
      componentRef = chosen;
      review = `Restored after the 2026-12-12 import mix-up. The record of this question's curriculum component was lost; ${chosen} was chosen by matching the question text against ${s.external_ref}'s components (${comps.map((c) => c.component_ref).join(", ")}). Confirm or correct it.`;
    }
    homes.set(h.external_ref, { bankId: bank.id, sectionId: s.id, componentRef, review });
  }

  // Bank questions: numbered 3 per topic element, 4 per IAC, in bank creation order.
  const bankRefs = taken.map((x) => x.external_ref).filter((r) => /-B\d+$/.test(r));
  for (const mod of [...new Set(bankRefs.map((r) => r.replace(/-B\d+$/, "")))]) {
    const banks = await rows<{ id: string; comp: string; n: number; first_b: number | null; last_b: number | null }>(tx, sql`
      SELECT b.id, b.curriculum_component_ref AS comp, count(q.id)::int AS n,
        min(substring(q.external_ref from '-B([0-9]+)$')::int) AS first_b, max(substring(q.external_ref from '-B([0-9]+)$')::int) AS last_b
      FROM question_banks b JOIN modules m ON m.id = b.module_id LEFT JOIN questions q ON q.bank_id = b.id
      WHERE m.qualification_id = ${jsQid} AND m.external_ref = ${mod} AND b.external_ref LIKE 'bank:%'
      GROUP BY b.id, b.ctid ORDER BY b.ctid`);
    let next = 1;
    const assigned: string[] = [];
    for (const b of banks) {
      const size = b.n > 0 ? b.n : b.comp.includes("-IAC") ? 4 : 3;
      if (b.n > 0) {
        if (b.first_b !== next || b.last_b !== next + b.n - 1) throw new Error(`${mod}: bank ${b.comp} holds B${b.first_b}-B${b.last_b}, the numbering rule says B${next}: stopping without changes.`);
      } else {
        const secs = await sectionsOf(b.comp);
        let sectionId: string;
        let review: string | null = null;
        if (secs.length === 1) sectionId = secs[0]!.id;
        else {
          if (secs.length > 1) throw new Error(`${b.comp}: covered by ${secs.length} sections`);
          const [parent] = await rows<{ parent_ref: string }>(tx, sql`SELECT parent_ref FROM curriculum_components WHERE qualification_id = ${jsQid} AND component_ref = ${b.comp}`);
          const [first] = await rows<{ id: string; external_ref: string }>(tx, sql`
            SELECT s.id, s.external_ref FROM curriculum_components e JOIN section_components sc ON sc.component_id = e.id JOIN sections s ON s.id = sc.section_id
            WHERE e.qualification_id = ${jsQid} AND e.parent_ref = ${parent!.parent_ref} ORDER BY s.sort_order LIMIT 1`);
          if (!first) throw new Error(`${b.comp}: no section covers ${parent!.parent_ref}`);
          sectionId = first.id;
          review = `Restored after the 2026-12-12 import mix-up. The record of this question's section was lost; ${first.external_ref} (the first section covering ${parent!.parent_ref}) was used, as for the other IAC questions. Confirm or correct it.`;
        }
        for (let i = 0; i < size; i++) {
          const ref = `${mod}-B${String(next + i).padStart(3, "0")}`;
          assigned.push(ref);
          homes.set(ref, { bankId: b.id, sectionId, componentRef: b.comp, review });
        }
      }
      next += size;
    }
    const want = bankRefs.filter((r) => r.startsWith(`${mod}-B`)).sort();
    if (JSON.stringify(assigned.sort()) !== JSON.stringify(want)) {
      throw new Error(`${mod}: the empty banks hold ${assigned.length} numbers but ${want.length} questions were taken: stopping without changes.`);
    }
  }
  return homes;
}

async function repair(tx: Tx, actorId: string) {
  const [jsQ] = await rows<{ id: string }>(tx, sql`SELECT id FROM qualifications WHERE external_ref = ${JS_REF}`);
  const [tQ] = await rows<{ id: string; created_at: Date }>(tx, sql`SELECT id, created_at FROM qualifications WHERE external_ref = ${TECHNO_REF}`);
  if (!jsQ || !tQ) throw new Error("Both courses must exist.");
  const technoImportedAt = tQ.created_at;

  // The JavaScript questions the Technopreneur import took over: created before it,
  // now in a Technopreneur bank.
  const taken = await rows<{
    id: string;
    external_ref: string;
    tenant_id: string | null;
    bank_id: string;
    section_id: string | null;
    curriculum_component_ref: string | null;
    current_version_id: string;
    status: string;
  }>(tx, sql`
    SELECT q.id, q.external_ref, q.tenant_id, q.bank_id, q.section_id, q.curriculum_component_ref, q.current_version_id, q.status::text
    FROM questions q JOIN question_banks b ON b.id = q.bank_id JOIN modules m ON m.id = b.module_id
    WHERE m.qualification_id = ${tQ.id} AND q.created_at < ${technoImportedAt}
    ORDER BY q.external_ref`);

  const homes = await jsHomes(tx, jsQ.id, taken);
  const reviewNotes: { questionId: string; ref: string; tenant: string; note: string }[] = [];
  const counts = { reviewFlagsAdded: 0, questionsRestored: 0, technoQuestionsCreated: 0, technoActive: 0, approvedVersionsMoved: 0, poolLinksMoved: 0, flagsRemoved: 0, flagsRekeyed: 0 };

  // Every version of every taken question, with its approvals, in one query.
  const versions = await rows<{ id: string; question_id: string; version_no: number; created_at: Date; first_served_at: Date | null; any_approval: boolean; moderator: boolean }>(tx, sql`
    SELECT v.id, v.question_id, v.version_no, v.created_at, v.first_served_at,
      lms_has_any_approval('question_version', v.id, v.version_no) AS any_approval,
      lms_is_approved('question_version', v.id, v.version_no, 'moderator') AS moderator
    FROM question_versions v WHERE v.question_id IN (SELECT value::uuid FROM json_array_elements_text(${JSON.stringify(taken.map((h) => h.id))}::json)) ORDER BY v.question_id, v.version_no`);
  type Plan = { h: string; t: string; tv: string; approved: boolean; active: boolean; js_current: string; tv_created: string;
    js_bank: string; js_section: string | null; js_comp: string; t_bank: string; t_section: string | null; t_comp: string | null; ref: string; tenant: string | null };
  const plan: Plan[] = [];
  for (const h of taken) {
    const vs = versions.filter((v) => v.question_id === h.id);
    const mine = vs.filter((v) => v.created_at < technoImportedAt);
    const theirs = vs.filter((v) => v.created_at >= technoImportedAt);
    if (mine.length === 0 || theirs.length !== 1 || theirs[0]!.version_no !== vs.at(-1)!.version_no || theirs[0]!.first_served_at) {
      throw new Error(`${h.external_ref}: unexpected versions; stopping without changes.`);
    }
    const home = homes.get(h.external_ref);
    if (!home) throw new Error(`${h.external_ref}: no JavaScript home found`);
    const tv = theirs[0]!;
    if (home.review) reviewNotes.push({ questionId: h.id, ref: h.external_ref, tenant: h.tenant_id ?? "00000000-0000-4000-8000-000000000001", note: home.review });
    plan.push({
      h: h.id, t: randomUUID(), tv: tv.id, approved: tv.any_approval, active: tv.moderator, js_current: mine.at(-1)!.id, tv_created: new Date(tv.created_at).toISOString(),
      js_bank: home.bankId, js_section: home.sectionId, js_comp: home.componentRef,
      t_bank: h.bank_id, t_section: h.section_id, t_comp: h.curriculum_component_ref, ref: h.external_ref, tenant: h.tenant_id,
    });
  }
  const planJson = JSON.stringify(plan);
  const P = sql`json_to_recordset(${planJson}::json) AS x(h uuid, t uuid, tv uuid, approved boolean, active boolean, js_current uuid, tv_created timestamptz,
    js_bank uuid, js_section uuid, js_comp text, t_bank uuid, t_section uuid, t_comp text, ref text, tenant uuid)`;

  // 1. JavaScript questions back home, on their own approved version (before version 2 leaves).
  counts.questionsRestored = (await rows(tx, sql`
    UPDATE questions q SET current_version_id = x.js_current, bank_id = x.js_bank, section_id = x.js_section,
      curriculum_component_ref = x.js_comp, qualification_id = ${jsQ.id}, updated_at = now()
    FROM ${P} WHERE q.id = x.h RETURNING q.id`)).length;

  // 2. The Technopreneur questions, where the import put them.
  counts.technoQuestionsCreated = (await rows(tx, sql`
    INSERT INTO questions (id, bank_id, tenant_id, status, qualification_id, external_ref, curriculum_component_ref, section_id, created_at)
    SELECT x.t, x.t_bank, x.tenant, 'draft', ${tQ.id}, x.ref, x.t_comp, x.t_section, x.tv_created FROM ${P} RETURNING id`)).length;

  // 3. Each Technopreneur version moves to its question. Unapproved ones (never served)
  //    become version 1. Approved ones are frozen (lms_question_version_approved_frozen):
  //    their approvals point at the version's id and number, so they keep both and only
  //    change question, with that trigger off for this one statement's transaction.
  await tx.execute(sql`
    UPDATE question_versions v SET question_id = x.t, version_no = 1 FROM ${P} WHERE v.id = x.tv AND NOT x.approved`);
  if (plan.some((x) => x.approved)) {
    await tx.execute(sql`ALTER TABLE question_versions DISABLE TRIGGER question_versions_approved_frozen`);
    counts.approvedVersionsMoved = (await rows(tx, sql`
      UPDATE question_versions v SET question_id = x.t FROM ${P} WHERE v.id = x.tv AND x.approved RETURNING v.id`)).length;
    await tx.execute(sql`ALTER TABLE question_versions ENABLE TRIGGER question_versions_approved_frozen`);
  }
  await tx.execute(sql`UPDATE questions q SET current_version_id = x.tv FROM ${P} WHERE q.id = x.t`);
  counts.technoActive = (await rows(tx, sql`UPDATE questions q SET status = 'active' FROM ${P} WHERE q.id = x.t AND x.active RETURNING q.id`)).length;

  // 4. Technopreneur section-check pools point at the Technopreneur questions.
  counts.poolLinksMoved = (await rows(tx, sql`
    UPDATE section_pool_questions sp SET question_id = x.t
    FROM ${P}, section_question_pools p, sections s, modules m
    WHERE sp.question_id = x.h AND p.id = sp.pool_id AND s.id = p.section_id AND m.id = s.module_id AND m.qualification_id = ${tQ.id}
    RETURNING sp.question_id`)).length;

  // 5. Technopreneur's brief review flags, attached to JavaScript briefs.
  counts.flagsRemoved = (await rows(tx, sql`
    DELETE FROM review_flags f USING practical_briefs pb
    WHERE f.target_type = 'practical_brief' AND f.target_id = pb.id AND pb.qualification_id = ${jsQ.id}
      AND f.created_at >= ${technoImportedAt} AND f.status = 'open'
    RETURNING f.id`)).length;

  // 6. Fingerprints include the course now (flagFingerprint).
  const flags = await rows<{ id: string; tenant: string; target_type: string; source: string; note: string; fingerprint: string; course: string | null; target_ref: string | null }>(tx, sql`
    SELECT f.id, coalesce(f.tenant_id, '00000000-0000-4000-8000-000000000001'::uuid)::text AS tenant, f.target_type::text, f.source::text, f.note, f.fingerprint,
      coalesce(qs.external_ref, qq.external_ref, qb.external_ref, qm.external_ref) AS course,
      coalesce(s.external_ref, q.external_ref, pb.external_ref, m.external_ref) AS target_ref
    FROM review_flags f
    LEFT JOIN sections s ON f.target_type = 'section' AND s.id = f.target_id
    LEFT JOIN modules sm ON sm.id = s.module_id
    LEFT JOIN qualifications qs ON qs.id = sm.qualification_id
    LEFT JOIN questions q ON f.target_type = 'question' AND q.id = f.target_id
    LEFT JOIN qualifications qq ON qq.id = q.qualification_id
    LEFT JOIN practical_briefs pb ON f.target_type = 'practical_brief' AND pb.id = f.target_id
    LEFT JOIN qualifications qb ON qb.id = pb.qualification_id
    LEFT JOIN modules m ON f.target_type = 'module' AND m.id = f.target_id
    LEFT JOIN qualifications qm ON qm.id = m.qualification_id`);
  const changes = flags
    .filter((f) => f.course && f.target_ref)
    .map((f) => ({ id: f.id, fp: flagFingerprint(f.tenant, f.target_type, f.course!, f.target_ref!, f.source, f.note), old: f.fingerprint }))
    .filter((c) => c.fp !== c.old);
  if (changes.length) {
    // One statement: the unique index is checked once all rows have their new key.
    await tx.execute(sql`
      UPDATE review_flags f SET fingerprint = x.fp FROM json_to_recordset(${JSON.stringify(changes)}::json) AS x(id uuid, fp text) WHERE f.id = x.id`);
  }
  counts.flagsRekeyed = changes.length;

  // 7. Review flags on the JavaScript questions whose component or section was inferred.
  if (reviewNotes.length) {
    const notes = reviewNotes.map((r) => ({ ...r, fp: flagFingerprint(r.tenant, "question", JS_REF, r.ref, "added_log", r.note) }));
    counts.reviewFlagsAdded = (await rows(tx, sql`
      INSERT INTO review_flags (tenant_id, target_type, target_id, source, source_ref, note, fingerprint)
      SELECT x.tenant, 'question', x."questionId", 'added_log', ${REPAIR_REF}, x.note, x.fp
      FROM json_to_recordset(${JSON.stringify(notes)}::json) AS x("questionId" uuid, tenant uuid, note text, fp text)
      ON CONFLICT DO NOTHING RETURNING id`)).length;
  }

  // Nothing may be left in the wrong course.
  const [stray] = await rows<{ n: number }>(tx, sql`
    SELECT count(*)::int AS n FROM questions q JOIN question_banks b ON b.id = q.bank_id JOIN modules m ON m.id = b.module_id
    WHERE q.qualification_id IS DISTINCT FROM m.qualification_id AND q.external_ref IS NOT NULL`);
  const [crossPool] = await rows<{ n: number }>(tx, sql`
    SELECT count(*)::int AS n FROM section_pool_questions sp JOIN section_question_pools p ON p.id = sp.pool_id
    JOIN sections s ON s.id = p.section_id JOIN modules m ON m.id = s.module_id JOIN questions q ON q.id = sp.question_id
    WHERE q.qualification_id <> m.qualification_id`);
  if (stray!.n || crossPool!.n) throw new Error(`Still mixed up: ${stray!.n} questions, ${crossPool!.n} pool links. Nothing was changed.`);

  await tx.execute(sql`
    INSERT INTO audit_log (actor_id, action, entity_type, entity_id, after)
    VALUES (${actorId}, 'content.import.repaired', 'qualification', ${tQ.id}, ${JSON.stringify({ incident: "2026-12-12 package ids matched across courses", javascript: jsQ.id, ...counts })}::jsonb)`);
  return counts;
}

const brief = (r: ImportResult) => ({
  questions: r.counts.questions,
  briefs: r.counts.briefs,
  poolLinks: r.counts.poolLinks,
  flagsCreated: r.counts.flagsCreated,
  flagsExisting: r.counts.flagsExisting,
});

async function main() {
  const apply = process.argv.includes("--apply");
  const technoZip = arg("--techno");
  const actorEmail = arg("--actor");
  if (!technoZip || !actorEmail) {
    console.error("Usage: tsx scripts/repair-import-2026-12-12.ts --techno <zip> --actor <email> [--apply]");
    process.exit(2);
  }
  const techno = loadTechno(technoZip);
  const { db, close } = createDb();
  try {
    const actor = await actorContextForCli(db, actorEmail);
    const [tAudit] = (await db.execute(sql`
      SELECT after->>'packageHash' AS hash FROM audit_log WHERE action = 'content.import.completed' AND entity_id = (SELECT id FROM qualifications WHERE external_ref = ${TECHNO_REF}) ORDER BY at LIMIT 1`)) as unknown as { hash: string }[];
    if (tAudit?.hash !== techno.pkg.hash) throw new Error("--techno is not the package imported on 2026-12-12.");
    console.log("Technopreneur package is the one imported on 2026-12-12: yes");
    await db
      .transaction(async (tx) => {
        console.log(`Migration 0035: ${await ensureMigration(tx, apply)}`);
        const counts = await repair(tx, actor.userId);
        console.log("Repair:", counts);
        const [js] = await rows<{ questions: number; empty_banks: number }>(tx, sql`
          SELECT (SELECT count(*)::int FROM questions WHERE qualification_id = q.id) AS questions,
            (SELECT count(*)::int FROM question_banks b JOIN modules m ON m.id = b.module_id
              WHERE m.qualification_id = q.id AND NOT EXISTS (SELECT 1 FROM questions x WHERE x.bank_id = b.id)) AS empty_banks
          FROM qualifications q WHERE q.external_ref = ${JS_REF}`);
        console.log(`Check: JavaScript has ${js!.questions} questions (1356 were imported) and ${js!.empty_banks} empty banks.`);
        if (js!.questions !== 1356 || js!.empty_banks !== 0) throw new Error("JavaScript is not whole again: stopping without changes.");
        const ctx = { db: tx as unknown as Database, ipHash: null, now: () => new Date() };
        const tCheck = await importPackage(ctx, actor, techno.pkg, techno.findings, { dryRun: true });
        console.log("Check: re-importing Technopreneur would do", brief(tCheck));
        if (!apply) throw new Rollback();
      })
      .catch((e) => {
        if (!(e instanceof Rollback)) throw e;
      });
    console.log(apply ? "\nApplied." : "\nDry run: everything above was rolled back. Nothing changed.");
  } finally {
    await close();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
