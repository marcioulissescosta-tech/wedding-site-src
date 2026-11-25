ALTER TABLE invitations ADD COLUMN short_code_hash TEXT;
CREATE UNIQUE INDEX invitations_short_code ON invitations(short_code_hash) WHERE short_code_hash IS NOT NULL;

CREATE TABLE invitation_code_global (
  window INTEGER PRIMARY KEY,
  attempts INTEGER NOT NULL
);

CREATE TABLE invitation_code_source (
  source TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  blocked_until INTEGER NOT NULL
);

CREATE TABLE invitation_code_demo_proof (
  nonce TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
