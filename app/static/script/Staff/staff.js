const Staff = (() => {
  const KEY = 'oppdc_staff_profile';
  const DEF = { name: 'FN MI. LN', email: 'staff@example.com', phone: '', photo: '' };
  const get = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) { return { ...DEF }; } };
  const set = p => { try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch (e) { return false; } };
  const USER = '<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M7.5 6a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM3.751 20.105a8.25 8.25 0 0 1 16.498 0 .75.75 0 0 1-.437.695A18.683 18.683 0 0 1 12 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 0 1-.437-.695Z"/></svg>';
  const chip = () => { document.getElementById('userChip').innerHTML = USER + '<span>' + RS.esc(get().name) + '</span>'; };
  function init(active) {
    RS.buildSide('user1', active);
    document.querySelectorAll('#side a').forEach(a => a.setAttribute('href', a.getAttribute('href').replace('user1-', '')));
    document.querySelector('#side .nav').insertAdjacentHTML('beforeend',
      `<a href="audit.html" class="${active === 'audit' ? 'active' : ''}">Audit Log & Privacy</a>`);
    document.getElementById('signOut').onclick = () => { location.href = '../index.html'; };
    chip();
  }
  return { init, get, set, chip };
})();