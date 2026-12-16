CREATE TABLE event_games_configuration (
  event_id TEXT PRIMARY KEY NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  published_json TEXT NOT NULL CHECK (json_valid(published_json) AND json_type(published_json) = 'array'),
  version INTEGER NOT NULL CHECK (version >= 1),
  published_at INTEGER NOT NULL,
  actor_ref TEXT NOT NULL CHECK (length(actor_ref) = 64)
) STRICT;
