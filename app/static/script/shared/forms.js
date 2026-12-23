// Form helpers shared by the Account Management and Profile pages.
// Load after layout.js.

(function () {
  "use strict";

  // ---- what each field accepts ----
  // Anything else is removed as the person types or pastes it.
  const CLEAN = {
    name: (v) => v.replace(/[^\p{L} .'-]/gu, "").replace(/^[^\p{L}]+/u, "").slice(0, 40),
    middle: (v) => v.replace(/[^\p{L}.]/gu, "").slice(0, 2),
    suffix: (v) => v.replace(/[^A-Za-z.]/g, "").slice(0, 4),
    email: (v) => v.replace(/[^A-Za-z0-9@._-]/g, "").slice(0, 64),
  };
  const NAME_OK = /^\p{L}[\p{L} .'-]*$/u;
  const EMAIL_OK = /^[A-Za-z0-9._-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
  // Account Management only accepts @gmail.com — a plain typo in the domain
  // (gnail.com, gmial.com, etc.) is rejected instead of silently saved.
  // Local part matches what CLEAN.email lets through as the person types.
  const GMAIL_OK = /^[A-Za-z0-9._-]+@gmail\.com$/i;

  // Wire a text input to one of the CLEAN rules above.
  function bindClean(input, kind, onChange) {
    input.addEventListener("input", () => {
      const cleaned = CLEAN[kind](input.value);
      if (cleaned !== input.value) {
        const caret = (input.selectionStart || cleaned.length) - (input.value.length - cleaned.length);
        input.value = cleaned;
        try { input.setSelectionRange(Math.max(caret, 0), Math.max(caret, 0)); } catch (e) { /* ignore */ }
      }
      clearError(input);
      if (onChange) onChange();
    });
  }

  // ---- per-field errors ----
  function errorEl(input) {
    const holder = input.closest(".field") || input.parentElement;
    let el = holder.querySelector(".field-error");
    if (!el) {
      el = document.createElement("small");
      el.className = "field-error";
      el.hidden = true;
      holder.appendChild(el);
    }
    return el;
  }
  function setError(input, message) {
    input.classList.add("invalid");
    input.setAttribute("aria-invalid", "true");
    const el = errorEl(input);
    el.textContent = message;
    el.hidden = false;
  }
  function clearError(input) {
    input.classList.remove("invalid");
    input.removeAttribute("aria-invalid");
    const holder = input.closest(".field") || input.parentElement;
    const el = holder && holder.querySelector(".field-error");
    if (el) el.hidden = true;
  }
  function clearAllErrors(root) {
    root.querySelectorAll(".input").forEach(clearError);
  }

  // ---- password rules ----
  // Each rule set is { min, max, rules: [{ key, label, test }] }
  const RULES = {
    // Account creation / edit (admin sets a password for a staff member)
    account: {
      min: 8, max: 16,
      rules: [
        { key: "len", test: (p) => p.length >= 8 && p.length <= 16 },
        { key: "upper", test: (p) => /[A-Z]/.test(p) },
        { key: "number", test: (p) => /\d/.test(p) },
        { key: "special", test: (p) => /[^A-Za-z0-9]/.test(p) },
      ],
    },
    // Staff changing their own password (profile page)
    // Same requirements as Account Management, so a password good enough
    // for one is good enough for the other.
    profile: {
      min: 8, max: 16,
      rules: [
        { key: "len", test: (p) => p.length >= 8 && p.length <= 16 },
        { key: "upper", test: (p) => /[A-Z]/.test(p) },
        { key: "number", test: (p) => /\d/.test(p) },
        { key: "special", test: (p) => /[^A-Za-z0-9]/.test(p) },
      ],
    },
  };

  // Tick or untick the checklist items (<li data-rule="len">) for a password.
  function updateChecklist(root, set, password) {
    let allOk = true;
    set.rules.forEach((r) => {
      const ok = r.test(password);
      if (!ok) allOk = false;
      const li = root.querySelector(`[data-rule="${r.key}"]`);
      if (li) li.classList.toggle("ok", ok);
    });
    return allOk;
  }

  // Eye button: slashed eye while hidden, open eye while shown.
  function eyeToggle(button, ...inputs) {
    button.addEventListener("click", () => {
      const show = inputs[0].type === "password";
      inputs.forEach((i) => (i.type = show ? "text" : "password"));
      button.querySelector("use").setAttribute("href", show ? "#i-eye-solid" : "#i-eye-slash-solid");
      button.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  }
  function resetEye(button, ...inputs) {
    inputs.forEach((i) => (i.type = "password"));
    button.querySelector("use").setAttribute("href", "#i-eye-slash-solid");
    button.setAttribute("aria-label", "Show password");
  }

  // Random 12-character password with upper, lower, number and symbol.
  function generatePassword(length = 12) {
    const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%&*?+-="];
    const all = sets.join("");
    const rand = (n) => {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] % n;
    };
    const out = sets.map((s) => s[rand(s.length)]);
    while (out.length < length) out.push(all[rand(all.length)]);
    for (let i = out.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out.join("");
  }

  const eyeButton = (label = "Show password") =>
    `<button type="button" class="eye" aria-label="${label}">${REQ.icon("eye-slash-solid")}</button>`;

  window.REQForms = {
    CLEAN, NAME_OK, EMAIL_OK, GMAIL_OK, RULES,
    bindClean, setError, clearError, clearAllErrors,
    updateChecklist, eyeToggle, resetEye, eyeButton, generatePassword,
  };
})();
