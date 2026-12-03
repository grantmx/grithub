ALTER TABLE "content_items" ADD COLUMN "edited_in_lms" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "practical_briefs" ADD COLUMN "edited_in_lms_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "practical_briefs" ADD COLUMN "import_hash" text;--> statement-breakpoint
ALTER TABLE "question_versions" ADD COLUMN "edited_in_lms" boolean DEFAULT false NOT NULL;