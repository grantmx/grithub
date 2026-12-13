ALTER TYPE "public"."order_line_kind" ADD VALUE 'bundle';--> statement-breakpoint
CREATE TABLE "bundle_courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"bundle_id" uuid NOT NULL,
	"qualification_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bundles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"title" text NOT NULL,
	"summary" text,
	"cover_blob_key" text,
	"cover_alt" text,
	"status" "qualification_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bundles_title_length" CHECK (char_length("bundles"."title") BETWEEN 2 AND 120),
	CONSTRAINT "bundles_summary_length" CHECK ("bundles"."summary" IS NULL OR char_length("bundles"."summary") <= 300),
	CONSTRAINT "bundles_cover_alt" CHECK (("bundles"."cover_blob_key" IS NULL) = ("bundles"."cover_alt" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "order_lines" ADD COLUMN "bundle_id" uuid;--> statement-breakpoint
ALTER TABLE "order_lines" ADD COLUMN "bundle_title" text;--> statement-breakpoint
ALTER TABLE "bundle_courses" ADD CONSTRAINT "bundle_courses_bundle_id_bundles_id_fk" FOREIGN KEY ("bundle_id") REFERENCES "public"."bundles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bundle_courses" ADD CONSTRAINT "bundle_courses_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bundle_courses_tenant_bundle_course_uq" ON "bundle_courses" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"bundle_id","qualification_id");--> statement-breakpoint
CREATE INDEX "bundle_courses_course_idx" ON "bundle_courses" USING btree ("qualification_id");--> statement-breakpoint
CREATE INDEX "bundles_status_idx" ON "bundles" USING btree ("status");--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_bundle_id_bundles_id_fk" FOREIGN KEY ("bundle_id") REFERENCES "public"."bundles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_bundle" CHECK (("order_lines"."kind"::text = 'bundle') = ("order_lines"."bundle_id" IS NOT NULL) AND ("order_lines"."bundle_id" IS NULL) = ("order_lines"."bundle_title" IS NULL));