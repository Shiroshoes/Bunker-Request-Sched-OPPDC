<?php
// Read-only queries for the Audit page (manager/audit, staff/audit).
// Writes go through core/Audit.php, never through this file.

require_once __DIR__ . '/../core/Database.php';

class AuditLog
{
    /**
     * Staff sees only their own entries ("own" in privacy-access.html's
     * capability table); Manager and Admin see everything.
     */
    public static function forViewer(string $role, int $viewerId): array
    {
        $db = Database::connection();
        $sql = "SELECT a.created_at, a.action, a.role_label,
                       CONCAT(u.first_name, ' ', u.last_name) AS actor_name,
                       a.entity_type, r.reference_no, tu.account AS target_account
                FROM audit_logs a
                LEFT JOIN users u ON u.id = a.actor_id
                LEFT JOIN requests r ON r.id = a.request_id
                LEFT JOIN users tu ON a.entity_type = 'user' AND tu.id = a.entity_id";
        $params = [];
        if ($role === 'staff') {
            $sql .= ' WHERE a.actor_id = :viewer_id';
            $params['viewer_id'] = $viewerId;
        }
        $sql .= ' ORDER BY a.created_at DESC, a.id DESC LIMIT 500';

        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }
}
