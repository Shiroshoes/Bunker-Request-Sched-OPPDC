// REQSched: Privacy & Access
// Left: who can do what (read only). Right: privacy settings, saved together.

(function () {
  "use strict";

  const { icon, esc, wait, toast, fullName } = REQ;
  const F = REQForms;
  const $ = (id) => document.getElementById(id);

  // ---- who can do what ----   yes | no | own   for Admin 1, Admin 2, Admin 3
  const CAPABILITIES = [
    ["Encode and classify requests", ["yes", "no", "no"]],
    ["Review, schedule, set priority", ["no", "yes", "yes"]],
    ["Release data to offices", ["no", "yes", "yes"]],
    ["View sensitive requests", ["no", "yes", "no"]],
    ["View attachments", ["no", "yes", "no"]],
    ["Manage accounts and roles", ["no", "no", "yes"]],
    ["Change privacy settings", ["no", "no", "yes"]],
    ["Apply system updates", ["no", "no", "yes"]],
    ["View audit log", ["own", "yes", "yes"]],
  ];

  const cell = (v) =>
    v === "yes" ? `<span class="yes" aria-label="Yes">${icon("check")}</span>`
    : v === "own" ? `<span class="own">Own</span>`
    : `<span class="no" aria-label="No">–</span>`;

  $("caps").innerHTML = CAPABILITIES.map(
    ([name, v]) => `<tr><td class="cap">${esc(name)}</td>${v.map((x) => `<td class="c">${cell(x)}</td>`).join("")}</tr>`
  ).join("");

  // ---- privacy settings ----
  const SETTINGS = [
    { key: "publicOffice",  label: "Public board shows office name only" },
    { key: "hideContacts",  label: "Hide contact persons from public views" },
    { key: "restrictSens",  label: "Restrict sensitive requests to Admin 2" },
    { key: "attachAdmin2",  label: "Attachments visible to Admin 2 only" },
    { key: "verifyCode",    label: "Verification code at every sign-in" },
    { key: "autoSignOut",   label: "Auto sign-out after 10 minutes idle" },
    { key: "deleteAttach",  label: "Delete attachments 90 days after completion" },
  ];

  // The settings live in the database (GET/PUT /api/privacy-settings).
  // Note: the 10-minute idle sign-out in layout.js does not read this switch yet.
  const COLUMN = { publicOffice: "public_office_only", hideContacts: "hide_contacts", restrictSens: "restrict_sensitive",
    attachAdmin2: "attachments_manager_only", verifyCode: "verify_code_on_signin", autoSignOut: "auto_signout" };
  let saved = { dpo: "" };
  SETTINGS.forEach((s) => (saved[s.key] = true));
  let state = { ...saved };
  let people = [];

  const switchesEl = $("switches");
  switchesEl.innerHTML = SETTINGS.map(
    (s) => `
    <div class="switch-row">
      <span id="lbl-${s.key}">${esc(s.label)}</span>
      <button type="button" class="switch" role="switch" aria-labelledby="lbl-${s.key}"
              aria-checked="${state[s.key]}" data-key="${s.key}"><i></i></button>
    </div>`
  ).join("");

  // Data Protection Officer: choose from the active staff
  const dpoEl = $("dpo");
  function paintSwitches() {
    switchesEl.querySelectorAll(".switch").forEach((sw) => sw.setAttribute("aria-checked", String(!!state[sw.dataset.key])));
    dpoEl.value = state.dpo;
  }
  async function load() {
    const res = await REQ.api("GET", "/api/privacy-settings");
    if (!res.ok) return toast("error", "Couldn't load the settings", (res.data && res.data.error) || "Please refresh the page.");
    const c = res.data.settings || {};
    people = res.data.staff || [];
    dpoEl.innerHTML = '<option value="">Select a person</option>' + people.map((u) =>
      `<option value="${esc(u.id)}">${esc(fullName({ first: u.first_name, last: u.last_name, middle: u.middle_initial, suffix: u.suffix }))} (${esc(u.employee_id)})</option>`).join("");
    SETTINGS.forEach((x) => { state[x.key] = COLUMN[x.key] ? !!Number(c[COLUMN[x.key]]) : Number(c.delete_attachments_days) > 0; });
    state.dpo = c.dpo_user_id ? String(c.dpo_user_id) : "";
    saved = { ...state };
    paintSwitches();
    refresh();
  }

  const saveBtn = $("save");
  const hint = $("saveHint");

  const dirty = () => Object.keys(saved).some((k) => saved[k] !== state[k]);
  function refresh() {
    const d = dirty();
    saveBtn.disabled = !d;
    hint.textContent = d ? "You have unsaved changes." : "No unsaved changes.";
    hint.classList.toggle("dirty", d);
  }

  switchesEl.addEventListener("click", (e) => {
    const sw = e.target.closest(".switch");
    if (!sw) return;
    state[sw.dataset.key] = !state[sw.dataset.key];
    sw.setAttribute("aria-checked", String(state[sw.dataset.key]));
    refresh();
  });
  dpoEl.addEventListener("change", () => {
    state.dpo = dpoEl.value;
    F.clearError(dpoEl);
    refresh();
  });

  saveBtn.addEventListener("click", async () => {
    if (!state.dpo) {
      F.setError(dpoEl, "Choose a Data Protection Officer.");
      dpoEl.focus();
      toast("warning", "Data Protection Officer needed", "Choose who is responsible before you save.");
      return;
    }

    // switching a protection off gets an extra warning
    const turnedOff = SETTINGS.filter((s) => saved[s.key] && !state[s.key]).map((s) => s.label);
    const ok = await REQ.confirm(
      turnedOff.length
        ? {
            title: "Turn off protections?",
            message: `You are turning off: ${turnedOff.join("; ")}. This lowers protection for everyone and is recorded in the audit log.`,
            confirmText: "Save anyway",
            tone: "danger",
          }
        : {
            title: "Save privacy settings?",
            message: "The changes apply to everyone who uses REQSched and are recorded in the audit log.",
            confirmText: "Save settings",
            iconName: "shield-check",
          }
    );
    if (!ok) return;

    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";
    const body = { dpo_user_id: Number(state.dpo), delete_attachments_days: state.deleteAttach ? 90 : 0 };
    Object.entries(COLUMN).forEach(([k, col]) => { body[col] = state[k] ? 1 : 0; });
    const res = await REQ.api("PUT", "/api/privacy-settings", body);
    saveBtn.textContent = "Save privacy settings";
    if (!res.ok) {
      refresh();
      return toast("error", "Couldn't save", (res.data && res.data.error) || "Please try again.");
    }
    saved = { ...state };
    refresh();
    toast("success", "Privacy settings saved", "The change was recorded in the audit log.");
  });

  refresh();
  load();
})();
