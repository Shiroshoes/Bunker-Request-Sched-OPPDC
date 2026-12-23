<?php
// Account Management page — matches accounts.html / accounts.js exactly:
// list + filter, add, edit, activate/deactivate, and (implied by the UI's
// "Passwords are never visible to Admin" note) never returns a password hash.
//
// Every route here requires the 'admin' role — Staff and Manager accounts
// cannot reach any of this, even by guessing the URL, because Auth::requireRole()
// runs before any method body executes.

require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../core/Audit.php';
require_once __DIR__ . '/../models/User.php';
require_once __DIR__ . '/../models/Office.php';

class AccountController
{
    private const VALID_ROLES = ['staff', 'manager', 'admin'];

    public static function index(): void
    {
        Auth::requireRole('admin');
        self::respond(200, ['accounts' => User::all()]);
    }

    public static function create(): void
    {
        Auth::requireRole('admin');
        $actor = Auth::user();
        $d = json_decode(file_get_contents('php://input'), true) ?? [];
        // The form has no office field: staff accounts belong to the creating admin's office.
        if (empty($d['office_id'])) $d['office_id'] = $actor['office_id'];

        $errors = self::validate($d, isCreate: true);
        if ($errors) {
            self::respond(422, ['errors' => $errors]);
            return;
        }

        if (User::accountTaken($d['account'])) {
            self::respond(422, ['errors' => ['account' => 'That account is already registered.']]);
            return;
        }

        $id = User::create($d, $actor['id']);
        Audit::log($actor['id'], 'account_created', 'user', $id, null, null, null, [
            'account' => $d['account'], 'role' => $d['role'],
        ]);

        self::respond(201, ['id' => $id]);
    }

    public static function update(array $params): void
    {
        Auth::requireRole('admin');
        $actor = Auth::user();
        $id = (int) $params['id'];
        $before = User::find($id);

        if (!$before) {
            self::respond(404, ['error' => 'Account not found.']);
            return;
        }

        $d = json_decode(file_get_contents('php://input'), true) ?? [];
        $errors = self::validate($d, isCreate: false);
        if ($errors) {
            self::respond(422, ['errors' => $errors]);
            return;
        }

        if (isset($d['account']) && User::accountTaken($d['account'], $id)) {
            self::respond(422, ['errors' => ['account' => 'That account is already registered.']]);
            return;
        }

        // You can't change your own role (matches the disabled Role box in the Edit dialog).
        if ($id === $actor['id'] && ($d['role'] ?? $before['role']) !== $before['role']) {
            self::respond(422, ['errors' => ['role' => "You can't change your own role."]]);
            return;
        }

        // Optional new password (the Edit dialog says "leave blank to keep the current one").
        $newPassword = (string) ($d['password'] ?? '');
        if ($newPassword !== '' && !self::passwordOk($newPassword)) {
            self::respond(422, ['errors' => ['password' => 'Password does not meet the requirements.']]);
            return;
        }
        unset($d['password']);

        User::update($id, $d, $actor['id']);
        if ($newPassword !== '') {
            User::adminSetPassword($id, $newPassword);
            Audit::log($actor['id'], 'password_reset', 'user', $id, roleLabel: 'Account Management');
        }
        Audit::log($actor['id'], 'account_edited', 'user', $id, null, null,
            ['role' => $before['role']], ['role' => $d['role'] ?? $before['role']]
        );

        self::respond(200, ['ok' => true]);
    }

    public static function deactivate(array $params): void
    {
        Auth::requireRole('admin');
        $actor = Auth::user();
        $id = (int) $params['id'];

        if ($id === $actor['id']) {
            self::respond(422, ['error' => 'You cannot deactivate your own account.']);
            return;
        }

        $target = User::find($id);
        if (!$target) {
            self::respond(404, ['error' => 'Account not found.']);
            return;
        }

        User::setStatus($id, 'deactivated', $actor['id']);
        Audit::log($actor['id'], 'account_deactivated', 'user', $id, roleLabel: 'Account Management');
        self::respond(200, ['ok' => true]);
    }

    public static function reactivate(array $params): void
    {
        Auth::requireRole('admin');
        $actor = Auth::user();
        $id = (int) $params['id'];

        $target = User::find($id);
        if (!$target) {
            self::respond(404, ['error' => 'Account not found.']);
            return;
        }

        User::setStatus($id, 'active', $actor['id']);
        Audit::log($actor['id'], 'account_reactivated', 'user', $id, roleLabel: 'Account Management');
        self::respond(200, ['ok' => true]);
    }

    /** Account Manager triggers a reset; a one-time link goes to the staff member. */
    public static function resetPassword(array $params): void
    {
        Auth::requireRole('admin');
        $actor = Auth::user();
        $id = (int) $params['id'];
        $target = User::find($id);

        if (!$target) {
            self::respond(404, ['error' => 'Account not found.']);
            return;
        }

        $db = \Database::connection();
        $token = bin2hex(random_bytes(32));
        $stmt = $db->prepare(
            'INSERT INTO password_reset_tokens (user_id, token_hash, requested_by, expires_at)
             VALUES (:user_id, :token_hash, :requested_by, DATE_ADD(NOW(), INTERVAL 24 HOUR))'
        );
        $stmt->execute([
            'user_id'      => $id,
            'token_hash'   => hash('sha256', $token),
            'requested_by' => $actor['id'],
        ]);

        Audit::log($actor['id'], 'password_reset', 'user', $id, roleLabel: 'Account Management');

        // TODO: deliver $token to the staff member out-of-band (email, or
        // shown once to the Admin to hand over). Never log the raw token.
        self::respond(200, ['ok' => true]);
    }

    private static function validate(array $d, bool $isCreate): array
    {
        $errors = [];
        if (empty($d['first_name']))               $errors['first_name'] = 'First name is required.';
        if (empty($d['last_name']))                $errors['last_name']  = 'Last name is required.';
        if (empty($d['account']))                  $errors['account']    = 'Account is required.';
        elseif (!filter_var($d['account'], FILTER_VALIDATE_EMAIL)) {
            $errors['account'] = 'Enter a valid account.';
        } elseif (!preg_match('/@gmail\.com$/i', (string) $d['account'])) {
            // Matches accounts.js's F.GMAIL_OK — gmail.com only, to rule out domain typos.
            $errors['account'] = 'Enter a gmail.com address.';
        }
        if (empty($d['role']) || !in_array($d['role'], self::VALID_ROLES, true)) {
            $errors['role'] = 'Choose a valid role.';
        }
        if ($isCreate && empty($d['office_id'])) $errors['office_id'] = 'Choose an office.';

        if ($isCreate) {
            // Matches the 8-16 char / uppercase / number / special-char rules
            // already shown in accounts.html's password checklist.
            if (!self::passwordOk((string) ($d['password'] ?? ''))) {
                $errors['password'] = 'Password does not meet the requirements.';
            }
        }
        return $errors;
    }

    private static function passwordOk(string $pw): bool
    {
        return strlen($pw) >= 8 && strlen($pw) <= 16
            && preg_match('/[A-Z]/', $pw) && preg_match('/\d/', $pw) && preg_match('/[^A-Za-z0-9]/', $pw);
    }

    private static function respond(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
    }
}
