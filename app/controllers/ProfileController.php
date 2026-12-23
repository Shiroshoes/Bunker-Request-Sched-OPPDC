<?php
// Profile page — matches profile.html / profile.js: personal info, avatar,
// and self-service password change. Any signed-in role can reach this;
// it's always scoped to Auth::user()['id'], never an id from the request,
// so one account can never edit another's profile through this controller.

require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../core/Audit.php';
require_once __DIR__ . '/../models/User.php';
require_once __DIR__ . '/../models/Office.php';
require_once __DIR__ . '/../config/constants.php';

class ProfileController
{
    public static function show(): void
    {
        Auth::requireLogin();
        $me = User::find(Auth::user()['id']);
        $office = Office::find((int) $me['office_id']);

        self::respond(200, ['user' => [
            'employee_id'   => $me['employee_id'],
            'first_name'    => $me['first_name'],
            'last_name'     => $me['last_name'],
            'middle_initial'=> $me['middle_initial'],
            'suffix'        => $me['suffix'],
            'account'       => $me['account'],
            'role'          => $me['role'],
            'office'        => $office['name'] ?? null,
            'office_id'     => (int) $me['office_id'],
            'registered'    => $me['created_at'],
            'last_sign_in'  => $me['last_sign_in_at'],
            'avatar_path'   => $me['profile_picture_path'],
        ]]);
    }

    public static function update(): void
    {
        Auth::requireLogin();
        $id = Auth::user()['id'];
        $d = json_decode(file_get_contents('php://input'), true) ?? [];

        $errors = [];
        if (empty($d['first_name'])) $errors['first_name'] = 'Enter your first name.';
        if (empty($d['last_name']))  $errors['last_name']  = 'Enter your last name.';
        if ($errors) { self::respond(422, ['errors' => $errors]); return; }

        // Intentionally NOT passing 'role', 'office_id', or 'account' here —
        // self-service profile editing can't touch those (matches the
        // "managed by an Account Manager" note already in profile.html).
        User::update($id, [
            'first_name'     => $d['first_name'],
            'last_name'      => $d['last_name'],
            'middle_initial' => $d['middle_initial'] ?? null,
            'suffix'         => $d['suffix'] ?? null,
        ], $id);

        Audit::log($id, 'profile_updated', 'user', $id, roleLabel: 'Profile');
        self::respond(200, ['ok' => true]);
    }

    public static function changePassword(): void
    {
        Auth::requireLogin();
        $id = Auth::user()['id'];
        $me = User::find($id);
        $d = json_decode(file_get_contents('php://input'), true) ?? [];

        $current = (string) ($d['current'] ?? '');
        $next    = (string) ($d['next'] ?? '');

        if (!password_verify($current, $me['password_hash'])) {
            self::respond(422, ['errors' => ['current' => "That isn't your current password."]]);
            return;
        }

        // 8-16 chars, upper+number+symbol — same rule as Account Management
        // (AccountController::passwordOk) and profile.html's checklist.
        if (strlen($next) < 8 || strlen($next) > 16
            || !preg_match('/[A-Z]/', $next) || !preg_match('/\d/', $next) || !preg_match('/[^A-Za-z0-9]/', $next)) {
            self::respond(422, ['errors' => ['next' => 'The new password must meet all the rules.']]);
            return;
        }

        if (password_verify($next, $me['password_hash'])) {
            self::respond(422, ['errors' => ['next' => 'The new password must be different from the current one.']]);
            return;
        }

        // "Not used on your last 5 passwords" — checked here, server-side,
        // since the frontend has no way to know the password history.
        foreach (User::recentPasswordHashes($id) as $oldHash) {
            if (password_verify($next, $oldHash)) {
                self::respond(422, ['errors' => ['next' => 'That password was used recently. Choose a different one.']]);
                return;
            }
        }

        User::updatePassword($id, $next);
        Audit::log($id, 'password_changed', 'user', $id, roleLabel: 'Profile');
        self::respond(200, ['ok' => true]);
    }

    public static function uploadAvatar(): void
    {
        Auth::requireLogin();
        $id = Auth::user()['id'];

        if (empty($_FILES['photo']) || $_FILES['photo']['error'] !== UPLOAD_ERR_OK) {
            self::respond(400, ['error' => 'No photo was uploaded.']);
            return;
        }
        $file = $_FILES['photo'];
        $allowed = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

        if ($file['size'] > 2 * 1024 * 1024) {
            self::respond(422, ['error' => 'The photo is larger than 2 MB.']);
            return;
        }
        $mime = mime_content_type($file['tmp_name']);
        if (!isset($allowed[$mime])) {
            self::respond(422, ['error' => 'Choose a JPG, PNG or WebP image.']);
            return;
        }

        // the photo is kept in the database (core/FileStore.php), not in a folder
        $before = User::find($id);
        $fileId = FileStore::put($file['tmp_name'], $mime);
        $filename = 'u' . $id . '_' . bin2hex(random_bytes(8)) . '.' . $allowed[$mime];
        $relativePath = 'api/avatars/' . $filename;
        User::setAvatar($id, $relativePath, $fileId);
        FileStore::delete(!empty($before['avatar_file_id']) ? (int) $before['avatar_file_id'] : null);
        Audit::log($id, 'profile_updated', 'user', $id, null, 'avatar changed', roleLabel: 'Profile');

        self::respond(200, ['avatar_path' => $relativePath]);
    }

    /** Shows a signed-in user's picture, read from the database. */
    public static function avatarFile(array $params): void
    {
        Auth::requireLogin();
        $name = $params['file'] ?? '';
        if (!preg_match('/^u(\d+)_[a-f0-9]{16}\.(jpg|png|webp)$/', $name, $m)) { http_response_code(404); return; }
        $u = User::find((int) $m[1]);
        if (!$u || empty($u['avatar_file_id']) || basename((string) $u['profile_picture_path']) !== $name) { http_response_code(404); return; }
        $types = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];
        FileStore::send((int) $u['avatar_file_id'], $name, $types[$m[2]], true);
    }

    public static function removeAvatar(): void
    {
        Auth::requireLogin();
        $id = Auth::user()['id'];
        $me = User::find($id);
        FileStore::delete(!empty($me['avatar_file_id']) ? (int) $me['avatar_file_id'] : null);
        User::setAvatar($id, null, null);
        Audit::log($id, 'profile_updated', 'user', $id, null, 'avatar removed', roleLabel: 'Profile');
        self::respond(200, ['ok' => true]);
    }

    private static function respond(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
    }
}
