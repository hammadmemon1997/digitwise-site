/* NDIS Claim Checker core. Runs in the browser (and in Node for tests).
   Nothing here sends data anywhere: it only reads the text it is given. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NDISClaimChecker = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TEMPLATE = ['RegistrationNumber', 'NDISNumber', 'SupportsDeliveredFrom', 'SupportsDeliveredTo',
    'SupportNumber', 'ClaimReference', 'Quantity', 'Hours', 'UnitPrice', 'GSTCode', 'AuthorisedBy',
    'ParticipantApproved', 'InKindFundingProgram', 'ClaimType', 'CancellationReason', 'ABN of Support Provider'];
  var REQUIRED = ['RegistrationNumber', 'NDISNumber', 'SupportsDeliveredFrom', 'SupportsDeliveredTo',
    'SupportNumber', 'Quantity', 'Hours', 'UnitPrice', 'GSTCode', 'ClaimType'];
  var CLAIM_TYPES = { '': 'Direct service', CANC: 'Cancellation', REPW: 'Report writing', TRAN: 'Provider travel',
    NF2F: 'Non-face-to-face', THLT: 'Telehealth', IRSS: 'Irregular SIL support' };
  var CANC_REASONS = { NSDH: 1, NSDF: 1, NSDT: 1, NSDO: 1 };
  var GST = { P1: 1, P2: 1, P5: 1 };
  var SPLIT_DATE = '2027-01-01';   // registered/unregistered limits differ from this date
  var DATA_FROM = '2026-07-01';    // earliest service date these 2026-27 limits cover
  var MAX_ROWS = 5000;

  function norm(h) { return String(h || '').replace(/^\uFEFF/, '').replace(/[\s_]/g, '').toLowerCase(); }

  function parseCSV(text) {
    var rows = [], row = [], f = '', q = false, i, c;
    text = String(text).replace(/^\uFEFF/, '');
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(f); rows.push(row); row = []; f = '';
      } else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function validYMD(y, m, d) {
    if (y < 1900 || m < 1 || m > 12 || d < 1) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  // Returns {iso, note} or {error}
  function parseDate(v) {
    v = String(v || '').trim();
    if (!v) return { error: 'empty' };
    var s = v.replace(/\|\|/g, '-').replace(/[\/\\.:;]/g, '-');
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), y, mo, d, loose;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; loose = m[2].length < 2 || m[3].length < 2; }
    else if ((m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3]; loose = m[1].length < 2 || m[2].length < 2; }
    else if (/^\d{1,2}-\d{1,2}-\d{2}$/.test(s)) return { error: 'two-digit year' };
    else if (/^\d{5}$/.test(s)) return { error: 'spreadsheet number' };
    else return { error: 'format' };
    if (!validYMD(y, mo, d)) return { error: 'not a real date' };
    return { iso: iso(y, mo, d), loose: loose };
  }
  function weekday(isoDate) { var p = isoDate.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); }
  function addYears(isoDate, n) { var p = isoDate.split('-'); return iso(+p[0] + n, +p[1], +p[2]); }

  function validABN(v) {
    if (!/^\d{11}$/.test(v)) return false;
    var w = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19], s = 0, i;
    for (i = 0; i < 11; i++) s += ((+v[i]) - (i === 0 ? 1 : 0)) * w[i];
    return s % 89 === 0;
  }
  function money(n) { return '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function mask(v) { v = String(v || ''); return v.length > 3 ? '•••' + v.slice(-3) : v; }

  /* options: { registered: true|false, location: 'national'|'remote'|'veryremote', today: 'YYYY-MM-DD', fileName, fileSize }
     prices: the JSON object from ndis-price-limits-2026-27.json */
  function check(text, options, prices) {
    options = options || {};
    var today = options.today || new Date().toISOString().slice(0, 10);
    var loc = options.location || 'national';
    var registered = options.registered !== false;
    var items = (prices && prices.items) || {};
    var issues = [], fileIssues = [];
    var res = { rows: 0, checkedPrice: 0, total: 0, overBy: 0, issues: issues, fileIssues: fileIssues, errorRows: 0, warnRows: 0 };

    function fileIssue(level, msg, fix) { fileIssues.push({ level: level, msg: msg, fix: fix || '' }); }

    if (options.fileName) {
      if (!/\.csv$/i.test(options.fileName)) fileIssue('error', 'The file isn\u2019t a .csv file.', 'Save it from Excel as "CSV (Comma delimited)".');
      if (options.fileName.length > 20) fileIssue('error', 'The file name is ' + options.fileName.length + ' characters. The portal allows 20, including ".csv".', 'Rename it to something short, like jan-wk1.csv.');
      if (/[\\?\/:*<>|"]/.test(options.fileName)) fileIssue('error', 'The file name has a character the portal doesn\u2019t accept.', 'Use only letters, numbers, dashes and underscores.');
    }
    if (options.fileSize && options.fileSize > 10 * 1024 * 1024) fileIssue('error', 'The file is over the portal\u2019s 10MB limit.', 'Split it into smaller files.');

    var all = parseCSV(text).filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
    if (!all.length) { fileIssue('error', 'The file is empty.', ''); return res; }

    var header = all[0], col = {}, i;
    for (i = 0; i < header.length; i++) col[norm(header[i])] = i;
    var missingReq = REQUIRED.filter(function (h) { return !(norm(h) in col); });
    if (missingReq.length === REQUIRED.length) {
      fileIssue('error', 'The first row isn\u2019t the bulk payment header row.', 'Start from the NDIA\u2019s bulk upload template and keep its first row as it is.');
      return res;
    }
    if (missingReq.length) fileIssue('error', 'These columns are missing: ' + missingReq.join(', ') + '.', 'Add them back from the NDIA\u2019s template. The portal rejects a file with columns removed.');
    var missingOpt = TEMPLATE.filter(function (h) { return REQUIRED.indexOf(h) < 0 && !(norm(h) in col); });
    if (missingOpt.length) fileIssue('warning', 'These template columns are missing: ' + missingOpt.join(', ') + '.', 'Keep every template column, even the ones you leave blank.');
    var renamed = TEMPLATE.filter(function (h) { return (norm(h) in col) && header[col[norm(h)]].replace(/^\uFEFF/, '').trim() !== h; });
    if (renamed.length) fileIssue('warning', 'Some column names differ from the template: ' + renamed.join(', ') + '.', 'Use the exact names from the NDIA\u2019s template.');

    var data = all.slice(1);
    res.rows = data.length;
    if (data.length > MAX_ROWS) fileIssue('error', 'The file has ' + data.length + ' claim rows. The portal takes 5,000 at most.', 'Split it into two files.');

    function get(r, h) { var k = norm(h); return k in col ? String(r[col[k]] == null ? '' : r[col[k]]).trim() : ''; }
    var seen = {}, regs = {}, beforeSplit = 0, oldRows = 0, notListed = 0;

    data.forEach(function (r, idx) {
      var rowNo = idx + 2, rowIssues = [];
      function add(level, field, msg, fix) { rowIssues.push({ row: rowNo, level: level, field: field, msg: msg, fix: fix || '' }); }
      var reg = get(r, 'RegistrationNumber'), ndis = get(r, 'NDISNumber'), item = get(r, 'SupportNumber');
      var qty = get(r, 'Quantity'), hrs = get(r, 'Hours'), price = get(r, 'UnitPrice'), gst = get(r, 'GSTCode').toUpperCase();
      var ctype = get(r, 'ClaimType'), canc = get(r, 'CancellationReason'), abn = get(r, 'ABN of Support Provider').replace(/\s/g, '');
      var ref = get(r, 'ClaimReference');
      var rowInfo = { row: rowNo, participant: mask(ndis), item: item, ref: ref };

      // Registration number
      if (!reg) add('error', 'RegistrationNumber', 'The registration number is empty.', 'Add your provider registration number.');
      else if (!/^\d+$/.test(reg)) add('error', 'RegistrationNumber', 'The registration number has characters that aren\u2019t digits.', 'Use numbers only, with no spaces.');
      else { regs[reg] = 1; if (!/^405\d{6}$/.test(reg)) add('warning', 'RegistrationNumber', 'The registration number doesn\u2019t look like a 9-digit number starting with 405.', 'Check it against your provider portal.'); }

      // Participant NDIS number
      if (!ndis) add('error', 'NDISNumber', 'The participant\u2019s NDIS number is empty.', 'Add the participant\u2019s 9-digit NDIS number.');
      else if (!/^\d+$/.test(ndis)) add('error', 'NDISNumber', 'The NDIS number has characters that aren\u2019t digits.', 'Use numbers only, with no spaces.');
      else if (!/^43\d{7}$/.test(ndis)) add('error', 'NDISNumber', 'The NDIS number should be 9 digits starting with 43.', 'Check the number on the participant\u2019s plan.');

      // Dates
      var from = parseDate(get(r, 'SupportsDeliveredFrom')), to = parseDate(get(r, 'SupportsDeliveredTo'));
      function dateIssue(d, field) {
        if (!d.error) { if (d.loose) add('warning', field, 'The date has no leading zeros, which usually means Excel changed it.', 'Write it as YYYY-MM-DD, for example 2027-01-06.'); return; }
        var msg = { empty: 'The date is empty.', 'two-digit year': 'The date has a two-digit year.', 'spreadsheet number': 'The date is a spreadsheet number, not a date.', 'not a real date': 'That date doesn\u2019t exist.', format: 'The date isn\u2019t in a format the portal accepts.' }[d.error];
        add('error', field, msg, 'Write it as YYYY-MM-DD, for example 2027-01-06.');
      }
      dateIssue(from, 'SupportsDeliveredFrom'); dateIssue(to, 'SupportsDeliveredTo');
      if (from.iso && to.iso) {
        if (to.iso < from.iso) add('error', 'SupportsDeliveredTo', 'The end date is before the start date.', 'Swap or fix the dates.');
        if (from.iso > today) add('error', 'SupportsDeliveredFrom', 'The start date is in the future.', 'You can only claim for supports already delivered.');
        else if (to.iso > today) add('error', 'SupportsDeliveredTo', 'The end date is in the future.', 'You can only claim for supports already delivered.');
        if (addYears(from.iso, 2) < today) add('error', 'SupportsDeliveredFrom', 'The support started more than 2 years ago.', 'The NDIA only pays these in exceptional circumstances. Contact the NDIA before claiming.');
      }

      // Support item
      var info = null;
      if (!item) add('error', 'SupportNumber', 'The support item number is empty.', 'Add the item number from the NDIS Support Catalogue.');
      else if (item.length > 60) add('error', 'SupportNumber', 'The support item number is longer than 60 characters.', 'Check the item number.');
      else if (!/^\d{2}_\d{3}_\d{4}_\d_\d(_[A-Z0-9]+)?$/.test(item)) add('error', 'SupportNumber', 'The support item number isn\u2019t in the usual format, like 01_011_0107_1_1.', 'Copy the item number from the NDIS Support Catalogue. Excel sometimes strips underscores or zeros.');
      else if (!(info = items[item])) { notListed++; add('info', 'SupportNumber', 'This item isn\u2019t in the price list we check against, so its price wasn\u2019t checked.', 'Check the item and price against the NDIS Support Catalogue yourself.'); }
      if (info) rowInfo.itemName = info[0];

      // Quantity or hours
      var units = null;
      if (qty && hrs) add('error', 'Quantity', 'Both Quantity and Hours are filled in.', 'Fill in one of them and leave the other blank.');
      else if (!qty && !hrs) add('error', 'Quantity', 'Quantity and Hours are both empty.', 'Fill in one of them.');
      else if (qty) {
        if (!/^(\d{1,5}|\d{1,3}\.\d{1,2})$/.test(qty) || +qty === 0) add('error', 'Quantity', 'The quantity isn\u2019t a valid number (up to 5 digits, or up to 3 digits with 2 decimals).', 'For 2 and a half hours, enter 2.5, or use Hours as 2:30.');
        else units = +qty;
      } else {
        var hm = /^(\d{1,3}):([0-5]\d)$/.exec(hrs);
        if (!hm) add('error', 'Hours', 'Hours must be written as H:MM, like 2:30, not as a decimal.', 'For 2 and a half hours, enter 2:30.');
        else {
          units = +hm[1] + (+hm[2]) / 60;
          if (hm[1].length > 1 && hm[1][0] === '0') add('warning', 'Hours', 'Hours has a leading zero.', 'Write it without the leading zero, like 2:30.');
          if (info && info[1] !== 'Hour') add('warning', 'Hours', 'This item is priced per ' + info[1].toLowerCase() + ', not per hour.', 'Use Quantity instead of Hours for this item.');
        }
      }

      // Unit price and price limit
      var up = null;
      if (!price) add('error', 'UnitPrice', 'The unit price is empty.', 'Add the price per unit.');
      else if (/[$,]/.test(price)) add('error', 'UnitPrice', 'The unit price has a $ sign or a comma.', 'Enter the number only, like 73.58.');
      else if (!/^\d{1,8}(\.\d{1,2})?$/.test(price)) add('error', 'UnitPrice', 'The unit price isn\u2019t a valid dollar amount with up to 2 decimals.', 'Enter it like 73.58.');
      else up = +price;

      if (up !== null && units !== null) res.total += up * units;

      if (info && up !== null && from.iso) {
        if (from.iso < DATA_FROM) { oldRows++; add('info', 'UnitPrice', 'This support is before 1 July 2026, so its price wasn\u2019t checked against the 2026-27 limits.', 'Check it against the price limits that applied then.'); }
        else {
          var useUnreg = !registered && from.iso >= SPLIT_DATE;
          if (!registered && from.iso < SPLIT_DATE) beforeSplit++;
          var li = { national: 2, remote: 3, veryremote: 4 }[loc] + (useUnreg ? 3 : 0);
          var limit = info[li];
          res.checkedPrice++;
          if (limit === null || limit === undefined) {
            add('error', 'SupportNumber', 'Only registered providers can claim this item.', 'Check your registration, or claim a different item.');
          } else if (up > limit + 1e-9) {
            var over = up - limit;
            if (units !== null) res.overBy += over * units;
            add('error', 'UnitPrice', 'The price ' + money(up) + ' is above the ' + (useUnreg ? 'unregistered ' : '') + 'limit of ' + money(limit) + ' (' + money(over) + ' over).', 'Lower the unit price to ' + money(limit) + ' or less. The NDIA rejects prices above the limit.');
          }
        }
      }

      // Day of week vs item name (single-day supports)
      if (info && from.iso && to.iso && from.iso === to.iso) {
        var wd = weekday(from.iso), nm = info[0];
        var days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        if (/- Saturday$/.test(nm) && wd !== 6) add('warning', 'SupportNumber', 'This is a Saturday item, but ' + from.iso + ' was a ' + days[wd] + '.', 'Check the date or use the right item for that day.');
        if (/- Sunday$/.test(nm) && wd !== 0) add('warning', 'SupportNumber', 'This is a Sunday item, but ' + from.iso + ' was a ' + days[wd] + '.', 'Check the date or use the right item for that day.');
        if (/- Weekday /.test(nm) && (wd === 0 || wd === 6)) add('warning', 'SupportNumber', 'This is a weekday item, but ' + from.iso + ' was a ' + days[wd] + '.', 'Weekend supports have their own items and limits.');
      }

      // GST
      if (!gst) add('error', 'GSTCode', 'The GST code is empty.', 'Use P2 (GST-free) for most NDIS supports, P1 if GST applies, or P5 if out of scope.');
      else if (!GST[gst]) add('error', 'GSTCode', 'The GST code "' + gst + '" isn\u2019t P1, P2 or P5.', 'Use P2 for most NDIS supports.');

      // Claim type and cancellation reason
      if (ctype && !(ctype in CLAIM_TYPES)) {
        if (ctype.toUpperCase() in CLAIM_TYPES) add('error', 'ClaimType', 'The claim type must be in capitals.', 'Write ' + ctype.toUpperCase() + '.');
        else add('error', 'ClaimType', 'The claim type "' + ctype + '" isn\u2019t one the portal accepts.', 'Leave it blank for a direct service, or use CANC, REPW, TRAN, NF2F, THLT or IRSS.');
      }
      var ct = ctype.toUpperCase();
      if (ct === 'CANC') {
        if (!canc) add('error', 'CancellationReason', 'A cancellation claim needs a cancellation reason.', 'Use NSDH, NSDF, NSDT or NSDO.');
        else if (!CANC_REASONS[canc]) add('error', 'CancellationReason', 'The cancellation reason must be NSDH, NSDF, NSDT or NSDO, in capitals.', '');
      } else if (canc) add('warning', 'CancellationReason', 'There\u2019s a cancellation reason, but the claim type isn\u2019t CANC.', 'Set ClaimType to CANC, or clear the reason.');

      // Claim reference
      if (ref && (ref.length > 50 || !/^[A-Za-z0-9\/_-]+$/.test(ref))) add('error', 'ClaimReference', 'The claim reference is over 50 characters or has characters other than letters, numbers, /, _ and -.', 'Shorten it and remove spaces or other symbols.');

      // ABN (plan-managed claims only)
      if (abn && abn !== 'REIMB' && abn !== 'EXCLS' && !validABN(abn)) add('error', 'ABN of Support Provider', 'The ABN isn\u2019t a valid 11-digit ABN.', 'Check the ABN, or use REIMB or EXCLS where that applies. Leave it blank for standard service bookings.');

      // Duplicates
      if (item && ndis && from.iso) {
        var key = [ndis, item, from.iso, to.iso || '', qty, hrs, price].join('|');
        if (seen[key]) add('warning', 'Row', 'This row looks the same as row ' + seen[key] + '.', 'Remove it if it\u2019s a double-up.');
        else seen[key] = rowNo;
      }

      if (rowIssues.some(function (x) { return x.level === 'error'; })) res.errorRows++;
      else if (rowIssues.some(function (x) { return x.level === 'warning'; })) res.warnRows++;
      rowIssues.forEach(function (x) { x.participant = rowInfo.participant; x.item = rowInfo.item; x.itemName = rowInfo.itemName || ''; issues.push(x); });
    });

    if (Object.keys(regs).length > 1) fileIssue('warning', 'The file has more than one registration number.', 'Check that every row uses your own registration number.');
    if (beforeSplit) fileIssue('info', beforeSplit + ' row(s) are before 1 January 2027, when the lower unregistered limits started. We checked those against the registered limits.', '');
    if (notListed) fileIssue('info', notListed + ' row(s) use items outside the price list we check against (for example support coordination, plan management, consumables or travel kilometres).', 'Check those prices against the NDIS Support Catalogue.');
    return res;
  }

  function reportCSV(res) {
    var lines = [['Row', 'Level', 'Column', 'Support item', 'Issue', 'How to fix'].join(',')];
    function q(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    res.fileIssues.forEach(function (x) { lines.push(['File', x.level, '', '', x.msg, x.fix].map(q).join(',')); });
    res.issues.forEach(function (x) { lines.push([x.row, x.level, x.field, x.item, x.msg, x.fix].map(q).join(',')); });
    return lines.join('\r\n');
  }

  return { check: check, parseCSV: parseCSV, parseDate: parseDate, validABN: validABN, reportCSV: reportCSV, TEMPLATE: TEMPLATE, money: money };
});
