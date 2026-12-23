// REQSched shared shell. Every page after login loads this first.
//
// It builds the sidebar, fills the user chip (top right, opens the profile),
// and gives every page the same:
//   REQ.toast(type, title, text)   small floating message ("signal")
//   REQ.confirm({...})             confirm dialog, returns a Promise<boolean>
//   REQ.openSignOut()              the sign-out dialog (also: any [data-signout])
//   REQ.getUser() / REQ.setUser()  the signed-in person (sample data for now)
//
// Page markup needs:   <body data-page="accounts" data-role="admin">
//                      <aside data-sidebar></aside>   <a data-user-chip></a>
//   data-role = who may open the page: "admin", "manager", "staff", several
//   separated by spaces, or "any" (every signed-in user). The sidebar is built
//   from the role of the person who logged in.

(function () {
  "use strict";

  // ---------------- things you will probably change ----------------
  // Every page sits at  template/<folder>/<page>/<page>.html  (same depth),
  // so a route is the same relative path from any page.
  const PAGES = {
    // admin
    dashboard:     ["{role}", "dashboard"], // one per role, same page
    accounts:      ["admin", "accounts"],
    privacy:       ["admin", "privacy-access"],
    help:          ["admin", "help"],
    // manager
    review:        ["manager", "review"],
    release:       ["manager", "release"],
    released:      ["manager", "released"],
    // staff
    submissions:   ["staff", "submissions"],
    receive:       ["staff", "receive"],
    // same page for every role
    profile:       ["admin", "profile"],
    privacypolicy: ["admin", "privacypolicy"],
    // audit log: one page per role, picked from the signed-in role (see route())
    audit:         ["{role}", "audit"],
  };

  const CONFIG = {
    LOGIN: "../../login/login.html",
    // the first page each role sees after logging in
    HOME: { admin: "dashboard", manager: "dashboard", staff: "dashboard" },
    IDLE_MINUTES: 10, // same as the login page: "Sessions end after 10 minutes"
  };

  const BRAND = {
    LOGO_SRC: "../../../static/img/logo.png", // drop your PNG at static/img/logo.png
    LOGO_FALLBACK: "O",
    NAME: "REQSched",
    SUBTITLE: "OPPDC Bataan",
  };

  const ROLES = [
    { id: "staff", short: "Staff", title: "Receiving" },
    { id: "manager", short: "Manager", title: "Releaser" },
    { id: "admin", short: "Admin", title: "Account Manager" },
  ].map((r) => ({ ...r, label: `${r.short} (${r.title})` }));

  // Placeholder shown for a split second before the real user loads from the server.
  const DEFAULT_USER = {
    first: "Juan", middle: "D", last: "Dela Cruz", suffix: "",
    email: "juan.delacruz@gmail.com",
    employeeId: "OPPDC-0105",
    role: "admin",
    office: "Office of the Provincial Planning and Development Coordinator",
    registered: "Dec 1, 2026",
    lastSignIn: "Today, 8:40 AM",
    avatar: "",
  };

  // ---------------- icons (Heroicons) ----------------
  const ICONS = {
    "squares-2x2": '<path d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z"/>',
    "user-group": '<path d="M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z"/>',
    "shield-check": '<path d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z"/>',
    "question-mark-circle": '<path d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 5.25h.008v.008H12v-.008Z"/>',
    "chevron-left": '<path d="m15.75 19.5-7.5-7.5 7.5-7.5"/>',
    "chevron-right": '<path d="m8.25 4.5 7.5 7.5-7.5 7.5"/>',
    "chevron-down": '<path d="m19.5 8.25-7.5 7.5-7.5-7.5"/>',
    "chevron-left": '<path d="M15.75 19.5 8.25 12l7.5-7.5"/>',
    "chevron-right": '<path d="m8.25 4.5 7.5 7.5-7.5 7.5"/>',
    "magnifying-glass": '<path d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"/>',
    "arrow-right-on-rectangle": '<path d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9"/>',
    "inbox": '<path d="M2.25 13.5h3.86a2.25 2.25 0 0 1 2.012 1.244l.256.512a2.25 2.25 0 0 0 2.013 1.244h3.218a2.25 2.25 0 0 0 2.013-1.244l.256-.512a2.25 2.25 0 0 1 2.013-1.244h3.859m-19.5.338V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18v-4.162c0-.224-.034-.447-.1-.661L19.24 5.338a2.25 2.25 0 0 0-2.15-1.588H6.911a2.25 2.25 0 0 0-2.15 1.588L2.35 13.177a2.25 2.25 0 0 0-.1.661Z"/>',
    "check": '<path d="m4.5 12.75 6 6 9-13.5"/>',
    "check-circle": '<path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>',
    "x-circle": '<path d="m9.75 9.75 4.5 4.5m0-4.5-4.5 4.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>',
    "exclamation-triangle": '<path d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"/>',
    "information-circle": '<path d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z"/>',
    "archive-box": '<path d="m20.25 7.5-.625 10.632a2.25 2.25 0 0 1-2.247 2.118H6.622a2.25 2.25 0 0 1-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z"/>',
    "arrow-uturn-left": '<path d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3"/>',
    "arrow-left": '<path d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18"/>',
    "bars-3": '<path d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"/>',
    "x-mark": '<path d="M6 18 18 6M6 6l12 12"/>',
    "plus": '<path d="M12 4.5v15m7.5-7.5h-15"/>',
    "pencil-square": '<path d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10"/>',
    "camera": '<path d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z"/><path d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z"/>',
    "trash": '<path d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"/>',
    "arrow-path": '<path d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99"/>',
    "no-symbol": '<path d="M18.364 18.364A9 9 0 0 0 5.636 5.636m12.728 12.728A9 9 0 0 1 5.636 5.636m12.728 12.728L5.636 5.636"/>',
    "arrow-up-tray": '<path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5"/>',
    "envelope": '<path d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"/>',
    "identification": '<path d="M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 0 0 2.25-2.25V6.75A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25v10.5A2.25 2.25 0 0 0 4.5 19.5Zm6-10.125a1.875 1.875 0 1 1-3.75 0 1.875 1.875 0 0 1 3.75 0Zm1.294 6.336a6.721 6.721 0 0 1-3.17.789 6.721 6.721 0 0 1-3.168-.789 3.376 3.376 0 0 1 6.338 0Z"/>',
    "building-office": '<path d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008h-.008v-.008Zm0 3h.008v.008h-.008v-.008Zm0 3h.008v.008h-.008v-.008Z"/>',
    "calendar-days": '<path d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5"/>',
    "clock": '<path d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>',
    "document-text": '<path d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"/>',
    "arrow-down-tray": '<path d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3"/>',
    "photo": '<path d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z"/>',
    "speaker-wave": '<path d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z"/>',
    "speaker-x-mark": '<path d="M17.25 9.75 19.5 12m0 0 2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6 4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z"/>',
    "sparkles": '<path d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456Z"/>',
    "arrow-right": '<path d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3"/>',
    "lock-closed": '<path d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z"/>',
    // solid
    "user-solid": '<path fill-rule="evenodd" clip-rule="evenodd" d="M7.5 6a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM3.751 20.105a8.25 8.25 0 0 1 16.498 0 .75.75 0 0 1-.437.695A18.683 18.683 0 0 1 12 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 0 1-.437-.695Z"/>',
    "eye-solid": '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path fill-rule="evenodd" clip-rule="evenodd" d="M1.323 11.447C2.811 6.976 7.028 3.75 12.001 3.75c4.97 0 9.185 3.223 10.675 7.69.12.362.12.752 0 1.113-1.487 4.471-5.705 7.697-10.677 7.697-4.97 0-9.186-3.223-10.675-7.69a1.762 1.762 0 0 1 0-1.113ZM17.25 12a5.25 5.25 0 1 1-10.5 0 5.25 5.25 0 0 1 10.5 0Z"/>',
    "eye-slash-solid": '<path d="M3.53 2.47a.75.75 0 0 0-1.06 1.06l18 18a.75.75 0 1 0 1.06-1.06l-18-18ZM22.676 12.553a11.249 11.249 0 0 1-2.631 4.31l-3.099-3.099a5.25 5.25 0 0 0-6.71-6.71L7.759 4.577a11.217 11.217 0 0 1 4.242-.827c4.97 0 9.185 3.223 10.675 7.69.12.362.12.752 0 1.113Z"/><path d="M15.75 12c0 .18-.013.357-.037.53l-4.244-4.243A3.75 3.75 0 0 1 15.75 12ZM12.53 15.713l-4.243-4.244a3.75 3.75 0 0 0 4.244 4.243Z"/><path d="M6.75 12c0-.619.107-1.213.304-1.764l-3.1-3.1a11.25 11.25 0 0 0-2.63 4.31c-.12.362-.12.752 0 1.114 1.489 4.467 5.704 7.69 10.675 7.69 1.5 0 2.933-.294 4.242-.827l-2.477-2.477A5.25 5.25 0 0 1 6.75 12Z"/>',
  };
  const SOLID = new Set(["user-solid", "eye-solid", "eye-slash-solid"]);

  const icon = (name, extra = "") =>
    `<svg class="icon${SOLID.has(name) ? " icon-solid" : ""}${extra ? " " + extra : ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  // ---------------- default profile picture (Google-style initial) ----------------
  // When a person hasn't uploaded a photo yet, show a colored circle with the
  // first letter of their first name instead of a generic silhouette.
  const AVATAR_COLORS = ["#1d4a9a", "#2f7d4f", "#8a3ea1", "#b7542a", "#1f8a8a", "#a13d5c", "#53627c", "#7a5c1e"];
  function avatarColor(name) {
    const s = String(name || "").trim();
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return AVATAR_COLORS[h % AVATAR_COLORS.length];
  }
  function avatarInitial(user) {
    const n = user && user.first ? String(user.first).trim() : "";
    return n ? n[0].toUpperCase() : "?";
  }
  // SVG fallback avatar: fills the same width/height/object-fit rules the
  // markup already applies to `.avatar img, .avatar svg` (and `.av-preview`,
  // `.chip-av`), so no extra CSS is needed per place it's used.
  function avatarFallback(user, extra = "") {
    return `<svg class="${extra}" viewBox="0 0 24 24" aria-hidden="true" role="img">
      <rect width="24" height="24" fill="${avatarColor(fullName(user) || user.first || "")}"/>
      <text x="12" y="12.5" text-anchor="middle" dominant-baseline="middle"
            fill="#fff" font-family="Inter, Arial, sans-serif" font-size="12" font-weight="600">${esc(avatarInitial(user))}</text>
    </svg>`;
  }
  function avatarHTML(user, extra = "", alt = "Your profile picture") {
    return user.avatar
      ? `<img class="${extra}" alt="${esc(alt)}" src="${user.avatar}" />`
      : avatarFallback(user, extra);
  }

  // ---------------- small helpers ----------------
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (t) => {
    const d = document.createElement("div");
    d.textContent = t == null ? "" : String(t);
    return d.innerHTML;
  };

  function lockScroll() {
    document.body.classList.toggle("modal-open", !!document.querySelector("dialog[open]"));
  }
  // Date and time fields: clicking anywhere in the box opens the picker, not only the little icon.
  // (Typing still works. Browsers without showPicker() keep the normal behaviour.)
  document.addEventListener("click", (e) => {
    const f = e.target;
    if (!(f instanceof HTMLInputElement) || !/^(date|time|datetime-local|month)$/.test(f.type)) return;
    if (f.readOnly || f.disabled || typeof f.showPicker !== "function") return;
    try { f.showPicker(); } catch (err) { /* already open, or not allowed here */ }
  });

  function openDialog(dlg) {
    if (!dlg.hasAttribute("closedby")) dlg.setAttribute("closedby", "any"); // click outside or Esc closes (native)
    if (!dlg.open) dlg.showModal();
    lockScroll();
  }
  function closeDialog(dlg) {
    if (dlg.open) dlg.close();
    lockScroll();
  }

  // ---------------- the signed-in user ----------------
  const KEY = "reqsched.user";
  let cache = null;

  function getUser() {
    if (!cache) {
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { /* storage blocked */ }
      cache = { ...DEFAULT_USER, ...saved };
      const sess = getSession();
      if (sess && sess.role) cache.role = sess.role; // the session decides the role
    }
    return { ...cache };
  }
  function setUser(patch) {
    cache = { ...getUser(), ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* storage blocked */ }
    renderChip();
    return getUser();
  }
  function fullName(p) {
    const mi = p.middle ? ` ${String(p.middle).replace(/\.$/, "")}.` : "";
    return `${p.first}${mi} ${p.last}${p.suffix ? " " + p.suffix : ""}`.trim();
  }
  const roleOf = (id) => ROLES.find((r) => r.id === id) || ROLES[0];

  // ---------------- who is signed in (session) + routes ----------------
  // The login page writes the session. TODO: replace with the real session/cookie from your backend.
  const SESSION_KEY = "reqsched.session";
  function storageWorks() {
    try { localStorage.setItem("reqsched.t", "1"); localStorage.removeItem("reqsched.t"); return true; } catch (e) { return false; }
  }
  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch (e) { return null; }
  }
  function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* storage blocked */ }
  }
  function currentRole() {
    const s = getSession();
    if (s && ROLES.some((r) => r.id === s.role)) return s.role;
    const fromPage = (document.body.dataset.role || "").split(/\s+/).find((r) => ROLES.some((x) => x.id === r));
    return fromPage || DEFAULT_USER.role;
  }
  function route(key, role) {
    const p = PAGES[key];
    if (!p) return "#";
    return `../../${p[0].replace("{role}", role || currentRole())}/${p[1]}/${p[1]}.html`;
  }
  const ROUTES = { login: CONFIG.LOGIN };
  Object.keys(PAGES).forEach((k) => Object.defineProperty(ROUTES, k, { get: () => route(k), enumerable: true }));
  CONFIG.ROUTES = ROUTES;
  const homeOf = (role) => route(CONFIG.HOME[role] || "dashboard", role);

  // Keeps people on pages that belong to their role. This is only for a
  // friendlier screen: the server must check the role again on every request.
  function guard() {
    const allowed = (document.body.dataset.role || "").split(/\s+/).filter(Boolean);
    if (!allowed.length || !storageWorks()) return true;
    const s = getSession();
    if (!s || !ROLES.some((r) => r.id === s.role)) {
      document.body.hidden = true;
      window.location.replace(CONFIG.LOGIN + "?signin=1");
      return false;
    }
    if (allowed.includes("any") || allowed.includes(s.role)) return true;
    document.body.hidden = true;
    try { sessionStorage.setItem("reqsched.denied", "1"); } catch (e) { /* ignore */ }
    window.location.replace(homeOf(s.role));
    return false;
  }
  if (!guard()) return;

  // ---------------- logo ----------------
  const logoMarkup = () =>
    `<span class="logo-fb">${esc(BRAND.LOGO_FALLBACK)}</span><img class="logo-img" alt="" hidden />`;

  function wireLogos(root) {
    if (!BRAND.LOGO_SRC) return;
    root.querySelectorAll(".logo-img").forEach((img) => {
      img.onload = () => { img.hidden = false; if (img.previousElementSibling) img.previousElementSibling.hidden = true; };
      img.onerror = () => { img.hidden = true; if (img.previousElementSibling) img.previousElementSibling.hidden = false; };
      img.src = BRAND.LOGO_SRC;
    });
  }

  // ---------------- sidebar + user chip ----------------
  const NAV = {
    admin: [
      { key: "dashboard", icon: "squares-2x2", label: "Dashboard" },
      { label: "Management" },
      { key: "accounts", icon: "user-group", label: "Account Management" },
      { key: "privacy", icon: "shield-check", label: "Privacy &amp; Access" },
      { key: "help", icon: "question-mark-circle", label: "Help" },
    ],
    manager: [
      { key: "dashboard", icon: "squares-2x2", label: "Dashboard" },
      { label: "Requests" },
      { key: "review", on: ["review", "release", "released"], icon: "calendar-days", label: "Review &amp; Schedule" },
      { label: "Compliance" },
      { key: "audit", icon: "document-text", label: "Audit Log &amp; Privacy" },
    ],
    staff: [
      { key: "dashboard", icon: "squares-2x2", label: "Dashboard" },
      { label: "Requests" },
      { key: "receive", icon: "plus", label: "New Request" },
      { key: "submissions", icon: "inbox", label: "My Submissions" },
      { label: "Compliance" },
      { key: "audit", icon: "document-text", label: "Audit Log &amp; Privacy" },
    ],
  };

  function renderSidebar() {
    const el = document.querySelector("[data-sidebar]");
    if (!el) return;
    const page = document.body.dataset.page;
    const role = currentRole();
    const link = (n) => {
      const on = (n.on || [n.key]).includes(page);
      return `<a class="nav-item${on ? " active" : ""}" href="${route(n.key, role)}" title="${n.label}"${on ? ' aria-current="page"' : ""}>${icon(n.icon)}<span class="nav-text">${n.label}</span></a>`;
    };
    const items = (NAV[role] || NAV.admin)
      .map((n) => (n.key ? link(n) : `<p class="nav-label"><span>${n.label}</span></p>`))
      .join("");

    el.className = "sidebar";
    el.innerHTML = `
      <a class="brand" href="${homeOf(role)}" aria-label="${esc(BRAND.NAME)} home" style="text-decoration:none;color:inherit">
        <div class="brand-logo">${logoMarkup()}</div>
        <div class="brand-text"><strong>${esc(BRAND.NAME)}</strong><span>${esc(BRAND.SUBTITLE)}</span></div>
      </a>
      <button type="button" class="nav-toggle" data-navtoggle aria-expanded="false" aria-label="Open menu">${icon("bars-3")}</button>
      <nav class="nav" aria-label="Main">${items}</nav>
      <div class="sidebar-foot">
        <button type="button" class="collapse-btn" data-collapse></button>
        <button type="button" class="signout" data-signout title="Sign Out"><span>Sign Out</span>${icon("arrow-right-on-rectangle")}</button>
        <button type="button" class="privacy-link" data-privacy-link${page === "privacypolicy" ? ' aria-current="page"' : ""}>Privacy Policy</button>
      </div>`;
    wireLogos(el);
    setupCollapse(el);
    // phones: the menu is one button; it opens and closes the links
    const tgl = el.querySelector("[data-navtoggle]");
    tgl.addEventListener("click", () => {
      const open = !el.classList.contains("menu-open");
      el.classList.toggle("menu-open", open);
      tgl.setAttribute("aria-expanded", String(open));
      tgl.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      tgl.innerHTML = icon(open ? "x-mark" : "bars-3");
    });
  }

  // ---------------- collapsible sidebar (icons only) ----------------
  const SB_KEY = "reqsched.sidebar";
  function setupCollapse(el) {
    const app = el.closest(".app");
    const btn = el.querySelector("[data-collapse]");
    if (!app || !btn) return;
    const read = () => { try { return localStorage.getItem(SB_KEY) === "collapsed"; } catch (e) { return false; } };
    const apply = (collapsed) => {
      app.classList.toggle("collapsed", collapsed);
      btn.innerHTML = icon(collapsed ? "chevron-right" : "chevron-left") + `<span>Collapse menu</span>`;
      btn.title = collapsed ? "Expand menu" : "Collapse menu";
      btn.setAttribute("aria-label", btn.title);
      btn.setAttribute("aria-expanded", String(!collapsed));
    };
    const phone = window.matchMedia("(max-width: 800px)");
    apply(read() && !phone.matches); // the icons-only menu is for wide screens
    phone.addEventListener && phone.addEventListener("change", () => apply(read() && !phone.matches));
    btn.addEventListener("click", () => {
      const next = !app.classList.contains("collapsed");
      try { localStorage.setItem(SB_KEY, next ? "collapsed" : "expanded"); } catch (e) { /* ignore */ }
      apply(next);
    });
  }

  function renderChip() {
    const u = getUser();
    document.querySelectorAll("[data-user-chip]").forEach((chip) => {
      chip.classList.add("user-chip");
      chip.href = route("profile");
      chip.setAttribute("aria-label", "Open your profile");
      chip.classList.toggle("current", document.body.dataset.page === "profile");
      chip.innerHTML = avatarHTML(u, "chip-av", "") + `<span>${esc(fullName(u))}</span>`;
    });
  }

  // ---------------- toasts ----------------
  const TOAST_ICON = { success: "check-circle", error: "x-circle", warning: "exclamation-triangle", info: "information-circle" };
  let toastBox;

  // the floating stack in the top right corner (also used by the priority alert card)
  function toastHost() {
    if (!toastBox) {
      toastBox = document.createElement("div");
      toastBox.className = "toasts";
      toastBox.setAttribute("aria-live", "polite");
      toastBox.setAttribute("popover", "manual"); // top layer, so it shows above open dialogs
      document.body.appendChild(toastBox);
    }
    return toastBox;
  }
  function raiseHost() {
    // show again so it sits above any dialog that opened after the last toast
    try { const h = toastHost(); if (h.hidePopover) { h.hidePopover(); h.showPopover(); } } catch (e) { /* old browser */ }
  }

  function toast(type, title, text) {
    toastHost();
    if (window.REQSound) REQSound.play(type); // each kind of message has its own sound
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.setAttribute("role", type === "error" ? "alert" : "status");
    el.innerHTML = `
      ${icon(TOAST_ICON[type] || "information-circle")}
      <div class="toast-text"><strong>${esc(title)}</strong>${text ? `<span>${esc(text)}</span>` : ""}</div>
      <button type="button" class="toast-x" aria-label="Dismiss">${icon("x-mark")}</button>`;
    toastBox.appendChild(el);
    // keep at most 4 on screen: drop the oldest first
    for (let list = toastBox.querySelectorAll(".toast"); list.length > 4; list = toastBox.querySelectorAll(".toast")) list[0].remove();
    raiseHost();

    const remove = () => {
      el.classList.add("leaving");
      setTimeout(() => {
        el.remove();
        if (!toastBox.children.length) { try { toastBox.hidePopover(); } catch (e) { /* ignore */ } }
      }, 220);
    };
    el.querySelector(".toast-x").addEventListener("click", remove);
    setTimeout(remove, type === "error" ? 6500 : 4200);
  }


  // ---------------- downloads ----------------
  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  // Cells that start with = + - @ could run as a formula when the CSV is opened
  // in Excel, so they get a leading apostrophe.
  const csvCell = (v) => {
    let t = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  const today = () => new Date().toISOString().slice(0, 10);
  // exportCSV("requests", ["Ref","Office"], [["A-1","X"]])  ->  reqsched-requests-2026-12-16.csv
  function exportCSV(name, header, rows) {
    if (!rows.length) { toast("info", "Nothing to download", "There are no rows to export."); return false; }
    const text = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    // the BOM makes Excel read accents and the peso sign correctly
    saveBlob(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }), `reqsched-${name}-${today()}.csv`);
    toast("success", "CSV downloaded", `${rows.length} row${rows.length === 1 ? "" : "s"} exported.`);
    return true;
  }

  // ---------------- confirm dialog ----------------
  function confirmDialog(opts) {
    const { title, message, confirmText = "Confirm", cancelText = "Cancel", tone = "primary", iconName } = opts;
    const ic = iconName || (tone === "danger" ? "exclamation-triangle" : "information-circle");
    return new Promise((resolve) => {
      const dlg = document.createElement("dialog");
      dlg.className = "dlg dlg-confirm";
      dlg.setAttribute("aria-label", title);
      dlg.innerHTML = `
        <div class="cf-body">
          <span class="cf-ico ${tone === "danger" ? "danger" : tone === "warn" ? "warn" : ""}">${icon(ic)}</span>
          <h3>${esc(title)}</h3>
          <p>${esc(message)}</p>
        </div>
        <div class="dlg-foot">
          <button type="button" class="btn btn-outline" data-act="cancel">${esc(cancelText)}</button>
          <button type="button" class="btn ${tone === "danger" ? "btn-danger" : "btn-primary"}" data-act="ok">${esc(confirmText)}</button>
        </div>`;
      document.body.appendChild(dlg);

      let result = false;
      dlg.addEventListener("click", (e) => {
        const act = e.target.closest("[data-act]");
        if (act) { result = act.dataset.act === "ok"; dlg.close(); }
        else if (e.target === dlg) dlg.close();
      });
      dlg.addEventListener("close", () => { dlg.remove(); lockScroll(); resolve(result); });
      openDialog(dlg);
      dlg.querySelector(tone === "danger" ? '[data-act="cancel"]' : '[data-act="ok"]').focus();
    });
  }

  // ---------------- sign out ----------------
  let signOutDlg;
  function buildSignOut() {
    signOutDlg = document.createElement("dialog");
    signOutDlg.className = "dlg dlg-signout";
    signOutDlg.setAttribute("aria-label", "Sign out");
    signOutDlg.innerHTML = `
      <div class="so-head">
        <div class="so-logo">${logoMarkup()}</div>
        <div class="so-org">
          <small>Province of Bataan</small>
          <strong>Office of the Provincial Planning and Development Coordinator</strong>
        </div>
      </div>
      <div class="so-rule" aria-hidden="true"></div>
      <div class="so-body">
        <h3>Sign out of ${esc(BRAND.NAME)}?</h3>
        <p class="so-lead">You are ending your session on the OPPDC Request Scheduling system.</p>
        <div class="so-user" data-so-user></div>
        <ul class="so-notes">
          <li>${icon("information-circle")}<span>Any entry you have not saved will be lost.</span></li>
          <li>${icon("lock-closed")}<span>You will need your account and password to sign in again.</span></li>
        </ul>
      </div>
      <div class="dlg-foot">
        <button type="button" class="btn btn-outline" data-act="cancel">Stay signed in</button>
        <button type="button" class="btn btn-primary" data-act="ok">${icon("arrow-right-on-rectangle")}Sign Out</button>
      </div>`;
    document.body.appendChild(signOutDlg);
    wireLogos(signOutDlg);

    signOutDlg.addEventListener("click", async (e) => {
      const act = e.target.closest("[data-act]");
      if (e.target === signOutDlg || (act && act.dataset.act === "cancel")) return closeDialog(signOutDlg);
      if (act && act.dataset.act === "ok") {
        act.disabled = true;
        act.innerHTML = "Signing out...";
        try { await fetch("/api/logout", { method: "POST", credentials: "same-origin" }); } catch (e) { /* offline: still leave */ }
        await wait(300);
        clearSession();
        window.location.replace(CONFIG.LOGIN + "?signedout=1");
      }
    });
    signOutDlg.addEventListener("close", lockScroll);
  }
  function openSignOut() {
    if (!signOutDlg) buildSignOut();
    const ok = signOutDlg.querySelector('[data-act="ok"]');
    ok.disabled = false;
    ok.innerHTML = icon("arrow-right-on-rectangle") + "Sign Out";
    const u = getUser(), ROLE = { staff: "Receiving Staff", manager: "Manager (Releaser)", admin: "Account Manager" }[u.role] || "";
    signOutDlg.querySelector("[data-so-user]").innerHTML = `${avatarHTML(u, "so-av", "")}
      <div><strong>${esc(fullName(u))}</strong><span>${esc(ROLE)}${u.office ? " · " + esc(u.office) : ""}</span></div>`;
    openDialog(signOutDlg);
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-signout]")) openSignOut();
    if (e.target.closest("[data-privacy-link]")) window.location.href = route("privacypolicy");
    const soon = e.target.closest("[data-soon]");
    if (soon) {
      e.preventDefault();
      toast("info", "Coming soon", "This page isn't built yet.");
    }
  });

  // ---------------- talking to the server ----------------
  // api("PUT", "/api/profile", {...})  ->  { ok, status, data }
  // A 401 means the server session ended (idle timeout, signed out elsewhere,
  // account deactivated): go back to the login page.
  let leaving = false;
  function toLogin(query) {
    if (leaving) return;
    leaving = true;
    clearSession();
    window.location.replace(CONFIG.LOGIN + query);
  }
  async function api(method, url, body) {
    const opt = { method, credentials: "same-origin", headers: { Accept: "application/json" } };
    if (body instanceof FormData) {
      opt.body = body;
      // PHP only reads uploaded files on POST, so PUT/PATCH go as POST with the method named in a header
      if (method !== "POST") { opt.method = "POST"; opt.headers["X-HTTP-Method-Override"] = method; }
    }
    else if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    let res;
    try { res = await fetch(url, opt); }
    catch (e) { return { ok: false, status: 0, data: { error: "Can't reach the server. Check your connection and try again." } }; }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) toLogin("?timeout=1");
    return { ok: res.ok, status: res.status, data };
  }

  const whenFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
  const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
  function parseDb(str) { return str ? new Date(String(str).replace(" ", "T")) : null; }
  function niceWhen(str) {
    const d = parseDb(str);
    if (!d || isNaN(d)) return "Never";
    const today = d.toDateString() === new Date().toDateString();
    return today ? `Today, ${whenFmt.format(d)}` : `${dayFmt.format(d)}, ${whenFmt.format(d)}`;
  }
  const niceDay = (str) => { const d = parseDb(str); return d && !isNaN(d) ? dayFmt.format(d) : ""; };
  // the server's profile shape -> the shape the pages use
  function fromServerUser(u) {
    return {
      first: u.first_name, middle: u.middle_initial || "", last: u.last_name, suffix: u.suffix || "",
      email: u.account, employeeId: u.employee_id, role: u.role, office: u.office || "",
      officeId: u.office_id, registered: niceDay(u.registered), lastSignIn: niceWhen(u.last_sign_in),
      avatar: u.avatar_path ? "/" + String(u.avatar_path).replace(/^\/+/, "") : "",
    };
  }

  // Pull the real signed-in user from the database, so edits made anywhere
  // (this browser, another computer, the Account Manager) always show up.
  let userSync = null;
  function refreshUser(force) {
    if (userSync && !force) return userSync;
    userSync = (async () => {
      const r = await api("GET", "/api/profile");
      if (!r.ok) return getUser();
      const u = fromServerUser(r.data.user);
      const s = getSession();
      if (s && s.role !== u.role) {
        // the Account Manager changed this person's role
        try { localStorage.setItem(SESSION_KEY, JSON.stringify({ ...s, role: u.role })); } catch (e) { /* ignore */ }
        if (guardRole(u.role) === false) return getUser();
      }
      return setUser(u);
    })();
    return userSync;
  }
  function guardRole(role) {
    const allowed = (document.body.dataset.role || "").split(/\s+/).filter(Boolean);
    if (!allowed.length || allowed.includes("any") || allowed.includes(role)) return true;
    window.location.replace(homeOf(role));
    return false;
  }
  if ((document.body.dataset.role || "").trim()) refreshUser();

  // Signed out in another tab: leave this one too (the session note is shared by all tabs).
  window.addEventListener("storage", (e) => {
    if (e.key === SESSION_KEY && !e.newValue && (document.body.dataset.role || "").trim()) toLogin("?signedout=1");
  });

  // ---------------- idle sign-out ----------------
  let idleTimer;
  function resetIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(
      () => {
        // really end the server session too, not just this browser's note
        try { fetch("/api/logout", { method: "POST", credentials: "same-origin", keepalive: true }); } catch (e) { /* ignore */ }
        clearSession();
        window.location.replace(CONFIG.LOGIN + "?timeout=1");
      },
      CONFIG.IDLE_MINUTES * 60 * 1000
    );
  }
  ["mousemove", "keydown", "click", "scroll", "touchstart"].forEach((evt) =>
    window.addEventListener(evt, resetIdle, { passive: true })
  );
  resetIdle();

  // ---------------- dropdown arrows: turn up while a list is open ----------------
  (function () {
    const wrapOf = (sel) => sel.closest(".select, .sel, .input-wrap") || sel.parentElement;
    const set = (sel, on) => { const w = wrapOf(sel); if (w) w.classList.toggle("open", on); };
    const closeAll = (except) => document.querySelectorAll(".select.open, .sel.open, .input-wrap.open").forEach((w) => { if (!except || !w.contains(except)) w.classList.remove("open"); });
    document.addEventListener("mousedown", (e) => {
      const sel = e.target.closest && e.target.closest("select");
      if (!sel) return closeAll();
      const w = wrapOf(sel); closeAll(sel);
      if (w) w.classList.toggle("open"); // a second click closes the list
    }, true);
    document.addEventListener("change", (e) => { if (e.target.matches && e.target.matches("select")) set(e.target, false); }, true);
    document.addEventListener("focusout", (e) => { if (e.target.matches && e.target.matches("select")) set(e.target, false); }, true);
    document.addEventListener("keydown", (e) => {
      const sel = e.target.matches && e.target.matches("select") ? e.target : null;
      if (!sel) return;
      if (e.key === "Escape" || e.key === "Enter" || e.key === "Tab") set(sel, false);
      else if (e.key === " " || e.key === "F4" || (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp"))) set(sel, !wrapOf(sel).classList.contains("open"));
    }, true);
    window.addEventListener("blur", () => closeAll());
  })();

  // ---------------- start ----------------
  document.body.insertAdjacentHTML(
    "afterbegin",
    `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">${Object.entries(ICONS)
      .map(([name, d]) => `<symbol id="i-${name}" viewBox="0 0 24 24">${d}</symbol>`)
      .join("")}</svg>`
  );
  renderSidebar();
  renderChip();
  try {
    // the server sends people here with ?denied=1 when they open a page that is not for their role
    const qs = new URLSearchParams(location.search);
    if (qs.has("denied")) {
      sessionStorage.setItem("reqsched.denied", "1");
      qs.delete("denied");
      history.replaceState(null, "", location.pathname + (qs.toString() ? "?" + qs : "") + location.hash);
    }
    if (sessionStorage.getItem("reqsched.denied")) {
      sessionStorage.removeItem("reqsched.denied");
      setTimeout(() => toast("warning", "That page isn't for your role", "You were taken back to your own page."), 300);
    }
  } catch (e) { /* ignore */ }

  window.REQ = {
    CONFIG, BRAND, ROLES, roleOf, route, currentRole, getSession,
    icon, esc, wait,
    getUser, setUser, fullName,
    avatarHTML, avatarFallback, avatarInitial, avatarColor,
    api, refreshUser, fromServerUser, niceWhen,
    toast, confirm: confirmDialog, exportCSV, saveBlob, toastHost, raiseHost,
    openSignOut, openDialog, closeDialog, lockScroll,
  };
})();