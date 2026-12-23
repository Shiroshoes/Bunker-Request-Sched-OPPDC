// Attach documents to a request: used by Staff's New Request page and by the
// Edit dialog on My Submissions, so both behave the same.
//
//   const pick = REQAttach.mount(containerEl, { existing: [{ id, name, size, ext }] });
//   pick.files()     -> File[] newly chosen
//   pick.links()     -> newly added Google Drive links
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

  // same rule as core/DriveLink.php
  const DRIVE_RE = /^https:\/\/(drive|docs)\.google\.com\/[^\s<>"']+$/i;

  function mount(root, opts) {
    const existing = ((opts && opts.existing) || []).slice();
    const removed = [];
    const picked = [];
    const links = [];

    root.classList.add("attach");
    root.innerHTML = `
      <label class="drop">
        <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,application/pdf,image/png,image/jpeg" />
        <span class="drop-ico">${icon("arrow-up-tray")}</span>
        <span class="drop-main"><b>Choose files</b> or drag them here</span>
        <span class="drop-sub">PDF, PNG, JPG, DOC, DOCX, XLS or XLSX &middot; up to ${MAX_FILES} files &middot; 10 MB each</span>
      </label>
      <div class="link-row">
        <input type="url" class="input link-input" maxlength="500" autocomplete="off" aria-label="Google Drive link" placeholder="Or paste a Google Drive link" />
        <button type="button" class="btn btn-outline link-add">Add link</button>
      </div>
      <span class="field-hint">Set the Drive sharing so the people who need the file can open it.</span>
      <ul class="file-list" aria-live="polite"></ul>
      <span class="field-error" hidden></span>`;
    const drop = root.querySelector(".drop"), input = root.querySelector('input[type="file"]'),
      linkInput = root.querySelector(".link-input"),
      list = root.querySelector(".file-list"), err = root.querySelector(".field-error");

    const count = () => existing.length + picked.length + links.length;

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
        existing.map((a, i) => a.link
          ? item(a.name, a.link, "e" + i, "on file")
          : item(a.name, `${extOf(a.name).toUpperCase()} · ${a.size}`, "e" + i, "on file", /^(pdf|png|jpe?g)$/.test(extOf(a.name)) ? a.url + "?view=1" : "")).join("") +
        links.map((u, i) => item("Google Drive link", u, "l" + i, "new")).join("") +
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

    function addLink() {
      const url = linkInput.value.trim();
      if (!url) return true;
      if (!DRIVE_RE.test(url)) { error("Use a Google Drive link that starts with https://drive.google.com/ or https://docs.google.com/."); return false; }
      if (!links.includes(url)) {
        if (count() >= MAX_FILES) { error(`Only ${MAX_FILES} attachments are allowed.`); return false; }
        links.push(url);
      }
      linkInput.value = "";
      paint(); error("");
      root.dispatchEvent(new CustomEvent("attachchange", { bubbles: true }));
      return true;
    }
    root.querySelector(".link-add").addEventListener("click", addLink);
    linkInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } });
    // a link pasted but not yet added is added when the person leaves the box
    linkInput.addEventListener("change", addLink);

    input.addEventListener("change", (e) => { add(e.target.files); e.target.value = ""; });
    list.addEventListener("click", (e) => {
      const a = e.target.closest("[data-fv]");
      if (a && window.REQFileView) {
        e.preventDefault();
        const docs = existing.filter((x) => !x.link);
        REQFileView.open(docs.map((x) => ({ name: x.name, url: x.url, ext: extOf(x.name) })), docs.findIndex((x) => a.dataset.fv === x.url + "?view=1"));
        return;
      }
      const b = e.target.closest("[data-rm]");
      if (!b) return;
      const kind = b.dataset.rm[0], i = +b.dataset.rm.slice(1);
      if (kind === "e") removed.push(existing.splice(i, 1)[0].id);
      else if (kind === "l") links.splice(i, 1);
      else picked.splice(i, 1);
      paint(); error("");
    });
    ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => { if (e.dataTransfer && e.dataTransfer.files) add(e.dataTransfer.files); });

    paint();
    return { files: () => picked.slice(), removed: () => removed.slice(), links: () => links.slice(), flushLink: addLink, count, error, focus: () => input.focus() };
  }

  // dropping a file anywhere else on the page must not make the browser open it
  ["dragover", "drop"].forEach((t) => window.addEventListener(t, (e) => { if (!e.target.closest || !e.target.closest(".drop")) e.preventDefault(); }));

  window.REQAttach = { mount };
})();
