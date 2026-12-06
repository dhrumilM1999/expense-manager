<?php
/**
 * Copy to config/local.php (git-ignored) and fill in to send password-reset emails.
 *
 * Gmail: turn on 2-Step Verification, then create an App Password at
 * https://myaccount.google.com/apppasswords and paste it as SMTP_PASS (not your normal password).
 */
define('SMTP_HOST', 'smtp.gmail.com');
define('SMTP_PORT', 587);
define('SMTP_SECURE', 'tls');            // 'tls' (port 587) or 'ssl' (port 465)
define('SMTP_USER', 'you@gmail.com');
define('SMTP_PASS', 'your-16-letter-app-password');
define('MAIL_FROM', 'you@gmail.com');
define('MAIL_FROM_NAME', 'Ledger');

// Where the app (frontend) is opened — reset links point here.
define('APP_URL', 'https://your-domain.example');
