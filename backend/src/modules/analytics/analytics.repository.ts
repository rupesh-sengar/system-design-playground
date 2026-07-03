import type { QueryResultRow } from "pg";
import type { PostgresDatabase, SqlClient } from "../../database/postgres.js";
import type { AnalyticsEventInput } from "./contracts.js";

interface AnalyticsEventInsertInput extends AnalyticsEventInput {
  browserContext: Record<string, unknown>;
}

type AnalyticsInsertRow = QueryResultRow & {
  inserted: string;
};

export class AnalyticsEventRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async createMany(events: AnalyticsEventInsertInput[]): Promise<number> {
    if (events.length === 0) {
      return 0;
    }

    return this.database.withTransaction(async (client) => {
      let insertedCount = 0;

      for (const event of events) {
        insertedCount += await this.createOne(client, event);
      }

      return insertedCount;
    });
  }

  private async createOne(
    client: SqlClient,
    event: AnalyticsEventInsertInput,
  ): Promise<number> {
    const result = await client.query<AnalyticsInsertRow>(
      `
        insert into analytics_events (
          client_event_id,
          anonymous_id,
          session_id,
          event_name,
          route_path,
          environment,
          occurred_at,
          properties,
          browser_context
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        on conflict (anonymous_id, client_event_id) do nothing
        returning 1::text as inserted
      `,
      [
        event.clientEventId,
        event.anonymousId,
        event.sessionId,
        event.eventName,
        event.routePath ?? null,
        event.environment,
        event.occurredAt,
        event.properties,
        event.browserContext,
      ],
    );

    return result.rows.length;
  }
}
