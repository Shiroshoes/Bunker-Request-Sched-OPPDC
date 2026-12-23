// REQSched: release receipt (what the Manager sees after releasing data).
// Download it as a PNG picture or a CSV file.
//   REQReceipt.download(request, "png" | "csv")
// Load after layout.js and request-store.js.

(function () {
  "use strict";
  const S = REQStore;
  const VIA = { link: "Secure download link (7 days)", email: "Official email", hand: "Hand-over" };

  // the lines shown on the picture and written to the CSV
  function details(r) {
    const at = r.releasedAt || Date.now();
    const fl = S.files(r);
    const fileLine = fl.length
      ? fl.map((f) => f.name + (f.size ? ` (${f.size})` : "")).join(", ")
      : "None";
    const delivered = r.delivery === "email" && r.officialEmail
      ? `${VIA.email} (${r.officialEmail})` : (VIA[r.delivery] || VIA.link);
    return [
      ["Reference no.", r.ref],
      ["Requesting office", r.office],
      ["Request type", S.typeLabel(r.type)],
      [fl.length > 1 ? "Files" : "File", fileLine],
      ["Delivered via", delivered],
      ["Released by", r.releasedBy || "Manager"],
      ["Released at", S.when(at)],
      ["Status", r.status],
    ];
  }
  const timeline = (r) => (r.timeline || []).toSorted((a, b) => a.t - b.t);
  const fileBase = (r) => `release-${r.ref}`;

  // ---------------- CSV ----------------
  function csv(r) {
    const rows = details(r).concat(timeline(r).map((e) => ["Timeline: " + S.when(e.t), e.text]));
    return REQ.exportCSV(fileBase(r), ["Field", "Value"], rows);
  }

  // ---------------- PNG (drawn on a canvas, no libraries) ----------------
  const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';

  function wrap(ctx, text, maxW) {
    const words = String(text).split(/\s+/), lines = [];
    let line = "";
    words.forEach((w) => {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
    });
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }
  const round = (ctx, x, y, w, h, rad) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, rad) : ctx.rect(x, y, w, h); };

  async function png(r) {
    try { await document.fonts.ready; } catch (e) { /* draw with the fallback font */ }
    const W = 760, PAD = 40, SCALE = 2, LABEL_W = 170, VAL_W = W - PAD * 2 - LABEL_W;
    const rows = details(r), tl = timeline(r);

    // measure first, so the picture is exactly as tall as its content
    const probe = document.createElement("canvas").getContext("2d");
    probe.font = `600 14px ${FONT}`;
    const rowLines = rows.map(([, v]) => wrap(probe, v, VAL_W));
    probe.font = `500 13px ${FONT}`;
    const tlLines = tl.map((e) => wrap(probe, e.text, W - PAD * 2 - 22));
    const rowsH = rowLines.reduce((h, l) => h + 14 + l.length * 20 + 14, 0);
    const tlH = tlLines.reduce((h, l) => h + 18 + l.length * 18 + 14, 0);
    const H = 96 + 150 + rowsH + 54 + tlH + 70;

    const c = document.createElement("canvas");
    c.width = W * SCALE; c.height = H * SCALE;
    const ctx = c.getContext("2d");
    ctx.scale(SCALE, SCALE);
    ctx.textBaseline = "alphabetic";

    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);

    // header band
    ctx.fillStyle = "#0b2a5b"; ctx.fillRect(0, 0, W, 96);
    ctx.fillStyle = "#fff"; round(ctx, PAD, 28, 40, 40, 10); ctx.fill();
    ctx.fillStyle = "#0b2a5b"; ctx.font = `700 20px ${FONT}`; ctx.textAlign = "center"; ctx.fillText(REQ.BRAND.LOGO_FALLBACK, PAD + 20, 55);
    ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = `700 17px ${FONT}`; ctx.fillText(REQ.BRAND.NAME, PAD + 54, 47);
    ctx.fillStyle = "#c3cfe6"; ctx.font = `500 12px ${FONT}`; ctx.fillText(REQ.BRAND.SUBTITLE, PAD + 54, 65);
    ctx.textAlign = "right"; ctx.fillStyle = "#fff"; ctx.font = `600 13px ${FONT}`; ctx.fillText("Data Release Receipt", W - PAD, 53);
    ctx.textAlign = "left";

    // title
    let y = 96 + 40;
    ctx.fillStyle = "#dcf4e5"; ctx.beginPath(); ctx.arc(PAD + 22, y + 10, 22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#168a4a"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(PAD + 13, y + 11); ctx.lineTo(PAD + 20, y + 18); ctx.lineTo(PAD + 32, y + 4); ctx.stroke();
    ctx.fillStyle = "#0b2a5b"; ctx.font = `700 22px ${FONT}`; ctx.fillText("Data released", PAD + 58, y + 6);
    ctx.fillStyle = "#6b7a99"; ctx.font = `500 13px ${FONT}`; ctx.fillText(`${r.ref} is Complete. The requesting office was notified.`, PAD + 58, y + 28);
    y += 62;

    // details
    ctx.strokeStyle = "#e0e6f1"; ctx.lineWidth = 1;
    rows.forEach(([label], i) => {
      ctx.beginPath(); ctx.moveTo(PAD, y + 0.5); ctx.lineTo(W - PAD, y + 0.5); ctx.stroke();
      ctx.fillStyle = "#6b7a99"; ctx.font = `500 13px ${FONT}`; ctx.fillText(label, PAD, y + 14 + 14);
      ctx.fillStyle = "#0b2a5b"; ctx.font = `600 14px ${FONT}`;
      rowLines[i].forEach((ln, k) => ctx.fillText(ln, PAD + LABEL_W, y + 14 + 14 + k * 20));
      y += 14 + rowLines[i].length * 20 + 14;
    });
    ctx.beginPath(); ctx.moveTo(PAD, y + 0.5); ctx.lineTo(W - PAD, y + 0.5); ctx.stroke();

    // timeline
    y += 34;
    ctx.fillStyle = "#0b2a5b"; ctx.font = `700 14px ${FONT}`; ctx.fillText("Request timeline", PAD, y);
    y += 14;
    tl.forEach((e, i) => {
      const last = i === tl.length - 1;
      ctx.fillStyle = last ? "#168a4a" : "#0b2a5b"; ctx.beginPath(); ctx.arc(PAD + 4, y + 17, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0b2a5b"; ctx.font = `500 13px ${FONT}`;
      tlLines[i].forEach((ln, k) => ctx.fillText(ln, PAD + 22, y + 21 + k * 18));
      ctx.fillStyle = "#6b7a99"; ctx.font = `500 11px ${FONT}`;
      ctx.fillText(S.when(e.t), PAD + 22, y + 21 + tlLines[i].length * 18 - 2 + 0);
      y += 18 + tlLines[i].length * 18 + 14;
    });

    // footer
    ctx.fillStyle = "#6b7a99"; ctx.font = `500 11px ${FONT}`; ctx.textAlign = "center";
    ctx.fillText(`Generated ${S.when(Date.now())} · Keep this for your records.`, W / 2, H - 28);

    return new Promise((resolve) => c.toBlob(resolve, "image/png"));
  }

  async function download(r, kind) {
    if (kind === "csv") return csv(r);
    const blob = await png(r);
    if (!blob) return REQ.toast("error", "Couldn't make the picture", "Try the CSV download instead.");
    REQ.saveBlob(blob, `reqsched-${fileBase(r)}-${new Date().toISOString().slice(0, 10)}.png`);
    REQ.toast("success", "Picture downloaded", "The receipt was saved as a PNG.");
  }

  window.REQReceipt = { download, details };
})();
