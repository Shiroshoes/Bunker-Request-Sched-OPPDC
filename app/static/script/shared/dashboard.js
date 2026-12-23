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

// ---- State ----
let requests = [];
const isOpen = (r) => r.status !== "Complete";
const stripEl = $("statusStrip");
const statsEl = $("stats");
const chartsEl = $("charts");
const DAY = 864e5;

// ---- Skeleton (while loading) ----
function renderSkeleton() {
  stripEl.innerHTML = [0, 1, 2].map(() => `<div class="sstat skeleton" aria-hidden="true"><span class="sk pillsk"></span><span class="sk num"></span></div>`).join("");
  statsEl.innerHTML = Object.keys(PRIORITIES).map(() => `
    <div class="stat skeleton" aria-hidden="true"><span class="sk pillsk"></span><span class="sk num"></span><span class="sk small"></span></div>`).join("");
  chartsEl.innerHTML = [0, 1, 2, 3].map(() => `<div class="chart-card skeleton" aria-hidden="true"><span class="sk w2"></span><span class="sk block"></span></div>`).join("");
}

// ---- Numbers ----
function withTiming() {
  const now = Date.now();
  return requests.map((r) => {
    const msLeft = r.deadline.getTime() - now;
    if (!isOpen(r)) return { ...r, msLeft, priority: "" };
    // the Manager can mark a request Urgent / Not urgent; that decision shows here too
    const priority = r.priorityMode === "urgent" ? "urgent"
      : r.priorityMode === "notUrgent" && priorityOf(msLeft) === "urgent" ? "high"
      : priorityOf(msLeft);
    return { ...r, msLeft, priority };
  }).sort((a, b) => a.msLeft - b.msLeft);
}

function renderStrip(all) {
  const n = (s) => all.filter((r) => r.status === s).length;
  const done = all.filter((r) => !isOpen(r));
  const via = (k) => done.filter((r) => r.delivery === k).length;
  const card = (key, label, count, extra) => `
    <div class="sstat ${key}">
      <span class="pill ${key}"><i></i>${label === "Complete" ? "Completed" : label}</span>
      <strong>${count}</strong>
      <span class="unit">${count === 1 ? "request" : "requests"}${key === "complete" ? " released" : ""}</span>
      ${extra || ""}
    </div>`;
  stripEl.innerHTML =
    card("pending", "Pending", n("Pending")) +
    card("ongoing", "On-going", n("On-going")) +
    card("complete", "Complete", done.length, `
      <span class="via" aria-label="Released by">
        <span class="via-chip"><b>${via("link")}</b>Download</span>
        <span class="via-chip"><b>${via("email")}</b>Email</span>
        <span class="via-chip"><b>${via("hand")}</b>On hand</span>
      </span>`);
}

function renderStats(all) {
  all = all.filter(isOpen);
  statsEl.innerHTML = Object.entries(PRIORITIES).map(([key, p]) => {
    const count = all.filter((r) => r.priority === key).length;
    return `
      <div class="stat ${key}">
        <div class="stat-top"><span class="pill ${key}"><i></i>${p.label}</span><small>${p.hint}</small></div>
        <strong>${count}</strong>
        <span class="unit">${count === 1 ? "request" : "requests"}</span>
      </div>`;
  }).join("");
}

// ---- Charts (plain HTML/CSS, no library) ----
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayLabel = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// Columns: one per bucket. `tone` colours a column ("bad" = overdue red).
function columnChart(id, title, sub, buckets, unit) {
  const max = Math.max(1, ...buckets.map((b) => b.n));
  const top = Math.max(2, Math.ceil(max / 2) * 2);
  const ticks = [top, top / 2, 0];
  const total = buckets.reduce((s, b) => s + b.n, 0);
  return `
  <section class="chart-card" aria-labelledby="${id}-t">
    <h2 id="${id}-t">${title}</h2><p class="chart-sub">${sub}</p>
    <div class="cols" role="img" aria-label="${esc(title)}: ${esc(buckets.map((b) => `${b.full}: ${b.n}`).join(", "))}">
      <div class="cols-axis" aria-hidden="true">${ticks.map((t) => `<span>${t}</span>`).join("")}</div>
      <div class="cols-plot">
        ${ticks.map((t, i) => `<i class="grid" style="top:${i * 50}%"></i>`).join("")}
        ${buckets.map((b) => `
          <div class="col ${b.tone || ""}" tabindex="0" data-tip="${esc(b.full)}|${plural(b.n, unit)}">
            <span class="bar" style="height:${(b.n / top) * 100}%"></span>
            <span class="lbl">${esc(b.short)}</span>
          </div>`).join("")}
      </div>
    </div>
    ${total ? "" : `<p class="chart-empty">Nothing to show yet.</p>`}
    ${table(title, buckets.map((b) => [b.full, b.n]))}
  </section>`;
}

// Ranked horizontal bars (largest first)
function barChart(id, title, sub, list, unit) {
  const max = Math.max(1, ...list.map((x) => x[1]));
  return `
  <section class="chart-card" aria-labelledby="${id}-t">
    <h2 id="${id}-t">${title}</h2><p class="chart-sub">${sub}</p>
    ${list.length ? `<div class="hbars" role="img" aria-label="${esc(title)}">
      ${list.map(([name, n]) => `
        <div class="hrow" tabindex="0" data-tip="${esc(name)}|${plural(n, unit)}">
          <span class="hname" title="${esc(name)}">${esc(name)}</span>
          <span class="htrack"><span class="hbar" style="width:${(n / max) * 100}%"></span></span>
          <b class="hval">${n}</b>
        </div>`).join("")}
    </div>` : `<p class="chart-empty">Nothing to show yet.</p>`}
    ${table(title, list)}
  </section>`;
}

