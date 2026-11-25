CREATE UNIQUE INDEX gifts_event_identity ON gifts(event_id, id);

CREATE TABLE gift_item_pix (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL,
  gift_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  cents INTEGER NOT NULL CHECK (cents BETWEEN 1 AND 9999999999),
  currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
  kind TEXT NOT NULL CHECK (kind IN ('EMV', 'BANK_LINK_WITH_VERIFIABLE_QR', 'SIMULATION')),
  test_only INTEGER NOT NULL CHECK (test_only = (kind = 'SIMULATION')),
  receiver TEXT NOT NULL CHECK (length(receiver) BETWEEN 1 AND 25),
  payload TEXT NOT NULL CHECK (length(payload) BETWEEN 1 AND 1024),
  bank_url TEXT CHECK ((bank_url IS NOT NULL) = (kind = 'BANK_LINK_WITH_VERIFIABLE_QR')),
  fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
  state TEXT NOT NULL DEFAULT 'PROPOSED' CHECK (state IN ('PROPOSED','PUBLISHED','REVOKED','SUSPENDED','SUPERSEDED')),
  proposer TEXT NOT NULL CHECK (length(proposer) = 64),
  proposer_actor TEXT NOT NULL CHECK (length(proposer_actor) = 64),
  approver TEXT CHECK (length(approver) = 64 AND approver <> proposer),
  approver_actor TEXT CHECK (length(approver_actor) = 64 AND approver_actor <> proposer_actor),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  updated_at INTEGER NOT NULL,
  approved_at INTEGER,
  CHECK ((approved_at IS NULL AND approver IS NULL AND approver_actor IS NULL AND state <> 'PUBLISHED')
    OR (approved_at >= created_at AND approved_at < expires_at AND approver IS NOT NULL AND approver_actor IS NOT NULL)),
  UNIQUE(gift_id, version),
  FOREIGN KEY(event_id, gift_id) REFERENCES gifts(event_id, id) ON DELETE CASCADE
) STRICT;
CREATE UNIQUE INDEX gift_item_pix_public ON gift_item_pix(gift_id) WHERE state = 'PUBLISHED';
CREATE UNIQUE INDEX gift_item_pix_pending ON gift_item_pix(gift_id) WHERE state = 'PROPOSED';

CREATE TABLE gift_item_pix_audit (
  id INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  actor_ref TEXT NOT NULL CHECK (length(actor_ref) = 64),
  action TEXT NOT NULL CHECK (action IN ('ITEM_PIX_PROPOSE','ITEM_PIX_APPROVE','ITEM_PIX_REVOKE')),
  target_id TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS','REJECTED','FAILED'))
) STRICT;
CREATE INDEX gift_item_pix_audit_order ON gift_item_pix_audit(occurred_at DESC, id DESC);

CREATE TRIGGER item_pix_proposal BEFORE INSERT ON gift_item_pix BEGIN
  SELECT RAISE(ABORT, 'pix_initial_state') WHERE NEW.state <> 'PROPOSED' OR NEW.approved_at IS NOT NULL;
  SELECT RAISE(ABORT, 'pix_invalid_gift') WHERE NOT EXISTS (
    SELECT 1 FROM gifts WHERE id = NEW.gift_id AND event_id = NEW.event_id
      AND deleted_at IS NULL AND suggested_cents = NEW.cents
  );
  UPDATE gift_item_pix SET state = 'SUPERSEDED', updated_at = NEW.updated_at
    WHERE gift_id = NEW.gift_id AND state = 'PROPOSED' AND version < NEW.version;
END;

CREATE TRIGGER item_pix_material_immutable BEFORE UPDATE OF id, event_id, gift_id, version, cents, currency,
  kind, test_only, receiver, payload, bank_url, fingerprint, proposer, proposer_actor, created_at, expires_at
  ON gift_item_pix BEGIN
  SELECT RAISE(ABORT, 'pix_immutable_material');
END;

CREATE TRIGGER item_pix_publish BEFORE UPDATE OF state ON gift_item_pix
WHEN NEW.state = 'PUBLISHED' AND OLD.state <> 'PUBLISHED' BEGIN
  SELECT RAISE(ABORT, 'pix_invalid_publication') WHERE OLD.state <> 'PROPOSED'
    OR NEW.kind = 'BANK_LINK_WITH_VERIFIABLE_QR'
    OR NOT EXISTS (SELECT 1 FROM gifts WHERE id = NEW.gift_id AND event_id = NEW.event_id
      AND deleted_at IS NULL AND published = 1 AND suggested_cents = NEW.cents)
    OR EXISTS (SELECT 1 FROM gift_item_pix WHERE gift_id = NEW.gift_id AND version > NEW.version);
  UPDATE gift_item_pix SET state = 'SUPERSEDED', updated_at = NEW.updated_at
    WHERE gift_id = NEW.gift_id AND state = 'PUBLISHED';
END;

CREATE TRIGGER item_pix_terminal_state BEFORE UPDATE OF state ON gift_item_pix
WHEN NEW.state <> OLD.state
  AND (OLD.state IN ('REVOKED','SUSPENDED','SUPERSEDED') OR NEW.state = 'PROPOSED') BEGIN
  SELECT RAISE(ABORT, 'pix_terminal_state');
END;

CREATE TRIGGER item_pix_approval_immutable BEFORE UPDATE OF approver, approver_actor, approved_at ON gift_item_pix
WHEN OLD.state <> 'PROPOSED' OR NEW.state <> 'PUBLISHED' BEGIN
  SELECT RAISE(ABORT, 'pix_immutable_approval');
END;

CREATE TRIGGER gifts_suspend_item_pix AFTER UPDATE OF suggested_cents, deleted_at ON gifts
WHEN NEW.suggested_cents <> OLD.suggested_cents OR NEW.deleted_at IS NOT OLD.deleted_at BEGIN
  UPDATE gift_item_pix SET state = 'SUSPENDED', updated_at = NEW.updated_at
    WHERE gift_id = NEW.id AND state IN ('PROPOSED','PUBLISHED');
END;
