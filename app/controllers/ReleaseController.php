<?php
// Backs manager/release/release.js. Manager and Admin only — matches
// "Release data to offices" being Manager/Admin-only in
// privacy-access.html's capability table.
//
// release.js enforces its own rules client-side (at least one file attached
// + all 3 privacy checks ticked, + a Gmail account for official-email
// delivery, before the button enables) but a request to this endpoint is
// trusted only as far as it re-checks those same rules server-side — the
// frontend check is a convenience, not the real gate.

require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../core/Audit.php';
require_once __DIR__ . '/../config/constants.php';
require_once __DIR__ . '/../models/RequestModel.php';
require_once __DIR__ . '/../models/ReleaseModel.php';
require_once __DIR__ . '/../core/Mailer.php';
require_once __DIR__ . '/../core/FileStore.php';
require_once __DIR__ . '/../core/DriveLink.php';

class ReleaseController
{
    private const ROLE_LABEL = 'Data Release';

    public static function release(array $params): void
    {
        Auth::requireRole('manager', 'admin');
        $actor = Auth::user();
        $row = RequestModel::find($params['ref']);
        if (!$row) { self::respond(404, ['error' => 'Request not found.']); return; }

        if ($row['status'] !== 'on_going') {
            self::respond(422, ['error' => $row['reference_no'] . ' must be marked On-going before its data can be released.']);
            return;
        }

        // multipart/form-data: the file(s) come through $_FILES, the rest
        // through $_POST (JSON body + file upload can't mix in one request).
        // release.js sends each file under the "file[]" field name, so PHP
        // groups them into $_FILES['file']['name'][0..n] etc. rather than
        // one file per field — normalize that into a plain list below.
        $raw = $_FILES['file'] ?? null;
        $count = $raw && is_array($raw['name'] ?? null) ? count($raw['name']) : 0;
        if ($count && $raw['name'][0] === '') $count = 0;
        [$links, $linkError] = DriveLink::parse($_POST['links'] ?? []);
        if ($linkError) { self::respond(422, ['error' => $linkError]); return; }
        if ($count === 0 && !$links) {
            self::respond(422, ['error' => 'Attach at least one file or Google Drive link before releasing.']);
            return;
        }
        $files = [];
        for ($i = 0; $i < $count; $i++) {
            if ($raw['error'][$i] !== UPLOAD_ERR_OK) {
                self::respond(422, ['error' => 'One of the files could not be uploaded.']);
                return;
            }
            if ($raw['size'][$i] > MAX_UPLOAD_BYTES) {
                self::respond(422, ['error' => 'One of the files is larger than the allowed upload size.']);
                return;
            }
            $files[] = [
                'name' => $raw['name'][$i], 'tmp_name' => $raw['tmp_name'][$i], 'size' => $raw['size'][$i],
            ];
        }

        foreach ($links as $url) $files[] = ['name' => 'Google Drive link', 'link' => $url, 'size' => 0];

        $delivery = $_POST['delivery'] ?? 'link';
        $message = $_POST['message'] ?? null;

        $officialEmail = null;
        if ($delivery === 'email') {
            $officialEmail = trim($_POST['official_email'] ?? '');
            if (!preg_match('/^[^\s@]+@gmail\.com$/i', $officialEmail)) {
                self::respond(422, ['error' => 'Add a valid Gmail account for the official email delivery.']);
                return;
            }
        }

        $privacy = json_decode($_POST['privacy'] ?? '[]', true) ?: [];
        if (count(array_filter($privacy)) < 3) {
            self::respond(422, ['error' => 'Complete the privacy check before releasing.']);
            return;
        }

        try {
            $result = ReleaseModel::create((int) $row['id'], [
                'delivery' => $delivery, 'message' => $message, 'privacy' => $privacy, 'official_email' => $officialEmail,
            ], $files, $actor['id']);
        } catch (Throwable $e) {
            error_log('Release failed: ' . $e->getMessage());
            // the real reason is shown too, so a setup problem (a missing column, a full disk...) can be fixed quickly
            self::respond(500, ['error' => 'The release could not be saved: ' . mb_substr($e->getMessage(), 0, 200)]);
            return;
        }

        // Official email: the files are really sent to the Gmail account the Manager entered.
        // If the email can't go out, nothing is released (the Manager sees why and can try again).
        if ($delivery === 'email') {
            [$sent, $why] = self::emailFiles($row, $result['release_id'], $officialEmail, (string) $message);
            if (!$sent) {
                ReleaseModel::discardUnfinished((int) $row['id']);
                self::respond(502, ['error' => $why]);
                return;
            }
        }

        $deliveryShort = ['link' => 'secure download link', 'email' => 'official email', 'hand' => 'hand-over'][$delivery] ?? 'secure download link';

        RequestModel::setStatus($params['ref'], 'completed', $actor['id'], 'Data released by ' . ReleaseModel::releaserLabel((int) $actor['id']) . ' via ' . $deliveryShort, 'on_going');
        RequestModel::addTimeline($params['ref'], 'Status set to Complete', $actor['id'], 'on_going', 'completed');
        Audit::log($actor['id'], 'Released data', 'request', (int) $row['id'], (int) $row['id'], null, null, null, self::ROLE_LABEL);
        Audit::log($actor['id'], 'Status set to Complete', 'request', (int) $row['id'], (int) $row['id'], null, null, null, self::ROLE_LABEL);

        self::respond(200, [
            'ok' => true,
            'download_urls' => $result['download_urls'],
        ]);
    }

