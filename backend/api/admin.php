<?php
/**
 * Superadmin only: the list of people using the app.
 * Read-only, and deliberately without money: no balances, entries, descriptions or receipts.
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../utils/helpers.php';

applyCors();
$db = getDb();
requireSuperadmin();

if (methodIs('GET')) {
    $users = $db->query('SELECT u.id, u.name, u.email, u.created_at, u.last_login_at, u.is_superadmin,
                                COALESCE(t.entries, 0) AS entries, t.last_entry
                         FROM users u
                         LEFT JOIN (SELECT user_id, COUNT(*) AS entries, MAX(created_at) AS last_entry
                                    FROM transactions GROUP BY user_id) t ON t.user_id = u.id
                         ORDER BY u.created_at DESC, u.id DESC')->fetchAll();
    sendSuccess(['users' => array_map(fn($u) => [
        'id' => (int)$u['id'], 'name' => $u['name'], 'email' => $u['email'],
        'created_at' => $u['created_at'], 'last_login_at' => $u['last_login_at'],
        'is_superadmin' => (int)$u['is_superadmin'] === 1,
        'entries' => (int)$u['entries'], 'last_entry' => $u['last_entry'],
    ], $users)]);
}

sendError('Method not allowed', 405);
