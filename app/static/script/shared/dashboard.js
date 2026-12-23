// REQSched dashboard: Request Monitoring Board

// ---- Things you will probably change ----
const CONFIG = {
  REFRESH_SECONDS: 30, // how often remaining time is recalculated
  SKELETON_MS: 800,    // how long the skeleton shows (remove once real data loads)
};
// The sidebar, user chip, sign-out dialog and idle timeout are in shared/layout.js

// ---- Data ----
// TODO: replace with a real request, e.g.
//   const res = await fetch("/api/requests"); return res.json();
// Each item needs: ref, office, type, status ("On-going" | "Pending"), deadline (a Date).
async function loadRequests() {
  // The requests come from the database (shared/request-store.js keeps a copy in this browser).
  // Open ones are Pending / On-going; released ones are "Complete" and say how they were released.
  await REQStore.sync();
  return readRequests();
}
function readRequests() {
  return REQStore.load().requests.map((r) => ({
    ref: r.ref, office: r.office, type: REQStore.typeLabel(r.type), status: r.status,
    deadline: new Date(r.deadline), priorityMode: r.priorityMode,
    delivery: r.delivery || "", releasedAt: r.releasedAt || 0,
    archived: r.archived || 0, mine: !!r.mine,
  }));
}

// How a completed request was released
const VIA = { link: "Download", email: "Email", hand: "On hand" };

// ---- Priority rules (from how much time is left) ----
const PRIORITIES = {
  urgent: { label: "Urgent", hint: "Overdue or 1 day or less" },
  high:   { label: "High",   hint: "2 to 3 days left" },
  medium: { label: "Medium", hint: "4 to 7 days left" },
  low:    { label: "Low",    hint: "More than 7 days left" },
};

function priorityOf(msLeft) {
  const hours = msLeft / 36e5;
  if (hours <= 24) return "urgent";
  if (hours <= 72) return "high";
  if (hours <= 168) return "medium";
  return "low";
}

// ---- Small helpers ----
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function esc(text) {
  const el = document.createElement("div");
  el.textContent = text;
  return el.innerHTML;
}

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

function remainingText(msLeft) {
  const mins = Math.floor(Math.abs(msLeft) / 6e4);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);

  let t;
  if (days >= 1) t = `${days}d ${hours % 24}h`;
  else if (hours >= 1) t = `${hours}h ${mins % 60}m`;
  else t = `${Math.max(mins, 1)}m`;

  return msLeft < 0 ? `Overdue by ${t}` : `${t} left`;
}

// ---- State ----
let requests = [];
let view = "active"; // "active" | "archived"  (each role keeps its own archive)
const ROLE = REQ.currentRole();
const canArchive = (r) => ROLE !== "staff" || r.mine; // Staff can only archive what they recorded
const filters = { q: "", office: "", type: "", priority: "", status: "", via: "" };

const statsEl = $("stats");
const rowsEl = $("rows");
const searchEl = $("search");
const officeEl = $("officeFilter");
const typeEl = $("typeFilter");
const priorityEl = $("priorityFilter");
const resetEl = $("resetBtn");
const csvEl = $("csvBtn");
const statusEl = $("statusFilter");
const viaEl = $("viaFilter");
const stripEl = $("statusStrip");
const headEl = $("head");
let shownRows = []; // what the table shows right now (used by Download CSV)

const isFiltered = () => !!(filters.q.trim() || filters.office || filters.type || filters.priority || filters.status || filters.via);
const completedMode = () => filters.status === "Complete";
const isOpen = (r) => r.status !== "Complete";

// ---- Skeleton (while loading) ----
function renderHead() {
  if (view === "archived") {
    headEl.innerHTML = ["Reference No.", "Requesting Office", "Request Type", "Status", "Archived on", "Actions"].map((h) => `<th>${h}</th>`).join("");
    return;
  }
  headEl.innerHTML = (completedMode()
    ? ["Reference No.", "Requesting Office", "Request Type", "Status", "Released via", "Released on", "Actions"]
    : ["Priority", "Reference No.", "Requesting Office", "Request Type", "Status", "Deadline", "Actions"]
  ).map((h) => `<th>${h}</th>`).join("");
}

function renderSkeleton() {
  renderHead();
  stripEl.innerHTML = [0, 1, 2].map(() => `<div class="sstat skeleton" aria-hidden="true"><span class="sk pillsk"></span><span class="sk num"></span></div>`).join("");
  statsEl.innerHTML = Object.keys(PRIORITIES)
    .map(() => `
      <div class="stat skeleton" aria-hidden="true">
        <span class="sk pillsk"></span>
        <span class="sk num"></span>
        <span class="sk small"></span>
      </div>`)
    .join("");

  rowsEl.innerHTML = Array.from({ length: 8 })
    .map(() => `
      <tr aria-hidden="true">
        <td><span class="sk w1"></span></td>
        <td><span class="sk w2"></span></td>
        <td><span class="sk w3"></span></td>
        <td><span class="sk w4"></span></td>
        <td><span class="sk w5"></span></td>
        <td><span class="sk w6"></span></td>
      </tr>`)
    .join("");
}

