<?php
/**
 * Superadmin only: the people using the app, and what a superadmin can do about them.
 * Deliberately without money: no balances, entries, descriptions or receipts.
 *
 * GET                   everyone who signed up
 * PUT ?id=5  {action}   block | unblock | grant | revoke (grant and revoke also need your password)
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../utils/helpers.php';

applyCors();
$db = getDb();
$adminId = requireSuperadmin();

if (methodIs('GET')) {
    $users = $db->query('SELECT u.*, COALESCE(t.entries, 0) AS entries, t.last_entry
                         FROM users u
                         LEFT JOIN (SELECT user_id, COUNT(*) AS entries, MAX(created_at) AS last_entry
                                    FROM transactions GROUP BY user_id) t ON t.user_id = u.id
                         ORDER BY u.created_at DESC, u.id DESC')->fetchAll();
    // Named one by one, so a password hash can never slip out.
    sendSuccess(['users' => array_map(fn($u) => [
        'id' => (int)$u['id'], 'name' => $u['name'], 'email' => $u['email'],
        'created_at' => $u['created_at'], 'last_login_at' => $u['last_login_at'],
        'is_superadmin' => (int)$u['is_superadmin'] === 1,
        'is_blocked' => (int)($u['is_blocked'] ?? 0) === 1,
        'entries' => (int)$u['entries'], 'last_entry' => $u['last_entry'],
    ], $users)]);
}

if (methodIs('PUT')) {
    $id = (int)($_GET['id'] ?? 0);
    $body = jsonInput();
    $action = $body['action'] ?? '';
    if (!in_array($action, ['block', 'unblock', 'grant', 'revoke'], true)) sendError('Unknown action.', 422);
    // Also means there is always at least one superadmin left.
    if ($id === $adminId) sendError("You can't do this to your own account.", 422);

    $stmt = $db->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([$id]);
    $target = $stmt->fetch();
    if (!$target) sendError('User not found.', 404);

    if ($action === 'grant' || $action === 'revoke') {
        $stmt = $db->prepare('SELECT password_hash FROM users WHERE id = ?');
        $stmt->execute([$adminId]);
        if (!password_verify((string)($body['password'] ?? ''), (string)$stmt->fetchColumn())) sendError('Your password is wrong.', 422);
        if ($action === 'grant' && (int)($target['is_blocked'] ?? 0) === 1) sendError('Unblock this user first.', 422);
        $db->prepare('UPDATE users SET is_superadmin = ?, updated_at = updated_at WHERE id = ?')->execute([$action === 'grant' ? 1 : 0, $id]);
        sendSuccess();
    }

    if (!array_key_exists('is_blocked', $target)) sendError('Database update needed: run 008_block_users.sql first.', 409);
    if ($action === 'block' && (int)$target['is_superadmin'] === 1) sendError('Remove the superadmin role first.', 422);
    $db->prepare('UPDATE users SET is_blocked = ?, updated_at = updated_at WHERE id = ?')->execute([$action === 'block' ? 1 : 0, $id]);
    sendSuccess();
}

sendError('Method not allowed', 405);
