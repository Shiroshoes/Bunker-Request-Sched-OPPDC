// REQSched Staff: New Request
// Records a request and forwards it to the Manager (status: Pending).
// The request and its attached formal-request documents are sent to the server
// (database + protected file storage). The browser copy that the other pages
// still read is updated with the same reference number the server issued.

(function () {
  "use strict";
  const { esc, toast, route, icon } = REQ;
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

  // Date received is automatic (today). Staff pick the date proposed.
  const today = S.ymd(Date.now());
  $("received").value = today;
  $("date").min = today;
  $("date").value = today;
  const paintDue = () => {
    const v = $("date").value;
    const ok = v && v >= today;
    $("dueHint").textContent = ok ? "Deadline: " + S.when(S.deadlineFor(v, today)) : "";
    const rm = ok ? S.remark(v, today) : "";
    $("remarkHint").innerHTML = rm ? `Remark: <span class="pill urgent"><i></i>${rm}</span>` : "";
  };
  $("date").addEventListener("input", paintDue);
  paintDue();

  $("desc").addEventListener("input", () => { $("descCount").textContent = $("desc").value.length; clear("desc"); });
  ["office", "date", "sensitive"].forEach((id) => $(id).addEventListener("input", () => clear(id)));

  const pick = REQAttach.mount($("attachMount"));

  function bad(id, msg) {
    if (id === "files") { pick.error(msg); return; }
    const e = $(id + "Err");
    e.textContent = msg; e.hidden = !msg;
    $(id).classList.toggle("invalid", !!msg);

  }
  const clear = (id) => bad(id, "");

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const office = $("office").value.trim();
    const desc = $("desc").value.trim();
    const date = $("date").value;
    const dl = date ? S.deadlineFor(date, today) : NaN;
    pick.flushLink(); // a link typed but not added yet

    bad("office", office ? "" : "Please enter the requesting office.");
    bad("desc", desc ? "" : "Please describe what is being requested.");
    bad("date", !date ? "Please choose the date proposed." : date < today ? "The date proposed can't be earlier than the date received." : "");
    const checked = $("sensitive").checked;
    bad("sensitive", checked ? "" : "Please check this box before proceeding.");
    bad("files", pick.count() ? "" : "Attach the formal request (letter or signed form) so it can be validated.");
    if (!office || !desc || !date || date < today || !checked || !pick.count()) {
      const first = document.querySelector(".input.invalid");
      if (first) first.focus(); else pick.focus();
      return;
    }

    const type = document.querySelector('input[name="type"]:checked').value;
    const contact = $("contact").value.trim();
    const sensitive = $("sensitive").checked;

    const fd = new FormData();
    fd.append("data", JSON.stringify({ office, desc, type, contact, sensitive, proposalDate: date, links: pick.links() }));
    pick.files().forEach((f) => fd.append("files[]", f, f.name));

    const btn = $("saveBtn");
    btn.disabled = true; btn.textContent = "Uploading...";
    const res = await REQ.api("POST", "/api/requests", fd);
    if (!res.ok) {
      btn.disabled = false; btn.textContent = "Record and forward to Manager";
      const er = res.data.errors || {};
      ["office", "desc", "date", "sensitive", "files"].forEach((k) => { if (er[k]) bad(k, er[k]); });
      if (!Object.keys(er).length) toast("error", "Couldn't record the request", res.data.error || "Please try again.");
      else { const first = document.querySelector(".input.invalid"); if (first) first.focus(); }
      return;
    }

    // keep the browser copy (read by the other pages) in step, with the server's reference number
    const ref = res.data.ref;
    const data = S.load();
    const now = Date.now();
    data.requests.push({
      ref, office, type, status: "Pending", contact, desc, sensitive,
      received: now, proposalDate: date, deadline: dl, attachments: pick.count(),
      timeline: [{ t: now, text: "Request recorded by Staff" }, { t: now + 1, text: "Forwarded to Manager for review" }],
    });
    S.log(data, "Staff", "Receiving", "Recorded new request", ref);
    S.log(data, "Staff", "Receiving", "Forwarded to Manager", ref);
    S.save(data);

    btn.textContent = "Forwarding...";
    window.location.href = route("submissions") + "?new=" + encodeURIComponent(ref);
  });
})();
