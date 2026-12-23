// REQSched Manager: Data Release
// Check the file(s), tick the privacy checks, pick how it is delivered, then release.
// Data comes from shared/request-store.js. TODO: upload the file(s) and release through the API.

(async function () {
  "use strict";
  const { icon, esc, toast, route, openDialog, closeDialog } = REQ;
  const S = REQStore;
  const $ = (id) => document.getElementById(id);

  const ref = new URLSearchParams(location.search).get("ref");
  const DEL = {
    link: { title: "Secure download link", note: "Expires after 7 days. Download is recorded.", short: "secure download link" },
    email: { title: "Official email", note: "Sent to the requesting office's official address.", short: "official email" },
    hand: { title: "Hand-over", note: "Picked up on-site with a signed acknowledgment.", short: "hand-over" },
  };
  const PRIVACY = [
    "Personal information is removed or approved for release",
    "Only the requested fields are included",
    "Recipient is the authorized focal person of the requesting office",
  ];
  const GMAIL_RE = /^[^\s@]+@gmail\.com$/i;

  const WHO = REQ.currentRole() === "admin" ? "Admin" : "Manager";
  await S.sync(); // what the database holds now
  $("content").setAttribute("aria-busy", "false");
  const r = S.load().requests.find((x) => x.ref === ref);
  const back = `<a class="btn btn-primary" href="${route("review")}">Back to review queue</a>`;
  const stop = (msg) => { $("rel").innerHTML = `<div class="panel empty-detail">${icon("inbox")}<p>${msg}</p>${back}</div>`; };

  if (!r) return stop("That request could not be found.");
  if (r.status === "Complete") return void location.replace(route("released") + "?ref=" + encodeURIComponent(ref));
  if (r.status !== "On-going") return stop(`${esc(r.ref)} must be marked On-going before its data can be released.`);

  // existing files already on the request (e.g. from sample data), given
  // fake ids so REQAttach can track which of them the manager removes
  const existingDocs = S.files(r).map((f, i) => ({ id: i, name: f.name, size: f.size }));
  let delivery = DEL[r.delivery] ? r.delivery : "link";
  let officialEmail = r.officialEmail || "";
  const mb = (n) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(1) + " MB");
  const lv = S.level(r);

  $("rel").innerHTML = `
    <div class="rel-grid">
      <div class="panel">
        <div class="d-head"><h2>${esc(r.ref)}</h2>
          <div class="d-badges">${S.priorityPill(lv)}${S.statusPill("On-going")}</div></div>
        <p class="d-sub">${esc(r.office)} · ${esc(S.typeLabel(r.type))}</p>

        <div class="blk"><h3>Data to release</h3>
          <div id="fileBox"></div>
        </div>

        <div class="blk"><div class="blk-head"><h3>Privacy check</h3>
          <button type="button" class="link-btn" id="privCheckAll" aria-pressed="false">${icon("check-circle")}<span>Check all</span></button></div>
          ${PRIVACY.map((p, i) => `<label class="check"><input type="checkbox" data-priv="${i}" autocomplete="off" /><span>${esc(p)}</span></label>`).join("")}
        </div>

        <div class="blk"><h3>Delivery method</h3>
          ${Object.keys(DEL).map((k) => `<label class="dopt">
            <input type="radio" name="del" value="${k}"${k === delivery ? " checked" : ""} />
            <div><b>${DEL[k].title}</b><span>${DEL[k].note}</span>
            ${k === "email" ? `<div class="email-row" id="emailRow" hidden>
                <span id="emailVal"></span>
                <button type="button" class="link-btn" id="emailEdit">Add Gmail account</button>
              </div>` : ""}
            </div></label>`).join("")}
        </div>

        <div class="field"><label for="msg">Message to requesting office</label>
          <input class="input" id="msg" maxlength="200" value="Your requested dataset is ready. Use it only for the stated purpose." /></div>
      </div>

      <aside class="panel sum">
        <h2>Release summary</h2>
        <dl>
          <div><dt>Requesting office</dt><dd>${esc(r.office)}</dd></div>
          <div><dt>Request type</dt><dd>${esc(S.typeLabel(r.type))}</dd></div>
          <div><dt>Date proposed</dt><dd>${esc(S.dateShort(S.parseDT(r.proposalDate || S.ymd(r.received))))}</dd></div>
          <div><dt>Deadline</dt><dd>${esc(S.when(r.deadline))}</dd></div>
          <div><dt>Remaining time</dt><dd class="${lv === "Urgent" ? "red" : ""}">${S.fmtLeft(S.left(r))}</dd></div>
        </dl>
        <div class="next-list"><b>When you release the data</b>
          <ul><li>Status is set to Complete</li><li>The requesting office is notified</li>
          <li>The request leaves the monitoring board</li><li>The release is saved in the audit log</li></ul></div>
        <div class="stack">
          <button type="button" class="btn btn-primary" id="doRelease" disabled>Release data &amp; mark Complete</button>
          <a class="btn btn-outline" href="${route("review")}?ref=${encodeURIComponent(r.ref)}">Back</a>
        </div>
        <p class="hint" id="why"></p>
      </aside>
    </div>`;

  // ---------------- file(s) to release (supports more than one, e.g. a multi-page scan) ----------------
  const pick = REQAttach.mount($("fileBox"), { existing: existingDocs });

  // ---------------- privacy check ----------------
  const privBoxes = () => [...document.querySelectorAll("[data-priv]")];
  function syncPriv() {
    const all = privBoxes().every((c) => c.checked);
    $("privCheckAll").setAttribute("aria-pressed", all);
    $("privCheckAll").querySelector("span").textContent = all ? "Uncheck all" : "Check all";
  }
  privBoxes().forEach((c) => c.addEventListener("change", () => { syncPriv(); ready(); }));
  $("privCheckAll").onclick = () => {
    const to = !privBoxes().every((c) => c.checked);
    privBoxes().forEach((c) => (c.checked = to));
    syncPriv(); ready();
  };
  syncPriv();

  // ---------------- delivery method + official email ----------------
  function paintEmailRow() {
    const row = $("emailRow"); if (!row) return;
    row.hidden = delivery !== "email";
    $("emailVal").textContent = officialEmail || "No Gmail account added yet.";
    $("emailEdit").textContent = officialEmail ? "Change Gmail account" : "Add Gmail account";
  }
  document.querySelectorAll("input[name=del]").forEach((i) => (i.onchange = () => {
    delivery = i.value;
    paintEmailRow();
    if (delivery === "email" && !officialEmail) askEmail();
    ready();
  }));
  $("emailEdit").onclick = askEmail;
  paintEmailRow();

  let emailDlg;
  function askEmail() {
    if (!emailDlg) {
      emailDlg = document.createElement("dialog");
      emailDlg.className = "dlg dlg-more";
      emailDlg.setAttribute("aria-label", "Add Gmail account");
      document.body.appendChild(emailDlg);
      emailDlg.addEventListener("close", REQ.lockScroll);
    }
    emailDlg.innerHTML = `
      <form novalidate>
        <div class="dlg-head">
          <div><h3>Official email delivery</h3><p class="dlg-sub">Enter the Gmail account to send ${esc(r.ref)}'s data to.</p></div>
          <button type="button" class="dlg-x" data-close aria-label="Close">${icon("x-mark")}</button>
        </div>
        <div class="dlg-body">
          <div class="field"><label for="gmailInput">Gmail account</label>
            <input class="input" id="gmailInput" type="email" placeholder="name@gmail.com" value="${esc(officialEmail)}" />
            <span class="field-error" id="gmailErr" hidden>Enter a valid Gmail account (name@gmail.com).</span></div>
        </div>
        <div class="dlg-foot">
          <button type="button" class="btn btn-outline" data-close>Cancel</button>
          <button type="submit" class="btn btn-primary">Save account</button>
        </div>
      </form>`;
    emailDlg.onclick = (e) => { if (e.target === emailDlg || e.target.closest("[data-close]")) closeDialog(emailDlg); };
    emailDlg.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const v = $("gmailInput").value.trim();
      const ok = GMAIL_RE.test(v);
      $("gmailErr").hidden = ok;
      $("gmailInput").classList.toggle("invalid", !ok);
      if (!ok) return;
      officialEmail = v;
      paintEmailRow();
      ready();
      closeDialog(emailDlg);
    };
    openDialog(emailDlg);
    emailDlg.querySelector("#gmailInput").focus();
  }

  // ---------------- enable the Release button ----------------
  function ready() {
    const hasFile = pick.count() > 0;
    const hasPrivacy = privBoxes().every((c) => c.checked);
    const hasEmail = delivery !== "email" || !!officialEmail;
    $("doRelease").disabled = !(hasFile && hasPrivacy && hasEmail);
    $("why").textContent = !hasFile
      ? "Attach at least one file and complete the privacy check to release."
      : !hasPrivacy
        ? "Complete the privacy check to release."
        : !hasEmail
          ? "Add a Gmail account for the official email delivery before releasing."
          : "";
  }
  ready();

  // the button follows links being added or removed too
  $("fileBox").addEventListener("attachchange", ready);
  $("fileBox").addEventListener("click", () => setTimeout(ready, 0));
  $("fileBox").addEventListener("change", () => setTimeout(ready, 0));
  $("fileBox").addEventListener("drop", () => setTimeout(ready, 0));

  $("doRelease").onclick = async () => {
    const ok = await REQ.confirm({
      title: "Release this data?",
      message: `${r.ref} will be sent to ${r.office} by ${DEL[delivery].short}${delivery === "email" ? " (" + officialEmail + ")" : ""} and marked Complete. This can't be undone.`,
      confirmText: "Release data", tone: "warn", iconName: "arrow-up-tray",
    });
    if (!ok) return;

    const data = S.load(), x = data.requests.find((q) => q.ref === ref), now = Date.now();
    if (!x || x.status !== "On-going") return toast("error", "Can't release", "This request can no longer be released.");

    // the existing docs still kept (not removed by the manager) + the new ones just picked
    const remainingExisting = existingDocs.filter((f) => !pick.removed().includes(f.id));
    const newFiles = pick.files(); // File[]

    // send the file(s) and the release to the server (it checks the file(s) and the privacy boxes again)
    const msg = $("msg").value.trim();
    const btn = $("doRelease");
    btn.disabled = true; btn.textContent = "Releasing...";
    // always tell the server (it is what marks the request Complete for everyone)
    const fd = new FormData();
    const newLinks = pick.links();
    newFiles.forEach((f) => fd.append("file[]", f, f.name));
    newLinks.forEach((u) => fd.append("links[]", u));
    fd.append("delivery", delivery);
    fd.append("message", msg);
    if (delivery === "email") fd.append("official_email", officialEmail);
    fd.append("privacy", JSON.stringify(privBoxes().map((c) => c.checked)));
    const out = await S.remote("POST", `/api/requests/${encodeURIComponent(ref)}/release`, fd, "The release couldn't be completed.");
    if (!out.ok) {
      btn.disabled = false; btn.textContent = "Release data & mark Complete";
      return toast("error", "Couldn't release", out.error);
    }
    x.status = "Complete"; x.delivery = delivery; x.message = msg;
    x.files = remainingExisting.map((f) => ({ name: f.name, size: f.size }))
      .concat(newFiles.map((f) => ({ name: f.name, size: mb(f.size) })),
        newLinks.map((u) => ({ name: "Google Drive link", size: "Google Drive", link: u })));
    delete x.file; // superseded by x.files, which can hold more than one
    if (delivery === "email") x.officialEmail = officialEmail; else delete x.officialEmail;
    x.releasedAt = now; x.releasedBy = WHO; x.privacyCheck = true;
    (x.timeline = x.timeline || []).push(
      { t: now, text: "Data released by " + WHO + " via " + DEL[delivery].short },
      { t: now + 1, text: "Status set to Complete" });
    S.log(data, WHO, "Data Release", "Released data", ref);
    S.log(data, WHO, "Data Release", "Status set to Complete", ref);
    S.save(data);
    // load what the database now holds (status Complete, the files and the secure download links),
    // so the review queue, the dashboards and the public board all agree
    await S.sync();
    showDone(S.load().requests.find((q) => q.ref === ref) || x);
  };

  // ---------------- "Data released" modal with the download buttons ----------------
  function showDone(x) {
    const fl = S.files(x);
    const dlg = document.createElement("dialog");
    dlg.className = "dlg dlg-done";
    dlg.setAttribute("aria-labelledby", "doneTitle");
    dlg.innerHTML = `
      <div class="dn-body">
        <span class="dn-ico">${icon("check-circle")}</span>
        <h3 id="doneTitle">Data released</h3>
        <p>${esc(x.ref)} is now Complete and the requesting office was notified.</p>
        <dl class="dn-list">
          <div><dt>Requesting office</dt><dd>${esc(x.office)}</dd></div>
          <div><dt>${fl.length > 1 ? "Files" : "File"}</dt><dd>${esc(fl.length ? fl.map((f) => f.name).join(", ") : "None")}</dd></div>
          <div><dt>Delivered via</dt><dd>${esc(DEL[x.delivery].title)}${x.delivery === "email" && x.officialEmail ? " (" + esc(x.officialEmail) + ")" : ""}</dd></div>
        </dl>
        ${S.linksBlock(x)}
        <p class="dn-label">Download the release receipt</p>
        <div class="dn-dl">
          <button type="button" class="btn btn-outline" data-dl="png">${icon("photo")}PNG picture</button>
          <button type="button" class="btn btn-outline" data-dl="csv">${icon("arrow-down-tray")}CSV file</button>
        </div>
      </div>
      <div class="dlg-foot"><button type="button" class="btn btn-primary" data-act="done">Done</button></div>`;
    document.body.appendChild(dlg);
    S.bindLinks(dlg, x);
    const go = () => { location.href = route("released") + "?ref=" + encodeURIComponent(ref); };
    dlg.addEventListener("click", (e) => {
      const dl = e.target.closest("[data-dl]");
      if (dl) return REQReceipt.download(x, dl.dataset.dl);
      if (e.target.closest("[data-act=done]")) { if (window.REQSound) REQSound.stop(); go(); }
    });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); if (window.REQSound) REQSound.stop(); go(); }); // Esc also continues
    REQ.openDialog(dlg);
    dlg.querySelector("[data-act=done]").focus();
    if (window.REQSound) REQSound.play("success"); // a short chime, no voice
  }
})();