const table = (title, rows) => `
  <table class="sr-only"><caption>${esc(title)}</caption><tbody>
  ${rows.map(([a, b]) => `<tr><th scope="row">${esc(String(a))}</th><td>${b}</td></tr>`).join("")}</tbody></table>`;

function ranked(list, key, limit = 8) {
  const m = new Map();
  list.forEach((r) => m.set(r[key], (m.get(r[key]) || 0) + 1));
  const all = [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (all.length <= limit) return all;
  const rest = all.slice(limit - 1).reduce((s, x) => s + x[1], 0);
  return [...all.slice(0, limit - 1), ["Others", rest]];
}

function renderCharts(all) {
  const open = all.filter(isOpen);
  const today = startOfDay(Date.now());

  // 1) Deadlines: overdue + the next 14 days
  const due = [{ short: "Late", full: "Overdue", n: 0, tone: "bad" }];
  for (let i = 0; i < 14; i++) due.push({ short: i === 0 ? "Today" : String(new Date(today + i * DAY).getDate()), full: i === 0 ? "Today" : dayLabel(today + i * DAY), n: 0 });
  open.forEach((r) => {
    if (r.deadline.getTime() < Date.now()) return due[0].n++;
    const i = Math.floor((startOfDay(r.deadline) - today) / DAY);
    if (i >= 0 && i < 14) due[i + 1].n++;
  });
  const later = open.filter((r) => Math.floor((startOfDay(r.deadline) - today) / DAY) >= 14 && r.deadline.getTime() >= Date.now()).length;

  // 2) Released per day, last 14 days
  const rel = [];
  for (let i = 13; i >= 0; i--) rel.push({ short: i === 0 ? "Today" : String(new Date(today - i * DAY).getDate()), full: i === 0 ? "Today" : dayLabel(today - i * DAY), n: 0 });
  all.filter((r) => !isOpen(r) && r.releasedAt).forEach((r) => {
    const i = 13 - Math.floor((today - startOfDay(r.releasedAt)) / DAY);
    if (i >= 0 && i < 14) rel[i].n++;
  });

  chartsEl.innerHTML =
    columnChart("due", "Deadlines ahead", `Open requests by deadline day, next 14 days${later ? ` (${later} due later)` : ""}`, due, "request") +
    columnChart("rel", "Released per day", "Requests released in the last 14 days", rel, "release") +
    barChart("office", "Requests by office", "Open requests, busiest offices first", ranked(open, "office"), "request") +
    barChart("type", "Requests by type", "Open requests, most common first", ranked(open, "type"), "request");
}

function render() {
  const active = withTiming().filter((r) => !r.archived);
  renderStrip(active);
  renderStats(active);
  renderCharts(active);
}

// ---- Tooltip (hover or keyboard focus) ----
const tip = document.createElement("div");
tip.className = "chart-tip"; tip.hidden = true; tip.setAttribute("role", "tooltip");
document.body.appendChild(tip);
function showTip(el) {
  const [a, b] = el.dataset.tip.split("|");
  tip.innerHTML = `<span>${a}</span><b>${b}</b>`; tip.hidden = false;
  const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
  const x = Math.min(innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2));
  const y = r.top - t.height - 8 < 8 ? r.bottom + 8 : r.top - t.height - 8;
  tip.style.left = x + "px"; tip.style.top = y + "px";
}
chartsEl.addEventListener("mouseover", (e) => { const t = e.target.closest("[data-tip]"); t ? showTip(t) : (tip.hidden = true); });
chartsEl.addEventListener("mouseleave", () => (tip.hidden = true));
chartsEl.addEventListener("focusin", (e) => { const t = e.target.closest("[data-tip]"); if (t) showTip(t); });
chartsEl.addEventListener("focusout", () => (tip.hidden = true));

const urgentList = () => withTiming().filter((r) => isOpen(r) && !r.archived);

// recalculate, then let the priority alerts look at the list
function refresh() {
  render();
  REQAlerts.check(urgentList(), { onReview });
}

// "Review urgent requests": the Manager goes to the review queue, everyone else is taken to the priority cards
function onReview(urgent) {
  if (REQ.currentRole() === "manager" && urgent[0]) {
    window.location.href = REQ.route("review") + "?ref=" + encodeURIComponent(urgent[0].ref);
    return;
  }
  const u = statsEl.querySelector(".stat.urgent");
  statsEl.scrollIntoView({ behavior: "smooth", block: "center" });
  if (u) { u.classList.remove("flash"); void u.offsetWidth; u.classList.add("flash"); }
}

$("reportBtn").addEventListener("click", () => REQReport.open());

// ---- Start ----
(async function start() {
  renderSkeleton();
  const [data] = await Promise.all([loadRequests(), wait(CONFIG.SKELETON_MS)]);
  requests = data;
  render();
  $("content").setAttribute("aria-busy", "false");
  REQAlerts.check(urgentList(), { onReview });

  // keep priorities fresh without a page reload
  setInterval(refresh, CONFIG.REFRESH_SECONDS * 1000);
  // and pick up what other people changed (new requests, reviews, releases)
  REQStore.watch(() => { requests = readRequests(); refresh(); }, 20000);
})();
