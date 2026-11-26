CREATE TYPE "public"."approval_outcome" AS ENUM('approved', 'changes_requested');--> statement-breakpoint
CREATE TYPE "public"."approval_stage" AS ENUM('assessor', 'moderator');--> statement-breakpoint
CREATE TYPE "public"."approval_target" AS ENUM('question_version', 'content_item', 'practical_brief');--> statement-breakpoint
CREATE TYPE "public"."media_script_kind" AS ENUM('audio', 'video');--> statement-breakpoint
CREATE TYPE "public"."review_flag_source" AS ENUM('inline_comment', 'added_log');--> statement-breakpoint
CREATE TYPE "public"."review_flag_status" AS ENUM('open', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."review_flag_target" AS ENUM('qualification', 'module', 'section', 'question', 'practical_brief');--> statement-breakpoint
CREATE TABLE "content_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"target_type" "approval_target" NOT NULL,
	"target_id" uuid NOT NULL,
	"target_version" integer NOT NULL,
	"stage" "approval_stage" NOT NULL,
	"outcome" "approval_outcome" NOT NULL,
	"reviewer_id" uuid,
	"note" text,
	"legacy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_approvals_reviewer" CHECK ("content_approvals"."legacy" OR "content_approvals"."reviewer_id" IS NOT NULL),
	CONSTRAINT "content_approvals_note_length" CHECK ("content_approvals"."note" IS NULL OR char_length("content_approvals"."note") <= 2000),
	CONSTRAINT "content_approvals_version_positive" CHECK ("content_approvals"."target_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "curriculum_components" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"qualification_id" uuid NOT NULL,
	"component_ref" text NOT NULL,
	"module_ref" text NOT NULL,
	"type" text NOT NULL,
	"parent_ref" text,
	"weight_percent" integer,
	"text" text NOT NULL,
	"sub_items" text,
	"source_ref" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "curriculum_components_weight_range" CHECK ("curriculum_components"."weight_percent" IS NULL OR "curriculum_components"."weight_percent" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "glossary_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"qualification_id" uuid NOT NULL,
	"term" text NOT NULL,
	"definition" text NOT NULL,
	"first_section_id" uuid,
	"status" "lifecycle_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "glossary_terms_term_length" CHECK (char_length("glossary_terms"."term") BETWEEN 1 AND 120)
);
--> statement-breakpoint
CREATE TABLE "review_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"target_type" "review_flag_target" NOT NULL,
	"target_id" uuid NOT NULL,
	"source" "review_flag_source" NOT NULL,
	"source_ref" text,
	"note" text NOT NULL,
	"fingerprint" text NOT NULL,
	"status" "review_flag_status" DEFAULT 'open' NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_flags_resolved" CHECK (("review_flags"."status" = 'resolved') = ("review_flags"."resolved_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "section_components" (
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"section_id" uuid NOT NULL,
	"component_id" uuid NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "section_components_pk" PRIMARY KEY("section_id","component_id")
);
--> statement-breakpoint
CREATE TABLE "section_glossary_terms" (
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"section_id" uuid NOT NULL,
	"term_id" uuid NOT NULL,
	CONSTRAINT "section_glossary_terms_pk" PRIMARY KEY("section_id","term_id")
);
--> statement-breakpoint
CREATE TABLE "section_media_scripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"section_id" uuid NOT NULL,
	"kind" "media_script_kind" NOT NULL,
	"script" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "qualifications" DROP CONSTRAINT "qualifications_curriculum_code_uq";--> statement-breakpoint
ALTER TABLE "modules" ADD COLUMN "tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "modules" ADD COLUMN "external_ref" text;--> statement-breakpoint
ALTER TABLE "practical_briefs" ADD COLUMN "tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "practical_briefs" ADD COLUMN "external_ref" text;--> statement-breakpoint
ALTER TABLE "practical_briefs" ADD COLUMN "marking_guide" text;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "external_ref" text;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "skills_programme_id" text;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "credits" integer;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "duration_days" integer;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "fisa_max_hours" integer;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "fisa_pass_mark_percent" integer;--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "external_ref" text;--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "estimated_minutes" integer;--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "outcomes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "source_refs" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "question_banks" ADD COLUMN "tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "question_banks" ADD COLUMN "external_ref" text;--> statement-breakpoint
ALTER TABLE "question_versions" ADD COLUMN "difficulty" text;--> statement-breakpoint
ALTER TABLE "question_versions" ADD COLUMN "cognitive_level" text;--> statement-breakpoint
ALTER TABLE "question_versions" ADD COLUMN "source_ref" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "external_ref" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "curriculum_component_ref" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "section_id" uuid;--> statement-breakpoint
ALTER TABLE "content_approvals" ADD CONSTRAINT "content_approvals_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_components" ADD CONSTRAINT "curriculum_components_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD CONSTRAINT "glossary_terms_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD CONSTRAINT "glossary_terms_first_section_id_sections_id_fk" FOREIGN KEY ("first_section_id") REFERENCES "public"."sections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_flags" ADD CONSTRAINT "review_flags_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_components" ADD CONSTRAINT "section_components_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_components" ADD CONSTRAINT "section_components_component_id_curriculum_components_id_fk" FOREIGN KEY ("component_id") REFERENCES "public"."curriculum_components"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_glossary_terms" ADD CONSTRAINT "section_glossary_terms_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_glossary_terms" ADD CONSTRAINT "section_glossary_terms_term_id_glossary_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."glossary_terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_media_scripts" ADD CONSTRAINT "section_media_scripts_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "content_approvals_one_approval_uq" ON "content_approvals" USING btree ("target_type","target_id","target_version","stage") WHERE "content_approvals"."outcome" = 'approved';--> statement-breakpoint
CREATE INDEX "content_approvals_target_idx" ON "content_approvals" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "curriculum_components_tenant_ref_uq" ON "curriculum_components" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"qualification_id","component_ref");--> statement-breakpoint
CREATE INDEX "curriculum_components_module_idx" ON "curriculum_components" USING btree ("qualification_id","module_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "glossary_terms_tenant_term_uq" ON "glossary_terms" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"qualification_id",lower("term"));--> statement-breakpoint
CREATE UNIQUE INDEX "review_flags_tenant_fingerprint_uq" ON "review_flags" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"fingerprint");--> statement-breakpoint
CREATE INDEX "review_flags_target_idx" ON "review_flags" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "section_components_component_idx" ON "section_components" USING btree ("component_id");--> statement-breakpoint
CREATE UNIQUE INDEX "section_media_scripts_section_kind_uq" ON "section_media_scripts" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"section_id","kind");--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "modules_tenant_external_ref_uq" ON "modules" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"qualification_id","external_ref") WHERE "modules"."external_ref" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "practical_briefs_tenant_external_ref_uq" ON "practical_briefs" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"external_ref") WHERE "practical_briefs"."external_ref" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "qualifications_tenant_curriculum_code_uq" ON "qualifications" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"curriculum_code");--> statement-breakpoint
CREATE UNIQUE INDEX "qualifications_tenant_external_ref_uq" ON "qualifications" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"external_ref") WHERE "qualifications"."external_ref" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sections_tenant_external_ref_uq" ON "sections" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"module_id","external_ref") WHERE "sections"."external_ref" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "question_banks_tenant_external_ref_uq" ON "question_banks" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"module_id","external_ref") WHERE "question_banks"."external_ref" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "questions_tenant_external_ref_uq" ON "questions" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"external_ref") WHERE "questions"."external_ref" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_credits_positive" CHECK ("qualifications"."credits" IS NULL OR "qualifications"."credits" > 0);--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_duration_positive" CHECK ("qualifications"."duration_days" IS NULL OR "qualifications"."duration_days" > 0);--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_fisa_hours_positive" CHECK ("qualifications"."fisa_max_hours" IS NULL OR "qualifications"."fisa_max_hours" > 0);--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_fisa_pass_mark_range" CHECK ("qualifications"."fisa_pass_mark_percent" IS NULL OR "qualifications"."fisa_pass_mark_percent" BETWEEN 0 AND 100);--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_estimated_minutes_positive" CHECK ("sections"."estimated_minutes" IS NULL OR "sections"."estimated_minutes" > 0);--> statement-breakpoint
ALTER TABLE "question_versions" ADD CONSTRAINT "question_versions_difficulty" CHECK ("question_versions"."difficulty" IS NULL OR "question_versions"."difficulty" IN ('easy', 'medium', 'hard'));--> statement-breakpoint
ALTER TABLE "question_versions" ADD CONSTRAINT "question_versions_cognitive_level" CHECK ("question_versions"."cognitive_level" IS NULL OR "question_versions"."cognitive_level" IN ('recall', 'understand', 'apply', 'analyse', 'evaluate', 'create'));