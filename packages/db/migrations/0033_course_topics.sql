CREATE TABLE "qualification_topics" (
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"qualification_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qualification_topics_pk" PRIMARY KEY("qualification_id","topic_id")
);
--> statement-breakpoint
ALTER TABLE "qualification_topics" ADD CONSTRAINT "qualification_topics_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qualification_topics" ADD CONSTRAINT "qualification_topics_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "qualification_topics_topic_idx" ON "qualification_topics" USING btree ("topic_id");--> statement-breakpoint
-- Backfill: each course's current single topic becomes its first topic row.
INSERT INTO "qualification_topics" ("tenant_id", "qualification_id", "topic_id")
SELECT "tenant_id", "id", "topic_id" FROM "qualifications" WHERE "topic_id" IS NOT NULL
ON CONFLICT DO NOTHING;
