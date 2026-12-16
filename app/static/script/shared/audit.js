// REQSched: Audit Log & Privacy (Staff and Manager). Read only.
// The log comes from shared/request-store.js. TODO: load it from the API.

(function () {
  "use strict";
  const { icon, esc, wait } = REQ;
  const S = REQStore;
  const PAGE_SIZE = 20;
  const SKELETON_MS = 500;

  const $ = (id) => document.getElementById(id);
  const rowsEl = $("rows"), pagerEl = $("pager");
  const filters = { q: "", role: "", action: "" };
  let log = [];
  let page = 1;

  $("today").textContent = "Today, " + S.dateShort(Date.now());

  function fillSelect(sel, key) {
    [...new Set(log.map((e) => e[key]))].sort().forEach((v) =>
      sel.insertAdjacentHTML("beforeend", `<option>${esc(v)}</option>`));
  }

  const matches = (e) =>
    (!filters.role || e.role === filters.role) &&
    (!filters.action || e.action === filters.action) &&
    (!filters.q || [e.user, e.role, e.action, e.record].join(" ").toLowerCase().includes(filters.q));

  function pageNumbers(total, cur) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const keep = [...new Set([1, total, cur - 1, cur, cur + 1].filter((n) => n >= 1 && n <= total))].sort((a, b) => a - b);
    const out = [];
    keep.forEach((n, i) => { if (i && n - keep[i - 1] > 1) out.push("…"); out.push(n); });
    return out;
  }

  function renderPager(total, pages) {
    if (pages <= 1) { pagerEl.innerHTML = total ? `<span class="pager-info">${total} record${total === 1 ? "" : "s"}</span>` : ""; return; }
    const from = (page - 1) * PAGE_SIZE + 1, to = Math.min(page * PAGE_SIZE, total);
    pagerEl.innerHTML = `
      <span class="pager-info">Showing ${from}–${to} of ${total} records</span>
      <nav aria-label="Pagination">
        <button type="button" class="pg" data-page="prev"${page <= 1 ? " disabled" : ""}>${icon("chevron-left")}Prev</button>
        ${pageNumbers(pages, page).map((n) => n === "…" ? '<span class="pg-gap" aria-hidden="true">…</span>'
          : `<button type="button" class="pg${n === page ? " current" : ""}" data-page="${n}"${n === page ? ' aria-current="page"' : ""}>${n}</button>`).join("")}
        <button type="button" class="pg" data-page="next"${page >= pages ? " disabled" : ""}>Next${icon("chevron-right")}</button>
      </nav>`;
  }

  function render() {
    const list = log.filter(matches);
    $("resetBtn").disabled = !(filters.q || filters.role || filters.action);
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    page = Math.min(Math.max(page, 1), pages);
    rowsEl.innerHTML = list.length
      ? list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((e) => `
        <tr class="row">
          <td class="when">${esc(S.time12(e.t))}<span class="sub">${esc(S.dateShort(e.t))}</span></td>
          <td>${esc(e.user)}</td><td>${esc(e.role)}</td>
          <td class="act">${esc(e.action)}</td><td class="ref">${esc(e.record)}</td>
        </tr>`).join("")
      : `<tr><td colspan="5" class="empty">${icon("inbox")}No records match these filters.</td></tr>`;
    renderPager(list.length, pages);
  }

  $("resetBtn").addEventListener("click", () => {
    filters.q = filters.role = filters.action = "";
    $("q").value = ""; $("role").value = ""; $("action").value = "";
    page = 1; render();
  });
  $("csvBtn").addEventListener("click", () => {
    REQ.exportCSV("audit-log", ["Date", "Time", "User", "Role", "Action", "Record"],
      log.filter(matches).map((e) => [S.dateShort(e.t), S.time12(e.t), e.user, e.role, e.action, e.record]));
  });
  $("q").addEventListener("input", (e) => { filters.q = e.target.value.trim().toLowerCase(); page = 1; render(); });
  $("role").addEventListener("change", (e) => { filters.role = e.target.value; page = 1; render(); });
  $("action").addEventListener("change", (e) => { filters.action = e.target.value; page = 1; render(); });
  pagerEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-page]");
    if (!b || b.disabled) return;
    const v = b.dataset.page;
    page = v === "prev" ? page - 1 : v === "next" ? page + 1 : Number(v);
    render();
  });

  (async function start() {
    rowsEl.innerHTML = Array.from({ length: 7 }).map(() =>
      `<tr aria-hidden="true">${[1, 2, 3, 2, 1].map((n) => `<td><span class="sk w${n}"></span></td>`).join("")}</tr>`).join("");
    await wait(SKELETON_MS);
    log = S.load().audit;
    fillSelect($("role"), "role");
    fillSelect($("action"), "action");
    $("content").setAttribute("aria-busy", "false");
    render();
  })();
})();
