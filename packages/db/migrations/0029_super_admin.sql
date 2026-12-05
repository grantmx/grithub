ALTER TYPE "public"."staff_role" ADD VALUE 'super_admin';--> statement-breakpoint
ALTER TABLE "role_grants" DROP CONSTRAINT "role_grants_global_roles_have_no_cohort";--> statement-breakpoint
ALTER TABLE "role_grants" ADD CONSTRAINT "role_grants_global_roles_have_no_cohort" CHECK ("role_grants"."role"::text NOT IN ('sdp_admin', 'external_evaluator', 'super_admin') OR "role_grants"."cohort_id" IS NULL);--> statement-breakpoint

-- Super admin (design.md §14, 2026-12-05): course publishing only. A super
-- admin may give both approval stages on content (ADR-019 amended), so the
-- approval guard from 0026 accepts super_admin for either stage and lets the
-- same super admin approve as moderator after approving as assessor.
-- Roles are compared as text: this migration adds the enum value, which can't
-- be used as a typed value in the same transaction.
CREATE OR REPLACE FUNCTION lms_content_approval_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  actual_version integer;
  assessor_id uuid;
  reviewer_is_super boolean;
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

  -- The reviewer must be an active user holding the stage's role (or super admin) now.
  reviewer_is_super := EXISTS (
    SELECT 1 FROM users u
      JOIN role_grants g ON g.user_id = u.id
     WHERE u.id = NEW.reviewer_id AND u.status = 'active'
       AND g.role::text = 'super_admin'
       AND (g.expires_at IS NULL OR g.expires_at > now())
  );
  IF NOT reviewer_is_super AND NOT EXISTS (
    SELECT 1 FROM users u
      JOIN role_grants g ON g.user_id = u.id
     WHERE u.id = NEW.reviewer_id AND u.status = 'active'
       AND g.role::text = NEW.stage::text
       AND (g.expires_at IS NULL OR g.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'reviewer must be an active %', NEW.stage
      USING ERRCODE = 'check_violation';
  END IF;

  -- Moderator approval needs an assessor approval first, by someone else
  -- (unless the moderator is a super admin).
  IF NEW.stage = 'moderator' AND NEW.outcome = 'approved' THEN
    SELECT reviewer_id INTO assessor_id FROM content_approvals
     WHERE target_type = NEW.target_type AND target_id = NEW.target_id
       AND target_version = NEW.target_version AND stage = 'assessor' AND outcome = 'approved';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'an assessor must approve % % first', NEW.target_type, NEW.target_id
        USING ERRCODE = 'check_violation';
    END IF;
    IF assessor_id = NEW.reviewer_id AND NOT reviewer_is_super THEN
      RAISE EXCEPTION 'the moderator must be a different person from the approving assessor'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- Only the database owner grants, changes or removes super admin. The app
-- connects as lms_app, which isn't the owner, so no screen can grant it.
CREATE FUNCTION lms_super_admin_grant_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP <> 'DELETE' AND NEW.role::text = 'super_admin')
     OR (TG_OP <> 'INSERT' AND OLD.role::text = 'super_admin') THEN
    IF NOT pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = 'role_grants'::regclass), 'MEMBER') THEN
      RAISE EXCEPTION 'super admin is granted only by the database owner'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER role_grants_super_admin_guard
  BEFORE INSERT OR UPDATE OR DELETE ON role_grants
  FOR EACH ROW EXECUTE FUNCTION lms_super_admin_grant_guard();
