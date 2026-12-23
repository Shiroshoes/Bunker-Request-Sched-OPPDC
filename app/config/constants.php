<?php
// App-wide constants. Edit here, not in individual files.

define('APP_NAME', 'REQSched');

// '' if a VirtualHost's DocumentRoot points directly at the public/ folder
// (recommended — see README). Set to e.g. '/app/public' only if this
// project sits as a plain subfolder under XAMPP's default htdocs with no
// VirtualHost configured.
define('APP_BASE_PATH', '');

// Matches the "Sessions end automatically after 10 minutes of inactivity"
// text already shown on the login page.
define('SESSION_IDLE_MINUTES', 10);

// How many of a user's most recent passwords are checked to block reuse,
// matching "Not used on your last 5 passwords" on the profile page.
define('PASSWORD_HISTORY_LIMIT', 5);

// Lock an account after this many consecutive failed logins.
define('MAX_LOGIN_ATTEMPTS', 5);
define('LOGIN_LOCKOUT_MINUTES', 15);

// Files are kept in the database (core/FileStore.php); there is no uploads folder.
define('MAX_UPLOAD_BYTES', 10 * 1024 * 1024); // 10 MB

// ---- Built-in first-run Admin ---------------------------------------------
// Created automatically ONLY when the database has no accounts at all (first
// run). Nothing needs to be typed into phpMyAdmin. The account must change
// the password right after the first sign-in (the app asks for it).
// Change these before the very first run if you want different details.
define('DEFAULT_ADMIN', [
    'employee_id' => 'OPPDC-0101',
    'first_name'  => 'Jeo',
    'last_name'   => 'Administrator',
    'account'     => 'admin@gmail.com',
    'password'    => 'Admin123!',
    'office'      => 'Office of the Provincial Planning and Development Coordinator',
]);

// Secret used to rebuild each secure download link, so the Manager can see and copy the link again
// after the release. Change it to your own long random text before going live (links made with the
// old text stop working when it changes).
if (!defined('LINK_SECRET')) define('LINK_SECRET', 'change-this-reqsched-link-secret');
