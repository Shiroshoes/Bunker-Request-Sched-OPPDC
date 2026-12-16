const Staff = (() => {
  const KEY = 'oppdc_staff_profile';
  const DEF = { name: 'FN MI. LN', email: 'staff@example.com', phone: '', photo: '' };
  const get = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) { return { ...DEF }; } };
  const set = p => { try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch (e) { return false; } };
  const chip = () => { document.getElementById('userChip').textContent = '👤 ' + get().name; };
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