<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../utils/helpers.php';
require_once __DIR__ . '/../utils/mailer.php';

applyCors();
$db = getDb();
$action = $_GET['action'] ?? '';

if (methodIs('POST') && $action === 'register') {
    $body = jsonInput();
    $name = cleanStr($body['name'] ?? null, 120);
    $email = strtolower(trim($body['email'] ?? ''));
    $password = (string)($body['password'] ?? '');

    if (!$name || !isValidEmail($email) || strlen($password) < 8) {
        sendError('Please provide a name, a valid email, and a password of at least 8 characters.', 422);
    }

    $stmt = $db->prepare('SELECT id FROM users WHERE email = ?');
    $stmt->execute([$email]);
    if ($stmt->fetch()) {
        sendError('An account with this email already exists.', 409);
    }

    $hash = password_hash($password, PASSWORD_BCRYPT);
    $stmt = $db->prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)');
    $stmt->execute([$name, $email, $hash]);
    $userId = (int) $db->lastInsertId();

    seedDefaults($db, $userId);

    $token = jwtEncode(['uid' => $userId], loginTtl($body));
    sendSuccess(['token' => $token, 'user' => ['id' => $userId, 'name' => $name, 'email' => $email, 'currency' => 'INR', 'theme' => 'light']], 201);
}

if (methodIs('POST') && $action === 'login') {
    $body = jsonInput();
    $email = strtolower(trim($body['email'] ?? ''));
    $password = (string)($body['password'] ?? '');

    $stmt = $db->prepare('SELECT * FROM users WHERE email = ?');
    $stmt->execute([$email]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($password, $user['password_hash'])) {
        sendError('Invalid email or password.', 401);
    }
    // Only after the password is right, so strangers can't find out who is blocked.
    if ((int)($user['is_blocked'] ?? 0) === 1) sendError(BLOCKED_MESSAGE, 403);

    $token = jwtEncode(['uid' => (int)$user['id']], loginTtl($body));
    $user = array_intersect_key($user, array_flip(['id', 'name', 'email', 'currency', 'theme']));
    try {
        $db->prepare('UPDATE users SET last_login_at = NOW(), updated_at = updated_at WHERE id = ?')->execute([$user['id']]);
    } catch (PDOException $e) { /* 007_superadmin.sql not run yet: logging in still works */ }
    $user['is_superadmin'] = isSuperadmin((int)$user['id']);
    sendSuccess(['token' => $token, 'user' => $user]);
}

