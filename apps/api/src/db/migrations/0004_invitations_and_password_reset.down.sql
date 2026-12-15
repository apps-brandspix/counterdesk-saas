-- 0004_invitations_and_password_reset.down.sql

DROP INDEX IF EXISTS idx_signup_idempotency_expires;
DROP TABLE IF EXISTS signup_idempotency_keys;

ALTER TABLE otp_challenges
  DROP CONSTRAINT IF EXISTS otp_challenges_purpose_check;

ALTER TABLE otp_challenges
  ADD CONSTRAINT otp_challenges_purpose_check
  CHECK (purpose IN ('login', 'signup', 'mfa_reset'));

DROP INDEX IF EXISTS idx_memberships_invite_token_hash;
