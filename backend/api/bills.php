<?php
/**
 * Upcoming Bills — recurring (or one-time) bill reminders.
 *
 *   GET                         list active bills (add ?all=1 to include finished one-time bills)
 *   POST                        create
 *   PUT                         update (body: id + fields)
 *   DELETE ?id=                 delete
 *   POST ?action=pay            body: id, [amount], [account_id], [paid_date], [category_id]
 *                               → records an expense transaction, then moves the bill to its next due date
 *                                 (one-time bills are marked finished)
 *   POST ?action=skip           body: id → moves to next due date without recording a payment
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../utils/helpers.php';

applyCors();
$db = getDb();
$userId = requireAuth();

const FREQUENCIES = ['once', 'monthly', 'quarterly', 'yearly'];

function validDate(?string $d): bool
{
    if (!$d || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) return false;
    [$y, $m, $day] = array_map('intval', explode('-', $d));
    return checkdate($m, $day, $y);
}

/**
 * Next due date after $current, keeping the bill's original day of month:
 * a bill due on the 31st falls on Feb 28/29, Apr 30, … and back to the 31st when the month has one.
 */
function advanceDueDate(string $current, string $frequency, int $dueDay): ?string
{
    $months = ['monthly' => 1, 'quarterly' => 3, 'yearly' => 12][$frequency] ?? 0;
    if ($months === 0) return null; // one-time
    $first = (new DateTimeImmutable(substr($current, 0, 7) . '-01'))->modify("+{$months} months");
    $day = min($dueDay, (int)$first->format('t'));
    return $first->format('Y-m-') . str_pad((string)$day, 2, '0', STR_PAD_LEFT);
}

