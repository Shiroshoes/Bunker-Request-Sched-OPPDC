<?php
// Login/logout. This is the ONLY place that decides whether an account gets in.
//
// A login is accepted only if ALL of these are true:
//   1. The "account" value matches a row in `users` (unregistered accounts
//      are rejected — no such thing as a guest or auto-created login)
//   2. That row's status is 'active' (a deactivated account cannot sign in,
//      even with the correct password)
//   3. password_verify() confirms the submitted password against the
//      stored hash (plaintext passwords are never compared or stored)
//
// On any failure, the SAME generic message is returned regardless of which
// check failed — this stops an attacker from using the error message to
// find out whether a given account exists at all (account enumeration).

require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../core/Audit.php';
require_once __DIR__ . '/../models/User.php';
require_once __DIR__ . '/../config/constants.php';

class AuthController
{
    private const GENERIC_ERROR = 'Wrong account or password.';

    public static function login(): void
    {
        // One sign-in per browser: every tab shares the same session, so while
        // someone is signed in nobody can sign in again (as anyone) until they sign out.
        if (Auth::check()) {
            self::respond(409, [
                'error' => 'You are already signed in. Sign out first to use another account.',
                'home'  => Auth::homeFor($_SESSION['role']),
            ]);
            return;
        }

        $body = json_decode(file_get_contents('php://input'), true) ?? [];
        $account  = trim((string) ($body['account'] ?? ''));
        $password = (string) ($body['password'] ?? '');

        if ($account === '' || $password === '') {
            self::respond(400, ['error' => 'Account and password are required.']);
            return;
        }

        // ---- brute-force lockout (per account, tracked in the session) ----
        $attemptsKey = 'login_attempts_' . md5($account);
        $lockedUntilKey = 'login_locked_until_' . md5($account);
        if (!empty($_SESSION[$lockedUntilKey]) && time() < $_SESSION[$lockedUntilKey]) {
            $waitMin = (int) ceil(($_SESSION[$lockedUntilKey] - time()) / 60);
            self::respond(429, ['error' => "Too many attempts. Try again in about {$waitMin} minute(s)."]);
            return;
        }

        $user = User::findByAccount($account);

        // 1. Account must exist. 2. Must be active. 3. Password must verify.
        // All three are checked before any success path runs, and all three
        // failures return the identical generic error below.
        $valid = $user !== null
            && $user['status'] === 'active'
            && password_verify($password, $user['password_hash']);

        if (!$valid) {
            $_SESSION[$attemptsKey] = ($_SESSION[$attemptsKey] ?? 0) + 1;
            if ($_SESSION[$attemptsKey] >= MAX_LOGIN_ATTEMPTS) {
                $_SESSION[$lockedUntilKey] = time() + (LOGIN_LOCKOUT_MINUTES * 60);
                $_SESSION[$attemptsKey] = 0;
            }

            // Log the attempt only if the account genuinely exists — logging
            // failed attempts against account IDs that don't exist would
            // pollute audit_logs (its actor_id is a foreign key to users).
            if ($user !== null) {
                Audit::log($user['id'], 'login_failed', 'user', $user['id']);
            }

            self::respond(401, ['error' => self::GENERIC_ERROR]);
            return;
        }

        unset($_SESSION[$attemptsKey], $_SESSION[$lockedUntilKey]);

        Auth::login($user);
        User::touchLastSignIn((int) $user['id']);
        Audit::log((int) $user['id'], 'login_success', 'user', (int) $user['id']);

        self::respond(200, [
            'user' => [
                'id'                   => (int) $user['id'],
                'employee_id'          => $user['employee_id'],
                'first_name'           => $user['first_name'],
                'last_name'            => $user['last_name'],
                'role'                 => $user['role'],
                'office_id'            => (int) $user['office_id'],
                'must_change_password' => (bool) $user['must_change_password'],
            ],
        ]);
    }

    public static function logout(): void
    {
        $user = Auth::user();
        if ($user) {
            Audit::log($user['id'], 'logout', 'user', $user['id']);
        }
        Auth::logout();
        self::respond(200, ['ok' => true]);
    }

    public static function me(): void
    {
        Auth::requireLogin();
        self::respond(200, ['user' => Auth::user()]);
    }

    private static function respond(int $code, array $data): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode($data);
    }
}
