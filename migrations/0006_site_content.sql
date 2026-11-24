CREATE TABLE site_content (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('home','story','event','lodging','faq')),
  draft_json TEXT CHECK (draft_json IS NULL OR (json_valid(draft_json) AND json_type(draft_json) = 'object')),
  public_json TEXT CHECK (public_json IS NULL OR (json_valid(public_json) AND json_type(public_json) = 'object')),
  approved_by TEXT CHECK (approved_by IS NULL OR length(approved_by) = 64),
  approved_at INTEGER,
  public_revision INTEGER,
  event_fingerprint TEXT CHECK (event_fingerprint IS NULL OR (section = 'event' AND public_json IS NOT NULL AND length(event_fingerprint) = 64)),
  removed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  PRIMARY KEY(event_id, section),
  CHECK ((public_json IS NULL) = (approved_by IS NULL) AND (public_json IS NULL) = (approved_at IS NULL)
    AND (public_json IS NULL) = (public_revision IS NULL)),
  CHECK (public_revision IS NULL OR public_revision BETWEEN 1 AND version),
  CHECK (removed_at IS NULL OR (draft_json IS NULL AND public_json IS NULL))
) STRICT;

CREATE TABLE site_content_selection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE site_content_audit (
  id INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  section TEXT CHECK (section IS NULL OR section IN ('home','story','event','lodging','faq')),
  action TEXT NOT NULL CHECK (action IN ('SAVE','PUBLISH','UNPUBLISH','REMOVE','SELECT')),
  actor_ref TEXT NOT NULL CHECK (length(actor_ref) = 64),
  requested_version INTEGER NOT NULL CHECK (requested_version >= 0),
  occurred_at INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS','REJECTED','FAILED')),
  CHECK ((section IS NULL) = (action = 'SELECT'))
) STRICT;
CREATE INDEX site_content_audit_event ON site_content_audit(event_id, id DESC);
