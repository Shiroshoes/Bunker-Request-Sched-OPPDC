# REQSched — PHP Backend (integrated into `app/`)

## Housekeeping done on this zip before anything else
Three things in the uploaded zip would have caused real bugs, independent
of where it's hosted, so they're fixed in this copy:
1. **`template/static/` was a full duplicate** of `static/` (byte-identical,
   confirmed with `diff`) — removed, since it was never referenced by any
   page and just doubled the project's size.
2. **Several orphaned script files** (`manager/review.js`, `manager/release.js`,
   `manager/released.js`, `manager/audit.js`, `manager/manager.js`,
   `Staff/audit.js`, `Staff/submissions.js`, `Staff/staff.js`) — none of
   them are referenced by any `.html` file; the pages all load the newer,
   nested versions (`manager/review/review.js`, etc.) instead. Removed.
3. **`static/script/Staff/` vs. `static/script/staff/`** — every page's
   `<script src="...static/script/staff/...">` tag is lowercase, but the
   actual files were under a capitalized `Staff/` folder. This only
   "worked" by accident on Windows (NTFS is case-insensitive); it would
   404 on a case-sensitive filesystem — which matters a lot given your
   question below. Renamed to lowercase.

## Can this run outside the XAMPP folder? Yes.
XAMPP's Apache isn't actually tied to `C:\xampp\htdocs` — that's just its
*default* `DocumentRoot`. You can point it at any folder with a
**VirtualHost**:

1. Open `C:\xampp\apache\conf\extra\httpd-vhosts.conf` and add:
   ```apache
   <VirtualHost *:80>
       ServerName reqsched.local
       DocumentRoot "C:/path/to/your/app/public"
       <Directory "C:/path/to/your/app/public">
           AllowOverride All
           Require all granted
       </Directory>
   </VirtualHost>
   ```
   Point `DocumentRoot` at this project's `public/` folder specifically —
   not the project root — so `config/`, `core/`, `models/`, `controllers/`,
   and `database/` are never web-accessible, only `public/index.php` is.
2. Make sure `httpd.conf` has `Include conf/extra/httpd-vhosts.conf`
   uncommented (it is, by default, in most XAMPP installs).
3. Add a line to `C:\Windows\System32\drivers\etc\hosts` (as Administrator):
   ```
   127.0.0.1   reqsched.local
   ```
4. Restart Apache. Visit `http://reqsched.local/` — it now serves straight
   from your folder, wherever it lives, with clean URLs and no
   `/app/public/` prefix.

With this setup, leave `APP_BASE_PATH` in `config/constants.php` as `''`
(already the default). If you'd rather skip the VirtualHost and just drop
this folder under `htdocs` as a subfolder instead, set `APP_BASE_PATH` to
match — e.g. `'/app/public'` — and everything else works unchanged.

## Install
1. Place this folder wherever you like (see above for either approach).
2. Start Apache and MySQL in the XAMPP control panel.
3. In phpMyAdmin, create a database named `reqsched`, then import, in order:
   - `database/reqsched_schema.sql`
   - `database/seed.sql`
4. Check `config/db.php` matches your MySQL setup (XAMPP defaults are
   already filled in).

## Try it
Visit `/login/login.html` and sign in with any of the seeded accounts —
password is `Admin@12345` for all of them:
- `juan.delacruz@gmail.com` — **admin**
- `maria.santos@gmail.com` — **staff**
- `pedro.reyes@gmail.com` — **manager**
- `ana.cruz@gmail.com` — **manager, but deactivated** — confirms login
  correctly rejects a deactivated account even with the right password.

## What's wired up end-to-end vs. what's still a JS stub
**Backend fully built, login's `fetch()` already wired to it:**
login/logout (real DB check: unregistered and deactivated accounts are
both rejected), Account Management (list/create/edit/deactivate/
reactivate/reset-password), Profile (edit info, change password with
reuse/history checks, avatar upload), Privacy & Access settings, and the
**entire request lifecycle** — intake (`receive.html`), the Staff
submissions list and edit, the Manager review queue (checklist, priority,
scheduling, "request more info", mark On-going), Data Release (file
upload, privacy checks, delivery method, secure 7-day download links), and
the role-scoped Audit log (Staff sees only their own entries; Manager/Admin
see everything).

**Backend built, but the page's own `fetch()` call is still the
`// TODO` stub** (same pattern as login.js before this update — point
each at the endpoint listed, same request/response shape the page already
assumes):

| Page | Endpoint(s) |
|---|---|
| Dashboard (all 3 roles) | `GET /api/requests?scope=queue` or `scope=all` |
| Accounts | `GET/POST /api/accounts`, `PUT .../{id}`, `.../{id}/deactivate`, `.../{id}/reactivate`, `.../{id}/reset-password` |
| Profile | `GET/PUT /api/profile`, `POST /api/profile/password`, `POST /api/profile/avatar` |
| Privacy & Access | `GET/PUT /api/privacy-settings` |
| Staff → Receive | `POST /api/requests` |
| Staff → Submissions | `GET /api/requests?scope=mine`, `PUT /api/requests/{ref}` |
| Manager → Review | `GET /api/requests/{ref}`, `POST /api/requests/{ref}/review`, `POST /api/requests/{ref}/ongoing`, `POST /api/requests/{ref}/request-info` |
| Manager → Release | `POST /api/requests/{ref}/release` (as `multipart/form-data`, not JSON — it carries a file) |
| Audit (Staff & Manager) | `GET /api/audit` |

`shared/sample-data.js` and `shared/request-store.js` (the localStorage
stand-ins) can be deleted once every page above is pointed at its real
endpoint — same as discussed for `sample-data.js` earlier.

## Known gaps worth knowing about
- **`PAGES.audit` in `layout.js`** resolves to `/admin/audit/audit.html`
  for the Admin role (`["{role}", "audit"]`), but no `template/admin/audit/`
  page exists yet — only `manager/audit` and `staff/audit` do. If an Admin
  link to Audit is ever added to the sidebar, that page needs to exist
  first, or it 404s. `index.php` doesn't register a route for it yet,
  for the same reason.
- **`request_reviews.assigned_to`** is a real foreign key to `users`, but
  `review.js`'s "Assigned to" dropdown currently sends the Staff member's
  *display name* (`REQ.fullName(a)`), not their id. `ReviewModel` matches
  on name as a workaround, which breaks if two Staff share a name — when
  that dropdown is next touched, switching its `<option value>` to the
  Staff member's `employee_id` or database id removes this fragility
  entirely.
- **CSS**: several files referenced by `<link>` tags weren't included in
  this zip (e.g. `shared/layout.css`, `shared/dashboard.css` *were*
  included this time, so most of it should render — but double-check
  against what's actually in `static/css/` if something looks unstyled).

## Folder structure
Same rationale as the "REQSched Backend Filing Guide" doc from earlier —
`config/`, `core/`, `models/`, `controllers/`, `public/` are new; `static/`
and `template/` are your existing frontend, untouched apart from the
housekeeping fixes above.
