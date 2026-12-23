<?php
// Public Request Monitoring Board: read-only, NO login.
//
// Anyone outside the office (requesting offices, the public) can open
// /board and see where requests stand. Only these fields ever leave the
// server: reference no., requesting office, request type, status, deadline.
// Staff names, contact persons, descriptions, attachments and the
// "sensitive" flag are never selected here, so they cannot leak by accident.
//
// Deliberately does NOT call Auth::*. Do not add session data to this
// response.

require_once __DIR__ . '/../models/RequestModel.php';

class PublicBoardController
{
    public static function index(): void
    {
        try {
            $rows = RequestModel::publicBoard();
            $summary = RequestModel::publicSummary();
        } catch (Throwable $e) {
            error_log('Public board failed: ' . $e->getMessage());
            self::respond(503, ['error' => 'The board is temporarily unavailable.']);
            return;
        }

        self::respond(200, [
            // lets the browser correct for a wrong clock on the viewer's device
            'now'      => time() * 1000,
            'requests' => array_map([self::class, 'toPublic'], $rows),
            'summary'  => $summary,
        ]);
    }

    /** The only shape the public ever receives. */
    public static function toPublic(array $row): array
    {
        return [
            'ref'      => $row['reference_no'],
            'office'   => $row['office_name'],
            'type'     => $row['type'] === 'dataset' ? 'Dataset' : 'Other data transaction',
            'status'   => $row['status'] === 'on_going' ? 'On-going' : 'Pending',
            'deadline' => RequestModel::toMs($row['deadline_at']),
            // the Manager's Urgent / Not urgent decision, same rule as the staff board
            'priorityMode' => $row['priority_mode'] === 'urgent' ? 'urgent'
                : ($row['priority_mode'] === 'not_urgent' ? 'notUrgent' : 'auto'),
        ];
    }

    private static function respond(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        // short shared cache so a busy public page cannot hammer the database
        header('Cache-Control: public, max-age=15');
        echo json_encode($data);
    }
}
