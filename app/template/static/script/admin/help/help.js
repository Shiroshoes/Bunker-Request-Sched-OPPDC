/* Admin Help Center behaviour: skeleton, search, expand/collapse */
(function () {
  'use strict';

  var content = document.getElementById('content');
  var skeleton = document.getElementById('helpSkeleton');
  var real = document.getElementById('helpContent');
  if (!real) return;

  /* ---------- Skeleton → content ---------- */
  var revealed = false;
  function reveal() {
    if (revealed) return;
    revealed = true;
    if (skeleton) skeleton.hidden = true;
    real.hidden = false;
    if (content) content.setAttribute('aria-busy', 'false');
    // jump to hash target now that content exists
    if (location.hash) {
      var t = document.querySelector(location.hash);
      if (t) t.scrollIntoView();
    }
  }

  // Show skeleton at least briefly so it never flashes, then reveal once fonts + layout are ready.
  var minDelay = new Promise(function (r) { setTimeout(r, 450); });
  var fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
  var loaded = document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise(function (r) { window.addEventListener('load', r, { once: true }); });

  Promise.all([minDelay, fontsReady, loaded]).then(reveal);
  setTimeout(reveal, 3000); // safety net if something never resolves

  /* ---------- Search ---------- */
  var input = document.getElementById('helpSearch');
  var clearBtn = document.getElementById('searchClear');
  var countEl = document.getElementById('resultCount');
  var emptyEl = document.getElementById('emptyState');
  var items = Array.prototype.slice.call(real.querySelectorAll('.help-item'));
  var sections = Array.prototype.slice.call(real.querySelectorAll('[data-section]'));
  var searchables = Array.prototype.slice.call(real.querySelectorAll('[data-searchable]'));

  // remember the default open state so clearing search restores it
  items.forEach(function (d) { d.dataset.defaultOpen = d.open ? '1' : '0'; });

  function clearMarks(root) {
    root.querySelectorAll('mark.hl').forEach(function (m) {
      var p = m.parentNode;
      p.replaceChild(document.createTextNode(m.textContent), m);
      p.normalize();
    });
  }

  function markText(root, term) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var tag = n.parentNode.nodeName;
        return (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'MARK')
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    var re = new RegExp('(' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
    nodes.forEach(function (node) {
      if (!re.test(node.nodeValue)) return;
      re.lastIndex = 0;
      var frag = document.createDocumentFragment();
      node.nodeValue.split(re).forEach(function (part, i) {
        if (i % 2 === 1) {
          var m = document.createElement('mark');
          m.className = 'hl';
          m.textContent = part;
          frag.appendChild(m);
        } else if (part) {
          frag.appendChild(document.createTextNode(part));
        }
      });
      node.parentNode.replaceChild(frag, node);
    });
  }

  function runSearch() {
    var term = input.value.trim();
    clearBtn.hidden = !term;
    clearMarks(real);

    if (!term) {
      items.forEach(function (d) { d.classList.remove('is-hidden'); d.open = d.dataset.defaultOpen === '1'; });
      sections.forEach(function (s) { s.classList.remove('is-hidden'); });
      searchables.forEach(function (s) { s.classList.remove('is-hidden'); });
      emptyEl.hidden = true;
      countEl.textContent = '';
      return;
    }

    var q = term.toLowerCase();
    var matches = 0;

    items.forEach(function (d) {
      var hit = d.textContent.toLowerCase().indexOf(q) !== -1;
      d.classList.toggle('is-hidden', !hit);
      d.open = hit;
      if (hit) { matches++; markText(d, term); }
    });

    searchables.forEach(function (s) {
      var hit = s.textContent.toLowerCase().indexOf(q) !== -1;
      s.classList.toggle('is-hidden', !hit);
      if (hit) { matches++; markText(s, term); }
    });

    sections.forEach(function (sec) {
      var visible = sec.querySelector('.help-item:not(.is-hidden), [data-searchable]:not(.is-hidden)');
      sec.classList.toggle('is-hidden', !visible);
    });

    emptyEl.hidden = matches > 0;
    countEl.textContent = matches
      ? matches + (matches === 1 ? ' result' : ' results') + ' for “' + term + '”'
      : '';
  }

  var timer;
  input.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(runSearch, 120);
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { input.value = ''; runSearch(); }
  });
  function resetSearch() { input.value = ''; runSearch(); input.focus(); }
  clearBtn.addEventListener('click', resetSearch);
  document.getElementById('emptyReset').addEventListener('click', resetSearch);

  /* ---------- Expand / collapse all ---------- */
  document.getElementById('expandAll').addEventListener('click', function () {
    items.forEach(function (d) { if (!d.classList.contains('is-hidden')) d.open = true; });
  });
  document.getElementById('collapseAll').addEventListener('click', function () {
    items.forEach(function (d) { d.open = false; });
  });

  /* ---------- Quick-nav: open the first item in the target section ---------- */
  real.querySelectorAll('.quick-nav a').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var target = document.querySelector(a.getAttribute('href'));
      if (!target) return;
      e.preventDefault();
      if (input.value) resetSearch();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      history.replaceState(null, '', a.getAttribute('href'));
    });
  });
})();
