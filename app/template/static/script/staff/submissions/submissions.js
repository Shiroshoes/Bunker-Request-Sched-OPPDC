// REQSched Staff: My Submissions (the list of requests Staff recorded)
// Data comes from shared/request-store.js. TODO: load/save through the API.

(function () {
  "use strict";
  const { icon, esc, wait, toast, openDialog, closeDialog, route } = REQ;
  const S = REQStore;

  const PAGE_SIZE = 10;
  const SKELETON_MS = 600;

  const $ = (id) => document.getElementById(id);
  const statsEl = $("stats"), rowsEl = $("rows"), pagerEl = $("pager");
  const filters = { q: "", status: "" };
  let page = 1;
  let flashRef = new URLSearchParams(location.search).get("new");

  $("newBtn").href = route("receive");

  const all = () => S.load().requests;
  const visible = () =>
    all()
      .filter((r) =>
        (!filters.status || r.status === filters.status) &&
        (!filters.q || r.ref.toLowerCase().includes(filters.q) || r.office.toLowerCase().includes(filters.q)))
      .sort((a, b) => b.received - a.received);

  function renderSkeleton() {
    statsEl.innerHTML = [0, 1, 2, 3].map(() =>
      `<div class="stat-card" aria-hidden="true"><span class="sk card-label"></span><span class="sk card-num"></span></div>`).join("");
    rowsEl.innerHTML = Array.from({ length: 7 }).map(() =>
      `<tr aria-hidden="true">${[1, 2, 3, 4, 5, 6].map((n) => `<td><span class="sk w${n}"></span></td>`).join("")}</tr>`).join("");
    pagerEl.innerHTML = "";
  }

  function renderStats() {
    const list = all();
    const n = (s) => list.filter((r) => r.status === s).length;
    statsEl.innerHTML = [
      ["All submissions", list.length], ["Pending", n("Pending")], ["On-going", n("On-going")], ["Complete", n("Complete")],
    ].map(([label, v]) => `<div class="stat-card"><span>${label}</span><strong>${v}</strong></div>`).join("");
  }

  function pageNumbers(total, cur) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const keep = [...new Set([1, total, cur - 1, cur, cur + 1].filter((n) => n >= 1 && n <= total))].sort((a, b) => a - b);
    const out = [];
    keep.forEach((n, i) => { if (i && n - keep[i - 1] > 1) out.push("…"); out.push(n); });
    return out;
  }

  function renderPager(total, pages) {
    if (!total) { pagerEl.innerHTML = ""; return; }
    const from = (page - 1) * PAGE_SIZE + 1, to = Math.min(page * PAGE_SIZE, total);
    pagerEl.innerHTML = `
      <span class="pager-info">Showing ${from}–${to} of ${total} submission${total === 1 ? "" : "s"}</span>
      <nav aria-label="Pagination">
        <button type="button" class="pg" data-page="prev"${page <= 1 ? " disabled" : ""}>${icon("chevron-left")}Prev</button>
        ${pageNumbers(pages, page).map((n) => n === "…" ? '<span class="pg-gap" aria-hidden="true">…</span>'
          : `<button type="button" class="pg${n === page ? " current" : ""}" data-page="${n}"${n === page ? ' aria-current="page"' : ""} aria-label="Page ${n}">${n}</button>`).join("")}
        <button type="button" class="pg" data-page="next"${page >= pages ? " disabled" : ""}>Next${icon("chevron-right")}</button>
      </nav>`;
  }

  function render() {
    renderStats();
    const list = visible();
    $("resetBtn").disabled = !(filters.q || filters.status);
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));

    // jump to the page that holds the request that was just recorded
    if (flashRef) {
      const i = list.findIndex((r) => r.ref === flashRef);
      if (i >= 0) page = Math.floor(i / PAGE_SIZE) + 1;
    }
    page = Math.min(Math.max(page, 1), pages);

    if (!list.length) {
      rowsEl.innerHTML = `
        <tr><td colspan="6" class="empty">
          ${icon("inbox")}
          ${all().length ? "No submissions match your search or filter." : "You haven't recorded any request yet."}
          ${filters.q || filters.status ? '<br /><button type="button" id="clearFilters">Clear filters</button>' : ""}
        </td></tr>`;
      renderPager(0, 1);
      return;
    }

    rowsEl.innerHTML = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => `
      <tr class="row${r.ref === flashRef ? " flash" : ""}">
        <td class="ref">${esc(r.ref)}</td>
        <td>${esc(r.office)}${r.contact ? `<span class="sub">${esc(r.contact)}</span>` : ""}</td>
        <td>${esc(S.typeLabel(r.type))}</td>
        <td>${S.statusPill(r.status)}</td>
        <td class="when">${esc(S.dateShort(r.received))}</td>
        <td class="actions">
          ${r.status === "Complete"
            ? `<button type="button" class="link-btn" disabled title="Released requests can't be edited">${icon("lock-closed")}Locked</button>`
            : `<button type="button" class="link-btn" data-edit="${esc(r.ref)}">${icon("pencil-square")}Edit</button>`}
        </td>
      </tr>`).join("");
    renderPager(list.length, pages);
    flashRef = null;
  }

  // ---------------- edit dialog ----------------
  let dlg;
  function openEdit(ref) {
    const r = all().find((x) => x.ref === ref);
    if (!r) return;
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "dlg dlg-edit";
      document.body.appendChild(dlg);
      dlg.addEventListener("close", REQ.lockScroll);
    }
    dlg.setAttribute("aria-label", "Edit request");
    dlg.innerHTML = `
      <form novalidate>
        <div class="dlg-head">
          <div><h3>Edit ${esc(r.ref)}</h3><p class="dlg-sub">${esc(S.typeLabel(r.type))} · ${esc(r.status)}</p></div>
          <button type="button" class="dlg-x" data-close aria-label="Close">${icon("x-mark")}</button>
        </div>
        <div class="dlg-body">
          <div class="field"><label for="eOffice">Requesting office *</label>
            <input class="input" id="eOffice" maxlength="120" value="${esc(r.office)}" />
            <span class="field-error" id="eOfficeErr" hidden></span></div>
          <div class="field"><label for="eContact">Contact person <span class="opt" style="font-weight:500;color:var(--muted)">(optional)</span></label>
            <input class="input" id="eContact" maxlength="80" value="${esc(r.contact || "")}" /></div>
          <div class="field"><label for="eDesc">Request description</label>
            <textarea class="input" id="eDesc" maxlength="500">${esc(r.desc || "")}</textarea></div>
          <div class="row-2">
            <div class="field"><label for="eDate">Deadline (date) *</label>
              <input class="input" type="date" id="eDate" value="${S.ymd(r.deadline)}" />
              <span class="field-error" id="eDateErr" hidden></span></div>
            <div class="field"><label for="eTime">Deadline (time)</label>
              <input class="input" type="time" id="eTime" value="${S.hm(r.deadline)}" /></div>
          </div>
        </div>
        <div class="dlg-foot">
          <button type="button" class="btn btn-outline" data-close>Cancel</button>
          <button type="submit" class="btn btn-primary">Save changes</button>
        </div>
      </form>`;

    const form = dlg.querySelector("form");
    const bad = (id, msg) => { const e = $(id + "Err"); e.textContent = msg; e.hidden = !msg; $(id).classList.toggle("invalid", !!msg); };
    dlg.onclick = (e) => { if (e.target === dlg || e.target.closest("[data-close]")) closeDialog(dlg); };

    form.onsubmit = (e) => {
      e.preventDefault();
      const office = $("eOffice").value.trim();
      const date = $("eDate").value;
      bad("eOffice", office ? "" : "Please enter the requesting office.");
      bad("eDate", date ? "" : "Please choose a deadline date.");
      if (!office || !date) return;

      const data = S.load();
      const x = data.requests.find((q) => q.ref === ref);
      const dl = S.parseDT(date, $("eTime").value);
      const changed = x.office !== office || (x.contact || "") !== $("eContact").value.trim() ||
        (x.desc || "") !== $("eDesc").value.trim() || x.deadline !== dl;
      if (!changed) { closeDialog(dlg); toast("info", "Nothing to save", "You didn't change anything."); return; }

      x.office = office; x.contact = $("eContact").value.trim(); x.desc = $("eDesc").value.trim(); x.deadline = dl;
      S.log(data, "Staff", "Receiving", "Edited request details", ref);
      S.save(data);
      closeDialog(dlg);
      flashRef = ref;
      render();
      toast("success", "Changes saved", `${ref} was updated.`);
    };
    openDialog(dlg);
    $("eOffice").focus();
  }

  // ---------------- events ----------------
  function resetFilters() {
    filters.q = ""; filters.status = ""; $("search").value = ""; $("statusFilter").value = ""; page = 1; render();
  }
  $("resetBtn").addEventListener("click", resetFilters);
  $("csvBtn").addEventListener("click", () => {
    REQ.exportCSV("submissions",
      ["Reference no.", "Requesting office", "Contact person", "Type", "Status", "Date recorded", "Deadline"],
      visible().map((r) => [r.ref, r.office, r.contact || "", S.typeLabel(r.type), r.status, S.dateShort(r.received), S.when(r.deadline)]));
  });
  $("search").addEventListener("input", (e) => { filters.q = e.target.value.trim().toLowerCase(); page = 1; render(); });
  $("statusFilter").addEventListener("change", (e) => { filters.status = e.target.value; page = 1; render(); });
  rowsEl.addEventListener("click", (e) => {
    const edit = e.target.closest("[data-edit]");
    if (edit) return openEdit(edit.dataset.edit);
    if (e.target.closest("#clearFilters")) resetFilters();
  });
  pagerEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-page]");
    if (!b || b.disabled) return;
    const v = b.dataset.page;
    page = v === "prev" ? page - 1 : v === "next" ? page + 1 : Number(v);
    render();
  });

  (async function start() {
    renderSkeleton();
    await wait(SKELETON_MS);
    $("content").setAttribute("aria-busy", "false");
    const justAdded = flashRef;
    render();
    if (justAdded) toast("success", "Request recorded", "It was forwarded to the Manager for review.");
  })();
})();
