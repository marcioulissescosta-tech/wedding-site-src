ALTER TABLE events ADD COLUMN admin_version INTEGER NOT NULL DEFAULT 1 CHECK (admin_version > 0);
ALTER TABLE invitations ADD COLUMN admin_version INTEGER NOT NULL DEFAULT 1 CHECK (admin_version > 0);

-- Preserve 0001's nominal-row constraint and its historical foreign key.
-- An archived nominal guest is scrubbed, excluded from reads and never confirmed.
ALTER TABLE guests ADD COLUMN admin_removed INTEGER NOT NULL DEFAULT 0 CHECK (
  admin_removed = 0 OR (admin_removed = 1 AND guest_type = 'REGISTERED'
    AND rsvp_status = 'PENDING' AND display_name = 'Participante removido')
);

CREATE TABLE admin_audit (
  id INTEGER PRIMARY KEY,
  actor_ref TEXT NOT NULL CHECK (length(actor_ref) = 64),
  action TEXT NOT NULL CHECK (action IN ('INVITE_CREATE', 'INVITE_UPDATE', 'INVITE_ROTATE', 'INVITE_REVOKE',
    'GUEST_ADD', 'GUEST_UPDATE', 'GUEST_REMOVE', 'DEADLINE_UPDATE', 'RSVP_EXPORT')),
  target_id TEXT,
  invitation_id TEXT REFERENCES invitations(id) ON DELETE CASCADE,
  event_id TEXT REFERENCES events(id) ON DELETE CASCADE,
  occurred_at INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS', 'REJECTED', 'FAILED'))
) STRICT;

CREATE INDEX admin_audit_order ON admin_audit(occurred_at DESC, id DESC);
CREATE INDEX admin_audit_invitation ON admin_audit(invitation_id);
CREATE INDEX admin_audit_event ON admin_audit(event_id);
