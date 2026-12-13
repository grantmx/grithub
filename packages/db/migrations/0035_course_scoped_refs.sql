-- Package ids (KM-01-S04-Q01, PM-02-PS07-BRIEF) repeat between QCTO programmes,
-- so questions and practical briefs are now unique per course, not per tenant.
-- Before this, importing a second programme matched the first programme's
-- questions and briefs by id and changed them (2026-12-12).
ALTER TABLE "practical_briefs" ADD COLUMN "qualification_id" uuid;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "qualification_id" uuid;--> statement-breakpoint
ALTER TABLE "practical_briefs" ADD CONSTRAINT "practical_briefs_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Backfill from where each row lives today (question → bank → module; brief → module).
UPDATE "questions" q SET "qualification_id" = m."qualification_id"
  FROM "question_banks" b JOIN "modules" m ON m."id" = b."module_id"
  WHERE b."id" = q."bank_id";--> statement-breakpoint
UPDATE "practical_briefs" pb SET "qualification_id" = m."qualification_id"
  FROM "modules" m
  WHERE m."id" = pb."module_id";--> statement-breakpoint
-- Swap the uniqueness rule inside the transaction, so there is no window without one.
CREATE UNIQUE INDEX "practical_briefs_tenant_qualification_external_ref_uq" ON "practical_briefs" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"qualification_id","external_ref") WHERE "practical_briefs"."external_ref" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "questions_tenant_qualification_external_ref_uq" ON "questions" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"qualification_id","external_ref") WHERE "questions"."external_ref" IS NOT NULL;--> statement-breakpoint
DROP INDEX "practical_briefs_tenant_external_ref_uq";--> statement-breakpoint
DROP INDEX "questions_tenant_external_ref_uq";--> statement-breakpoint
-- An imported row (one with a package id) must say which course it belongs to.
ALTER TABLE "practical_briefs" ADD CONSTRAINT "practical_briefs_external_ref_has_qualification" CHECK ("practical_briefs"."external_ref" IS NULL OR "practical_briefs"."qualification_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_external_ref_has_qualification" CHECK ("questions"."external_ref" IS NULL OR "questions"."qualification_id" IS NOT NULL);
