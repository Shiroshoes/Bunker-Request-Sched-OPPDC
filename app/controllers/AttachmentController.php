<?php
// Formal-request attachments (letter, scanned form, supporting documents).
//
// Files are stored IN THE DATABASE (core/FileStore.php), never in a folder, and
// are only ever served through download(), which checks who is asking. Who may see them follows the Privacy & Access switch
// "Attachments visible to Manager only":
//   - the Manager can always open them
//   - the Staff member who recorded the request can open their own
//   - the Account Manager (admin) only when that switch is turned off

require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../core/Audit.php';
require_once __DIR__ . '/../core/FileStore.php';
require_once __DIR__ . '/../config/constants.php';
require_once __DIR__ . '/../models/RequestModel.php';
require_once __DIR__ . '/../models/AttachmentModel.php';

class AttachmentController
{
    public const MAX_FILES = 5;

    /** extension => [label, how to recognise the real content] */
    private const TYPES = [
        'pdf'  => 'pdf',
        'png'  => 'png',
        'jpg'  => 'jpg',
        'jpeg' => 'jpg',
        'doc'  => 'ole',
        'xls'  => 'ole',
        'docx' => 'zip-word',
        'xlsx' => 'zip-excel',
    ];

    public static function allowedLabel(): string { return 'PDF, PNG, JPG, DOC, DOCX, XLS or XLSX'; }

