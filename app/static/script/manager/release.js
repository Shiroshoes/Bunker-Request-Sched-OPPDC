(function () {
  Manager.init('review');
  const $ = id => document.getElementById(id);
  const ref = new URLSearchParams(location.search).get('ref');
  const DEL = {
    link: { title: 'Secure download link', note: 'Expires after 7 days. Download is recorded.', short: 'secure download link' },
    email: { title: 'Official email', note: "Sent to the requesting office's official address.", short: 'official email' },
    hand: { title: 'Hand-over', note: 'Picked up on-site with a signed acknowledgment.', short: 'hand-over' }
  };
  const PRIVACY = [
    'Personal information is removed or approved for release',
    'Only the requested fields are included',
    'Recipient is the authorized focal person of the requesting office'
  ];

  const r = RS.load().requests.find(x => x.ref === ref);
  const back = '<a class="btn primary" href="review.html">Back to review queue</a>';
  if (!r) { $('rel').innerHTML = `<div class="panel empty-detail"><p>That request could not be found.</p>${back}</div>`; return; }
  if (r.status === 'Complete') { location.replace('released.html?ref=' + encodeURIComponent(ref)); return; }
  if (r.status !== 'On-going') {
    $('rel').innerHTML = `<div class="panel empty-detail"><p>${RS.esc(r.ref)} must be marked On-going before its data can be released.</p>${back}</div>`;
    return;
  }

  let file = r.file || (r.attachments && r.attachments[0] ? { name: r.attachments[0], size: '' } : null);
  let delivery = DEL[r.delivery] ? r.delivery : 'link';
  const mb = n => (n / 1048576).toFixed(1) + ' MB';
  const lv = Manager.level(r);

  $('rel').innerHTML = `
    <div class="rel-grid">
      <div class="panel">
        <div class="d-head"><h2>${RS.esc(r.ref)}</h2>
          <div class="d-badges">${Manager.pbadge(lv)}<span class="sbadge">On-going</span></div></div>
        <p class="d-sub">${RS.esc(r.office)} · ${RS.typeLabel(r.type)}</p>

        <div class="blk"><h3>Data to release</h3>
          <div class="file-row" id="fileRow"></div>
          <input type="file" id="fileInput" hidden>
        </div>

        <div class="blk"><h3>Privacy check</h3>
          ${PRIVACY.map((p, i) => `<label class="chk"><input type="checkbox" data-priv="${i}">${RS.esc(p)}</label>`).join('')}
        </div>

        <div class="blk"><h3>Delivery method</h3>
          ${Object.keys(DEL).map(k => `<label class="dopt${k === delivery ? ' sel' : ''}" data-d="${k}">
            <input type="radio" name="del" value="${k}"${k === delivery ? ' checked' : ''}>
            <div><b>${DEL[k].title}</b><span>${DEL[k].note}</span></div></label>`).join('')}
        </div>

        <div class="field"><label for="msg">Message to requesting office</label>
          <input id="msg" value="Your requested dataset is ready. Use it only for the stated purpose."></div>
      </div>

      <aside class="panel sum">
        <h2>Release summary</h2>
        <dl>
          <div><dt>Requesting office</dt><dd>${RS.esc(r.office)}</dd></div>
          <div><dt>Request type</dt><dd>${RS.typeLabel(r.type)}</dd></div>
          <div><dt>Deadline</dt><dd>${RS.dateShort(r.deadline)} · ${RS.time12(r.deadline)}</dd></div>
          <div><dt>Remaining time</dt><dd class="${lv === 'Urgent' ? 'red' : ''}" id="leftTxt">${Manager.fmtLeft(Manager.left(r))}</dd></div>
        </dl>
        <div class="next-list"><b>When you release the data</b>
          <ul><li>Status is set to Complete</li><li>The requesting office is notified</li>
          <li>The request leaves the public board</li><li>The release is saved in the audit log</li></ul></div>
        <div class="stack">
          <button type="button" class="btn primary" id="doRelease" disabled>Release data &amp; mark Completed</button>
          <a class="btn" href="review.html?ref=${encodeURIComponent(r.ref)}">Back</a>
        </div>
        <p class="hint" id="why"></p>
      </aside>
    </div>`;

  function paintFile() {
    $('fileRow').innerHTML = file
      ? `${Manager.ICON.doc}<div><b>${RS.esc(file.name)}</b><small>Prepared by Manager${file.size ? ' · ' + RS.esc(file.size) : ''}</small></div>
         <button type="button" class="link" id="pick">Replace file</button>`
      : `${Manager.ICON.doc}<div><b>No file attached</b><small>Attach the data file before releasing.</small></div>
         <button type="button" class="link" id="pick">Attach file</button>`;
    $('pick').onclick = () => $('fileInput').click();
    ready();
  }
  function ready() {
    const ok = file && [...document.querySelectorAll('[data-priv]')].every(c => c.checked);
    $('doRelease').disabled = !ok;
    $('why').textContent = ok ? '' : 'Attach the file and complete the privacy check to release.';
  }

  $('fileInput').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    file = { name: f.name, size: mb(f.size) }; e.target.value = ''; paintFile();
  };
  document.querySelectorAll('[data-priv]').forEach(c => c.onchange = ready);
  document.querySelectorAll('input[name=del]').forEach(i => i.onchange = () => {
    delivery = i.value;
    document.querySelectorAll('.dopt').forEach(d => d.classList.toggle('sel', d.dataset.d === delivery));
  });

  $('doRelease').onclick = () => {
    const st = RS.load(), x = st.requests.find(q => q.ref === ref), now = Date.now();
    if (!x || x.status !== 'On-going') return RS.toast('This request can no longer be released.', 'bad');
    x.status = 'Complete'; x.delivery = delivery; x.message = $('msg').value.trim();
    x.file = file; x.releasedAt = now; x.releasedBy = 'Manager'; x.privacyCheck = true;
    if (!x.timeline) x.timeline = [];
    x.timeline.push({ t: now, text: 'Data released by Manager via ' + DEL[delivery].short }, { t: now + 1, text: 'Status set to Complete' });
    RS.log(st, 'Manager', 'Data Release', 'Released data', ref);
    RS.log(st, 'Manager', 'Data Release', 'Status set to Complete', ref);
    RS.save(st);
    location.href = 'released.html?ref=' + encodeURIComponent(ref);
  };

  paintFile();
})();
