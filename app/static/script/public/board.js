// REQSched public board (no login). Reads /api/public/board, nothing else.
//
// What is on the page (kept few on purpose so it is easy to read):
//   Next in line · the 4 priority cards · Status totals · the Queue (the main part)
// The warnings (Urgent, Weekly, Monthly) are one modal with three tabs; the bell in the top bar opens it.
// "Full screen" is for the office TV: it hides the filters, makes everything bigger,
// shows the warnings by itself every now and then, and turns the queue's pages.
// Add ?tv to the address to start in TV layout (for a kiosk browser).
(function () {
  "use strict";

  const CONFIG = {
    API: "../../api/public/board",
    REFRESH_SECONDS: 30,  // recalculate remaining time
    RELOAD_SECONDS: 20,   // fetch fresh data from the server
    LOGO_SRC: "../../../static/img/logo.png", // drop your PNG at static/img/logo.png
    TZ: "Asia/Manila",    // everyone sees the same clock, wherever they are
    TV: {
      FIRST_WARNING_SECONDS: 8, // after entering full screen, before the first warning
      WARNING_EVERY_SECONDS: 60, // pause between rounds of warnings
      WARNING_SHOW_SECONDS: 12,  // how long each warning stays on screen
      WARNING_MAX_ROWS: 6,       // rows shown in a warning on the TV ("+N more" after that)
      PAGE_SECONDS: 10,          // how long each page of the queue stays
    },
  };

  const H = 36e5;
  const PRIORITIES = {
    urgent: { label: "Urgent", hint: "Overdue or 1 day or less" },
    high:   { label: "High",   hint: "2 to 3 days left" },
    medium: { label: "Medium", hint: "4 to 7 days left" },
    low:    { label: "Low",    hint: "More than 7 days left" },
  };
  // Warning windows are cumulative and include overdue requests.
  const WINDOWS = {
    day:   { hours: 24,  title: "Urgent", tab: "Urgent",          modal: "Urgent requests", hint: "Overdue or due within 24 hours", soon: "Due within 24 hours",
             note: "These need action first. Offices can follow them on this board." },
    week:  { hours: 168, title: "Weekly warning", tab: "Weekly",  modal: "Weekly warning",  hint: "Due within the next 7 days",     soon: "Due within 7 days",
             note: "Plan ahead: these are due this week." },
    month: { hours: 720, title: "Monthly warning", tab: "Monthly", modal: "Monthly warning", hint: "Due within the next 30 days",    soon: "Due within 30 days",
             note: "A heads-up on what is coming this month." },
  };
  const ICONS = {
    day:   '<path d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"/>',
    week:  '<path d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5"/>',
    month: '<path d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>',
    flag:  '<path d="M3 3v1.5M3 21v-6m0 0 2.77-.693a9 9 0 0 1 6.208.682l.108.054a9 9 0 0 0 6.086.71l3.114-.732a48.524 48.524 0 0 1-.005-10.499l-3.11.732a9 9 0 0 1-6.085-.711l-.108-.054a9 9 0 0 0-6.208-.682L3 4.5M3 15V4.5"/>',
    ok:    '<path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>',
  };
  const FS_IN = "M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15";
  const FS_OUT = "M9 9V4.5M9 9H4.5M9 9 3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5 5.25 5.25";
  const svg = (paths) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const el = {
    page: $("page"), next: $("next"), stats: $("stats"), statusCard: $("statusCard"), rows: $("rows"), status: $("status"), clock: $("clock"),
    q: $("search"), office: $("officeFilter"), type: $("typeFilter"), pri: $("priorityFilter"), reset: $("resetBtn"),
    qScroll: $("qScroll"), qPage: $("qPage"), qSub: $("qSub"),
    dlg: $("warnDlg"), wdBar: $("wdBar"), wdIco: $("wdIco"), wdTitle: $("wdTitle"), wdSub: $("wdSub"), wdBody: $("wdBody"), wdTabs: $("wdTabs"),
    bell: $("bellBtn"), bellN: $("bellN"),
    fsBtn: $("fsBtn"), fsIcon: $("fsIcon"), fsLabel: $("fsLabel"),
  };

  const esc = (t) => { const d = document.createElement("div"); d.textContent = t == null ? "" : String(t); return d.innerHTML; };
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const store = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } },
  };

  let requests = [];
  let summary = null; // totals from the server: pending / ongoing / completed and how completed ones were released
  let skew = 0; // server time minus this device's time
  const nowMs = () => Date.now() + skew;
  const filters = { q: "", office: "", type: "", priority: "" };
  const isFiltered = () => !!(filters.q.trim() || filters.office || filters.type || filters.priority);

  // ---------- rules (same as the staff dashboard) ----------
  function priorityOf(ms, mode) {
    const h = ms / H;
    const auto = h <= 24 ? "urgent" : h <= 72 ? "high" : h <= 168 ? "medium" : "low";
    if (mode === "urgent") return "urgent";
    if (mode === "notUrgent" && auto === "urgent") return "high";
    return auto;
  }

  function remainingText(ms) {
    const mins = Math.floor(Math.abs(ms) / 6e4), hours = Math.floor(mins / 60), days = Math.floor(hours / 24);
    const t = days >= 1 ? `${days}d ${hours % 24}h` : hours >= 1 ? `${hours}h ${mins % 60}m` : `${Math.max(mins, 1)}m`;
    return ms < 0 ? `Overdue by ${t}` : `${t} left`;
  }

  const dateFmt = new Intl.DateTimeFormat("en-US", { timeZone: CONFIG.TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const clockFmt = new Intl.DateTimeFormat("en-US", { timeZone: CONFIG.TZ, weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const tickClock = () => {
    const p = Object.fromEntries(clockFmt.formatToParts(new Date(nowMs())).map((x) => [x.type, x.value]));
    $("cDate").textContent = `${p.weekday}, ${p.month} ${p.day}, ${p.year}`;
    $("cTime").textContent = `${p.hour}:${p.minute} ${p.dayPeriod}`;
  };

  // "Today, 5:00 PM" / "Tomorrow, 10:00 AM" / "Dec 21, 12:00 PM"
  const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: CONFIG.TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: CONFIG.TZ, hour: "numeric", minute: "2-digit" });
  const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: CONFIG.TZ, weekday: "long" });
  function friendlyDue(ms) {
    const day = (t) => Date.parse(keyFmt.format(new Date(t)) + "T00:00:00Z");
    const diff = Math.round((day(ms) - day(nowMs())) / 864e5);
    const label = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday"
      : diff > 1 && diff < 7 ? dayFmt.format(new Date(ms)) : dateFmt.format(new Date(ms)).replace(/,\s*\d.*$/, "");
    return { label, time: timeFmt.format(new Date(ms)), text: `${label}, ${timeFmt.format(new Date(ms))}` };
  }

  function timed() {
    const now = nowMs();
    return requests
      .map((r) => { const msLeft = r.deadline - now; return { ...r, msLeft, priority: priorityOf(msLeft, r.priorityMode) }; })
      .sort((a, b) => a.msLeft - b.msLeft)
      .map((r, i) => ({ ...r, pos: i + 1 })); // place in the queue: nearest deadline is #1
  }
  const inWindow = (r, w) => r.msLeft <= WINDOWS[w].hours * H;
  const inWindowList = (all, w) => all.filter((r) => inWindow(r, w));

  // ---------- render ----------
  const statusPill = (r) => `<span class="pill ${r.status === "On-going" ? "ongoing" : "pending"}"><i></i>${esc(r.status)}</span>`;

  // 1. next in line (the dark highlight card)
  function renderNext(all) {
    if (!all.length) {
      el.next.className = "hero empty";
      el.next.innerHTML = `<div class="h-top"><span class="h-ico">${svg(ICONS.ok)}</span><span class="eyebrow">Queue</span></div>
        <strong class="ref">All clear</strong><span class="office">No pending or on-going requests right now.</span>`;
      return;
    }
    const r = all[0];
    el.next.className = "hero " + r.priority;
    el.next.innerHTML = `
      <div class="h-top">
        <span class="h-ico">${svg(ICONS.flag)}</span>
        <span class="eyebrow">${r.msLeft < 0 ? "Overdue, first in line" : "Next in line"}</span>
        <span class="h-badge ${r.priority}"><i></i>${PRIORITIES[r.priority].label}</span>
      </div>
      <strong class="ref">${esc(r.ref)}</strong>
      <span class="office">${esc(r.office)}</span>
      <div class="h-time"><strong>${remainingText(r.msLeft)}</strong></div>
      ${all.length > 1 ? `<ol class="h-next" aria-label="Following in the queue">${all.slice(1, 3).map((n) => `
        <li class="${n.priority}"><span class="n">${n.pos}</span><b>${esc(n.ref)}</b><em>${esc(n.office)}</em><span class="t">${remainingText(n.msLeft)}</span></li>`).join("")}</ol>` : ""}
      <div class="h-foot"><span>Due ${esc(friendlyDue(r.deadline).text)}</span><span>${esc(r.type)} &middot; ${esc(r.status)}</span></div>`;
  }

  // the four priority cards (click one to filter the queue, click again to clear)
  const PRIO_ICON = { urgent: ICONS.day, high: ICONS.flag, medium: ICONS.month, low: ICONS.ok };
  function renderStats(all) {
    el.stats.innerHTML = Object.entries(PRIORITIES).map(([k, p]) => {
      const n = all.filter((r) => r.priority === k).length;
      return `
        <button type="button" class="stat ${k}" data-priority="${k}" aria-pressed="${filters.priority === k}">
          <span class="s-top"><span class="s-ico">${svg(PRIO_ICON[k])}</span><span class="s-name">${p.label}</span></span>
          <strong>${n}</strong>
          <span class="s-unit">${n === 1 ? "request" : "requests"}</span>
          <small>${p.hint}</small>
        </button>`;
    }).join("");
  }

  // status totals with small bars
  function renderStatus(all) {
    const s = summary || { pending: all.filter((r) => r.status !== "On-going").length, ongoing: all.filter((r) => r.status === "On-going").length, completed: 0, released: {} };
    const rel = s.released || {};
    const total = Math.max(1, s.pending + s.ongoing + s.completed);
    const row = (cls, label, n, extra) => `
      <div class="st-row ${cls}">
        <div class="st-top"><span class="st-dot"></span><span class="st-label">${label}</span><b>${n}</b></div>
        <div class="st-bar"><i style="width:${Math.round((n / total) * 100)}%"></i></div>${extra || ""}
      </div>`;
    el.statusCard.innerHTML = `<div class="card-head"><h2>Status</h2><span>${plural(s.pending + s.ongoing + s.completed, "request")} in all</span></div>` +
      row("pending", "Pending", s.pending) + row("ongoing", "On-going", s.ongoing) +
      row("complete", "Completed", s.completed, `<small class="st-via">${rel.link || 0} Download &middot; ${rel.email || 0} Email &middot; ${rel.hand || 0} On hand</small>`);
  }

  // the bell in the top bar: how many are overdue or due within 24 hours
  function paintBell(all) {
    const n = inWindowList(all, "day").length;
    el.bellN.hidden = !n; el.bellN.textContent = n;
    el.bell.classList.toggle("alert", n > 0);
  }

  // 8. the queue. In TV mode it is shown a page at a time.
  let tvPage = 0, rowPx = 0, lastShown = [];
  function renderRows(all) {
    const q = filters.q.trim().toLowerCase();
    const shown = all.filter((r) =>
      (!q || r.ref.toLowerCase().includes(q) || r.office.toLowerCase().includes(q)) &&
      (!filters.office || r.office === filters.office) &&
      (!filters.type || r.type === filters.type) &&
      (!filters.priority || r.priority === filters.priority));
    lastShown = shown;
    el.reset.disabled = !isFiltered();
    el.qSub.textContent = isFiltered() ? `${shown.length} of ${plural(all.length, "request")} match` : `${plural(all.length, "request")}, nearest deadline first`;

    if (!shown.length) {
      el.qPage.hidden = true;
      el.rows.innerHTML = `<tr><td colspan="7" class="empty">${requests.length ? "No requests match your search or filters." : "There are no pending or on-going requests right now."}
        ${isFiltered() ? '<br /><button type="button" id="clearFilters">Clear filters</button>' : ""}</td></tr>`;
      return;
    }

    let list = shown;
    if (tv) {
      const per = pageSize();
      const pages = Math.max(1, Math.ceil(shown.length / per));
      if (tvPage >= pages) tvPage = 0;
      list = shown.slice(tvPage * per, tvPage * per + per);
      el.qPage.hidden = pages < 2;
      el.qPage.textContent = `Page ${tvPage + 1} of ${pages}`;
    } else {
      el.qPage.hidden = true;
    }

    el.rows.innerHTML = list.map((r) => `
      <tr class="${r.priority}${r.pos === 1 ? " first" : ""}">
        <td class="q"><span class="qn" title="Place in the queue">${r.pos}</span></td>
        <td><span class="pill ${r.priority}"><i></i>${PRIORITIES[r.priority].label}</span></td>
        <td class="ref">${esc(r.ref)}<small class="sub-office">${esc(r.office)}</small></td>
        <td class="office">${esc(r.office)}</td>
        <td>${esc(r.type)}</td>
        <td>${statusPill(r)}</td>
        <td class="when"><b>${remainingText(r.msLeft)}</b><small>Due ${esc(friendlyDue(r.deadline).text)}</small></td>
      </tr>`).join("");
    const first = el.rows.querySelector("tr");
    if (first && first.offsetHeight) rowPx = first.offsetHeight;
  }

  // how many rows fit on one TV screen (measured from the real row height)
  function pageSize() {
    const remPx = parseFloat(getComputedStyle(root).fontSize) || 16;
    const row = rowPx || remPx * 3.5;
    const head = el.qScroll.querySelector("thead").offsetHeight || remPx * 2.4;
    return Math.max(3, Math.floor((el.qScroll.clientHeight - head) / row));
  }

  function render() {
    const all = timed();
    renderNext(all); renderStats(all); renderStatus(all); renderRows(all); paintBell(all);
    const u = inWindowList(all, "day").length;
    document.title = (u ? `(${u} urgent) ` : "") + "REQSched | Public Request Board";
    if (el.dlg.open && current) fillModal(current.w, current.auto);
  }

  function skeleton() {
    el.next.className = "hero"; el.next.innerHTML = '<span class="sk" style="width:60%;height:1rem;opacity:.3"></span><span class="sk" style="width:35%;margin-top:.75rem;opacity:.3"></span>';
    el.stats.innerHTML = [1, 2, 3, 4].map(() => '<div class="stat" aria-hidden="true"><span class="sk" style="width:50%"></span><span class="sk" style="width:30%;height:1.4rem;margin-top:.8rem"></span></div>').join("");
    el.statusCard.innerHTML = '<span class="sk" style="width:40%"></span>';
    el.rows.innerHTML = Array.from({ length: 6 }, () => '<tr aria-hidden="true">' + Array.from({ length: 7 }, () => '<td><span class="sk" style="width:80%"></span></td>').join("") + "</tr>").join("");
  }

  // ---------- warning modal ----------
  let current = null;   // { w, auto } while the modal is open
  let autoDone = null;  // resolves when an automatic warning closes

  function fillModal(w, auto) {
    const W = WINDOWS[w];
    const all = timed();
    const list = inWindowList(all, w);
    el.wdTabs.hidden = !!auto; // on the TV each warning is shown by itself, no tabs
    el.wdTabs.innerHTML = Object.keys(WINDOWS).map((k) => `<button type="button" role="tab" class="wd-tab ${k}" data-w="${k}" aria-selected="${k === w}">${WINDOWS[k].tab}<span>${inWindowList(all, k).length}</span></button>`).join("");
    const over = list.filter((r) => r.msLeft < 0), soon = list.filter((r) => r.msLeft >= 0);
    const max = auto ? CONFIG.TV.WARNING_MAX_ROWS : Infinity;
    let budget = max;
    const row = (r) => {
      budget--;
      return `
      <div class="wd-row ${r.priority}">
        <span class="pill ${r.priority}"><i></i>${PRIORITIES[r.priority].label}</span>
        <div class="main"><b>${esc(r.ref)}</b><span>${esc(r.office)}</span></div>
        <div class="left">${remainingText(r.msLeft)}<small>Due ${esc(friendlyDue(r.deadline).text)}</small></div>
      </div>`;
    };
    const group = (cls, label, items) => {
      const rows = [];
      for (const r of items) { if (budget <= 0) break; rows.push(row(r)); }
      return rows.length ? `<p class="wd-group ${cls}">${label} · ${items.length}</p>${rows.join("")}` : "";
    };

    el.dlg.className = "dlg " + (list.length ? w : "clear");
    el.wdIco.innerHTML = svg(list.length ? ICONS[w] : ICONS.ok);
    el.wdTitle.textContent = W.modal;
    if (!list.length) {
      el.wdSub.textContent = "All clear";
      el.wdBody.innerHTML = `<div class="wd-empty">${svg(ICONS.ok)}<p>Nothing is overdue or due in this period.</p></div>`;
      return;
    }
    el.wdSub.textContent = `${plural(list.length, "request")} ${over.length ? `overdue or ${W.soon.toLowerCase()}` : W.soon.toLowerCase()}`;
    const hidden = list.length - Math.min(list.length, max);
    const keep = el.wdBody.scrollTop;
    el.wdBody.innerHTML =
      group("over", "Overdue", over) + group("", W.soon, soon) +
      (hidden > 0 ? `<p class="wd-more">+ ${plural(hidden, "more request")}. See the queue.</p>` : "") +
      `<p class="wd-note">${W.note}</p>`;
    el.wdBody.scrollTop = keep;
  }

  // opens the modal; with auto it closes itself and returns a promise for when it is done
  function openWarning(w, auto) {
    if (el.dlg.open) return Promise.resolve();
    current = { w, auto: !!auto };
    fillModal(w, !!auto);
    el.wdBody.scrollTop = 0;
    el.wdBar.hidden = !auto;
    if (auto) {
      el.wdBar.style.setProperty("--dur", CONFIG.TV.WARNING_SHOW_SECONDS + "s");
      el.wdBar.style.animation = "none"; void el.wdBar.offsetWidth; el.wdBar.style.animation = ""; // restart the countdown line
    }
    el.dlg.showModal();
    if (auto) sound.play(w === "day" ? "alert" : "info");
    el.dlg.querySelector(".btn").focus({ preventScroll: true });
    return new Promise((done) => {
      let t = null;
      const finish = () => { clearTimeout(t); el.dlg.removeEventListener("close", finish); current = null; done(); };
      el.dlg.addEventListener("close", finish);
      if (auto) t = setTimeout(() => { if (el.dlg.open) el.dlg.close(); }, CONFIG.TV.WARNING_SHOW_SECONDS * 1000);
    });
  }

  el.dlg.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-w]");
    if (tab && current) { current.w = tab.dataset.w; fillModal(current.w, false); el.wdBody.scrollTop = 0; return; }
    if (e.target.closest("[data-close]") || e.target === el.dlg) el.dlg.close(); // button or the dark area outside
  });
  // the bell opens the first tab that has something in it
  el.bell.addEventListener("click", () => {
    const all = timed();
    openWarning(["day", "week", "month"].find((w) => inWindowList(all, w).length) || "day", false);
  });
  // priority cards filter the queue
  el.stats.addEventListener("click", (e) => {
    const c = e.target.closest("[data-priority]"); if (!c || tv) return;
    filters.priority = filters.priority === c.dataset.priority ? "" : c.dataset.priority;
    syncControls(); render();
  });

  // The first time someone opens the board with something urgent, or when a request just turned
  // urgent while the board is open, the Urgent modal opens by itself (once per visit).
  let knownUrgent = null;
  function maybeAutoOpen(all) {
    const urgent = inWindowList(all, "day");
    const fresh = urgent.filter((r) => !knownUrgent || !knownUrgent.has(r.ref));
    const first = knownUrgent === null;
    knownUrgent = new Set(urgent.map((r) => r.ref));
    if (tv || el.dlg.open || !urgent.length) return;
    if ((first && store.get("reqsched.public.warned") !== "1") || (!first && fresh.length)) {
      store.set("reqsched.public.warned", "1");
      openWarning("day", false);
    }
  }


  // ---------- sound ----------
  // Made with the browser's Web Audio (no audio files). Browsers only allow sound after the first
  // click or key press on the page, so a sound that is blocked waits for it (Full screen counts as a click).
  //   new request -> chime · request turned Urgent / is overdue -> siren · High -> two rising tones
  //   request completed (left the board) -> success jingle · a warning opening on its own -> tone
  const SND_ON = "M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z";
  const SND_OFF = "M17.25 9.75 19.5 12m0 0 2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6 4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z";
  const sound = (function () {
    const KEY = "reqsched.public.sound";
    const lget = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
    let on = lget() !== "0", ctx = null, waiting = null, armed = false, playedAt = 0, lockedAtDown = true;
    const btn = $("soundBtn"), ico = $("soundIcon");
    const lbl = $("soundLabel");
    // Browsers keep a page silent until someone clicks or presses a key on it. Until then the button says
    // "Enable sound" (and pulses); the click that enables it must NOT also count as a click to mute.
    const locked = () => !ctx || ctx.state !== "running";
    const paint = () => {
      const needsClick = on && locked();
      ico.setAttribute("d", on ? SND_ON : SND_OFF);
      lbl.textContent = !on ? "Sound off" : needsClick ? "Enable sound" : "Sound on";
      btn.setAttribute("aria-pressed", String(on && !needsClick));
      btn.title = !on ? "Sound off (M to turn on)" : needsClick ? "Click to let this board make sound" : "Sound on (M to mute)";
      btn.classList.toggle("off", !on); btn.classList.toggle("hint", needsClick);
    };

    const note = (c, out, f, t, len, type, vol) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.03);
    };
    const KINDS = {
      siren:   (c, o, t) => [880, 620, 880, 620, 880, 620].forEach((f, i) => note(c, o, f, t + i * 0.2, 0.18, "square", 0.3)),
      alert:   (c, o, t) => { note(c, o, 660, t, 0.16, "triangle", 0.5); note(c, o, 880, t + 0.16, 0.26, "triangle", 0.5); },
      info:    (c, o, t) => { note(c, o, 784, t, 0.14, "sine", 0.5); note(c, o, 1047, t + 0.14, 0.22, "sine", 0.5); },
      success: (c, o, t) => [523, 659, 784, 1047].forEach((f, i) => note(c, o, f, t + i * 0.09, 0.22, "sine", 0.5)),
    };
    function audio() {
      if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) { ctx = new AC(); ctx.addEventListener("statechange", paint); } }
      return ctx;
    }
    function waitForGesture(run) {
      waiting = { run, at: Date.now() };
      if (armed) return;
      armed = true;
      btn.classList.add("hint"); btn.title = "Click anywhere to let the board make sound";
      const go = () => {
        btn.classList.remove("hint"); paint();
        ["pointerdown", "keydown"].forEach((t) => window.removeEventListener(t, go, true));
        armed = false;
        const w = waiting; waiting = null;
        if (w && Date.now() - w.at < 60000) w.run();
      };
      ["pointerdown", "keydown"].forEach((t) => window.addEventListener(t, go, true));
    }
    function play(kind, force) {
      if (!on && !force) return;
      const c = audio(); if (!c) return;
      const run = () => { playedAt = Date.now(); const m = c.createGain(); m.gain.value = 1; m.connect(c.destination); (KINDS[kind] || KINDS.info)(c, m, c.currentTime + 0.02); };
      if (c.state === "running") return run();
      const again = () => c.resume().then(run);
      waitForGesture(again);
      c.resume().then(() => { if (c.state === "running" && waiting && waiting.run === again) { waiting = null; run(); } }, () => { /* the first click will retry */ });
    }
    function toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) { /* ignore */ }
      if (on) { const c = audio(); if (c) c.resume(); play("info", true); }
      paint();
    }
    // Is the sound locked at the moment of the click? Decided on press, before any unlock runs.
    ["pointerdown", "keydown"].forEach((t) => window.addEventListener(t, () => { lockedAtDown = locked(); }, true));
    btn.addEventListener("click", () => {
      if (on && lockedAtDown) { // this click only unlocked the sound: keep it on and let the person hear it
        lockedAtDown = false;
        const c = audio(); if (c) c.resume().then(() => { paint(); if (Date.now() - playedAt > 500) play("info", true); });
        return;
      }
      toggle();
    });
    audio(); paint();
    // browsers keep a page silent until someone clicks it: the first click anywhere unlocks the sound
    const unlock = () => { const c = audio(); if (c && c.state !== "running") c.resume(); ["pointerdown", "keydown"].forEach((t) => window.removeEventListener(t, unlock, true)); };
    ["pointerdown", "keydown"].forEach((t) => window.addEventListener(t, unlock, true));
    return { play, toggle, isOn: () => on };
  })();

  // what changed between two refreshes decides which sound plays (the first load only sets the baseline)
  let seen = null; // ref -> { urgent }
  function soundForChanges(all) {
    const now = new Map(all.map((r) => [r.ref, { urgent: r.priority === "urgent", high: r.priority === "high" }]));
    if (seen === null) {
      seen = now;
      if ([...now.values()].some((v) => v.urgent)) sound.play("siren"); // already urgent when the board was opened
      return;
    }
    let kind = null;
    const rank = { success: 1, info: 2, alert: 3, siren: 4 };
    const pick = (k) => { if (!kind || rank[k] > rank[kind]) kind = k; };
    now.forEach((v, ref) => {
      const before = seen.get(ref);
      if (!before) pick(v.urgent ? "siren" : v.high ? "alert" : "info");  // a new request
      else if (v.urgent && !before.urgent) pick("siren");                  // it just became urgent
    });
    seen.forEach((v, ref) => { if (!now.has(ref)) pick("success"); });     // completed: gone from the board
    seen = now;
    if (kind) sound.play(kind);
  }

  // ---------- data ----------
  async function load(first) {
    try {
      const res = await fetch(CONFIG.API, { headers: { Accept: "application/json" }, cache: "no-store", credentials: "omit" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      requests = (data.requests || []).map((r) => ({ ...r, deadline: Number(r.deadline) }));
      summary = data.summary || null;
      if (data.now) skew = Number(data.now) - Date.now();
      el.status.hidden = true; el.status.classList.remove("err");
      fillOptions();
      render();
      soundForChanges(timed());
      maybeAutoOpen(timed());
    } catch (e) {
      if (first) { requests = []; render(); }
      el.status.hidden = false; el.status.classList.add("err");
      el.status.textContent = "Could not refresh the board. Showing the last information received. Retrying automatically.";
    } finally {
      el.page.setAttribute("aria-busy", "false");
    }
  }

  function fillOptions() {
    const fill = (sel, key, current) => {
      const vals = [...new Set(requests.map((r) => r[key]))].sort();
      const first = sel.options[0].outerHTML;
      sel.innerHTML = first + vals.map((v) => `<option>${esc(v)}</option>`).join("");
      sel.value = vals.includes(current) ? current : "";
    };
    fill(el.office, "office", filters.office);
    fill(el.type, "type", filters.type);
    filters.office = el.office.value; filters.type = el.type.value;
  }

  // dropdown arrows turn up while a list is open
  (function () {
    const wrap = (sel) => sel.closest(".select");
    const set = (sel, on) => { const w = wrap(sel); if (w) w.classList.toggle("open", on); };
    document.addEventListener("mousedown", (e) => {
      const sel = e.target.closest && e.target.closest("select");
      document.querySelectorAll(".select.open").forEach((w) => { if (!sel || !w.contains(sel)) w.classList.remove("open"); });
      if (sel) { const w = wrap(sel); if (w) w.classList.toggle("open"); }
    }, true);
    document.addEventListener("change", (e) => { if (e.target.matches("select")) set(e.target, false); }, true);
    document.addEventListener("focusout", (e) => { if (e.target.matches && e.target.matches("select")) set(e.target, false); }, true);
    document.addEventListener("keydown", (e) => {
      if (!e.target.matches || !e.target.matches("select")) return;
      if (["Escape", "Enter", "Tab"].includes(e.key)) set(e.target, false);
      else if (e.key === " " || e.key === "F4" || (e.altKey && e.key.startsWith("Arrow"))) set(e.target, !wrap(e.target).classList.contains("open"));
    }, true);
  })();

  // ---------- filters ----------
  function syncControls() { el.q.value = filters.q; el.office.value = filters.office; el.type.value = filters.type; el.pri.value = filters.priority; }
  function resetFilters() { Object.assign(filters, { q: "", office: "", type: "", priority: "" }); syncControls(); render(); }

  el.q.addEventListener("input", () => { filters.q = el.q.value; render(); });
  el.office.addEventListener("change", () => { filters.office = el.office.value; render(); });
  el.type.addEventListener("change", () => { filters.type = el.type.value; render(); });
  el.pri.addEventListener("change", () => { filters.priority = el.pri.value; render(); });
  el.reset.addEventListener("click", resetFilters);
  el.rows.addEventListener("click", (e) => { if (e.target.closest("#clearFilters")) resetFilters(); });

  // ---------- full screen / TV mode ----------
  const forcedTv = new URLSearchParams(location.search).has("tv"); // ?tv: TV layout without the button
  let tv = false, tvTimers = [], tvRun = 0, wake = null, idleTimer = null;
  const canFullscreen = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const inFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

  function paintButton() {
    const on = inFullscreen() || (tv && !forcedTv);
    el.fsIcon.setAttribute("d", on ? FS_OUT : FS_IN);
    el.fsLabel.textContent = on ? "Exit full screen" : "Full screen";
    el.fsBtn.setAttribute("aria-pressed", String(on));
  }

  async function keepAwake() { // keeps the TV from going to sleep
    try { if ("wakeLock" in navigator && !wake) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch (e) { /* not allowed: ignore */ }
  }

  function setTv(on) {
    if (tv === on) return;
    tv = on;
    root.classList.toggle("tv", on);
    tvTimers.forEach((t) => { clearTimeout(t); clearInterval(t); }); tvTimers = []; tvRun++;
    clearTimeout(idleTimer); root.classList.remove("idle");
    if (on) {
      resetFilters();            // the TV always shows everything: no filters
      if (el.dlg.open) el.dlg.close();
      tvPage = 0; render();
      keepAwake();
      tvTimers.push(setInterval(turnPage, CONFIG.TV.PAGE_SECONDS * 1000));
      tvTimers.push(setTimeout(() => warningRound(tvRun), CONFIG.TV.FIRST_WARNING_SECONDS * 1000));
      wakeUp();
    } else {
      if (wake) { wake.release(); wake = null; }
      render();
    }
    paintButton();
  }

  function turnPage() {
    if (el.dlg.open) return;
    const per = pageSize();
    if (lastShown.length <= per) { tvPage = 0; return; }
    const page = el.page;
    page.classList.add("fade");
    setTimeout(() => { tvPage++; renderRows(timed()); page.classList.remove("fade"); }, 250);
  }

  // The TV shows each warning that has something to say, one after another, then waits.
  // Weekly / Monthly are skipped when they would only repeat the list before them.
  async function warningRound(run) {
    if (!tv || run !== tvRun) return;
    if (!el.dlg.open) {
      const all = timed();
      let before = 0;
      for (const w of ["day", "week", "month"]) {
        const n = inWindowList(all, w).length;
        if (n > before) {
          if (!tv || run !== tvRun) return;
          await openWarning(w, true);
          await new Promise((r) => setTimeout(r, 500));
        }
        before = Math.max(before, n);
      }
    }
    if (tv && run === tvRun) tvTimers.push(setTimeout(() => warningRound(run), CONFIG.TV.WARNING_EVERY_SECONDS * 1000));
  }

  // the pointer and the button disappear when nobody touches the TV
  function wakeUp() {
    if (!tv) return;
    root.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (tv) root.classList.add("idle"); }, 4000);
  }
  ["mousemove", "pointerdown", "keydown"].forEach((t) => window.addEventListener(t, wakeUp, { passive: true }));

  function toggleFullscreen() {
    if (inFullscreen()) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      if (!forcedTv) setTv(false);
    } else if (tv && !forcedTv) {
      setTv(false);              // TV layout without real full screen (browser said no)
    } else {
      setTv(true);
      if (canFullscreen) {
        const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
        if (p && p.catch) p.catch(() => { /* the browser said no: TV layout still works */ });
      }
    }
    paintButton();
  }
  el.fsBtn.addEventListener("click", toggleFullscreen);
  // Esc (or the browser's own exit) leaves full screen: bring the filters back too
  ["fullscreenchange", "webkitfullscreenchange"].forEach((t) => document.addEventListener(t, () => {
    if (!inFullscreen() && tv && !forcedTv) setTv(false);
    paintButton();
  }));
  document.addEventListener("keydown", (e) => {
    if ((e.key === "m" || e.key === "M") && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test((e.target.tagName || ""))) sound.toggle();
    if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test((e.target.tagName || ""))) toggleFullscreen();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && tv) keepAwake(); });
  window.addEventListener("resize", () => { if (tv) { rowPx = 0; renderRows(timed()); } });

  // ---------- logo (PNG if present, letter otherwise) ----------
  (function () {
    const img = $("logoImg"), fb = $("logoFb");
    img.onload = () => { img.hidden = false; fb.hidden = true; };
    img.onerror = () => { img.hidden = true; fb.hidden = false; };
    img.src = CONFIG.LOGO_SRC;
  })();

  // ---------- start ----------
  paintButton();
  skeleton(); tickClock(); setInterval(tickClock, 15000);
  if (forcedTv) setTv(true);
  load(true);
  setInterval(() => { if (!document.hidden) render(); }, CONFIG.REFRESH_SECONDS * 1000);
  setInterval(() => { if (!document.hidden) load(false); }, CONFIG.RELOAD_SECONDS * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { load(false); } });
})();