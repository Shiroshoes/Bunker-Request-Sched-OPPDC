(function () {
  Manager.init('review');
  const $ = id => document.getElementById(id);
  const ROLE = 'Review & Scheduling';
  const CHECKS = [
    'Request details are complete',
    'Requested data is available',
    'Sensitivity checked under RA 10173 (no personal data released)',
    'Approved for processing'
  ];
  const MODES = [['auto', 'Auto by deadline'], ['urgent', 'Mark as Urgent'], ['notUrgent', 'Mark as Not urgent']];
  const STAFF = RS.STAFF || ['Staff'];
  let sel = new URLSearchParams(location.search).get('ref');
  let mode = 'auto';

  const queue = () => RS.load().requests
    .filter(r => r.status === 'Pending' || r.status === 'On-going')
    .sort((a, b) => a.deadline - b.deadline);
  const current = () => queue().find(r => r.ref === sel);

  /* ---------- queue ---------- */
  function renderQueue() {
    const q = queue();
    if (!q.find(r => r.ref === sel)) sel = q[0] ? q[0].ref : null;
    $('qCount').textContent = q.length ? `(${q.length})` : '';
    $('queue').innerHTML = q.length ? q.map(r => {
      const lv = Manager.level(r), cls = lv.toLowerCase();
      return `<button type="button" class="q-item p-${cls}${r.ref === sel ? ' sel' : ''}" data-ref="${RS.esc(r.ref)}">
        <div class="q-top"><b>${RS.esc(r.ref)}</b>${Manager.pbadge(lv)}</div>
        <div class="q-office">${RS.esc(r.office)}</div>
        <div class="q-left p-${cls}">${Manager.fmtLeft(Manager.left(r))}</div></button>`;
    }).join('') : '<p class="muted">No requests are waiting for review.</p>';
    document.querySelectorAll('.q-item').forEach(b => b.onclick = () => {
      sel = b.dataset.ref; history.replaceState(null, '', '?ref=' + encodeURIComponent(sel)); render();
    });
  }

  /* ---------- detail ---------- */
  function hintText(r) {
    const lv = Manager.level(r, mode);
    return mode === 'auto'
      ? `Currently ${lv}, based on the deadline. The Manager can override it, and the change is saved in the audit log.`
      : `Set manually to ${lv}. Choose "Auto by deadline" to go back to the calculated level.`;
  }
  function paintLeft(r) {
    const box = $('leftbox'); if (!box) return;
    box.className = 'leftbox p-' + Manager.level(r, mode).toLowerCase();
    $('leftBig').textContent = Manager.fmtLeft(Manager.left(r));
    $('hint').textContent = hintText(r);
  }

  function renderDetail() {
    const r = current();
    if (!r) {
      $('detail').innerHTML = `<div class="empty-detail">${Manager.ICON.inbox}<p>Select a request from the queue to review it.</p></div>`;
      return;
    }
    mode = MODES.some(m => m[0] === r.priorityMode) ? r.priorityMode : 'auto';
    const ongoing = r.status === 'On-going';
    const lv = Manager.level(r, mode);
    const checks = r.checks || [false, false, false, false];
    const staffOpts = ['<option value="">Select staff</option>']
      .concat(STAFF.map(n => `<option${r.assignee === n ? ' selected' : ''}>${RS.esc(n)}</option>`)).join('');

    $('detail').innerHTML = `
      <div class="d-head">
        <h2>${RS.esc(r.ref)}</h2>
        <div class="d-badges">${Manager.pbadge(lv)}<span class="sbadge">${RS.esc(r.status)}</span>${r.sensitive ? '<span class="sbadge warn">Sensitive</span>' : ''}</div>
      </div>
      <p class="d-sub">${RS.esc(r.office)} · ${RS.typeLabel(r.type)} · Received ${RS.dateShort(r.received)}</p>

      <div class="leftbox" id="leftbox">
        <div><small>Remaining time (Deadline − Current date and time)</small><span class="big" id="leftBig"></span></div>
        <span class="dl">Deadline: ${RS.dateShort(r.deadline)} · ${RS.time12(r.deadline)}</span>
      </div>

      <div class="blk"><h3>Priority <span>(Manager decision)</span></h3>
        <div class="seg" role="group" aria-label="Priority">${MODES.map(m => `<button type="button" data-mode="${m[0]}" class="${m[0] === mode ? 'on' : ''}">${m[1]}</button>`).join('')}</div>
        <p class="hint" id="hint"></p>
      </div>

      <div class="blk"><h3>Review checklist</h3>
        ${CHECKS.map((c, i) => `<label class="chk"><input type="checkbox" data-check="${i}"${checks[i] ? ' checked' : ''}>${RS.esc(c)}</label>`).join('')}
      </div>

      <div class="blk"><h3>Schedule</h3>
        <div class="sched">
          <div class="field"><label for="start">Start date</label><input type="date" id="start" value="${RS.esc(r.start || '')}"></div>
          <div class="field"><label>Target completion</label><div class="tt">
            <input type="date" id="target" aria-label="Target date" value="${RS.esc(r.target || '')}">
            <input type="time" id="targetTime" aria-label="Target time" value="${RS.esc(r.targetTime || '')}"></div></div>
          <div class="field"><label for="assignee">Assigned to (internal)</label><select id="assignee">${staffOpts}</select></div>
        </div>
      </div>

      <div class="blk"><h3>Status <span>(updated by Manager)</span></h3>
        <div class="stepper">
          <span class="step-pill ${ongoing ? 'done' : 'now'}">Pending</span>${Manager.ICON.arrow}
          <span class="step-pill ${ongoing ? 'now' : ''}">On-going</span>${Manager.ICON.arrow}
          <span class="step-pill">Completed</span>
        </div>
      </div>

      <div class="field"><label for="msg">Message to requesting office</label><input id="msg" value="${RS.esc(r.message || '')}"></div>
      <label class="switch"><input type="checkbox" id="notify"${r.notify ? ' checked' : ''}> Notify the requesting office when the status changes</label>

      <div class="btns">
        <button type="button" class="btn" id="moreInfo">Request more information</button>
        <button type="button" class="btn" id="saveSched">Save schedule</button>
        ${ongoing ? '<button type="button" class="btn primary" id="release">Release data</button>'
                  : '<button type="button" class="btn primary" id="goOn">Mark On-going</button>'}
      </div>`;
    paintLeft(r);

    document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
      mode = b.dataset.mode;
      document.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b));
      paintLeft(r);
    });
    $('saveSched').onclick = () => save('Updated schedule', 'Schedule saved.');
    $('moreInfo').onclick = () => askMore(r);
    if ($('goOn')) $('goOn').onclick = markOngoing;
    if ($('release')) $('release').onclick = goRelease;
  }

  /* ---------- actions ---------- */
  const collect = () => ({
    checks: [...document.querySelectorAll('[data-check]')].map(c => c.checked),
    start: $('start').value, target: $('target').value, targetTime: $('targetTime').value,
    assignee: $('assignee').value, message: $('msg').value.trim(), notify: $('notify').checked,
    priorityMode: mode
  });
  function problem(v) {
    if (!v.start || !v.target) return 'Set the start date and the target completion.';
    if (v.target < v.start) return 'Target completion cannot be before the start date.';
    return '';
  }
  function write(v, fn) {
    const st = RS.load(), r = st.requests.find(x => x.ref === sel);
    const modeChanged = r.priorityMode !== v.priorityMode;
    Object.assign(r, v);
    if (!r.timeline) r.timeline = [];
    if (modeChanged) RS.log(st, 'Manager', ROLE, 'Priority set to ' + Manager.level(r), sel);
    fn(st, r);
    RS.save(st);
    return r;
  }
  function save(action, okText) {
    const v = collect(), err = problem(v);
    if (err) return RS.toast(err, 'bad');
    write(v, st => RS.log(st, 'Manager', ROLE, action, sel));
    render(); RS.toast(okText, 'ok');
  }
  function markOngoing() {
    const v = collect(), err = problem(v);
    if (err) return RS.toast(err, 'bad');
    if (!v.checks.every(Boolean)) return RS.toast('Complete the review checklist first.', 'bad');
    const now = Date.now();
    write(v, (st, r) => {
      r.status = 'On-going';
      r.timeline.push({ t: now, text: 'Reviewed and scheduled by Manager' }, { t: now + 1, text: 'Status set to On-going' });
      RS.log(st, 'Manager', ROLE, 'Status set to On-going', sel);
    });
    render();
    RS.toast(v.notify ? 'Status updated to On-going. Requesting office notified.' : 'Status updated to On-going.', 'ok');
  }
  function goRelease() {
    const v = collect(), err = problem(v);
    if (err) return RS.toast(err, 'bad');
    if (!v.checks.every(Boolean)) return RS.toast('Complete the review checklist first.', 'bad');
    write(v, st => RS.log(st, 'Manager', ROLE, 'Updated schedule', sel));
    location.href = 'release.html?ref=' + encodeURIComponent(sel);
  }
  function askMore(r) {
    const m = RS.modal(`
      <h3>Request more information</h3>
      <p class="sub">${RS.esc(r.ref)} · ${RS.esc(r.office)}</p>
      <div class="field"><label for="miText">What do you need from the requesting office?</label><textarea id="miText"></textarea></div>
      <div class="actions"><button class="btn" id="miCancel">Cancel</button><button class="btn primary" id="miSend">Send request</button></div>`);
    m.el.querySelector('#miCancel').onclick = m.close;
    m.el.querySelector('#miSend').onclick = () => {
      if (!m.el.querySelector('#miText').value.trim()) return RS.toast('Write what you need first.', 'bad');
      const st = RS.load(), x = st.requests.find(q => q.ref === r.ref);
      if (!x.timeline) x.timeline = [];
      x.timeline.push({ t: Date.now(), text: 'More information requested from the requesting office' });
      RS.log(st, 'Manager', ROLE, 'Requested more information', r.ref);
      RS.save(st); m.close(); RS.toast('Request sent to the requesting office.', 'ok');
    };
  }

  function render() { renderQueue(); renderDetail(); }
  setInterval(() => { renderQueue(); const r = current(); if (r) paintLeft(r); }, 30000);
  render();
})();
