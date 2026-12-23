<?php
// First-run setup, so nothing has to be typed into phpMyAdmin.
//
// Runs once per request, right after the database connection opens, and only
// does work when something is missing:
//   1. no tables yet        -> creates them from database/reqsched_schema.sql
//   2. no accounts at all   -> creates the built-in Admin (see DEFAULT_ADMIN
//                              in config/constants.php) and the OPPDC office
//
// It never touches existing data: once even one account exists, it does nothing.
// If the Admin account is later deactivated or deleted, it is NOT recreated.

require_once __DIR__ . '/../config/constants.php';

class Bootstrap
{
    public static function ensure(PDO $db): void
    {
        self::createSchemaIfMissing($db);
        self::migrate($db);
        self::seedAdminIfEmpty($db);
    }

    /**
     * Adds columns that newer versions need to a database created by an older one.
     * Each step first checks whether it is needed, so running it again changes nothing.
     */
    public static function migrate(PDO $db): void
    {
        // Manager / Admin keep their own archive (Staff's lives on requests.archived_at)
        try {
            $db->exec('CREATE TABLE IF NOT EXISTS request_archives (
                request_id  INT UNSIGNED NOT NULL,
                role        VARCHAR(10)  NOT NULL,
                archived_at DATETIME     NOT NULL,
                archived_by INT UNSIGNED NULL,
                PRIMARY KEY (request_id, role)
            )');
        } catch (PDOException $e) {
            error_log('REQSched migration failed (request_archives): ' . $e->getMessage());
        }
        self::migrateFileStorage($db);
        try {
            $db->query('SELECT archived_at, archived_by FROM requests LIMIT 0');
        } catch (PDOException $e) {
            try {
                $db->exec('ALTER TABLE requests ADD COLUMN archived_at DATETIME NULL');
                $db->exec('ALTER TABLE requests ADD COLUMN archived_by INT UNSIGNED NULL');
                error_log('REQSched: added requests.archived_at / archived_by.');
            } catch (PDOException $e2) {
                error_log('REQSched migration failed: ' . $e2->getMessage());
            }
        }
    }

    /** Files move from the uploads folder into the database (stored_files / stored_file_chunks). */
    private static function migrateFileStorage(PDO $db): void
    {
        $steps = [
            'CREATE TABLE IF NOT EXISTS stored_files (
                id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
                mime VARCHAR(120) NOT NULL DEFAULT \'application/octet-stream\',
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
            'CREATE TABLE IF NOT EXISTS stored_file_chunks (
                file_id INT UNSIGNED NOT NULL, seq INT UNSIGNED NOT NULL, data MEDIUMBLOB NOT NULL,
                PRIMARY KEY (file_id, seq)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
        ];
        foreach ($steps as $sql) {
            try { $db->exec($sql); } catch (PDOException $e) { error_log('REQSched migration failed (file storage): ' . $e->getMessage()); }
        }
        $cols = [
            ['releases',            'official_email', 'ALTER TABLE releases ADD COLUMN official_email VARCHAR(255) NULL'],
            ['request_attachments', 'stored_file_id', 'ALTER TABLE request_attachments ADD COLUMN stored_file_id INT UNSIGNED NULL'],
            ['release_files',       'stored_file_id', 'ALTER TABLE release_files ADD COLUMN stored_file_id INT UNSIGNED NULL'],
            ['requests',            'proposal_date',  'ALTER TABLE requests ADD COLUMN proposal_date DATE NULL'],
            ['request_attachments', 'link_url',       'ALTER TABLE request_attachments ADD COLUMN link_url VARCHAR(500) NULL'],
            ['release_files',       'link_url',       'ALTER TABLE release_files ADD COLUMN link_url VARCHAR(500) NULL'],
            ['users',               'avatar_file_id', 'ALTER TABLE users ADD COLUMN avatar_file_id INT UNSIGNED NULL'],
        ];
        foreach ($cols as [$table, $col, $alter]) {
            try { $db->query("SELECT $col FROM $table LIMIT 0"); }
            catch (PDOException $e) {
                try { $db->exec($alter); } catch (PDOException $e2) { error_log('REQSched migration failed (' . $table . '): ' . $e2->getMessage()); }
            }
        }
        foreach (['request_attachments', 'release_files'] as $t) {
            try { $db->exec("ALTER TABLE $t MODIFY file_path VARCHAR(500) NULL"); } catch (PDOException $e) { /* already nullable */ }
        }
        // photos that used to point into the uploads folder no longer exist: fall back to the initial
        try { $db->exec("UPDATE users SET profile_picture_path = NULL WHERE profile_picture_path LIKE 'uploads/%'"); } catch (PDOException $e) { /* ignore */ }
    }

