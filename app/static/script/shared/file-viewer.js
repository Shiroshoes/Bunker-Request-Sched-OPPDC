// Opens an attached document in a pop-up on the same page (no new tab).
//
//   REQFileView.open(items, index)   items = [{ name, url, ext }]
//
// Pictures and PDFs show inside the pop-up; Word/Excel files can't be shown by a
// browser, so the pop-up offers Download instead. With more than one file there are
// Previous / Next buttons. Load after layout.js.

(function () {
  "use strict";
  const { icon, esc, openDialog, closeDialog } = REQ;
  const IMG = /^(png|jpe?g)$/;
  let dlg;

  function open(items, index) {
    if (!items || !items.length) return;
    let i = Math.min(Math.max(index || 0, 0), items.length - 1);

    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "dlg dlg-view";
      dlg.setAttribute("aria-label", "Attached document");
      document.body.appendChild(dlg);
      dlg.addEventListener("close", () => { dlg.querySelector(".fv-stage").replaceChildren(); REQ.lockScroll(); });
    }

    function paint() {
      const f = items[i], ext = (f.ext || "").toLowerCase();
      let stage;
      if (IMG.test(ext)) stage = `<img src="${esc(f.url)}?view=1" alt="${esc(f.name)}" />`;
      else if (ext === "pdf") stage = `<iframe src="${esc(f.url)}?view=1" title="${esc(f.name)}"></iframe>`;
      else stage = `<div class="fv-none">${icon("document-text")}
          <p><b>${esc(f.name)}</b></p>
          <p>A ${esc(ext.toUpperCase())} file can't be shown in the browser. Download it to open it.</p></div>`;
      dlg.innerHTML = `
        <div class="dlg-head">
          <div><h3>${esc(f.name)}</h3><p class="dlg-sub">${items.length > 1 ? `Document ${i + 1} of ${items.length}` : "Attached document"}</p></div>
          <button type="button" class="dlg-x" data-close aria-label="Close">${icon("x-mark")}</button>
        </div>
        <div class="fv-stage">${stage}</div>
        ${ext === "pdf" ? '<p class="fv-hint">If the PDF doesn\'t appear on your device, use Download.</p>' : ""}
        <div class="dlg-foot fv-foot">
          ${items.length > 1 ? `<button type="button" class="btn btn-outline" data-step="-1"${i === 0 ? " disabled" : ""}>${icon("chevron-left")}Previous</button>
          <button type="button" class="btn btn-outline" data-step="1"${i === items.length - 1 ? " disabled" : ""}>Next${icon("chevron-right")}</button>` : ""}
          <a class="btn btn-primary" href="${esc(f.url)}" download>${icon("arrow-down-tray")}Download</a>
        </div>`;
    }

    dlg.onclick = (e) => {
      if (e.target === dlg || e.target.closest("[data-close]")) return closeDialog(dlg);
      const st = e.target.closest("[data-step]");
      if (st && !st.disabled) { i += Number(st.dataset.step); paint(); }
    };
    paint();
    openDialog(dlg);
  }

  window.REQFileView = { open };
})();
