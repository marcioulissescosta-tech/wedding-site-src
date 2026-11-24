CREATE TABLE gallery_settings (
  event_id TEXT PRIMARY KEY NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  layout TEXT NOT NULL DEFAULT 'GRID' CHECK (layout IN ('GRID', 'MOSAIC', 'CAROUSEL')),
  display_labels INTEGER NOT NULL DEFAULT 1 CHECK (display_labels IN (0, 1)),
  updated_at INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0)
) STRICT;

CREATE TABLE gallery_albums (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  description TEXT NOT NULL CHECK (length(description) <= 800),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 999999),
  visibility INTEGER NOT NULL DEFAULT 0 CHECK (visibility BETWEEN 0 AND 2),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  UNIQUE(event_id, id),
  CHECK (deleted_at IS NULL OR published = 0)
) STRICT;
CREATE INDEX gallery_album_order ON gallery_albums(event_id, sort_order, id) WHERE deleted_at IS NULL;

CREATE TABLE gallery_media (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE CHECK (object_key = 'gallery/' || id || '.png'),
  mime_type TEXT NOT NULL DEFAULT 'image/png' CHECK (mime_type = 'image/png'),
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 4194304),
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 1600),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 1600),
  state TEXT NOT NULL DEFAULT 'STAGED' CHECK (state IN ('STAGED','ACTIVE','RETIRED','PURGING','PURGED')),
  created_at INTEGER NOT NULL, deleted_at INTEGER,
  CHECK (width <= height * 8 AND height <= width * 8),
  UNIQUE(event_id, id)
) STRICT;
CREATE INDEX gallery_media_cleanup ON gallery_media(state, created_at);
CREATE INDEX gallery_media_event ON gallery_media(event_id);

CREATE TABLE gallery_items (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  album_id TEXT NOT NULL,
  media_id TEXT UNIQUE CHECK (media_id IS NULL OR deleted_at IS NULL),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  label TEXT NOT NULL CHECK (length(label) <= 120),
  caption TEXT NOT NULL CHECK (length(caption) <= 500),
  alt TEXT NOT NULL CHECK (length(trim(alt)) BETWEEN 1 AND 160),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 999999),
  visibility INTEGER NOT NULL DEFAULT 0 CHECK (visibility BETWEEN 0 AND 2),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  FOREIGN KEY(event_id, album_id) REFERENCES gallery_albums(event_id, id) ON DELETE CASCADE,
  FOREIGN KEY(event_id, media_id) REFERENCES gallery_media(event_id, id),
  CHECK (published = 0 OR (media_id IS NOT NULL AND deleted_at IS NULL))
) STRICT;
CREATE INDEX gallery_item_order ON gallery_items(album_id, sort_order, id) WHERE deleted_at IS NULL;

CREATE TRIGGER gallery_item_insert_media BEFORE INSERT ON gallery_items WHEN NEW.media_id IS NOT NULL BEGIN
  SELECT RAISE(ABORT, 'gallery_stage_required');
END;

CREATE TRIGGER gallery_item_attach AFTER UPDATE OF media_id ON gallery_items WHEN NEW.media_id IS NOT OLD.media_id BEGIN
  SELECT RAISE(ABORT, 'gallery_media_not_staged') WHERE NEW.media_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM gallery_media WHERE id = NEW.media_id AND event_id = NEW.event_id AND state = 'STAGED'
  );
  UPDATE gallery_media SET state = 'RETIRED' WHERE id = OLD.media_id;
  UPDATE gallery_media SET state = 'ACTIVE' WHERE id = NEW.media_id;
END;

CREATE TRIGGER gallery_album_archive AFTER UPDATE OF deleted_at ON gallery_albums
WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL BEGIN
  UPDATE gallery_items SET published = 0, deleted_at = NEW.deleted_at, updated_at = NEW.updated_at, media_id = NULL, version = version + 1
    WHERE album_id = NEW.id AND deleted_at IS NULL;
END;

CREATE TABLE gallery_audit (
  id INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('ALBUM_CREATE','ALBUM_EDIT','ALBUM_VISIBILITY','ALBUM_PUBLISH','ALBUM_HIDE','ALBUM_ARCHIVE','ALBUM_MOVE',
    'ITEM_CREATE','ITEM_EDIT','ITEM_VISIBILITY','ITEM_PUBLISH','ITEM_HIDE','ITEM_ARCHIVE','ITEM_MOVE','MEDIA_ATTACH','MEDIA_REMOVE','MEDIA_PURGE','SETTINGS')),
  target_id TEXT NOT NULL,
  actor_ref TEXT NOT NULL CHECK (length(actor_ref) = 64),
  occurred_at INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS','REJECTED','FAILED'))
) STRICT;
CREATE INDEX gallery_audit_order ON gallery_audit(occurred_at DESC, id DESC);
CREATE INDEX gallery_audit_event ON gallery_audit(event_id);
