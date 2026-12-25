-- Superadmin: can open the Users page (names, emails, sign-up and last login; never entries or balances).
-- Nobody is one by default. Make someone one with, for example:
--   UPDATE users SET is_superadmin = 1 WHERE email = 'you@example.com';
ALTER TABLE users
  ADD COLUMN is_superadmin TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN last_login_at DATETIME NULL DEFAULT NULL;
