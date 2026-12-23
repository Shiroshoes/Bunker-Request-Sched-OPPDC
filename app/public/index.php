<?php
// Single front door. Every request — page loads and /api/* calls alike —
// passes through here, which is what guarantees Auth checks always run.
//
// IMPORTANT: page routes below deliberately match the exact nested path
// shared/layout.js's route() helper already generates — e.g.
// /manager/review/review.html, not a shortened /manager/review. That
// generator was built assuming every page lives at
// template/<role>/<page>/<page>.html and uses relative "../../" links
// accordingly (see layout.js's PAGES/route()/CONFIG.LOGIN). Matching that
// exact shape here means NONE of the existing HTML/JS needs to change —
// the router is what adapted to the frontend, not the other way around.

require_once __DIR__ . '/../core/Router.php';
require_once __DIR__ . '/../core/Auth.php';
require_once __DIR__ . '/../controllers/AuthController.php';
require_once __DIR__ . '/../controllers/AccountController.php';
require_once __DIR__ . '/../controllers/ProfileController.php';
require_once __DIR__ . '/../controllers/PrivacyController.php';
require_once __DIR__ . '/../controllers/RequestController.php';
require_once __DIR__ . '/../controllers/ReviewController.php';
require_once __DIR__ . '/../controllers/ReleaseController.php';
require_once __DIR__ . '/../controllers/AuditController.php';
require_once __DIR__ . '/../controllers/DownloadController.php';
require_once __DIR__ . '/../controllers/AttachmentController.php';
require_once __DIR__ . '/../controllers/PublicBoardController.php';

// The public board needs no session at all: skip it so visitors never get a
// cookie and can never be mistaken for a signed-in user.
$publicPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$isPublic = in_array($publicPath, ['/public/dashboard/dashboard.html', '/board', '/api/public/board'], true)
    || strncmp((string) $publicPath, '/api/download/', 14) === 0; // secure download links need no session
if (!$isPublic) Auth::start();

$router = new Router();

// ================= JSON API =================
// PUBLIC (no login): read-only board for requesting offices and the public.
$router->get('/api/public/board', fn() => PublicBoardController::index());

$router->post('/api/login',  fn() => AuthController::login());
$router->post('/api/logout', fn() => AuthController::logout());
$router->get('/api/me',      fn() => AuthController::me());

$router->get('/api/accounts',                     fn() => AccountController::index());
$router->post('/api/accounts',                     fn() => AccountController::create());
$router->put('/api/accounts/{id}',                 fn($p) => AccountController::update($p));
$router->post('/api/accounts/{id}/deactivate',     fn($p) => AccountController::deactivate($p));
$router->post('/api/accounts/{id}/reactivate',     fn($p) => AccountController::reactivate($p));
$router->post('/api/accounts/{id}/reset-password', fn($p) => AccountController::resetPassword($p));

$router->get('/api/profile',           fn() => ProfileController::show());
$router->put('/api/profile',           fn() => ProfileController::update());
$router->post('/api/profile/password', fn() => ProfileController::changePassword());
$router->post('/api/profile/avatar',   fn() => ProfileController::uploadAvatar());
$router->delete('/api/profile/avatar', fn() => ProfileController::removeAvatar());
$router->get('/api/avatars/{file}', fn($p) => ProfileController::avatarFile($p));

$router->get('/api/privacy-settings', fn() => PrivacyController::show());
$router->put('/api/privacy-settings', fn() => PrivacyController::update());

$router->get('/api/requests',                     fn() => RequestController::index());
$router->post('/api/requests',                     fn() => RequestController::create());
$router->get('/api/requests/{ref}',                fn($p) => RequestController::show($p));
$router->put('/api/requests/{ref}',                fn($p) => RequestController::update($p));
$router->post('/api/requests/{ref}/archive',       fn($p) => RequestController::archive($p));
$router->post('/api/requests/{ref}/restore',       fn($p) => RequestController::restore($p));
$router->post('/api/requests/{ref}/request-info',  fn($p) => RequestController::requestInfo($p));
$router->post('/api/requests/{ref}/review',        fn($p) => ReviewController::save($p));
$router->post('/api/requests/{ref}/ongoing',       fn($p) => ReviewController::markOngoing($p));
$router->post('/api/requests/{ref}/pending',       fn($p) => ReviewController::backToPending($p));
$router->post('/api/requests/{ref}/release',       fn($p) => ReleaseController::release($p));

$router->get('/api/requests/{ref}/attachments',    fn($p) => AttachmentController::index($p));
$router->post('/api/requests/{ref}/attachments',   fn($p) => AttachmentController::add($p));
$router->get('/api/attachments/{id}',              fn($p) => AttachmentController::download($p));

$router->get('/api/audit', fn() => AuditController::index());
$router->get('/api/download/{token}', fn($p) => DownloadController::serve($p));

// ================= HTML pages =================
// Each entry: [URL path, template file, required role-check].
// Role check is a closure so "any logged-in role" and "one specific role"
// both read the same way.
// Adds ?v=<last change time> to every static script and stylesheet address, so a browser never keeps
// running an older copy of a file after the project was updated.
$bust = function (string $html): string {
    return preg_replace_callback('~((?:src|href)=")((?:\.\./)+static/[^"?]+\.(?:js|css))(")~', function ($m) {
        $file = __DIR__ . '/../' . preg_replace('~^(?:\.\./)+~', '', $m[2]);
        return $m[1] . $m[2] . (is_file($file) ? '?v=' . filemtime($file) : '') . $m[3];
    }, $html);
};

