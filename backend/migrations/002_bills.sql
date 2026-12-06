-- ============================================================
-- Migration 002: Upcoming Bills (recurring bill reminders)
-- ============================================================
-- Run once against an EXISTING database (fresh installs get this
-- table from database.sql). phpMyAdmin: SQL tab -> paste -> Go.
-- ============================================================

CREATE TABLE IF NOT EXISTS bills (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  account_id INT UNSIGNED NULL,            -- account it is usually paid from
  category_id INT UNSIGNED NULL,
  frequency ENUM('once','monthly','quarterly','yearly') NOT NULL DEFAULT 'monthly',
  due_day TINYINT UNSIGNED NOT NULL,       -- original day of month (1-31); keeps "31st" across short months
  next_due_date DATE NOT NULL,
  remind_days_before TINYINT UNSIGNED NOT NULL DEFAULT 3,
  notes VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1, -- 0 once a one-time bill is paid
  last_paid_date DATE NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
  INDEX idx_user_active_due (user_id, is_active, next_due_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
