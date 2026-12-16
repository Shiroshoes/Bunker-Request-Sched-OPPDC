(function () {
  Staff.init('receive');
  const $ = id => document.getElementById(id);
  const DRAFT = 'oppdc_reqsched_draft';
  let files = [];

  RS.OFFICES.forEach(o => { const op = document.createElement('option'); op.textContent = o; op.value = o; $('office').appendChild(op); });

  function freshDefaults() {
    const s = RS.load();
    $('ref').value = RS.nextRef(s);
    $('received').value = RS.dateTime(Date.now());
    const d = new Date(Date.now() + 4 * RS.D);
    $('dlDate').value = RS.ymd(d.getTime());
    $('dlTime').value = '17:00';
  }
  freshDefaults();
  setInterval(() => { $('received').value = RS.dateTime(Date.now()); }, 30000);

  // restore draft
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT));
    if (d) {
      $('office').value = d.office || ''; $('contact').value = d.contact || ''; $('desc').value = d.desc || '';
      if (d.dlDate) $('dlDate').value = d.dlDate; if (d.dlTime) $('dlTime').value = d.dlTime;
      $('sens').checked = !!d.sensitive; files = d.files || [];
      const r = document.querySelector(`input[name=type][value=${d.type || 'dataset'}]`); if (r) r.checked = true;
    }
  } catch (e) { /* no draft */ }

  const type = () => document.querySelector('input[name=type]:checked').value;
  const NEXT = {
    dataset: 'The request is saved as Pending and sent to Manager for review and scheduling.',
    other: 'The request is saved as Pending and sent to Manager, who checks what data is needed and schedules it.',
    none: 'The request is only logged. It is not sent to Manager and is handled outside this system.'
  };

  function detailsOk() {
    return $('office').value && $('desc').value.trim() && $('dlDate').value;
  }
  function refresh() {
    document.querySelectorAll('.opt[data-opt]').forEach(o => o.classList.toggle('sel', o.dataset.opt === type()));
    $('nextText').textContent = NEXT[type()] + ($('sens').checked && type() !== 'none' ? ' Details stay off the public board.' : '');
    $('forward').textContent = type() === 'none' ? 'Log request' : 'Forward to Manager';
    $('st2').classList.toggle('on', !!detailsOk());
    $('files').innerHTML = files.map(f => `<span>${RS.esc(f)}</span>`).join('');
  }
  document.querySelectorAll('input, select, textarea').forEach(el => el.addEventListener('input', () => {
    el.closest('.field')?.classList.remove('error'); refresh();
  }));
  refresh();

  // files
  const drop = $('drop');
  drop.onclick = () => $('fileInput').click();
  drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fileInput').click(); } };
  $('fileInput').onchange = e => { files = files.concat([...e.target.files].map(f => f.name)); e.target.value = ''; refresh(); };
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => { files = files.concat([...e.dataTransfer.files].map(f => f.name)); refresh(); });

  // draft
  $('saveDraft').onclick = () => {
    try {
      localStorage.setItem(DRAFT, JSON.stringify({
        office: $('office').value, contact: $('contact').value, desc: $('desc').value, dlDate: $('dlDate').value,
        dlTime: $('dlTime').value, sensitive: $('sens').checked, type: type(), files
      }));
      RS.toast('Draft saved.', 'ok');
    } catch (e) { RS.toast('Could not save the draft in this browser.', 'bad'); }
  };

  // forward
  $('forward').onclick = () => {
    let bad = false;
    if (!$('office').value) { $('fOffice').classList.add('error'); bad = true; }
    if (!$('desc').value.trim()) { $('fDesc').classList.add('error'); bad = true; }
    const dl = RS.parseDT($('dlDate').value, $('dlTime').value || '17:00');
    if (!(dl > Date.now())) { $('fDate').classList.add('error'); bad = true; }
    if (bad) { RS.toast('Fill in the highlighted fields first.', 'bad'); return; }

    const s = RS.load();
    const ref = RS.nextRef(s);
    const t = type();
    const received = Date.now();
    const none = t === 'none';
    const r = {
      ref, office: $('office').value, contact: $('contact').value.trim(), desc: $('desc').value.trim(),
      type: t, sensitive: $('sens').checked, deadline: dl, received,
      status: none ? 'Complete' : 'Pending', priorityMode: 'auto', checks: [false, false, false, false],
      start: RS.ymd(received), target: RS.ymd(dl - 2 * RS.H), targetTime: RS.hm(dl - 2 * RS.H), assignee: '',
      message: 'Your request was received and is scheduled for review.', notify: true, delivery: 'link',
      file: files.length ? { name: files[0], size: '' } : null, attachments: files.slice(),
      timeline: [
        { t: received, text: 'Received by Staff' },
        { t: received + 1, text: t === 'dataset' ? 'Classified as Dataset' : t === 'other' ? 'Classified as Other transaction' : 'Classified as Not a data request' }
      ]
    };
    s.requests.push(r); s.seq += 1;
    RS.log(s, 'Staff', 'Receiving', 'Created request', ref);
    RS.log(s, 'Staff', 'Receiving', none ? 'Logged as Not a data request' : 'Forwarded to Manager as ' + RS.typeLabel(t), ref);
    RS.save(s);
    try { localStorage.removeItem(DRAFT); } catch (e) { /* ignore */ }

    $('st1').classList.add('on'); $('st2').classList.add('on'); $('st3').classList.add('on');
    const m = RS.modal(`
      <h3>${none ? 'Request logged' : 'Forwarded to Manager'}</h3>
      <p class="sub">${RS.esc(ref)} · ${RS.esc(r.office)}</p>
      <p style="font-size:12px;margin-bottom:14px">${none ? 'The request was logged and will be handled outside this system.' : 'It is now Pending and waiting in the Manager review queue.'}</p>
      <div class="actions"><button class="btn" id="mNew">New request</button><button class="btn primary" id="mList">View submissions</button></div>`, 'sticky');
    m.el.querySelector('#mNew').onclick = () => { m.close(); resetForm(); };
    m.el.querySelector('#mList').onclick = () => (location.href = 'submissions.html');
  };

  function resetForm() {
    $('office').value = ''; $('contact').value = ''; $('desc').value = ''; $('sens').checked = false;
    document.querySelector('input[name=type][value=dataset]').checked = true; files = [];
    freshDefaults(); $('st3').classList.remove('on'); refresh();
    window.scrollTo({ top: 0 });
  }
})();