/* Digitwise Consulting — site script (2026 refresh) */
(function () {
  // Mobile menu
  var toggle = document.getElementById('nav-toggle');
  var menu = document.getElementById('mobile-menu');
  if (toggle && menu) {
    toggle.addEventListener('click', function () {
      var open = menu.hasAttribute('hidden');
      if (open) { menu.removeAttribute('hidden'); } else { menu.setAttribute('hidden', ''); }
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    menu.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') { menu.setAttribute('hidden', ''); toggle.setAttribute('aria-expanded', 'false'); }
    });
  }

  // Pricing toggle
  document.querySelectorAll('.toggle-btn[data-market]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var m = btn.getAttribute('data-market');
      document.querySelectorAll('.toggle-btn[data-market]').forEach(function (b) {
        var on = b === btn; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      document.querySelectorAll('.price-panel').forEach(function (p) { p.classList.toggle('active', p.id === 'pricing-' + m); });
    });
  });

  // Reveal on scroll
  var items = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add('in'); });
  }

  // Footer year
  var y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();

  // Contact form (Formspree)
  var form = document.getElementById('contact-form');
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = document.getElementById('form-btn');
      var err = document.getElementById('form-error');
      if (!form.checkValidity()) { form.reportValidity(); return; }
      btn.disabled = true; btn.textContent = 'Sending…'; err.hidden = true;
      fetch(form.action, { method: 'POST', body: new FormData(form), headers: { 'Accept': 'application/json' } })
        .then(function (res) {
          if (res.ok) {
            document.getElementById('form-content').hidden = true;
            document.getElementById('form-success').hidden = false;
            if (window.dataLayer) window.dataLayer.push({ event: 'contact_form_submit' });
          } else { throw new Error('bad'); }
        })
        .catch(function () { err.hidden = false; btn.disabled = false; btn.textContent = 'Send message'; });
    });
  }

  // Automation self-check score
  var check = document.getElementById('auto-check');
  if (check) {
    var out = document.getElementById('auto-score');
    var update = function () {
      var boxes = check.querySelectorAll('input[type=checkbox]');
      var n = 0; boxes.forEach(function (b) { if (b.checked) n++; });
      var msg = n + ' of ' + boxes.length + ' in place. ';
      if (n === boxes.length) msg += 'Your finance function is well automated. The next gains are in reporting and AI checks.';
      else if (n >= boxes.length - 2) msg += 'A few gaps left. Each one usually takes under a day to close.';
      else msg += 'There is plenty of time to win back. Start with step 1 and work down the list.';
      out.textContent = msg;
    };
    check.addEventListener('change', update);
    update();
  }
})();
