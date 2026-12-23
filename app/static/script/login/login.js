// REQSched login page

// ---- Branding: change these to use your own logo/name ----
// Save your logo as static/img/logo.png (or change LOGO_SRC).
// If it's empty or fails to load, the letter below is shown instead.
const BRAND = {
  LOGO_SRC: "../../static/img/logo.png", // drop your PNG at static/img/logo.png
  LOGO_FALLBACK: "O",
  NAME: "REQSched",
  SUBTITLE: "OPPDC Bataan",
};

const SETTINGS = {
  // The first page each role sees after logging in
  HOME: {
    admin: "../admin/dashboard/dashboard.html",
    manager: "../manager/dashboard/dashboard.html",
    staff: "../staff/dashboard/dashboard.html",
  },
  PASSWORD_MAX: 16,
  ACCOUNT_MAX: 64,
  SKELETON_MIN_MS: 600, // the skeleton stays at least this long so it doesn't flash
};


// Remember who signed in, so the other pages know the role.
// The user comes from the database (GET /api/profile); nothing is kept from a
// previous visit, so edits made elsewhere always show up.
// Pages read this in shared/layout.js (REQ.getSession / REQ.getUser).
const whenFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
function startSession(u) {
  try {
    const d = (x) => { const t = x ? new Date(String(x).replace(" ", "T")) : null; return t && !isNaN(t) ? t : null; };
    const reg = d(u.registered);
    const user = {
      first: u.first_name, middle: u.middle_initial || "", last: u.last_name, suffix: u.suffix || "",
      email: u.account, employeeId: u.employee_id, role: u.role, office: u.office || "", officeId: u.office_id,
      registered: reg ? dayFmt.format(reg) : "", lastSignIn: "Today, " + whenFmt.format(new Date()),
      avatar: u.avatar_path ? "/" + String(u.avatar_path).replace(/^\/+/, "") : "",
    };
    localStorage.setItem("reqsched.user", JSON.stringify(user));
    localStorage.setItem("reqsched.session", JSON.stringify({ employeeId: user.employeeId, role: user.role, at: Date.now() }));
  } catch (e) { /* storage blocked: the pages will ask the server again */ }
}

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Apply branding ----
(function () {
  $("brandName").textContent = BRAND.NAME;
  $("brandSub").textContent = BRAND.SUBTITLE;
  $("loaderName").textContent = BRAND.NAME;
  document.title = BRAND.NAME + " | Log in";

  // the logo shows on the login page and on the loading screen
  [["brandLogoImg", "brandLogoFallback"], ["loaderLogoImg", "loaderLogoFallback"]].forEach(
    ([imgId, fallbackId]) => {
      const img = $(imgId);
      const fallback = $(fallbackId);
      fallback.textContent = BRAND.LOGO_FALLBACK;

      if (!BRAND.LOGO_SRC) return;
      img.onload = () => { img.hidden = false; fallback.hidden = true; };
      img.onerror = () => { img.hidden = true; fallback.hidden = false; };
      img.src = BRAND.LOGO_SRC;
    }
  );
})();

// ---- Skeleton: show placeholders until the page and fonts are ready ----
(function () {
  const started = performance.now();

  const pageLoaded = new Promise((resolve) => {
    if (document.readyState === "complete") resolve();
    else window.addEventListener("load", resolve, { once: true });
  });
  // don't wait forever if the font is slow
  const fontsReady = Promise.race([
    document.fonts ? document.fonts.ready : Promise.resolve(),
    wait(2500),
  ]);

  Promise.all([pageLoaded, fontsReady]).then(async () => {
    const left = SETTINGS.SKELETON_MIN_MS - (performance.now() - started);
    if (left > 0) await wait(left);
    document.body.classList.remove("is-loading");
    document.body.classList.add("is-ready");
  });
})();

// ---- Elements ----
const form = $("loginForm");
const account = $("account");
const password = $("password");
const togglePw = $("togglePw");
const togglePwIcon = $("togglePwIcon").querySelector("use");
const alertBox = $("formAlert");
const alertText = $("formAlertText");
const loginBtn = $("loginBtn");
const accountHint = $("accountHint");
const capsHint = $("capsHint");

// ---- Input rules ----
// Account: only letters, numbers and  @ . _ -  (an email needs those).
// Anything else gets removed as the person types or pastes.
// Password: 16 characters at most.
const NOT_ALLOWED = /[^A-Za-z0-9@._-]/g;
const EMAIL_FORMAT = /^[A-Za-z0-9._-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

account.maxLength = SETTINGS.ACCOUNT_MAX;
password.maxLength = SETTINGS.PASSWORD_MAX;

let hintTimer;
account.addEventListener("input", () => {
  const cleaned = account.value.replace(NOT_ALLOWED, "");
  if (cleaned !== account.value) {
    const caret = account.selectionStart - (account.value.length - cleaned.length);
    account.value = cleaned;
    account.setSelectionRange(caret, caret);

    accountHint.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => (accountHint.hidden = true), 2500);
  }
  clearError();
});

password.addEventListener("input", () => {
  // maxlength covers typing, this covers anything odd like autofill
  if (password.value.length > SETTINGS.PASSWORD_MAX) {
    password.value = password.value.slice(0, SETTINGS.PASSWORD_MAX);
  }
  clearError();
});

