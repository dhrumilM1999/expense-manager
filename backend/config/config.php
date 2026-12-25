<?php
/**
 * ============================================================
 *  Central configuration
 *  - Real values for a server go in config/local.php (git-ignored; copy local.example.php).
 *    Environment variables work too. Anything not set falls back to the local XAMPP defaults.
 *  - This folder is blocked from direct web access by .htaccess.
 * ============================================================
 */

// Server-specific overrides first, so they win over every default below.
if (is_file(__DIR__ . '/local.php')) require_once __DIR__ . '/local.php';

/** define() unless local.php already did: env var first, then the default. */
function configDefault(string $name, $default): void
{
    if (defined($name)) return;
    $env = getenv($name);
    define($name, $env !== false && $env !== '' ? $env : $default);
}

// ---- Environment ------------------------------------------------
// 'local' only on this machine (shows errors, hands out reset links when email isn't set up).
// Anywhere else defaults to 'production', so a server that forgets to set it stays safe.
$host = strtolower(explode(':', $_SERVER['HTTP_HOST'] ?? 'localhost')[0]);
configDefault('APP_ENV', in_array($host, ['localhost', '127.0.0.1', '::1', '[::1]'], true) || PHP_SAPI === 'cli' ? 'local' : 'production');

// ---- Database -------------------------------------------------
configDefault('DB_HOST', '127.0.0.1');
configDefault('DB_PORT', '3306');
configDefault('DB_NAME', 'expense_manager');
configDefault('DB_USER', 'root');
configDefault('DB_PASS', '');

// ---- Auth / JWT -------------------------------------------------
// Prefer JWT_SECRET (env or local.php). Otherwise a random secret is generated once and kept in
// .jwt_secret in this (web-blocked) folder. Never use a hardcoded fallback — it would let anyone
// forge a login for any user.
function resolveJwtSecret(): string
{
    $envSecret = getenv('JWT_SECRET');
    if ($envSecret) return $envSecret;

    $secretFile = __DIR__ . '/.jwt_secret';
    if (is_file($secretFile)) {
        $stored = trim((string) file_get_contents($secretFile));
        if ($stored !== '') return $stored;
    }
    $generated = bin2hex(random_bytes(32));
    if (@file_put_contents($secretFile, $generated, LOCK_EX) === false) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode(['success' => false, 'message' => 'Server setup: config folder is not writable — set JWT_SECRET in config/local.php.']);
        exit;
    }
    @chmod($secretFile, 0600);
    return $generated;
}
if (!defined('JWT_SECRET')) define('JWT_SECRET', resolveJwtSecret());
define('JWT_TTL_SECONDS', 60 * 60 * 4);          // access token: 4 hours
define('JWT_REMEMBER_TTL_SECONDS', 60 * 60 * 24 * 30); // "Keep me signed in": 30 days
define('REFRESH_TTL_SECONDS', 60 * 60 * 24 * 30); // refresh token: 30 days

// ---- Where the app is opened -----------------------------------------
configDefault('APP_URL', 'http://localhost:5173');

// ---- CORS -------------------------------------------------------
// Only needed when the frontend is on a different site than the API (local dev: Vite on :5173).
// APP_URL is always allowed. Add more in local.php with define('EXTRA_ORIGINS', [...]).
configDefault('EXTRA_ORIGINS', []);
// The dev addresses (this PC, and its Wi-Fi/LAN address for testing on a phone) only count while
// APP_URL is a local one, so the live site never allows them.
$devOrigins = preg_match('#^http://(localhost|127\.0\.0\.1|192\.168\.)#', APP_URL)
    ? ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://192.168.1.50:5173'] : [];
define('ALLOWED_ORIGINS', array_values(array_unique(array_merge(
    $devOrigins, [rtrim(APP_URL, '/')],
    (array) EXTRA_ORIGINS
))));

// ---- Uploads ------------------------------------------------------
define('UPLOAD_DIR', __DIR__ . '/../uploads/receipts/');
define('MAX_UPLOAD_BYTES', 5 * 1024 * 1024); // 5MB
define('ALLOWED_UPLOAD_MIME', ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

// ---- Email (password reset) — see local.example.php --------------------
configDefault('SMTP_HOST', '');
configDefault('SMTP_PORT', 587);
configDefault('SMTP_SECURE', 'tls');
configDefault('SMTP_USER', '');
configDefault('SMTP_PASS', '');
configDefault('MAIL_FROM', '');
configDefault('MAIL_FROM_NAME', 'Ledger');
define('PASSWORD_RESET_TTL_MINUTES', 30);

// ---- Misc ---------------------------------------------------------
error_reporting(APP_ENV === 'local' ? E_ALL : 0);
ini_set('display_errors', APP_ENV === 'local' ? '1' : '0');
// "Today" and "this month" follow the users' clock (India). Auth times use gmdate() and are unaffected.
configDefault('APP_TIMEZONE', 'Asia/Kolkata');
date_default_timezone_set(APP_TIMEZONE);
