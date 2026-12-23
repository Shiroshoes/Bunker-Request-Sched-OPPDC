// REQSched: Audit Log & Privacy (Staff and Manager). Read only.
// The log is read from the database (GET /api/audit). The server writes every entry itself.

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
  // ---- Download CSV: Daily / Weekly / Monthly / All (uses the search and filters too) ----
  const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function periodRange(p) {
    const now = new Date(), d0 = dayStart(now);
    if (p === "day") return [d0, d0 + 864e5];
    if (p === "week") { const off = (now.getDay() + 6) % 7; const s = d0 - off * 864e5; return [s, s + 7 * 864e5]; } // Monday to Sunday
    if (p === "month") return [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime()];
    return [-Infinity, Infinity];
  }
  const inPeriod = (e, p) => { const [a, b] = periodRange(p); return e.t >= a && e.t < b; };
  const LABEL = { day: "daily", week: "weekly", month: "monthly", all: "all" };
  const long = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  function describe(p) {
    const [a, b] = periodRange(p), n = log.filter((e) => matches(e) && inPeriod(e, p)).length;
    const range = p === "day" ? long.format(a) : p === "week" ? `${long.format(a)} to ${long.format(b - 864e5)}`
      : p === "month" ? new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(a) : "Everything recorded";
    return `${range} · ${n} record${n === 1 ? "" : "s"}`;
  }
  const pop = $("dlPop"), csvBtn = $("csvBtn");
  const closePop = () => { pop.hidden = true; csvBtn.setAttribute("aria-expanded", "false"); };
  csvBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!pop.hidden) return closePop();
    ["day", "week", "month", "all"].forEach((p) => ($("dl" + p[0].toUpperCase() + p.slice(1)).textContent = describe(p)));
    pop.hidden = false; csvBtn.setAttribute("aria-expanded", "true");
  });
  pop.addEventListener("click", (e) => {
    const b = e.target.closest("[data-period]"); if (!b) return;
    const p = b.dataset.period;
    closePop();
    REQ.exportCSV("audit-log-" + LABEL[p], ["Date", "Time", "User", "Role", "Action", "Record"],
      log.filter((e2) => matches(e2) && inPeriod(e2, p)).map((e2) => [S.dateShort(e2.t), S.time12(e2.t), e2.user, e2.role, e2.action, e2.record]));
  });
  document.addEventListener("click", (e) => { if (!e.target.closest("#dlMenu")) closePop(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
  $("q").addEventListener("input", (e) => { filters.q = e.target.value.trim().toLowerCase(); page = 1; render(); });
  $("role").addEventListener("change", (e) => { filters.role = e.target.value; page = 1; render(); });
  $("action").addEventListener("change", (e) => { filters.action = e.target.value; page = 1; render(); });
  pagerEl.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-page]");
    if (!b || b.disabled) return;
    const v = b.dataset.page;
    page = v === "prev" ? page - 1 : v === "next" ? page + 1 : Number(v);
    render();
  });

  (async function start() {
    rowsEl.innerHTML = Array.from({ length: 7 }).map(() =>
      `<tr aria-hidden="true">${[1, 2, 3, 2, 1].map((n) => `<td><span class="sk w${n}"></span></td>`).join("")}</tr>`).join("");
    const [res] = await Promise.all([REQ.api("GET", "/api/audit"), wait(SKELETON_MS)]);
    if (!res.ok || !Array.isArray(res.data.entries)) {
      $("content").setAttribute("aria-busy", "false");
      rowsEl.innerHTML = `<tr><td colspan="5" class="empty">${icon("inbox")}The audit log couldn't be loaded. Please refresh the page.</td></tr>`;
      return;
    }
    log = res.data.entries;
    fillSelect($("role"), "role");
    fillSelect($("action"), "action");
    $("content").setAttribute("aria-busy", "false");
    render();
  })();
})();