// ---- Real rendering ----
function withTiming() {
  const now = Date.now();
  return requests
    .map((r) => {
      const msLeft = r.deadline.getTime() - now;
      if (!isOpen(r)) return { ...r, msLeft, priority: "" }; // released: no priority any more
      // the Manager can mark a request Urgent / Not urgent; that decision shows here too
      const priority = r.priorityMode === "urgent" ? "urgent"
        : r.priorityMode === "notUrgent" && priorityOf(msLeft) === "urgent" ? "high"
        : priorityOf(msLeft);
      return { ...r, msLeft, priority };
    })
    .sort((a, b) => a.msLeft - b.msLeft); // nearest deadline first, overdue on top
}

function renderStrip(all) {
  const n = (s) => all.filter((r) => r.status === s).length;
  const done = all.filter((r) => !isOpen(r));
  const via = (k) => done.filter((r) => r.delivery === k).length;
  const card = (key, label, count, extra) => `
    <button type="button" class="sstat ${key}" data-status="${key === "complete" ? "Complete" : label}" aria-pressed="${filters.status === (key === "complete" ? "Complete" : label)}">
      <span class="pill ${key}"><i></i>${label === "Complete" ? "Completed" : label}</span>
      <strong>${count}</strong>
      <span class="unit">${count === 1 ? "request" : "requests"}${key === "complete" ? " released" : ""}</span>
      ${extra || ""}
    </button>`;
  stripEl.innerHTML =
    card("pending", "Pending", n("Pending")) +
    card("ongoing", "On-going", n("On-going")) +
    card("complete", "Complete", done.length, `
      <span class="via" aria-label="Released by">
        <span class="via-chip" data-via="link"><b>${via("link")}</b>Download</span>
        <span class="via-chip" data-via="email"><b>${via("email")}</b>Email</span>
        <span class="via-chip" data-via="hand"><b>${via("hand")}</b>On hand</span>
      </span>`);
}

function renderStats(all) {
  all = all.filter(isOpen); // the priority cards are about open requests
  statsEl.innerHTML = Object.entries(PRIORITIES)
    .map(([key, p]) => {
      const count = all.filter((r) => r.priority === key).length;
      return `
        <button type="button" class="stat ${key}" data-priority="${key}"
                aria-pressed="${filters.priority === key}">
          <div class="stat-top">
            <span class="pill ${key}"><i></i>${p.label}</span>
            <small>${p.hint}</small>
          </div>
          <strong>${count}</strong>
          <span class="unit">${count === 1 ? "request" : "requests"}</span>
        </button>`;
    })
    .join("");
}

const archiveCell = (r) => `<td class="actions">${canArchive(r)
  ? `<button type="button" class="link-btn" data-archive="${esc(r.ref)}" aria-label="Archive ${esc(r.ref)}">${REQ.icon("archive-box")}Archive</button>` : ""}</td>`;

function renderRows(all) {
  const q = filters.q.trim().toLowerCase();
  const done = completedMode();
  const shown = all.filter(
    (r) =>
      (done ? !isOpen(r) : isOpen(r)) &&
      (!filters.status || done || r.status === filters.status) &&
      (!q || r.ref.toLowerCase().includes(q) || r.office.toLowerCase().includes(q)) &&
      (!filters.office || r.office === filters.office) &&
      (!filters.type || r.type === filters.type) &&
      (!done ? !filters.priority || r.priority === filters.priority : !filters.via || r.delivery === filters.via)
  );
  if (done) shown.sort((a, b) => b.releasedAt - a.releasedAt); // most recently released first

  shownRows = shown;
  resetEl.disabled = !isFiltered();
  $("viaWrap").hidden = !done;
  $("priorityWrap").hidden = done;
  renderHead();

  if (!shown.length) {
    rowsEl.innerHTML = `
      <tr><td colspan="7" class="empty">
        <svg class="icon"><use href="#i-inbox"/></svg>
        ${isFiltered() ? "No requests match your search or filters." : done ? "Nothing has been released yet." : "There are no pending or on-going requests."}
        ${isFiltered() ? '<br /><button type="button" id="clearFilters">Clear filters</button>' : ""}
      </td></tr>`;
    return;
  }

  rowsEl.innerHTML = shown
    .map((r) => {
      if (done) {
        return `
        <tr class="row">
          <td class="ref">${esc(r.ref)}</td>
          <td>${esc(r.office)}</td>
          <td>${esc(r.type)}</td>
          <td><span class="pill complete"><i></i>Completed</span></td>
          <td><span class="via-tag ${esc(r.delivery || "none")}">${esc(VIA[r.delivery] || "Not recorded")}</span></td>
          <td class="deadline">${r.releasedAt ? dateFormat.format(new Date(r.releasedAt)) : "—"}</td>
          ${archiveCell(r)}
        </tr>`;
      }
      const statusClass = r.status === "On-going" ? "ongoing" : "pending";
      return `
        <tr class="row ${r.priority}">
          <td class="pri"><span class="pill ${r.priority}"><i></i>${PRIORITIES[r.priority].label}</span></td>
          <td class="ref">${esc(r.ref)}</td>
          <td>${esc(r.office)}</td>
          <td>${esc(r.type)}</td>
          <td><span class="pill ${statusClass}"><i></i>${esc(r.status)}</span></td>
          <td class="deadline">
            ${dateFormat.format(r.deadline)}
            <span class="remain ${r.msLeft < 0 ? "overdue" : ""}">${remainingText(r.msLeft)}</span>
          </td>
          ${archiveCell(r)}
        </tr>`;
    })
    .join("");
}

