<?php
// All direct access to the `users` and `password_history` tables lives here.
// Controllers call these methods; they never write SQL themselves.

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../config/constants.php';

class User
{
    /** Used by login — looks up by the "account" (username/email) field. */
    public static function findByAccount(string $account): ?array
    {
        $db = Database::connection();
        $stmt = $db->prepare('SELECT * FROM users WHERE account = :account LIMIT 1');
        $stmt->execute(['account' => $account]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function find(int $id): ?array
    {
        $db = Database::connection();
        $stmt = $db->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    /** List for the Account Management table. Never includes password_hash. */
    public static function all(): array
    {
        $db = Database::connection();
        $stmt = $db->query(
            "SELECT id, employee_id, first_name, last_name, middle_initial, suffix,
                    account, role, status, last_sign_in_at, office_id, profile_picture_path
             FROM users
             ORDER BY employee_id"
        );
        return $stmt->fetchAll();
    }

    public static function accountTaken(string $account, ?int $excludeId = null): bool
    {
        $db = Database::connection();
        $sql = 'SELECT COUNT(*) FROM users WHERE account = :account';
        $params = ['account' => $account];
        if ($excludeId !== null) {
            $sql .= ' AND id != :exclude_id';
            $params['exclude_id'] = $excludeId;
        }
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        return (int) $stmt->fetchColumn() > 0;
    }

    private static function nextEmployeeId(): string
    {
        $db = Database::connection();
        // Matches the OPPDC-#### pattern already used in the DBML/UI mockups.
        $stmt = $db->query(
            "SELECT employee_id FROM users
             WHERE employee_id REGEXP '^OPPDC-[0-9]+$'
             ORDER BY CAST(SUBSTRING(employee_id, 7) AS UNSIGNED) DESC
             LIMIT 1"
        );
        $last = $stmt->fetchColumn();
        $next = $last ? ((int) substr($last, 6)) + 1 : 101;
        return 'OPPDC-' . str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }

    /** Creates an account. Returns the new user's id. */
    public static function create(array $d, int $createdBy): int
    {
        $db = Database::connection();
        $stmt = $db->prepare(
            'INSERT INTO users
                (employee_id, first_name, last_name, middle_initial, suffix, account,
                 password_hash, must_change_password, role, office_id, created_by, created_at)
             VALUES
                (:employee_id, :first_name, :last_name, :middle_initial, :suffix, :account,
                 :password_hash, 1, :role, :office_id, :created_by, NOW())'
        );
        $stmt->execute([
            'employee_id'    => self::nextEmployeeId(),
            'first_name'     => $d['first_name'],
            'last_name'      => $d['last_name'],
            'middle_initial' => ($d['middle_initial'] ?? '') ?: null,
            'suffix'         => ($d['suffix'] ?? '') ?: null,
            'account'        => $d['account'],
            'password_hash'  => password_hash($d['password'], PASSWORD_DEFAULT),
            'role'           => $d['role'],
            'office_id'      => $d['office_id'],
            'created_by'     => $createdBy,
        ]);
        $id = (int) $db->lastInsertId();
        self::addPasswordHistory($id, password_hash($d['password'], PASSWORD_DEFAULT));
        return $id;
    }

    /** Updates profile fields. Does NOT touch password or role unless passed. */
    public static function update(int $id, array $d, int $updatedBy): void
    {
        $db = Database::connection();
        $fields = [];
        $params = ['id' => $id, 'updated_by' => $updatedBy];
        foreach (['first_name', 'last_name', 'middle_initial', 'suffix', 'account', 'role', 'office_id'] as $col) {
            if (array_key_exists($col, $d)) {
                $fields[] = "$col = :$col";
                $params[$col] = $d[$col];
            }
        }
        if (!$fields) return;
        $sql = 'UPDATE users SET ' . implode(', ', $fields) . ', updated_by = :updated_by, updated_at = NOW() WHERE id = :id';
        $db->prepare($sql)->execute($params);
    }

    public static function setStatus(int $id, string $status, int $actorId): void
    {
        $db = Database::connection();
        // Each query gets exactly the parameters it uses (an extra one makes PDO fail).
        if ($status === 'deactivated') {
            $db->prepare(
                'UPDATE users SET status = :status, deactivated_at = NOW(), deactivated_by = :actor WHERE id = :id'
            )->execute(['status' => $status, 'actor' => $actorId, 'id' => $id]);
        } else {
            $db->prepare(
                'UPDATE users SET status = :status, reactivated_at = NOW() WHERE id = :id'
            )->execute(['status' => $status, 'id' => $id]);
        }
    }

    public static function touchLastSignIn(int $id): void
    {
        $db = Database::connection();
        $db->prepare('UPDATE users SET last_sign_in_at = NOW() WHERE id = :id')->execute(['id' => $id]);
    }

    public static function updatePassword(int $id, string $plainPassword): void
    {
        $db = Database::connection();
        $hash = password_hash($plainPassword, PASSWORD_DEFAULT);
        $db->prepare(
            'UPDATE users SET password_hash = :hash, password_changed_at = NOW(), must_change_password = 0 WHERE id = :id'
        )->execute(['hash' => $hash, 'id' => $id]);
        self::addPasswordHistory($id, $hash);
    }

    /** Admin sets a password for someone: they must change it at next sign-in. */
    public static function adminSetPassword(int $id, string $plainPassword): void
    {
        $db = Database::connection();
        $hash = password_hash($plainPassword, PASSWORD_DEFAULT);
        $db->prepare(
            'UPDATE users SET password_hash = :hash, password_changed_at = NOW(), must_change_password = 1 WHERE id = :id'
        )->execute(['hash' => $hash, 'id' => $id]);
        self::addPasswordHistory($id, $hash);
    }

    public static function recentPasswordHashes(int $id, int $limit = PASSWORD_HISTORY_LIMIT): array
    {
        $db = Database::connection();
        $stmt = $db->prepare(
            'SELECT password_hash FROM password_history WHERE user_id = :id ORDER BY created_at DESC LIMIT :limit'
        );
        $stmt->bindValue('id', $id, PDO::PARAM_INT);
        $stmt->bindValue('limit', $limit, PDO::PARAM_INT);
        $stmt->execute();
        return array_column($stmt->fetchAll(), 'password_hash');
    }

    public static function addPasswordHistory(int $id, string $hash): void
    {
        $db = Database::connection();
        $db->prepare('INSERT INTO password_history (user_id, password_hash) VALUES (:id, :hash)')
           ->execute(['id' => $id, 'hash' => $hash]);
    }

    public static function setAvatar(int $id, ?string $path, ?int $fileId = null): void
    {
        $db = Database::connection();
        $db->prepare('UPDATE users SET profile_picture_path = :path, avatar_file_id = :fid WHERE id = :id')
           ->execute(['path' => $path, 'fid' => $fileId, 'id' => $id]);
    }
}