function loadBill(PDO $db, int $userId, int $id): array
{
    $stmt = $db->prepare('SELECT * FROM bills WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    $bill = $stmt->fetch();
    if (!$bill) sendError('Bill not found.', 404);
    return $bill;
}

// ---------------------------------------------------------------
// GET: list
// ---------------------------------------------------------------
if (methodIs('GET')) {
    $where = 'b.user_id = ?' . (empty($_GET['all']) ? ' AND b.is_active = 1' : '');
    $stmt = $db->prepare("SELECT b.*, a.name AS account_name, c.name AS category_name
                          FROM bills b
                          LEFT JOIN accounts a ON a.id = b.account_id
                          LEFT JOIN categories c ON c.id = b.category_id
                          WHERE $where
                          ORDER BY b.is_active DESC, b.next_due_date ASC, b.id ASC");
    $stmt->execute([$userId]);
    sendSuccess(['bills' => $stmt->fetchAll(), 'today' => date('Y-m-d')]);
}

// ---------------------------------------------------------------
// POST ?action=pay / ?action=skip
// ---------------------------------------------------------------
if (methodIs('POST') && in_array($_GET['action'] ?? '', ['pay', 'skip'], true)) {
    $b = jsonInput();
    $bill = loadBill($db, $userId, (int)($b['id'] ?? 0));
    if (!$bill['is_active']) sendError('This bill is already finished.', 422);

    $next = advanceDueDate($bill['next_due_date'], $bill['frequency'], (int)$bill['due_day']);

    if ($_GET['action'] === 'skip') {
        if ($next === null) {
            $db->prepare('UPDATE bills SET is_active = 0 WHERE id = ? AND user_id = ?')->execute([$bill['id'], $userId]);
        } else {
            $db->prepare('UPDATE bills SET next_due_date = ? WHERE id = ? AND user_id = ?')->execute([$next, $bill['id'], $userId]);
        }
        sendSuccess(['next_due_date' => $next]);
    }

    $amount = isset($b['amount']) ? (float)$b['amount'] : (float)$bill['amount'];
    if ($amount <= 0) sendError('Amount must be greater than zero.', 422);
    $accountId = !empty($b['account_id']) ? (int)$b['account_id'] : ($bill['account_id'] ? (int)$bill['account_id'] : null);
    if (!$accountId) sendError('Choose the account this bill is paid from.', 422);
    if (!ownsAccount($db, $userId, $accountId)) sendError('Account not found.', 404);
    $categoryId = !empty($b['category_id']) ? (int)$b['category_id'] : ($bill['category_id'] ? (int)$bill['category_id'] : null);
    if (!ownsCategory($db, $userId, $categoryId)) sendError('Category not found.', 404);
    $paidDate = $b['paid_date'] ?? date('Y-m-d');
    if (!validDate($paidDate)) sendError('Invalid payment date.', 422);

    $db->beginTransaction();
    try {
        $db->prepare('INSERT INTO transactions (user_id, type, amount, category_id, account_id, txn_date, description, notes, tags)
                      VALUES (?, \'expense\', ?, ?, ?, ?, ?, ?, \'bill\')')
           ->execute([$userId, $amount, $categoryId, $accountId, $paidDate . ' 12:00:00', $bill['name'], $bill['notes']]);
        $txnId = (int)$db->lastInsertId();
        $db->prepare('UPDATE accounts SET current_balance = current_balance - ? WHERE id = ? AND user_id = ?')
           ->execute([$amount, $accountId, $userId]);
        if ($next === null) {
            $db->prepare('UPDATE bills SET is_active = 0, last_paid_date = ? WHERE id = ? AND user_id = ?')
               ->execute([$paidDate, $bill['id'], $userId]);
        } else {
            $db->prepare('UPDATE bills SET next_due_date = ?, last_paid_date = ? WHERE id = ? AND user_id = ?')
               ->execute([$next, $paidDate, $bill['id'], $userId]);
        }
        $db->commit();
        sendSuccess(['transaction_id' => $txnId, 'next_due_date' => $next]);
    } catch (Exception $e) {
        $db->rollBack();
        sendError('Could not record payment.', 500);
    }
}

// ---------------------------------------------------------------
// POST: create / PUT: update — shared validation
// ---------------------------------------------------------------
function billFields(PDO $db, int $userId, array $b, ?array $old = null): array
{
    $name = cleanStr($b['name'] ?? ($old['name'] ?? null), 120);
    if (!$name) sendError('Bill name is required.', 422);

    $amount = isset($b['amount']) ? (float)$b['amount'] : (float)($old['amount'] ?? 0);
    if ($amount <= 0) sendError('Amount must be greater than zero.', 422);

    $frequency = $b['frequency'] ?? ($old['frequency'] ?? 'monthly');
    if (!in_array($frequency, FREQUENCIES, true)) sendError('Invalid repeat option.', 422);

    $due = $b['next_due_date'] ?? ($old['next_due_date'] ?? null);
    if (!validDate($due)) sendError('Pick a valid due date.', 422);

    $accountId = array_key_exists('account_id', $b)
        ? (!empty($b['account_id']) ? (int)$b['account_id'] : null)
        : ($old['account_id'] ?? null);
    if (!ownsAccount($db, $userId, $accountId)) sendError('Account not found.', 404);

    $categoryId = array_key_exists('category_id', $b)
        ? (!empty($b['category_id']) ? (int)$b['category_id'] : null)
        : ($old['category_id'] ?? null);
    if (!ownsCategory($db, $userId, $categoryId)) sendError('Category not found.', 404);

    $remind = isset($b['remind_days_before']) ? (int)$b['remind_days_before'] : (int)($old['remind_days_before'] ?? 3);
    $remind = max(0, min(30, $remind));

    $notes = array_key_exists('notes', $b) ? cleanStr($b['notes'], 255) : ($old['notes'] ?? null);

    // The due date the user picks defines the day of month it repeats on.
    $dueDay = (int)substr($due, 8, 2);

    return [$name, $amount, $accountId, $categoryId, $frequency, $dueDay, $due, $remind, $notes];
}

if (methodIs('POST')) {
    $f = billFields($db, $userId, jsonInput());
    $db->prepare('INSERT INTO bills (name, amount, account_id, category_id, frequency, due_day, next_due_date, remind_days_before, notes, user_id)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
       ->execute([...$f, $userId]);
    sendSuccess(['id' => (int)$db->lastInsertId()], 201);
}

if (methodIs('PUT')) {
    $b = jsonInput();
    $old = loadBill($db, $userId, (int)($b['id'] ?? 0));
    $f = billFields($db, $userId, $b, $old);
    $db->prepare('UPDATE bills SET name = ?, amount = ?, account_id = ?, category_id = ?, frequency = ?, due_day = ?,
                         next_due_date = ?, remind_days_before = ?, notes = ?, is_active = 1
                  WHERE user_id = ? AND id = ?')
       ->execute([...$f, $userId, $old['id']]);
    sendSuccess([]);
}

if (methodIs('DELETE')) {
    $bill = loadBill($db, $userId, (int)($_GET['id'] ?? 0));
    $db->prepare('DELETE FROM bills WHERE id = ? AND user_id = ?')->execute([$bill['id'], $userId]);
    sendSuccess([]);
}

sendError('Method not allowed.', 405);
