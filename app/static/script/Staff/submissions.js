(function () {
  Staff.init('submissions');
  const $ = id => document.getElementById(id);
  const SIZE = 5;
  let page = 0;

  function list() {
    const q = $('q').value.trim().toLowerCase();
    return RS.load().requests
      .filter(r => !q || r.ref.toLowerCase().includes(q) || r.office.toLowerCase().includes(q))
      .sort((a, b) => b.received - a.received);
  }
  function render() {
    const s = RS.load();
    const all = s.requests;
    $('nAll').textContent = all.length;
    $('nPend').textContent = all.filter(r => r.status === 'Pending').length;
    $('nOn').textContent = all.filter(r => r.status === 'On-going').length;
    $('nDone').textContent = all.filter(r => r.status === 'Complete').length;

    const rows = list();
    const pages = Math.max(1, Math.ceil(rows.length / SIZE));
    if (page >= pages) page = pages - 1;
    const view = rows.slice(page * SIZE, page * SIZE + SIZE);
    $('rows').innerHTML = view.length ? view.map(r => `
      <tr>
        <td class="ref">${RS.esc(r.ref)}</td>
        <td>${RS.esc(r.office)}</td>
        <td>${RS.typeLabel(r.type)}</td>
        <td>${RS.statusBadge(r.status)}</td>
        <td>${RS.recorded(r.received)}</td>
        <td><button class="link" data-edit="${RS.esc(r.ref)}">Edit ${RS.ICON.edit}</button></td>
      </tr>`).join('') : '<tr><td colspan="6" class="empty">No submissions match your search.</td></tr>';
    $('pageInfo').textContent = `Page ${page + 1} of ${pages}`;
    $('prev').disabled = page === 0;
    $('next').disabled = page >= pages - 1;
    document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => edit(b.dataset.edit));
  }

  function edit(ref) {
    const s = RS.load();
    const r = s.requests.find(x => x.ref === ref);
    if (!r) return;
    const m = RS.modal(`
      <h3>Edit ${RS.esc(r.ref)}</h3>
      <p class="sub">${RS.typeLabel(r.type)} · ${r.status}</p>
      <div class="field"><label for="eOffice">Requesting office</label><input id="eOffice" value="${RS.esc(r.office)}"></div>
      <div class="field"><label for="eContact">Contact person (optional)</label><input id="eContact" value="${RS.esc(r.contact)}"></div>
      <div class="field"><label for="eDesc">Request description</label><textarea id="eDesc">${RS.esc(r.desc)}</textarea></div>
      <div class="row2">
        <div class="field"><label for="eDate">Deadline (date)</label><input type="date" id="eDate" value="${RS.ymd(r.deadline)}"></div>
        <div class="field"><label for="eTime">Deadline (time)</label><input type="time" id="eTime" value="${RS.hm(r.deadline)}"></div>
      </div>
      <div class="actions"><button class="btn" id="eCancel">Cancel</button><button class="btn primary" id="eSave">Save changes</button></div>`);
    m.el.querySelector('#eCancel').onclick = m.close;
    m.el.querySelector('#eSave').onclick = () => {
      const office = m.el.querySelector('#eOffice').value.trim();
      const dl = RS.parseDT(m.el.querySelector('#eDate').value, m.el.querySelector('#eTime').value);
      if (!office || isNaN(dl)) { RS.toast('Office and deadline are required.', 'bad'); return; }
      const st = RS.load();
      const x = st.requests.find(q => q.ref === ref);
      x.office = office; x.contact = m.el.querySelector('#eContact').value.trim();
      x.desc = m.el.querySelector('#eDesc').value.trim(); x.deadline = dl;
      RS.log(st, 'Staff', 'Receiving', 'Edited request details', ref);
      RS.save(st); m.close(); render(); RS.toast('Changes saved.', 'ok');
    };
  }

  $('q').addEventListener('input', () => { page = 0; render(); });
  $('prev').onclick = () => { page--; render(); };
  $('next').onclick = () => { page++; render(); };
  render();
})();