function render() {
  const every = withTiming();
  const active = every.filter((r) => !r.archived), archived = every.filter((r) => r.archived);
  $("countActive").textContent = active.length;
  $("countArchived").textContent = archived.length;
  document.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-selected", b.dataset.view === view));
  const arch = view === "archived";
  stripEl.hidden = statsEl.hidden = arch;
  $("statusFilter").closest("label").hidden = arch;
  if (arch) { $("viaWrap").hidden = true; $("priorityWrap").hidden = true; renderArchivedRows(archived); return; }
  renderStrip(active);
  renderStats(active);
  renderRows(active);
}

function renderArchivedRows(list) {
  const q = filters.q.trim().toLowerCase();
  const shown = list.filter((r) =>
    (!q || r.ref.toLowerCase().includes(q) || r.office.toLowerCase().includes(q)) &&
    (!filters.office || r.office === filters.office) && (!filters.type || r.type === filters.type))
    .sort((a, b) => b.archived - a.archived);
  shownRows = shown;
  resetEl.disabled = !(filters.q.trim() || filters.office || filters.type);
  renderHead();
  if (!shown.length) {
    rowsEl.innerHTML = `<tr><td colspan="6" class="empty"><svg class="icon"><use href="#i-inbox"/></svg>
      ${filters.q.trim() || filters.office || filters.type ? "No archived requests match your search or filters." : "Nothing is archived. Archive finished requests to keep this list short."}</td></tr>`;
    return;
  }
  rowsEl.innerHTML = shown.map((r) => {
    const cls = r.status === "Complete" ? "complete" : r.status === "On-going" ? "ongoing" : "pending";
    return `<tr class="row">
      <td class="ref">${esc(r.ref)}</td><td>${esc(r.office)}</td><td>${esc(r.type)}</td>
      <td><span class="pill ${cls}"><i></i>${r.status === "Complete" ? "Completed" : esc(r.status)}</span></td>
      <td class="deadline">${dateFormat.format(new Date(r.archived))}</td>
      <td class="actions">${canArchive(r) ? `<button type="button" class="link-btn" data-restore="${esc(r.ref)}">${REQ.icon("arrow-path")}Restore</button>` : ""}</td></tr>`;
  }).join("");
}

async function setArchived(ref, on) {
  const out = await REQStore.archive(ref, on);
  if (!out.ok) return REQ.toast("error", on ? "Couldn't archive" : "Couldn't restore", out.error);
  requests = readRequests();
  render();
  REQ.toast("success", on ? "Archived" : "Restored", on ? `${ref} moved to the Archived tab.` : `${ref} is back in the active list.`);
}

// recalculate, then let the priority alerts look at the (unfiltered) list
function refresh() {
  render();
  REQAlerts.check(withTiming().filter((r) => isOpen(r) && !r.archived), { onReview });
}

