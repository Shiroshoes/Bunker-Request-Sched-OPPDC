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
  // where to go after a successful login (change to your dashboard route)
  DASHBOARD_URL: "../admin/dashboard/dashboard.html",
  PASSWORD_MAX: 16,
  ACCOUNT_MAX: 64,
  SKELETON_MIN_MS: 600, // the skeleton stays at least this long so it doesn't flash
};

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

    await showLoader();
    // replace() so the Back button doesn't return to the login page
    window.location.replace(SETTINGS.DASHBOARD_URL);
  } catch (err) {
    showError(err.message || "Something went wrong. Please try again.");
    loginBtn.disabled = false;
    loginBtn.textContent = "LOG IN";
  }
});

// ---- Loading screen after a successful login ----
// Three steps check off one by one while the ring fills up.
// The timing is just for show for now. When the dashboard is real, you can
// finish each step when the real work is done instead.
async function showLoader() {
  const loader = $("loader");
  const ring = $("ringFill");
  const pct = $("loaderPct");
  const steps = [...loader.querySelectorAll(".loader-steps li")];
  const STEP_MS = [700, 800, 800];

  const C = 2 * Math.PI * 44; // ring length
  ring.style.strokeDasharray = C;
  ring.style.strokeDashoffset = C;

  const policy = document.getElementById("privacyModal");
  if (policy && policy.open) policy.close();

  loader.hidden = false;
  requestAnimationFrame(() => loader.classList.add("show"));

  let shown = 0;
  function progressTo(target, ms) {
    ring.style.transition = `stroke-dashoffset ${ms}ms ease`;
    ring.style.strokeDashoffset = C * (1 - target / 100);

    const from = shown;
    const t0 = performance.now();
    (function tick(now) {
      const k = Math.min(1, (now - t0) / ms);
      shown = Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3)));
      pct.textContent = shown + "%";
      if (k < 1) requestAnimationFrame(tick);
    })(t0);
  }

  await wait(350); // let it fade in first

  for (let i = 0; i < steps.length; i++) {
    steps[i].classList.add("active");
    progressTo(Math.round(((i + 1) / steps.length) * 100), STEP_MS[i]);
    await wait(STEP_MS[i]);
    steps[i].classList.remove("active");
    steps[i].classList.add("done");
  }

  await wait(450);
  loader.classList.add("leaving");
  await wait(250);
}