$view = function (string $path) use ($bust) {
    ob_start();
    require __DIR__ . '/../template/' . $path;
    $html = $bust(ob_get_clean());

    // Keep this browser's saved session note identical to the real server session,
    // for every tab, even after the browser's site data was cleared. Signed out -> removed.
    // (written only when it differs, so other tabs are not woken by a change that is not a change)
    $note = Auth::check()
        ? 'var e=' . json_encode($_SESSION['employee_id'], JSON_HEX_TAG | JSON_HEX_AMP) . ',r=' . json_encode($_SESSION['role'], JSON_HEX_TAG | JSON_HEX_AMP)
          . ',c=null;try{c=JSON.parse(localStorage.getItem("reqsched.session"))}catch(x){}'
          . 'if(!c||c.employeeId!==e||c.role!==r)localStorage.setItem("reqsched.session",JSON.stringify({employeeId:e,role:r,at:Date.now()}))'
        : 'if(localStorage.getItem("reqsched.session")!==null)localStorage.removeItem("reqsched.session")';
    echo preg_replace('/<head>/i', '<head><script>try{' . $note . '}catch(e){}</script>', $html, 1);
};
// Pages REDIRECT (login page / the person's own home); only /api/* returns JSON errors.
$any   = fn() => Auth::pageGuard();
$admin = fn() => Auth::pageGuard('admin');
$manager = fn() => Auth::pageGuard('manager');
$staff = fn() => Auth::pageGuard('staff');

$pages = [
    // path => [template file, access check]
    // public, but someone already signed in (in any tab) goes straight to their own
    // home page. They can only reach this form again after signing out.
    '/login/login.html'                         => ['login/login.html', function () {
        if (Auth::check()) Auth::redirect(Auth::homeFor($_SESSION['role']));
        header('Cache-Control: no-store');
    }],
    '/admin/privacypolicy/privacypolicy.html'   => ['admin/privacypolicy/privacypolicy.html', $any],
    '/admin/profile/profile.html'               => ['admin/profile/profile.html', $any],

    '/admin/dashboard/dashboard.html'           => ['admin/dashboard/dashboard.html', $admin],
    '/admin/accounts/accounts.html'             => ['admin/accounts/accounts.html', $admin],
    '/admin/privacy-access/privacy-access.html' => ['admin/privacy-access/privacy-access.html', $admin],
    '/admin/help/help.html'                     => ['admin/help/help.html', $admin],

    // Admin uses the same Review & Schedule pages as the Manager
    '/admin/review/review.html'                 => ['manager/review/review.html', $admin],
    '/admin/release/release.html'               => ['manager/release/release.html', $admin],
    '/admin/released/released.html'             => ['manager/released/released.html', $admin],

    '/manager/dashboard/dashboard.html'         => ['manager/dashboard/dashboard.html', $manager],
    '/manager/review/review.html'               => ['manager/review/review.html', $manager],
    '/manager/release/release.html'             => ['manager/release/release.html', $manager],
    '/manager/released/released.html'           => ['manager/released/released.html', $manager],
    '/manager/audit/audit.html'                 => ['manager/audit/audit.html', $manager],

    '/staff/dashboard/dashboard.html'           => ['staff/dashboard/dashboard.html', $staff],
    '/staff/receive/receive.html'               => ['staff/receive/receive.html', $staff],
    '/staff/submissions/submissions.html'       => ['staff/submissions/submissions.html', $staff],
    '/staff/audit/audit.html'                   => ['staff/audit/audit.html', $staff],
];

foreach ($pages as $urlPath => [$templateFile, $check]) {
    $router->get($urlPath, function () use ($view, $templateFile, $check) {
        if ($check) $check();
        $view($templateFile);
    });
}

// NOTE: PAGES in layout.js's route() also defines an 'audit' entry as
// ["{role}", "audit"] — meaning Admin would be sent to
// /admin/audit/audit.html if anything ever linked to it for that role, but
// no such page exists in template/admin/. Add one (copying the
// manager/staff audit page's role-everything view) before any Admin-facing
// link to "audit" is added, or that link will 404.

// PUBLIC page (no login), same URL shape as the other pages:
//   http://reqsched.local/public/dashboard/dashboard.html   (/board also works)
$publicBoard = function () use ($bust) {
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: no-referrer');
    ob_start();
    require __DIR__ . '/../template/public/dashboard/dashboard.html';
    echo $bust(ob_get_clean());
};
$router->get('/public/dashboard/dashboard.html', $publicBoard);
$router->get('/board', $publicBoard);

// Any other page address under a role folder (a page that does not exist, or one
// that was never built, like /admin/audit/audit.html) is treated the same way:
// signed out -> login page; signed in -> back to their own home. Nothing is revealed.
foreach (['admin', 'manager', 'staff'] as $folder) {
    $router->get("/$folder/{page}/{file}", function () {
        Auth::pageGuard();
        Auth::redirect(Auth::homeFor($_SESSION['role']) . '?denied=1');
    });
}

$router->get('/', function () {
    Auth::redirect(Auth::check() ? Auth::homeFor($_SESSION['role']) : Auth::url('/login/login.html'));
});

$router->dispatch();
