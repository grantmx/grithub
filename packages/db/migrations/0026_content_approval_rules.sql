-- Content approval workflow (docs/lms/decisions.md ADR-019).
-- A question version, a section's content item version or a practical brief
-- reaches learners only after an assessor approves it and then a DIFFERENT
-- moderator approves it. Approved content is never edited in place: a change
-- is a new version that goes through approval again.
-- 23001 (restrict_violation) = frozen record; 23514 (check_violation) = business rule.

-- 1. Back-fill: content that was already live before this workflow is recorded
--    as approved (legacy rows, no reviewer). This runs BEFORE the insert guard
--    below exists; afterwards legacy rows can never be inserted again.

INSERT INTO content_approvals (target_type, target_id, target_version, stage, outcome, legacy, note)
SELECT 'question_version', v.id, v.version_no, s.stage::approval_stage, 'approved', true,
       'Live before the approval workflow (migration 0026)'
  FROM questions q
  JOIN question_versions v ON v.id = q.current_version_id
  CROSS JOIN (VALUES ('assessor'), ('moderator')) AS s(stage)
 WHERE q.status = 'active';
--> statement-breakpoint
INSERT INTO content_approvals (target_type, target_id, target_version, stage, outcome, legacy, note)
SELECT 'content_item', c.id, c.version, s.stage::approval_stage, 'approved', true,
       'Live before the approval workflow (migration 0026)'
  FROM content_items c
  CROSS JOIN (VALUES ('assessor'), ('moderator')) AS s(stage)
 WHERE c.status = 'published';
--> statement-breakpoint
INSERT INTO content_approvals (target_type, target_id, target_version, stage, outcome, legacy, note)
SELECT 'practical_brief', b.id, 1, s.stage::approval_stage, 'approved', true,
       'Live before the approval workflow (migration 0026)'
  FROM practical_briefs b
  CROSS JOIN (VALUES ('assessor'), ('moderator')) AS s(stage)
 WHERE b.status = 'published';
--> statement-breakpoint

-- 2. Helpers.

CREATE FUNCTION lms_is_approved(t approval_target, tid uuid, ver integer, st approval_stage)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM content_approvals
     WHERE target_type = t AND target_id = tid AND target_version = ver
       AND stage = st AND outcome = 'approved'
  );
$$;
--> statement-breakpoint
CREATE FUNCTION lms_has_any_approval(t approval_target, tid uuid, ver integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM content_approvals
     WHERE target_type = t AND target_id = tid AND target_version = ver
       AND outcome = 'approved'
  );
$$;
--> statement-breakpoint

-- 3. Approvals are append-only.

CREATE FUNCTION lms_content_approvals_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'content_approvals is append-only'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER content_approvals_append_only
  BEFORE UPDATE OR DELETE ON content_approvals
  FOR EACH ROW EXECUTE FUNCTION lms_content_approvals_append_only();
--> statement-breakpoint
CREATE TRIGGER content_approvals_no_truncate
  BEFORE TRUNCATE ON content_approvals
  FOR EACH STATEMENT EXECUTE FUNCTION lms_content_approvals_append_only();
--> statement-breakpoint

-- 4. Who may approve what, and in which order.

