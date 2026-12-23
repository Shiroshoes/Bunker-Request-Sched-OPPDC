<?php
require_once __DIR__ . '/../core/Database.php';

class Office
{
    public static function all(): array
    {
        $db = Database::connection();
        return $db->query('SELECT id, name, official_email, focal_person, is_internal, is_active FROM offices ORDER BY name')
                   ->fetchAll();
    }

    public static function find(int $id): ?array
    {
        $db = Database::connection();
        $stmt = $db->prepare('SELECT * FROM offices WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    /**
     * The intake form (receive.js) sends the office as a plain typed name,
     * not an id — matching the <input list="officeList"> autocomplete that
     * lets Staff type a name not already in the suggestion list. This looks
     * up that name, creating the office on first use if needed, so the
     * requests table can still store a clean office_id foreign key.
     */
    public static function findOrCreateByName(string $name): int
    {
        $db = Database::connection();
        $name = trim($name);

        $stmt = $db->prepare('SELECT id FROM offices WHERE name = :name LIMIT 1');
        $stmt->execute(['name' => $name]);
        $id = $stmt->fetchColumn();
        if ($id) return (int) $id;

        $stmt = $db->prepare('INSERT INTO offices (name, is_internal, is_active) VALUES (:name, 0, 1)');
        $stmt->execute(['name' => $name]);
        return (int) $db->lastInsertId();
    }
}
