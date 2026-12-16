(function () {
  Manager.init('review');
  const $ = id => document.getElementById(id);
  const ref = new URLSearchParams(location.search).get('ref');
  const VIA = { link: 'Secure download link (7 days)', email: 'Official email', hand: 'Hand-over' };
  const r = RS.load().requests.find(x => x.ref === ref);

  if (!r || r.status !== 'Complete') {
    $('done').innerHTML = `<div class="panel empty-detail"><p>No released request was found for this reference.</p>
      <a class="btn primary" href="review.html">Back to review queue</a></div>`;
    return;
  }

  const tl = (r.timeline || []).slice().sort((a, b) => a.t - b.t);
  const at = r.releasedAt || (tl.length ? tl[tl.length - 1].t : Date.now());
  const cls = RS.typeLabel(r.type);

  $('done').innerHTML = `
    <div class="panel">
      <div class="done-top">
        ${Manager.ICON.checkCircle}
        <h2>Data released</h2>
        <p class="muted">${RS.esc(r.ref)} is Complete. The requesting office was notified and the request left the public board.</p>
      </div>
      <div class="done-grid">
        <div class="panel">
          <h2>Release details</h2>
          <dl class="kv">
            <div><dt>Requesting office</dt><dd>${RS.esc(r.office)}</dd></div>
            <div><dt>Request type</dt><dd>${cls}</dd></div>
            <div><dt>Delivered via</dt><dd>${RS.esc(VIA[r.delivery] || 'Secure download link (7 days)')}</dd></div>
            <div><dt>Released by</dt><dd>${RS.esc(r.releasedBy || 'Manager')}</dd></div>
            <div><dt>Released at</dt><dd>${RS.dateShort(at)} · ${RS.time12(at)}</dd></div>
            <div><dt>Status</dt><dd>${RS.statusBadge(r.status)}</dd></div>
          </dl>
        </div>
        <div class="panel">
          <h2>Request timeline</h2>
          <ul class="tl">${tl.map((e, i) => `<li class="${i === tl.length - 1 ? 'last' : ''}">
            <div>${RS.esc(e.text)}<small>${Manager.when(e.t)}</small></div></li>`).join('')}</ul>
        </div>
      </div>
      <div class="done-actions">
        <a class="btn primary" href="review.html">Back to review queue</a>
        <a class="btn" href="../board.html">View public board</a>
        <a class="btn" href="audit.html">Open audit log</a>
      </div>
    </div>`;
})();
