// REQSched Manager: Review & Schedule
// Pick a request from the queue, check it, set the schedule, then mark it On-going.
// Data comes from shared/request-store.js. TODO: load/save through the API.

(function () {
  "use strict";
  const { icon, esc, toast, openDialog, closeDialog, route, confirm } = REQ;
  const S = REQStore;
  const $ = (id) => document.getElementById(id);

  const ROLE = "Review & Scheduling";
  const CHECKS = [
    "Request details are complete",
    "Requested data is available",
    "Sensitivity checked under RA 10173 (no personal data released)",
    "Approved for processing",
  ];
  const MODES = [["auto", "Auto by deadline"], ["urgent", "Mark as Urgent"], ["notUrgent", "Mark as Not urgent"]];
  // people a request can be assigned to (active Staff accounts)
  const STAFF = REQSample.accounts().filter((a) => a.role === "staff" && a.active).map((a) => REQ.fullName(a));

  let sel = new URLSearchParams(location.search).get("ref");
  let mode = "auto";

  const queue = () => S.load().requests
    .filter((r) => r.status === "Pending" || r.status === "On-going")
    .sort((a, b) => a.deadline - b.deadline);
  const current = () => queue().find((r) => r.ref === sel);

  // ---------------- queue ----------------
  function renderQueue() {
    const q = queue();
    if (!q.find((r) => r.ref === sel)) sel = q[0] ? q[0].ref : null;
    $("qCount").textContent = q.length ? `(${q.length})` : "";
    $("queue").innerHTML = q.length ? q.map((r) => {
      const lv = S.level(r), cls = lv.toLowerCase();
      return `<button type="button" class="q-item ${cls}${r.ref === sel ? " sel" : ""}" data-ref="${esc(r.ref)}"${r.ref === sel ? ' aria-current="true"' : ""}>
        <div class="q-top"><b>${esc(r.ref)}</b>${S.priorityPill(lv)}</div>
        <div class="q-office">${esc(r.office)}</div>
        <div class="q-left ${cls}">${S.fmtLeft(S.left(r))}</div></button>`;
    }).join("") : `<p class="panel-sub">No requests are waiting for review.</p>`;
  }

  // ---------------- detail ----------------
  function hintText(r) {
    const lv = S.level(r, mode);
    return mode === "auto"
      ? `Currently ${lv}, based on the deadline. You can override it, and the change is saved in the audit log.`
      : `Set manually to ${lv}. Choose "Auto by deadline" to go back to the calculated level.`;
  }
  function paintLeft(r) {
    const box = $("leftbox"); if (!box) return;
    box.className = "leftbox " + S.level(r, mode).toLowerCase();
    $("leftBig").textContent = S.fmtLeft(S.left(r));
    $("hint").textContent = hintText(r);
  }

  function renderDetail() {
    const r = current();
    if (!r) {
      $("detail").innerHTML = `<div class="empty-detail">${icon("inbox")}Select a request from the queue to review it.</div>`;
      return;
    }
    mode = MODES.some((m) => m[0] === r.priorityMode) ? r.priorityMode : "auto";
    const ongoing = r.status === "On-going";
    const lv = S.level(r, mode);
    const checks = r.checks || [false, false, false, false];
    const staffOpts = ['<option value="">Select staff</option>']
      .concat(STAFF.map((n) => `<option${r.assignee === n ? " selected" : ""}>${esc(n)}</option>`)).join("");

    $("detail").innerHTML = `
      <div class="d-head">
        <h2>${esc(r.ref)}</h2>
        <div class="d-badges">${S.priorityPill(lv)}${S.statusPill(r.status)}${r.sensitive ? '<span class="pill warn"><i></i>Sensitive</span>' : ""}</div>
      </div>
      <p class="d-sub">${esc(r.office)} · ${esc(S.typeLabel(r.type))} · Received ${esc(S.dateShort(r.received))}${r.contact ? " · " + esc(r.contact) : ""}</p>
      ${r.desc ? `<p class="d-desc">${esc(r.desc)}</p>` : ""}

      <div class="leftbox" id="leftbox">
        <div><small>Remaining time (deadline minus current date and time)</small><span class="big" id="leftBig"></span></div>
        <span class="dl">Deadline: ${esc(S.when(r.deadline))}</span>
      </div>

      <div class="blk"><h3>Priority <span>(Manager decision)</span></h3>
        <div class="seg" role="group" aria-label="Priority">${MODES.map((m) => `<button type="button" data-mode="${m[0]}" class="${m[0] === mode ? "on" : ""}" aria-pressed="${m[0] === mode}">${m[1]}</button>`).join("")}</div>
        <p class="hint" id="hint"></p>
      </div>

      <div class="blk"><h3>Review checklist</h3>
        ${CHECKS.map((c, i) => `<label class="check"><input type="checkbox" data-check="${i}"${checks[i] ? " checked" : ""} /><span>${esc(c)}</span></label>`).join("")}
      </div>

      <div class="blk"><h3>Schedule</h3>
        <div class="sched">
          <div class="field"><label for="start">Start date</label><input class="input" type="date" id="start" value="${esc(r.start || "")}" /></div>
          <div class="field"><label for="target">Target completion</label><div class="tt">
            <input class="input" type="date" id="target" aria-label="Target date" value="${esc(r.target || "")}" />
            <input class="input" type="time" id="targetTime" aria-label="Target time" value="${esc(r.targetTime || "")}" /></div></div>
          <div class="field"><label for="assignee">Assigned to (internal)</label>
            <div class="input-wrap sel"><select class="input" id="assignee">${staffOpts}</select>${icon("chevron-down", "chev")}</div></div>
        </div>
      </div>

      <div class="blk"><h3>Status <span>(updated by Manager)</span></h3>
        <div class="stepper">
          <span class="step-pill ${ongoing ? "done" : "now"}">Pending</span>${icon("arrow-right")}
          <span class="step-pill ${ongoing ? "now" : ""}">On-going</span>${icon("arrow-right")}
          <span class="step-pill">Complete</span>
        </div>
      </div>

      <div class="field"><label for="msg">Message to requesting office</label><input class="input" id="msg" maxlength="200" value="${esc(r.message || "")}" /></div>
      <label class="check"><input type="checkbox" id="notify"${r.notify ? " checked" : ""} /><span>Notify the requesting office when the status changes</span></label>

      <div class="btn-row">
        <button type="button" class="btn btn-outline" id="moreInfo">Request more information</button>
        <button type="button" class="btn btn-outline" id="saveSched">Save schedule</button>
        ${ongoing ? '<button type="button" class="btn btn-primary" id="release">Release data</button>'
                  : '<button type="button" class="btn btn-primary" id="goOn">Mark On-going</button>'}
      </div>`;
    paintLeft(r);

    $("detail").querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => {
      mode = b.dataset.mode;
      $("detail").querySelectorAll("[data-mode]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
      paintLeft(r);
    }));
    $("saveSched").onclick = () => save("Updated schedule", "Schedule saved.");
    $("moreInfo").onclick = () => askMore(r);
    if ($("goOn")) $("goOn").onclick = markOngoing;
    if ($("release")) $("release").onclick = goRelease;
  }

  // ---------------- actions ----------------
  const collect = () => ({
    checks: [...document.querySelectorAll("[data-check]")].map((c) => c.checked),
    start: $("start").value, target: $("target").value, targetTime: $("targetTime").value,
    assignee: $("assignee").value, message: $("msg").value.trim(), notify: $("notify").checked,
    priorityMode: mode,
  });
  function problem(v) {
    if (!v.start || !v.target) return "Set the start date and the target completion.";
    if (v.target < v.start) return "Target completion can't be before the start date.";
    return "";
  }
  function write(v, fn) {
    const data = S.load(), r = data.requests.find((x) => x.ref === sel);
    const modeChanged = (r.priorityMode || "auto") !== v.priorityMode;
    Object.assign(r, v);
    if (!r.timeline) r.timeline = [];
    if (modeChanged) S.log(data, "Manager", ROLE, "Priority set to " + S.level(r), sel);
    fn(data, r);
    S.save(data);
    return r;
  }
  function save(action, okText) {
    const v = collect(), err = problem(v);
    if (err) return toast("error", "Can't save yet", err);
    write(v, (d) => S.log(d, "Manager", ROLE, action, sel));
    render();
    toast("success", okText);
  }
  function markOngoing() {
    const v = collect(), err = problem(v);
    if (err) return toast("error", "Can't continue yet", err);
    if (!v.checks.every(Boolean)) return toast("warning", "Finish the review checklist", "Tick every item before marking it On-going.");
    const now = Date.now();
    write(v, (d, r) => {
      r.status = "On-going";
      r.timeline.push({ t: now, text: "Reviewed and scheduled by Manager" }, { t: now + 1, text: "Status set to On-going" });
      S.log(d, "Manager", ROLE, "Status set to On-going", sel);
    });
    render();
    toast("success", "Status updated to On-going", v.notify ? "The requesting office was notified." : "");
  }
  function goRelease() {
    const v = collect(), err = problem(v);
    if (err) return toast("error", "Can't release yet", err);
    if (!v.checks.every(Boolean)) return toast("warning", "Finish the review checklist", "Tick every item before releasing the data.");
    write(v, (d) => S.log(d, "Manager", ROLE, "Updated schedule", sel));
    location.href = route("release") + "?ref=" + encodeURIComponent(sel);
  }

  let dlg;
  function askMore(r) {
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "dlg dlg-more";
      dlg.setAttribute("aria-label", "Request more information");
      document.body.appendChild(dlg);
      dlg.addEventListener("close", REQ.lockScroll);
    }
    dlg.innerHTML = `
      <form novalidate>
        <div class="dlg-head">
          <div><h3>Request more information</h3><p class="dlg-sub">${esc(r.ref)} · ${esc(r.office)}</p></div>
          <button type="button" class="dlg-x" data-close aria-label="Close">${icon("x-mark")}</button>
        </div>
        <div class="dlg-body">
          <div class="field"><label for="miText">What do you need from the requesting office?</label>
            <textarea class="input" id="miText" maxlength="500"></textarea>
            <span class="field-error" id="miErr" hidden>Write what you need first.</span></div>
        </div>
        <div class="dlg-foot">
          <button type="button" class="btn btn-outline" data-close>Cancel</button>
          <button type="submit" class="btn btn-primary">Send request</button>
        </div>
      </form>`;
    dlg.onclick = (e) => { if (e.target === dlg || e.target.closest("[data-close]")) closeDialog(dlg); };
    dlg.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const text = $("miText").value.trim();
      $("miErr").hidden = !!text;
      $("miText").classList.toggle("invalid", !text);
      if (!text) return;
      const data = S.load(), x = data.requests.find((q) => q.ref === r.ref);
      (x.timeline = x.timeline || []).push({ t: Date.now(), text: "More information requested from the requesting office" });
      S.log(data, "Manager", ROLE, "Requested more information", r.ref);
      S.save(data);
      closeDialog(dlg);
      toast("success", "Request sent", "The requesting office was asked for more information.");
    };
    openDialog(dlg);
    $("miText").focus();
  }

  // ---------------- start ----------------
  function render() { renderQueue(); renderDetail(); }
  $("queue").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ref]");
    if (!b) return;
    sel = b.dataset.ref;
    history.replaceState(null, "", "?ref=" + encodeURIComponent(sel));
    render();
  });
  setInterval(() => { renderQueue(); const r = current(); if (r) paintLeft(r); }, 30000);
  $("content").setAttribute("aria-busy", "false");
  render();
})();
