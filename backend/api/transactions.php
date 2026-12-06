<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../utils/helpers.php';

applyCors();
$db = getDb();
$userId = requireAuth();

/** Apply (or reverse, with $reverse=true) the balance effect of a transaction row. */
function applyBalanceEffect(PDO $db, array $txn, bool $reverse = false): void
{
    $sign = $reverse ? -1 : 1;
    $amount = (float) $txn['amount'];
    $userId = $txn['user_id'];

    if ($txn['type'] === 'income' && $txn['account_id']) {
        $db->prepare('UPDATE accounts SET current_balance = current_balance + ? WHERE id = ? AND user_id = ?')
           ->execute([$sign * $amount, $txn['account_id'], $userId]);
    } elseif ($txn['type'] === 'expense' && $txn['account_id']) {
        $db->prepare('UPDATE accounts SET current_balance = current_balance - ? WHERE id = ? AND user_id = ?')
           ->execute([$sign * $amount, $txn['account_id'], $userId]);
    } elseif ($txn['type'] === 'transfer') {
        if ($txn['account_id']) {
            $db->prepare('UPDATE accounts SET current_balance = current_balance - ? WHERE id = ? AND user_id = ?')
               ->execute([$sign * $amount, $txn['account_id'], $userId]);
        }
        if ($txn['to_account_id']) {
            $db->prepare('UPDATE accounts SET current_balance = current_balance + ? WHERE id = ? AND user_id = ?')
               ->execute([$sign * $amount, $txn['to_account_id'], $userId]);
        }
    }
}

// ownsAccount / ownsCategory / ownsGroup now live in utils/helpers.php (shared with budgets.php).

