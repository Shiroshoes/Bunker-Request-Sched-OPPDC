<?php
// Backs three pages at once, since they all read/write the same `requests`
// table: Staff's receive.js (create) and submissions.js (list + edit), and
// everyone's dashboard.js (list, read-only). review.js's queue also calls
// index() with ?scope=queue.

require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../core/Audit.php';
require_once __DIR__ . '/../core/DriveLink.php';
require_once __DIR__ . '/../models/RequestModel.php';
require_once __DIR__ . '/../models/ReviewModel.php';
require_once __DIR__ . '/../models/ReleaseModel.php';
require_once __DIR__ . '/AttachmentController.php';
require_once __DIR__ . '/../models/AttachmentModel.php';

class RequestController
{
    public static function index(): void
    {
        Auth::requireLogin();
        $user = Auth::user();

        // Staff's own pages ask for their submissions explicitly; everything
        // else (dashboard, the review queue) is scope=all / scope=queue.
        $scope = $_GET['scope'] ?? ($user['role'] === 'staff' ? 'mine' : 'all');
        $rows = RequestModel::all($scope, $user['role'] === 'staff' ? $user['id'] : null);

        // ?detail=1 adds the timeline, review and release details so the pages can
        // load everything in one call (used by shared/request-store.js sync()).
        $detail = !empty($_GET['detail']);
        self::respond(200, ['requests' => array_map(fn($r) => self::toApi($r, $detail), $rows)]);
    }

    public static function show(array $params): void
    {
        Auth::requireLogin();
        $row = RequestModel::find($params['ref']);
        if (!$row) { self::respond(404, ['error' => 'Request not found.']); return; }
        self::respond(200, ['request' => self::toApi($row, withDetail: true)]);
    }

    /** Staff: receive.js */
    public static function create(): void
    {
        Auth::requireRole('staff', 'admin');
        $actor = Auth::user();
        // The form sends multipart: the fields as JSON in `data`, plus the attached files.
        $multipart = stripos($_SERVER['CONTENT_TYPE'] ?? '', 'multipart/form-data') === 0;
        if ($multipart && isset($_POST['data'])) {
            $d = json_decode($_POST['data'], true) ?? [];
        } else {
            $d = json_decode(file_get_contents('php://input'), true) ?? [];
        }
        [$files, $fileError] = AttachmentController::validateUploads();
        [$links, $linkError] = DriveLink::parse($d['links'] ?? []);
        $fileError = $fileError ?: $linkError;

        $errors = [];
        if (empty($d['office'])) $errors['office'] = 'Please enter the requesting office.';
        if (empty($d['desc']))   $errors['desc']   = 'Please describe what is being requested.';
        if (!RequestModel::validProposalDate($d['proposalDate'] ?? null, RequestModel::today())) $errors['date'] = 'Choose a date proposed that is not earlier than the date received.';
        if (empty($d['sensitive'])) $errors['sensitive'] = 'Please check the RA 10173 box before proceeding.';
        if (!in_array($d['type'] ?? '', ['dataset', 'other'], true)) $errors['type'] = 'Choose a request type.';
        if ($fileError)  $errors['files'] = $fileError;
        elseif (!$files && !$links) $errors['files'] = 'Attach the formal request (file or Google Drive link) so it can be validated.';
        elseif (count($files) + count($links) > AttachmentController::MAX_FILES) $errors['files'] = 'A request can have up to ' . AttachmentController::MAX_FILES . ' attachments.';
        if ($errors) { self::respond(422, ['errors' => $errors]); return; }

        $ref = RequestModel::create($d, $actor['id']);
        $newRow = RequestModel::find($ref);
        $n = AttachmentController::store($files, (int) $newRow['id'], $actor['id'])
           + AttachmentController::storeLinks($links, (int) $newRow['id'], $actor['id']);
        Audit::log($actor['id'], 'Attached formal request', 'request', (int) $newRow['id'], (int) $newRow['id'], null, null, "$n file(s)", 'Receiving');
        Audit::log($actor['id'], 'Recorded new request', 'request', (int) $newRow['id'], (int) $newRow['id'], null, null, null, 'Receiving');
        Audit::log($actor['id'], 'Forwarded to Manager', 'request', (int) $newRow['id'], (int) $newRow['id'], null, null, null, 'Receiving');

        self::respond(201, ['ref' => $ref]);
    }

