BEGIN;

ALTER TABLE beta_waitlist_memberships
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by_user_id UUID;

ALTER TABLE beta_waitlist_memberships
  ALTER COLUMN access_starts_at DROP DEFAULT,
  ALTER COLUMN access_starts_at DROP NOT NULL;

UPDATE beta_waitlist_memberships
SET
  approved_by_user_id = NULL,
  access_starts_at = NULL,
  access_expires_at = NULL,
  updated_at = now()
WHERE approved_at IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'beta_waitlist_memberships_approved_by_user_id_fkey'
      AND conrelid = 'beta_waitlist_memberships'::regclass
  ) THEN
    ALTER TABLE beta_waitlist_memberships
      ADD CONSTRAINT beta_waitlist_memberships_approved_by_user_id_fkey
      FOREIGN KEY (approved_by_user_id)
      REFERENCES app_users(id)
      ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE beta_waitlist_memberships
  DROP CONSTRAINT IF EXISTS beta_waitlist_memberships_access_period_valid,
  DROP CONSTRAINT IF EXISTS beta_waitlist_memberships_approval_state_valid,
  DROP CONSTRAINT IF EXISTS beta_waitlist_memberships_approval_time_valid,
  DROP CONSTRAINT IF EXISTS beta_waitlist_memberships_access_start_valid;

ALTER TABLE beta_waitlist_memberships
  ADD CONSTRAINT beta_waitlist_memberships_access_period_valid CHECK (
    access_expires_at IS NULL OR (
      access_starts_at IS NOT NULL
      AND access_expires_at > access_starts_at
    )
  ),
  ADD CONSTRAINT beta_waitlist_memberships_approval_state_valid CHECK (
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
  ADD CONSTRAINT beta_waitlist_memberships_approval_time_valid CHECK (
    approved_at IS NULL OR approved_at >= joined_at
  ),
  ADD CONSTRAINT beta_waitlist_memberships_access_start_valid CHECK (
    access_starts_at IS NULL
    OR approved_at IS NULL
    OR access_starts_at >= approved_at
  );

DROP INDEX IF EXISTS idx_beta_waitlist_memberships_access;

CREATE INDEX idx_beta_waitlist_memberships_access
  ON beta_waitlist_memberships (access_expires_at)
  WHERE approved_at IS NOT NULL AND revoked_at IS NULL;

COMMIT;
