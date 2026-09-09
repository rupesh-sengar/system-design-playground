BEGIN;

ALTER TABLE beta_waitlist_memberships
  ADD COLUMN IF NOT EXISTS revoked_by_user_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'beta_waitlist_memberships_revoked_by_user_id_fkey'
      AND conrelid = 'beta_waitlist_memberships'::regclass
  ) THEN
    ALTER TABLE beta_waitlist_memberships
      ADD CONSTRAINT beta_waitlist_memberships_revoked_by_user_id_fkey
      FOREIGN KEY (revoked_by_user_id)
      REFERENCES app_users(id)
      ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE beta_waitlist_memberships
  DROP CONSTRAINT IF EXISTS beta_waitlist_memberships_revocation_valid;

ALTER TABLE beta_waitlist_memberships
  ADD CONSTRAINT beta_waitlist_memberships_revocation_valid CHECK (
    (
      revoked_at IS NULL
      AND revoked_by_user_id IS NULL
    )
    OR (
      revoked_at IS NOT NULL
      AND revoked_at >= joined_at
    )
  );

COMMIT;
