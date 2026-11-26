CREATE TABLE "topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "topics_name_length" CHECK (char_length("topics"."name") BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TABLE "course_interests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"user_id" uuid NOT NULL,
	"qualification_id" uuid NOT NULL,
	"registered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "topic_id" uuid;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "summary" text;--> statement-breakpoint
ALTER TABLE "course_interests" ADD CONSTRAINT "course_interests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_interests" ADD CONSTRAINT "course_interests_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "topics_tenant_name_uq" ON "topics" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "course_interests_tenant_user_qualification_uq" ON "course_interests" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"user_id","qualification_id");--> statement-breakpoint
CREATE INDEX "course_interests_qualification_idx" ON "course_interests" USING btree ("qualification_id") WHERE "course_interests"."withdrawn_at" IS NULL;--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "qualifications_topic_idx" ON "qualifications" USING btree ("topic_id");--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_summary_length" CHECK ("qualifications"."summary" IS NULL OR char_length("qualifications"."summary") <= 300);