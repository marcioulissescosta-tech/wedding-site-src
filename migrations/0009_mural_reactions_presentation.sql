CREATE TABLE mural_reactions (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL REFERENCES gift_messages(id) ON DELETE CASCADE,
  invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, invitation_id)
) STRICT;
CREATE INDEX mural_reactions_invitation ON mural_reactions(invitation_id);
CREATE INDEX mural_reactions_event ON mural_reactions(event_id);

CREATE TRIGGER mural_reactions_scoped BEFORE INSERT ON mural_reactions
WHEN NOT EXISTS (SELECT 1 FROM invitations i WHERE i.id = NEW.invitation_id AND i.event_id = NEW.event_id)
  OR NOT EXISTS (SELECT 1 FROM gift_messages m JOIN gift_contributions c ON c.id = m.gift_contribution_id
    JOIN gifts g ON g.id = c.gift_id WHERE m.id = NEW.message_id AND g.event_id = NEW.event_id)
BEGIN
  SELECT RAISE(ABORT, 'mural_event_mismatch');
END;

CREATE TRIGGER mural_reactions_immutable BEFORE UPDATE ON mural_reactions
BEGIN
  SELECT RAISE(ABORT, 'mural_immutable_reaction');
END;

CREATE TABLE mural_reaction_limits (
  invitation_id TEXT PRIMARY KEY NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  window_start INTEGER NOT NULL,
  hits INTEGER NOT NULL CHECK (hits > 0)
) STRICT;

CREATE TABLE mural_presentation (
  event_id TEXT PRIMARY KEY NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  draft_layout TEXT NOT NULL CHECK (draft_layout IN ('CARDS','COMIC_BUBBLES','QUOTES')),
  published_layout TEXT CHECK (published_layout IN ('CARDS','COMIC_BUBBLES','QUOTES')),
  version INTEGER NOT NULL CHECK (version > 0),
  updated_by TEXT NOT NULL CHECK (length(updated_by) = 64),
  updated_at INTEGER NOT NULL,
  published_at INTEGER,
  CHECK ((published_layout IS NULL) = (published_at IS NULL))
) STRICT;

CREATE TABLE mural_presentation_audit (
  id INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  actor_ref TEXT NOT NULL CHECK (length(actor_ref) = 64),
  action TEXT NOT NULL CHECK (action IN ('SAVE_DRAFT','PUBLISH')),
  layout TEXT NOT NULL CHECK (layout IN ('CARDS','COMIC_BUBBLES','QUOTES')),
  version INTEGER NOT NULL,
  occurred_at INTEGER NOT NULL
) STRICT;
CREATE INDEX mural_presentation_audit_event ON mural_presentation_audit(event_id, id);
