CREATE TABLE events (
  id TEXT PRIMARY KEY NOT NULL,
  time_zone TEXT NOT NULL CHECK (length(time_zone) > 0),
  rsvp_deadline_at INTEGER NOT NULL,
  event_at INTEGER,
  shutdown_at INTEGER,
  purge_deadline_at INTEGER,
  CHECK (event_at IS NULL OR rsvp_deadline_at <= event_at),
  CHECK (shutdown_at IS NULL OR (event_at IS NOT NULL AND shutdown_at >= event_at)),
  CHECK (purge_deadline_at IS NULL OR (event_at IS NOT NULL AND purge_deadline_at >= event_at))
) STRICT;

CREATE TABLE invitations (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  group_name TEXT NOT NULL CHECK (length(trim(group_name)) BETWEEN 1 AND 120),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  state TEXT NOT NULL CHECK (state IN ('ACTIVE', 'REVOKED')),
  expires_at INTEGER NOT NULL,
  max_attendees INTEGER NOT NULL CHECK (max_attendees >= 0),
  max_additional_guests INTEGER NOT NULL CHECK (max_additional_guests >= 0)
) STRICT;
CREATE INDEX invitations_event ON invitations(event_id);

CREATE TABLE invitation_sessions (
  context TEXT PRIMARY KEY NOT NULL,
  session_hash TEXT NOT NULL UNIQUE CHECK (length(session_hash) = 64 AND session_hash NOT GLOB '*[^0-9a-f]*'),
  invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  invitation_token_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_invitation ON invitation_sessions(invitation_id);
CREATE INDEX sessions_expiration ON invitation_sessions(expires_at);

CREATE TABLE guests (
  id TEXT PRIMARY KEY NOT NULL,
  invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  display_name TEXT CHECK (display_name IS NULL OR length(trim(display_name)) BETWEEN 1 AND 120),
  guest_type TEXT NOT NULL CHECK (guest_type IN ('REGISTERED', 'ADDITIONAL')),
  rsvp_status TEXT NOT NULL CHECK (rsvp_status IN ('PENDING', 'CONFIRMED', 'DECLINED')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  removed_at INTEGER,
  last_action TEXT CHECK (last_action IN ('ADDITIONAL_ADDED', 'ADDITIONAL_RENAMED', 'ADDITIONAL_REPLACED', 'ADDITIONAL_REMOVED', 'RSVP_CHANGED')),
  UNIQUE (invitation_id, id),
  CHECK (guest_type <> 'REGISTERED' OR (display_name IS NOT NULL AND removed_at IS NULL)),
  CHECK (rsvp_status <> 'CONFIRMED' OR display_name IS NOT NULL),
  CHECK (removed_at IS NULL OR (display_name IS NULL AND rsvp_status = 'PENDING'))
) STRICT;
CREATE INDEX guests_additional ON guests(invitation_id) WHERE removed_at IS NULL AND guest_type = 'ADDITIONAL';
CREATE INDEX guests_confirmed ON guests(invitation_id) WHERE removed_at IS NULL AND rsvp_status = 'CONFIRMED';

CREATE TABLE rsvp_history (
  id INTEGER PRIMARY KEY,
  invitation_id TEXT NOT NULL,
  guest_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('ADDITIONAL_ADDED', 'ADDITIONAL_RENAMED', 'ADDITIONAL_REPLACED', 'ADDITIONAL_REMOVED', 'RSVP_CHANGED')),
  previous_status TEXT CHECK (previous_status IN ('PENDING', 'CONFIRMED', 'DECLINED')),
  new_status TEXT NOT NULL CHECK (new_status IN ('PENDING', 'CONFIRMED', 'DECLINED')),
  occurred_at INTEGER NOT NULL,
  FOREIGN KEY (invitation_id, guest_id) REFERENCES guests(invitation_id, id) ON DELETE CASCADE
) STRICT;
CREATE INDEX rsvp_history_guest ON rsvp_history(invitation_id, guest_id, occurred_at);

-- AFTER triggers see the new row, including the final state of a replacement.
-- RAISE(ABORT) rolls back both the mutation and any audit entry in that statement.
CREATE TRIGGER guests_insert_rsvp AFTER INSERT ON guests BEGIN
  SELECT RAISE(ABORT, 'rsvp_additional_limit') WHERE NEW.removed_at IS NULL AND NEW.guest_type = 'ADDITIONAL'
    AND (SELECT count(*) FROM guests WHERE invitation_id = NEW.invitation_id AND removed_at IS NULL AND guest_type = 'ADDITIONAL')
      > (SELECT max_additional_guests FROM invitations WHERE id = NEW.invitation_id);
  SELECT RAISE(ABORT, 'rsvp_confirmed_limit') WHERE NEW.removed_at IS NULL AND NEW.rsvp_status = 'CONFIRMED'
    AND (SELECT count(*) FROM guests WHERE invitation_id = NEW.invitation_id AND removed_at IS NULL AND rsvp_status = 'CONFIRMED')
      > (SELECT max_attendees FROM invitations WHERE id = NEW.invitation_id);
  INSERT INTO rsvp_history(invitation_id, guest_id, action, new_status, occurred_at)
    SELECT NEW.invitation_id, NEW.id, NEW.last_action, NEW.rsvp_status, NEW.updated_at WHERE NEW.last_action IS NOT NULL;
END;

CREATE TRIGGER guests_update_rsvp AFTER UPDATE ON guests BEGIN
  SELECT RAISE(ABORT, 'rsvp_additional_limit') WHERE NEW.removed_at IS NULL AND NEW.guest_type = 'ADDITIONAL'
    AND (SELECT count(*) FROM guests WHERE invitation_id = NEW.invitation_id AND removed_at IS NULL AND guest_type = 'ADDITIONAL')
      > (SELECT max_additional_guests FROM invitations WHERE id = NEW.invitation_id);
  SELECT RAISE(ABORT, 'rsvp_confirmed_limit') WHERE NEW.removed_at IS NULL AND NEW.rsvp_status = 'CONFIRMED'
    AND (SELECT count(*) FROM guests WHERE invitation_id = NEW.invitation_id AND removed_at IS NULL AND rsvp_status = 'CONFIRMED')
      > (SELECT max_attendees FROM invitations WHERE id = NEW.invitation_id);
  INSERT INTO rsvp_history(invitation_id, guest_id, action, previous_status, new_status, occurred_at)
    SELECT NEW.invitation_id, NEW.id, NEW.last_action, OLD.rsvp_status, NEW.rsvp_status, NEW.updated_at
    WHERE NEW.version <> OLD.version AND NEW.last_action IS NOT NULL;
END;

CREATE TRIGGER invitations_update_limits BEFORE UPDATE OF max_attendees, max_additional_guests ON invitations BEGIN
  SELECT RAISE(ABORT, 'rsvp_additional_limit') WHERE NEW.max_additional_guests <
    (SELECT count(*) FROM guests WHERE invitation_id = NEW.id AND removed_at IS NULL AND guest_type = 'ADDITIONAL');
  SELECT RAISE(ABORT, 'rsvp_confirmed_limit') WHERE NEW.max_attendees <
    (SELECT count(*) FROM guests WHERE invitation_id = NEW.id AND removed_at IS NULL AND rsvp_status = 'CONFIRMED');
END;