// ---------------------------------------------------------------
// GET: list with filters + pagination
// ---------------------------------------------------------------
if (methodIs('GET')) {
    // Every column here is qualified with t. — accounts is joined in twice (source +
    // destination), and both copies also have user_id/type columns, so an unqualified
    // "user_id = ?"/"type = ?" is ambiguous the moment the query joins accounts at all.
    $where = ['t.user_id = ?'];
    $params = [$userId];

    if (!empty($_GET['type']) && in_array($_GET['type'], ['income','expense','transfer'], true)) {
        $where[] = 't.type = ?'; $params[] = $_GET['type'];
    }
    if (!empty($_GET['expense_group_id'])) { $where[] = 't.expense_group_id = ?'; $params[] = (int)$_GET['expense_group_id']; }
    if (!empty($_GET['category_id'])) { $where[] = 't.category_id = ?'; $params[] = (int)$_GET['category_id']; }
    // One account, or several (e.g. every sub-account of a bank: account_ids=48,49,50).
    $accIds = [];
    if (!empty($_GET['account_id'])) $accIds = [(int)$_GET['account_id']];
    elseif (!empty($_GET['account_ids'])) $accIds = array_values(array_filter(array_map('intval', explode(',', (string)$_GET['account_ids']))));
    $accIn = $accIds ? implode(',', array_fill(0, count($accIds), '?')) : '';
    if ($accIds) {
        $where[] = "(t.account_id IN ($accIn) OR t.to_account_id IN ($accIn))";
        array_push($params, ...$accIds, ...$accIds);
    }
    if (!empty($_GET['payment_method'])) { $where[] = 't.payment_method = ?'; $params[] = cleanStr($_GET['payment_method'], 60); }
    if (!empty($_GET['date_from'])) { $where[] = 't.txn_date >= ?'; $params[] = $_GET['date_from'] . ' 00:00:00'; }
    if (!empty($_GET['date_to'])) { $where[] = 't.txn_date <= ?'; $params[] = $_GET['date_to'] . ' 23:59:59'; }
    if (isset($_GET['amount_min']) && $_GET['amount_min'] !== '') { $where[] = 't.amount >= ?'; $params[] = (float)$_GET['amount_min']; }
    if (isset($_GET['amount_max']) && $_GET['amount_max'] !== '') { $where[] = 't.amount <= ?'; $params[] = (float)$_GET['amount_max']; }
    if (!empty($_GET['tag'])) { $where[] = 't.tags LIKE ?'; $params[] = '%' . cleanStr($_GET['tag'], 50) . '%'; }
    if (!empty($_GET['search'])) { $where[] = '(t.description LIKE ? OR t.notes LIKE ?)'; $s = '%' . cleanStr($_GET['search'], 100) . '%'; $params[] = $s; $params[] = $s; }

    $limit = min(max((int)($_GET['limit'] ?? 25), 1), 500);
    $page = max((int)($_GET['page'] ?? 1), 1);
    $offset = ($page - 1) * $limit;

    $whereSql = implode(' AND ', $where);

    $countStmt = $db->prepare("SELECT COUNT(*) c FROM transactions t WHERE $whereSql");
    $countStmt->execute($params);
    $total = (int) $countStmt->fetch()['c'];

    // Totals for everything that matches (not just this page). With an account filter, transfers count
    // as money in/out of those accounts; without one they only move money, so they're left out.
    // "Don't count" accounts (e.g. Bonus) are left out of income/expense unless you filter to them.
    if ($accIds) {
        $sumSql = "SELECT
            COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount END), 0) income,
            COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount END), 0) expense,
            COALESCE(SUM(CASE WHEN t.type = 'transfer' AND t.to_account_id IN ($accIn) AND t.account_id NOT IN ($accIn) THEN t.amount END), 0) transfer_in,
            COALESCE(SUM(CASE WHEN t.type = 'transfer' AND t.account_id IN ($accIn) AND t.to_account_id NOT IN ($accIn) THEN t.amount END), 0) transfer_out
            FROM transactions t WHERE $whereSql";
        $sumParams = [...$accIds, ...$accIds, ...$accIds, ...$accIds, ...$params];
    } else {
        $counted = 't.account_id NOT IN (SELECT id FROM accounts WHERE exclude_from_totals = 1)';
        $sumSql = "SELECT
            COALESCE(SUM(CASE WHEN t.type = 'income' AND $counted THEN t.amount END), 0) income,
            COALESCE(SUM(CASE WHEN t.type = 'expense' AND $counted THEN t.amount END), 0) expense,
            0 transfer_in, 0 transfer_out
            FROM transactions t WHERE $whereSql";
        $sumParams = $params;
    }
    $sumStmt = $db->prepare($sumSql);
    $sumStmt->execute($sumParams);
    $summary = array_map('floatval', $sumStmt->fetch());

    $order = [
        'oldest' => 't.txn_date ASC, t.id ASC',
        'amount_desc' => 't.amount DESC, t.txn_date DESC',
        'amount_asc' => 't.amount ASC, t.txn_date DESC',
    ][$_GET['sort'] ?? ''] ?? 't.txn_date DESC, t.id DESC';

    $sql = "SELECT t.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon,
                   g.name AS group_name, g.color AS group_color,
                   a.name AS account_name, ta.name AS to_account_name
            FROM transactions t
            LEFT JOIN categories c ON c.id = t.category_id
            LEFT JOIN expense_groups g ON g.id = t.expense_group_id
            LEFT JOIN accounts a ON a.id = t.account_id
            LEFT JOIN accounts ta ON ta.id = t.to_account_id
            WHERE $whereSql
            ORDER BY $order
            LIMIT $limit OFFSET $offset";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);

    sendSuccess(['transactions' => $stmt->fetchAll(), 'total' => $total, 'page' => $page, 'limit' => $limit, 'summary' => $summary]);
}

// ---------------------------------------------------------------
// POST ?action=bulk — body: ids[], op: 'delete' | 'move' (+ account_id)
// Move puts income/expense entries in another account; transfers are skipped (edit those one by one).
// ---------------------------------------------------------------
if (methodIs('POST') && ($_GET['action'] ?? '') === 'bulk') {
    $b = jsonInput();
    $ids = array_values(array_unique(array_filter(array_map('intval', (array)($b['ids'] ?? [])))));
    $op = $b['op'] ?? '';
    if (!$ids) sendError('Select at least one entry.', 422);
    if (count($ids) > 1000) sendError('Too many entries at once (max 1000).', 422);
    if (!in_array($op, ['delete', 'move'], true)) sendError('Unknown bulk action.', 422);
    $target = (int)($b['account_id'] ?? 0);
    if ($op === 'move' && (!$target || !ownsAccount($db, $userId, $target))) sendError('Choose the account to move to.', 422);

    $in = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $db->prepare("SELECT * FROM transactions WHERE user_id = ? AND id IN ($in)");
    $stmt->execute([$userId, ...$ids]);
    $rows = $stmt->fetchAll();

    $done = 0; $skipped = 0;
    $db->beginTransaction();
    try {
        foreach ($rows as $row) {
            if ($op === 'delete') {
                applyBalanceEffect($db, $row, true);
                $db->prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')->execute([$row['id'], $userId]);
                $done++;
                continue;
            }
            if ($row['type'] === 'transfer' || (int)$row['account_id'] === $target) { $skipped++; continue; }
            applyBalanceEffect($db, $row, true);
            $db->prepare('UPDATE transactions SET account_id = ? WHERE id = ? AND user_id = ?')->execute([$target, $row['id'], $userId]);
            applyBalanceEffect($db, ['user_id' => $userId, 'type' => $row['type'], 'amount' => $row['amount'], 'account_id' => $target, 'to_account_id' => null]);
            $done++;
        }
        $db->commit();
    } catch (Exception $e) {
        $db->rollBack();
        sendError('Could not update the selected entries.', 500);
    }
    sendSuccess(['done' => $done, 'skipped' => $skipped, 'not_found' => count($ids) - count($rows)]);
}

