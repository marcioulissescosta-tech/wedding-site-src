CREATE TABLE gift_media (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  alt TEXT NOT NULL CHECK (length(trim(alt)) BETWEEN 1 AND 160),
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 3145728),
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 1200),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 1200),
  state TEXT NOT NULL CHECK (state IN ('STAGED', 'ACTIVE', 'RETIRED', 'PURGING', 'PURGED')),
  created_at INTEGER NOT NULL,
  deleted_at INTEGER,
  UNIQUE(event_id, id)
) STRICT;
CREATE INDEX gift_media_cleanup ON gift_media(state, created_at);

CREATE TABLE gifts (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 1000),
  suggested_cents INTEGER NOT NULL CHECK (suggested_cents BETWEEN 1 AND 9999999999),
  media_id TEXT UNIQUE,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 999999),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  CHECK (deleted_at IS NULL OR (published = 0 AND media_id IS NULL)),
  FOREIGN KEY(event_id, media_id) REFERENCES gift_media(event_id, id)
) STRICT;
CREATE INDEX gifts_catalog ON gifts(published, sort_order, id) WHERE deleted_at IS NULL;
CREATE INDEX gifts_event ON gifts(event_id);

CREATE TRIGGER gifts_attach_media AFTER UPDATE OF media_id ON gifts WHEN NEW.media_id IS NOT OLD.media_id BEGIN
  SELECT RAISE(ABORT, 'gift_media_not_staged') WHERE NEW.media_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM gift_media WHERE id = NEW.media_id AND state = 'STAGED'
  );
  UPDATE gift_media SET state = 'RETIRED' WHERE id = OLD.media_id;
  UPDATE gift_media SET state = 'ACTIVE' WHERE id = NEW.media_id;
END;

-- A future GiftMessage can reference this id without changing declaration semantics.
CREATE TABLE gift_contributions (
  id TEXT PRIMARY KEY NOT NULL,
  gift_id TEXT NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  invitation_id TEXT,
  guest_id TEXT,
  sender_name TEXT NOT NULL CHECK (length(trim(sender_name)) BETWEEN 1 AND 120),
  declared_at INTEGER NOT NULL,
  declaration_status TEXT NOT NULL DEFAULT 'DECLARED' CHECK (declaration_status = 'DECLARED'),
  CHECK ((invitation_id IS NULL AND guest_id IS NULL) OR (invitation_id IS NOT NULL AND guest_id IS NOT NULL)),
  FOREIGN KEY(invitation_id, guest_id) REFERENCES guests(invitation_id, id) ON DELETE CASCADE
) STRICT;
CREATE INDEX gift_contribution_gift ON gift_contributions(gift_id, declared_at DESC, id);
CREATE INDEX gift_contribution_guest ON gift_contributions(invitation_id, guest_id);
CREATE INDEX gift_contribution_order ON gift_contributions(declared_at DESC, id);

CREATE TABLE gift_pix (
  event_id TEXT PRIMARY KEY NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  key_uuid TEXT NOT NULL CHECK (length(key_uuid) = 36),
  receiver TEXT NOT NULL CHECK (length(receiver) BETWEEN 1 AND 25),
  city TEXT NOT NULL CHECK (length(city) BETWEEN 1 AND 15),
  published INTEGER NOT NULL CHECK (published IN (0, 1)),
  test_only INTEGER NOT NULL CHECK (test_only IN (0, 1)),
  version INTEGER NOT NULL CHECK (version > 0),
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE gift_pix_proposals (
  event_id TEXT PRIMARY KEY NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  id TEXT NOT NULL UNIQUE,
  base_version INTEGER NOT NULL CHECK (base_version >= 0),
  key_hash TEXT NOT NULL CHECK (length(key_hash) = 64),
  receiver TEXT NOT NULL CHECK (length(receiver) BETWEEN 1 AND 25),
  city TEXT NOT NULL CHECK (length(city) BETWEEN 1 AND 15),
  published INTEGER NOT NULL CHECK (published IN (0, 1)),
  proposer TEXT NOT NULL CHECK (length(proposer) = 64),
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE gift_audit (
  id INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  actor_ref TEXT NOT NULL CHECK (length(actor_ref) = 64),
  action TEXT NOT NULL CHECK (action IN ('GIFT_CREATE','GIFT_UPDATE','GIFT_PUBLISH','GIFT_UNPUBLISH','GIFT_ARCHIVE',
    'IMAGE_ATTACH','IMAGE_REMOVE','IMAGE_PURGE','PIX_PROPOSE','PIX_APPROVE')),
  target_id TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS', 'REJECTED', 'FAILED'))
) STRICT;
CREATE INDEX gift_audit_order ON gift_audit(occurred_at DESC, id DESC);
CREATE INDEX gift_audit_event ON gift_audit(event_id);

CREATE TABLE gift_local_limits (
  scope TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  hits INTEGER NOT NULL CHECK (hits > 0)
) STRICT;
