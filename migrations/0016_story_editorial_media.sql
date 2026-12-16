CREATE TABLE site_story_media (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 1600),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 1600),
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 4194304),
  state TEXT NOT NULL DEFAULT 'STAGED' CHECK (state IN ('STAGED','READY','PURGING')),
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX site_story_media_event ON site_story_media(event_id, created_at);
