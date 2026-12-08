ALTER TABLE invitations ADD COLUMN share_credentials TEXT;
ALTER TABLE invitations ADD COLUMN share_generation INTEGER NOT NULL DEFAULT 0 CHECK (share_generation >= 0);

CREATE TABLE invitation_dispatches (
  id TEXT PRIMARY KEY NOT NULL,
  invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  generation INTEGER NOT NULL CHECK (generation >= 0),
  channel TEXT NOT NULL CHECK (channel IN ('WHATSAPP','EMAIL','INSTAGRAM','FACEBOOK')),
  actor_ref TEXT NOT NULL CHECK (length(actor_ref) = 64),
  occurred_at INTEGER NOT NULL
) STRICT;
CREATE INDEX invitation_dispatches_history ON invitation_dispatches(invitation_id, occurred_at DESC, id DESC);
CREATE INDEX invitation_dispatches_status ON invitation_dispatches(invitation_id, generation);