    /**
     * Staff: submissions.js edit dialog. Same fields as New Request, plus the
     * attached documents (add new ones / remove old ones). Locked once Complete.
     * Sent as multipart (fields as JSON in `data`, new files in files[]) or plain JSON.
     */
    public static function update(array $params): void
    {
        Auth::requireLogin();
        $actor = Auth::user();
        $ref = $params['ref'];
        $row = RequestModel::find($ref);
        if (!$row) { self::respond(404, ['error' => 'Request not found.']); return; }

        if ($row['status'] === 'completed') {
            self::respond(422, ['error' => "Released requests can't be edited."]);
            return;
        }
        if (!empty($row['archived_at'])) {
            self::respond(422, ['error' => 'Restore this request from the archive before editing it.']);
            return;
        }
        if ($actor['role'] === 'staff' && (int) $row['received_by'] !== $actor['id']) {
            self::respond(403, ['error' => 'You can only edit requests you recorded.']);
            return;
        }

        $multipart = stripos($_SERVER['CONTENT_TYPE'] ?? '', 'multipart/form-data') === 0;
        $d = $multipart && isset($_POST['data'])
            ? (json_decode($_POST['data'], true) ?? [])
            : (json_decode(file_get_contents('php://input'), true) ?? []);
        [$files, $fileError] = AttachmentController::validateUploads();
        [$links, $linkError] = DriveLink::parse($d['links'] ?? []);
        $fileError = $fileError ?: $linkError;

        $errors = [];
        if (empty($d['office']))   $errors['office'] = 'Please enter the requesting office.';
        if (empty($d['desc']))     $errors['desc']   = 'Please describe what is being requested.';
        // an older record may keep its earlier date; a new date can't be before the date received
        $received = substr($row['received_at'], 0, 10);
        $unchanged = ($d['proposalDate'] ?? null) === ($row['proposal_date'] ?? $received);
        if (!$unchanged && !RequestModel::validProposalDate($d['proposalDate'] ?? null, $received)) $errors['date'] = 'Choose a date proposed that is not earlier than the date received.';
        if (empty($d['sensitive'])) $errors['sensitive'] = 'Please check the RA 10173 box before proceeding.';
        if (!in_array($d['type'] ?? '', ['dataset', 'other'], true)) $errors['type'] = 'Choose a request type.';

        // attachments: which to drop, which to add, and at least one must remain
        $existing = AttachmentModel::forRequest((int) $row['id']);
        $existingIds = array_map(fn($a) => (int) $a['id'], $existing);
        $remove = array_values(array_intersect($existingIds, array_map('intval', (array) ($d['remove'] ?? []))));
        $left = count($existing) - count($remove) + count($files) + count($links);
        if ($fileError)                              $errors['files'] = $fileError;
        elseif ($left < 1)                           $errors['files'] = 'Keep or attach the formal request (letter or signed form).';
        elseif ($left > AttachmentController::MAX_FILES) $errors['files'] = 'A request can have up to ' . AttachmentController::MAX_FILES . ' attachments.';
        if ($errors) { self::respond(422, ['errors' => $errors]); return; }

        RequestModel::update($ref, $d, $actor['id']);
        foreach ($remove as $id) {
            AttachmentModel::delete($id, (int) $row['id']);
        }
        $added = AttachmentController::store($files, (int) $row['id'], $actor['id'])
               + AttachmentController::storeLinks($links, (int) $row['id'], $actor['id']);

        $note = ($added || $remove) ? "+$added / -" . count($remove) . ' file(s)' : null;
        Audit::log($actor['id'], 'Edited request details', 'request', (int) $row['id'], (int) $row['id'], null, null, $note, 'Receiving');
        self::respond(200, ['ok' => true, 'added' => $added, 'removed' => count($remove)]);
    }

    /** Staff: archive / restore one of their own requests (My Submissions). */
    public static function archive(array $params): void  { self::setArchived($params['ref'], true); }
    public static function restore(array $params): void  { self::setArchived($params['ref'], false); }

    private static function setArchived(string $ref, bool $archive): void
    {
        Auth::requireRole('staff', 'manager', 'admin');
        $actor = Auth::user();
        $row = RequestModel::find($ref);
        if (!$row) { self::respond(404, ['error' => 'Request not found.']); return; }
        if ($actor['role'] === 'staff' && (int) $row['received_by'] !== $actor['id']) {
            self::respond(403, ['error' => 'You can only archive requests you recorded.']);
            return;
        }
        if ($actor['role'] === 'admin') {
            // Admin keeps a private archive for the monitoring board.
            RequestModel::setRoleArchived($ref, 'admin', $archive, $actor['id']);
        } else {
            // Receiving (Staff) and Releasing (Manager) share one archive: when either one
            // archives or restores a request, it changes for the other one too.
            RequestModel::setArchived($ref, $archive, $actor['id']);
            RequestModel::setRoleArchived($ref, 'manager', $archive, $actor['id']);
            $who = $actor['role'] === 'staff' ? 'Staff' : 'Manager';
            RequestModel::addTimeline($ref, ($archive ? 'Archived by ' : 'Restored from archive by ') . $who, $actor['id']);
        }
        $label = ['staff' => 'Receiving', 'manager' => 'Review & Scheduling', 'admin' => 'Account Management'][$actor['role']];
        Audit::log($actor['id'], $archive ? 'Archived request' : 'Restored request from archive', 'request', (int) $row['id'], (int) $row['id'], null, null, null, $label);
        self::respond(200, ['ok' => true]);
    }