// "Review urgent requests": the Manager goes to the review queue, everyone else sees the urgent rows
function onReview(urgent) {
  if (REQ.currentRole() === "manager" && urgent[0]) {
    window.location.href = REQ.route("review") + "?ref=" + encodeURIComponent(urgent[0].ref);
    return;
  }
  filters.status = ""; statusEl.value = "";
  filters.priority = "urgent";
  priorityEl.value = "urgent";
  render();
  document.querySelector(".table-card").scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetFilters() {
  Object.assign(filters, { q: "", office: "", type: "", priority: "", status: "", via: "" });
  searchEl.value = officeEl.value = typeEl.value = priorityEl.value = statusEl.value = viaEl.value = "";
  render();
}

resetEl.addEventListener("click", resetFilters);
csvEl.addEventListener("click", () => {
  if (view === "archived") {
    return REQ.exportCSV("requests-archived", ["Reference no.", "Requesting office", "Request type", "Status", "Archived on"],
      shownRows.map((r) => [r.ref, r.office, r.type, r.status, new Date(r.archived).toLocaleString("en-US")]));
  }
  if (completedMode()) {
    return REQ.exportCSV("requests-completed",
      ["Reference no.", "Requesting office", "Request type", "Status", "Released via", "Released on"],
      shownRows.map((r) => [r.ref, r.office, r.type, "Completed", VIA[r.delivery] || "Not recorded",
        r.releasedAt ? new Date(r.releasedAt).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""]));
  }
  REQ.exportCSV("requests",
    ["Priority", "Reference no.", "Requesting office", "Request type", "Status", "Deadline", "Time left"],
    shownRows.map((r) => [PRIORITIES[r.priority].label, r.ref, r.office, r.type, r.status,
      new Date(r.deadline).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
      remainingText(r.msLeft)]));
});

// fill the office and type dropdowns from the data
function fillFilterOptions() {
  const unique = (key) => [...new Set(requests.map((r) => r[key]))].sort();
  officeEl.insertAdjacentHTML("beforeend", unique("office").map((o) => `<option>${esc(o)}</option>`).join(""));
  typeEl.insertAdjacentHTML("beforeend", unique("type").map((t) => `<option>${esc(t)}</option>`).join(""));
}

// ---- Filter events ----
searchEl.addEventListener("input", () => { filters.q = searchEl.value; render(); });
officeEl.addEventListener("change", () => { filters.office = officeEl.value; render(); });
typeEl.addEventListener("change", () => { filters.type = typeEl.value; render(); });
priorityEl.addEventListener("change", () => { filters.priority = priorityEl.value; render(); });
statusEl.addEventListener("change", () => { filters.status = statusEl.value; filters.priority = ""; priorityEl.value = ""; filters.via = ""; viaEl.value = ""; render(); });
viaEl.addEventListener("change", () => { filters.via = viaEl.value; render(); });

// the status cards (Pending / On-going / Completed) and the release-method chips filter too; click again to clear
stripEl.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-via]");
  if (chip) {
    const same = filters.status === "Complete" && filters.via === chip.dataset.via;
    filters.status = "Complete"; filters.via = same ? "" : chip.dataset.via;
  } else {
    const card = e.target.closest(".sstat[data-status]");
    if (!card) return;
    filters.status = filters.status === card.dataset.status && !filters.via ? "" : card.dataset.status;
    filters.via = "";
  }
  filters.priority = ""; priorityEl.value = "";
  statusEl.value = filters.status; viaEl.value = filters.via;
  render();
});

// clicking a priority card filters by it, click again to clear
statsEl.addEventListener("click", (e) => {
  const card = e.target.closest(".stat[data-priority]");
  if (!card) return;
  if (completedMode()) { filters.status = ""; statusEl.value = ""; filters.via = ""; viaEl.value = ""; } // priorities are about open requests
  filters.priority = filters.priority === card.dataset.priority ? "" : card.dataset.priority;
  priorityEl.value = filters.priority;
  render();
});

rowsEl.addEventListener("click", (e) => {
  if (e.target.closest("#clearFilters")) return resetFilters();
  const a = e.target.closest("[data-archive]"), b = e.target.closest("[data-restore]");
  if (a) setArchived(a.dataset.archive, true);
  if (b) setArchived(b.dataset.restore, false);
});

document.querySelector(".tabs").addEventListener("click", (e) => {
  const t = e.target.closest("[data-view]");
  if (!t || t.dataset.view === view) return;
  view = t.dataset.view;
  render();
});

// ---- Start ----
(async function start() {
  renderSkeleton();
  const content = $("content");

  const [data] = await Promise.all([loadRequests(), wait(CONFIG.SKELETON_MS)]);
  requests = data;

  fillFilterOptions();
  render();
  content.setAttribute("aria-busy", "false");
  REQAlerts.check(withTiming().filter((r) => isOpen(r) && !r.archived), { onReview });

  // keep "remaining time" and priorities fresh without a page reload
  setInterval(refresh, CONFIG.REFRESH_SECONDS * 1000);
  // and pick up what other people changed (new requests, reviews, releases)
  REQStore.watch(() => { requests = readRequests(); render(); REQAlerts.check(withTiming().filter((r) => isOpen(r) && !r.archived), { onReview }); }, 20000);
})();