// Caps Lock notice
function checkCaps(e) {
  if (e.getModifierState) capsHint.hidden = !e.getModifierState("CapsLock");
}
password.addEventListener("keydown", checkCaps);
password.addEventListener("keyup", checkCaps);
password.addEventListener("blur", () => (capsHint.hidden = true));

// Show / hide password
togglePw.addEventListener("click", () => {
  const showing = password.type === "text";
  password.type = showing ? "password" : "text";
  // slashed eye = password is hidden, open eye = password is visible
  togglePwIcon.setAttribute("href", showing ? "#i-eye-slash-solid" : "#i-eye-solid");
  togglePw.setAttribute("aria-label", showing ? "Show password" : "Hide password");
  password.focus();
});

// ---- Messages ----
function showError(msg, kind) {
  alertText.textContent = msg;
  alertBox.classList.toggle("info", kind === "info");
  alertBox.hidden = false;
}

function clearError() {
  alertBox.hidden = true;
  account.classList.remove("invalid");
  password.classList.remove("invalid");
}

// The other pages send people back here after signing out, or after 10 idle minutes
const params = new URLSearchParams(location.search);
if (params.has("timeout")) {
  showError("You were signed out after 10 minutes of inactivity. Please log in again.");
} else if (params.has("signedout")) {
  showError("You have been signed out.", "info");
} else if (params.has("signin")) {
  showError("Please log in to continue.", "info");
}

// ---- Submit ----
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError();

  const email = account.value.trim();
  const pass = password.value;

  if (!email && !pass) {
    account.classList.add("invalid");
    password.classList.add("invalid");
    showError("Please type your account and password.");
    return;
  }
  if (!email) {
    account.classList.add("invalid");
    showError("Please type your account.");
    return;
  }
  if (!EMAIL_FORMAT.test(email)) {
    account.classList.add("invalid");
    showError("That doesn't look like a valid account. Check it and try again.");
    return;
  }
  if (!pass) {
    password.classList.add("invalid");
    showError("Please type your password.");
    return;
  }

  signingIn = true; // ignore other tabs' sign-in news while this tab finishes its own
  loginBtn.disabled = true;
  loginBtn.textContent = "SIGNING IN...";

  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: email, password: pass }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 409 && body.home) {
      // already signed in (another tab): go to that account's page, no second login
      window.location.replace(body.home);
      return;
    }
    if (!res.ok) throw new Error(body.error || "Wrong account or password.");

    // /api/login only returns a few fields; the full profile comes from /api/profile.
    const pr = await fetch("/api/profile", { credentials: "same-origin" });
    const profile = pr.ok ? (await pr.json()).user : null;
    if (!profile) throw new Error("Signed in, but your profile could not be loaded. Please try again.");
    const acc = { role: profile.role };
    startSession(profile);

    await showLoader();
    // replace() so the Back button doesn't return to the login page
    // a built-in or admin-issued password must be changed first
    if (body.user.must_change_password) {
      try { sessionStorage.setItem("reqsched.mustchange", "1"); } catch (e) { /* ignore */ }
      window.location.replace("../admin/profile/profile.html");
    } else {
      window.location.replace(SETTINGS.HOME[acc.role]);
    }
  } catch (err) {
    signingIn = false;
    showError(err.message || "Something went wrong. Please try again.");
    loginBtn.disabled = false;
    loginBtn.textContent = "LOG IN";
  }
});

// ---- Loading screen after a successful login ----
// Logo pops in, an arc spins around it, the message changes and the bar fills.
// Then the ring closes, a check mark appears and we move on.
// The timing is just for show for now. When the dashboard is real, you can
// move to the next message when the real work is done instead.
async function showLoader() {
  const loader = $("loader");
  const msg = $("loaderMsg");
  const bar = $("loaderBar");
  const STAGES = [
    { text: "Verifying your credentials", pct: 0.3,  ms: 800 },
    { text: "Checking your access",       pct: 0.7,  ms: 800 },
    { text: "Preparing your dashboard",   pct: 0.95, ms: 800 },
  ];

  const policy = document.getElementById("privacyModal");
  if (policy && policy.open) policy.close();

  msg.textContent = STAGES[0].text;
  bar.style.transform = "scaleX(0)";
  loader.hidden = false;
  requestAnimationFrame(() => loader.classList.add("show"));
  await wait(900); // logo pops in first

  for (let i = 0; i < STAGES.length; i++) {
    const st = STAGES[i];
    if (i > 0) { // cross-fade the message
      msg.classList.add("out");
      await wait(200);
      msg.textContent = st.text;
      msg.classList.remove("out");
      msg.classList.add("in");
      void msg.offsetWidth;
      msg.classList.remove("in");
    }
    bar.style.transitionDuration = st.ms + "ms";
    bar.style.transform = `scaleX(${st.pct})`;
    await wait(st.ms);
  }

  // success: finish the bar, close the ring, draw the check
  bar.style.transitionDuration = ".3s";
  bar.style.transform = "scaleX(1)";
  msg.textContent = "All set";
  loader.classList.add("done");
  await wait(950);

  loader.classList.add("leaving");
  await wait(250);
}


let signingIn = false;
// Signed in from another tab while this login page is open: follow that session.
window.addEventListener("storage", (e) => {
  if (e.key !== "reqsched.session" || !e.newValue || signingIn) return;
  try {
    const role = JSON.parse(e.newValue).role;
    if (SETTINGS.HOME[role]) window.location.replace(SETTINGS.HOME[role]);
  } catch (err) { /* ignore */ }
});