CREATE FUNCTION lms_content_approval_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  actual_version integer;
  assessor_id uuid;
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

  -- The reviewer must be an active user holding the stage's role now.
  IF NOT EXISTS (
    SELECT 1 FROM users u
      JOIN role_grants g ON g.user_id = u.id
     WHERE u.id = NEW.reviewer_id AND u.status = 'active'
       AND g.role::text = NEW.stage::text
       AND (g.expires_at IS NULL OR g.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'reviewer must be an active %', NEW.stage
      USING ERRCODE = 'check_violation';
  END IF;

  -- Moderator approval needs an assessor approval first, by someone else.
  IF NEW.stage = 'moderator' AND NEW.outcome = 'approved' THEN
    SELECT reviewer_id INTO assessor_id FROM content_approvals
     WHERE target_type = NEW.target_type AND target_id = NEW.target_id
       AND target_version = NEW.target_version AND stage = 'assessor' AND outcome = 'approved';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'an assessor must approve % % first', NEW.target_type, NEW.target_id
        USING ERRCODE = 'check_violation';
    END IF;
    IF assessor_id = NEW.reviewer_id THEN
      RAISE EXCEPTION 'the moderator must be a different person from the approving assessor'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER content_approvals_guard
  BEFORE INSERT ON content_approvals
  FOR EACH ROW EXECUTE FUNCTION lms_content_approval_guard();
--> statement-breakpoint

-- 5. Questions: only a moderator-approved version can be the active one.

CREATE FUNCTION lms_question_active_needs_approval() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  ver integer;
BEGIN
  IF NEW.status = 'active' AND NEW.current_version_id IS NOT NULL AND (
       TG_OP = 'INSERT'
       OR OLD.status IS DISTINCT FROM NEW.status
       OR OLD.current_version_id IS DISTINCT FROM NEW.current_version_id) THEN
    SELECT version_no INTO ver FROM question_versions WHERE id = NEW.current_version_id;
    IF NOT lms_is_approved('question_version', NEW.current_version_id, ver, 'moderator') THEN
      RAISE EXCEPTION 'question %: version % is not approved by an assessor and a moderator', NEW.id, ver
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER questions_active_needs_approval
  BEFORE INSERT OR UPDATE ON questions
  FOR EACH ROW EXECUTE FUNCTION lms_question_active_needs_approval();
--> statement-breakpoint

-- 6. An approved question version (and its options and rubric) is frozen.
--    first_served_at may still be set when it is first served.

CREATE FUNCTION lms_question_version_approved_frozen() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF lms_has_any_approval('question_version', OLD.id, OLD.version_no) THEN
    IF TG_OP = 'DELETE' OR
       (NEW.question_id, NEW.version_no, NEW.stem, NEW.type, NEW.feedback, NEW.max_marks,
        NEW.difficulty, NEW.cognitive_level, NEW.source_ref)
       IS DISTINCT FROM
       (OLD.question_id, OLD.version_no, OLD.stem, OLD.type, OLD.feedback, OLD.max_marks,
        OLD.difficulty, OLD.cognitive_level, OLD.source_ref) THEN
      RAISE EXCEPTION 'question_version % is approved: create a new version instead', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER question_versions_approved_frozen
  BEFORE UPDATE OR DELETE ON question_versions
  FOR EACH ROW EXECUTE FUNCTION lms_question_version_approved_frozen();
--> statement-breakpoint
CREATE FUNCTION lms_version_children_approved_frozen() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  vid uuid;
  ver integer;
BEGIN
  IF TG_OP = 'DELETE' THEN vid := OLD.question_version_id; ELSE vid := NEW.question_version_id; END IF;
  SELECT version_no INTO ver FROM question_versions WHERE id = vid;
  IF ver IS NOT NULL AND lms_has_any_approval('question_version', vid, ver) THEN
    RAISE EXCEPTION 'question_version % is approved: its answers and rubric cannot change', vid
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.question_version_id <> NEW.question_version_id THEN
    SELECT version_no INTO ver FROM question_versions WHERE id = OLD.question_version_id;
    IF ver IS NOT NULL AND lms_has_any_approval('question_version', OLD.question_version_id, ver) THEN
      RAISE EXCEPTION 'question_version % is approved: its answers and rubric cannot change', OLD.question_version_id
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER answer_options_approved_frozen
  BEFORE INSERT OR UPDATE OR DELETE ON answer_options
  FOR EACH ROW EXECUTE FUNCTION lms_version_children_approved_frozen();
--> statement-breakpoint
CREATE TRIGGER rubric_criteria_approved_frozen
  BEFORE INSERT OR UPDATE OR DELETE ON rubric_criteria
  FOR EACH ROW EXECUTE FUNCTION lms_version_children_approved_frozen();
--> statement-breakpoint

-- 7. Section content: publishing needs both approvals for that version, and an
--    approved version is frozen (a change is a new version).

CREATE FUNCTION lms_content_item_approval() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND lms_has_any_approval('content_item', OLD.id, OLD.version) THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'content item % is approved and cannot be deleted', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.version = OLD.version AND
       (NEW.section_id, NEW.kind, NEW.title, NEW.body, NEW.media_asset_id, NEW.media_playback_id,
        NEW.transcript, NEW.transcript_is_section_text, NEW.captions_language, NEW.storage_key, NEW.external_url)
       IS DISTINCT FROM
       (OLD.section_id, OLD.kind, OLD.title, OLD.body, OLD.media_asset_id, OLD.media_playback_id,
        OLD.transcript, OLD.transcript_is_section_text, OLD.captions_language, OLD.storage_key, OLD.external_url) THEN
      RAISE EXCEPTION 'content item % version % is approved: create a new version instead', OLD.id, OLD.version
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.status = 'published' AND (
       TG_OP = 'INSERT'
       OR OLD.status IS DISTINCT FROM NEW.status
       OR OLD.version IS DISTINCT FROM NEW.version) THEN
    IF NOT lms_is_approved('content_item', NEW.id, NEW.version, 'moderator') THEN
      RAISE EXCEPTION 'content item % version % is not approved by an assessor and a moderator', NEW.id, NEW.version
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER content_items_approval
  BEFORE INSERT OR UPDATE OR DELETE ON content_items
  FOR EACH ROW EXECUTE FUNCTION lms_content_item_approval();
--> statement-breakpoint

-- 8. Practical briefs: publishing needs both approvals; an approved brief, its
--    criteria (rubric) and its variants are frozen (the title may still change,
--    as for published briefs in 0011).

CREATE FUNCTION lms_brief_approval() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND lms_has_any_approval('practical_brief', OLD.id, 1) AND
     (NEW.module_id, NEW.curriculum_component_ref, NEW.instructions,
      NEW.assessment_criteria, NEW.marking_guide, NEW.mode, NEW.max_attempts)
     IS DISTINCT FROM
     (OLD.module_id, OLD.curriculum_component_ref, OLD.instructions,
      OLD.assessment_criteria, OLD.marking_guide, OLD.mode, OLD.max_attempts) THEN
    RAISE EXCEPTION 'brief % is approved: create a new brief to change it', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    IF NOT lms_is_approved('practical_brief', NEW.id, 1, 'moderator') THEN
      RAISE EXCEPTION 'brief % is not approved by an assessor and a moderator', NEW.id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER practical_briefs_approval
  BEFORE INSERT OR UPDATE ON practical_briefs
  FOR EACH ROW EXECUTE FUNCTION lms_brief_approval();
--> statement-breakpoint
CREATE FUNCTION lms_brief_children_approved_frozen() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  bid uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN bid := OLD.brief_id; ELSE bid := NEW.brief_id; END IF;
  IF lms_has_any_approval('practical_brief', bid, 1)
     OR (TG_OP = 'UPDATE' AND lms_has_any_approval('practical_brief', OLD.brief_id, 1)) THEN
    RAISE EXCEPTION 'brief % is approved or published: its criteria and variants cannot change', bid
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER brief_criteria_approved_frozen
  BEFORE INSERT OR UPDATE OR DELETE ON brief_criteria
  FOR EACH ROW EXECUTE FUNCTION lms_brief_children_approved_frozen();
--> statement-breakpoint
CREATE TRIGGER brief_variants_approved_frozen
  BEFORE INSERT OR UPDATE OR DELETE ON brief_variants
  FOR EACH ROW EXECUTE FUNCTION lms_brief_children_approved_frozen();
