ALTER TABLE "qualifications" ADD COLUMN "cover_blob_key" text;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "cover_alt" text;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "overview" text;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "price_cents" integer;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "cover_edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "overview_edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "price_edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_cover_alt" CHECK ("qualifications"."cover_blob_key" IS NULL OR char_length("qualifications"."cover_alt") BETWEEN 1 AND 200);--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_overview_length" CHECK ("qualifications"."overview" IS NULL OR char_length("qualifications"."overview") <= 20000);--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_price_positive" CHECK ("qualifications"."price_cents" IS NULL OR "qualifications"."price_cents" > 0);