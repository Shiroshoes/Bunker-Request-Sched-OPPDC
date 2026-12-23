<?php
// Backs manager/review/review.js: save schedule, mark On-going.
// Manager and Admin only — matches "Review, schedule, set priority" being
// Manager/Admin-only in privacy-access.html's capability table.

require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../core/Audit.php';
require_once __DIR__ . '/../models/RequestModel.php';
require_once __DIR__ . '/../models/ReviewModel.php';

class ReviewController
{
    private const ROLE_LABEL = 'Review & Scheduling';

    /** "Save schedule" — doesn't change status, matches review.js's save() */
    public static function save(array $params): void
    {
        Auth::requireRole('manager', 'admin');
        $actor = Auth::user();
        $row = self::findOr404($params['ref']);
        if (!$row) return;

        $d = json_decode(file_get_contents('php://input'), true) ?? [];
        $d = self::autoSchedule($row, $d);

        $modeChanged = self::priorityChanged($row, $d);
        ReviewModel::upsert((int) $row['id'], $d, $actor['id']);

        if ($modeChanged) {
            Audit::log($actor['id'], 'Priority updated', 'request', (int) $row['id'], (int) $row['id'], null, null, null, self::ROLE_LABEL);
        }
        Audit::log($actor['id'], 'Updated schedule', 'request', (int) $row['id'], (int) $row['id'], null, null, null, self::ROLE_LABEL);
        self::respond(200, ['ok' => true]);
    }

    /** "Mark On-going" — requires every checklist item ticked, matches markOngoing() */
    public static function markOngoing(array $params): void
    {
        Auth::requireRole('manager', 'admin');
        $actor = Auth::user();
        $row = self::findOr404($params['ref']);
        if (!$row) return;

        $d = json_decode(file_get_contents('php://input'), true) ?? [];
        $d = self::autoSchedule($row, $d);

        $checks = $d['checks'] ?? [];
        if (count(array_filter($checks)) < 4) {
            self::respond(422, ['error' => 'Tick every checklist item before marking it On-going.']);
            return;
        }

        ReviewModel::upsert((int) $row['id'], $d, $actor['id']);
        RequestModel::setStatus($params['ref'], 'on_going', $actor['id'], 'Reviewed and scheduled by ' . self::who($actor), 'pending');
        RequestModel::addTimeline($params['ref'], 'Status set to On-going', $actor['id'], 'pending', 'on_going');
        Audit::log($actor['id'], 'Status set to On-going', 'request', (int) $row['id'], (int) $row['id'], null, null, null, self::ROLE_LABEL);

        self::respond(200, ['ok' => true]);
    }

    /** "Back to Pending": undo a mistaken On-going (only while nothing has been released). */
    public static function backToPending(array $params): void
    {
        Auth::requireRole('manager', 'admin');
        $actor = Auth::user();
        $row = self::findOr404($params['ref']);
        if (!$row) return;
        if ($row['status'] !== 'on_going') {
            self::respond(422, ['error' => $row['reference_no'] . ' is not On-going, so it cannot be moved back.']);
            return;
        }
        RequestModel::setStatus($params['ref'], 'pending', $actor['id'], 'Moved back to Pending by ' . self::who($actor), 'on_going');
        Audit::log($actor['id'], 'Status set back to Pending', 'request', (int) $row['id'], (int) $row['id'], null, null, null, self::ROLE_LABEL);
        self::respond(200, ['ok' => true]);
    }

    private static function who(array $actor): string
    {
        return $actor['role'] === 'admin' ? 'Admin' : 'Manager';
    }

    /**
     * The Manager does not type a schedule. Start = the proposal date,
     * target completion = the deadline (1 month later). Nobody is assigned.
     */
    private static function autoSchedule(array $row, array $d): array
    {
        $d['start']      = $row['proposal_date'] ?? date('Y-m-d', strtotime($row['received_at']));
        $d['target']     = date('Y-m-d', strtotime($row['deadline_at']));
        $d['targetTime'] = date('H:i', strtotime($row['deadline_at']));
        $d['assignee']   = '';
        return $d;
    }

    private static function priorityChanged(array $row, array $d): bool
    {
        $existing = ReviewModel::find((int) $row['id']);
        $currentJs = $existing ? (ReviewModel::PRIORITY_TO_JS[$existing['priority_mode']] ?? 'auto') : 'auto';
        return $currentJs !== ($d['priorityMode'] ?? 'auto');
    }

    private static function findOr404(string $ref): ?array
    {
        $row = RequestModel::find($ref);
        if (!$row) self::respond(404, ['error' => 'Request not found.']);
        return $row ?: null;
    }

    private static function respond(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
    }
}
