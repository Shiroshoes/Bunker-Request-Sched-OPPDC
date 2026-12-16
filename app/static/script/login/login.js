// REQSched login page

// ---- Branding: change these to use your own logo/name ----
// Put your logo path in LOGO_SRC (e.g. "../../static/img/logo.png").
// If it's empty or fails to load, the letter below is shown instead.
const BRAND = {
  LOGO_SRC: "",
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


// ---- Sample accounts (TODO: delete once the real login API exists) ----
// The server should check the password and answer with the person's role.
// For now any password works for these accounts; the role decides the page.
const OFFICE = "Office of the Provincial Planning and Development Coordinator";
const DEMO_ACCOUNTS = [
  { email: "juan.delacruz@gmail.com", employeeId: "OPPDC-0105", first: "Juan",  middle: "D", last: "Dela Cruz", role: "admin" },
  { email: "staff.a@gmail.com",       employeeId: "OPPDC-0101", first: "Staff", middle: "",  last: "Member A",  role: "staff" },
  { email: "staff.b@gmail.com",       employeeId: "OPPDC-0102", first: "Staff", middle: "",  last: "Member B",  role: "staff" },
  { email: "staff.f@gmail.com",       employeeId: "OPPDC-0106", first: "Staff", middle: "",  last: "Member F",  role: "staff" },
  { email: "staff.c@gmail.com",       employeeId: "OPPDC-0103", first: "Staff", middle: "",  last: "Member C",  role: "manager" },
  { email: "staff.d@gmail.com",       employeeId: "OPPDC-0104", first: "Staff", middle: "",  last: "Member D",  role: "manager" },
  { email: "staff.g@gmail.com",       employeeId: "OPPDC-0107", first: "Staff", middle: "",  last: "Member G",  role: "manager", active: false },
];

// Remember who signed in, so the other pages know the role.
// Pages read this in shared/layout.js (REQ.getSession / REQ.getUser).
function startSession(acc) {
  const now = new Date();
  const time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  try {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem("reqsched.user") || "{}"); } catch (e) { /* ignore */ }
    // same person as last time: keep their edits (name, picture). Someone else: start fresh.
    const user = saved.employeeId === acc.employeeId ? saved : {
      first: acc.first, middle: acc.middle, last: acc.last, suffix: "",
      email: acc.email, employeeId: acc.employeeId, office: OFFICE,
      registered: "Dec 1, 2026", avatar: "",
    };
    user.role = acc.role;
    user.lastSignIn = "Today, " + time;
    localStorage.setItem("reqsched.user", JSON.stringify(user));
    localStorage.setItem("reqsched.session", JSON.stringify({ employeeId: acc.employeeId, role: acc.role, at: Date.now() }));
  } catch (e) { /* storage blocked: the pages fall back to the sample user */ }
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

  loginBtn.disabled = true;
  loginBtn.textContent = "SIGNING IN...";

  try {
    // TODO: replace this with the real login request, for example:
    // const res = await fetch("/api/login", {
    //   method: "POST",
    //   headers: { "Content-Type": "application/json" },
    //   body: JSON.stringify({ account: email, password: pass }),
    // });
    // if (!res.ok) throw new Error("Wrong account or password.");
    await wait(600); // fake wait for now

    const acc = DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === email.toLowerCase());
    if (!acc) throw new Error("Wrong account or password.");
    if (acc.active === false) throw new Error("This account is deactivated. Please contact your Account Manager.");
    startSession(acc);

    await showLoader();
    // replace() so the Back button doesn't return to the login page
    window.location.replace(SETTINGS.HOME[acc.role]);
  } catch (err) {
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
