// Attach documents to a request: used by Staff's New Request page and by the
// Edit dialog on My Submissions, so both behave the same.
//
//   const pick = REQAttach.mount(containerEl, { existing: [{ id, name, size, ext }] });
//   pick.files()     -> File[] newly chosen
//   pick.removed()   -> ids of existing documents the user took off
//   pick.count()     -> documents that will be on the request after saving
//   pick.error(msg)  -> show (or clear, with "") a message under the box
//
// Load after layout.js.

(function () {
  "use strict";
  const { icon, esc } = REQ;
  const MAX_FILES = 5, MAX_BYTES = 10 * 1024 * 1024;
  const OK_EXT = ["pdf", "png", "jpg", "jpeg", "doc", "docx", "xls", "xlsx"];
  const extOf = (n) => (String(n).split(".").pop() || "").toLowerCase();
  const isImg = (n) => /^(png|jpe?g)$/.test(extOf(n));
  const sizeText = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");

  function mount(root, opts) {
    const existing = ((opts && opts.existing) || []).slice();
    const removed = [];
    const picked = [];

    root.classList.add("attach");
    root.innerHTML = `
      <label class="drop">
        <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,application/pdf,image/png,image/jpeg" />
        <span class="drop-ico">${icon("arrow-up-tray")}</span>
        <span class="drop-main"><b>Choose files</b> or drag them here</span>
        <span class="drop-sub">PDF, PNG, JPG, DOC, DOCX, XLS or XLSX &middot; up to ${MAX_FILES} files &middot; 10 MB each</span>
      </label>
      <ul class="file-list" aria-live="polite"></ul>
      <span class="field-error" hidden></span>`;
    const drop = root.querySelector(".drop"), input = root.querySelector("input"),
      list = root.querySelector(".file-list"), err = root.querySelector(".field-error");

    const count = () => existing.length + picked.length;

    function error(msg) {
      err.textContent = msg || ""; err.hidden = !msg;
      drop.classList.toggle("invalid", !!msg);
    }

    function paint() {
      const item = (name, meta, rm, tag, href) => `<li class="file-item">
        <span class="file-ico">${icon(isImg(name) ? "photo" : "document-text")}</span>
        <span class="file-name">${href ? `<a href="${esc(href)}" data-fv="${esc(href)}">${esc(name)}</a>` : esc(name)}<small>${esc(meta)}${tag ? ` &middot; <em>${tag}</em>` : ""}</small></span>
        <button type="button" class="file-x" data-rm="${rm}" aria-label="Remove ${esc(name)}">${icon("x-mark")}</button></li>`;
      list.innerHTML =
        existing.map((a, i) => item(a.name, `${extOf(a.name).toUpperCase()} · ${a.size}`, "e" + i, "on file", /^(pdf|png|jpe?g)$/.test(extOf(a.name)) ? a.url + "?view=1" : "")).join("") +
        picked.map((f, i) => item(f.name, `${extOf(f.name).toUpperCase()} · ${sizeText(f.size)}`, "n" + i, "new")).join("");
      drop.classList.toggle("has", count() > 0);
      drop.classList.toggle("full", count() >= MAX_FILES);
    }

    function add(fileList) {
      const problems = [];
      for (const f of Array.from(fileList)) {
        if (!OK_EXT.includes(extOf(f.name))) { problems.push(`"${f.name}" is not an accepted type.`); continue; }
        if (f.size === 0) { problems.push(`"${f.name}" is empty.`); continue; }
        if (f.size > MAX_BYTES) { problems.push(`"${f.name}" is larger than 10 MB.`); continue; }
        if (picked.some((p) => p.name === f.name && p.size === f.size)) continue; // same file twice
        if (count() >= MAX_FILES) { problems.push(`Only ${MAX_FILES} files can be attached.`); break; }
        picked.push(f);
      }
      paint();
      error(problems.join(" "));
    }

    input.addEventListener("change", (e) => { add(e.target.files); e.target.value = ""; });
    list.addEventListener("click", (e) => {
      const a = e.target.closest("[data-fv]");
      if (a && window.REQFileView) {
        e.preventDefault();
        REQFileView.open(existing.map((x) => ({ name: x.name, url: x.url, ext: extOf(x.name) })), existing.findIndex((x) => a.dataset.fv.startsWith(x.url)));
        return;
      }
      const b = e.target.closest("[data-rm]");
      if (!b) return;
      const kind = b.dataset.rm[0], i = +b.dataset.rm.slice(1);
      if (kind === "e") removed.push(existing.splice(i, 1)[0].id);
      else picked.splice(i, 1);
      paint(); error("");
    });
    ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => { if (e.dataTransfer && e.dataTransfer.files) add(e.dataTransfer.files); });

    paint();
    return { files: () => picked.slice(), removed: () => removed.slice(), count, error, focus: () => input.focus() };
  }

  // dropping a file anywhere else on the page must not make the browser open it
  ["dragover", "drop"].forEach((t) => window.addEventListener(t, (e) => { if (!e.target.closest || !e.target.closest(".drop")) e.preventDefault(); }));

  window.REQAttach = { mount };
})();
