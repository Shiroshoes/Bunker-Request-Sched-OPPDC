<?php
// Every uploaded file (request attachments, released data, profile photos) is kept in the
// DATABASE, never in a folder. A file is one row in `stored_files` plus its bytes cut into
// 512 KB pieces in `stored_file_chunks`. Small pieces keep it working with MySQL's default
// max_allowed_packet (1 MB on older XAMPP), so a 10 MB file does not need any server setting.

require_once __DIR__ . '/Database.php';

class FileStore
{
    private const CHUNK = 524288; // 512 KB

    /** Saves the file at $path (an uploaded temp file) and returns its id. */
    public static function put(string $path, string $mime = 'application/octet-stream'): int
    {
        $db = Database::connection();
        $in = fopen($path, 'rb');
        if (!$in) throw new RuntimeException('The uploaded file could not be read.');
        $db->beginTransaction();
        try {
            $db->prepare('INSERT INTO stored_files (size_bytes, mime) VALUES (0, :m)')->execute(['m' => $mime]);
            $id = (int) $db->lastInsertId();
            $ins = $db->prepare('INSERT INTO stored_file_chunks (file_id, seq, data) VALUES (:f, :s, :d)');
            $seq = 0; $size = 0;
            while (!feof($in)) {
                $buf = fread($in, self::CHUNK);
                if ($buf === false || $buf === '') break;
                $ins->bindValue(':f', $id, PDO::PARAM_INT);
                $ins->bindValue(':s', $seq++, PDO::PARAM_INT);
                $ins->bindValue(':d', $buf, PDO::PARAM_LOB);
                $ins->execute();
                $size += strlen($buf);
            }
            $db->prepare('UPDATE stored_files SET size_bytes = :n WHERE id = :id')->execute(['n' => $size, 'id' => $id]);
            $db->commit();
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            fclose($in);
            throw $e;
        }
        fclose($in);
        return $id;
    }

    public static function size(int $id): ?int
    {
        $db = Database::connection();
        $s = $db->prepare('SELECT size_bytes FROM stored_files WHERE id = :id');
        $s->execute(['id' => $id]);
        $v = $s->fetchColumn();
        return $v === false ? null : (int) $v;
    }

    /** Sends the file's bytes to the browser, piece by piece. Headers are the caller's job. */
    public static function stream(int $id): void
    {
        $db = Database::connection();
        $mysql = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
        if ($mysql) $db->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY, false); // stream, don't load the whole file in memory
        $s = $db->prepare('SELECT data FROM stored_file_chunks WHERE file_id = :id ORDER BY seq ASC');
        $s->execute(['id' => $id]);
        while (($row = $s->fetch(PDO::FETCH_NUM)) !== false) {
            echo $row[0];
            flush();
        }
        $s->closeCursor();
        if ($mysql) $db->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY, true);
    }

    /** The whole file as a string (for emailing; files are at most 10 MB). */
    public static function read(int $id): string
    {
        $db = Database::connection();
        $s = $db->prepare('SELECT data FROM stored_file_chunks WHERE file_id = :id ORDER BY seq ASC');
        $s->execute(['id' => $id]);
        $out = '';
        foreach ($s->fetchAll(PDO::FETCH_COLUMN) as $piece) $out .= $piece;
        return $out;
    }

    public static function delete(?int $id): void
    {
        if (!$id) return;
        $db = Database::connection();
        $db->prepare('DELETE FROM stored_file_chunks WHERE file_id = :id')->execute(['id' => $id]);
        $db->prepare('DELETE FROM stored_files WHERE id = :id')->execute(['id' => $id]);
    }

    /** Headers + body for a download or an inline view, with the right length (no "loading forever"). */
    public static function send(int $id, string $name, string $mime, bool $inline = false): void
    {
        $size = self::size($id);
        if ($size === null) { http_response_code(404); echo 'The file could not be found.'; return; }
        @set_time_limit(0);
        if (session_status() === PHP_SESSION_ACTIVE) session_write_close(); // do not block the user's other requests
        while (ob_get_level() > 0) ob_end_clean();
        header('Content-Type: ' . $mime);
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: private, no-store');
        header('Content-Encoding: identity');
        $safe = str_replace(['"', '\\', "\r", "\n"], '', $name);
        header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . '; filename="' . $safe . '"; filename*=UTF-8\'\'' . rawurlencode($name));
        header('Content-Length: ' . $size);
        self::stream($id);
    }

    public static function mimeFor(string $name): string
    {
        $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        return [
            'pdf' => 'application/pdf', 'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp',
            'doc' => 'application/msword', 'xls' => 'application/vnd.ms-excel', 'csv' => 'text/csv', 'txt' => 'text/plain',
            'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'zip' => 'application/zip', 'json' => 'application/json',
        ][$ext] ?? 'application/octet-stream';
    }
}
