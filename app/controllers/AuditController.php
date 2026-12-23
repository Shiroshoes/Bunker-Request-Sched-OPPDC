<?php
// Backs manager/audit and staff/audit (both load shared/audit.js).
// Any signed-in role can reach this; AuditLog::forViewer() does the actual
// narrowing — Staff gets only their own entries, Manager/Admin get all.

require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../models/AuditLog.php';
require_once __DIR__ . '/../models/RequestModel.php';

class AuditController
{
    public static function index(): void
    {
        Auth::requireLogin();
        $user = Auth::user();
        $rows = AuditLog::forViewer($user['role'], $user['id']);

        // Some actions are logged with a code (login_success); show them in plain words.
        $words = [
            'login_success' => ['Signed in', 'Sign-in'], 'login_failed' => ['Failed sign-in attempt', 'Sign-in'],
            'logout' => ['Signed out', 'Sign-in'],
            'account_created' => ['Created account', 'Account Management'], 'account_edited' => ['Edited account', 'Account Management'],
            'account_deactivated' => ['Deactivated account', 'Account Management'], 'account_reactivated' => ['Reactivated account', 'Account Management'],
            'password_reset' => ['Reset password', 'Account Management'], 'password_changed' => ['Changed password', 'Profile'],
            'profile_updated' => ['Updated profile', 'Profile'], 'default_admin_created' => ['Built-in Admin created', 'Account Management'],
            'privacy_settings_updated' => ['Updated privacy settings', 'Account Management'],
        ];
        $entries = array_map(function ($r) use ($words) {
            [$action, $role] = $words[$r['action']] ?? [$r['action'], null];
            return [
                't'      => RequestModel::toMs($r['created_at']),
                'user'   => trim($r['actor_name'] ?? '') ?: 'System',
                'role'   => $r['role_label'] ?: ($role ?: 'System'),
                'action' => $action,
                'record' => $r['reference_no'] ?: ($r['target_account'] ?: '—'),
            ];
        }, $rows);

        self::respond(200, ['entries' => $entries]);
    }

    private static function respond(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
    }
}
