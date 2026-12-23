<?php
// Maps to `requests` and `request_timeline`.
//
// Status and type are stored in the DB using the DBML's original enum
// spelling (snake_case: on_going, completed) but request-store.js — and
// every page built on top of it — uses the display spelling directly
// (On-going, Complete). The STATUS_TO_JS / STATUS_TO_DB maps below are the
// one place that translation happens, so no controller has to think about
// it twice.

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Auth.php';

class RequestModel
{
    public const STATUS_TO_JS = ['pending' => 'Pending', 'on_going' => 'On-going', 'completed' => 'Complete'];
    public const STATUS_TO_DB = ['Pending' => 'pending', 'On-going' => 'on_going', 'Complete' => 'completed'];

    /** @param string $scope 'mine' | 'queue' (pending+on_going) | 'all' */
    public static function all(string $scope, ?int $staffUserId = null): array
    {
        $db = Database::connection();
        $sql = "SELECT r.*, o.name AS office_name, ra.archived_at AS role_archived_at
                FROM requests r JOIN offices o ON o.id = r.office_id
                LEFT JOIN request_archives ra ON ra.request_id = r.id AND ra.role = :arole";
        $where = [];
        $params = ['arole' => Auth::user()['role'] ?? ''];

        if ($scope === 'mine' && $staffUserId !== null) {
            $where[] = 'r.received_by = :uid';
            $params['uid'] = $staffUserId;
        }
        if ($scope === 'queue') {
            $where[] = "r.status IN ('pending', 'on_going')";
        }
        if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
        $sql .= ' ORDER BY r.deadline_at ASC';

        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    /**
     * Public board (no login). Open requests only, and only the columns the
     * public may see. Rows hidden with show_on_public_board = 0 are skipped.
     */
    /**
     * Counts only, for the public board: how many are Pending / On-going / Completed,
     * and how the completed ones were released. Nothing about any single request.
     */
    public static function publicSummary(): array
    {
        $db = Database::connection();
        $rows = $db->query(
            "SELECT r.status, rel.delivery_method AS method, COUNT(*) AS n
               FROM requests r LEFT JOIN releases rel ON rel.request_id = r.id
              WHERE r.show_on_public_board = 1
              GROUP BY r.status, rel.delivery_method"
        )->fetchAll();
        $out = ['pending' => 0, 'ongoing' => 0, 'completed' => 0, 'released' => ['link' => 0, 'email' => 0, 'hand' => 0]];
        foreach ($rows as $r) {
            $n = (int) $r['n'];
            if ($r['status'] === 'pending') $out['pending'] += $n;
            elseif ($r['status'] === 'on_going') $out['ongoing'] += $n;
            elseif ($r['status'] === 'completed') {
                $out['completed'] += $n;
                $k = ['secure_download_link' => 'link', 'official_email' => 'email', 'hand_over' => 'hand'][$r['method']] ?? null;
                if ($k) $out['released'][$k] += $n;
            }
        }
        return $out;
    }

    public static function publicBoard(): array
    {
        $db = Database::connection();
        return $db->query(
            "SELECT r.reference_no, o.name AS office_name, r.type, r.status, r.deadline_at,
                    rv.priority_mode
               FROM requests r
               JOIN offices o ON o.id = r.office_id
          LEFT JOIN request_reviews rv ON rv.request_id = r.id
              WHERE r.status IN ('pending', 'on_going')
                AND r.show_on_public_board = 1
              ORDER BY r.deadline_at ASC"
        )->fetchAll();
    }

    public static function find(string $ref): ?array
    {
        $db = Database::connection();
        $stmt = $db->prepare(
            "SELECT r.*, o.name AS office_name, ra.archived_at AS role_archived_at
               FROM requests r JOIN offices o ON o.id = r.office_id
               LEFT JOIN request_archives ra ON ra.request_id = r.id AND ra.role = :arole
              WHERE r.reference_no = :ref LIMIT 1"
        );
        $stmt->execute(['ref' => $ref, 'arole' => Auth::user()['role'] ?? '']);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    private static function nextReferenceNo(): string
    {
        $db = Database::connection();
        $year = date('Y');
        $stmt = $db->prepare(
            "SELECT reference_no FROM requests
             WHERE reference_no LIKE :pattern
             ORDER BY CAST(SUBSTRING_INDEX(reference_no, '-', -1) AS UNSIGNED) DESC LIMIT 1"
        );
        $stmt->execute(['pattern' => "OPPDC-$year-%"]);
        $last = $stmt->fetchColumn();
        $next = $last ? ((int) substr($last, strrpos($last, '-') + 1)) + 1 : 1;
        return "OPPDC-$year-" . str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }

    /** Today in the office's timezone, as YYYY-MM-DD. */
    public static function today(): string
    {
        return (new DateTime('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    }

    /** A real calendar date (YYYY-MM-DD), not earlier than the date received. */
    public static function validProposalDate($date, string $received): bool
    {
        if (!is_string($date) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $m)) return false;
        return checkdate((int) $m[2], (int) $m[3], (int) $m[1]) && $date >= $received;
    }

    /** One month after a date. When that month is shorter, its last day is used (Jan 31 -> Feb 28). */
    private static function addMonth(string $date): string
    {
        [$y, $m, $d] = array_map('intval', explode('-', $date));
        if (++$m > 12) { $m = 1; $y++; }
        $last = (int) date('t', mktime(12, 0, 0, $m, 1, $y));
        return sprintf('%04d-%02d-%02d', $y, $m, min($d, $last));
    }

    /**
     * Due at 5:00 PM on the date proposed. If the date proposed is the same as
     * the date received, due 1 month after the date received.
     */
    public static function deadlineFrom(string $proposed, string $received): string
    {
        return ($proposed > $received ? $proposed : self::addMonth($received)) . ' 17:00:00';
    }

    /** Staff intake (receive.js). Returns the new reference_no. */
    public static function create(array $d, int $receivedBy): string
    {
        $db = Database::connection();
        $officeId = Office::findOrCreateByName($d['office']);
        $ref = self::nextReferenceNo();

        $stmt = $db->prepare(
            'INSERT INTO requests
                (reference_no, office_id, contact_person, description, type, is_sensitive,
                 status, proposal_date, deadline_at, received_at, received_by, forwarded_at, intake_step)
             VALUES
                (:ref, :office_id, :contact, :desc, :type, :sensitive,
                 \'pending\', :proposal, :deadline, NOW(), :received_by, NOW(), 3)'
        );
        $stmt->execute([
            'ref'         => $ref,
            'office_id'   => $officeId,
            'contact'     => $d['contact'] ?: null,
            'desc'        => $d['desc'],
            'type'        => $d['type'],
            'sensitive'   => !empty($d['sensitive']) ? 1 : 0,
            'proposal'    => $d['proposalDate'],
            'deadline'    => self::deadlineFrom($d['proposalDate'], self::today()),
            'received_by' => $receivedBy,
        ]);

        self::addTimeline($ref, 'Request recorded by Staff', $receivedBy, null, 'pending');
        self::addTimeline($ref, 'Forwarded to Manager for review', $receivedBy);
        return $ref;
    }

    /** Staff editing their own submission (submissions.js), while still editable. */
    public static function update(string $ref, array $d, int $actorId): void
    {
        $db = Database::connection();
        $officeId = Office::findOrCreateByName($d['office']);

        // The deadline only moves when the proposal date itself is changed, so editing other
        // details of an older request leaves its deadline as it was.
        $row = self::find($ref);
        $current = $row['proposal_date'] ?? date('Y-m-d', strtotime($row['received_at']));
        $deadline = $d['proposalDate'] === $current ? $row['deadline_at'] : self::deadlineFrom($d['proposalDate'], date('Y-m-d', strtotime($row['received_at'])));

        $db->prepare(
            'UPDATE requests SET office_id = :office_id, contact_person = :contact,
                                  description = :desc, type = :type, is_sensitive = :sensitive,
                                  proposal_date = :proposal, deadline_at = :deadline, updated_at = NOW()
             WHERE reference_no = :ref'
        )->execute([
            'office_id' => $officeId,
            'contact'   => $d['contact'] ?: null,
            'desc'      => $d['desc'] ?: null,
            'type'      => $d['type'],
            'sensitive' => !empty($d['sensitive']) ? 1 : 0,
            'proposal'  => $d['proposalDate'],
            'deadline'  => $deadline,
            'ref'       => $ref,
        ]);
        self::addTimeline($ref, 'Edited request details', $actorId);
    }

    /** Archive / restore from Staff's My Submissions. Only hides it from their active list. */
    public static function setArchived(string $ref, bool $archived, int $actorId): void
    {
        $db = Database::connection();
        if ($archived) {
            $db->prepare('UPDATE requests SET archived_at = NOW(), archived_by = :by WHERE reference_no = :ref')
               ->execute(['by' => $actorId, 'ref' => $ref]);
        } else {
            $db->prepare('UPDATE requests SET archived_at = NULL, archived_by = NULL WHERE reference_no = :ref')
               ->execute(['ref' => $ref]);
        }
    }

    /** Manager / Admin archive: their own list only, never changes the request. */
    public static function setRoleArchived(string $ref, string $role, bool $archived, int $actorId): void
    {
        $db = Database::connection();
        $id = (int) $db->query('SELECT id FROM requests WHERE reference_no = ' . $db->quote($ref))->fetchColumn();
        $db->prepare('DELETE FROM request_archives WHERE request_id = :id AND role = :role')
           ->execute(['id' => $id, 'role' => $role]);
        if ($archived) {
            $db->prepare('INSERT INTO request_archives (request_id, role, archived_at, archived_by) VALUES (:id, :role, NOW(), :by)')
               ->execute(['id' => $id, 'role' => $role, 'by' => $actorId]);
        }
    }

    public static function setStatus(string $ref, string $dbStatus, int $actorId, string $timelineText, ?string $fromDbStatus = null): void
    {
        $db = Database::connection();
        $extra = $dbStatus === 'completed' ? ', completed_at = NOW()' : '';
        $db->prepare("UPDATE requests SET status = :status $extra WHERE reference_no = :ref")
           ->execute(['status' => $dbStatus, 'ref' => $ref]);
        self::addTimeline($ref, $timelineText, $actorId, $fromDbStatus, $dbStatus);
    }

    public static function timeline(string $ref): array
    {
        $db = Database::connection();
        $stmt = $db->prepare(
            'SELECT event, occurred_at FROM request_timeline
             JOIN requests r ON r.id = request_timeline.request_id
             WHERE r.reference_no = :ref ORDER BY occurred_at ASC'
        );
        $stmt->execute(['ref' => $ref]);
        return $stmt->fetchAll();
    }

    public static function addTimeline(string $ref, string $event, int $actorId, ?string $fromStatus = null, ?string $toStatus = null): void
    {
        $db = Database::connection();
        $db->prepare(
            'INSERT INTO request_timeline (request_id, event, from_status, to_status, actor_id)
             SELECT id, :event, :from_status, :to_status, :actor_id FROM requests WHERE reference_no = :ref'
        )->execute([
            'event' => $event, 'from_status' => $fromStatus, 'to_status' => $toStatus,
            'actor_id' => $actorId, 'ref' => $ref,
        ]);
    }

    /** Epoch milliseconds, matching every date the frontend already works with. */
    public static function toMs(?string $datetime): ?int
    {
        return $datetime ? strtotime($datetime) * 1000 : null;
    }
}