    /** Splits the schema file into single statements and makes them safe to re-run. */
    public static function schemaStatements(string $sql): array
    {
        $sql = preg_replace('/^\s*--.*$/m', '', $sql);                       // drop comment lines
        $sql = preg_replace('/\bCREATE TABLE\s+(?!IF NOT EXISTS)/i', 'CREATE TABLE IF NOT EXISTS ', $sql);
        $sql = preg_replace('/\bINSERT INTO\s+privacy_settings\b/i', 'INSERT IGNORE INTO privacy_settings', $sql);
        $parts = preg_split('/;\s*(?:\R|$)/', $sql);
        return array_values(array_filter(array_map('trim', $parts), fn($s) => $s !== ''));
    }

    public static function createSchemaIfMissing(PDO $db): void
    {
        if ($db->query("SHOW TABLES LIKE 'users'")->fetchColumn() !== false) return;

        $file = __DIR__ . '/../database/reqsched_schema.sql';
        if (!is_file($file)) throw new RuntimeException('database/reqsched_schema.sql is missing.');

        foreach (self::schemaStatements(file_get_contents($file)) as $statement) {
            $db->exec($statement);
        }
        error_log('REQSched: database tables were created automatically.');
    }

    public static function seedAdminIfEmpty(PDO $db): void
    {
        if ((int) $db->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0) return;

        $cfg = DEFAULT_ADMIN;
        try {
            // the OPPDC office (staff accounts belong to it)
            $officeId = $db->query('SELECT id FROM offices WHERE is_internal = 1 ORDER BY id LIMIT 1')->fetchColumn();
            if ($officeId === false) {
                $db->prepare('INSERT INTO offices (name, is_internal, is_active) VALUES (:name, 1, 1)')
                   ->execute(['name' => $cfg['office']]);
                $officeId = $db->lastInsertId();
            }

            $db->prepare(
                'INSERT INTO users
                    (employee_id, first_name, last_name, account, password_hash, must_change_password,
                     role, office_id, status, created_at)
                 VALUES
                    (:employee_id, :first_name, :last_name, :account, :hash, 1, \'admin\', :office_id, \'active\', NOW())'
            )->execute([
                'employee_id' => $cfg['employee_id'],
                'first_name'  => $cfg['first_name'],
                'last_name'   => $cfg['last_name'],
                'account'     => $cfg['account'],
                'hash'        => password_hash($cfg['password'], PASSWORD_DEFAULT),
                'office_id'   => $officeId,
            ]);
            $adminId = (int) $db->lastInsertId();

            $db->prepare('INSERT INTO password_history (user_id, password_hash) SELECT id, password_hash FROM users WHERE id = :id')
               ->execute(['id' => $adminId]);
            $db->prepare(
                "INSERT INTO audit_logs (actor_id, action, role_label, entity_type, entity_id, reason)
                 VALUES (:id, 'default_admin_created', 'Account Management', 'user', :id2, 'First run: no accounts existed')"
            )->execute(['id' => $adminId, 'id2' => $adminId]);

            error_log('REQSched: built-in Admin created (' . $cfg['account'] . '). Change its password after the first sign-in.');
        } catch (PDOException $e) {
            // two first requests at the same moment: the other one already created it
            if ((int) $db->query('SELECT COUNT(*) FROM users')->fetchColumn() === 0) throw $e;
        }
    }
}
