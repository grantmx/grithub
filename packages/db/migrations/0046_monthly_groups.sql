CREATE TYPE "public"."course_intake" AS ENUM('fixed', 'monthly');--> statement-breakpoint
CREATE TYPE "public"."enrolment_end_reason" AS ENUM('deferred', 'moved', 'closed');--> statement-breakpoint
CREATE TYPE "public"."group_notice_kind" AS ENUM('starts_soon', 'started', 'halfway', 'week_left');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'course_group';--> statement-breakpoint
CREATE TABLE "course_staff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"qualification_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "staff_role" NOT NULL,
	"granted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_staff_roles" CHECK ("course_staff"."role" IN ('facilitator', 'assessor', 'moderator'))
);
--> statement-breakpoint
CREATE TABLE "group_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"enrolment_id" uuid NOT NULL,
	"kind" "group_notice_kind" NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_notices_enrolment_kind_uq" UNIQUE("enrolment_id","kind")
);
--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "facilitator_id" uuid;--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "ended_reason" "enrolment_end_reason";--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "intake" "course_intake" DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE "cohorts" ADD COLUMN "rolling" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "seats" ADD COLUMN "waits_for_seat_id" uuid;--> statement-breakpoint
ALTER TABLE "course_staff" ADD CONSTRAINT "course_staff_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_staff" ADD CONSTRAINT "course_staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_staff" ADD CONSTRAINT "course_staff_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_notices" ADD CONSTRAINT "group_notices_enrolment_id_enrolments_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "course_staff_tenant_course_user_role_uq" ON "course_staff" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"qualification_id","user_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "course_staff_one_assessor_uq" ON "course_staff" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"qualification_id") WHERE "course_staff"."role" = 'assessor';--> statement-breakpoint
CREATE INDEX "course_staff_course_idx" ON "course_staff" USING btree ("qualification_id");--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_facilitator_id_users_id_fk" FOREIGN KEY ("facilitator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_waits_for_seat_id_seats_id_fk" FOREIGN KEY ("waits_for_seat_id") REFERENCES "public"."seats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrolments_cohort_facilitator_idx" ON "enrolments" USING btree ("cohort_id","facilitator_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cohorts_one_rolling_per_start_uq" ON "cohorts" USING btree ("qualification_id","starts_on") WHERE "cohorts"."rolling";--> statement-breakpoint
CREATE INDEX "seats_waits_for_idx" ON "seats" USING btree ("waits_for_seat_id") WHERE "seats"."waits_for_seat_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_monthly_has_duration" CHECK ("qualifications"."intake" <> 'monthly' OR "qualifications"."kind" = 'short_course' OR "qualifications"."duration_days" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "cohorts" ADD CONSTRAINT "cohorts_rolling_has_end" CHECK (NOT "cohorts"."rolling" OR ("cohorts"."ends_on" IS NOT NULL AND NOT "cohorts"."open_enrolment"));