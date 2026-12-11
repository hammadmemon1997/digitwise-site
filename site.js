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

  var track = function (name, extra) {
    window.dataLayer = window.dataLayer || [];
    var ev = { event: name };
    if (extra) for (var k in extra) ev[k] = extra[k];
    window.dataLayer.push(ev);
  };

  // Formspree forms: the homepage contact form and any form marked js-formspree
  var forms = document.querySelectorAll('#contact-form, form.js-formspree');
  forms.forEach(function (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var wrap = form.closest('.form-card') || document;
      var btn = form.querySelector('button[type=submit]');
      var err = form.querySelector('.form-error');
      var label = btn ? btn.textContent : '';
      if (!form.checkValidity()) { form.reportValidity(); return; }
      if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
      if (err) err.hidden = true;
      fetch(form.action, { method: 'POST', body: new FormData(form), headers: { 'Accept': 'application/json' } })
        .then(function (res) {
          if (!res.ok) throw new Error('bad');
          var content = wrap.querySelector('#form-content, .form-content');
          var ok = wrap.querySelector('#form-success, .form-success');
          if (content) content.hidden = true;
          if (ok) ok.hidden = false;
          track(form.getAttribute('data-event') || 'contact_form_submit', { page_path: location.pathname });
        })
        .catch(function () {
          if (err) err.hidden = false;
          if (btn) { btn.disabled = false; btn.textContent = label; }
        });
    });
  });

  // Track clicks on booking, phone and email links
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var h = a.getAttribute('href') || '';
    var where = { page_path: location.pathname, link_text: (a.textContent || '').trim().slice(0, 60) };
    if (h.indexOf('calendly.com') !== -1) track('calendly_click', where);
    else if (h.indexOf('tel:') === 0) track('phone_click', where);
    else if (h.indexOf('mailto:') === 0) track('email_click', where);
  });

  // Count a completed Calendly booking when the booking widget is embedded
  window.addEventListener('message', function (e) {
    if (e.origin === 'https://calendly.com' && e.data && e.data.event === 'calendly.event_scheduled') {
      track('calendly_booked', { page_path: location.pathname });
    }
  });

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
      var gaps = [];
      boxes.forEach(function (b) { if (!b.checked) gaps.push(b.parentNode.textContent.trim()); });
      document.querySelectorAll('.js-score').forEach(function (f) { f.value = n + ' of ' + boxes.length; });
      document.querySelectorAll('.js-gaps').forEach(function (f) { f.value = gaps.join(' | '); });
    };
    check.addEventListener('change', update);
    update();
  }
})();
