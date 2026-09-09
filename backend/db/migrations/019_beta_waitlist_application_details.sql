BEGIN;

ALTER TABLE beta_waitlist_memberships
  ADD COLUMN applicant_role TEXT,
  ADD COLUMN experience_level TEXT,
  ADD COLUMN primary_goal TEXT;

ALTER TABLE beta_waitlist_memberships
  ADD CONSTRAINT beta_waitlist_memberships_application_details_valid CHECK (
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
  );

COMMIT;
