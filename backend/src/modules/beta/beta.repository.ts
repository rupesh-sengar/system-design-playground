import type { QueryResultRow } from "pg";
import type { PostgresDatabase } from "../../database/postgres.js";
import type {
  BetaWaitlistExperienceLevel,
  BetaWaitlistPrimaryGoal,
  BetaWaitlistRole,
  JoinBetaWaitlistInput,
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

export interface JoinBetaWaitlistResult {
  created: boolean;
  membership: BetaWaitlistMembership;
}

export interface BetaWaitlistAdminApplication {
  membership: BetaWaitlistMembership;
  user: {
    displayName: string | null;
    email: string | null;
    id: string;
    username: string | null;
  };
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

type BetaWaitlistAdminApplicationRow = BetaWaitlistMembershipRow & {
  display_name: string | null;
  email: string | null;
  user_id: string;
  username: string | null;
};

type RevokedBetaWaitlistMembershipRow = BetaWaitlistMembershipRow & {
  approved_by_user_id: string | null;
  revoked_by_user_id: string | null;
  user_id: string;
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

  async listAdminApplications(): Promise<BetaWaitlistAdminApplication[]> {
    const result =
      await this.database.query<BetaWaitlistAdminApplicationRow>(
        `
          select
            membership.user_id,
            app_user.email,
            app_user.display_name,
            app_user.username,
            membership.joined_at,
            membership.approved_at,
            membership.access_starts_at,
            membership.access_expires_at,
            membership.revoked_at,
            membership.applicant_role,
            membership.experience_level,
            membership.primary_goal
          from beta_waitlist_memberships membership
          inner join app_users app_user on app_user.id = membership.user_id
          where membership.revoked_at is null
            and (
              membership.approved_at is null
              or (
                membership.access_starts_at <= now()
                and (
                  membership.access_expires_at is null
                  or membership.access_expires_at > now()
                )
              )
            )
          order by
            case when membership.approved_at is null then 0 else 1 end,
            membership.joined_at asc
          limit 200
        `,
      );

    return result.rows.map((row) => ({
      membership: mapMembership(row),
      user: {
        displayName: row.display_name,
        email: row.email,
        id: row.user_id,
        username: row.username,
      },
    }));
  }

  async join(
    userId: string,
    input: JoinBetaWaitlistInput,
  ): Promise<JoinBetaWaitlistResult> {
    const result = await this.database.query<BetaWaitlistMembershipRow>(
      `
        insert into beta_waitlist_memberships (
          user_id,
          applicant_role,
          experience_level,
          primary_goal
        )
        values (
          $1,
          $2,
          $3,
          $4
        )
        on conflict (user_id)
        do nothing
        returning
          joined_at,
          approved_at,
          access_starts_at,
          access_expires_at,
          revoked_at,
          applicant_role,
          experience_level,
          primary_goal
      `,
      [userId, input.role, input.experienceLevel, input.primaryGoal],
    );
    const insertedRow = result.rows[0];

    if (insertedRow) {
      return {
        created: true,
        membership: mapMembership(insertedRow),
      };
    }

    const reappliedMembership = await this.database.withTransaction(
      async (client) => {
        const revokedResult =
          await client.query<RevokedBetaWaitlistMembershipRow>(
            `
              select
                user_id,
                joined_at,
                approved_at,
                approved_by_user_id,
                access_starts_at,
                access_expires_at,
                revoked_at,
                revoked_by_user_id,
                applicant_role,
                experience_level,
                primary_goal
              from beta_waitlist_memberships
              where user_id = $1
                and revoked_at is not null
              for update
            `,
            [userId],
          );
        const revokedMembership = revokedResult.rows[0];

        if (!revokedMembership) {
          return null;
        }

        await client.query(
          `
            insert into beta_waitlist_membership_history (
              user_id,
              joined_at,
              approved_at,
              approved_by_user_id,
              access_starts_at,
              access_expires_at,
              revoked_at,
              revoked_by_user_id,
              applicant_role,
              experience_level,
              primary_goal,
              archived_reason
            )
            values (
              $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'reapplied'
            )
          `,
          [
            revokedMembership.user_id,
            revokedMembership.joined_at,
            revokedMembership.approved_at,
            revokedMembership.approved_by_user_id,
            revokedMembership.access_starts_at,
            revokedMembership.access_expires_at,
            revokedMembership.revoked_at,
            revokedMembership.revoked_by_user_id,
            revokedMembership.applicant_role,
            revokedMembership.experience_level,
            revokedMembership.primary_goal,
          ],
        );

        const reapplyResult =
          await client.query<BetaWaitlistMembershipRow>(
            `
              update beta_waitlist_memberships
              set
                joined_at = now(),
                approved_at = null,
                approved_by_user_id = null,
                access_starts_at = null,
                access_expires_at = null,
                revoked_at = null,
                revoked_by_user_id = null,
                applicant_role = $2,
                experience_level = $3,
                primary_goal = $4,
                updated_at = now()
              where user_id = $1
              returning
                joined_at,
                approved_at,
                access_starts_at,
                access_expires_at,
                revoked_at,
                applicant_role,
                experience_level,
                primary_goal
            `,
            [userId, input.role, input.experienceLevel, input.primaryGoal],
          );

        return reapplyResult.rows[0]
          ? mapMembership(reapplyResult.rows[0])
          : null;
      },
    );

    if (reappliedMembership) {
      return {
        created: true,
        membership: reappliedMembership,
      };
    }

    const pendingUpdateResult =
      await this.database.query<BetaWaitlistMembershipRow>(
        `
          update beta_waitlist_memberships
          set
            applicant_role = $2,
            experience_level = $3,
            primary_goal = $4,
            updated_at = now()
          where user_id = $1
            and approved_at is null
            and revoked_at is null
          returning
            joined_at,
            approved_at,
            access_starts_at,
            access_expires_at,
            revoked_at,
            applicant_role,
            experience_level,
            primary_goal
        `,
        [userId, input.role, input.experienceLevel, input.primaryGoal],
      );
    const updatedMembership = pendingUpdateResult.rows[0];

    if (updatedMembership) {
      return {
        created: false,
        membership: mapMembership(updatedMembership),
      };
    }

    const existingMembership = await this.findByUserId(userId);

    if (!existingMembership) {
      throw new Error("Beta waitlist join returned no row.");
    }

    return {
      created: false,
      membership: existingMembership,
    };
  }

  async approve(input: {
    approvedByUserId: string;
    plusAccessDays: number | null;
    userId: string;
  }): Promise<BetaWaitlistMembership | null> {
    const result = await this.database.query<BetaWaitlistMembershipRow>(
      `
        update beta_waitlist_memberships
        set
          approved_at = now(),
          approved_by_user_id = $2,
          access_starts_at = now(),
          access_expires_at = now() + ($3::integer * interval '1 day'),
          updated_at = now()
        where user_id = $1
          and approved_at is null
          and revoked_at is null
        returning
          joined_at,
          approved_at,
          access_starts_at,
          access_expires_at,
          revoked_at,
          applicant_role,
          experience_level,
          primary_goal
      `,
      [input.userId, input.approvedByUserId, input.plusAccessDays],
    );
    const approvedRow = result.rows[0];

    if (approvedRow) {
      return mapMembership(approvedRow);
    }

    return this.findByUserId(input.userId);
  }

  async revoke(input: {
    revokedByUserId: string;
    userId: string;
  }): Promise<BetaWaitlistMembership | null> {
    const result = await this.database.query<BetaWaitlistMembershipRow>(
      `
        update beta_waitlist_memberships
        set
          revoked_at = now(),
          revoked_by_user_id = $2,
          updated_at = now()
        where user_id = $1
          and approved_at is not null
          and revoked_at is null
        returning
          joined_at,
          approved_at,
          access_starts_at,
          access_expires_at,
          revoked_at,
          applicant_role,
          experience_level,
          primary_goal
      `,
      [input.userId, input.revokedByUserId],
    );
    const revokedRow = result.rows[0];

    if (revokedRow) {
      return mapMembership(revokedRow);
    }

    return this.findByUserId(input.userId);
  }
}
