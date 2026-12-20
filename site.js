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

  // Header shadow and reading progress while scrolling
  var header = document.querySelector('.site-header');
  var bar = document.createElement('div');
  bar.className = 'scroll-progress'; bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  var ticking = false;
  var onScroll = function () {
    ticking = false;
    var y = window.scrollY || window.pageYOffset;
    if (header) header.classList.toggle('scrolled', y > 8);
    var h = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, y / h) : 0) + ')';
  };
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; window.requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  // Mark the menu link for the page you're on
  var here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  document.querySelectorAll('.nav-links a, .mobile-menu a').forEach(function (a) {
    var p = (a.getAttribute('href') || '').split('#')[0].replace(/\/$/, '');
    if (p && p !== '/' && p === here) a.setAttribute('aria-current', 'page');
  });

  // Close the mobile menu with Escape or a tap outside it
  if (toggle && menu) {
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hasAttribute('hidden')) { menu.setAttribute('hidden', ''); toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (!menu.hasAttribute('hidden') && !menu.contains(e.target) && !toggle.contains(e.target)) { menu.setAttribute('hidden', ''); toggle.setAttribute('aria-expanded', 'false'); }
    });
  }

  // FAQs: opening one closes the others in the same list
  document.querySelectorAll('.faq').forEach(function (list) {
    list.addEventListener('toggle', function (e) {
      if (!e.target.open) return;
      list.querySelectorAll('details[open]').forEach(function (d) { if (d !== e.target) d.open = false; });
    }, true);
  });

  // Fade section headings in as well as cards
  document.querySelectorAll('.section-head, .prose h2').forEach(function (el) { if (!el.classList.contains('reveal') && el.getBoundingClientRect().top > window.innerHeight) el.classList.add('reveal'); });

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

  // Website forms (sent to /api/form → Brevo): the contact form and any form marked js-formspree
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
      fetch(form.getAttribute('action'), { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))), headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' } })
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

  // ---- AI touches ----
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var typeInto = function (el, text, speed, done) {
    if (reduce) { el.textContent = text; if (done) done(); return; }
    var i = 0; el.textContent = ''; el.classList.add('typing');
    var t = setInterval(function () {
      i += 1; el.textContent = text.slice(0, i);
      if (i >= text.length) { clearInterval(t); el.classList.remove('typing'); if (done) done(); }
    }, speed);
  };

  // Hero AI insight types itself out
  var typed = document.querySelector('.ai-typed');
  if (typed) setTimeout(function () { typeInto(typed, typed.getAttribute('data-text'), 28); }, reduce ? 0 : 1900);

  // "See AI at work" demo (sample data only, runs in the browser)
  var demos = {
    bill: {
      doc: 'From: accounts@westsidepackaging.example\nSubject: Tax invoice WP-20931\n\nWestside Packaging Supplies\nTax invoice WP-20931 · 2 Dec 2026\nDue: 16 Dec 2026\n\nTakeaway containers (x 2,000)   850.00\nPaper bags (x 1,500)            300.00\nSubtotal                      1,150.00\nGST                             115.00\nTotal                         1,265.00',
      steps: ['Reading the PDF attached to the email', 'Matching the supplier to your contacts', 'Checking the GST adds up', 'Comparing prices with the last order'],
      result: '<h4>Bill ready for approval</h4><table><tr><td>Supplier</td><td>Westside Packaging Supplies</td></tr><tr><td>Account</td><td>Packaging and consumables</td></tr><tr><td>Amount</td><td>$1,265.00 incl. $115.00 GST</td></tr><tr><td>Due</td><td>16 Dec 2026</td></tr></table><p>Paper bags cost 6% more than last order. Worth a check.</p><span class="ai-approve">Waiting for your approval</span>'
    },
    bank: {
      doc: 'Bank feed · 9 Dec 2026\n\nSQ *METRO CLEANING CO   -214.50\nRef 77291 · Card ending 4410',
      steps: ['Recognising the payee behind the card code', 'Looking at 11 earlier payments to the same payee', 'Working out the GST', 'Suggesting a rule for next time'],
      result: '<h4>Transaction coded</h4><table><tr><td>Payee</td><td>Metro Cleaning Co</td></tr><tr><td>Account</td><td>Cleaning</td></tr><tr><td>GST</td><td>$19.50 (GST on expenses)</td></tr><tr><td>Matches past coding</td><td>11 of 11</td></tr></table><p>New rule suggested: code Metro Cleaning to Cleaning automatically.</p><span class="ai-approve">Waiting for your approval</span>'
    },
    chase: {
      doc: 'Accounts receivable · 11 Dec 2026\n\nInvoice INV-1043\nCustomer: Harbour Fitness (contact: Sam)\nAmount: $2,420.00\nDue: 26 Nov 2026\nStatus: 15 days overdue\nPrevious reminders: none',
      steps: ['Checking for a payment that has not been matched yet', 'Reading the customer\'s payment history', 'Picking a friendly first-reminder tone', 'Drafting the email with the payment link'],
      result: '<h4>Draft reminder</h4><p>Hi Sam,\n\nA quick reminder that invoice INV-1043 for $2,420.00 was due on 26 November. You can pay online using the link on the invoice. If it\'s already on its way, thank you, and please ignore this.\n\nKind regards,\nAccounts team</p><span class="ai-approve">Ready for you to send</span>'
    },
    month: {
      doc: 'Profit and loss · November 2026\n\nSales                 48,200   (Oct 45,470)\nCost of sales         13,978   (Oct 12,277)\nWages                 15,424\nOther expenses         9,100\nNet profit             9,698\n\nCash in bank          21,300',
      steps: ['Comparing November with October', 'Working out cost and wage percentages', 'Looking for what changed the most', 'Writing it up in plain English'],
      result: '<h4>Your month in plain English</h4><p>Sales rose 6% on October to $48,200, and profit was $9,698.\n\nCost of sales climbed to 29% of sales, up from 27%, so supplier prices are worth a review. Wages held steady at 32% of sales.\n\nCash of $21,300 covers a little under one month of wages and overheads.</p><span class="ai-approve">Ready for your monthly review</span>'
    }
  };
  var doc = document.getElementById('ai-doc');
  var log = document.getElementById('ai-log');
  var run = document.getElementById('ai-run');
  if (doc && log && run) {
    var current = 'bill', busy = false, timers = [], runId = 0;
    var stop = function () { runId += 1; timers.forEach(clearTimeout); timers = []; busy = false; run.disabled = false; run.textContent = '✦ Run AI'; };
    var show = function (key) {
      stop(); current = key; doc.textContent = demos[key].doc;
      log.innerHTML = '<p class="ai-idle">Press Run AI to see it work.</p>';
    };
    document.querySelectorAll('.ai-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        document.querySelectorAll('.ai-tab').forEach(function (t) { var on = t === tab; t.classList.toggle('active', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); });
        show(tab.getAttribute('data-demo'));
      });
    });
    run.addEventListener('click', function () {
      if (busy) return;
      busy = true; run.disabled = true; log.innerHTML = '';
      track('ai_demo_run', { demo: current });
      var d = demos[current], i = 0, me = runId;
      var next = function () {
        if (me !== runId) return;
        if (i < d.steps.length) {
          var line = document.createElement('p'); line.className = 'ai-line'; log.appendChild(line);
          typeInto(line, d.steps[i], 14, function () {
            if (me !== runId) return;
            timers.push(setTimeout(function () { line.classList.add('done'); i += 1; next(); }, reduce ? 0 : 260));
          });
        } else {
          var r = document.createElement('div'); r.className = 'ai-result'; r.innerHTML = d.result; log.appendChild(r);
          busy = false; run.disabled = false; run.textContent = '✦ Run again';
        }
      };
      next();
    });
    show('bill');
  }

  // AI savings calculator
  var rows = document.getElementById('calc-rows');
  if (rows) {
    var num = function (v) { var n = parseFloat(v); return isFinite(n) && n > 0 ? n : 0; };
    var fmt = function (n) { return Math.round(n).toLocaleString('en-AU'); };
    var calc = function () {
      var week = 0, parts = [];
      rows.querySelectorAll('.calc-row[data-save]').forEach(function (r) {
        var hrs = num(r.querySelector('input').value), save = parseFloat(r.getAttribute('data-save'));
        week += hrs * save;
        if (hrs > 0) parts.push(r.querySelector('span').textContent + ': ' + hrs + ' hrs/wk');
      });
      var rate = num(document.getElementById('calc-rate').value);
      var year = week * 48;
      document.getElementById('calc-week').textContent = (Math.round(week * 10) / 10).toLocaleString('en-AU');
      document.getElementById('calc-year').textContent = fmt(year);
      document.getElementById('calc-value').textContent = '$' + fmt(year * rate);
      document.querySelectorAll('.js-calc-summary').forEach(function (f) {
        f.value = 'About ' + (Math.round(week * 10) / 10) + ' hrs/wk, ' + fmt(year) + ' hrs/yr, $' + fmt(year * rate) + ' at $' + rate + '/hr. ' + parts.join('; ');
      });
    };
    rows.addEventListener('input', calc);
    calc();
  }
})();
