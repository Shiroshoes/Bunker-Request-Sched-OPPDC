<?php
// The one function every state-changing action calls. Keeping this in one
// place means you never have to remember to "add the audit log part" —
// controllers just call Audit::log() and move on.

require_once __DIR__ . '/Database.php';

class Audit
{
    public static function log(
        ?int $actorId,
        string $action,
        string $entityType,
        ?int $entityId = null,
        ?int $requestId = null,
        ?string $reason = null,
        $oldValue = null,
        $newValue = null,
        ?string $roleLabel = null
    ): void {
        $db = Database::connection();
        $stmt = $db->prepare(
            'INSERT INTO audit_logs
                (actor_id, action, role_label, entity_type, entity_id, request_id, reason, old_value, new_value, ip_address)
             VALUES
                (:actor_id, :action, :role_label, :entity_type, :entity_id, :request_id, :reason, :old_value, :new_value, :ip_address)'
        );
        $stmt->execute([
            'actor_id'    => $actorId,
            'action'      => $action,
            'role_label'  => $roleLabel,
            'entity_type' => $entityType,
            'entity_id'   => $entityId,
            'request_id'  => $requestId,
            'reason'      => $reason,
            'old_value'   => $oldValue !== null ? json_encode($oldValue) : null,
            'new_value'   => $newValue !== null ? json_encode($newValue) : null,
            'ip_address'  => $_SERVER['REMOTE_ADDR'] ?? null,
        ]);
    }
}
