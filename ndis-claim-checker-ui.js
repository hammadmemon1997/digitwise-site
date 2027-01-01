/* NDIS Claim Checker page. The file is read in the browser with FileReader and never sent anywhere. */
(function () {
  'use strict';
  var C = window.NDISClaimChecker;
  var results = document.getElementById('ncc-results');
  if (!C || !results) return;
  var prices = null, last = null, lastName = '', filter = 'problems';

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function loadPrices() {
    prices = prices || window.NDIS_PRICE_LIMITS || null;
    return prices ? Promise.resolve(prices) : Promise.reject(new Error('prices'));
  }
  function opts(name, size) {
    var reg = document.querySelector('input[name="ncc-reg"]:checked');
    return { registered: !reg || reg.value === 'yes', location: document.getElementById('ncc-loc').value, fileName: name, fileSize: size };
  }
  function download(name, text) {
    var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }
  function showError(msg) {
    results.textContent = '';
    results.appendChild(el('p', { class: 'ncc-headline' }, msg));
  }

  function run(text, name, size) {
    lastName = name || 'file.csv';
    results.textContent = '';
    results.appendChild(el('p', { class: 'ncc-empty' }, 'Checking…'));
    loadPrices().then(function (p) {
      last = { text: text, name: name, size: size };
      render(C.check(text, opts(name, size), p));
    }).catch(function () { showError('The price list didn\u2019t load. Please refresh the page and try again.'); });
  }

  function render(res) {
    results.textContent = '';
    var fileErr = res.fileIssues.filter(function (x) { return x.level === 'error'; }).length;
    var head;
    if (!res.rows && fileErr) head = 'We couldn\u2019t read any claims from this file.';
    else if (!res.errorRows && !fileErr) head = res.warnRows ? 'No errors found, but ' + res.warnRows + ' row(s) are worth a second look.' : 'No problems found in ' + res.rows + ' row(s).';
    else head = (res.errorRows + fileErr) + ' problem(s) to fix before you upload.';
    results.appendChild(el('p', { class: 'ncc-headline' }, head));

    var sum = el('div', { class: 'ncc-sum' });
    [[res.rows, 'Claim rows', ''], [res.errorRows, 'Rows with errors', res.errorRows ? 'ncc-bad' : ''],
     [res.warnRows, 'Rows to check', res.warnRows ? 'ncc-warn' : ''], [C.money(res.overBy), 'Claimed over the limits', res.overBy > 0 ? 'ncc-bad' : '']]
      .forEach(function (s) { var d = el('div', { class: s[2] }); d.appendChild(el('b', null, String(s[0]))); d.appendChild(el('span', null, s[1])); sum.appendChild(d); });
    results.appendChild(sum);
    results.appendChild(el('p', { class: 'ncc-small' }, 'Total claimed in this file: ' + C.money(res.total) + '. Prices checked on ' + res.checkedPrice + ' row(s).'));

    if (res.fileIssues.length) {
      var ul = el('ul', { class: 'ncc-fileissues' });
      res.fileIssues.forEach(function (x) {
        var li = el('li');
        li.appendChild(el('span', { class: 'ncc-lvl ncc-lvl-' + x.level }, x.level === 'error' ? 'Fix' : x.level === 'warning' ? 'Check' : 'Note'));
        li.appendChild(document.createTextNode(' ' + x.msg + (x.fix ? ' ' + x.fix : '')));
        ul.appendChild(li);
      });
      results.appendChild(ul);
    }

    if (res.issues.length) {
      var filters = el('div', { class: 'ncc-filters', role: 'group', 'aria-label': 'Show' });
      [['problems', 'Errors and checks'], ['error', 'Errors only'], ['all', 'Everything']].forEach(function (f) {
        var b = el('button', { type: 'button', 'aria-pressed': String(filter === f[0]) }, f[1]);
        b.addEventListener('click', function () { filter = f[0]; render(res); });
        filters.appendChild(b);
      });
      results.appendChild(filters);
      var shown = res.issues.filter(function (x) { return filter === 'all' || (filter === 'error' ? x.level === 'error' : x.level !== 'info'); });
      var wrap = el('div', { class: 'ncc-table-wrap' });
      var t = el('table', { class: 'ncc-table' });
      var thead = el('thead'), tr = el('tr');
      ['Row', 'Participant', 'Support item', 'What\u2019s wrong'].forEach(function (h) { tr.appendChild(el('th', { scope: 'col' }, h)); });
      thead.appendChild(tr); t.appendChild(thead);
      var tb = el('tbody');
      shown.forEach(function (x) {
        var r = el('tr');
        r.appendChild(el('td', null, String(x.row)));
        r.appendChild(el('td', null, x.participant || ''));
        var it = el('td'); it.appendChild(document.createTextNode(x.item || ''));
        if (x.itemName) it.appendChild(el('span', { class: 'ncc-fix' }, x.itemName));
        r.appendChild(it);
        var w = el('td');
        w.appendChild(el('span', { class: 'ncc-lvl ncc-lvl-' + x.level }, x.level === 'error' ? 'Fix' : x.level === 'warning' ? 'Check' : 'Note'));
        w.appendChild(document.createTextNode(' ' + x.msg));
        if (x.fix) w.appendChild(el('span', { class: 'ncc-fix' }, x.fix));
        r.appendChild(w);
        tb.appendChild(r);
      });
      if (!shown.length) { var er = el('tr'), td = el('td', { colspan: '4' }, 'Nothing to show with this filter.'); er.appendChild(td); tb.appendChild(er); }
      t.appendChild(tb); wrap.appendChild(t); results.appendChild(wrap);
    }

    var actions = el('div', { class: 'ncc-actions' });
    if (res.issues.length || res.fileIssues.length) {
      var dl = el('button', { type: 'button', class: 'btn btn-navy btn-sm' }, 'Download this list');
      dl.addEventListener('click', function () { download('claim-check-report.csv', C.reportCSV(res)); });
      actions.appendChild(dl);
    }
    var again = el('button', { type: 'button', class: 'btn btn-gold btn-sm' }, 'Check another file');
    again.addEventListener('click', function () { document.getElementById('ncc-file').click(); });
    actions.appendChild(again);
    results.appendChild(actions);
    results.appendChild(el('p', { class: 'ncc-small' }, 'Participant numbers are shortened on screen. This list and your file stay on your device.'));

    try { (window.dataLayer = window.dataLayer || []).push({ event: 'ndis_check_run', rows: res.rows, error_rows: res.errorRows }); } catch (e) {}
  }

  function readFile(file) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { showError('That file is too big to check here. The portal takes files up to 10MB.'); return; }
    var fr = new FileReader();
    fr.onload = function () { run(String(fr.result), file.name, file.size); };
    fr.onerror = function () { showError('We couldn\u2019t read that file. Please try again.'); };
    fr.readAsText(file);
  }

  var input = document.getElementById('ncc-file');
  input.addEventListener('change', function () { readFile(input.files[0]); input.value = ''; });
  var drop = document.getElementById('ncc-drop');
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('ncc-over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('ncc-over'); }); });
  drop.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); });

  // Re-check when the settings change
  document.querySelectorAll('input[name="ncc-reg"]').forEach(function (r) { r.addEventListener('change', function () { if (last) run(last.text, last.name, last.size); }); });
  document.getElementById('ncc-loc').addEventListener('change', function () { if (last) run(last.text, last.name, last.size); });

  document.getElementById('ncc-template').addEventListener('click', function () { download('bulk-template.csv', C.TEMPLATE.join(',') + '\r\n'); });

  // Sample file with made-up numbers and a few deliberate mistakes
  document.getElementById('ncc-sample').addEventListener('click', function () {
    var d = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    function day(offset, want) { // most recent date on weekday `want` (0=Sun) at least `offset` days ago
      var x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset);
      while (x.getDay() !== want) x.setDate(x.getDate() - 1);
      return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
    }
    var tue = day(3, 2), sat = day(3, 6), wed = day(3, 3);
    var rows = [C.TEMPLATE.join(','),
      ['405000001', '430000001', tue, tue, '01_011_0107_1_1', 'INV-101', '3', '', '73.58', 'P2', '', '', '', '', '', ''].join(','),
      ['405000001', '430000002', sat, sat, '01_013_0107_1_1', 'INV-102', '', '2:30', '110.00', 'P2', '', '', '', '', '', ''].join(','),
      ['405000001', '430000003', wed, wed, '15_617_0128_1_3', 'INV-103', '1.5', '1:30', '193.99', 'P2', '', '', '', '', '', ''].join(','),
      ['405000001', '430000004', tue, tue, '04_104_0125_6_1', 'INV 104', '2', '', '73.58', 'GST', '', '', '', '', '', ''].join(','),
      ['405000001', '430000001', wed, wed, '01_011_0107_1_1', 'INV-105', '2', '', '73.58', 'P2', '', '', '', 'CANC', '', ''].join(','),
      ['405000001', '43000005', tue, tue, '01_013_0107_1_1', 'INV-106', '2', '', '103.54', 'P2', '', '', '', '', '', ''].join(',')];
    run(rows.join('\r\n') + '\r\n', 'sample.csv', 0);
  });
})();
