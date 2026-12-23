<?php
// Maps to `request_reviews` and `info_requests` — the data behind
// manager/review/review.js (checklist, priority, schedule, assignee).

require_once __DIR__ . '/../core/Database.php';

class ReviewModel
{
    public const PRIORITY_TO_JS = ['auto_by_deadline' => 'auto', 'urgent' => 'urgent', 'not_urgent' => 'notUrgent'];
    public const PRIORITY_TO_DB = ['auto' => 'auto_by_deadline', 'urgent' => 'urgent', 'notUrgent' => 'not_urgent'];

    /** "First Last" of the Staff member a request is assigned to, or '' */
    public static function assigneeName($userId): string
    {
        if (!$userId) return '';
        $db = Database::connection();
        $stmt = $db->prepare('SELECT first_name, last_name FROM users WHERE id = :id');
        $stmt->execute(['id' => $userId]);
        $u = $stmt->fetch();
        return $u ? trim($u['first_name'] . ' ' . $u['last_name']) : '';
    }

    public static function find(int $requestId): ?array
    {
        $db = Database::connection();
        $stmt = $db->prepare('SELECT * FROM request_reviews WHERE request_id = :id LIMIT 1');
        $stmt->execute(['id' => $requestId]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    /**
     * review.js's "Save schedule" writes the same fields whether or not a
     * review row exists yet for this request, so this always upserts rather
     * than requiring a separate "start reviewing" step.
     */
    public static function upsert(int $requestId, array $d, int $reviewedBy): void
    {
        $db = Database::connection();
        $existing = self::find($requestId);

        $checks = $d['checks'] ?? [false, false, false, false];
        $priorityDb = self::PRIORITY_TO_DB[$d['priorityMode'] ?? 'auto'] ?? 'auto_by_deadline';
        $target = ($d['target'] ?? '') !== ''
            ? date('Y-m-d H:i:s', strtotime($d['target'] . ' ' . ($d['targetTime'] ?: '00:00')))
            : null;
        $assignedTo = !empty($d['assignee']) ? self::findUserIdByFullName($d['assignee']) : null;

        $params = [
            'request_id' => $requestId,
            'reviewed_by' => $reviewedBy,
            'priority_mode' => $priorityDb,
            'is_urgent' => $priorityDb === 'urgent' ? 1 : 0,
            'chk1' => !empty($checks[0]) ? 1 : 0,
            'chk2' => !empty($checks[1]) ? 1 : 0,
            'chk3' => !empty($checks[2]) ? 1 : 0,
            'chk4' => !empty($checks[3]) ? 1 : 0,
            'start_date' => $d['start'] ?: null,
            'target' => $target,
            'assigned_to' => $assignedTo,
            'message' => $d['message'] ?? null,
            'notify' => !empty($d['notify']) ? 1 : 0,
        ];

        if ($existing) {
            $db->prepare(
                'UPDATE request_reviews SET
                    reviewed_by = :reviewed_by, priority_mode = :priority_mode, is_urgent = :is_urgent,
                    chk_details_complete = :chk1, chk_data_available = :chk2,
                    chk_sensitivity_checked = :chk3, chk_approved_for_processing = :chk4,
                    start_date = :start_date, target_completion_at = :target, assigned_to = :assigned_to,
                    message_to_office = :message, notify_on_status_change = :notify, updated_at = NOW()
                 WHERE request_id = :request_id'
            )->execute($params);
        } else {
            $db->prepare(
                'INSERT INTO request_reviews
                    (request_id, reviewed_by, priority_mode, is_urgent,
                     chk_details_complete, chk_data_available, chk_sensitivity_checked, chk_approved_for_processing,
                     start_date, target_completion_at, assigned_to, message_to_office, notify_on_status_change)
                 VALUES
                    (:request_id, :reviewed_by, :priority_mode, :is_urgent,
                     :chk1, :chk2, :chk3, :chk4,
                     :start_date, :target, :assigned_to, :message, :notify)'
            )->execute($params);
        }
    }

    /**
     * review.js currently sends the assignee as a typed display name (from a
     * <select> of active Staff), not an id. This matches on name, which is
     * fragile if two Staff share a name — switching the <select>'s value to
     * the Staff member's id instead of their name would remove this lookup
     * entirely and is worth doing whenever that page is next touched.
     */
    private static function findUserIdByFullName(string $fullName): ?int
    {
        $db = Database::connection();
        $stmt = $db->prepare(
            "SELECT id FROM users WHERE CONCAT(first_name, ' ', last_name) = :name AND role = 'staff' LIMIT 1"
        );
        $stmt->execute(['name' => $fullName]);
        $id = $stmt->fetchColumn();
        return $id ? (int) $id : null;
    }

    public static function addInfoRequest(int $requestId, string $message, int $requestedBy): void
    {
        $db = Database::connection();
        $db->prepare(
            'INSERT INTO info_requests (request_id, requested_by, message) VALUES (:id, :by, :msg)'
        )->execute(['id' => $requestId, 'by' => $requestedBy, 'msg' => $message]);
    }
}
