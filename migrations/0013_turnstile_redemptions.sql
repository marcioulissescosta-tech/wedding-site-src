CREATE TABLE turnstile_redemptions (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX turnstile_redemptions_expiry ON turnstile_redemptions(expires_at);
