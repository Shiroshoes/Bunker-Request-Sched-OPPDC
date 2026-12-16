/* Manager (User 2) shared helpers. Mirrors staff.js. */
const Manager = (() => {
  const KEY = 'oppdc_manager_profile';
  const DEF = { name: 'FN MI. LN', email: 'manager@example.com', phone: '', photo: '' };
  const get = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) { return { ...DEF }; } };
  const set = p => { try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch (e) { return false; } };

  // Heroicons
  const svg = (inner, solid) => solid
    ? `<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${inner}</svg>`
    : `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const ICON = {
    user: svg('<path fill-rule="evenodd" clip-rule="evenodd" d="M7.5 6a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM3.751 20.105a8.25 8.25 0 0 1 16.498 0 .75.75 0 0 1-.437.695A18.683 18.683 0 0 1 12 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 0 1-.437-.695Z"/>', true),
    checkCircle: svg('<path fill-rule="evenodd" clip-rule="evenodd" d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12Zm13.36-1.814a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z"/>', true),
    doc: svg('<path d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"/>'),
    arrow: svg('<path d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3"/>'),
    inbox: svg('<path d="M2.25 13.5h3.86a2.25 2.25 0 0 1 2.012 1.244l.256.512a2.25 2.25 0 0 0 2.013 1.244h3.218a2.25 2.25 0 0 0 2.013-1.244l.256-.512a2.25 2.25 0 0 1 2.013-1.244h3.859m-19.5.338V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18v-4.162c0-.224-.034-.447-.1-.661L19.24 5.338a2.25 2.25 0 0 0-2.15-1.588H6.911a2.25 2.25 0 0 0-2.15 1.588L2.35 13.177a2.25 2.25 0 0 0-.1.661Z"/>')
  };

  const chip = () => {
    const el = document.getElementById('userChip');
    if (el) el.innerHTML = ICON.user + '<span>' + RS.esc(get().name) + '</span>';
  };

  function init(active) {
    RS.buildSide('user2', active);
    document.querySelectorAll('#side a').forEach(a => a.setAttribute('href', a.getAttribute('href').replace(/^user\d-/, '')));
    const nav = document.querySelector('#side .nav');
    if (nav && !nav.querySelector('a[href="audit.html"]')) {
      nav.insertAdjacentHTML('beforeend',
        `<a href="audit.html" class="${active === 'audit' ? 'active' : ''}">Audit Log &amp; Privacy</a>`);
    }
    document.getElementById('signOut').onclick = () => { location.href = '../index.html'; };
    chip();
  }

  /* ---- time and priority (Red <=1 day, Orange 2-3, Yellow 4-7, Green >7, as in the Help page) ---- */
  const H = 3600000, D = 24 * H;
  const left = r => r.deadline - Date.now();
  function fmtLeft(ms) {
    const over = ms < 0, a = Math.abs(ms);
    const d = Math.floor(a / D), h = Math.floor((a % D) / H), m = Math.floor((a % H) / 60000);
    const t = d >= 2 ? `${d}d ${h}h` : `${Math.floor(a / H)}h ${m}m`;
    return over ? `Overdue by ${t}` : `${t} left`;
  }
  function level(r, modeOverride) {
    const ms = left(r), mode = modeOverride || r.priorityMode || 'auto';
    let l = ms <= D ? 'Urgent' : ms <= 3 * D ? 'High' : ms <= 7 * D ? 'Medium' : 'Low';
    if (mode === 'urgent') l = 'Urgent';
    else if (mode === 'notUrgent' && l === 'Urgent') l = 'High';
    return l;
  }
  const pbadge = l => `<span class="pbadge p-${l.toLowerCase()}"><i></i>${l}</span>`;
  const when = t => `${RS.dateShort(t)} · ${RS.time12(t)}`;

  return { init, get, set, chip, ICON, svg, left, fmtLeft, level, pbadge, when };
})();
