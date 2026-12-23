<?php
// Serves a file through the secure download link generated at release time.
// No login required here on purpose — this is the link the requesting
// office (outside REQSched entirely) uses to get their data, matching
// "Secure download link ... Download is recorded" in release.js.

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../config/constants.php';
require_once __DIR__ . '/../core/FileStore.php';

class DownloadController
{
    public static function serve(array $params): void
    {
        $db = Database::connection();
        $tokenHash = hash('sha256', $params['token']);

        $stmt = $db->prepare(
            'SELECT dl.*, rf.file_name, rf.stored_file_id, rf.link_url
             FROM download_links dl JOIN release_files rf ON rf.id = dl.release_file_id
             WHERE dl.token_hash = :hash LIMIT 1'
        );
        $stmt->execute(['hash' => $tokenHash]);
        $link = $stmt->fetch();

        if (!$link || strtotime($link['expires_at']) < time()) {
            http_response_code(404);
            echo 'This download link is invalid or has expired.';
            return;
        }

        $db->prepare(
            'UPDATE download_links SET
                download_count = download_count + 1,
                first_downloaded_at = COALESCE(first_downloaded_at, NOW()),
                last_downloaded_at = NOW(),
                last_downloaded_ip = :ip
             WHERE id = :id'
        )->execute(['ip' => $_SERVER['REMOTE_ADDR'] ?? null, 'id' => $link['id']]);

        if (!empty($link['link_url'])) {
            header('Location: ' . $link['link_url']);
            return;
        }

        if (empty($link['stored_file_id'])) {
            http_response_code(404);
            echo 'The file for this link could not be found.';
            return;
        }
        FileStore::send((int) $link['stored_file_id'], $link['file_name'], FileStore::mimeFor($link['file_name']), false);
    }
}
