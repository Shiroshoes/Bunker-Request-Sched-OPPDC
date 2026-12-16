/* Privacy Policy page: skeleton, smooth anchors, active-section highlight, print */
(function () {
  'use strict';

  var content = document.getElementById('content');
  var skeleton = document.getElementById('ppSkeleton');
  var real = document.getElementById('ppContent');
  if (!real) return;

  /* ---------- Skeleton -> content ---------- */
  var revealed = false;
  function reveal() {
    if (revealed) return;
    revealed = true;
    if (skeleton) skeleton.hidden = true;
    real.hidden = false;
    if (content) content.setAttribute('aria-busy', 'false');
    if (location.hash) {
      var t = document.querySelector(location.hash);
      if (t) t.scrollIntoView();
    }
    initSpy();
  }

  var minDelay = new Promise(function (r) { setTimeout(r, 450); });
  var fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
  var loaded = document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise(function (r) { window.addEventListener('load', r, { once: true }); });

  Promise.all([minDelay, fontsReady, loaded]).then(reveal);
  setTimeout(reveal, 3000); // safety net

  /* ---------- Smooth anchor links ---------- */
  var links = Array.prototype.slice.call(real.querySelectorAll('.quick-nav a'));
  links.forEach(function (a) {
    a.addEventListener('click', function (e) {
      var target = document.querySelector(a.getAttribute('href'));
      if (!target) return;
      e.preventDefault();
      var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      history.replaceState(null, '', a.getAttribute('href'));
    });
  });

  /* ---------- Highlight the section being read ---------- */
  function initSpy() {
    if (!('IntersectionObserver' in window)) return;
    var map = {};
    links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        links.forEach(function (a) { a.classList.remove('is-active'); });
        var a = map[en.target.id];
        if (a) a.classList.add('is-active');
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    real.querySelectorAll('.pp-section').forEach(function (s) { obs.observe(s); });
  }

  /* ---------- Print ---------- */
  var printBtn = document.getElementById('printBtn');
  if (printBtn) printBtn.addEventListener('click', function () { window.print(); });
})();