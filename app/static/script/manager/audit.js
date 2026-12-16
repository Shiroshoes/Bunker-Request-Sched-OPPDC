(function () {
  Manager.init('audit');
  const $ = id => document.getElementById(id);
  $('today').textContent = 'Today, ' + RS.dateShort(Date.now());

  const NAMES = { 'User 1': 'Staff', 'User 2': 'Manager' };
  const log = RS.load().audit.map(e => ({ ...e, user: NAMES[e.user] || e.user }));
  const uniq = k => [...new Set(log.map(e => e[k]))].sort();
  uniq('role').forEach(v => $('role').insertAdjacentHTML('beforeend', `<option>${RS.esc(v)}</option>`));
  uniq('action').forEach(v => $('action').insertAdjacentHTML('beforeend', `<option>${RS.esc(v)}</option>`));

  function render() {
    const q = $('q').value.trim().toLowerCase(), role = $('role').value, action = $('action').value;
    const rows = log.filter(e =>
      (!role || e.role === role) && (!action || e.action === action) &&
      (!q || [e.user, e.role, e.action, e.record].join(' ').toLowerCase().includes(q)));
    $('rows').innerHTML = rows.length ? rows.map(e => `
      <tr><td>${RS.time12(e.t)}</td><td>${RS.esc(e.user)}</td><td>${RS.esc(e.role)}</td>
      <td class="act">${RS.esc(e.action)}</td><td>${RS.esc(e.record)}</td></tr>`).join('')
      : '<tr><td colspan="5" class="empty">No records match these filters.</td></tr>';
  }
  ['q', 'role', 'action'].forEach(id => $(id).addEventListener('input', render));
  render();
})();