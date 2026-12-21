CREATE TABLE "practice_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"namespace" text NOT NULL,
	"collection" text NOT NULL,
	"item_id" integer NOT NULL,
	"body" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '24 hours' NOT NULL,
	CONSTRAINT "practice_items_namespace_length" CHECK (char_length("practice_items"."namespace") BETWEEN 1 AND 64),
	CONSTRAINT "practice_items_collection_length" CHECK (char_length("practice_items"."collection") BETWEEN 1 AND 64),
	CONSTRAINT "practice_items_item_id_positive" CHECK ("practice_items"."item_id" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "practice_items_tenant_collection_item_uq" ON "practice_items" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"namespace","collection","item_id");--> statement-breakpoint
CREATE INDEX "practice_items_expires_idx" ON "practice_items" USING btree ("expires_at");