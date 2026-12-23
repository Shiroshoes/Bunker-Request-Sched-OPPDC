<?php
// Maps to `request_attachments`: the formal request letter / supporting
// documents Staff attach when recording a request.

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/FileStore.php';

class AttachmentModel
{
    public static function add(int $requestId, string $name, int $storedFileId, int $sizeBytes, int $uploadedBy): int
    {
        $db = Database::connection();
        $db->prepare(
            'INSERT INTO request_attachments (request_id, file_name, file_path, stored_file_id, file_size_kb, uploaded_by)
             VALUES (:rid, :name, :path, :sid, :kb, :by)'
        )->execute([
            'rid' => $requestId, 'name' => $name, 'path' => 'db:' . $storedFileId, 'sid' => $storedFileId,
            'kb' => max(1, (int) ceil($sizeBytes / 1024)), 'by' => $uploadedBy,
        ]);
        return (int) $db->lastInsertId();
    }

    /** A Google Drive link kept in place of an uploaded file. */
    public static function addLink(int $requestId, string $url, int $uploadedBy): void
    {
        Database::connection()->prepare(
            'INSERT INTO request_attachments (request_id, file_name, link_url, file_size_kb, uploaded_by)
             VALUES (:rid, :name, :url, 0, :by)'
        )->execute(['rid' => $requestId, 'name' => 'Google Drive link', 'url' => $url, 'by' => $uploadedBy]);
    }

    public static function forRequest(int $requestId): array
    {
        $db = Database::connection();
        $stmt = $db->prepare('SELECT * FROM request_attachments WHERE request_id = :rid ORDER BY id ASC');
        $stmt->execute(['rid' => $requestId]);
        return $stmt->fetchAll();
    }

    public static function count(int $requestId): int
    {
        $db = Database::connection();
        $stmt = $db->prepare('SELECT COUNT(*) FROM request_attachments WHERE request_id = :rid');
        $stmt->execute(['rid' => $requestId]);
        return (int) $stmt->fetchColumn();
    }

    /** One attachment plus the request it belongs to (for the access check). */
    public static function findWithRequest(int $id): ?array
    {
        $db = Database::connection();
        $stmt = $db->prepare(
            'SELECT a.*, r.reference_no, r.received_by
               FROM request_attachments a JOIN requests r ON r.id = a.request_id
              WHERE a.id = :id LIMIT 1'
        );
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    /** Removes the row and its file from the database. */
    public static function delete(int $id, int $requestId): bool
    {
        $db = Database::connection();
        $stmt = $db->prepare('SELECT stored_file_id FROM request_attachments WHERE id = :id AND request_id = :rid');
        $stmt->execute(['id' => $id, 'rid' => $requestId]);
        $fid = $stmt->fetchColumn();
        if ($fid === false) return false;
        $db->prepare('DELETE FROM request_attachments WHERE id = :id')->execute(['id' => $id]);
        FileStore::delete($fid ? (int) $fid : null);
        return true;
    }

    public static function managerOnly(): bool
    {
        $db = Database::connection();
        $v = $db->query('SELECT attachments_manager_only FROM privacy_settings WHERE id = 1')->fetchColumn();
        return $v === false ? true : (bool) $v;
    }
}