    /**
     * Checks every uploaded file and returns [files, error]. Nothing is
     * written to disk here; the request is only created if all files pass.
     * Accepts $_FILES['files'] (multiple) in either PHP layout.
     */
    public static function validateUploads(): array
    {
        // post_max_size exceeded: PHP drops the whole body.
        if (($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 && empty($_POST) && empty($_FILES)) {
            return [[], 'The files are too large to send in one go. Keep each file under 10 MB and the total under 25 MB.'];
        }
        $files = [];
        if (!empty($_FILES['files'])) {
            $f = $_FILES['files'];
            if (is_array($f['name'])) {
                foreach ($f['name'] as $i => $n) {
                    $files[] = ['name' => $n, 'tmp_name' => $f['tmp_name'][$i], 'size' => $f['size'][$i], 'error' => $f['error'][$i]];
                }
            } else {
                $files[] = $f;
            }
        }
        $files = array_values(array_filter($files, fn($f) => $f['error'] !== UPLOAD_ERR_NO_FILE));

        if (count($files) > self::MAX_FILES) {
            return [[], 'You can attach up to ' . self::MAX_FILES . ' files.'];
        }
        $total = 0;
        foreach ($files as &$f) {
            $label = '"' . self::cleanName($f['name']) . '"';
            if ($f['error'] === UPLOAD_ERR_INI_SIZE || $f['error'] === UPLOAD_ERR_FORM_SIZE) {
                return [[], "$label is larger than the server allows. Each file must be 10 MB or less."];
            }
            if ($f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
                return [[], "$label could not be uploaded. Please try again."];
            }
            if ($f['size'] <= 0) return [[], "$label is empty."];
            if ($f['size'] > MAX_UPLOAD_BYTES) return [[], "$label is larger than 10 MB."];
            $ext = strtolower(pathinfo($f['name'], PATHINFO_EXTENSION));
            if (!isset(self::TYPES[$ext])) {
                return [[], "$label is not an accepted file type. Attach " . self::allowedLabel() . '.'];
            }
            if (!self::looksLike($f['tmp_name'], self::TYPES[$ext])) {
                return [[], "$label does not look like a real ." . $ext . ' file.'];
            }
            $f['ext'] = $ext;
            $total += $f['size'];
        }
        unset($f);
        if ($total > 25 * 1024 * 1024) return [[], 'The files together are larger than 25 MB.'];
        return [$files, null];
    }

    /** Saves validated files in the database and records them. Returns how many. */
    public static function store(array $files, int $requestId, int $uploadedBy): int
    {
        $n = 0;
        foreach ($files as $f) {
            $name = self::cleanName($f['name']);
            try {
                $fid = FileStore::put($f['tmp_name'], FileStore::mimeFor($name));
            } catch (Throwable $e) {
                error_log('Attachment save failed: ' . $e->getMessage());
                continue;
            }
            AttachmentModel::add($requestId, $name, $fid, (int) $f['size'], $uploadedBy);
            $n++;
        }
        return $n;
    }

    /** Records Google Drive links (already checked by DriveLink::parse). Returns how many. */
    public static function storeLinks(array $links, int $requestId, int $uploadedBy): int
    {
        foreach ($links as $url) AttachmentModel::addLink($requestId, $url, $uploadedBy);
        return count($links);
    }

    /** GET /api/requests/{ref}/attachments */
    public static function index(array $params): void
    {
        Auth::requireLogin();
        $row = RequestModel::find($params['ref']);
        if ($row && Auth::user()['role'] === 'admin' && !self::mayView($row)) {
            self::json(403, ['error' => 'Attachments are limited to the Manager. To open them as Admin, turn off "Attachments visible to Manager only" in Privacy & Access.']);
            return;
        }
        if (!$row || !self::mayView($row)) { self::json(404, ['error' => 'No attachments found.']); return; }
        $list = array_map(fn($a) => [
            'id' => (int) $a['id'], 'name' => $a['file_name'],
            'size' => empty($a['link_url']) ? self::niceSize((int) $a['file_size_kb']) : 'Google Drive',
            'ext' => empty($a['link_url']) ? strtolower(pathinfo($a['file_name'], PATHINFO_EXTENSION)) : 'link',
            'link' => $a['link_url'] ?? null,
            'url' => '/api/attachments/' . (int) $a['id'],
        ], AttachmentModel::forRequest((int) $row['id']));
        self::json(200, ['attachments' => $list]);
    }

    /** POST /api/requests/{ref}/attachments: add more documents later (Staff who recorded it, or Manager). */
    public static function add(array $params): void
    {
        Auth::requireRole('staff', 'manager', 'admin');
        $actor = Auth::user();
        $row = RequestModel::find($params['ref']);
        if (!$row || !self::mayView($row)) { self::json(404, ['error' => 'Request not found.']); return; }
        if ($row['status'] === 'completed') { self::json(422, ['error' => "Released requests can't be changed."]); return; }

        [$files, $err] = self::validateUploads();
        if ($err) { self::json(422, ['error' => $err]); return; }
        if (!$files) { self::json(422, ['error' => 'Choose a file to attach.']); return; }
        if (AttachmentModel::count((int) $row['id']) + count($files) > self::MAX_FILES) {
            self::json(422, ['error' => 'A request can have up to ' . self::MAX_FILES . ' attachments.']); return;
        }
        $n = self::store($files, (int) $row['id'], $actor['id']);
        Audit::log($actor['id'], 'Added attachment', 'request', (int) $row['id'], (int) $row['id'], null, null, "$n file(s)", $actor['role'] === 'manager' ? 'Review & Scheduling' : 'Receiving');
        self::json(201, ['added' => $n]);
    }

    /** GET /api/attachments/{id}  (?view=1 opens images/PDF in the browser instead of downloading) */
    public static function download(array $params): void
    {
        Auth::requireLogin();
        $a = AttachmentModel::findWithRequest((int) $params['id']);
        if (!$a || !self::mayView($a)) { http_response_code(404); echo 'File not found.'; return; }

        $ext = strtolower(pathinfo($a['file_name'], PATHINFO_EXTENSION));
        $inline = !empty($_GET['view']) && in_array($ext, ['pdf', 'png', 'jpg', 'jpeg'], true);

        $user = Auth::user();
        Audit::log($user['id'], $inline ? 'Viewed attachment' : 'Downloaded attachment', 'request', (int) $a['request_id'], (int) $a['request_id'], null, null, $a['file_name'], ucfirst($user['role']));

        if (!empty($a['link_url'])) { header('Location: ' . $a['link_url']); return; }
        if (empty($a['stored_file_id'])) { http_response_code(404); echo 'File not found.'; return; }
        FileStore::send((int) $a['stored_file_id'], $a['file_name'], FileStore::mimeFor($a['file_name']), $inline);
    }

    // ---------------------------------------------------------------

    /** $req is a requests row, or an attachment row joined to its request. */
    private static function mayView(array $req): bool
    {
        $u = Auth::user();
        if (!$u) return false;
        if ($u['role'] === 'manager') return true;
        if ($u['role'] === 'staff') return (int) $req['received_by'] === (int) $u['id'];
        if ($u['role'] === 'admin') return !AttachmentModel::managerOnly();
        return false;
    }

    private static function looksLike(string $file, string $kind): bool
    {
        $h = file_get_contents($file, false, null, 0, 8);
        if ($h === false) return false;
        switch ($kind) {
            case 'pdf': return strncmp($h, '%PDF-', 5) === 0;
            case 'png': return strncmp($h, "\x89PNG\r\n\x1a\n", 8) === 0;
            case 'jpg': return strncmp($h, "\xFF\xD8\xFF", 3) === 0;
            case 'ole': return strncmp($h, "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1", 8) === 0;
            case 'zip-word':
            case 'zip-excel':
                if (strncmp($h, "PK\x03\x04", 4) !== 0) return false;
                if (!class_exists('ZipArchive')) return true;
                $z = new ZipArchive();
                if ($z->open($file) !== true) return false;
                $ok = $z->locateName($kind === 'zip-word' ? 'word/document.xml' : 'xl/workbook.xml') !== false;
                $z->close();
                return $ok;
        }
        return false;
    }

    /** Keep the readable name, drop paths and control characters. */
    private static function cleanName(string $n): string
    {
        $n = basename(str_replace('\\', '/', $n));
        $n = preg_replace('/[\x00-\x1F\x7F<>:"|?*]+/u', '', $n) ?? '';
        $n = trim($n);
        if (mb_strlen($n) > 120) {
            $ext = pathinfo($n, PATHINFO_EXTENSION);
            $n = mb_substr(pathinfo($n, PATHINFO_FILENAME), 0, 110) . ($ext ? '.' . $ext : '');
        }
        return $n !== '' ? $n : 'file';
    }

    private static function niceSize(int $kb): string
    {
        return $kb >= 1024 ? round($kb / 1024, 1) . ' MB' : $kb . ' KB';
    }

    private static function json(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
    }
}
