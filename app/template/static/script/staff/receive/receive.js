// REQSched Staff: New Request
// Records a request and forwards it to the Manager (status: Pending).
// TODO: send it to the API instead of the sample store.

(function () {
  "use strict";
  const { esc, toast, route } = REQ;
  const S = REQStore;
  const $ = (id) => document.getElementById(id);

  const TYPE_HINT = {
    dataset: "A set of records or figures, such as a spreadsheet or table.",
    other: "Anything else: maps, certified copies, agreements, reports.",
  };

  $("content").setAttribute("aria-busy", "false");
  $("cancelBtn").href = route("submissions");

  $("officeList").innerHTML = S.OFFICES.map((o) => `<option value="${esc(o)}"></option>`).join("");
  $("typePick").innerHTML = S.TYPES.map((t, i) => `
    <label class="type-opt"><input type="radio" name="type" value="${t.id}"${i === 0 ? " checked" : ""} />
      <b>${esc(t.label)}</b><span>${esc(TYPE_HINT[t.id] || "")}</span></label>`).join("");

  // the earliest deadline is today
  const today = S.ymd(Date.now());
  $("date").min = today;

  $("desc").addEventListener("input", () => { $("descCount").textContent = $("desc").value.length; clear("desc"); });
  ["office", "date"].forEach((id) => $(id).addEventListener("input", () => clear(id)));

  function bad(id, msg) {
    const e = $(id + "Err");
    e.textContent = msg; e.hidden = !msg;
    $(id).classList.toggle("invalid", !!msg);
  }
  const clear = (id) => bad(id, "");

  $("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const office = $("office").value.trim();
    const desc = $("desc").value.trim();
    const date = $("date").value;
    const dl = date ? S.parseDT(date, $("time").value) : NaN;

    bad("office", office ? "" : "Please enter the requesting office.");
    bad("desc", desc ? "" : "Please describe what is being requested.");
    bad("date", !date ? "Please choose a deadline date." : date < today ? "The deadline can't be in the past." : "");
    if (!office || !desc || !date || date < today) {
      const first = document.querySelector(".input.invalid");
      if (first) first.focus();
      return;
    }

    const data = S.load();
    const ref = S.nextRef(data);
    const now = Date.now();
    data.requests.push({
      ref, office, type: document.querySelector('input[name="type"]:checked').value, status: "Pending",
      contact: $("contact").value.trim(), desc, sensitive: $("sensitive").checked,
      received: now, deadline: dl,
      timeline: [{ t: now, text: "Request recorded by Staff" }, { t: now + 1, text: "Forwarded to Manager for review" }],
    });
    S.log(data, "Staff", "Receiving", "Recorded new request", ref);
    S.log(data, "Staff", "Receiving", "Forwarded to Manager", ref);
    S.save(data);

    $("saveBtn").disabled = true;
    $("saveBtn").textContent = "Forwarding...";
    window.location.href = route("submissions") + "?new=" + encodeURIComponent(ref);
  });
})();
