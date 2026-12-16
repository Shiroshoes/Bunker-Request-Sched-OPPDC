// REQSched shared shell. Every page after login loads this first.
//
// It builds the sidebar, fills the user chip (top right, opens the profile),
// and gives every page the same:
//   REQ.toast(type, title, text)   small floating message ("signal")
//   REQ.confirm({...})             confirm dialog, returns a Promise<boolean>
//   REQ.openSignOut()              the sign-out dialog (also: any [data-signout])
//   REQ.getUser() / REQ.setUser()  the signed-in person (sample data for now)
//
// Page markup needs:   <body data-page="accounts">   <aside data-sidebar></aside>
//                      <a data-user-chip></a>

(function () {
  "use strict";

  // ---------------- things you will probably change ----------------
  const CONFIG = {
    // all pages live at the same folder depth, so these work from any of them
    ROUTES: {
      login: "../../login/login.html",
      dashboard: "../dashboard/dashboard.html",
      accounts: "../accounts/accounts.html",
      privacy: "../privacy-access/privacy-access.html",
      profile: "../profile/profile.html",
      help: "../help/help.html",
      privacypolicy: "../privacypolicy/privacypolicy.html",
    },
    IDLE_MINUTES: 10, // same as the login page: "Sessions end after 10 minutes"
  };

  const BRAND = {
    LOGO_SRC: "",       // same logo you used on the login page
    LOGO_FALLBACK: "O",
    NAME: "REQSched",
    SUBTITLE: "OPPDC Bataan",
  };

  const ROLES = [
    { id: "staff", short: "Staff", title: "Receiving" },
    { id: "manager", short: "Manager", title: "Releaser" },
    { id: "admin", short: "Admin", title: "Account Manager" },
  ].map((r) => ({ ...r, label: `${r.short} (${r.title})` }));

  // Sample signed-in user. TODO: replace with the real user from your backend.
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
    "lock-closed": '<path d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z"/>',
    // solid
    "user-solid": '<path fill-rule="evenodd" clip-rule="evenodd" d="M7.5 6a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM3.751 20.105a8.25 8.25 0 0 1 16.498 0 .75.75 0 0 1-.437.695A18.683 18.683 0 0 1 12 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 0 1-.437-.695Z"/>',
    "eye-solid": '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path fill-rule="evenodd" clip-rule="evenodd" d="M1.323 11.447C2.811 6.976 7.028 3.75 12.001 3.75c4.97 0 9.185 3.223 10.675 7.69.12.362.12.752 0 1.113-1.487 4.471-5.705 7.697-10.677 7.697-4.97 0-9.186-3.223-10.675-7.69a1.762 1.762 0 0 1 0-1.113ZM17.25 12a5.25 5.25 0 1 1-10.5 0 5.25 5.25 0 0 1 10.5 0Z"/>',
    "eye-slash-solid": '<path d="M3.53 2.47a.75.75 0 0 0-1.06 1.06l18 18a.75.75 0 1 0 1.06-1.06l-18-18ZM22.676 12.553a11.249 11.249 0 0 1-2.631 4.31l-3.099-3.099a5.25 5.25 0 0 0-6.71-6.71L7.759 4.577a11.217 11.217 0 0 1 4.242-.827c4.97 0 9.185 3.223 10.675 7.69.12.362.12.752 0 1.113Z"/><path d="M15.75 12c0 .18-.013.357-.037.53l-4.244-4.243A3.75 3.75 0 0 1 15.75 12ZM12.53 15.713l-4.243-4.244a3.75 3.75 0 0 0 4.244 4.243Z"/><path d="M6.75 12c0-.619.107-1.213.304-1.764l-3.1-3.1a11.25 11.25 0 0 0-2.63 4.31c-.12.362-.12.752 0 1.114 1.489 4.467 5.704 7.69 10.675 7.69 1.5 0 2.933-.294 4.242-.827l-2.477-2.477A5.25 5.25 0 0 1 6.75 12Z"/>',
  };
  const SOLID = new Set(["user-solid", "eye-solid", "eye-slash-solid"]);

  const icon = (name, extra = "") =>
    `<svg class="icon${SOLID.has(name) ? " icon-solid" : ""}${extra ? " " + extra : ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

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
  function openDialog(dlg) {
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

  // ---------------- logo ----------------
  const logoMarkup = () =>
    `<span class="logo-fb">${esc(BRAND.LOGO_FALLBACK)}</span><img class="logo-img" alt="" hidden />`;

  function wireLogos(root) {
    if (!BRAND.LOGO_SRC) return;
    root.querySelectorAll(".logo-img").forEach((img) => {
      img.onload = () => { img.hidden = false; if (img.previousElementSibling) img.previousElementSibling.hidden = true; };
      img.src = BRAND.LOGO_SRC;
    });
  }

  // ---------------- sidebar + user chip ----------------
  function renderSidebar() {
    const el = document.querySelector("[data-sidebar]");
    if (!el) return;
    const page = document.body.dataset.page;
    const R = CONFIG.ROUTES;
    const link = (key, ic, label) =>
      `<a class="nav-item${page === key ? " active" : ""}" href="${R[key]}"${page === key ? ' aria-current="page"' : ""}>${icon(ic)}${label}</a>`;

    el.className = "sidebar";
    el.innerHTML = `
      <a class="brand" href="${R.dashboard}" aria-label="${esc(BRAND.NAME)} dashboard"${page === "dashboard" ? ' aria-current="page"' : ""} style="text-decoration:none;color:inherit">
        <div class="brand-logo">${logoMarkup()}</div>
        <div class="brand-text"><strong>${esc(BRAND.NAME)}</strong><span>${esc(BRAND.SUBTITLE)}</span></div>
      </a>
      <nav class="nav" aria-label="Main">
        ${link("dashboard", "squares-2x2", "Dashboard")}
        <p class="nav-label">Management</p>
        ${link("accounts", "user-group", "Account Management")}
        ${link("privacy", "shield-check", "Privacy &amp; Access")}
        ${link("help", "question-mark-circle", "Help")}
      </nav>
      <div class="sidebar-foot">
        <button type="button" class="signout" data-signout><span>Sign Out</span>${icon("arrow-right-on-rectangle")}</button>
        <button type="button" class="privacy-link" data-privacy-link${page === "privacypolicy" ? ' aria-current="page"' : ""}>Privacy Policy</button>
      </div>`;
    wireLogos(el);
  }

  function renderChip() {
    const u = getUser();
    document.querySelectorAll("[data-user-chip]").forEach((chip) => {
      chip.classList.add("user-chip");
      chip.href = CONFIG.ROUTES.profile;
      chip.setAttribute("aria-label", "Open your profile");
      chip.classList.toggle("current", document.body.dataset.page === "profile");
      chip.innerHTML =
        (u.avatar ? `<img class="chip-av" alt="" src="${u.avatar}" />` : icon("user-solid")) +
        `<span>${esc(fullName(u))}</span>`;
    });
  }

  // ---------------- toasts ----------------
  const TOAST_ICON = { success: "check-circle", error: "x-circle", warning: "exclamation-triangle", info: "information-circle" };
  let toastBox;

  function toast(type, title, text) {
    if (!toastBox) {
      toastBox = document.createElement("div");
      toastBox.className = "toasts";
      toastBox.setAttribute("aria-live", "polite");
      toastBox.setAttribute("popover", "manual"); // top layer, so it shows above open dialogs
      document.body.appendChild(toastBox);
    }
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.setAttribute("role", type === "error" ? "alert" : "status");
    el.innerHTML = `
      ${icon(TOAST_ICON[type] || "information-circle")}
      <div class="toast-text"><strong>${esc(title)}</strong>${text ? `<span>${esc(text)}</span>` : ""}</div>
      <button type="button" class="toast-x" aria-label="Dismiss">${icon("x-mark")}</button>`;
    toastBox.appendChild(el);
    // keep at most 4 on screen: drop the oldest first
    while (toastBox.children.length > 4) toastBox.firstElementChild.remove();

    // show again so it sits above any dialog that opened after the last toast
    try { if (toastBox.hidePopover) { toastBox.hidePopover(); toastBox.showPopover(); } } catch (e) { /* old browser */ }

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
      <div class="so-body">
        <div class="so-logo">${logoMarkup()}</div>
        <strong>${esc(BRAND.NAME)}</strong>
        <span>${esc(BRAND.SUBTITLE)}</span>
        <p>Are you sure you want to Sign Out?</p>
      </div>
      <div class="dlg-foot">
        <button type="button" class="btn btn-primary" data-act="ok">Sign Out</button>
        <button type="button" class="btn btn-outline" data-act="cancel">Back</button>
      </div>`;
    document.body.appendChild(signOutDlg);
    wireLogos(signOutDlg);

    signOutDlg.addEventListener("click", async (e) => {
      const act = e.target.closest("[data-act]");
      if (e.target === signOutDlg || (act && act.dataset.act === "cancel")) return closeDialog(signOutDlg);
      if (act && act.dataset.act === "ok") {
        act.disabled = true;
        act.textContent = "Signing out...";
        // TODO: also tell the server to end the session before leaving.
        await wait(400);
        window.location.replace(CONFIG.ROUTES.login + "?signedout=1");
      }
    });
    signOutDlg.addEventListener("close", lockScroll);
  }
  function openSignOut() {
    if (!signOutDlg) buildSignOut();
    const ok = signOutDlg.querySelector('[data-act="ok"]');
    ok.disabled = false;
    ok.textContent = "Sign Out";
    openDialog(signOutDlg);
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-signout]")) openSignOut();
    if (e.target.closest("[data-privacy-link]")) window.location.href = CONFIG.ROUTES.privacypolicy;
    const soon = e.target.closest("[data-soon]");
    if (soon) {
      e.preventDefault();
      toast("info", "Coming soon", "This page isn't built yet.");
    }
  });

  // ---------------- idle sign-out ----------------
  let idleTimer;
  function resetIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(
      () => window.location.replace(CONFIG.ROUTES.login + "?timeout=1"),
      CONFIG.IDLE_MINUTES * 60 * 1000
    );
  }
  ["mousemove", "keydown", "click", "scroll", "touchstart"].forEach((evt) =>
    window.addEventListener(evt, resetIdle, { passive: true })
  );
  resetIdle();

  // ---------------- start ----------------
  document.body.insertAdjacentHTML(
    "afterbegin",
    `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">${Object.entries(ICONS)
      .map(([name, d]) => `<symbol id="i-${name}" viewBox="0 0 24 24">${d}</symbol>`)
      .join("")}</svg>`
  );
  renderSidebar();
  renderChip();

  window.REQ = {
    CONFIG, BRAND, ROLES, roleOf,
    icon, esc, wait,
    getUser, setUser, fullName,
    toast, confirm: confirmDialog,
    openSignOut, openDialog, closeDialog, lockScroll,
  };
})();