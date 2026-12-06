<?php
/**
 * Server settings. Copy to config/local.php (git-ignored) on the server and fill in.
 * Anything you leave out uses the default in config.php.
 */

// ---- Live database (from your hosting control panel → MySQL Databases) ----
define('DB_HOST', 'sqlXXX.example.com');
define('DB_PORT', '3306');
define('DB_NAME', 'if0_00000000_ledger');
define('DB_USER', 'if0_00000000');
define('DB_PASS', 'your-database-password');

// ---- The address the app is opened at (no trailing slash) ----
define('APP_URL', 'https://your-site.example.com');

// ---- Login secret: a long random string, different from your local one ----
// Generate one at the command line:  php -r "echo bin2hex(random_bytes(32));"
// (If you leave this out, one is created automatically in config/.jwt_secret.)
// define('JWT_SECRET', 'paste-64-random-hex-characters-here');

define('APP_ENV', 'production');

// ---- Password-reset emails (optional) ----
// Gmail: turn on 2-Step Verification, create an App Password at
// https://myaccount.google.com/apppasswords and paste it as SMTP_PASS (not your normal password).
// define('SMTP_HOST', 'smtp.gmail.com');
// define('SMTP_PORT', 587);
// define('SMTP_SECURE', 'tls');            // 'tls' (port 587) or 'ssl' (port 465)
// define('SMTP_USER', 'you@gmail.com');
// define('SMTP_PASS', 'your-16-letter-app-password');
// define('MAIL_FROM', 'you@gmail.com');
// define('MAIL_FROM_NAME', 'Ledger');
