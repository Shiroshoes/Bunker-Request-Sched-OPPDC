// REQSched: status report export (Manager review page and every dashboard).
// A record of where each request stands. The audit log is separate (who did what).
const REQReport = (function () {
  "use strict";
  const { icon, esc, toast } = REQ;
  const S = REQStore;
  const hit = (r, term) => !term || [r.ref, r.office, S.typeLabel(r.type), r.status].some((v) => String(v || "").toLowerCase().includes(term));

  // ---------------- status report export (different from the audit log) ----------------
  // The audit log says who did what. This report says where every request stands right now.
  const STATUS_OPTS = [["all", "All statuses"], ["Pending", "Pending"], ["On-going", "On-going"], ["Complete", "Completed"]];
  const PERIODS = [["all", "All time"], ["30", "Received in the last 30 days"], ["month", "Received this month"], ["custom", "Pick dates"]];
  const VIA = { link: "Download", email: "Email", hand: "On hand" };
  const rep = { status: "all", period: "all", from: "", to: "", archived: true, format: "csv" };

  function repRows(term) {
    const now = new Date(), d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    let a = -Infinity, b = Infinity;
    if (rep.period === "30") a = d0 - 29 * 864e5;
    else if (rep.period === "month") a = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    else if (rep.period === "custom") {
      if (rep.from) a = new Date(rep.from + "T00:00").getTime();
      if (rep.to) b = new Date(rep.to + "T00:00").getTime() + 864e5;
    }
    return S.load().requests.filter((r) =>
      (rep.status === "all" || r.status === rep.status) &&
      (rep.archived || !r.archived) &&
      r.received >= a && r.received < b &&
      hit(r, term)
    ).sort((x, y) => x.deadline - y.deadline);
  }
  const REP_HEAD = ["Reference no.", "Requesting office", "Request type", "Status", "Priority", "Received", "Deadline", "Released via", "Released on", "Archived"];
  const repLine = (r) => [
    r.ref, r.office, S.typeLabel(r.type), r.status === "Complete" ? "Completed" : r.status,
    r.status === "Complete" ? "" : S.level(r),
    S.when(r.received), S.when(r.deadline),
    r.status === "Complete" ? (VIA[r.delivery] || "Not recorded") : "",
    r.releasedAt ? S.when(r.releasedAt) : "",
    r.archived ? "Yes, " + S.dateShort(r.archived) : "No",
  ];

  function printReport(rows) {
    const w = window.open("", "_blank");
    if (!w) return toast("error", "Pop-up blocked", "Allow pop-ups to print the report, or choose CSV instead.");
    const cnt = (s) => rows.filter((r) => r.status === s).length;
    w.document.write(`<!doctype html><title>REQSched status report</title>
      <style>body{font:12px/1.4 Inter,Arial,sans-serif;color:#0b2a5b;margin:24px}h1{font-size:18px;margin:0}p{margin:4px 0 14px;color:#5a6682}
      table{border-collapse:collapse;width:100%}th,td{border:1px solid #d5dcea;padding:5px 7px;text-align:left;vertical-align:top}th{background:#eef3fd}
      @media print{@page{size:landscape;margin:12mm}}</style>
      <h1>Request status report</h1>
      <p>Generated ${esc(S.when(Date.now()))} · ${rows.length} request${rows.length === 1 ? "" : "s"} · Pending ${cnt("Pending")}, On-going ${cnt("On-going")}, Completed ${cnt("Complete")}</p>
      <table><thead><tr>${REP_HEAD.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${repLine(r).map((c) => `<td>${esc(String(c))}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 250);
  }

  function openReport(getTerm) {
    const term = (getTerm ? getTerm() : "") || "";
    const dlg = document.createElement("dialog");
    dlg.className = "dlg rep-dlg"; dlg.setAttribute("aria-labelledby", "repT");
    const opts = (list, cur) => list.map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${esc(l)}</option>`).join("");
    dlg.innerHTML = `
      <form method="dialog" class="rep-form">
        <h2 id="repT">Export status report</h2>
        <p class="rep-lead">A record of where each request stands. This is separate from the audit log, which records who did what.</p>
        <label class="rep-f"><span>Status</span><select data-k="status">${opts(STATUS_OPTS, rep.status)}</select></label>
        <label class="rep-f"><span>Received</span><select data-k="period">${opts(PERIODS, rep.period)}</select></label>
        <div class="rep-dates" id="repDates" hidden>
          <label class="rep-f"><span>From</span><input type="date" data-k="from" value="${rep.from}" /></label>
          <label class="rep-f"><span>To</span><input type="date" data-k="to" value="${rep.to}" /></label>
        </div>
        <label class="rep-check"><input type="checkbox" data-k="archived"${rep.archived ? " checked" : ""} /><span>Include archived requests</span></label>
        <label class="rep-f"><span>Format</span><select data-k="format">${opts([["csv", "CSV (opens in Excel)"], ["print", "Print or save as PDF"]], rep.format)}</select></label>
        ${term ? `<p class="rep-note">Your search “${esc(term)}” is applied to the report.</p>` : ""}
        <p class="rep-count" id="repCount" aria-live="polite"></p>
        <div class="rep-actions">
          <button type="button" class="btn btn-outline" data-x="cancel">Cancel</button>
          <button type="button" class="btn btn-primary" data-x="go">${icon("arrow-down-tray")}Export</button>
        </div>
      </form>`;
    document.body.appendChild(dlg);
    const paint = () => {
      dlg.querySelector("#repDates").hidden = rep.period !== "custom";
      const n = repRows(term).length;
      dlg.querySelector("#repCount").textContent = `${n} request${n === 1 ? "" : "s"} will be included.`;
    };
    const read = (e) => {
      const k = e.target.dataset.k; if (!k) return;
      rep[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
      paint();
    };
    dlg.addEventListener("change", read); dlg.addEventListener("input", read);
    const close = () => { REQ.closeDialog(dlg); };
    dlg.addEventListener("close", () => dlg.remove());
    dlg.addEventListener("click", (e) => {
      const x = e.target.closest("[data-x]"); if (!x) return;
      if (x.dataset.x === "cancel") return close();
      const rows = repRows(term);
      if (!rows.length) return toast("info", "Nothing to export", "No requests match these options.");
      close();
      if (rep.format === "print") return printReport(rows);
      REQ.exportCSV("status-report", REP_HEAD, rows.map(repLine));
    });
    paint();
    REQ.openDialog(dlg);
  }

  return { open: openReport };
})();
