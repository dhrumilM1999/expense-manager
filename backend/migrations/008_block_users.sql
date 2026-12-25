-- Lets a superadmin block an account from logging in. Nothing of the user's is deleted.
ALTER TABLE users
  ADD COLUMN is_blocked TINYINT(1) NOT NULL DEFAULT 0;
