<?php
// Privacy & Access page — matches privacy-access.html / privacy-access.js's
// switches + Data Protection Officer picker. Admin-only, same as Accounts.

require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../core/Audit.php';
require_once __DIR__ . '/../models/PrivacySettings.php';
require_once __DIR__ . '/../models/User.php';

class PrivacyController
{
    public static function show(): void
    {
        Auth::requireRole('admin');
        self::respond(200, [
            'settings' => PrivacySettings::get(),
            'staff'    => array_values(array_filter(User::all(), fn($u) => $u['status'] === 'active')),
        ]);
    }

    public static function update(): void
    {
        Auth::requireRole('admin');
        $actor = Auth::user();
        $before = PrivacySettings::get();
        $d = json_decode(file_get_contents('php://input'), true) ?? [];

        if (empty($d['dpo_user_id'])) {
            self::respond(422, ['error' => 'Choose a Data Protection Officer.']);
            return;
        }

        PrivacySettings::update($d, $actor['id']);

        // Flag it specifically when a protection was turned OFF — matches
        // privacy-access.js's "Turn off protections?" warning dialog.
        $turnedOff = [];
        foreach (['public_office_only','hide_contacts','restrict_sensitive','attachments_manager_only','verify_code_on_signin','auto_signout'] as $key) {
            if (!empty($before[$key]) && empty($d[$key])) $turnedOff[] = $key;
        }
        $reason = $turnedOff ? ('Turned off: ' . implode(', ', $turnedOff)) : null;

        Audit::log($actor['id'], 'privacy_settings_updated', 'privacy_settings', 1, null, $reason, $before, $d, 'Account Management');
        self::respond(200, ['ok' => true]);
    }

    private static function respond(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
    }
}
