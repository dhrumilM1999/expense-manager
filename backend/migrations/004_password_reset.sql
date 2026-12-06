-- Forgot / reset password.
-- Only a SHA-256 hash of each emailed token is stored; a token works once and expires after 30 minutes.
CREATE TABLE IF NOT EXISTS password_resets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL DEFAULT NULL,
  requested_ip VARCHAR(45) NULL DEFAULT NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uq_token_hash (token_hash),
  KEY idx_user_created (user_id, created_at),
  KEY idx_ip_created (requested_ip, created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Logins made before a password change/reset stop working (see requireAuth()).
ALTER TABLE users ADD COLUMN password_changed_at DATETIME NULL DEFAULT NULL AFTER password_hash;
