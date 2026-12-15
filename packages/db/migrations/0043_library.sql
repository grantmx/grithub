CREATE TYPE "public"."library_open_kind" AS ENUM('view', 'download', 'play', 'link');--> statement-breakpoint
ALTER TYPE "public"."library_resource_kind" ADD VALUE 'video';--> statement-breakpoint
CREATE TABLE "library_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "library_categories_name_length" CHECK (char_length("library_categories"."name") BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TABLE "library_opens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"resource_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "library_open_kind" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "library_resources" ALTER COLUMN "qualification_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "file_name" text;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "content_type" text;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "size_bytes" bigint;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "sha256" text;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "video_provider" text;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "video_id" text;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "thumbnail_url" text;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "library_resources" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "library_opens" ADD CONSTRAINT "library_opens_resource_id_library_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."library_resources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_opens" ADD CONSTRAINT "library_opens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "library_categories_tenant_name_uq" ON "library_categories" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),lower("name"));--> statement-breakpoint
CREATE INDEX "library_opens_resource_idx" ON "library_opens" USING btree ("resource_id");--> statement-breakpoint
CREATE INDEX "library_opens_user_idx" ON "library_opens" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_category_id_library_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."library_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_resources_category_idx" ON "library_resources" USING btree ("category_id");--> statement-breakpoint
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_video_fields" CHECK ("library_resources"."kind"::text <> 'video' OR ("library_resources"."video_provider" IN ('youtube', 'vimeo') AND "library_resources"."video_id" ~ '^[A-Za-z0-9_-]{1,64}$' AND "library_resources"."url" ~ '^https://'));--> statement-breakpoint
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_thumbnail_is_https" CHECK ("library_resources"."thumbnail_url" IS NULL OR "library_resources"."thumbnail_url" ~ '^https://');