ALTER TABLE "library_resources" ADD COLUMN "thumbnail_key" text;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "thumbnail_custom" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "thumbnail_checked_at" timestamp with time zone;