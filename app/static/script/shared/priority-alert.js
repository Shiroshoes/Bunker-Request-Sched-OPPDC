// REQSched: priority alerts on the dashboard.
//
//  - Popup ("Urgent and high priority requests"): shown once per login when
//    something is urgent. "Remind me later" snoozes it for 15 minutes.
//  - Small card ("Requests need attention"): shown on later visits, for
//    high-only lists, and when a request turns urgent while the board is open.
//    It dismisses itself after 10 seconds (pauses while the mouse is over it).
//
// The lists come from the request data on the board (shared/request-store.js),
// so they always match what the table shows.
// Load after layout.js. Use:  REQAlerts.check(items, { onReview })
//   items = [{ ref, office, priority: "urgent"|"high"|..., msLeft }]

(function () {
  "use strict";
  const { icon, esc, openDialog, closeDialog, toastHost, raiseHost, getSession } = REQ;

  const SNOOZE_MS = 15 * 60 * 1000;
  const CARD_MS = 10000;
  const K_SEEN = "reqsched.alert.seen";     // login (session.at) that already saw the popup
  const K_SNOOZE = "reqsched.alert.snooze"; // time when "Remind me later" runs out

  const store = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } },
    del: (k) => { try { sessionStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  const loginId = () => String((getSession() || {}).at || "0");

  // "1h 18m left" / "Overdue by 22h 42m" / "2d 1h left"
  function leftText(ms) {
    const over = ms < 0, a = Math.abs(ms);
    const mins = Math.floor(a / 6e4), hours = Math.floor(mins / 60), days = Math.floor(hours / 24);
    const t = days >= 2 ? `${days}d ${hours % 24}h` : hours >= 1 ? `${hours}h ${mins % 60}m` : `${Math.max(mins, 1)}m`;
    return over ? `Overdue by ${t}` : `${t} left`;
  }
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  // the same time, written so the voice reads it naturally
  function leftSpoken(ms) {
    const over = ms < 0, a = Math.abs(ms);
    const mins = Math.floor(a / 6e4), hours = Math.floor(mins / 60), days = Math.floor(hours / 24);
    const t = days >= 2 ? `${plural(days, "day")} ${plural(hours % 24, "hour")}`
      : hours >= 1 ? `${plural(hours, "hour")} ${plural(mins % 60, "minute")}` : plural(Math.max(mins, 1), "minute");
    return over ? `overdue by ${t}` : `${t} left`;
  }
  const sound = () => {}; // sound and voice announcements were removed
  const say = () => {};

  // what the voice says for the popup
  function announcement(urgent, high) {
    const first = urgent[0] || high[0];
    const parts = [`Attention. ${plural(urgent.length, "urgent request")} and ${plural(high.length, "high priority request")} need action.`];
    parts.push(`The most urgent is ${REQSound.spoken(first.ref)} from the ${first.office}, ${leftSpoken(first.msLeft)}.`);
    parts.push("Please review them now.");
    return parts.join(" ");
  }

  // ---------------- reminder schedule ----------------
  // Due today or overdue (or marked urgent by the Manager): every login.
  // Within a week: every 3 days. Within a month: every week.
  const K_WARNED = "reqsched.alert.warned"; // { ref: day last warned }, kept in this browser
  function dueForWarning(items) {
    const S = REQStore, now = Date.now(), today = S.ymd(now);
    const day = (d) => Date.parse(d) / 864e5;
    let warned = {};
    try { warned = JSON.parse(localStorage.getItem(K_WARNED)) || {}; } catch (e) { /* ignore */ }
    const out = items.filter((r) => {
      const due = S.ymd(now + r.msLeft);
      if (due <= today || r.priorityMode === "urgent") return true;
      const every = day(due) - day(today) <= 7 ? 3 : now + r.msLeft <= S.dueFrom(today) ? 7 : 0;
      if (!every) return false;
      const last = warned[r.ref];
      if (last && last !== today && day(today) - day(last) < every) return false;
      warned[r.ref] = today;
      return true;
    });
    try { localStorage.setItem(K_WARNED, JSON.stringify(warned)); } catch (e) { /* ignore */ }
    return out;
  }

  let known = null;      // urgent refs already announced
  let popup = null;
  let cardEl = null;

  // ---------------- popup ----------------
  function showPopup(urgent, high, onReview) {
    if (popup && popup.open) return;
    const total = urgent.length + high.length;
    const row = (r, cls) => `
      <div class="ua-row ${cls}">
        <span class="pill ${cls}"><i></i>${cls === "urgent" ? "Urgent" : "High"}</span>
        <div class="ua-main"><b>${esc(r.ref)}</b><span>${esc(r.office)}</span></div>
        <span class="ua-left">${esc(leftText(r.msLeft))}</span>
      </div>`;
    const admin = REQ.currentRole() === "admin";
    const voice = false;

    if (!popup) {
      popup = document.createElement("dialog");
      popup.className = "dlg dlg-urgent";
      popup.setAttribute("aria-labelledby", "uaTitle");
      document.body.appendChild(popup);
      popup.addEventListener("close", REQ.lockScroll);
    }
    popup.innerHTML = `
      <div class="ua-head">
        <span class="ua-ico">${icon("exclamation-triangle")}</span>
        <div><h3 id="uaTitle">Urgent requests</h3>
          <p>${plural(total, "request")} ${total === 1 ? "needs" : "need"} action. Do these first.</p></div>
        ${voice ? `<button type="button" class="ac-x ua-speak" data-act="speak" aria-label="Read this out loud" title="Read out loud">${icon("speaker-wave")}</button>` : ""}
      </div>
      <div class="ua-body">
        ${urgent.length ? `<p class="ua-group urgent">Urgent · ${urgent.length}</p>${urgent.map((r) => row(r, "urgent")).join("")}` : ""}
        ${high.length ? `<p class="ua-group high">High · ${high.length}</p>${high.map((r) => row(r, "high")).join("")}` : ""}
        <p class="ua-note">${admin
          ? "Requesting offices can see these on the public board. Make sure the Manager updates the status as soon as work starts."
          : "Requesting offices can see these on the public board. Update the status as soon as work starts."}</p>
      </div>
      <div class="dlg-foot">
        <button type="button" class="btn btn-outline" data-act="later">Remind me later</button>
        <button type="button" class="btn btn-primary" data-act="review">Review urgent requests</button>
      </div>`;

    let acted = false;
    const later = () => { store.set(K_SNOOZE, String(Date.now() + SNOOZE_MS)); };
    popup.onclick = (e) => {
      const act = e.target.closest("[data-act]");
      if (act && act.dataset.act === "speak") { REQSound.speak(announcement(urgent, high), { force: true }); return; }
      if (act && act.dataset.act === "review") { acted = true; store.del(K_SNOOZE); closeDialog(popup); if (window.REQSound) REQSound.stop(); onReview && onReview(urgent); }
      else if ((act && act.dataset.act === "later") || e.target === popup) { acted = true; later(); closeDialog(popup); if (window.REQSound) REQSound.stop(); }
    };
    popup.oncancel = () => { if (!acted) later(); if (window.REQSound) REQSound.stop(); }; // Esc counts as "remind me later"

    store.set(K_SEEN, loginId());
    openDialog(popup);
    popup.querySelector('[data-act="review"]').focus();
    sound("siren");                                    // the warning sound first,
    if (window.REQSound) say(announcement(urgent, high), 1000); // then the voice
  }

  // ---------------- small card ----------------
  function showCard(urgent, high, items) {
    if (cardEl && cardEl.isConnected) cardEl.remove();
    const overdue = items.filter((r) => r.msLeft < 0).length;
    const upcoming = items.filter((r) => r.msLeft >= 0).sort((a, b) => a.msLeft - b.msLeft)[0];
    const parts = [];
    if (overdue) parts.push(`${plural(overdue, "request")} ${overdue === 1 ? "is" : "are"} overdue`);
    if (upcoming) parts.push(`${overdue ? "the " : "The "}nearest deadline is in ${leftText(upcoming.msLeft).replace(" left", "")}`);
    const note = (parts.join(" and ") || "").replace(/^./, (c) => c.toUpperCase());

    const el = document.createElement("div");
    el.className = "alert-card";
    el.setAttribute("role", "status");
    el.innerHTML = `
      <div class="ac-head">
        <span class="ua-ico">${icon("exclamation-triangle")}</span>
        <div><strong>Requests need attention</strong><small>Priority alert</small></div>
        <button type="button" class="ac-x" aria-label="Dismiss">${icon("x-mark")}</button>
      </div>
      <div class="ac-lines">
        ${urgent.length ? `<div class="ac-line urgent"><span class="pill urgent"><i></i>Urgent</span>${plural(urgent.length, "request")}</div>` : ""}
        ${high.length ? `<div class="ac-line high"><span class="pill high"><i></i>High</span>${plural(high.length, "request")}</div>` : ""}
      </div>
      <p class="ac-note">${note ? esc(note) + ". " : ""}See the board below for details.</p>`;
    el.style.setProperty("--dur", CARD_MS + "ms");

    let timer, started, left = CARD_MS;
    const close = () => {
      clearTimeout(timer);
      el.classList.add("leaving");
      setTimeout(() => { el.remove(); const h = toastHost(); if (!h.children.length) { try { h.hidePopover(); } catch (e) { /* ignore */ } } }, 220);
    };
    const run = () => { started = Date.now(); timer = setTimeout(close, left); el.classList.remove("paused"); };
    el.addEventListener("mouseenter", () => { clearTimeout(timer); left -= Date.now() - started; el.classList.add("paused"); });
    el.addEventListener("mouseleave", run);
    el.querySelector(".ac-x").onclick = close;

    toastHost().prepend(el);
    raiseHost();
    cardEl = el;
    run();
    sound("alert");
    say(`${urgent.length ? plural(urgent.length, "urgent request") : ""}${urgent.length && high.length ? " and " : ""}${high.length ? plural(high.length, "high priority request") : ""} need${urgent.length + high.length === 1 ? "s" : ""} attention.`, 500);
  }

  // ---------------- main entry ----------------
  function check(items, opts) {
    const onReview = opts && opts.onReview;
    const receiver = REQ.currentRole() === "staff";
    const original = (r) => ({ ...r, priority: r.priorityMode === "urgent" || (r.msLeft <= 864e5 && r.priorityMode !== "notUrgent") ? "urgent"
      : r.msLeft <= 3 * 864e5 ? "high" : "" });
    const list = (receiver ? items.map(original).filter((r) => r.priority) : dueForWarning(items.filter((r) => r.priority === "urgent")))
      .sort((a, b) => a.msLeft - b.msLeft);
    const urgent = list.filter((r) => r.priority === "urgent");
    const high = list.filter((r) => r.priority === "high"); // Staff only
    const flagged = [...urgent, ...high];
    const first = known === null;
    const fresh = urgent.filter((r) => !known || !known.has(r.ref));
    known = new Set(urgent.map((r) => r.ref));
    if (!flagged.length) return;

    const seen = store.get(K_SEEN) === loginId();
    const snoozeUntil = Number(store.get(K_SNOOZE) || 0);
    const snoozed = snoozeUntil > Date.now();
    const popupOpen = popup && popup.open;
    if (popupOpen) return;

    // 1) first look after logging in with something urgent: the popup
    // 2) "Remind me later" ran out: the popup again
    if ((!seen && (urgent.length || !receiver)) || (urgent.length && snoozeUntil && !snoozed)) {
      store.del(K_SNOOZE);
      return showPopup(urgent, high, onReview);
    }
    if (snoozed) return;
    // 3) otherwise the small card: on a new visit, or when something just turned urgent
    if (first || fresh.length) showCard(urgent, high, flagged);
  }

  window.REQAlerts = { check };
})();