    /** Sends the released files to the office's Gmail account. Returns [ok, reason]. */
    private static function emailFiles(array $row, int $releaseId, string $to, string $message): array
    {
        if (!Mailer::configured()) {
            return [false, "Email delivery isn't set up yet. Open config/mail.php and add the sending Gmail account and its app password."];
        }
        $cfg = Mailer::config();
        $limit = (int) ($cfg['max_attachment_mb'] ?? 20) * 1024 * 1024;
        $db = Database::connection();
        $q = $db->prepare('SELECT file_name, stored_file_id, file_size_kb, link_url FROM release_files WHERE release_id = :id AND is_current = 1 ORDER BY id');
        $q->execute(['id' => $releaseId]);
        $files = $q->fetchAll();
        $total = array_sum(array_map(fn($f) => (int) $f['file_size_kb'] * 1024, $files));
        if ($total > $limit) {
            return [false, 'The files are too large to send by email (limit ' . (int) ($limit / 1048576) . ' MB). Use the secure download link instead.'];
        }
        $att = array_map(fn($f) => [
            'name' => $f['file_name'], 'mime' => FileStore::mimeFor($f['file_name']), 'data' => FileStore::read((int) $f['stored_file_id']),
        ], array_values(array_filter($files, fn($f) => empty($f['link_url']))));
        $links = array_values(array_filter(array_column($files, 'link_url')));
        $text = "Good day,\r\n\r\nThe data you requested (" . $row['reference_no'] . ") from the Office of the Provincial Planning and Development Coordinator (OPPDC) Bataan is " . ($links ? "provided below" . ($att ? " and attached to this email" : "") : "attached to this email") . ".\r\n"
              . ($links ? "\r\nGoogle Drive:\r\n" . implode("\r\n", $links) . "\r\n" : '')
              . ($message !== '' ? "\r\nMessage from the Manager:\r\n" . $message . "\r\n" : '')
              . "\r\nPlease use it only for the purpose stated in your request. It may contain information covered by the Data Privacy Act of 2012 (RA 10173).\r\n\r\nThank you.\r\nREQSched, OPPDC Bataan\r\n";
        return Mailer::send($to, 'Data release: ' . $row['reference_no'], $text, $att);
    }

    private static function respond(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
    }
}
