CREATE TYPE "public"."section_audio_status" AS ENUM('pending', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "section_audio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"section_id" uuid NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"status" "section_audio_status" DEFAULT 'pending' NOT NULL,
	"script_hash" text NOT NULL,
	"ready_hash" text,
	"blob_pathname" text,
	"size_bytes" bigint,
	"duration_seconds" integer,
	"characters" integer,
	"voice_id" text,
	"model_id" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"generated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "section_audio_ready_has_file" CHECK ("section_audio"."ready_hash" IS NULL OR ("section_audio"."blob_pathname" IS NOT NULL AND "section_audio"."size_bytes" > 0)),
	CONSTRAINT "section_audio_attempts_nonneg" CHECK ("section_audio"."attempts" >= 0)
);
--> statement-breakpoint
DROP INDEX "section_media_scripts_section_kind_uq";--> statement-breakpoint
ALTER TABLE "section_media_scripts" ADD COLUMN "language" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "section_audio" ADD CONSTRAINT "section_audio_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "section_audio_section_lang_uq" ON "section_audio" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"section_id","language");--> statement-breakpoint
CREATE INDEX "section_audio_status_idx" ON "section_audio" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "section_media_scripts_section_kind_lang_uq" ON "section_media_scripts" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"section_id","kind","language");