// ---------------------------------------------------------------
// POST: create
// ---------------------------------------------------------------
if (methodIs('POST')) {
    $b = jsonInput();
    $type = $b['type'] ?? '';
    if (!in_array($type, ['income','expense','transfer'], true)) sendError('type must be income, expense, or transfer.', 422);

    $amount = (float)($b['amount'] ?? 0);
    if ($amount <= 0) sendError('Amount must be greater than zero.', 422);

    $accountId = isset($b['account_id']) ? (int)$b['account_id'] : null;
    $toAccountId = isset($b['to_account_id']) ? (int)$b['to_account_id'] : null;

    if ($type === 'transfer') {
        if (!$accountId || !$toAccountId) sendError('Transfers require both account_id and to_account_id.', 422);
        if ($accountId === $toAccountId) sendError('Source and destination accounts must be different.', 422);
    } else {
        if (!$accountId) sendError('account_id is required.', 422);
    }
    $categoryId = isset($b['category_id']) ? (int)$b['category_id'] : null;
    // empty()/0/null all mean "no group" — never cast to (int)0, which would fail the
    // expense_group_id foreign key (no group has id 0).
    $expenseGroupId = !empty($b['expense_group_id']) ? (int)$b['expense_group_id'] : null;

    if (!ownsAccount($db, $userId, $accountId) || !ownsAccount($db, $userId, $toAccountId)) {
        sendError('Account not found.', 404);
    }
    if (!ownsCategory($db, $userId, $categoryId)) sendError('Category not found.', 404);
    if (!ownsGroup($db, $userId, $expenseGroupId)) sendError('Expense group not found.', 404);

    $txnDate = cleanStr($b['txn_date'] ?? null, 30) ?: date('Y-m-d H:i:s');

    $db->beginTransaction();
    try {
        $stmt = $db->prepare('INSERT INTO transactions
            (user_id, type, amount, expense_group_id, category_id, account_id, to_account_id, payment_method, txn_date, description, notes, receipt_path, tags)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
        $stmt->execute([
            $userId, $type, $amount,
            $expenseGroupId, $categoryId,
            $accountId, $toAccountId,
            cleanStr($b['payment_method'] ?? null, 60), $txnDate,
            cleanStr($b['description'] ?? null, 255), cleanStr($b['notes'] ?? null, 2000),
            cleanStr($b['receipt_path'] ?? null, 255), cleanStr($b['tags'] ?? null, 255),
        ]);
        $id = (int) $db->lastInsertId();
        applyBalanceEffect($db, ['user_id' => $userId, 'type' => $type, 'amount' => $amount, 'account_id' => $accountId, 'to_account_id' => $toAccountId]);
        $db->commit();
        sendSuccess(['id' => $id], 201);
    } catch (Exception $e) {
        $db->rollBack();
        sendError('Could not save transaction.', 500);
    }
}

// ---------------------------------------------------------------
// PUT: update (reverse old effect, apply new effect)
// ---------------------------------------------------------------
if (methodIs('PUT')) {
    $b = jsonInput();
    $id = (int)($b['id'] ?? 0);
    if (!$id) sendError('Transaction id is required.', 422);

    $stmt = $db->prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    $old = $stmt->fetch();
    if (!$old) sendError('Transaction not found.', 404);

    $type = $b['type'] ?? $old['type'];
    $amount = isset($b['amount']) ? (float)$b['amount'] : (float)$old['amount'];
    $accountId = array_key_exists('account_id', $b) ? (int)$b['account_id'] : $old['account_id'];
    $toAccountId = array_key_exists('to_account_id', $b) ? (int)$b['to_account_id'] : $old['to_account_id'];
    // null/0 means "no category" — never (int)-cast it to 0, which fails the category FK.
    $categoryId = array_key_exists('category_id', $b)
        ? (!empty($b['category_id']) ? (int)$b['category_id'] : null)
        : $old['category_id'];
    $expenseGroupId = array_key_exists('expense_group_id', $b)
        ? (!empty($b['expense_group_id']) ? (int)$b['expense_group_id'] : null)
        : $old['expense_group_id'];
    if (!in_array($type, ['income','expense','transfer'], true)) sendError('type must be income, expense, or transfer.', 422);
    if ($amount <= 0) sendError('Amount must be greater than zero.', 422);
    if ($type === 'transfer') {
        if (!$accountId || !$toAccountId) sendError('Transfers need both a from and a to account.', 422);
        if ((int)$accountId === (int)$toAccountId) sendError('Source and destination accounts must be different.', 422);
        $categoryId = null;
    } else {
        if (!$accountId) sendError('account_id is required.', 422);
        $toAccountId = null;
    }
    if (!ownsAccount($db, $userId, $accountId) || !ownsAccount($db, $userId, $toAccountId)) sendError('Account not found.', 404);
    if (!ownsCategory($db, $userId, $categoryId)) sendError('Category not found.', 404);
    if (!ownsGroup($db, $userId, $expenseGroupId)) sendError('Expense group not found.', 404);

    $db->beginTransaction();
    try {
        applyBalanceEffect($db, $old, true); // reverse old

        $fields = ['type = ?', 'amount = ?', 'account_id = ?', 'to_account_id = ?', 'category_id = ?', 'expense_group_id = ?'];
        $params = [$type, $amount, $accountId, $toAccountId, $categoryId, $expenseGroupId];
        if (array_key_exists('payment_method', $b)) { $fields[] = 'payment_method = ?'; $params[] = cleanStr($b['payment_method'], 60); }
        if (array_key_exists('txn_date', $b)) { $fields[] = 'txn_date = ?'; $params[] = cleanStr($b['txn_date'], 30); }
        if (array_key_exists('description', $b)) { $fields[] = 'description = ?'; $params[] = cleanStr($b['description'], 255); }
        if (array_key_exists('notes', $b)) { $fields[] = 'notes = ?'; $params[] = cleanStr($b['notes'], 2000); }
        if (array_key_exists('receipt_path', $b)) { $fields[] = 'receipt_path = ?'; $params[] = cleanStr($b['receipt_path'], 255); }
        if (array_key_exists('tags', $b)) { $fields[] = 'tags = ?'; $params[] = cleanStr($b['tags'], 255); }
        $params[] = $id; $params[] = $userId;
        $db->prepare('UPDATE transactions SET ' . implode(', ', $fields) . ' WHERE id = ? AND user_id = ?')->execute($params);

        applyBalanceEffect($db, ['user_id' => $userId, 'type' => $type, 'amount' => $amount, 'account_id' => $accountId, 'to_account_id' => $toAccountId]); // apply new
        $db->commit();
        sendSuccess([]);
    } catch (Exception $e) {
        $db->rollBack();
        sendError('Could not update transaction.', 500);
    }
}

// ---------------------------------------------------------------
// DELETE: reverse balance effect then remove
// ---------------------------------------------------------------
if (methodIs('DELETE')) {
    $id = (int)($_GET['id'] ?? 0);
    if (!$id) sendError('Transaction id is required.', 422);

    $stmt = $db->prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    $old = $stmt->fetch();
    if (!$old) sendError('Transaction not found.', 404);

    $db->beginTransaction();
    try {
        applyBalanceEffect($db, $old, true);
        $db->prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')->execute([$id, $userId]);
        $db->commit();
        sendSuccess(['deleted' => true]);
    } catch (Exception $e) {
        $db->rollBack();
        sendError('Could not delete transaction.', 500);
    }
}

sendError('Method not allowed', 405);
