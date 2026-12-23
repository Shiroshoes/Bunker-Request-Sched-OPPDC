// REQSched Manager: Data Submitted (shown after a release)

(async function () {
  "use strict";
  const { icon, esc, route } = REQ;
  const S = REQStore;
  const $ = (id) => document.getElementById(id);

  const VIA = { link: "Secure download link (7 days)", email: "Official email", hand: "Hand-over" };
  const ref = new URLSearchParams(location.search).get("ref");
  await S.sync();
  const r = S.load().requests.find((x) => x.ref === ref);
  $("content").setAttribute("aria-busy", "false");

  if (!r || r.status !== "Complete") {
    $("done").innerHTML = `<div class="panel empty-detail">${icon("inbox")}<p>No released request was found for this reference.</p>
      <a class="btn btn-primary" href="${route("review")}">Back to review queue</a></div>`;
    return;
  }

  const tl = (r.timeline || []).toSorted((a, b) => a.t - b.t);
  const at = r.releasedAt || (tl.length ? tl[tl.length - 1].t : Date.now());

  $("done").innerHTML = `
    <div class="panel">
      <div class="done-top">
        <span class="ok-ico">${icon("check-circle")}</span>
        <h2>Data released</h2>
        <p>${esc(r.ref)} is Complete. The requesting office was notified and the request left the monitoring board.</p>
      </div>
      <div class="done-grid">
        <div class="panel">
          <h2>Release details</h2>
          <dl class="kv">
            <div><dt>Requesting office</dt><dd>${esc(r.office)}</dd></div>
            <div><dt>Request type</dt><dd>${esc(S.typeLabel(r.type))}</dd></div>
            <div><dt>${S.files(r).length > 1 ? "Files" : "File"}</dt><dd>${esc(S.files(r).length ? S.files(r).map((f) => f.name).join(", ") : "None")}</dd></div>
            <div><dt>Delivered via</dt><dd>${esc(r.delivery === "email" && r.officialEmail ? `${VIA.email} (${r.officialEmail})` : (VIA[r.delivery] || VIA.link))}</dd></div>
            <div><dt>Released by</dt><dd>${esc(r.releasedBy || "Manager")}</dd></div>
            <div><dt>Released at</dt><dd>${esc(S.when(at))}</dd></div>
            <div><dt>Status</dt><dd>${S.statusPill(r.status)}</dd></div>
          </dl>
        </div>
        <div class="panel">
          <h2>Request timeline</h2>
          <ul class="tl">${tl.map((e, i) => `<li class="${i === tl.length - 1 ? "last" : ""}">
            <div>${esc(e.text)}<small>${esc(S.when(e.t))}</small></div></li>`).join("")}</ul>
        </div>
      </div>
      ${r.delivery === "link" ? `<div class="panel" id="linksPanel"><h2>Secure download link</h2>${S.linksBlock(r)}</div>` : ""}
      <div class="done-actions">
        <a class="btn btn-primary" href="${route("review")}">Back to review queue</a>
        <button type="button" class="btn btn-outline" data-dl="png">${icon("photo")}Download PNG</button>
        <button type="button" class="btn btn-outline" data-dl="csv">${icon("arrow-down-tray")}Download CSV</button>
        <button type="button" class="btn btn-outline" id="archBtn">${icon("archive-box")}${r.archived ? "Restore from archive" : "Archive"}</button>
        ${REQ.currentRole() === "manager" ? `<a class="btn btn-outline" href="${route("audit")}">Open audit log</a>` : ""}
      </div>
    </div>`;
  S.bindLinks($("done"), r);
  $("done").addEventListener("click", (e) => {
    const dl = e.target.closest("[data-dl]");
    if (dl) REQReceipt.download(r, dl.dataset.dl);
    if (e.target.closest("#archBtn")) toggleArchive();
  });
  async function toggleArchive() {
    const on = !r.archived;
    const out = await S.archive(r.ref, on);
    if (!out.ok) return REQ.toast("error", on ? "Couldn't archive" : "Couldn't restore", out.error);
    r.archived = on ? Date.now() : 0;
    $("archBtn").lastChild.textContent = on ? "Restore from archive" : "Archive";
    REQ.toast("success", on ? "Archived" : "Restored", on ? `${r.ref} is in your Archived list.` : `${r.ref} is restored.`);
  }
})();
