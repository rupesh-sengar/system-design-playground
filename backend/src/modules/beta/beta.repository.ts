import type { QueryResultRow } from "pg";
import type { PostgresDatabase } from "../../database/postgres.js";
import type {
  BetaWaitlistExperienceLevel,
  BetaWaitlistPrimaryGoal,
  BetaWaitlistRole,
} from "./contracts.js";

type IsoDateValue = Date | string | null;

export type BetaWaitlistMembershipStatus =
  | "active"
  | "expired"
  | "pending"
  | "revoked";

export interface BetaWaitlistMembership {
  accessExpiresAt: string | null;
  accessStartsAt: string | null;
  approvedAt: string | null;
  experienceLevel: BetaWaitlistExperienceLevel | null;
  joinedAt: string;
  primaryGoal: BetaWaitlistPrimaryGoal | null;
  revokedAt: string | null;
  role: BetaWaitlistRole | null;
  status: BetaWaitlistMembershipStatus;
}

type BetaWaitlistMembershipRow = QueryResultRow & {
  access_expires_at: IsoDateValue;
  access_starts_at: IsoDateValue;
  applicant_role: BetaWaitlistRole | null;
  approved_at: IsoDateValue;
  experience_level: BetaWaitlistExperienceLevel | null;
  joined_at: IsoDateValue;
  primary_goal: BetaWaitlistPrimaryGoal | null;
  revoked_at: IsoDateValue;
};

const toIsoString = (value: IsoDateValue): string => {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "string") {
    return new Date(value).toISOString();
  }

  throw new Error("Expected timestamp value.");
};

const toNullableIsoString = (value: IsoDateValue): string | null =>
  value === null ? null : toIsoString(value);

const resolveMembershipStatus = (input: {
  accessExpiresAt: string | null;
  accessStartsAt: string | null;
  approvedAt: string | null;
  revokedAt: string | null;
}): BetaWaitlistMembershipStatus => {
  if (input.revokedAt) {
    return "revoked";
  }

  if (!input.approvedAt || !input.accessStartsAt) {
    return "pending";
  }

  if (
    input.accessExpiresAt &&
    new Date(input.accessExpiresAt).getTime() <= Date.now()
  ) {
    return "expired";
  }

  return "active";
};

const mapMembership = (
  row: BetaWaitlistMembershipRow,
): BetaWaitlistMembership => {
  const membership = {
    accessExpiresAt: toNullableIsoString(row.access_expires_at),
    accessStartsAt: toNullableIsoString(row.access_starts_at),
    approvedAt: toNullableIsoString(row.approved_at),
    experienceLevel: row.experience_level,
    joinedAt: toIsoString(row.joined_at),
    primaryGoal: row.primary_goal,
    revokedAt: toNullableIsoString(row.revoked_at),
    role: row.applicant_role,
  };

  return {
    ...membership,
    status: resolveMembershipStatus(membership),
  };
};

// Read-only compatibility for previously granted complimentary access.
export class BetaWaitlistRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async findByUserId(
    userId: string,
  ): Promise<BetaWaitlistMembership | null> {
    const result = await this.database.query<BetaWaitlistMembershipRow>(
      `
        select
          joined_at,
          approved_at,
          access_starts_at,
          access_expires_at,
          revoked_at,
          applicant_role,
          experience_level,
          primary_goal
        from beta_waitlist_memberships
        where user_id = $1
      `,
      [userId],
    );

    return result.rows[0] ? mapMembership(result.rows[0]) : null;
  }
}
