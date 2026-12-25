<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../utils/helpers.php';

applyCors();
$db = getDb();
$userId = requireAuth();

if (methodIs('GET') && isset($_GET['usage'])) {
    // How much hangs off one account, so the app can say what Delete will do.
    $id = (int)$_GET['usage'];
    $t = $db->prepare('SELECT COUNT(*) c FROM transactions WHERE (account_id = ? OR to_account_id = ?) AND user_id = ?');
    $t->execute([$id, $id, $userId]);
    $b = $db->prepare('SELECT COUNT(*) c FROM bills WHERE account_id = ? AND user_id = ?');
    $b->execute([$id, $userId]);
    sendSuccess(['transactions' => (int)$t->fetch()['c'], 'bills' => (int)$b->fetch()['c']]);
}

if (methodIs('GET') && !empty($_GET['people'])) {
    // Udhaar: everyone you've lent to or borrowed from. Positive balance = they owe you.
    $stmt = $db->prepare("SELECT a.*, (SELECT MAX(t.txn_date) FROM transactions t WHERE t.user_id = a.user_id AND (t.account_id = a.id OR t.to_account_id = a.id)) AS last_txn
                          FROM accounts a WHERE a.user_id = ? AND a.type = 'person' AND a.is_archived = 0 ORDER BY a.name ASC");
    $stmt->execute([$userId]);
    sendSuccess(['people' => $stmt->fetchAll()]);
}

if (methodIs('GET')) {
    // ?archived=1 lists the archived (hidden) accounts instead, so they can be restored or deleted.
    // People (udhaar) have their own list above and never show up as accounts.
    $archived = !empty($_GET['archived']) ? 1 : 0;
    $stmt = $db->prepare("SELECT * FROM accounts WHERE user_id = ? AND is_archived = ? AND type <> 'person' ORDER BY id ASC");
    $stmt->execute([$userId, $archived]);
    sendSuccess(['accounts' => $stmt->fetchAll()]);
}

if (methodIs('POST')) {
    $b = jsonInput();
    $name = cleanStr($b['name'] ?? null, 100);
    $type = in_array($b['type'] ?? '', ['cash','bank','credit_card','wallet','upi','other','person'], true) ? $b['type'] : 'other';
    $opening = (float)($b['opening_balance'] ?? 0);
    if (!$name) sendError('Account name is required.', 422);

    $stmt = $db->prepare('INSERT INTO accounts (user_id, name, type, bank_group, exclude_from_totals, opening_balance, current_balance, color) VALUES (?,?,?,?,?,?,?,?)');
    $stmt->execute([$userId, $name, $type, cleanStr($b['bank_group'] ?? null, 60) ?: null, (int)!empty($b['exclude_from_totals']), $opening, $opening, cleanStr($b['color'] ?? '#3B5BA9', 20)]);
    sendSuccess(['id' => (int)$db->lastInsertId()], 201);
}

if (methodIs('PUT')) {
    $b = jsonInput();
    $id = (int)($b['id'] ?? 0);
    if (!$id) sendError('Account id is required.', 422);

    $stmt = $db->prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    if (!$stmt->fetch()) sendError('Account not found.', 404);

    $fields = []; $params = [];
    foreach (['name' => 100, 'color' => 20] as $f => $len) {
        if (isset($b[$f])) { $fields[] = "$f = ?"; $params[] = cleanStr($b[$f], $len); }
    }
    if (isset($b['type']) && in_array($b['type'], ['cash','bank','credit_card','wallet','upi','other','person'], true)) {
        $fields[] = 'type = ?'; $params[] = $b['type'];
    }
    // Empty string / null takes the account out of its bank group.
    if (array_key_exists('bank_group', $b)) { $fields[] = 'bank_group = ?'; $params[] = cleanStr($b['bank_group'], 60) ?: null; }
    if (array_key_exists('exclude_from_totals', $b)) { $fields[] = 'exclude_from_totals = ?'; $params[] = (int)!empty($b['exclude_from_totals']); }
    if (isset($b['is_archived'])) { $fields[] = 'is_archived = ?'; $params[] = (int)!!$b['is_archived']; }
    if (!$fields) sendError('Nothing to update.', 422);

    $params[] = $id; $params[] = $userId;
    $db->prepare('UPDATE accounts SET ' . implode(', ', $fields) . ' WHERE id = ? AND user_id = ?')->execute($params);
    sendSuccess([]);
}

if (methodIs('DELETE')) {
    $id = (int)($_GET['id'] ?? 0);
    if (!$id) sendError('Account id is required.', 422);
    $stmt = $db->prepare('SELECT COUNT(*) c FROM transactions WHERE (account_id = ? OR to_account_id = ?) AND user_id = ?');
    $stmt->execute([$id, $id, $userId]);
    if ((int)$stmt->fetch()['c'] > 0) {
        // Soft-delete (archive) instead of hard delete to protect transaction history.
        $db->prepare('UPDATE accounts SET is_archived = 1 WHERE id = ? AND user_id = ?')->execute([$id, $userId]);
        sendSuccess(['archived' => true]);
    }
    $db->prepare('DELETE FROM accounts WHERE id = ? AND user_id = ?')->execute([$id, $userId]);
    sendSuccess(['deleted' => true]);
}

sendError('Method not allowed', 405);
