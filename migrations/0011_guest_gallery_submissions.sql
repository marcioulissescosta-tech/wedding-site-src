ALTER TABLE gallery_albums ADD COLUMN system_kind TEXT CHECK (system_kind IS NULL OR system_kind = 'guest_uploads');
CREATE UNIQUE INDEX gallery_guest_album ON gallery_albums(event_id) WHERE system_kind = 'guest_uploads';

CREATE TRIGGER gallery_guest_album_guard BEFORE UPDATE ON gallery_albums
WHEN OLD.system_kind = 'guest_uploads' AND (
  NEW.system_kind IS NOT OLD.system_kind OR NEW.title <> 'Fotos Enviadas' OR NEW.deleted_at IS NOT NULL
  OR NEW.event_id <> OLD.event_id OR NEW.visibility > 1 OR (NEW.published = 1 AND NEW.visibility <> 1)
) BEGIN
  SELECT RAISE(ABORT, 'guest_album_protected');
END;

CREATE TABLE guest_photo_batches (
  id TEXT PRIMARY KEY NOT NULL,
  invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  operations TEXT NOT NULL CHECK (json_valid(operations) AND json_type(operations) = 'array' AND json_array_length(operations) BETWEEN 1 AND 10),
  consent_version TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  UNIQUE(invitation_id, id)
) STRICT;
CREATE INDEX guest_photo_batch_expiry ON guest_photo_batches(expires_at);

CREATE TABLE guest_photo_limits (
  scope TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  operation TEXT,
  leased_until INTEGER NOT NULL
) STRICT;

CREATE TABLE guest_photo_submissions (
  id TEXT PRIMARY KEY NOT NULL REFERENCES gallery_items(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  album_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  receipt_hash TEXT NOT NULL UNIQUE CHECK (length(receipt_hash) = 64),
  consent_version TEXT NOT NULL,
  consent_at INTEGER NOT NULL,
  source_bytes INTEGER NOT NULL CHECK (source_bytes BETWEEN 1 AND 15000000),
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('PENDING_REVIEW','APPROVED','REJECTED','UNPUBLISHED','WITHDRAWN','DELETED')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(invitation_id, batch_id, operation_id),
  FOREIGN KEY(event_id, album_id) REFERENCES gallery_albums(event_id,id),
  FOREIGN KEY(event_id, media_id) REFERENCES gallery_media(event_id,id)
) STRICT;
CREATE INDEX guest_photo_review ON guest_photo_submissions(event_id,status,created_at DESC,id);

CREATE TRIGGER guest_photo_submission_guard BEFORE INSERT ON guest_photo_submissions BEGIN
  SELECT RAISE(ABORT, 'guest_photo_quota') WHERE
    (SELECT count(*) FROM guest_photo_submissions WHERE invitation_id = NEW.invitation_id) >= 50;
  SELECT RAISE(ABORT, 'guest_photo_scope') WHERE NEW.status <> 'PENDING_REVIEW' OR NOT EXISTS (
    SELECT 1 FROM invitations i JOIN gallery_items p ON p.id = NEW.id
    JOIN gallery_albums a ON a.id = p.album_id
    WHERE i.id = NEW.invitation_id AND i.event_id = NEW.event_id AND p.event_id = NEW.event_id
      AND p.media_id = NEW.media_id AND p.album_id = NEW.album_id AND a.system_kind = 'guest_uploads'
      AND p.published = 0 AND p.visibility = 0
  );
END;

CREATE TRIGGER guest_photo_apply_status AFTER UPDATE OF status ON guest_photo_submissions WHEN NEW.status <> OLD.status BEGIN
  UPDATE gallery_items SET
    published = (NEW.status = 'APPROVED'),
    visibility = (NEW.status = 'APPROVED'),
    deleted_at = CASE WHEN NEW.status = 'DELETED' THEN NEW.updated_at ELSE deleted_at END,
    media_id = CASE WHEN NEW.status IN ('REJECTED','WITHDRAWN','DELETED') THEN NULL ELSE media_id END,
    updated_at = NEW.updated_at, version = version + 1
    WHERE id = NEW.id;
END;

CREATE TABLE guest_photo_audit (
  id INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  submission_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('APPROVE','REJECT','UNPUBLISH','DELETE','WITHDRAW')),
  actor_ref TEXT,
  occurred_at INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS','REJECTED'))
) STRICT;
CREATE INDEX guest_photo_audit_event ON guest_photo_audit(event_id, id DESC);