if (methodIs('GET') && $action === 'me') {
    $userId = requireAuth();
    $stmt = $db->prepare('SELECT id, name, email, currency, theme, created_at FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $user = $stmt->fetch();
    if (!$user) sendError('User not found', 404);
    $user['is_superadmin'] = isSuperadmin($userId);
    sendSuccess(['user' => $user]);
}

if (methodIs('PUT') && $action === 'theme') {
    $userId = requireAuth();
    $body = jsonInput();
    $theme = $body['theme'] ?? '';

    if (!in_array($theme, ['light', 'dark'], true)) {
        sendError('Theme must be "light" or "dark".', 422);
    }

    $stmt = $db->prepare('UPDATE users SET theme = ? WHERE id = ?');
    $stmt->execute([$theme, $userId]);
    sendSuccess(['theme' => $theme]);
}

// ---------------------------------------------------------------
// Forgot password: email a one-time link (valid PASSWORD_RESET_TTL_MINUTES).
// Always answers the same way so nobody can find out which emails have accounts.
// ---------------------------------------------------------------
if (methodIs('POST') && $action === 'forgot') {
    $body = jsonInput();
    $email = strtolower(trim($body['email'] ?? ''));
    if (!isValidEmail($email)) sendError('Enter a valid email address.', 422);

    $generic = ['message' => 'If an account exists for this email, a reset link has been sent. It works for ' . PASSWORD_RESET_TTL_MINUTES . ' minutes.'];
    $now = gmdate('Y-m-d H:i:s');
    $ip = substr($_SERVER['REMOTE_ADDR'] ?? '', 0, 45);

    // Per-IP limit: 10 requests an hour.
    $stmt = $db->prepare('SELECT COUNT(*) c FROM password_resets WHERE requested_ip = ? AND created_at > ?');
    $stmt->execute([$ip, gmdate('Y-m-d H:i:s', time() - 3600)]);
    if ((int)$stmt->fetch()['c'] >= 10) sendError('Too many reset requests. Try again in an hour.', 429);

    $stmt = $db->prepare('SELECT id, name, email FROM users WHERE email = ?');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if (!$user) sendSuccess($generic);

    // Per-account limit: 3 emails per 15 minutes (quietly — same answer as above).
    $stmt = $db->prepare('SELECT COUNT(*) c FROM password_resets WHERE user_id = ? AND created_at > ?');
    $stmt->execute([$user['id'], gmdate('Y-m-d H:i:s', time() - 900)]);
    if ((int)$stmt->fetch()['c'] >= 3) sendSuccess($generic);

    $token = bin2hex(random_bytes(32));
    $db->prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL')->execute([$now, $user['id']]);
    $db->prepare('INSERT INTO password_resets (user_id, token_hash, expires_at, requested_ip, created_at) VALUES (?,?,?,?,?)')
       ->execute([$user['id'], hash('sha256', $token), gmdate('Y-m-d H:i:s', time() + PASSWORD_RESET_TTL_MINUTES * 60), $ip, $now]);

    $link = rtrim(APP_URL, '/') . '/reset-password?token=' . $token;
    $mins = PASSWORD_RESET_TTL_MINUTES;
    $name = htmlspecialchars($user['name'], ENT_QUOTES);
    $text = "Hi {$user['name']},\n\nOpen this link to set a new password for Ledger:\n$link\n\n"
          . "It works once and expires in $mins minutes. If you didn't ask for this, ignore this email — your password stays the same.";
    $html = "<p>Hi $name,</p><p>Tap the button to set a new password for <b>Ledger</b>:</p>"
          . "<p><a href=\"$link\" style=\"display:inline-block;background:#0B6E4F;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none\">Reset password</a></p>"
          . "<p style=\"color:#666;font-size:13px\">Or open: $link<br>It works once and expires in $mins minutes. If you didn't ask for this, ignore this email.</p>";
    $sent = sendMail($user['email'], 'Reset your Ledger password', $text, $html);

    // Local development without SMTP: hand the link back so the flow can be tested.
    if (!$sent && APP_ENV === 'local' && !mailConfigured()) {
        sendSuccess($generic + ['dev_reset_url' => $link]);
    }
    sendSuccess($generic);
}

// ---------------------------------------------------------------
// Reset password with the emailed token.
// ---------------------------------------------------------------
if (methodIs('POST') && $action === 'reset') {
    $body = jsonInput();
    $token = (string)($body['token'] ?? '');
    $password = (string)($body['password'] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) sendError('This reset link is invalid. Ask for a new one.', 400);
    if (strlen($password) < 8) sendError('Use at least 8 characters.', 422);

    $stmt = $db->prepare('SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?');
    $stmt->execute([hash('sha256', $token)]);
    $reset = $stmt->fetch();
    if (!$reset || $reset['used_at'] !== null || strtotime($reset['expires_at'] . ' UTC') < time()) {
        sendError('This reset link has expired or was already used. Ask for a new one.', 400);
    }

    $now = gmdate('Y-m-d H:i:s');
    $db->beginTransaction();
    try {
        $db->prepare('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?')
           ->execute([password_hash($password, PASSWORD_BCRYPT), $now, $reset['user_id']]);
        $db->prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL')->execute([$now, $reset['user_id']]);
        $db->prepare('DELETE FROM refresh_tokens WHERE user_id = ?')->execute([$reset['user_id']]);
        $db->commit();
    } catch (Exception $e) {
        $db->rollBack();
        sendError('Could not reset the password. Try again.', 500);
    }
    sendSuccess(['message' => 'Password changed. Log in with your new password.']);
}

// ---------------------------------------------------------------
// Change password while logged in (needs the current one).
// Other devices are logged out; this one gets a fresh token.
// ---------------------------------------------------------------
if (methodIs('PUT') && $action === 'password') {
    $userId = requireAuth();
    $body = jsonInput();
    $current = (string)($body['current_password'] ?? '');
    $new = (string)($body['new_password'] ?? '');
    if (strlen($new) < 8) sendError('Use at least 8 characters for the new password.', 422);

    $stmt = $db->prepare('SELECT password_hash FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    // 422 (not 401) so a typo doesn't log the user out.
    if (!$row || !password_verify($current, $row['password_hash'])) sendError('Current password is wrong.', 422);
    if (password_verify($new, $row['password_hash'])) sendError('The new password is the same as the current one.', 422);

    $changedAt = time() - 1; // the fresh token below (iat = now) must stay valid
    $db->prepare('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?')
       ->execute([password_hash($new, PASSWORD_BCRYPT), gmdate('Y-m-d H:i:s', $changedAt), $userId]);
    $db->prepare('DELETE FROM refresh_tokens WHERE user_id = ?')->execute([$userId]);
    sendSuccess(['token' => jwtEncode(['uid' => $userId], loginTtl($body)), 'message' => 'Password changed.']);
}

// ---------------------------------------------------------------
// Delete my Hisab account: the user, every account, entry, bill and receipt.
// Needs the password and the word DELETE, and cannot be undone.
// ---------------------------------------------------------------
if (methodIs('POST') && $action === 'delete_account') {
    $userId = requireAuth();
    $body = jsonInput();
    if (strtoupper(trim((string)($body['confirm'] ?? ''))) !== 'DELETE') sendError('Type DELETE to confirm.', 422);
    $stmt = $db->prepare('SELECT password_hash FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    if (!$row || !password_verify((string)($body['password'] ?? ''), $row['password_hash'])) sendError('Password is wrong.', 422);

    // Receipt files are on disk, not in the database: collect them before the rows go.
    $files = $db->prepare("SELECT receipt_path FROM transactions WHERE user_id = ? AND receipt_path IS NOT NULL AND receipt_path <> ''");
    $files->execute([$userId]);
    $paths = $files->fetchAll(PDO::FETCH_COLUMN);

    $db->beginTransaction();
    foreach (['transactions', 'bills', 'budgets', 'categories', 'accounts', 'expense_groups', 'refresh_tokens', 'password_resets'] as $table) {
        try { $db->prepare("DELETE FROM `$table` WHERE user_id = ?")->execute([$userId]); }
        catch (PDOException $e) { if ($e->getCode() !== '42S02') { $db->rollBack(); throw $e; } } // table not created on this install
    }
    $db->prepare('DELETE FROM users WHERE id = ?')->execute([$userId]);
    $db->commit();

    $root = realpath(__DIR__ . '/../uploads/receipts');
    foreach ($paths as $p) {
        $full = realpath(__DIR__ . '/../' . $p);
        if ($root && $full && strpos($full, $root) === 0 && is_file($full)) @unlink($full);
    }
    sendSuccess(['deleted' => true]);
}

sendError('Unknown auth action', 404);

/** Give every new user a working starter set of groups/categories/accounts. */
/** How long a login lasts: 4 hours, or 30 days with "Keep me signed in". */
function loginTtl(array $body): int
{
    return ($body['remember'] ?? false) === true ? JWT_REMEMBER_TTL_SECONDS : JWT_TTL_SECONDS;
}

function seedDefaults(PDO $db, int $userId): void
{
    $groups = [
        ['Personal', 'User', '#0B8457', 1],
        ['Household', 'Home', '#3B5BA9', 0],
        ['Business', 'Briefcase', '#946200', 0],
        ['Trip', 'Plane', '#0E7C86', 0],
    ];
    $gStmt = $db->prepare('INSERT INTO expense_groups (user_id, name, icon, color, is_default) VALUES (?,?,?,?,?)');
    foreach ($groups as $g) $gStmt->execute([$userId, $g[0], $g[1], $g[2], $g[3]]);

    $expenseCats = [
        ['Food', 'Utensils', '#B33A3A'], ['Grocery', 'ShoppingCart', '#B3541E'],
        ['Fuel', 'Fuel', '#8A5A00'], ['Rent', 'Home', '#6D4AFF'],
        ['Electricity', 'Zap', '#C08A00'], ['Internet', 'Wifi', '#3B5BA9'],
        ['Shopping', 'ShoppingBag', '#B3387A'], ['Medical', 'HeartPulse', '#C1440E'],
        ['Entertainment', 'Film', '#7A3FB3'], ['Travel', 'Plane', '#0E7C86'],
        ['Education', 'GraduationCap', '#2E6BB3'], ['EMI', 'CreditCard', '#946200'],
        ['Insurance', 'ShieldCheck', '#2E7D5B'], ['Others', 'MoreHorizontal', '#6B7280'],
    ];
    $incomeCats = [
        ['Salary', 'Wallet', '#0B8457'], ['Bonus', 'Gift', '#0E7C86'],
        ['Freelancing', 'Laptop', '#2E6BB3'], ['Interest', 'Percent', '#3B5BA9'],
        ['Cashback', 'BadgePercent', '#0B8457'], ['Gifts', 'Gift', '#7A3FB3'],
        ['Others', 'MoreHorizontal', '#6B7280'],
    ];
    $cStmt = $db->prepare('INSERT INTO categories (user_id, name, type, icon, color) VALUES (?,?,?,?,?)');
    foreach ($expenseCats as $c) $cStmt->execute([$userId, $c[0], 'expense', $c[1], $c[2]]);
    foreach ($incomeCats as $c) $cStmt->execute([$userId, $c[0], 'income', $c[1], $c[2]]);

    $accounts = [
        ['Cash', 'cash', '#0B8457'], ['Primary Bank', 'bank', '#3B5BA9'],
        ['Credit Card', 'credit_card', '#B33A3A'], ['UPI', 'upi', '#7A3FB3'],
    ];
    $aStmt = $db->prepare('INSERT INTO accounts (user_id, name, type, opening_balance, current_balance, color) VALUES (?,?,?,0,0,?)');
    foreach ($accounts as $a) $aStmt->execute([$userId, $a[0], $a[1], $a[2]]);
}
