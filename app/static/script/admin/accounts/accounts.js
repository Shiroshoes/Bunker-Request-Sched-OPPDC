// REQSched: Account Management
// The list, search, status filter, pagination, and the two dialogs
// (one to create an account, one to edit it).

(function () {
  "use strict";

  // ---- Things you will probably change ----
  const PAGE_SIZE = 20;     // accounts shown per page
  const SKELETON_MS = 700;  // how long the skeleton shows (remove once real data loads)

  const { icon, esc, wait, toast, ROLES, roleOf, fullName } = REQ;
  const F = REQForms;
  const $ = (id) => document.getElementById(id);

  const me = REQ.getUser();
  let accounts = [];
  const filters = { q: "", status: "" };
  let page = 1;
  let flashId = "";

  // TODO: replace with a real request, e.g. fetch("/api/accounts").then((r) => r.json())
  async function loadAccounts() {
    return REQSample.accounts();
  }
  // TODO: send these to your backend. Each one should also write an audit log entry.
  //   createAccount(data), updateAccount(id, data), setActive(id, true | false)

  // ---- display helpers ----
  const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
  const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  function when(d) {
    if (!d) return "Never";
    const today = d.toDateString() === new Date().toDateString();
    return `${today ? "Today" : dateFmt.format(d)}, ${timeFmt.format(d)}`;
  }
  const isMe = (a) => a.id === me.employeeId;

  function nextId() {
    const top = accounts.reduce((m, a) => Math.max(m, parseInt(a.id.replace(/\D/g, ""), 10) || 0), 0);
    return "OPPDC-" + String(top + 1).padStart(4, "0");
  }

  function visible() {
    const q = filters.q.trim().toLowerCase();
    return accounts
      .filter(
        (a) =>
          (!q || a.id.toLowerCase().includes(q) || fullName(a).toLowerCase().includes(q)) &&
          (!filters.status || (filters.status === "active") === a.active)
      )
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  // ---- list ----
  const statsEl = $("stats");
  const rowsEl = $("rows");
  const pagerEl = $("pager");

  function renderSkeleton() {
    statsEl.innerHTML = [0, 1]
      .map(() => `<div class="stat-card" aria-hidden="true"><span class="sk card-label"></span><span class="sk card-num"></span></div>`)
      .join("");
    rowsEl.innerHTML = Array.from({ length: 7 })
      .map(() => `<tr aria-hidden="true">${[1, 2, 3, 4, 5, 6].map((n) => `<td><span class="sk w${n}"></span></td>`).join("")}</tr>`)
      .join("");
    pagerEl.innerHTML = "";
  }

  function renderStats() {
    const active = accounts.filter((a) => a.active).length;
    statsEl.innerHTML = `
      <div class="stat-card"><span>Active accounts</span><strong>${active}</strong></div>
      <div class="stat-card"><span>Deactivated</span><strong>${accounts.length - active}</strong></div>`;
  }

  function pageNumbers(total, cur) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const keep = [...new Set([1, total, cur - 1, cur, cur + 1].filter((n) => n >= 1 && n <= total))].sort((a, b) => a - b);
    const out = [];
    keep.forEach((n, i) => {
      if (i && n - keep[i - 1] > 1) out.push("…");
      out.push(n);
    });
    return out;
  }

  function renderPager(total, pages) {
    if (!total) { pagerEl.innerHTML = ""; return; }
    const from = (page - 1) * PAGE_SIZE + 1;
    const to = Math.min(page * PAGE_SIZE, total);
    const buttons = pageNumbers(pages, page)
      .map((n) =>
        n === "…"
          ? `<span class="pg-gap" aria-hidden="true">…</span>`
          : `<button type="button" class="pg${n === page ? " current" : ""}" data-page="${n}"${n === page ? ' aria-current="page"' : ""} aria-label="Page ${n}">${n}</button>`
      )
      .join("");

    pagerEl.innerHTML = `
      <span class="pager-info">Showing ${from}–${to} of ${total} account${total === 1 ? "" : "s"}</span>
      <nav aria-label="Pagination">
        <button type="button" class="pg" data-page="prev"${page <= 1 ? " disabled" : ""}>${icon("chevron-left")}Prev</button>
        ${buttons}
        <button type="button" class="pg" data-page="next"${page >= pages ? " disabled" : ""}>Next${icon("chevron-right")}</button>
      </nav>`;
  }

  function render() {
    renderStats();
    const list = visible();
    $("resetBtn").disabled = !(filters.q.trim() || filters.status);
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    page = Math.min(Math.max(page, 1), pages);

    if (!list.length) {
      rowsEl.innerHTML = `
        <tr><td colspan="6" class="empty">
          ${icon("inbox")}
          ${accounts.length ? "No accounts match your search or filter." : "There are no accounts yet."}
          ${filters.q || filters.status ? '<br /><button type="button" id="clearFilters">Clear filters</button>' : ""}
        </td></tr>`;
      renderPager(0, 1);
      return;
    }

    rowsEl.innerHTML = list
      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map(
        (a) => `
        <tr class="row${a.id === flashId ? " flash" : ""}">
          <td class="emp">${esc(a.id)}</td>
          <td>${esc(fullName(a))}${isMe(a) ? '<span class="you">You</span>' : ""}<span class="email">${esc(a.email)}</span></td>
          <td>${esc(roleOf(a.role).label)}</td>
          <td><span class="pill ${a.active ? "active" : "off"}"><i></i>${a.active ? "Active" : "Deactivated"}</span></td>
          <td class="when">${when(a.lastSignIn)}</td>
          <td class="actions">${
            a.active
              ? `<button type="button" class="link-btn" data-edit="${esc(a.id)}">Edit${icon("pencil-square")}</button>`
              : `<button type="button" class="link-btn" data-reactivate="${esc(a.id)}">${icon("arrow-path")}Reactivate</button>`
          }</td>
        </tr>`
      )
      .join("");
    flashId = "";
    renderPager(list.length, pages);
  }

  // ---- list events ----
  $("search").addEventListener("input", (e) => { filters.q = e.target.value; page = 1; render(); });
  $("statusFilter").addEventListener("change", (e) => { filters.status = e.target.value; page = 1; render(); });

  $("resetBtn").addEventListener("click", () => { clearFilters(); render(); });
  $("csvBtn").addEventListener("click", () => {
    // every account that matches the search and filter, not just the current page
    const d = (x) => (x ? x.toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Never");
    REQ.exportCSV("accounts",
      ["Employee ID", "Name", "Email", "Role", "Status", "Last sign-in"],
      visible().map((a) => [a.id, fullName(a), a.email, roleOf(a.role).label, a.active ? "Active" : "Deactivated", d(a.lastSignIn)]));
  });

  function clearFilters() {
    filters.q = ""; filters.status = "";
    $("search").value = ""; $("statusFilter").value = "";
    page = 1;
  }

  pagerEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-page]");
    if (!b || b.disabled) return;
    const v = b.dataset.page;
    page = v === "prev" ? page - 1 : v === "next" ? page + 1 : Number(v);
    render();
    document.querySelector(".table-card").scrollIntoView({ block: "nearest", behavior: "smooth" });
  });

  rowsEl.addEventListener("click", async (e) => {
    if (e.target.closest("#clearFilters")) { clearFilters(); render(); return; }

    const edit = e.target.closest("[data-edit]");
    if (edit) return editDialog.open(accounts.find((a) => a.id === edit.dataset.edit));

    const re = e.target.closest("[data-reactivate]");
    if (re) {
      const acc = accounts.find((a) => a.id === re.dataset.reactivate);
      const ok = await REQ.confirm({
        title: "Reactivate this account?",
        message: `${fullName(acc)} (${acc.id}) will be able to sign in again.`,
        confirmText: "Reactivate",
        iconName: "arrow-path",
      });
      if (!ok) return;
      // TODO: setActive(acc.id, true)
      acc.active = true;
      render();
      toast("success", "Account reactivated", `${fullName(acc)} can sign in again.`);
    }
  });

  // ---------------------------------------------------------------
  // The two dialogs. Same fields, built from one template, but they are
  // separate dialogs: one creates an account, one edits an account.
  // ---------------------------------------------------------------
  function dialogHTML(mode) {
    const edit = mode === "edit";
    const id = (n) => `${mode}-${n}`;
    const roleOpts = ROLES.map((r) => `<option value="${r.id}">${esc(r.label)}</option>`).join("");
    const rule = (key, text) => `<li data-rule="${key}"><span class="chk">${icon("check")}</span>${text}</li>`;

    return `
    <form novalidate autocomplete="off">
      <div class="dlg-head">
        <div>
          <h3>${edit ? "Account Edit" : "Account Creation"}</h3>
          <p class="dlg-sub" data-sub>${edit ? "" : "Fill in the details of the new staff member."}</p>
        </div>
        <button type="button" class="dlg-x" data-close aria-label="Close">${icon("x-mark")}</button>
      </div>

      <div class="dlg-body">
        <div class="field"><label for="${id("first")}">First Name</label>
          <input class="input" id="${id("first")}" name="first" placeholder="First Name" autocomplete="off" /></div>
        <div class="field"><label for="${id("last")}">Last Name</label>
          <input class="input" id="${id("last")}" name="last" placeholder="Last Name" autocomplete="off" /></div>

        <div class="row-2">
          <div class="field"><label for="${id("middle")}">Middle Initial <span class="opt">(Optional)</span></label>
            <input class="input" id="${id("middle")}" name="middle" placeholder="MI" autocomplete="off" /></div>
          <div class="field"><label for="${id("suffix")}">Suffix <span class="opt">(Optional)</span></label>
            <input class="input" id="${id("suffix")}" name="suffix" placeholder="Jr., Sr., III" autocomplete="off" /></div>
        </div>

        <div class="field"><label for="${id("email")}">Account</label>
          <input class="input" id="${id("email")}" name="email" inputmode="email" placeholder="Account@gmail.com"
                 autocomplete="off" spellcheck="false" autocapitalize="off" /></div>

        <div class="field"><label for="${id("password")}">Password${edit ? ' <span class="opt">(leave blank to keep the current one)</span>' : ""}</label>
          <div class="pw-row">
            <div class="input-wrap">
              <input class="input" type="password" id="${id("password")}" name="password" maxlength="16"
                     placeholder="Password" autocomplete="new-password" />
              ${F.eyeButton()}
            </div>
            <button type="button" class="btn btn-primary" data-gen>Generate Password</button>
          </div>
          <small class="field-error" hidden></small>
          <ul class="checklist" aria-label="Password rules">
            ${rule("len", "8–16 characters")}
            ${rule("upper", "At least one uppercase letter")}
            ${rule("number", "At least one number")}
            ${rule("special", "At least one special character")}
          </ul>
        </div>

        <div class="field"><label for="${id("confirm")}">Confirm Password</label>
          <div class="input-wrap">
            <input class="input" type="password" id="${id("confirm")}" name="confirm" maxlength="16"
                   placeholder="Re-enter Password" autocomplete="new-password" />
            ${F.eyeButton()}
          </div>
        </div>

        <div class="field"><label for="${id("role")}">Role</label>
          <div class="input-wrap sel">
            <select class="input" id="${id("role")}" name="role">
              <option value="" selected disabled>Select a Role</option>${roleOpts}
            </select>
            ${icon("chevron-down", "chev")}
          </div>
          <small class="field-hint" data-role-hint hidden>You can't change your own role.</small>
        </div>
      </div>

      <div class="dlg-foot">
        ${
          edit
            ? `<button type="submit" class="btn btn-primary" data-submit>SAVE</button>
               <button type="button" class="btn btn-outline" data-cancel>CANCEL</button>
               <button type="button" class="btn btn-danger-outline" data-deactivate>DEACTIVATE</button>`
            : `<button type="submit" class="btn btn-primary" data-submit>ADD</button>
               <button type="button" class="btn btn-outline" data-clear>CLEAR</button>`
        }
      </div>
    </form>`;
  }

  function makeDialog(mode) {
    const edit = mode === "edit";
    const dlg = document.createElement("dialog");
    dlg.className = "dlg dlg-account";
    dlg.setAttribute("aria-label", edit ? "Edit account" : "Create account");
    dlg.innerHTML = dialogHTML(mode);
    document.body.appendChild(dlg);

    const form = dlg.querySelector("form");
    const f = form.elements;
    const eyes = dlg.querySelectorAll(".eye");
    const submitBtn = dlg.querySelector("[data-submit]");
    let current = null;   // the account being edited
    let initial = "";     // what the form looked like when it opened (edit)

    // what each field accepts
    F.bindClean(f.first, "name");
    F.bindClean(f.last, "name");
    F.bindClean(f.middle, "middle");
    F.bindClean(f.suffix, "suffix");
    F.bindClean(f.email, "email");
    F.eyeToggle(eyes[0], f.password);
    F.eyeToggle(eyes[1], f.confirm);

    const checkPw = () => F.updateChecklist(dlg, F.RULES.account, f.password.value);
    f.password.addEventListener("input", () => { F.clearError(f.password); F.clearError(f.confirm); checkPw(); });
    f.confirm.addEventListener("input", () => F.clearError(f.confirm));
    f.role.addEventListener("change", () => F.clearError(f.role));

    dlg.querySelector("[data-gen]").addEventListener("click", async () => {
      const pw = F.generatePassword();
      f.password.value = pw;
      f.confirm.value = pw;
      [f.password, f.confirm].forEach((i) => { i.type = "text"; F.clearError(i); });
      eyes.forEach((b) => {
        b.querySelector("use").setAttribute("href", "#i-eye-solid");
        b.setAttribute("aria-label", "Hide password");
      });
      checkPw();
      try {
        await navigator.clipboard.writeText(pw);
        toast("info", "Password generated", "It was copied to your clipboard. Share it only in person or by a secure channel.");
      } catch (e) {
        toast("info", "Password generated", "Copy it from the field before you save.");
      }
    });

    const snapshot = () => JSON.stringify([...["first", "last", "middle", "suffix", "email", "password", "confirm", "role"].map((k) => f[k].value)]);
    const isDirty = () => (edit ? snapshot() !== initial : snapshot() !== blank);
    let blank = "";

    function reset() {
      form.reset();
      F.clearAllErrors(form);
      eyes.forEach((b, i) => F.resetEye(b, i ? f.confirm : f.password));
      checkPw();
    }

    // closing: ask first if the person typed something
    let asking = false;
    async function attemptClose() {
      if (asking) return;
      if (isDirty()) {
        asking = true;
        const ok = await REQ.confirm({
          title: "Discard changes?",
          message: "You have unsaved changes. If you close now, they will be lost.",
          confirmText: "Discard",
          cancelText: "Keep editing",
          tone: "danger",
        });
        asking = false;
        if (!ok) return;
      }
      REQ.closeDialog(dlg);
    }
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); attemptClose(); }); // Esc key
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg || e.target.closest("[data-close], [data-cancel]")) attemptClose();
    });
    dlg.addEventListener("close", () => { reset(); REQ.lockScroll(); });

    const clearBtn = dlg.querySelector("[data-clear]");
    if (clearBtn) clearBtn.addEventListener("click", () => { reset(); f.first.focus(); });

    // ---- checking the form ----
    function validate() {
      const v = {
        first: f.first.value.trim(), last: f.last.value.trim(),
        middle: f.middle.value.trim(), suffix: f.suffix.value.trim(),
        email: f.email.value.trim(), password: f.password.value,
        confirm: f.confirm.value, role: f.role.value,
      };
      const errs = {};

      if (!v.first) errs.first = "Enter a first name.";
      else if (!F.NAME_OK.test(v.first)) errs.first = "Use letters only.";
      if (!v.last) errs.last = "Enter a last name.";
      else if (!F.NAME_OK.test(v.last)) errs.last = "Use letters only.";
      if (v.middle && !/^\p{L}\.?$/u.test(v.middle)) errs.middle = "Use one letter, like D.";
      if (v.suffix && !/^((jr|sr)\.?|ii|iii|iv|v)$/i.test(v.suffix)) errs.suffix = "Use Jr., Sr., II, III or IV.";

      if (!v.email) errs.email = "Enter the account email.";
      else if (!F.EMAIL_OK.test(v.email)) errs.email = "That doesn't look like a valid email.";
      else if (accounts.some((a) => a.email.toLowerCase() === v.email.toLowerCase() && (!current || a.id !== current.id)))
        errs.email = "That account email is already used.";

      const needPw = !edit || v.password || v.confirm;
      if (needPw) {
        if (!v.password) errs.password = "Enter a password.";
        else if (!F.RULES.account.rules.every((r) => r.test(v.password))) errs.password = "The password must meet all the rules below.";
        if (!v.confirm) errs.confirm = "Re-enter the password.";
        else if (v.password && v.confirm !== v.password) errs.confirm = "The passwords don't match.";
      }
      if (!v.role) errs.role = "Select a role.";
      return { v, errs };
    }

    function busy(on, label) {
      submitBtn.disabled = on;
      submitBtn.textContent = on ? label : edit ? "SAVE" : "ADD";
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      F.clearAllErrors(form);
      const { v, errs } = validate();
      const keys = Object.keys(errs);
      if (keys.length) {
        keys.forEach((k) => F.setError(f[k], errs[k]));
        f[keys[0]].focus();
        toast("error", "Please check the form", keys.length === 1 ? errs[keys[0]] : `${keys.length} fields need your attention.`);
        return;
      }

      if (edit && snapshot() === initial) {
        toast("info", "Nothing to save", "You haven't changed anything.");
        return;
      }

      busy(true, edit ? "SAVING..." : "ADDING...");
      await wait(500); // TODO: replace with the real request (createAccount / updateAccount)

      if (edit) {
        Object.assign(current, { first: v.first, last: v.last, middle: v.middle, suffix: v.suffix, email: v.email, role: v.role });
        if (isMe(current)) REQ.setUser({ first: v.first, last: v.last, middle: v.middle, suffix: v.suffix, email: v.email });
        const pwNote = v.password ? " The password was changed." : "";
        flashId = current.id;
        busy(false);
        initial = snapshot();
        REQ.closeDialog(dlg);
        render();
        toast("success", "Account updated", `${fullName(current)} (${current.id}) was saved.${pwNote}`);
      } else {
        const acc = { id: nextId(), first: v.first, last: v.last, middle: v.middle, suffix: v.suffix, email: v.email, role: v.role, active: true, lastSignIn: null };
        accounts.push(acc);
        clearFilters(); // make sure the new account is not hidden by a filter
        page = Math.ceil((visible().findIndex((a) => a.id === acc.id) + 1) / PAGE_SIZE);
        flashId = acc.id;
        busy(false);
        REQ.closeDialog(dlg);
        render();
        toast("success", "Account created", `${fullName(acc)} (${acc.id}) can now sign in.`);
      }
    });

    // ---- deactivate (edit dialog only) ----
    const deact = dlg.querySelector("[data-deactivate]");
    if (deact) {
      deact.addEventListener("click", async () => {
        const ok = await REQ.confirm({
          title: "Deactivate this account?",
          message: `${fullName(current)} (${current.id}) won't be able to sign in. You can reactivate the account later.`,
          confirmText: "Deactivate",
          tone: "danger",
          iconName: "no-symbol",
        });
        if (!ok) return;
        // TODO: setActive(current.id, false)
        current.active = false;
        initial = snapshot(); // so closing does not ask about unsaved changes
        REQ.closeDialog(dlg);
        render();
        toast("success", "Account deactivated", `${fullName(current)} can no longer sign in.`);
      });
    }

    return {
      open(account) {
        reset();
        if (edit) {
          current = account;
          f.first.value = account.first;
          f.last.value = account.last;
          f.middle.value = account.middle || "";
          f.suffix.value = account.suffix || "";
          f.email.value = account.email;
          f.role.value = account.role;
          dlg.querySelector("[data-sub]").textContent = `${account.id}${isMe(account) ? " (your account)" : ""}`;

          // you can't lock yourself out
          const self = isMe(account);
          f.role.disabled = self;
          dlg.querySelector("[data-role-hint]").hidden = !self;
          deact.hidden = self;
          initial = snapshot();
        } else {
          blank = snapshot();
        }
        REQ.openDialog(dlg);
        f.first.focus();
      },
    };
  }

  const createDialog = makeDialog("create");
  const editDialog = makeDialog("edit");
  $("addBtn").addEventListener("click", () => createDialog.open());

  // ---- start ----
  (async function start() {
    renderSkeleton();
    const [data] = await Promise.all([loadAccounts(), wait(SKELETON_MS)]);
    accounts = data;
    render();
    $("content").setAttribute("aria-busy", "false");
  })();
})();
