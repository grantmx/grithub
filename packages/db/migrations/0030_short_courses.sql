CREATE TYPE "public"."course_kind" AS ENUM('accredited', 'short_course');--> statement-breakpoint
CREATE TYPE "public"."learner_id_type" AS ENUM('sa_id', 'passport');--> statement-breakpoint
ALTER TYPE "public"."blueprint_kind" ADD VALUE 'final';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'certificate_issued';--> statement-breakpoint
CREATE TABLE "certificate_counters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"year" smallint NOT NULL,
	"last_no" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "certificate_counters_last_no" CHECK ("certificate_counters"."last_no" >= 0)
);
--> statement-breakpoint
CREATE TABLE "certificate_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"signatory_name" text NOT NULL,
	"signatory_title" text NOT NULL,
	"signature_blob_key" text,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "certificate_settings_signatory_length" CHECK (char_length("certificate_settings"."signatory_name") BETWEEN 2 AND 120 AND char_length("certificate_settings"."signatory_title") BETWEEN 2 AND 120)
);
--> statement-breakpoint
CREATE TABLE "certificates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"number" text NOT NULL,
	"user_id" uuid NOT NULL,
	"qualification_id" uuid NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"name_on_certificate" text NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"reissued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "certificates_version_positive" CHECK ("certificates"."version" >= 1),
	CONSTRAINT "certificates_reissued_with_version" CHECK (("certificates"."version" > 1) = ("certificates"."reissued_at" IS NOT NULL)),
	CONSTRAINT "certificates_name_length" CHECK (char_length("certificates"."name_on_certificate") BETWEEN 2 AND 120)
);
--> statement-breakpoint
CREATE TABLE "learner_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001',
	"user_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"id_type" "learner_id_type" NOT NULL,
	"id_enc" "bytea" NOT NULL,
	"id_hash" text NOT NULL,
	"passport_country" text,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learner_identities_full_name_length" CHECK (char_length("learner_identities"."full_name") BETWEEN 2 AND 120),
	CONSTRAINT "learner_identities_passport_country" CHECK (("learner_identities"."id_type" = 'passport') = ("learner_identities"."passport_country" IS NOT NULL)),
	CONSTRAINT "learner_identities_passport_country_code" CHECK ("learner_identities"."passport_country" IS NULL OR "learner_identities"."passport_country" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
ALTER TABLE "modules" DROP CONSTRAINT "modules_credits_positive";--> statement-breakpoint
ALTER TABLE "qualifications" DROP CONSTRAINT "qualifications_nqf_level_range";--> statement-breakpoint
ALTER TABLE "cohorts" DROP CONSTRAINT "cohorts_dates_ordered";--> statement-breakpoint
ALTER TABLE "modules" ALTER COLUMN "credits" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "qualifications" ALTER COLUMN "curriculum_code" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "qualifications" ALTER COLUMN "nqf_level" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cohorts" ALTER COLUMN "ends_on" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "qualifications" ADD COLUMN "kind" "course_kind" DEFAULT 'accredited' NOT NULL;--> statement-breakpoint
ALTER TABLE "cohorts" ADD COLUMN "open_enrolment" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "certificate_settings" ADD CONSTRAINT "certificate_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_enrolment_id_enrolments_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_attempt_id_assessment_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."assessment_attempts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_identities" ADD CONSTRAINT "learner_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "certificate_counters_tenant_year_uq" ON "certificate_counters" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"year");--> statement-breakpoint
CREATE UNIQUE INDEX "certificate_settings_tenant_uq" ON "certificate_settings" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid));--> statement-breakpoint
CREATE UNIQUE INDEX "certificates_tenant_number_uq" ON "certificates" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"number");--> statement-breakpoint
CREATE UNIQUE INDEX "certificates_enrolment_uq" ON "certificates" USING btree ("enrolment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "learner_identities_tenant_user_uq" ON "learner_identities" USING btree (coalesce("tenant_id", '00000000-0000-4000-8000-000000000001'::uuid),"user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cohorts_one_open_per_qualification_uq" ON "cohorts" USING btree ("qualification_id") WHERE "cohorts"."open_enrolment";--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_completed_at_status" CHECK ("enrolments"."completed_at" IS NULL OR "enrolments"."status" = 'completed');--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_credits_positive" CHECK ("modules"."credits" IS NULL OR "modules"."credits" > 0);--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_accredited_codes" CHECK ("qualifications"."kind" = 'short_course' OR ("qualifications"."curriculum_code" IS NOT NULL AND "qualifications"."nqf_level" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_nqf_level_range" CHECK ("qualifications"."nqf_level" IS NULL OR "qualifications"."nqf_level" BETWEEN 1 AND 10);--> statement-breakpoint
ALTER TABLE "assessment_blueprints" ADD CONSTRAINT "assessment_blueprints_final_online" CHECK ("assessment_blueprints"."kind"::text <> 'final' OR NOT "assessment_blueprints"."in_person_only");--> statement-breakpoint
ALTER TABLE "cohorts" ADD CONSTRAINT "cohorts_ends_on_unless_open" CHECK ("cohorts"."ends_on" IS NOT NULL OR "cohorts"."open_enrolment");--> statement-breakpoint
ALTER TABLE "cohorts" ADD CONSTRAINT "cohorts_dates_ordered" CHECK ("cohorts"."ends_on" IS NULL OR "cohorts"."ends_on" >= "cohorts"."starts_on");--> statement-breakpoint

-- Non-accredited short courses (docs/lms/decisions.md ADR-022).
-- Enum values added above are compared as text: they can't be used as typed
-- values in the same transaction.

-- 1. A "final" blueprint (auto-marked final exam) belongs only to a short course,
--    and a short course has no summative papers.
CREATE FUNCTION lms_blueprint_kind_matches_course() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  ckind text;
BEGIN
  SELECT q.kind::text INTO ckind
    FROM modules m JOIN qualifications q ON q.id = m.qualification_id
   WHERE m.id = NEW.module_id;
  IF NEW.kind::text = 'final' AND ckind <> 'short_course' THEN
    RAISE EXCEPTION 'a final exam blueprint belongs only to a short course'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.kind::text = 'summative' AND ckind = 'short_course' THEN
    RAISE EXCEPTION 'short courses have no summative assessments'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER assessment_blueprints_kind_matches_course
  BEFORE INSERT OR UPDATE OF kind, module_id ON assessment_blueprints
  FOR EACH ROW EXECUTE FUNCTION lms_blueprint_kind_matches_course();
--> statement-breakpoint

-- A course's kind is fixed once it has a final blueprint or a certificate.
CREATE FUNCTION lms_qualification_kind_fixed() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind IS DISTINCT FROM OLD.kind AND (
       EXISTS (SELECT 1 FROM assessment_blueprints b JOIN modules m ON m.id = b.module_id
                WHERE m.qualification_id = OLD.id AND b.kind::text IN ('final', 'summative'))
    OR EXISTS (SELECT 1 FROM certificates c WHERE c.qualification_id = OLD.id)
  ) THEN
    RAISE EXCEPTION 'qualification %: its kind cannot change once it has assessments or certificates', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER qualifications_kind_fixed
  BEFORE UPDATE OF kind ON qualifications
  FOR EACH ROW EXECUTE FUNCTION lms_qualification_kind_fixed();
--> statement-breakpoint

-- 2. Content approval: a short course needs one sign-off by an SDP admin or a
--    super admin (ADR-022). The app records that sign-off as the assessor and
--    moderator records in one step, by the same person. Accredited content keeps
--    the ADR-019 rules (0026, amended by 0029).
CREATE FUNCTION lms_approval_target_is_short_course(t approval_target, tid uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT CASE t::text
    WHEN 'question_version' THEN EXISTS (
      SELECT 1 FROM question_versions v
        JOIN questions qu ON qu.id = v.question_id
        JOIN question_banks b ON b.id = qu.bank_id
        JOIN modules m ON m.id = b.module_id
        JOIN qualifications q ON q.id = m.qualification_id
       WHERE v.id = tid AND q.kind::text = 'short_course')
    WHEN 'content_item' THEN EXISTS (
      SELECT 1 FROM content_items c
        JOIN sections s ON s.id = c.section_id
        JOIN modules m ON m.id = s.module_id
        JOIN qualifications q ON q.id = m.qualification_id
       WHERE c.id = tid AND q.kind::text = 'short_course')
    ELSE false
  END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION lms_content_approval_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  actual_version integer;
  assessor_id uuid;
  reviewer_is_super boolean;
  short_course boolean;
BEGIN
  IF NEW.legacy THEN
    RAISE EXCEPTION 'legacy approvals were only back-filled by migration 0026'
      USING ERRCODE = 'check_violation';
  END IF;

  -- The target must exist, at the version being approved.
  IF NEW.target_type = 'question_version' THEN
    SELECT version_no INTO actual_version FROM question_versions WHERE id = NEW.target_id;
  ELSIF NEW.target_type = 'content_item' THEN
    SELECT version INTO actual_version FROM content_items WHERE id = NEW.target_id;
  ELSE
    SELECT 1 INTO actual_version FROM practical_briefs WHERE id = NEW.target_id;
  END IF;
  IF actual_version IS NULL OR actual_version <> NEW.target_version THEN
    RAISE EXCEPTION '% % version % does not exist', NEW.target_type, NEW.target_id, NEW.target_version
      USING ERRCODE = 'check_violation';
  END IF;

  reviewer_is_super := EXISTS (
    SELECT 1 FROM users u
      JOIN role_grants g ON g.user_id = u.id
     WHERE u.id = NEW.reviewer_id AND u.status = 'active'
       AND g.role::text = 'super_admin'
       AND (g.expires_at IS NULL OR g.expires_at > now())
  );
  short_course := lms_approval_target_is_short_course(NEW.target_type, NEW.target_id);

  IF short_course THEN
    -- Short courses: an active SDP admin or super admin, at either stage.
    IF NOT reviewer_is_super AND NOT EXISTS (
      SELECT 1 FROM users u
        JOIN role_grants g ON g.user_id = u.id
       WHERE u.id = NEW.reviewer_id AND u.status = 'active'
         AND g.role::text = 'sdp_admin'
         AND (g.expires_at IS NULL OR g.expires_at > now())
    ) THEN
      RAISE EXCEPTION 'short-course content is approved by an SDP admin or a super admin'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NOT reviewer_is_super AND NOT EXISTS (
    SELECT 1 FROM users u
      JOIN role_grants g ON g.user_id = u.id
     WHERE u.id = NEW.reviewer_id AND u.status = 'active'
       AND g.role::text = NEW.stage::text
       AND (g.expires_at IS NULL OR g.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'reviewer must be an active %', NEW.stage
      USING ERRCODE = 'check_violation';
  END IF;

  -- Moderator approval needs an assessor approval first. For accredited
  -- content it must be by someone else (unless the moderator is a super admin).
  IF NEW.stage = 'moderator' AND NEW.outcome = 'approved' THEN
    SELECT reviewer_id INTO assessor_id FROM content_approvals
     WHERE target_type = NEW.target_type AND target_id = NEW.target_id
       AND target_version = NEW.target_version AND stage = 'assessor' AND outcome = 'approved';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'an assessor must approve % % first', NEW.target_type, NEW.target_id
        USING ERRCODE = 'check_violation';
    END IF;
    IF assessor_id = NEW.reviewer_id AND NOT reviewer_is_super AND NOT short_course THEN
      RAISE EXCEPTION 'the moderator must be a different person from the approving assessor'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- 3. Certificates are never deleted. Only a reissue may change a row: the
--    name, version (+1) and reissue time. Who, what and the number are fixed.
CREATE FUNCTION lms_certificates_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'certificate % cannot be deleted', OLD.number
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.number <> OLD.number OR NEW.user_id <> OLD.user_id
     OR NEW.qualification_id <> OLD.qualification_id OR NEW.enrolment_id <> OLD.enrolment_id
     OR NEW.attempt_id <> OLD.attempt_id OR NEW.issued_at <> OLD.issued_at
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'certificate %: only the name can be corrected (reissue)', OLD.number
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 OR NEW.reissued_at IS NULL THEN
    RAISE EXCEPTION 'certificate %: a change is a reissue (version + 1, with a reissue time)', OLD.number
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER certificates_guard
  BEFORE UPDATE OR DELETE ON certificates
  FOR EACH ROW EXECUTE FUNCTION lms_certificates_guard();
--> statement-breakpoint
CREATE TRIGGER certificates_no_truncate
  BEFORE TRUNCATE ON certificates
  FOR EACH STATEMENT EXECUTE FUNCTION lms_certificates_guard();
--> statement-breakpoint

-- A certificate is for a short course, for the learner on that enrolment.
CREATE FUNCTION lms_certificate_matches_enrolment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM enrolments e
      JOIN cohorts c ON c.id = e.cohort_id
      JOIN qualifications q ON q.id = c.qualification_id
     WHERE e.id = NEW.enrolment_id AND e.user_id = NEW.user_id
       AND q.id = NEW.qualification_id AND q.kind::text = 'short_course'
  ) THEN
    RAISE EXCEPTION 'a certificate needs the learner''s enrolment on a short course'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM assessment_attempts a
      JOIN assessment_blueprints b ON b.id = a.blueprint_id
     WHERE a.id = NEW.attempt_id AND a.enrolment_id = NEW.enrolment_id
       AND a.status::text = 'graded' AND b.kind::text = 'final'
  ) THEN
    RAISE EXCEPTION 'a certificate needs a graded final exam attempt on the same enrolment'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER certificates_matches_enrolment
  BEFORE INSERT ON certificates
  FOR EACH ROW EXECUTE FUNCTION lms_certificate_matches_enrolment();
