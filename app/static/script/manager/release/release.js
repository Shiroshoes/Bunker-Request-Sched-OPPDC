// REQSched Manager: Data Release
// Check the file, tick the privacy checks, pick how it is delivered, then release.
// Data comes from shared/request-store.js. TODO: upload the file and release through the API.

(function () {
  "use strict";
  const { icon, esc, toast, route } = REQ;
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

  $("content").setAttribute("aria-busy", "false");
  const r = S.load().requests.find((x) => x.ref === ref);
  const back = `<a class="btn btn-primary" href="${route("review")}">Back to review queue</a>`;
  const stop = (msg) => { $("rel").innerHTML = `<div class="panel empty-detail">${icon("inbox")}<p>${msg}</p>${back}</div>`; };

  if (!r) return stop("That request could not be found.");
  if (r.status === "Complete") return void location.replace(route("released") + "?ref=" + encodeURIComponent(ref));
  if (r.status !== "On-going") return stop(`${esc(r.ref)} must be marked On-going before its data can be released.`);

  let file = r.file || null;
  let delivery = DEL[r.delivery] ? r.delivery : "link";
  const mb = (n) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(1) + " MB");
  const lv = S.level(r);

  $("rel").innerHTML = `
    <div class="rel-grid">
      <div class="panel">
        <div class="d-head"><h2>${esc(r.ref)}</h2>
          <div class="d-badges">${S.priorityPill(lv)}${S.statusPill("On-going")}</div></div>
        <p class="d-sub">${esc(r.office)} · ${esc(S.typeLabel(r.type))}</p>

        <div class="blk"><h3>Data to release</h3>
          <div class="file-row" id="fileRow"></div>
          <input type="file" id="fileInput" hidden />
        </div>

        <div class="blk"><h3>Privacy check</h3>
          ${PRIVACY.map((p, i) => `<label class="check"><input type="checkbox" data-priv="${i}" /><span>${esc(p)}</span></label>`).join("")}
        </div>

        <div class="blk"><h3>Delivery method</h3>
          ${Object.keys(DEL).map((k) => `<label class="dopt">
            <input type="radio" name="del" value="${k}"${k === delivery ? " checked" : ""} />
            <div><b>${DEL[k].title}</b><span>${DEL[k].note}</span></div></label>`).join("")}
        </div>

        <div class="field"><label for="msg">Message to requesting office</label>
          <input class="input" id="msg" maxlength="200" value="Your requested dataset is ready. Use it only for the stated purpose." /></div>
      </div>

      <aside class="panel sum">
        <h2>Release summary</h2>
        <dl>
          <div><dt>Requesting office</dt><dd>${esc(r.office)}</dd></div>
          <div><dt>Request type</dt><dd>${esc(S.typeLabel(r.type))}</dd></div>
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

  function paintFile() {
    $("fileRow").innerHTML = file
      ? `${icon("document-text")}<div><b>${esc(file.name)}</b><small>Prepared by Manager${file.size ? " · " + esc(file.size) : ""}</small></div>
         <button type="button" class="link-btn" id="pick">Replace file</button>`
      : `${icon("document-text")}<div><b>No file attached</b><small>Attach the data file before releasing.</small></div>
         <button type="button" class="link-btn" id="pick">Attach file</button>`;
    $("pick").onclick = () => $("fileInput").click();
    ready();
  }
  function ready() {
    const ok = file && [...document.querySelectorAll("[data-priv]")].every((c) => c.checked);
    $("doRelease").disabled = !ok;
    $("why").textContent = ok ? "" : "Attach the file and complete the privacy check to release.";
  }

  $("fileInput").onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    file = { name: f.name, size: mb(f.size) };
    e.target.value = "";
    paintFile();
    toast("success", "File attached", f.name);
  };
  document.querySelectorAll("[data-priv]").forEach((c) => (c.onchange = ready));
  document.querySelectorAll("input[name=del]").forEach((i) => (i.onchange = () => { delivery = i.value; }));

  $("doRelease").onclick = async () => {
    const ok = await REQ.confirm({
      title: "Release this data?",
      message: `${r.ref} will be sent to ${r.office} by ${DEL[delivery].short} and marked Complete. This can't be undone.`,
      confirmText: "Release data", tone: "warn", iconName: "arrow-up-tray",
    });
    if (!ok) return;

    const data = S.load(), x = data.requests.find((q) => q.ref === ref), now = Date.now();
    if (!x || x.status !== "On-going") return toast("error", "Can't release", "This request can no longer be released.");
    x.status = "Complete"; x.delivery = delivery; x.message = $("msg").value.trim();
    x.file = file; x.releasedAt = now; x.releasedBy = "Manager"; x.privacyCheck = true;
    (x.timeline = x.timeline || []).push(
      { t: now, text: "Data released by Manager via " + DEL[delivery].short },
      { t: now + 1, text: "Status set to Complete" });
    S.log(data, "Manager", "Data Release", "Released data", ref);
    S.log(data, "Manager", "Data Release", "Status set to Complete", ref);
    S.save(data);
    showDone(x);
  };

  // ---------------- "Data released" modal with the download buttons ----------------
  function showDone(x) {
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
          <div><dt>File</dt><dd>${esc(x.file ? x.file.name : "None")}</dd></div>
          <div><dt>Delivered via</dt><dd>${esc(DEL[x.delivery].title)}</dd></div>
        </dl>
        <p class="dn-label">Download the release receipt</p>
        <div class="dn-dl">
          <button type="button" class="btn btn-outline" data-dl="png">${icon("photo")}PNG picture</button>
          <button type="button" class="btn btn-outline" data-dl="csv">${icon("arrow-down-tray")}CSV file</button>
        </div>
      </div>
      <div class="dlg-foot"><button type="button" class="btn btn-primary" data-act="done">Done</button></div>`;
    document.body.appendChild(dlg);
    const go = () => { location.href = route("released") + "?ref=" + encodeURIComponent(ref); };
    dlg.addEventListener("click", (e) => {
      const dl = e.target.closest("[data-dl]");
      if (dl) return REQReceipt.download(x, dl.dataset.dl);
      if (e.target.closest("[data-act=done]")) go();
    });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); go(); }); // Esc also continues
    REQ.openDialog(dlg);
    dlg.querySelector("[data-act=done]").focus();
  }

  paintFile();
})();
