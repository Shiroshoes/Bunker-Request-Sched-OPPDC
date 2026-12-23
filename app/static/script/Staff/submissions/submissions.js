// REQSched Staff: My Submissions (the requests Staff recorded)
//
// Two lists: Active and Archived. Archiving only tidies Staff's own list; it does not
// change the request's workflow for the Manager. Edit has every field New Request has,
// including the attached documents. Changes are saved to the server and mirrored into
// the browser copy (shared/request-store.js) that the other pages still read.

(function () {
  "use strict";
  const { icon, esc, wait, toast, openDialog, closeDialog, route } = REQ;
  const S = REQStore;

  const PAGE_SIZE = 10;
  const SKELETON_MS = 600;
  const DAY = 86400000;

  const $ = (id) => document.getElementById(id);
  const statsEl = $("stats"), rowsEl = $("rows"), pagerEl = $("pager"), headEl = $("head");
  const filters = { q: "", status: "", type: "", period: "" };
  let tab = "active"; // "active" | "archived"
  let page = 1;
  let flashRef = new URLSearchParams(location.search).get("new");

  $("newBtn").href = route("receive");

  const TYPE_HINT = {
    dataset: "A set of records or figures, such as a spreadsheet or table.",
    other: "Anything else: maps, certified copies, agreements, reports.",
  };

  const all = () => S.load().requests.filter((r) => r.mine !== false); // only the ones this Staff member recorded
  const inTab = (t) => all().filter((r) => (t === "archived") === !!r.archived);
  const anyFilter = () => !!(filters.q || filters.status || filters.type || filters.period);

  function visible() {
    const since = filters.period ? Date.now() - Number(filters.period) * DAY : 0;
    return inTab(tab)
      .filter((r) =>
        (!filters.status || r.status === filters.status) &&
        (!filters.type || r.type === filters.type) &&
        (!since || r.received >= since) &&
        (!filters.q || r.ref.toLowerCase().includes(filters.q) || r.office.toLowerCase().includes(filters.q)))
      .sort((a, b) => tab === "archived" ? (b.archived - a.archived) : (b.received - a.received));
  }

  const cols = () => (tab === "archived" ? 7 : 6);

  function renderHead() {
    headEl.innerHTML = ["Reference no.", "Requesting office", "Type", "Status", "Date recorded"]
      .concat(tab === "archived" ? ["Archived on"] : [], ["Actions"]).map((h) => `<th>${h}</th>`).join("");
  }

  function renderSkeleton() {
    renderHead();
    statsEl.innerHTML = [0, 1, 2, 3].map(() =>
      `<div class="stat-card" aria-hidden="true"><span class="sk card-label"></span><span class="sk card-num"></span></div>`).join("");
    rowsEl.innerHTML = Array.from({ length: 7 }).map(() =>
      `<tr aria-hidden="true">${[1, 2, 3, 4, 5, 6].map((n) => `<td><span class="sk w${n}"></span></td>`).join("")}</tr>`).join("");
    pagerEl.replaceChildren();
  }

  function renderStats() {
    const list = inTab(tab);
    const n = (s) => list.filter((r) => r.status === s).length;
    statsEl.innerHTML = [
      [tab === "archived" ? "All archived" : "All submissions", list.length], ["Pending", n("Pending")], ["On-going", n("On-going")], ["Complete", n("Complete")],
    ].map(([label, v]) => `<div class="stat-card"><span>${label}</span><strong>${v}</strong></div>`).join("");
    $("countActive").textContent = inTab("active").length;
    $("countArchived").textContent = inTab("archived").length;
    document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  }

  function pageNumbers(total, cur) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const keep = [...new Set([1, total, cur - 1, cur, cur + 1].filter((n) => n >= 1 && n <= total))].sort((a, b) => a - b);
    const out = [];
    keep.forEach((n, i) => { if (i && n - keep[i - 1] > 1) out.push("…"); out.push(n); });
    return out;
  }

  function renderPager(total, pages) {
    if (!total) { pagerEl.replaceChildren(); return; }
    const from = (page - 1) * PAGE_SIZE + 1, to = Math.min(page * PAGE_SIZE, total);
    pagerEl.innerHTML = `
      <span class="pager-info">Showing ${from}–${to} of ${total} ${tab === "archived" ? "archived " : ""}submission${total === 1 ? "" : "s"}</span>
      <nav aria-label="Pagination">
        <button type="button" class="pg" data-page="prev"${page <= 1 ? " disabled" : ""}>${icon("chevron-left")}Prev</button>
        ${pageNumbers(pages, page).map((n) => n === "…" ? '<span class="pg-gap" aria-hidden="true">…</span>'
          : `<button type="button" class="pg${n === page ? " current" : ""}" data-page="${n}"${n === page ? ' aria-current="page"' : ""} aria-label="Page ${n}">${n}</button>`).join("")}
        <button type="button" class="pg" data-page="next"${page >= pages ? " disabled" : ""}>Next${icon("chevron-right")}</button>
      </nav>`;
  }

  function emptyText() {
    if (anyFilter()) return tab === "archived" ? "No archived submissions match your search or filters." : "No submissions match your search or filters.";
    return tab === "archived" ? "Nothing is archived. Archive finished requests to keep this list short." : "You haven't recorded any request yet.";
  }

  function actionsHTML(r) {
    if (tab === "archived") {
      return `<button type="button" class="link-btn" data-restore="${esc(r.ref)}">${icon("arrow-uturn-left")}Restore</button>`;
    }
    const edit = r.status === "Complete"
      ? `<button type="button" class="link-btn" disabled title="Released requests can't be edited">${icon("lock-closed")}Locked</button>`
      : `<button type="button" class="link-btn" data-edit="${esc(r.ref)}">${icon("pencil-square")}Edit</button>`;
    return `${edit}<button type="button" class="link-btn" data-archive="${esc(r.ref)}">${icon("archive-box")}Archive</button>`;
  }

  function render() {
    renderHead();
    renderStats();
    const list = visible();
    $("resetBtn").disabled = !anyFilter();
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));

    // jump to the page that holds the request that was just recorded or changed
    if (flashRef) {
      const i = list.findIndex((r) => r.ref === flashRef);
      if (i >= 0) page = Math.floor(i / PAGE_SIZE) + 1;
    }
    page = Math.min(Math.max(page, 1), pages);

    if (!list.length) {
      rowsEl.innerHTML = `
        <tr><td colspan="${cols()}" class="empty">
          ${icon(tab === "archived" ? "archive-box" : "inbox")}
          ${emptyText()}
          ${anyFilter() ? '<br /><button type="button" id="clearFilters">Clear filters</button>' : ""}
        </td></tr>`;
      renderPager(0, 1);
      return;
    }

    rowsEl.innerHTML = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => `
      <tr class="row clickable${r.ref === flashRef ? " flash" : ""}" data-row="${esc(r.ref)}">
        <td class="ref"><button type="button" class="ref-link" data-view="${esc(r.ref)}" aria-label="View ${esc(r.ref)}">${esc(r.ref)}</button></td>
        <td>${esc(r.office)}${r.contact ? `<span class="sub">${esc(r.contact)}</span>` : ""}</td>
        <td>${esc(S.typeLabel(r.type))}</td>
        <td>${S.statusPill(r.status)}</td>
        <td class="when">${esc(S.dateShort(r.received))}${S.remark(r.proposalDate, S.ymd(r.received)) ? `<span class="sub"><span class="pill urgent"><i></i>Urgent</span></span>` : ""}</td>
        ${tab === "archived" ? `<td class="when">${esc(S.dateShort(r.archived))}</td>` : ""}
        <td class="actions">${actionsHTML(r)}</td>
      </tr>`).join("");
    renderPager(list.length, pages);
    flashRef = null;
  }

  // ---------------- archive / restore ----------------
  async function setArchived(ref, archive) {
    const r = all().find((x) => x.ref === ref);
    if (!r) return;

    if (archive && r.status !== "Complete") {
      const ok = await REQ.confirm({
        title: `Archive ${ref}?`,
        message: `It is still ${r.status}. Archiving moves it out of your active list and out of the Manager's review queue too (they will see it as archived). The request itself is not changed, and you or the Manager can restore it any time.`,
        confirmText: "Archive", tone: "warn", iconName: "archive-box",
      });
      if (!ok) return;
    }

    const res = await REQ.api("POST", `/api/requests/${encodeURIComponent(ref)}/${archive ? "archive" : "restore"}`);
    // 404 = recorded before the server kept requests: it only exists in this browser, so only the browser copy changes
    if (!res.ok && res.status !== 404) {
      toast("error", archive ? "Couldn't archive" : "Couldn't restore", res.data.error || "Please try again.");
      return;
    }
    const data = S.load();
    const x = data.requests.find((q) => q.ref === ref);
    if (archive) x.archived = Date.now(); else delete x.archived;
    S.log(data, "Staff", "Receiving", archive ? "Archived request" : "Restored request from archive", ref);
    S.save(data);

    if (!archive) { tab = "active"; flashRef = ref; } // show it where it went
    page = 1;
    render();
    toast("success", archive ? "Archived" : "Restored",
      archive ? `${ref} moved to the Archived tab. The Manager's list was updated too.` : `${ref} is back in your active list.`);
  }

  // ---------------- view dialog (read only; Edit is one click away) ----------------
  let vdlg;
  const LOCK = "Released requests can't be edited.";
  async function openView(ref) {
    const r = all().find((x) => x.ref === ref);
    if (!r) return;
    if (!vdlg) {
      vdlg = document.createElement("dialog");
      vdlg.className = "dlg dlg-detail";
      document.body.appendChild(vdlg);
      vdlg.addEventListener("close", REQ.lockScroll);
    }
    vdlg.setAttribute("aria-label", "Request " + r.ref);
    const editable = r.status !== "Complete" && !r.archived;
    const left = r.status === "Complete" ? "" : S.fmtLeft(S.left(r));
    const tl = (r.timeline || []).toSorted((a, b) => b.t - a.t);
    vdlg.innerHTML = `
      <div class="dlg-head">
        <div><h3>${esc(r.ref)}</h3><p class="dlg-sub">${S.statusPill(r.status)}${r.archived ? ' <span class="pill"><i></i>Archived</span>' : ""}${r.sensitive ? ' <span class="pill warn"><i></i>Sensitive</span>' : ""}</p></div>
        <button type="button" class="dlg-x" data-close aria-label="Close">${icon("x-mark")}</button>
      </div>
      <div class="dlg-body">
        <dl class="kv kv-2">
          <div><dt>Requesting office</dt><dd>${esc(r.office)}</dd></div>
          <div><dt>Contact person</dt><dd>${esc(r.contact || "None")}</dd></div>
          <div><dt>Request type</dt><dd>${esc(S.typeLabel(r.type))}</dd></div>
          <div><dt>Date received</dt><dd>${esc(S.when(r.received))}</dd></div>
          <div><dt>Date proposed</dt><dd>${esc(S.dateShort(S.parseDT(r.proposalDate || S.ymd(r.received))))}</dd></div>
          ${S.remark(r.proposalDate, S.ymd(r.received)) ? `<div><dt>Remark</dt><dd><span class="pill urgent"><i></i>Urgent</span></dd></div>` : ""}
          <div><dt>Deadline</dt><dd>${esc(S.when(r.deadline))}${left ? `<span class="sub">${esc(left)}</span>` : ""}</dd></div>
          ${r.archived ? `<div><dt>Archived on</dt><dd>${esc(S.dateShort(r.archived))}</dd></div>` : ""}
        </dl>
        <div class="blk"><h4>Request description</h4><p class="v-desc">${esc(r.desc || "No description.")}</p></div>
        <div class="blk"><h4>Attached documents</h4><div id="vAtt" class="att-body"><p class="hint">Loading...</p></div></div>
        ${tl.length ? `<div class="blk"><h4>Progress</h4><ul class="tl">${tl.map((e, i) => `<li class="${i === 0 ? "last" : ""}"><div>${esc(e.text)}<small>${esc(S.when(e.t))}</small></div></li>`).join("")}</ul></div>` : ""}
      </div>
      <div class="dlg-foot">
        <button type="button" class="btn btn-outline" data-close>Close</button>
        ${editable
          ? `<button type="button" class="btn btn-primary" data-edit-from-view>${icon("pencil-square")}Edit request</button>`
          : `<button type="button" class="btn btn-primary" disabled title="${r.archived ? "Restore it from the archive to edit it." : LOCK}">${icon("lock-closed")}Edit request</button>`}
      </div>`;
    vdlg.onclick = (e) => {
      if (e.target === vdlg || e.target.closest("[data-close]")) return closeDialog(vdlg);
      if (e.target.closest("[data-edit-from-view]")) { closeDialog(vdlg); openEdit(ref); } // straight into the edit dialog
    };
    openDialog(vdlg);
    vdlg.querySelector("[data-close].btn").focus();

    const res = await REQ.api("GET", `/api/requests/${encodeURIComponent(ref)}/attachments`);
    const box = vdlg.querySelector("#vAtt");
    if (!box || !vdlg.open) return;
    const items = res.ok ? res.data.attachments : [];
    const docs = items.filter((a) => !a.link);
    box.innerHTML = items.length ? items.map((a) => a.link ? S.linkItem(a) : `<div class="att-item">
        <span class="att-ico">${icon(/^(png|jpe?g)$/.test(a.ext) ? "photo" : "document-text")}</span>
        <span class="att-name">${esc(a.name)}<small>${esc(a.ext.toUpperCase())} &middot; ${esc(a.size)}</small></span>
        <button type="button" class="btn btn-outline btn-sm" data-vf="${docs.indexOf(a)}">View</button>
        <a class="btn btn-outline btn-sm" href="${esc(a.url)}" download>${icon("arrow-down-tray")}Download</a></div>`).join("")
      : `<p class="hint">${res.ok ? "No documents are attached." : "No documents are on file for this request."}</p>`;
    box.onclick = (e) => { const v = e.target.closest("[data-vf]"); if (v) REQFileView.open(docs, Number(v.dataset.vf)); };
  }

  // ---------------- edit dialog (same fields as New Request) ----------------
  let dlg;
  async function openEdit(ref) {
    const r = all().find((x) => x.ref === ref);
    if (!r) return;

    // the documents already attached (the server keeps them). 404 = recorded before the server kept requests
    const res = await REQ.api("GET", `/api/requests/${encodeURIComponent(ref)}/attachments`);
    const onServer = res.ok;
    const existing = onServer ? res.data.attachments : [];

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
          <div><h3>Edit ${esc(r.ref)}</h3><p class="dlg-sub">${esc(r.status)} · recorded ${esc(S.dateShort(r.received))}</p></div>
          <button type="button" class="dlg-x" data-close aria-label="Close">${icon("x-mark")}</button>
        </div>
        <div class="dlg-body">
          <div class="row-2">
            <div class="field"><label for="eOffice">Requesting office *</label>
              <input class="input" id="eOffice" list="eOfficeList" maxlength="120" autocomplete="off" value="${esc(r.office)}" />
              <datalist id="eOfficeList">${S.OFFICES.map((o) => `<option value="${esc(o)}"></option>`).join("")}</datalist>
              <span class="field-error" id="eOfficeErr" hidden></span></div>
            <div class="field"><label for="eContact">Contact person <span class="opt" style="font-weight:500;color:var(--muted)">(optional)</span></label>
              <input class="input" id="eContact" maxlength="80" autocomplete="off" value="${esc(r.contact || "")}" /></div>
          </div>
          <div class="field"><span class="label">Request type *</span>
            <div class="type-pick" role="radiogroup" aria-label="Request type">${S.TYPES.map((t) => `
              <label class="type-opt"><input type="radio" name="eType" value="${t.id}"${t.id === r.type ? " checked" : ""} />
                <b>${esc(t.label)}</b><span>${esc(TYPE_HINT[t.id] || "")}</span></label>`).join("")}</div></div>
          <div class="field"><label for="eDesc">Request description *</label>
            <textarea class="input" id="eDesc" maxlength="500">${esc(r.desc || "")}</textarea>
            <span class="field-hint"><span id="eDescCount">${(r.desc || "").length}</span> / 500</span>
            <span class="field-error" id="eDescErr" hidden></span></div>
          <div class="field"><label for="eDate">Date proposed *</label>
            <input class="input" type="date" id="eDate" min="${S.ymd(r.received)}" value="${esc(r.proposalDate || S.ymd(r.received))}" />
            <span class="field-hint">Date received: ${esc(S.dateShort(r.received))}. Current deadline: ${esc(S.when(r.deadline))}</span>
            <span class="field-error" id="eDateErr" hidden></span></div>
          <div class="field" id="eAttachField"${onServer ? "" : " hidden"}>
            <span class="label">Formal request / supporting documents *</span>
            <div id="eAttach"></div>
          </div>
          ${onServer ? "" : '<p class="field-hint">This request was recorded before documents could be attached, so no documents can be added to it.</p>'}
          <label class="check" style="margin-top:16px">
            <input type="checkbox" id="eSensitive"${r.sensitive ? " checked" : ""} />
            <span>This request involves personal or sensitive data. The Manager will check it under RA 10173 before anything is released. *</span>
          </label>
          <span class="field-error" id="eSensitiveErr" hidden></span>
        </div>
        <div class="dlg-foot">
          <button type="button" class="btn btn-outline" data-close>Cancel</button>
          <button type="submit" class="btn btn-primary" id="eSave">Save changes</button>
        </div>
      </form>`;

    const pick = onServer ? REQAttach.mount($("eAttach"), { existing }) : null;
    const form = dlg.querySelector("form");
    const bad = (id, msg) => {
      if (id === "eFiles") { if (pick) pick.error(msg); return; }
      const e = $(id + "Err"); e.textContent = msg; e.hidden = !msg; $(id).classList.toggle("invalid", !!msg);
    };
    $("eDesc").addEventListener("input", () => { $("eDescCount").textContent = $("eDesc").value.length; bad("eDesc", ""); });
    ["eOffice", "eDate", "eSensitive"].forEach((id) => $(id).addEventListener("input", () => bad(id, "")));
    dlg.onclick = (e) => { if (e.target === dlg || e.target.closest("[data-close]")) closeDialog(dlg); };

    form.onsubmit = async (e) => {
      e.preventDefault();
      const office = $("eOffice").value.trim(), contact = $("eContact").value.trim(), desc = $("eDesc").value.trim();
      const date = $("eDate").value, type = form.querySelector('input[name="eType"]:checked').value;
      const sensitive = $("eSensitive").checked;
      const oldDate = r.proposalDate || S.ymd(r.received);
      const dateChanged = date !== oldDate;
      const dl = !dateChanged ? r.deadline : date ? S.deadlineFor(date, S.ymd(r.received)) : NaN;
      if (pick) pick.flushLink();

      bad("eOffice", office ? "" : "Please enter the requesting office.");
      bad("eDesc", desc ? "" : "Please describe what is being requested.");
      const early = dateChanged && date < S.ymd(r.received);
      bad("eDate", !date ? "Please choose the date proposed." : early ? "The date proposed can't be earlier than the date received." : "");
      bad("eSensitive", sensitive ? "" : "Please check this box before proceeding.");
      if (pick) bad("eFiles", pick.count() ? "" : "Keep or attach the formal request (letter or signed form) so it can be validated.");
      if (!office || !desc || !date || early || !sensitive || (pick && !pick.count())) {
        const first = dlg.querySelector(".input.invalid"); if (first) first.focus(); else if (pick) pick.focus();
        return;
      }

      const docsChanged = !!pick && (pick.files().length > 0 || pick.links().length > 0 || pick.removed().length > 0);
      const changed = docsChanged || r.office !== office || (r.contact || "") !== contact || (r.desc || "") !== desc ||
        r.type !== type || !!r.sensitive !== sensitive || dateChanged;
      if (!changed) { closeDialog(dlg); toast("info", "Nothing to save", "You didn't change anything."); return; }

      const btn = $("eSave");
      if (onServer) {
        const fd = new FormData();
        fd.append("data", JSON.stringify({ office, contact, desc, type, sensitive, proposalDate: date, links: pick.links(), remove: pick.removed() }));
        pick.files().forEach((f) => fd.append("files[]", f, f.name));
        btn.disabled = true; btn.textContent = pick.files().length ? "Uploading..." : "Saving...";
        const out = await REQ.api("PUT", `/api/requests/${encodeURIComponent(ref)}`, fd);
        btn.disabled = false; btn.textContent = "Save changes";
        if (!out.ok) {
          const er = out.data.errors || {};
          const map = { office: "eOffice", desc: "eDesc", date: "eDate", sensitive: "eSensitive", files: "eFiles" };
          Object.keys(map).forEach((k) => { if (er[k]) bad(map[k], er[k]); });
          if (!Object.keys(er).length) toast("error", "Couldn't save the changes", out.data.error || "Please try again.");
          else { const first = dlg.querySelector(".input.invalid"); if (first) first.focus(); }
          return;
        }
      }

      const data = S.load();
      const x = data.requests.find((q) => q.ref === ref);
      Object.assign(x, { office, contact, desc, type, sensitive, proposalDate: date, deadline: dl });
      if (pick) x.attachments = pick.count();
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
    filters.q = filters.status = filters.type = filters.period = "";
    $("search").value = ""; $("statusFilter").value = ""; $("typeFilter").value = ""; $("periodFilter").value = "";
    page = 1; render();
  }
  $("resetBtn").addEventListener("click", resetFilters);
  $("csvBtn").addEventListener("click", () => {
    const arch = tab === "archived";
    REQ.exportCSV(arch ? "submissions-archived" : "submissions",
      ["Reference no.", "Requesting office", "Contact person", "Type", "Status", "Date received", "Date proposed", "Remark", "Deadline"].concat(arch ? ["Archived on"] : []),
      visible().map((r) => [r.ref, r.office, r.contact || "", S.typeLabel(r.type), r.status, S.dateShort(r.received), r.proposalDate || S.ymd(r.received), S.remark(r.proposalDate, S.ymd(r.received)), S.when(r.deadline)]
        .concat(arch ? [S.dateShort(r.archived)] : [])));
  });
  $("search").addEventListener("input", (e) => { filters.q = e.target.value.trim().toLowerCase(); page = 1; render(); });
  $("statusFilter").addEventListener("change", (e) => { filters.status = e.target.value; page = 1; render(); });
  $("typeFilter").addEventListener("change", (e) => { filters.type = e.target.value; page = 1; render(); });
  $("periodFilter").addEventListener("change", (e) => { filters.period = e.target.value; page = 1; render(); });
  document.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b || b.dataset.tab === tab) return;
    tab = b.dataset.tab; page = 1; render();
  });
  rowsEl.addEventListener("click", (e) => {
    const edit = e.target.closest("[data-edit]");
    if (edit) return openEdit(edit.dataset.edit);
    const view = e.target.closest("[data-view]");
    if (view) return openView(view.dataset.view);
    const arc = e.target.closest("[data-archive]");
    if (arc) return setArchived(arc.dataset.archive, true);
    const res = e.target.closest("[data-restore]");
    if (res) return setArchived(res.dataset.restore, false);
    if (e.target.closest("#clearFilters")) return resetFilters();
    // anywhere else on the row (not on a button or link) opens the details too
    const row = e.target.closest("tr[data-row]");
    if (row && !e.target.closest("button, a")) openView(row.dataset.row);
  });
  pagerEl.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-page]");
    if (!b || b.disabled) return;
    const v = b.dataset.page;
    page = v === "prev" ? page - 1 : v === "next" ? page + 1 : Number(v);
    render();
  });

  (async function start() {
    renderSkeleton();
    await Promise.all([wait(SKELETON_MS), S.sync()]);
    $("content").setAttribute("aria-busy", "false");
    const justAdded = flashRef;
    render();
    if (justAdded) toast("success", "Request recorded", "It was forwarded to the Manager for review.");
    S.watch(render); // pick up status changes the Manager makes
  })();
})();
