// REQSched: Profile
// Personal information and password stay locked until the person clicks the
// button to edit them. The profile picture is changed in a small dialog.

(function () {
  "use strict";

  const { icon, esc, wait, toast, roleOf, fullName } = REQ;
  const F = REQForms;
  const $ = (id) => document.getElementById(id);

  const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
  const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

  // No photo yet: show a colored circle with the first letter of the
  // person's name, the way Google does, instead of a generic silhouette.
  const DEFAULT_AVATAR = () => REQ.avatarFallback(REQ.getUser());

  // Saving goes to the database: PUT /api/profile, POST /api/profile/password,
  // POST + DELETE /api/profile/avatar. REQ.setUser() only updates the top bar.
  const problem = (r, fallback) => (r.data && r.data.error) || fallback;
  const dataUrlToBlob = (url) => {
    const [head, b64] = url.split(",");
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: head.match(/:(.*?);/)[1] });
  };

  // ---------------- what is on the page ----------------
  function renderAvatar() {
    const u = REQ.getUser();
    $("avatar").innerHTML = u.avatar ? `<img alt="Your profile picture" src="${u.avatar}" />` : DEFAULT_AVATAR();
  }

  function renderWelcome() {
    $("welcome").textContent = `Welcome ${REQ.getUser().first} to REQSched`;
  }

  function renderDetails() {
    const u = REQ.getUser();
    const row = (ic, label, value) =>
      `<div><dt>${icon(ic)}${label}</dt><dd>${value}</dd></div>`;
    $("details").innerHTML = [
      row("shield-check", "Role", `<span class="role-badge">${esc(roleOf(u.role).label)}</span>`),
      row("envelope", "Account (Email)", esc(u.email)),
      row("identification", "Account (Employee ID)", esc(u.employeeId)),
      row("building-office", "Office", esc(u.office)),
      row("calendar-days", "Registered", esc(u.registered)),
      row("clock", "Last sign-in", esc(u.lastSignIn)),
    ].join("");
  }

  // ---------------- personal information (click the pencil first) ----------------
  const infoForm = $("infoForm");
  const info = infoForm.elements;
  const editBtn = $("editInfo");
  const FIELDS = ["first", "last", "middle", "suffix"];
  let editing = false;

  F.bindClean(info.first, "name");
  F.bindClean(info.last, "name");
  F.bindClean(info.middle, "middle");
  F.bindClean(info.suffix, "suffix");

  function fillInfo() {
    const u = REQ.getUser();
    FIELDS.forEach((k) => (info[k].value = u[k] || ""));
    F.clearAllErrors(infoForm);
  }
  const infoSnapshot = () => JSON.stringify(FIELDS.map((k) => info[k].value.trim()));
  let infoStart = "";

  function setEditing(on) {
    editing = on;
    FIELDS.forEach((k) => (info[k].readOnly = !on));
    $("infoActions").hidden = !on;
    $("infoHint").hidden = on;
    editBtn.setAttribute("aria-pressed", String(on));
    editBtn.setAttribute("aria-label", on ? "Stop editing" : "Edit personal information");
    if (on) { infoStart = infoSnapshot(); info.first.focus(); }
  }

  async function stopEditing() {
    if (infoSnapshot() !== infoStart) {
      const ok = await REQ.confirm({
        title: "Discard changes?",
        message: "You have unsaved changes to your personal information.",
        confirmText: "Discard",
        cancelText: "Keep editing",
        tone: "danger",
      });
      if (!ok) return;
    }
    fillInfo();
    setEditing(false);
  }

  editBtn.addEventListener("click", () => (editing ? stopEditing() : setEditing(true)));
  $("infoCancel").addEventListener("click", stopEditing);

  infoForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editing) return;
    F.clearAllErrors(infoForm);

    const v = {};
    FIELDS.forEach((k) => (v[k] = info[k].value.trim()));
    const errs = {};
    if (!v.first) errs.first = "Enter your first name.";
    else if (!F.NAME_OK.test(v.first)) errs.first = "Use letters only.";
    if (!v.last) errs.last = "Enter your last name.";
    else if (!F.NAME_OK.test(v.last)) errs.last = "Use letters only.";
    if (v.middle && !/^\p{L}\.?$/u.test(v.middle)) errs.middle = "Use one letter, like D.";
    if (v.suffix && !/^((jr|sr)\.?|ii|iii|iv|v)$/i.test(v.suffix)) errs.suffix = "Use Jr., Sr., II, III or IV.";

    const keys = Object.keys(errs);
    if (keys.length) {
      keys.forEach((k) => F.setError(info[k], errs[k]));
      info[keys[0]].focus();
      toast("error", "Please check the form", keys.length === 1 ? errs[keys[0]] : `${keys.length} fields need your attention.`);
      return;
    }

    if (infoSnapshot() === infoStart) {
      toast("info", "Nothing to save", "You haven't changed anything.");
      setEditing(false);
      return;
    }

    const btn = $("infoSave");
    btn.disabled = true;
    btn.textContent = "Saving...";
    const r = await REQ.api("PUT", "/api/profile", { first_name: v.first, last_name: v.last, middle_initial: v.middle, suffix: v.suffix });
    btn.disabled = false;
    btn.textContent = "Save changes";
    if (!r.ok) {
      const e = (r.data && r.data.errors) || {};
      const map = { first_name: "first", last_name: "last" };
      const shown = Object.keys(e).filter((k) => map[k]);
      shown.forEach((k) => F.setError(info[map[k]], e[k]));
      toast("error", shown.length ? "Please check the form" : "Could not save", shown.length ? "The server did not accept some fields." : problem(r, "Please try again."));
      return;
    }

    await REQ.refreshUser(true); // show exactly what the database now holds
    fillInfo();
    renderWelcome();
    setEditing(false);
    toast("success", "Profile updated", "Your personal information was saved.");
  });

  // ---------------- change password (click the button first) ----------------
  const pwForm = $("pwForm");
  const pw = pwForm.elements;
  const eyes = pwForm.querySelectorAll(".eye");
  F.eyeToggle(eyes[0], pw.current);
  F.eyeToggle(eyes[1], pw.next);
  F.eyeToggle(eyes[2], pw.confirm);

  const checkPw = () => F.updateChecklist(pwForm, F.RULES.profile, pw.next.value);
  pw.current.addEventListener("input", () => F.clearError(pw.current));
  pw.next.addEventListener("input", () => { F.clearError(pw.next); F.clearError(pw.confirm); checkPw(); });
  pw.confirm.addEventListener("input", () => F.clearError(pw.confirm));

  const pwDirty = () => !!(pw.current.value || pw.next.value || pw.confirm.value);

  function closePwForm() {
    pwForm.reset();
    F.clearAllErrors(pwForm);
    eyes.forEach((b, i) => F.resetEye(b, [pw.current, pw.next, pw.confirm][i]));
    checkPw();
    pwForm.hidden = true;
    $("pwIdle").hidden = false;
  }

  $("pwStart").addEventListener("click", () => {
    $("pwIdle").hidden = true;
    pwForm.hidden = false;
    pw.current.focus();
  });

  $("pwCancel").addEventListener("click", async () => {
    if (pwDirty()) {
      const ok = await REQ.confirm({
        title: "Cancel password change?",
        message: "What you typed will be cleared.",
        confirmText: "Clear and close",
        cancelText: "Keep editing",
        tone: "danger",
      });
      if (!ok) return;
    }
    closePwForm();
  });

  pwForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    F.clearAllErrors(pwForm);

    const errs = {};
    if (!pw.current.value) errs.current = "Enter your current password.";
    if (!pw.next.value) errs.next = "Enter a new password.";
    else if (!F.RULES.profile.rules.every((r) => r.test(pw.next.value))) errs.next = "The new password must meet all the rules below.";
    else if (pw.next.value === pw.current.value) errs.next = "The new password must be different from the current one.";
    if (!pw.confirm.value) errs.confirm = "Re-enter the new password.";
    else if (pw.next.value && pw.confirm.value !== pw.next.value) errs.confirm = "The passwords don't match.";

    const keys = Object.keys(errs);
    if (keys.length) {
      keys.forEach((k) => F.setError(pw[k], errs[k]));
      pw[keys[0]].focus();
      toast("error", "Please check the form", keys.length === 1 ? errs[keys[0]] : `${keys.length} fields need your attention.`);
      return;
    }

    const btn = $("pwSave");
    btn.disabled = true;
    btn.textContent = "Updating...";
    const r = await REQ.api("POST", "/api/profile/password", { current: pw.current.value, next: pw.next.value });
    btn.disabled = false;
    btn.textContent = "Update password";
    if (!r.ok) {
      const e = (r.data && r.data.errors) || {};
      const shown = ["current", "next"].filter((k) => e[k]);
      shown.forEach((k) => F.setError(pw[k], e[k]));
      if (shown.length) pw[shown[0]].focus();
      toast("error", shown.length ? "Password not changed" : "Could not update the password", shown.length ? e[shown[0]] : problem(r, "Please try again."));
      return;
    }

    try { sessionStorage.removeItem("reqsched.mustchange"); } catch (e) { /* ignore */ }
    closePwForm();
    toast("success", "Password updated", "Use your new password the next time you sign in.");
  });

  // ---------------- profile picture dialog ----------------
  const dlg = document.createElement("dialog");
  dlg.className = "dlg dlg-avatar";
  dlg.setAttribute("aria-label", "Change profile picture");
  dlg.innerHTML = `
    <div class="dlg-head">
      <div><h3>Profile picture</h3><p class="dlg-sub">Choose a photo. It is cropped to a square.</p></div>
      <button type="button" class="dlg-x" data-close aria-label="Close">${icon("x-mark")}</button>
    </div>
    <div class="av-body">
      <div class="av-wrap">
        <div class="av-preview" id="avPreview"></div>
        <button type="button" class="avatar-btn" data-choose aria-label="Change profile picture">${icon("camera")}</button>
      </div>
      <div class="av-actions">
        <button type="button" class="btn btn-outline btn-sm" data-choose>${icon("arrow-up-tray")}Choose photo</button>
        <button type="button" class="btn btn-danger-outline btn-sm" data-remove>${icon("trash")}Remove photo</button>
      </div>
      <small class="field-error" id="avError" hidden></small>
      <small class="field-hint">JPG, PNG or WebP, up to 2 MB.</small>
      <input type="file" id="avFile" accept="image/png,image/jpeg,image/webp" hidden />
    </div>
    <div class="dlg-foot">
      <button type="button" class="btn btn-primary" data-save disabled>Save photo</button>
      <button type="button" class="btn btn-outline" data-close>Cancel</button>
    </div>`;
  document.body.appendChild(dlg);

  const preview = dlg.querySelector("#avPreview");
  const fileInput = dlg.querySelector("#avFile");
  const avError = dlg.querySelector("#avError");
  const saveBtn = dlg.querySelector("[data-save]");
  const removeBtn = dlg.querySelector("[data-remove]");
  let pending = ""; // a newly chosen photo (as a data URL), not saved yet

  function showPreview(src) {
    preview.innerHTML = src ? `<img alt="Preview of your profile picture" src="${src}" />` : DEFAULT_AVATAR();
  }

  function openAvatar() {
    pending = "";
    fileInput.value = "";
    avError.hidden = true;
    const current = REQ.getUser().avatar;
    showPreview(current);
    removeBtn.hidden = !current;
    saveBtn.disabled = true;
    REQ.openDialog(dlg);
  }
  $("avatarBtn").addEventListener("click", openAvatar);

  // cut the photo to a 256 x 256 square so it stays small
  async function toSquare(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = url;
      });
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      canvas.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
      return canvas.toDataURL("image/jpeg", 0.85);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function photoError(message) {
    avError.textContent = message;
    avError.hidden = false;
    toast("error", "That photo can't be used", message);
  }

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    avError.hidden = true;
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return photoError("Choose a JPG, PNG or WebP image.");
    if (file.size > MAX_PHOTO_BYTES) return photoError("The photo is larger than 2 MB.");
    try {
      pending = await toSquare(file);
      showPreview(pending);
      saveBtn.disabled = false;
    } catch (e) {
      photoError("The file could not be read as an image.");
    }
  });

  dlg.addEventListener("click", async (e) => {
    if (e.target === dlg || e.target.closest("[data-close]")) return REQ.closeDialog(dlg);
    if (e.target.closest("[data-choose]")) return fileInput.click();

    if (e.target.closest("[data-save]") && pending) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
      const fd = new FormData();
      fd.append("photo", dataUrlToBlob(pending), "photo.jpg");
      const r = await REQ.api("POST", "/api/profile/avatar", fd);
      saveBtn.textContent = "Save photo";
      if (!r.ok) {
        saveBtn.disabled = false;
        return toast("error", "Photo not saved", problem(r, "Please try again."));
      }
      await REQ.refreshUser(true);
      REQ.closeDialog(dlg);
      renderAvatar();
      toast("success", "Profile picture updated", "Your new photo is now shown across REQSched.");
    }

    if (e.target.closest("[data-remove]")) {
      const ok = await REQ.confirm({
        title: "Remove your profile picture?",
        message: "The default picture will be shown instead.",
        confirmText: "Remove",
        tone: "danger",
        iconName: "trash",
      });
      if (!ok) return;
      const r = await REQ.api("DELETE", "/api/profile/avatar");
      if (!r.ok) return toast("error", "Photo not removed", problem(r, "Please try again."));
      await REQ.refreshUser(true);
      REQ.closeDialog(dlg);
      renderAvatar();
      toast("success", "Profile picture removed", "The default picture is shown again.");
    }
  });
  dlg.addEventListener("close", REQ.lockScroll);

  // ---------------- start ----------------
  function renderAll() { renderAvatar(); renderWelcome(); renderDetails(); if (!editing) fillInfo(); }
  // came here because the password must be changed first (built-in or admin-issued password)
  try {
    if (sessionStorage.getItem("reqsched.mustchange")) {
      setTimeout(() => {
        toast("warning", "Please change your password", "You are using a temporary password. Choose your own below before you continue.");
        $("pwStart").click();
      }, 400);
    }
  } catch (e) { /* ignore */ }
  renderAll();                                // what this browser already knows
  REQ.refreshUser().then(renderAll);          // then the real values from the database
})();
