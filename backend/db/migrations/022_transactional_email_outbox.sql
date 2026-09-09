BEGIN;

-- Events and their domain changes commit together. SMTP is handled outside the
-- request transaction; there is no historical backfill or automatic approval.
CREATE TABLE email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('beta.requested', 'beta.approved', 'beta.revoked', 'issue.reported')),
  audience TEXT NOT NULL CHECK (audience IN ('user', 'admin')),
  user_id UUID REFERENCES app_users(id) ON DELETE CASCADE,
  issue_report_id UUID REFERENCES issue_reports(id) ON DELETE CASCADE,
  recipient_email TEXT,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_at TIMESTAMPTZ,
  lease_token UUID,
  sent_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_email_outbox_pending ON email_outbox (available_at, created_at)
  WHERE status IN ('pending', 'processing');
CREATE INDEX idx_email_outbox_user ON email_outbox (user_id);
CREATE INDEX idx_email_outbox_issue ON email_outbox (issue_report_id);

CREATE FUNCTION enqueue_beta_email() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  event_kind TEXT;
  event_time TIMESTAMPTZ;
  contact_email TEXT;
  contact_name TEXT;
  event_payload JSONB;
  key_prefix TEXT;
  is_reapplication BOOLEAN := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Normal joins are pending. Do not send a request receipt for imported grants.
    IF NEW.approved_at IS NOT NULL OR NEW.revoked_at IS NOT NULL THEN RETURN NEW; END IF;
    event_kind := 'beta.requested';
    event_time := NEW.joined_at;
  ELSIF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL AND NEW.approved_at IS NULL THEN
    event_kind := 'beta.requested';
    event_time := NEW.joined_at;
    is_reapplication := true;
  ELSIF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
    event_kind := 'beta.revoked';
    event_time := NEW.revoked_at;
  ELSIF OLD.approved_at IS NULL AND NEW.approved_at IS NOT NULL AND NEW.revoked_at IS NULL THEN
    event_kind := 'beta.approved';
    event_time := NEW.approved_at;
  ELSE
    RETURN NEW; -- Edits and repeated approve/revoke requests are not new events.
  END IF;

  SELECT email, display_name INTO contact_email, contact_name FROM app_users WHERE id = NEW.user_id;
  event_payload := jsonb_build_object(
    'email', contact_email, 'name', contact_name, 'joinedAt', NEW.joined_at,
    'approvedAt', NEW.approved_at, 'revokedAt', NEW.revoked_at,
    'accessExpiresAt', NEW.access_expires_at, 'reapplication', is_reapplication,
    'role', NEW.applicant_role, 'experienceLevel', NEW.experience_level, 'primaryGoal', NEW.primary_goal
  );
  key_prefix := event_kind || ':' || NEW.user_id::text || ':' || extract(epoch FROM event_time)::text;

  INSERT INTO email_outbox (event_key, kind, audience, user_id, recipient_email, payload)
    VALUES (key_prefix || ':user', event_kind, 'user', NEW.user_id, contact_email, event_payload)
    ON CONFLICT (event_key) DO NOTHING;
  IF event_kind = 'beta.requested' THEN
    INSERT INTO email_outbox (event_key, kind, audience, user_id, payload)
      VALUES (key_prefix || ':admin', event_kind, 'admin', NEW.user_id, event_payload)
      ON CONFLICT (event_key) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER beta_email_outbox
  AFTER INSERT OR UPDATE ON beta_waitlist_memberships
  FOR EACH ROW EXECUTE FUNCTION enqueue_beta_email();

CREATE FUNCTION enqueue_issue_report_email() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  -- The public form never controls the destination. Contact details are Reply-To
  -- only, not authenticated identity. Do not copy raw browser context into mail.
  INSERT INTO email_outbox (event_key, kind, audience, issue_report_id, payload)
    VALUES ('issue.reported:' || NEW.id::text, 'issue.reported', 'admin', NEW.id,
      jsonb_build_object('reportId', NEW.id, 'category', NEW.category,
        'title', NEW.title, 'description', NEW.description, 'pagePath', NEW.page_path,
        'reporterEmail', NEW.reporter_email, 'reporterName', NEW.reporter_name))
    ON CONFLICT (event_key) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER issue_report_email_outbox
  AFTER INSERT ON issue_reports
  FOR EACH ROW EXECUTE FUNCTION enqueue_issue_report_email();

COMMIT;
