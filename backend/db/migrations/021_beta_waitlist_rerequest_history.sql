BEGIN;

CREATE TABLE beta_waitlist_membership_history (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL,
  approved_at TIMESTAMPTZ,
  approved_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  access_starts_at TIMESTAMPTZ,
  access_expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ NOT NULL,
  revoked_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  applicant_role TEXT,
  experience_level TEXT,
  primary_goal TEXT,
  archived_reason TEXT NOT NULL DEFAULT 'reapplied',
  archived_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT beta_waitlist_membership_history_reason_valid CHECK (
    archived_reason IN ('reapplied')
  ),
  CONSTRAINT beta_waitlist_membership_history_application_details_valid CHECK (
    (
      applicant_role IS NULL
      AND experience_level IS NULL
      AND primary_goal IS NULL
    )
    OR (
      applicant_role IS NOT NULL
      AND experience_level IS NOT NULL
      AND primary_goal IS NOT NULL
      AND applicant_role IN (
        'software_engineer',
        'engineering_manager',
        'student',
        'product_manager',
        'other'
      )
      AND experience_level IN (
        'learning',
        'junior',
        'mid',
        'senior',
        'staff_plus'
      )
      AND primary_goal IN (
        'interview_preparation',
        'skill_development',
        'architecture_practice',
        'team_training',
        'other'
      )
    )
  )
);

CREATE INDEX idx_beta_waitlist_membership_history_user
  ON beta_waitlist_membership_history (user_id, archived_at DESC);

COMMIT;
