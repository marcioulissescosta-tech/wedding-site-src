ALTER TABLE gift_contributions ADD COLUMN receipt_hash TEXT CHECK (receipt_hash IS NULL OR length(receipt_hash) = 64);
ALTER TABLE gift_contributions ADD COLUMN message_intent_hash TEXT CHECK (message_intent_hash IS NULL OR length(message_intent_hash) = 64);
CREATE UNIQUE INDEX gift_contributions_receipt ON gift_contributions(receipt_hash) WHERE receipt_hash IS NOT NULL;

CREATE TABLE gift_messages (
  id TEXT PRIMARY KEY NOT NULL,
  gift_contribution_id TEXT NOT NULL UNIQUE REFERENCES gift_contributions(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 500 AND instr(body, char(0)) = 0),
  creation_mode TEXT NOT NULL CHECK (creation_mode IN ('MANUAL', 'AI_ASSISTED')),
  publication_consent_at INTEGER,
  consent_revoked_at INTEGER,
  moderation_status TEXT NOT NULL DEFAULT 'PRIVATE' CHECK (moderation_status IN ('PRIVATE', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'UNPUBLISHED')),
  moderated_by TEXT CHECK (moderated_by IS NULL OR length(moderated_by) = 64),
  moderated_at INTEGER,
  published_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  CHECK ((publication_consent_at IS NULL) = (moderation_status = 'PRIVATE')),
  CHECK ((moderated_by IS NULL) = (moderated_at IS NULL)),
  CHECK (consent_revoked_at IS NULL OR (publication_consent_at IS NOT NULL AND consent_revoked_at >= publication_consent_at AND moderation_status IN ('UNPUBLISHED', 'REJECTED'))),
  CHECK ((moderation_status = 'APPROVED') = (published_at IS NOT NULL)),
  CHECK (moderation_status <> 'APPROVED' OR (publication_consent_at IS NOT NULL AND consent_revoked_at IS NULL
    AND moderated_at IS NOT NULL AND published_at >= publication_consent_at))
) STRICT;
CREATE INDEX gift_messages_moderation ON gift_messages(moderation_status, created_at DESC, id);
CREATE INDEX gift_messages_mural ON gift_messages(published_at DESC, id) WHERE moderation_status = 'APPROVED' AND consent_revoked_at IS NULL;

CREATE TABLE gift_message_audit (
  id INTEGER PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES gift_messages(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('APPROVE', 'REJECT', 'UNPUBLISH', 'REVOKE')),
  actor_ref TEXT NOT NULL CHECK (actor_ref = 'SENDER' OR length(actor_ref) = 64),
  occurred_at INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS', 'REJECTED')),
  CHECK ((action = 'REVOKE') = (actor_ref = 'SENDER'))
) STRICT;
CREATE INDEX gift_message_audit_target ON gift_message_audit(message_id, id);

CREATE TRIGGER gift_message_revocation AFTER UPDATE OF consent_revoked_at ON gift_messages
WHEN OLD.consent_revoked_at IS NULL AND NEW.consent_revoked_at IS NOT NULL BEGIN
  INSERT INTO gift_message_audit(message_id, action, actor_ref, occurred_at, result)
  VALUES (NEW.id, 'REVOKE', 'SENDER', NEW.consent_revoked_at, 'SUCCESS');
END;

CREATE TABLE gift_ai_quota (
  day INTEGER NOT NULL,
  scope TEXT NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts > 0),
  PRIMARY KEY(day, scope)
) STRICT;

CREATE TABLE gift_ai_metrics (
  day INTEGER PRIMARY KEY,
  succeeded INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0
) STRICT;
