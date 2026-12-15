CREATE TABLE "library_resource_categories" (
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"resource_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "library_resource_categories_resource_id_category_id_pk" PRIMARY KEY("resource_id","category_id")
);
--> statement-breakpoint
ALTER TABLE "library_resources" DROP CONSTRAINT "library_resources_category_id_library_categories_id_fk";
--> statement-breakpoint
DROP INDEX "library_resources_category_idx";--> statement-breakpoint
ALTER TABLE "library_resource_categories" ADD CONSTRAINT "library_resource_categories_resource_id_library_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."library_resources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_resource_categories" ADD CONSTRAINT "library_resource_categories_category_id_library_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."library_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_resource_categories_category_idx" ON "library_resource_categories" USING btree ("category_id");--> statement-breakpoint
-- Keep each item's single category (0043) as its first category.
INSERT INTO "library_resource_categories" ("tenant_id", "resource_id", "category_id")
SELECT "tenant_id", "id", "category_id" FROM "library_resources" WHERE "category_id" IS NOT NULL;--> statement-breakpoint
-- Safe to drop in the same deploy: category_id (0043) was never read by a released version.
ALTER TABLE "library_resources" DROP COLUMN "category_id";