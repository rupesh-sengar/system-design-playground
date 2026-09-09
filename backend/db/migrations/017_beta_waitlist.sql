BEGIN;

CREATE TABLE beta_waitlist_memberships (
  user_id UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  approved_by_user_id UUID,
  access_starts_at TIMESTAMPTZ,
  access_expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT beta_waitlist_memberships_approved_by_user_id_fkey
    FOREIGN KEY (approved_by_user_id)
    REFERENCES app_users(id)
    ON DELETE SET NULL,
  CONSTRAINT beta_waitlist_memberships_revoked_by_user_id_fkey
    FOREIGN KEY (revoked_by_user_id)
    REFERENCES app_users(id)
    ON DELETE SET NULL,
  CONSTRAINT beta_waitlist_memberships_access_period_valid CHECK (
    access_expires_at IS NULL OR (
      access_starts_at IS NOT NULL
      AND access_expires_at > access_starts_at
    )
  ),
  CONSTRAINT beta_waitlist_memberships_approval_state_valid CHECK (
    (
      approved_at IS NULL
      AND approved_by_user_id IS NULL
      AND access_starts_at IS NULL
      AND access_expires_at IS NULL
    )
    OR (
      approved_at IS NOT NULL
      AND access_starts_at IS NOT NULL
    )
  ),
  CONSTRAINT beta_waitlist_memberships_approval_time_valid CHECK (
    approved_at IS NULL OR approved_at >= joined_at
  ),
  CONSTRAINT beta_waitlist_memberships_access_start_valid CHECK (
    access_starts_at IS NULL
    OR approved_at IS NULL
    OR access_starts_at >= approved_at
  ),
  CONSTRAINT beta_waitlist_memberships_revocation_valid CHECK (
    (
      revoked_at IS NULL
      AND revoked_by_user_id IS NULL
    )
    OR (
      revoked_at IS NOT NULL
      AND revoked_at >= joined_at
    )
  )
);

CREATE INDEX idx_beta_waitlist_memberships_access
  ON beta_waitlist_memberships (access_expires_at)
  WHERE approved_at IS NOT NULL AND revoked_at IS NULL;

COMMIT;
