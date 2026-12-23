<?php
// Session + role checks. Every protected route calls Auth::requireLogin()
// or Auth::requireRole(...) before any controller code runs.

require_once __DIR__ . '/../config/constants.php';

class Auth
{
    public static function start(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_set_cookie_params([
                'lifetime' => 0,
                'path'     => '/',
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
            session_start();
        }
        self::enforceIdleTimeout();
    }

    private static function enforceIdleTimeout(): void
    {
        if (!isset($_SESSION['user_id'])) return;

        $now = time();
        if (isset($_SESSION['last_activity'])
            && ($now - $_SESSION['last_activity']) > SESSION_IDLE_MINUTES * 60) {
            self::logout();
            // Signing in again must still work after an idle timeout: start a fresh session.
            if (self::requestPath() === '/api/login') { session_start(); return; }
            // a page gets sent to the login screen; an API call gets JSON
            if (self::isPageRequest()) self::redirect(self::url('/login/login.html?timeout=1'));
            self::deny('Session expired from inactivity.', 401);
        }
        $_SESSION['last_activity'] = $now;
    }

    public static function check(): bool
    {
        return isset($_SESSION['user_id']);
    }

    /** The signed-in user's session data (never the password hash). */
    public static function user(): ?array
    {
        if (!self::check()) return null;
        return [
            'id'          => $_SESSION['user_id'],
            'employee_id' => $_SESSION['employee_id'],
            'role'        => $_SESSION['role'],
            'first_name'  => $_SESSION['first_name'],
            'last_name'   => $_SESSION['last_name'],
            'office_id'   => $_SESSION['office_id'],
        ];
    }

    public static function requireLogin(): void
    {
        if (!self::check()) {
            self::deny('You must be signed in.', 401);
        }
    }

    // ---------- guards for HTML PAGES (they redirect; the API guards below return JSON) ----------

    /** Every page the browser opens (anything that is not /api/...). */
    public static function isPageRequest(): bool
    {
        return strpos(self::requestPath(), '/api/') !== 0;
    }

    /** The request path without APP_BASE_PATH, e.g. /api/login. */
    public static function requestPath(): string
    {
        $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        $base = defined('APP_BASE_PATH') ? APP_BASE_PATH : '';
        if ($base !== '' && strpos($path, $base) === 0) $path = substr($path, strlen($base));
        return $path;
    }

    public static function url(string $path): string
    {
        return (defined('APP_BASE_PATH') ? APP_BASE_PATH : '') . $path;
    }

    public static function homeFor(string $role): string
    {
        $role = in_array($role, ['admin', 'manager', 'staff'], true) ? $role : 'staff';
        return self::url("/$role/dashboard/dashboard.html");
    }

    public static function redirect(string $to): void
    {
        header('Cache-Control: no-store');
        header('Location: ' . $to);
        exit;
    }

    /**
     * Run before a page's HTML is sent.
     *   not signed in      -> login page
     *   wrong role         -> that person's OWN home page (the page is never shown)
     *   allowed            -> carry on, with caching off so the Back button after
     *                         signing out cannot bring the page back
     * Pass no roles to allow any signed-in role.
     */
    public static function pageGuard(string ...$roles): void
    {
        if (!self::check()) self::redirect(self::url('/login/login.html?signin=1'));
        if ($roles && !in_array($_SESSION['role'], $roles, true)) {
            self::redirect(self::homeFor($_SESSION['role']) . '?denied=1');
        }
        header('Cache-Control: no-store, max-age=0');
    }

    /** Pass one or more allowed roles, e.g. Auth::requireRole('admin'). */
    public static function requireRole(string ...$roles): void
    {
        self::requireLogin();
        if (!in_array($_SESSION['role'], $roles, true)) {
            self::deny('You do not have access to this.', 403);
        }
    }

    public static function login(array $user): void
    {
        // Regenerating the session ID on login prevents session fixation.
        session_regenerate_id(true);
        $_SESSION['user_id']       = (int) $user['id'];
        $_SESSION['employee_id']   = $user['employee_id'];
        $_SESSION['role']          = $user['role'];
        $_SESSION['first_name']    = $user['first_name'];
        $_SESSION['last_name']     = $user['last_name'];
        $_SESSION['office_id']     = (int) $user['office_id'];
        $_SESSION['last_activity'] = time();
    }

    public static function logout(): void
    {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
        }
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }
    }

    private static function deny(string $message, int $code): void
    {
        http_response_code($code);
        header('Content-Type: application/json');
        echo json_encode(['error' => $message]);
        exit;
    }
}
