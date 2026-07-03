BEGIN;

CREATE TABLE analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_event_id TEXT NOT NULL,
  anonymous_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  route_path TEXT,
  environment TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  properties JSONB NOT NULL DEFAULT '{}'::jsonb,
  browser_context JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT analytics_events_client_event_id_not_blank
    CHECK (btrim(client_event_id) <> ''),
  CONSTRAINT analytics_events_anonymous_id_not_blank
    CHECK (btrim(anonymous_id) <> ''),
  CONSTRAINT analytics_events_session_id_not_blank
    CHECK (btrim(session_id) <> ''),
  CONSTRAINT analytics_events_event_name_format
    CHECK (event_name ~ '^[a-z][a-z0-9_]{1,80}$'),
  CONSTRAINT analytics_events_environment_not_blank
    CHECK (btrim(environment) <> ''),
  CONSTRAINT analytics_events_route_path_not_blank
    CHECK (route_path IS NULL OR btrim(route_path) <> '')
);

CREATE UNIQUE INDEX idx_analytics_events_anonymous_client_event
  ON analytics_events (anonymous_id, client_event_id);

CREATE INDEX idx_analytics_events_name_received_at
  ON analytics_events (event_name, received_at DESC);

CREATE INDEX idx_analytics_events_session_received_at
  ON analytics_events (session_id, received_at DESC);

CREATE INDEX idx_analytics_events_route_received_at
  ON analytics_events (route_path, received_at DESC)
  WHERE route_path IS NOT NULL;

COMMIT;
