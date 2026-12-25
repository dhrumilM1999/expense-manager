<?php
require_once __DIR__ . '/../config/config.php';
require_once __DIR__ . '/jwt.php';

const BLOCKED_MESSAGE = 'This account has been blocked. Contact the person who runs this site.';

/** Send CORS headers for the configured allowed origins. Call at top of every endpoint. */
function applyCors(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if (in_array($origin, ALLOWED_ORIGINS, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
    }
    header('Vary: Origin');
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Content-Type: application/json; charset=utf-8');

    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function jsonInput(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function sendJson($data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data);
    exit;
}

function sendError(string $message, int $code = 400, array $extra = []): void
{
    sendJson(array_merge(['success' => false, 'message' => $message], $extra), $code);
}

function sendSuccess($data = [], int $code = 200): void
{
    $payload = is_array($data) ? array_merge(['success' => true], $data) : ['success' => true, 'data' => $data];
    sendJson($payload, $code);
}

/**
 * Validates the Authorization: Bearer <token> header and returns the
 * authenticated user's id. Ends the request with 401 if invalid.
 */
function requireAuth(): int
{
    $headers = function_exists('getallheaders') ? getallheaders() : [];
    // Shared hosts (Apache + FastCGI/CGI) often hide the Authorization header from PHP; .htaccess
    // copies it into HTTP_AUTHORIZATION / REDIRECT_HTTP_AUTHORIZATION, so check those too.
    $authHeader = $headers['Authorization'] ?? $headers['authorization']
        ?? ($_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? ''));

    if (!$authHeader || stripos($authHeader, 'Bearer ') !== 0) {
        sendError('Unauthorized: missing token', 401);
    }
    $token = trim(substr($authHeader, 7));
    $payload = jwtDecode($token);
    if (!$payload || empty($payload['uid'])) {
        sendError('Unauthorized: invalid or expired token', 401);
    }
    // A password change/reset logs out every session that logged in before it.
    // SELECT * so a column whose migration hasn't been run yet is just missing, not an error.
    $stmt = getDb()->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([(int)$payload['uid']]);
    $row = $stmt->fetch();
    if (!$row) sendError('Unauthorized: account not found', 401);
    if ((int)($row['is_blocked'] ?? 0) === 1) sendError(BLOCKED_MESSAGE, 401);
    if (!empty($row['password_changed_at']) && strtotime($row['password_changed_at'] . ' UTC') > (int)($payload['iat'] ?? 0)) {
        sendError('Your password was changed. Please log in again.', 401);
    }
    return (int) $payload['uid'];
}

/**
 * True if this user is a superadmin. Always read from the database, never from the token or the
 * request, so taking the role away works at once. False until 007_superadmin.sql has been run.
 */
function isSuperadmin(int $userId): bool
{
    try {
        $stmt = getDb()->prepare('SELECT is_superadmin FROM users WHERE id = ?');
        $stmt->execute([$userId]);
        return (int)$stmt->fetchColumn() === 1;
    } catch (PDOException $e) {
        return false;
    }
}

/** Like requireAuth(), but only lets a superadmin through. */
function requireSuperadmin(): int
{
    $userId = requireAuth();
    if (!isSuperadmin($userId)) sendError('Only the superadmin can open this.', 403);
    return $userId;
}

/** Basic string sanitizer for values that get echoed back / stored. */
function cleanStr(?string $val, int $maxLen = 255): ?string
{
    if ($val === null) return null;
    $val = trim($val);
    $val = substr($val, 0, $maxLen);
    return $val === '' ? null : $val;
}

function isValidEmail(string $email): bool
{
    return (bool) filter_var($email, FILTER_VALIDATE_EMAIL);
}

/** Simple in-memory-per-request rate limiter placeholder hook (extend with Redis/DB for production). */
function methodIs(string $method): bool
{
    return strtoupper($_SERVER['REQUEST_METHOD']) === strtoupper($method);
}

/**
 * Ownership checks shared by every endpoint that accepts a foreign-key id
 * from client input (account_id, category_id, expense_group_id). Without
 * these, a user could point their own transaction/budget at another
 * user's category/group/account row (IDOR) — the id existing in the DB
 * isn't enough, it must belong to the requesting user.
 */
function ownsAccount(PDO $db, int $userId, ?int $accountId): bool
{
    if (!$accountId) return true;
    $stmt = $db->prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?');
    $stmt->execute([$accountId, $userId]);
    return (bool) $stmt->fetch();
}

function ownsCategory(PDO $db, int $userId, ?int $categoryId): bool
{
    if (!$categoryId) return true;
    $stmt = $db->prepare('SELECT id FROM categories WHERE id = ? AND user_id = ?');
    $stmt->execute([$categoryId, $userId]);
    return (bool) $stmt->fetch();
}

function ownsGroup(PDO $db, int $userId, ?int $groupId): bool
{
    if (!$groupId) return true;
    $stmt = $db->prepare('SELECT id FROM expense_groups WHERE id = ? AND user_id = ?');
    $stmt->execute([$groupId, $userId]);
    return (bool) $stmt->fetch();
}
