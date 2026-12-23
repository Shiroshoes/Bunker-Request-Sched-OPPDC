// REQSched Manager: Review & Schedule
// Pick a request from the queue, check it, set the schedule, then mark it On-going.
// Data comes from shared/request-store.js. TODO: load/save through the API.

(function () {
  "use strict";
  const { icon, esc, toast, route, confirm } = REQ;
  const S = REQStore;
  const $ = (id) => document.getElementById(id);

  const ROLE = "Review & Scheduling";
  const WHO = REQ.currentRole() === "admin" ? "Admin" : "Manager"; // both use this page
  const CHECKS = [
    "Request details are complete",
    "Requested data is available",
    "Sensitivity checked under RA 10173 (no personal data released)",
    "Approved for processing",
  ];
  const MODES = [["auto", "Auto by deadline"], ["urgent", "Mark as Urgent"], ["notUrgent", "Mark as Not urgent"]];

  let sel = new URLSearchParams(location.search).get("ref");
  let mode = "auto";
  let view = "active"; // "active" | "archived": this role's archive
  let term = ""; // search box
  const hit = (r) => !term || [r.ref, r.office, S.typeLabel(r.type), r.status].some((v) => String(v || "").toLowerCase().includes(term));

  const allReqs = () => S.load().requests;
  const openOnes = () => allReqs().filter((r) => r.status === "Pending" || r.status === "On-going");
  const queue = () => (view === "archived"
    ? allReqs().filter((r) => r.archived && hit(r)).sort((a, b) => b.archived - a.archived)
    : openOnes().filter((r) => !r.archived && hit(r)).sort((a, b) => a.deadline - b.deadline));
  const current = () => queue().find((r) => r.ref === sel);

  // ---------------- queue ----------------
  function renderQueue() {
    const q = queue();
    if (!q.find((r) => r.ref === sel)) sel = q[0] ? q[0].ref : null;
    $("qCount").textContent = "";
    $("countActive").textContent = openOnes().filter((r) => !r.archived).length;
    $("countArchived").textContent = allReqs().filter((r) => r.archived).length;
    document.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-selected", b.dataset.view === view));
    $("qSub").textContent = view === "archived" ? "Most recently archived first" : "Nearest deadline first";
    if (view === "archived") {
      $("queue").innerHTML = q.length ? q.map((r) => `<button type="button" class="q-item${r.ref === sel ? " sel" : ""}" data-ref="${esc(r.ref)}"${r.ref === sel ? ' aria-current="true"' : ""}>
        <div class="q-top"><b>${esc(r.ref)}</b>${S.statusPill(r.status)}</div>
        <div class="q-office">${esc(r.office)}</div>
        <div class="q-left">Archived ${esc(S.dateShort(r.archived))}</div></button>`).join("")
        : `<p class="panel-sub">${term ? "No archived requests match your search." : "Nothing is archived. Archive requests you no longer need in your queue."}</p>`;
      return;
    }
    $("queue").innerHTML = q.length ? q.map((r) => {
      const lv = S.level(r), cls = lv.toLowerCase();
      return `<button type="button" class="q-item ${cls}${r.ref === sel ? " sel" : ""}" data-ref="${esc(r.ref)}"${r.ref === sel ? ' aria-current="true"' : ""}>
        <div class="q-top"><b>${esc(r.ref)}</b>${S.priorityPill(lv)}</div>
        <div class="q-office">${esc(r.office)}</div>
        <div class="q-left ${cls}">${S.fmtLeft(S.left(r))}</div></button>`;
    }).join("") : `<p class="panel-sub">${term ? "No requests match your search." : "No requests are waiting for review."}</p>`;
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

  // ---------------- attached documents (from the server, Manager only) ----------------
  const attCache = {};
  function paintAttachments(ref, list) {
    const box = $("attBody");
    if (!box || box.dataset.ref !== ref) return;
    const items = list || [];
    const docs = items.filter((a) => !a.link);
    box.innerHTML = items.map((a) => a.link ? S.linkItem(a) : `<div class="att-item">
            <span class="att-ico">${icon(/^(png|jpe?g)$/.test(a.ext) ? "photo" : "document-text")}</span>
            <span class="att-name">${esc(a.name)}<small>${esc(a.ext.toUpperCase())} &middot; ${esc(a.size)}</small></span>
            <button type="button" class="btn btn-outline btn-sm" data-view="${docs.indexOf(a)}">View</button>
            <a class="btn btn-outline btn-sm" href="${esc(a.url)}" download>${icon("arrow-down-tray")}Download</a></div>`).join("")
      || '<p class="hint">No attached documents are on file for this request.</p>';
    box.onclick = (e) => {
      const v = e.target.closest("[data-view]");
      if (v) REQFileView.open(docs, Number(v.dataset.view)); // pop-up, not a new tab
    };
  }
  async function loadAttachments(ref) {
    const box = $("attBody");
    if (box) box.dataset.ref = ref;
    if (ref in attCache) { paintAttachments(ref, attCache[ref]); return; }
    const res = await REQ.api("GET", "/api/requests/" + encodeURIComponent(ref) + "/attachments");
    attCache[ref] = res.ok ? res.data.attachments : null;
    paintAttachments(ref, attCache[ref]);
    if (res.status === 403 && box && box.dataset.ref === ref) box.innerHTML = `<p class="hint">${esc(res.data.error)}</p>`;
  }

  function renderDetail() {
    const r = current();
    if (!r) {
      $("detail").innerHTML = `<div class="empty-detail">${icon("inbox")}${view === "archived" ? "Select an archived request to see it or restore it." : "Select a request from the queue to review it."}</div>`;
      return;
    }
    if (view === "archived") return renderArchivedDetail(r);
    mode = MODES.some((m) => m[0] === r.priorityMode) ? r.priorityMode : "auto";
    const ongoing = r.status === "On-going";
    const lv = S.level(r, mode);
    // The checklist starts empty and is only ticked by the Manager (each item, or "Check all").
    // What was ticked is kept while the page is open, so nothing resets when the screen refreshes.
    // Once the request is On-going the checklist is done: it shows ticked and locked.
    const ticked = ongoing ? CHECKS.map(() => true) : (checkState[r.ref] || CHECKS.map(() => false));

    $("detail").innerHTML = `
      <div class="d-head">
        <h2>${esc(r.ref)}</h2>
        <div class="d-badges">${S.priorityPill(lv)}${S.statusPill(r.status)}${r.sensitive ? '<span class="pill warn"><i></i>Sensitive</span>' : ""}${S.remark(r.proposalDate, S.ymd(r.received)) ? '<span class="pill urgent"><i></i>Remark: Urgent</span>' : ""}</div>
      </div>
      <p class="d-sub">${esc(r.office)} · ${esc(S.typeLabel(r.type))} · Received ${esc(S.dateShort(r.received))}${r.contact ? " · " + esc(r.contact) : ""}</p>
      ${r.desc ? `<p class="d-desc">${esc(r.desc)}</p>` : ""}

      <div class="blk" id="attBlk"><h3>Attached documents <span>(formal request)</span></h3><div id="attBody" class="att-body"><p class="hint">Loading...</p></div></div>

      <div class="leftbox" id="leftbox">
        <div><small>Remaining time (deadline minus current date and time)</small><span class="big" id="leftBig"></span></div>
        <span class="dl">Deadline: ${esc(S.when(r.deadline))}</span>
      </div>

      <div class="blk"><h3>Priority <span>(${WHO} decision)</span></h3>
        <div class="seg" role="group" aria-label="Priority">${MODES.map((m) => `<button type="button" data-mode="${m[0]}" class="${m[0] === mode ? "on" : ""}" aria-pressed="${m[0] === mode}">${m[1]}</button>`).join("")}</div>
        <p class="hint" id="hint"></p>
      </div>

      <div class="blk"><div class="blk-head"><h3>Review checklist${ongoing ? " <span>(completed)</span>" : ""}</h3>
        ${ongoing ? "" : `<button type="button" class="link-btn" id="checkAll" aria-pressed="false">${icon("check-circle")}<span>Check all</span></button>`}</div>
        ${CHECKS.map((c, i) => `<label class="check"><input type="checkbox" data-check="${i}" autocomplete="off"${ticked[i] ? " checked" : ""}${ongoing ? " disabled" : ""} /><span>${esc(c)}</span></label>`).join("")}
      </div>

      <div class="blk"><h3>Schedule <span>(set automatically)</span></h3>
        <dl class="sched">
          <div><dt>Start date</dt><dd>${esc(S.dateShort(r.received))}<small>Date received</small></dd></div>
          <div><dt>Target completion</dt><dd>${esc(S.when(r.deadline))}<small>Date proposed: ${esc(S.dateShort(S.parseDT(r.proposalDate || S.ymd(r.received))))}</small></dd></div>
        </dl>
      </div>

      <div class="blk"><h3>Status <span>(updated by ${WHO})</span></h3>
        <div class="stepper">
          <span class="step-pill ${ongoing ? "done" : "now"}">Pending</span>${icon("arrow-right")}
          <span class="step-pill ${ongoing ? "now" : ""}">On-going</span>${icon("arrow-right")}
          <span class="step-pill">Complete</span>
        </div>
      </div>

      <div class="field"><label for="msg">Message to requesting office</label><input class="input" id="msg" maxlength="200" value="${esc(r.message || "")}" /></div>
      <label class="check"><input type="checkbox" id="notify"${r.notify ? " checked" : ""} /><span>Notify the requesting office when the status changes</span></label>

      <div class="btn-row">
        <button type="button" class="btn btn-outline" id="archiveBtn">${icon("archive-box")}Archive</button>
        <button type="button" class="btn btn-outline" id="saveSched">Save changes</button>
        ${ongoing ? `<button type="button" class="btn btn-outline" id="backPending">${icon("arrow-left")}Back to Pending</button>
                    <button type="button" class="btn btn-primary" id="release">Release data</button>`
                  : '<button type="button" class="btn btn-primary" id="goOn">Mark On-going</button>'}
      </div>`;
    paintLeft(r);
    loadAttachments(r.ref);

    $("detail").querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => {
      mode = b.dataset.mode;
      $("detail").querySelectorAll("[data-mode]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
      paintLeft(r);
    }));
    const boxes = () => [...document.querySelectorAll("[data-check]")];
    const syncAll = () => {
      if (!ongoing) checkState[r.ref] = boxes().map((c) => c.checked);
      if (!$("checkAll")) return;
      const all = boxes().every((c) => c.checked);
      $("checkAll").setAttribute("aria-pressed", all);
      $("checkAll").querySelector("span").textContent = all ? "Uncheck all" : "Check all";
    };
    boxes().forEach((c) => c.addEventListener("change", syncAll));
    if ($("checkAll")) $("checkAll").onclick = () => { const to = !boxes().every((c) => c.checked); boxes().forEach((c) => (c.checked = to)); syncAll(); };
    syncAll();
    $("saveSched").onclick = () => save("Updated schedule", "Changes saved.");
    $("archiveBtn").onclick = () => setArchived(r.ref, true);
    if ($("goOn")) $("goOn").onclick = markOngoing;
    if ($("backPending")) $("backPending").onclick = backToPending;
    if ($("release")) $("release").onclick = goRelease;
  }

  function renderArchivedDetail(r) {
    $("detail").innerHTML = `
      <div class="d-head"><h2>${esc(r.ref)}</h2><div class="d-badges">${S.statusPill(r.status)}</div></div>
      <p class="d-sub">${esc(r.office)} · ${esc(S.typeLabel(r.type))} · Received ${esc(S.dateShort(r.received))}</p>
      ${r.desc ? `<p class="d-desc">${esc(r.desc)}</p>` : ""}
      <p class="hint">Archived on ${esc(S.when(r.archived))}. It stays in the system and on the public board as usual; only your review queue is tidier.</p>
      <div class="btn-row">
        ${r.status === "Complete" ? `<a class="btn btn-outline" href="${route("released")}?ref=${encodeURIComponent(r.ref)}">View release</a>` : ""}
        <button type="button" class="btn btn-primary" id="restoreBtn">${icon("arrow-path")}Restore to queue</button>
      </div>`;
    $("restoreBtn").onclick = () => setArchived(r.ref, false);
  }

  async function setArchived(ref, on) {
    const r = allReqs().find((x) => x.ref === ref);
    if (on) {
      const ok = await confirm({
        title: `Archive ${ref}?`,
        message: WHO === "Admin"
          ? `It is ${r ? r.status : "open"}. Archiving removes it from your own queue and board only. The request and other people's lists are not changed, and you can restore it any time.`
          : `It is ${r ? r.status : "open"}. Archiving removes it from your review queue and from the Staff member's active list too (they will see it as archived). The request itself and the public board are not changed, and either of you can restore it any time.`,
        confirmText: "Archive", tone: "warn", iconName: "archive-box",
      });
      if (!ok) return;
    }
    const out = await S.archive(ref, on);
    if (!out.ok) return toast("error", on ? "Couldn't archive" : "Couldn't restore", out.error);
    sel = null;
    if (!on) view = "active";
    render();
    toast("success", on ? "Archived" : "Restored", on ? `${ref} moved to the Archived tab.` : `${ref} is back in your review queue.`);
  }

  // ---------------- actions ----------------
  // ref -> [true/false x 4]. Also kept in this tab's session storage, so even a reload does not clear the ticks.
  const checkState = (() => {
    let o = {};
    try { o = JSON.parse(sessionStorage.getItem("reqsched.checks") || "{}") || {}; } catch (e) { o = {}; }
    return new Proxy(o, {
      set(t, k, v) { t[k] = v; try { sessionStorage.setItem("reqsched.checks", JSON.stringify(t)); } catch (e) { /* ignore */ } return true; },
      deleteProperty(t, k) { delete t[k]; try { sessionStorage.setItem("reqsched.checks", JSON.stringify(t)); } catch (e) { /* ignore */ } return true; },
    });
  })();
  const collect = () => ({
    checks: [...document.querySelectorAll("[data-check]")].map((c) => c.checked),
    message: $("msg").value.trim(), notify: $("notify").checked,
    priorityMode: mode,
  });
  function write(v, fn, ref) {
    ref = ref || sel;
    const data = S.load(), r = data.requests.find((x) => x.ref === ref);
    const modeChanged = (r.priorityMode || "auto") !== v.priorityMode;
    Object.assign(r, v);
    if (!r.timeline) r.timeline = [];
    if (modeChanged) S.log(data, WHO, ROLE, "Priority set to " + S.level(r), ref);
    fn(data, r);
    S.save(data);
    return r;
  }
  const enc = encodeURIComponent;
  async function save(action, okText) {
    const v = collect(), ref = sel;
    const out = await S.remote("POST", `/api/requests/${enc(ref)}/review`, v, "The schedule couldn't be saved.");
    if (!out.ok) return toast("error", "Couldn't save the schedule", out.error);
    write(v, (d) => S.log(d, WHO, ROLE, action, ref), ref);
    render();
    toast("success", okText);
  }
  // Clicked On-going by mistake: put the request back to Pending (not possible once it is released)
  async function backToPending() {
    const ref = sel;
    const ok = await confirm({
      title: `Move ${ref} back to Pending?`,
      message: "Use this if On-going was clicked by mistake. The review checklist starts again and the public board shows it as Pending.",
      confirmText: "Back to Pending", tone: "warn", iconName: "arrow-left",
    });
    if (!ok) return;
    const out = await S.remote("POST", `/api/requests/${enc(ref)}/pending`, undefined, "The status couldn't be changed back.");
    if (!out.ok) return toast("error", "Couldn't move it back", out.error);
    const now = Date.now();
    write({}, (d, r) => {
      r.status = "Pending";
      r.timeline.push({ t: now, text: "Moved back to Pending by " + WHO });
      S.log(d, WHO, ROLE, "Status set back to Pending", ref);
    }, ref);
    delete checkState[ref];
    render();
    toast("success", "Moved back to Pending", `${ref} is Pending again.`);
  }
  async function markOngoing() {
    const v = collect(), ref = sel;
    if (!v.checks.every(Boolean)) return toast("warning", "Finish the review checklist", "Tick every item before marking it On-going.");
    const out = await S.remote("POST", `/api/requests/${enc(ref)}/ongoing`, v, "The status couldn't be updated.");
    if (!out.ok) return toast("error", "Couldn't set On-going", out.error);
    const now = Date.now();
    write(v, (d, r) => {
      r.status = "On-going";
      r.timeline.push({ t: now, text: "Reviewed and scheduled by " + WHO }, { t: now + 1, text: "Status set to On-going" });
      S.log(d, WHO, ROLE, "Status set to On-going", ref);
    }, ref);
    delete checkState[ref];
    render();
    toast("success", "Status updated to On-going", v.notify ? "The requesting office was notified." : "");
  }
  async function goRelease() {
    const v = collect(), ref = sel;
    if (!v.checks.every(Boolean)) return toast("warning", "Finish the review checklist", "Tick every item before releasing the data.");
    const out = await S.remote("POST", `/api/requests/${enc(ref)}/review`, v, "The schedule couldn't be saved.");
    if (!out.ok) return toast("error", "Couldn't continue", out.error);
    write(v, (d) => S.log(d, WHO, ROLE, "Updated schedule", ref), ref);
    location.href = route("release") + "?ref=" + enc(ref);
  }

  // ---------------- start ----------------
  function render() { renderQueue(); renderDetail(); }
  // ---------------- search + status report ----------------
  $("qSearch").addEventListener("input", (e) => {
    term = e.target.value.trim().toLowerCase();
    const before = sel;
    renderQueue();
    if (sel !== before) renderDetail();
  });
  $("reportBtn").addEventListener("click", () => REQReport.open(() => term));

  $("queue").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ref]");
    if (!b) return;
    sel = b.dataset.ref;
    history.replaceState(null, "", "?ref=" + encodeURIComponent(sel));
    render();
  });
  document.querySelector(".tabs").addEventListener("click", (e) => {
    const t = e.target.closest("[data-view]");
    if (!t || t.dataset.view === view) return;
    view = t.dataset.view; sel = null;
    history.replaceState(null, "", location.pathname);
    render();
  });
  // pick up changes made by Staff (a request they archived or restored) without wiping what is being edited
  S.watch(() => { const before = sel; renderQueue(); if (sel !== before) renderDetail(); }, 15000);
  setInterval(() => { renderQueue(); const r = current(); if (r && view === "active") paintLeft(r); }, 30000);
  // load what is in the database first, so the queue is the same on every computer
  S.sync().then(() => {
    $("content").setAttribute("aria-busy", "false");
    render();
  });
})();
