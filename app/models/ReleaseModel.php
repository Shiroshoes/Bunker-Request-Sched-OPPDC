<?php
// Maps to `releases`, `release_files`, and `download_links` — the data
// behind manager/release/release.js.

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/FileStore.php';

class ReleaseModel
{
    public const DELIVERY_TO_JS = ['secure_download_link' => 'link', 'official_email' => 'email', 'hand_over' => 'hand'];
    public const DELIVERY_TO_DB = ['link' => 'secure_download_link', 'email' => 'official_email', 'hand' => 'hand_over'];

    /** "Admin" or "Manager", for the timeline and release details. */
    public static function releaserLabel(int $userId): string
    {
        $q = Database::connection()->prepare('SELECT role FROM users WHERE id = :id');
        $q->execute(['id' => $userId]);
        return $q->fetchColumn() === 'admin' ? 'Admin' : 'Manager';
    }

    public static function find(int $requestId): ?array
    {
        $db = Database::connection();
        $stmt = $db->prepare('SELECT * FROM releases WHERE request_id = :id LIMIT 1');
        $stmt->execute(['id' => $requestId]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function currentFile(int $releaseId): ?array
    {
        $db = Database::connection();
        $stmt = $db->prepare(
            'SELECT * FROM release_files WHERE release_id = :id AND is_current = 1 ORDER BY created_at DESC LIMIT 1'
        );
        $stmt->execute(['id' => $releaseId]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    /** The secret part of a download link: same inputs always give the same token. */
    public static function token(int $releaseId, int $fileId): string
    {
        return hash_hmac('sha256', $releaseId . '|' . $fileId, LINK_SECRET);
    }

    /** Every file of a release, for the Files line (a release can carry several). */
    public static function files(int $releaseId): array
    {
        $db = Database::connection();
        $stmt = $db->prepare('SELECT file_name, file_size_kb, link_url FROM release_files WHERE release_id = :id AND is_current = 1 ORDER BY id ASC');
        $stmt->execute(['id' => $releaseId]);
        return array_map(function ($f) {
            $kb = (int) $f['file_size_kb'];
            $size = !empty($f['link_url']) ? 'Google Drive' : ($kb >= 1024 ? round($kb / 1024, 1) . ' MB' : $kb . ' KB');
            return ['name' => $f['file_name'], 'size' => $size, 'link' => $f['link_url'] ?? null];
        }, $stmt->fetchAll());
    }

    /** The secure download links of a release (empty for email / hand-over). */
    public static function links(int $releaseId): array
    {
        $db = Database::connection();
        $stmt = $db->prepare(
            'SELECT dl.release_file_id, dl.expires_at, dl.download_count, rf.file_name
               FROM download_links dl JOIN release_files rf ON rf.id = dl.release_file_id
              WHERE dl.release_id = :id ORDER BY dl.id ASC'
        );
        $stmt->execute(['id' => $releaseId]);
        $out = [];
        foreach ($stmt->fetchAll() as $row) {
            $exp = strtotime($row['expires_at']);
            $out[] = [
                'name' => $row['file_name'],
                'url' => '/api/download/' . self::token($releaseId, (int) $row['release_file_id']),
                'expiresAt' => $exp * 1000,
                'expired' => $exp < time(),
                'downloads' => (int) $row['download_count'],
            ];
        }
        return $out;
    }

    /**
     * Creates the release row + one release_files row per uploaded file
     * (a release can carry several files — e.g. a multi-page scan), and for
     * 'link' delivery also mints a 7-day secure download token per file.
     * $uploadedFiles is a list of ['name', 'tmp_name', 'size'] entries built
     * from PHP's $_FILES by the controller (the controller enforces at
     * least one file is present; this model just stores whatever it's given).
     * $d['official_email'] is the Gmail account entered in release.js's
     * "Add Gmail account" modal, only set when $d['delivery'] is 'email'.
     */
    /**
     * A request can have only one release row (releases.request_id is UNIQUE). If an earlier attempt
     * stopped half way, its leftover row would block every retry, so it is cleared first.
     * (The controller only gets here for a request that is still On-going, i.e. not released.)
     */
    public static function discardUnfinished(int $requestId): void
    {
        $db = Database::connection();
        $q = $db->prepare('SELECT id FROM releases WHERE request_id = :r');
        $q->execute(['r' => $requestId]);
        foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $rid) {
            $f = $db->prepare('SELECT stored_file_id FROM release_files WHERE release_id = :id');
            $f->execute(['id' => $rid]);
            foreach ($f->fetchAll(PDO::FETCH_COLUMN) as $sid) FileStore::delete($sid ? (int) $sid : null);
            foreach (['download_links', 'release_files', 'handover_acknowledgments'] as $t) {
                try { $db->prepare("DELETE FROM $t WHERE release_id = :id")->execute(['id' => $rid]); } catch (PDOException $e) { /* table may not exist */ }
            }
            $db->prepare('DELETE FROM releases WHERE id = :id')->execute(['id' => $rid]);
        }
    }

    public static function create(int $requestId, array $d, array $uploadedFiles, int $releasedBy): array
    {
        $db = Database::connection();
        self::discardUnfinished($requestId);

        $stmt = $db->prepare(
            'INSERT INTO releases
                (request_id, released_by, delivery_method, message_to_office, official_email,
                 chk_pii_removed, chk_fields_only, chk_authorized_recipient)
             VALUES (:request_id, :released_by, :delivery, :message, :official_email, :chk1, :chk2, :chk3)'
        );
        $stmt->execute([
            'request_id' => $requestId,
            'released_by' => $releasedBy,
            'delivery' => self::DELIVERY_TO_DB[$d['delivery']] ?? 'secure_download_link',
            'message' => $d['message'] ?? null,
            'official_email' => $d['official_email'] ?? null,
            'chk1' => !empty($d['privacy'][0]) ? 1 : 0,
            'chk2' => !empty($d['privacy'][1]) ? 1 : 0,
            'chk3' => !empty($d['privacy'][2]) ? 1 : 0,
        ]);
        $releaseId = (int) $db->lastInsertId();

        $fileIds = [];
        $downloadUrls = [];
        try {
        foreach ($uploadedFiles as $uploadedFile) {
            // the bytes go into the database (stored_files), not a folder
            $link = $uploadedFile['link'] ?? null;
            $storedId = $link ? null : FileStore::put($uploadedFile['tmp_name'], FileStore::mimeFor($uploadedFile['name']));

            $stmt = $db->prepare(
                'INSERT INTO release_files (release_id, file_name, file_path, stored_file_id, link_url, file_size_kb, prepared_by, is_current)
                 VALUES (:release_id, :file_name, :file_path, :sid, :link, :size_kb, :prepared_by, 1)'
            );
            $stmt->execute([
                'release_id' => $releaseId,
                'file_name' => basename($uploadedFile['name']),
                'file_path' => $link ? null : 'db:' . $storedId,
                'sid' => $storedId,
                'link' => $link,
                'size_kb' => $link ? 0 : max(1, (int) ceil($uploadedFile['size'] / 1024)),
                'prepared_by' => $releasedBy,
            ]);
            $fileId = (int) $db->lastInsertId();
            $fileIds[] = $fileId;

            if (($d['delivery'] ?? 'link') === 'link') {
                $token = self::token($releaseId, $fileId);
                $db->prepare(
                    'INSERT INTO download_links (release_id, release_file_id, token_hash, expires_at)
                     VALUES (:release_id, :file_id, :token_hash, DATE_ADD(NOW(), INTERVAL 7 DAY))'
                )->execute([
                    'release_id' => $releaseId, 'file_id' => $fileId, 'token_hash' => hash('sha256', $token),
                ]);
                // Only the hash is stored, but the token can be rebuilt from the secret (see links()),
                // so the Manager can see and copy the link again after the release.
                $downloadUrls[] = '/api/download/' . $token;
            }
        }

        } catch (Throwable $e) {
            // nothing half-saved: remove the release and whatever files were stored for it
            $q = $db->prepare('SELECT stored_file_id FROM release_files WHERE release_id = :id');
            $q->execute(['id' => $releaseId]);
            foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $sid) FileStore::delete($sid ? (int) $sid : null);
            $db->prepare('DELETE FROM download_links WHERE release_id = :id')->execute(['id' => $releaseId]);
            $db->prepare('DELETE FROM release_files WHERE release_id = :id')->execute(['id' => $releaseId]);
            $db->prepare('DELETE FROM releases WHERE id = :id')->execute(['id' => $releaseId]);
            throw $e;
        }

        return ['release_id' => $releaseId, 'file_ids' => $fileIds, 'download_urls' => $downloadUrls];
    }
}
