-- 0004_invitations_and_password_reset.up.sql

CREATE INDEX IF NOT EXISTS idx_memberships_invite_token_hash
  ON memberships (invite_token_hash)
  WHERE invite_token_hash IS NOT NULL AND status = 'invited' AND deleted_at IS NULL;

ALTER TABLE otp_challenges
  DROP CONSTRAINT IF EXISTS otp_challenges_purpose_check;

ALTER TABLE otp_challenges
  ADD CONSTRAINT otp_challenges_purpose_check
  CHECK (purpose IN ('login', 'signup', 'mfa_reset', 'password_reset'));

CREATE TABLE IF NOT EXISTS signup_idempotency_keys (
  key text PRIMARY KEY,
  request_hash text NOT NULL,
  response_status integer NOT NULL,
  response_body jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_signup_idempotency_expires
  ON signup_idempotency_keys (expires_at);