    /** Manager: "Request more information" dialog in review.js */
    public static function requestInfo(array $params): void
    {
        Auth::requireRole('manager', 'admin');
        $actor = Auth::user();
        $row = RequestModel::find($params['ref']);
        if (!$row) { self::respond(404, ['error' => 'Request not found.']); return; }

        $d = json_decode(file_get_contents('php://input'), true) ?? [];
        $text = trim($d['message'] ?? '');
        if ($text === '') { self::respond(422, ['error' => 'Write what you need first.']); return; }

        ReviewModel::addInfoRequest((int) $row['id'], $text, $actor['id']);
        RequestModel::addTimeline($params['ref'], 'More information requested from the requesting office', $actor['id']);
        Audit::log($actor['id'], 'Requested more information', 'request', (int) $row['id'], null, null, null, null, 'Review & Scheduling');

        self::respond(200, ['ok' => true]);
    }

    /** Shapes one DB row (+ joined review/release rows) into request-store.js's object shape. */
    public static function toApi(array $row, bool $withDetail = false): array
    {
        $out = [
            'ref'       => $row['reference_no'],
            'office'    => $row['office_name'],
            'type'      => $row['type'],
            'status'    => RequestModel::STATUS_TO_JS[$row['status']] ?? $row['status'],
            'proposalDate' => $row['proposal_date'] ?? substr($row['received_at'], 0, 10),
            'deadline'  => RequestModel::toMs($row['deadline_at']),
            'received'  => RequestModel::toMs($row['received_at']),
            // internal-only: a Staff member sees the contact person only on requests they recorded
            'contact'   => (Auth::user()['role'] ?? '') === 'staff' && (int) $row['received_by'] !== (int) (Auth::user()['id'] ?? 0)
                            ? null : $row['contact_person'],
            'desc'      => $row['description'],
            'sensitive' => (bool) $row['is_sensitive'],
            'archived'  => RequestModel::toMs((Auth::user()['role'] ?? '') === 'staff'
                            ? ((int) $row['received_by'] === (int) (Auth::user()['id'] ?? 0) ? ($row['archived_at'] ?? null) : null)
                            : ($row['role_archived_at'] ?? null)),
            // true when the signed-in Staff member recorded it (My Submissions shows only these)
            'mine'      => (int) $row['received_by'] === (int) (Auth::user()['id'] ?? 0),
        ];

        if ($withDetail) {
            $out['timeline'] = array_map(
                fn($t) => ['t' => RequestModel::toMs($t['occurred_at']), 'text' => $t['event']],
                RequestModel::timeline($row['reference_no'])
            );

            $review = ReviewModel::find((int) $row['id']);
            if ($review) {
                $out['priorityMode'] = ReviewModel::PRIORITY_TO_JS[$review['priority_mode']] ?? 'auto';
                $out['checks'] = [
                    (bool) $review['chk_details_complete'], (bool) $review['chk_data_available'],
                    (bool) $review['chk_sensitivity_checked'], (bool) $review['chk_approved_for_processing'],
                ];
                $out['start'] = $review['start_date'];
                if ($review['target_completion_at']) {
                    $out['target'] = substr($review['target_completion_at'], 0, 10);
                    $out['targetTime'] = substr($review['target_completion_at'], 11, 5);
                }
                $out['message'] = $review['message_to_office'];
                $out['notify'] = (bool) $review['notify_on_status_change'];
                $out['assignee'] = ReviewModel::assigneeName($review['assigned_to'] ?? null);
            }

            $release = ReleaseModel::find((int) $row['id']);
            if ($release) {
                $file = ReleaseModel::currentFile((int) $release['id']);
                $out['delivery'] = ReleaseModel::DELIVERY_TO_JS[$release['delivery_method']] ?? 'link';
                $out['releasedAt'] = RequestModel::toMs($release['released_at']);
                $out['releasedBy'] = ReleaseModel::releaserLabel((int) $release['released_by']);
                $out['links'] = ReleaseModel::links((int) $release['id']);
                $files = ReleaseModel::files((int) $release['id']);
                if ($files) $out['files'] = $files;
                if ($file) {
                    $sizeKb = (int) $file['file_size_kb'];
                    $out['file'] = [
                        'name' => $file['file_name'],
                        'size' => !empty($file['link_url']) ? 'Google Drive' : ($sizeKb >= 1024 ? round($sizeKb / 1024, 1) . ' MB' : $sizeKb . ' KB'),
                    ];
                }
            }
        }

        return $out;
    }

    private static function respond(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
    }
}
