// REQSched request data, shared by the Staff, Manager and Admin pages.
//
// This is a stand-in for the real backend. It keeps the requests and the audit
// log in the browser (localStorage) so a request recorded by Staff shows up for
// the Manager, and a released request leaves the Admin's monitoring board.
//
// sync() pulls the requests from the database; the Manager's actions are saved there too.
// To clear everything saved in this browser, run  REQStore.reset()  in the console.
//
// Load after layout.js.

(function () {
  "use strict";

  const KEY = "reqsched.data.v2"; // v2: old keys held the removed sample data
  const H = 3600000, D = 24 * H;
  let memory = null; // used when localStorage is blocked

  // ---------------- labels ----------------
  const TYPES = [
    { id: "dataset", label: "Dataset" },
    { id: "other", label: "Other data transaction" },
  ];
  const typeLabel = (id) => (TYPES.find((t) => t.id === id) || TYPES[0]).label;

  const OFFICES = [
    "Provincial Agriculture Office", "Provincial Assessor’s Office", "Provincial DRRM Office",
    "Provincial Engineering Office", "Provincial Health Office", "Provincial Social Welfare Office",
    "Provincial Tourism Office", "Provincial Treasurer’s Office",
  ];

  // ---------------- starting data ----------------
  // No sample data: the board starts empty and shows only what is recorded.
  function seed() { return { requests: [], audit: [] }; }

  // ---------------- load / save ----------------
  function load() {
    clearOld(); // drop the sample data older versions saved in this browser
    let data = null;
    try { data = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { data = memory; }
    if (!data || !Array.isArray(data.requests)) { data = seed(); save(data); }
    return data;
  }
  function save(data) {
    memory = data;
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage blocked: memory only */ }
    return data;
  }
  function clearOld() { try { localStorage.removeItem("reqsched.data"); } catch (e) { /* ignore */ } }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } memory = null; return load(); }

  // ---------------- server sync ----------------
  // The database is the source of truth. sync() loads every request from the server into the
  // browser copy (so Staff, Manager, Admin and the public board all see the same thing, on any
  // computer). Returns true when something changed.
  async function sync() {
    if (!(window.REQ && REQ.api)) return false;
    const res = await REQ.api("GET", "/api/requests?scope=all&detail=1");
    if (!res.ok || !Array.isArray(res.data.requests)) return false;
    const data = load();
    const before = JSON.stringify(data.requests);
    // The database is the only source: anything it no longer has (for example after it was
    // emptied) is dropped from this browser too.
    data.requests = res.data.requests.slice().sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
    if (JSON.stringify(data.requests) === before) return false;
    save(data);
    return true;
  }

  // Save a Manager/Staff action on the server first. 404 = the request exists only in this
  // browser, so just the browser copy changes. Any other failure: nothing is changed.
  async function remote(method, url, body, failText) {
    const res = await REQ.api(method, url, body);
    if (res.ok) return { ok: true };
    if (res.status === 404) return { ok: true, local: true };
    const er = res.data && res.data.errors ? Object.values(res.data.errors)[0] : "";
    return { ok: false, error: (res.data && res.data.error) || er || failText || "Please try again." };
  }

  // Archive / restore one request in THIS role's own archive (Staff, Manager and Admin each have one).
  // The request itself never changes. Returns { ok, error }.
  async function archive(ref, on) {
    const out = await remote("POST", `/api/requests/${encodeURIComponent(ref)}/${on ? "archive" : "restore"}`, undefined,
      on ? "It couldn't be archived." : "It couldn't be restored.");
    if (!out.ok) return out;
    const data = load(), x = data.requests.find((q) => q.ref === ref);
    if (x) { if (on) x.archived = Date.now(); else delete x.archived; save(data); }
    return { ok: true };
  }

  // keep a page fresh: re-check the server now and then, and call onChange when something changed
  function watch(onChange, ms) {
    setInterval(async () => { if (!document.hidden && (await sync())) onChange(); }, ms || 20000);
    document.addEventListener("visibilitychange", async () => { if (!document.hidden && (await sync())) onChange(); });
  }

  // add a line to the audit log (newest first)
  function log(data, user, role, action, record) {
    data.audit.unshift({ t: Date.now(), user, role, action, record });
  }

  function nextRef(data) {
    const max = data.requests.reduce((m, r) => Math.max(m, parseInt(String(r.ref).split("-").pop(), 10) || 0), 0);
    return `OPPDC-2026-${String(max + 1).padStart(4, "0")}`;
  }

  // ---------------- dates ----------------
  const pad = (n) => String(n).padStart(2, "0");
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dateShort = (t) => { const d = new Date(t); return `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
  const time12 = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const when = (t) => `${dateShort(t)} · ${time12(t)}`;
  const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const hm = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const parseDT = (date, time) => new Date(`${date}T${time || "00:00"}`).getTime();

  // 1 month after a date, at 5:00 PM
  function dueFrom(date) {
    const [y, m, d] = date.split("-").map(Number);
    const last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(d, last), 17, 0).getTime();
  }

  // 5:00 PM on the date proposed; same as date received = 1 month (same rule as RequestModel::deadlineFrom)
  const deadlineFor = (proposed, received) =>
    proposed > received ? parseDT(proposed, "17:00") : dueFrom(received);
  // "Urgent" when the date proposed is after the date received but less than a month away
  const remark = (proposed, received) =>
    proposed > received && proposed < ymd(dueFrom(received)) ? "Urgent" : "";

  // Priority from the deadline date. Under 1 month (or overdue): urgent. Up to 2 months: high.
  // Up to 3 months: medium. Later: low.
  function band(deadline) {
    const due = ymd(deadline), today = ymd(Date.now());
    const ahead = (n) => {
      const [y, m, d] = today.split("-").map(Number);
      const last = new Date(y, m - 1 + n + 1, 0).getDate();
      return ymd(new Date(y, m - 1 + n, Math.min(d, last)).getTime());
    };
    return due < ahead(1) ? "urgent" : due <= ahead(2) ? "high" : due <= ahead(3) ? "medium" : "low";
  }

  // ---------------- time left and priority ----------------
  // Priority levels come from band() above; the Manager can override Urgent.
  // (the same rules as the Admin board and the Help page)
  const left = (r) => r.deadline - Date.now();
  function fmtLeft(ms) {
    const over = ms < 0, a = Math.abs(ms);
    const d = Math.floor(a / D), h = Math.floor((a % D) / H), m = Math.floor((a % H) / 60000);
    const t = d >= 2 ? `${d}d ${h}h` : `${Math.floor(a / H)}h ${m}m`;
    return over ? `Overdue by ${t}` : `${t} left`;
  }
  function level(r, modeOverride) {
    const ms = left(r), mode = modeOverride || r.priorityMode || "auto";
    const b = band(r.deadline);
    let l = b.charAt(0).toUpperCase() + b.slice(1);
    if (mode === "urgent") l = "Urgent";
    else if (mode === "notUrgent" && l === "Urgent") l = "High";
    return l;
  }
  const priorityPill = (l) => `<span class="pill ${l.toLowerCase()}"><i></i>${l}</span>`;
  const statusPill = (s) => `<span class="pill ${s === "On-going" ? "ongoing" : s === "Complete" ? "complete" : "pending"}"><i></i>${s}</span>`;

  // ---------------- released data files ----------------
  // A request may carry several released files (r.files); older/sample data
  // only ever had one (r.file). This reads either shape as a single list.
  const files = (r) => (Array.isArray(r.files) ? r.files : r.file ? [r.file] : []);

  // ---------------- secure download links (delivery "link") ----------------
  // x.links comes from the server: [{ name, url, expiresAt, expired }]. Shows each link with Copy / Open.
  const abs = (u) => (/^https?:/.test(u) ? u : location.origin + u);
  function linksBlock(x) {
    const list = Array.isArray(x.links) ? x.links : [];
    if (x.delivery !== "link") return "";
    const e = (t) => { const d = document.createElement("div"); d.textContent = t; return d.innerHTML; };
    if (!list.length) return `<p class="dn-label">Secure download link</p><p class="hint">The link isn't available yet. Refresh this page in a moment.</p>`;
    return `<p class="dn-label">Secure download ${list.length > 1 ? "links" : "link"} (valid 7 days)</p>
      <div class="dl-links">${list.map((l, i) => `<div class="dl-link${l.expired ? " expired" : ""}">
        <span class="nm">${e(l.name)}<small title="${e(abs(l.url))}">${e(abs(l.url))}</small></span>
        <button type="button" class="btn btn-outline" data-copy="${i}">Copy link</button>
        <a class="btn btn-outline" href="${e(abs(l.url))}" target="_blank" rel="noopener">Open</a></div>`).join("")}</div>`;
  }
  function bindLinks(root, x) {
    root.addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-copy]"); if (!b) return;
      const url = abs((x.links || [])[Number(b.dataset.copy)].url);
      try { await navigator.clipboard.writeText(url); }
      catch (e) { const t = document.createElement("textarea"); t.value = url; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch (e2) { /* ignore */ } t.remove(); }
      const old = b.textContent; b.textContent = "Copied"; setTimeout(() => { b.textContent = old; }, 1500);
    });
  }

  // one attachment that is a Google Drive link instead of an uploaded file
  function linkItem(a) {
    const u = String(a.link).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    return `<div class="att-item">
        <span class="att-ico">${REQ.icon("document-text")}</span>
        <span class="att-name">Google Drive link<small>${u}</small></span>
        <a class="btn btn-outline btn-sm" href="${u}" target="_blank" rel="noopener noreferrer">Open in Drive</a></div>`;
  }

  window.REQStore = {
    linksBlock, bindLinks, linkItem,
    TYPES, OFFICES, typeLabel,
    load, save, reset, log, nextRef, sync, remote, watch, archive,
    dateShort, time12, when, ymd, hm, parseDT, dueFrom, deadlineFor, remark, band,
    left, fmtLeft, level, priorityPill, statusPill, files,
  };
})();
