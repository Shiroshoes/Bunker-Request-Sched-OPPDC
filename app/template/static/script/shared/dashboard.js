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
  // Same requests the Staff record and the Manager schedules (shared/request-store.js).
  // Released ("Complete") requests leave the board.
  return REQStore.load().requests
    .filter((r) => r.status !== "Complete")
    .map((r) => ({
      ref: r.ref, office: r.office, type: REQStore.typeLabel(r.type), status: r.status,
      deadline: new Date(r.deadline), priorityMode: r.priorityMode,
    }));
}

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
const filters = { q: "", office: "", type: "", priority: "" };

const statsEl = $("stats");
const rowsEl = $("rows");
const searchEl = $("search");
const officeEl = $("officeFilter");
const typeEl = $("typeFilter");
const priorityEl = $("priorityFilter");
const resetEl = $("resetBtn");
const csvEl = $("csvBtn");
let shownRows = []; // what the table shows right now (used by Download CSV)

const isFiltered = () => !!(filters.q.trim() || filters.office || filters.type || filters.priority);

// ---- Skeleton (while loading) ----
function renderSkeleton() {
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
      // the Manager can mark a request Urgent / Not urgent; that decision shows here too
      const priority = r.priorityMode === "urgent" ? "urgent"
        : r.priorityMode === "notUrgent" && priorityOf(msLeft) === "urgent" ? "high"
        : priorityOf(msLeft);
      return { ...r, msLeft, priority };
    })
    .sort((a, b) => a.msLeft - b.msLeft); // nearest deadline first, overdue on top
}

function renderStats(all) {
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

function renderRows(all) {
  const q = filters.q.trim().toLowerCase();
  const shown = all.filter(
    (r) =>
      (!q || r.ref.toLowerCase().includes(q) || r.office.toLowerCase().includes(q)) &&
      (!filters.office || r.office === filters.office) &&
      (!filters.type || r.type === filters.type) &&
      (!filters.priority || r.priority === filters.priority)
  );

  shownRows = shown;
  resetEl.disabled = !isFiltered();

  if (!shown.length) {
    rowsEl.innerHTML = `
      <tr><td colspan="6" class="empty">
        <svg class="icon"><use href="#i-inbox"/></svg>
        No requests match your search or filters.
        <br /><button type="button" id="clearFilters">Clear filters</button>
      </td></tr>`;
    return;
  }

  rowsEl.innerHTML = shown
    .map((r) => {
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
        </tr>`;
    })
    .join("");
}

function render() {
  const all = withTiming();
  renderStats(all);
  renderRows(all);
}

// recalculate, then let the priority alerts look at the (unfiltered) list
function refresh() {
  render();
  REQAlerts.check(withTiming(), { onReview });
}

// "Review urgent requests": the Manager goes to the review queue, everyone else sees the urgent rows
function onReview(urgent) {
  if (REQ.currentRole() === "manager" && urgent[0]) {
    window.location.href = REQ.route("review") + "?ref=" + encodeURIComponent(urgent[0].ref);
    return;
  }
  filters.priority = "urgent";
  priorityEl.value = "urgent";
  render();
  document.querySelector(".table-card").scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetFilters() {
  Object.assign(filters, { q: "", office: "", type: "", priority: "" });
  searchEl.value = officeEl.value = typeEl.value = priorityEl.value = "";
  render();
}

resetEl.addEventListener("click", resetFilters);
csvEl.addEventListener("click", () => {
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

// clicking a priority card filters by it, click again to clear
statsEl.addEventListener("click", (e) => {
  const card = e.target.closest(".stat[data-priority]");
  if (!card) return;
  filters.priority = filters.priority === card.dataset.priority ? "" : card.dataset.priority;
  priorityEl.value = filters.priority;
  render();
});

rowsEl.addEventListener("click", (e) => {
  if (e.target.closest("#clearFilters")) resetFilters();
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
  REQAlerts.check(withTiming(), { onReview });

  // keep "remaining time" and priorities fresh without a page reload
  setInterval(refresh, CONFIG.REFRESH_SECONDS * 1000);
})();
