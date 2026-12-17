/* Payday Super due-date logic for the Digitwise calculator.
   Rules (ATO, Payday Super, from 1 July 2026):
   - Super guarantee must be RECEIVED by the fund within 7 business days after payday (QE day). Payday is day 0.
   - First contribution for a new employee, a new fund, or a re-hire: 20 business days.
   - Bunching: a later payday whose normal due date falls before that extended due date takes the extended date.
   - Business day: not Saturday, not Sunday, and not a public holiday for the WHOLE of any Australian
     state or territory (a holiday in any state counts for everyone). Part-state holidays are business days.
   Part-day holidays (Christmas Eve / New Year's Eve evenings in SA, NT, QLD) are treated as business days,
   which gives the earlier, safer date. */
(function (root) {
  'use strict';

  // Whole-state or whole-territory public holidays from 1 July 2026, weekdays only.
  // 2026 to June 2027 match the ATO's public holiday table. Later dates are the usual pattern and are
  // marked tentative until the states confirm them.
  var HOLIDAYS = {
    '2026-08-03': 'Picnic Day (NT)',
    '2026-09-25': 'Friday before the AFL Grand Final (VIC)',
    '2026-09-28': "King's Birthday (WA)",
    '2026-10-05': "Labour Day (ACT, NSW, SA) and King's Birthday (QLD)",
    '2026-11-03': 'Melbourne Cup (VIC)',
    '2026-12-25': 'Christmas Day',
    '2026-12-28': 'Boxing Day holiday (Proclamation Day in SA)',
    '2027-01-01': "New Year's Day",
    '2027-01-26': 'Australia Day',
    '2027-03-01': 'Labour Day (WA)',
    '2027-03-08': 'Labour Day (VIC), Canberra Day (ACT), Adelaide Cup (SA), Eight Hours Day (TAS)',
    '2027-03-26': 'Good Friday',
    '2027-03-29': 'Easter Monday',
    '2027-04-26': 'Anzac Day holiday (ACT, NSW, NT, QLD, WA)',
    '2027-05-03': 'Labour Day (QLD) and May Day (NT)',
    '2027-05-31': 'Reconciliation Day (ACT)',
    '2027-06-07': 'Western Australia Day (WA)',
    '2027-06-14': "King's Birthday (all except QLD and WA)",
    '2027-08-02': 'Picnic Day (NT)',
    '2027-09-24': 'Friday before the AFL Grand Final (VIC, tentative)',
    '2027-09-27': "King's Birthday (WA, tentative)",
    '2027-10-04': "Labour Day (ACT, NSW, SA) and King's Birthday (QLD)",
    '2027-11-02': 'Melbourne Cup (VIC)',
    '2027-12-27': 'Christmas Day holiday',
    '2027-12-28': 'Boxing Day holiday',
    '2028-01-03': "New Year's Day holiday",
    '2028-01-26': 'Australia Day'
  };
  var MIN_DATE = '2026-07-01';
  var MAX_DATE = '2027-11-30';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function parse(s) { var p = String(s).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setUTCDate(x.getUTCDate() + n); return x; }

  function isBusinessDay(d) {
    var w = d.getUTCDay();
    return w !== 0 && w !== 6 && !HOLIDAYS[iso(d)];
  }

  // Count n business days after day 0. Returns the due date and any holidays it stepped over.
  function addBusinessDays(start, n) {
    var d = start, count = 0, skipped = [];
    while (count < n) {
      d = addDays(d, 1);
      var h = HOLIDAYS[iso(d)];
      if (isBusinessDay(d)) count++;
      else if (h) skipped.push({ date: iso(d), name: h });
    }
    return { date: d, skipped: skipped };
  }

  // Business days from a to b (a < b counts days after a up to and including b). Negative if b is earlier.
  function businessDaysBetween(a, b) {
    if (iso(a) === iso(b)) return 0;
    var sign = b > a ? 1 : -1, d = a, n = 0;
    while (iso(d) !== iso(b)) { d = addDays(d, sign); if (isBusinessDay(d)) n += sign; }
    return n;
  }

  function subtractBusinessDays(d, n) {
    var x = d, c = 0;
    while (c < n) { x = addDays(x, -1); if (isBusinessDay(x)) c++; }
    return x;
  }

  function nextPayday(d, freq, anchorDay) {
    if (freq === 'weekly') return addDays(d, 7);
    if (freq === 'fortnightly') return addDays(d, 14);
    // monthly: same day of month as the first payday, clamped to the month's last day
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(anchorDay, last)));
  }

  /* opts: { payday: 'YYYY-MM-DD', frequency: 'weekly'|'fortnightly'|'monthly'|'once',
             runs: number, firstContribution: bool, bufferDays: number, qe: number|null } */
  function schedule(opts) {
    var first = parse(opts.payday);
    var runs = opts.frequency === 'once' ? 1 : Math.max(1, Math.min(26, opts.runs || 6));
    var rows = [], d = first, extended = null, anchor = first.getUTCDate();
    for (var i = 0; i < runs; i++) {
      if (iso(d) > MAX_DATE) break;
      var isFirst = i === 0 && opts.firstContribution;
      var r = addBusinessDays(d, isFirst ? 20 : 7);
      var due = r.date, skipped = r.skipped, rule = isFirst ? '20 business days (first contribution)' : '7 business days';
      if (isFirst) extended = due;
      else if (extended && due < extended) { due = extended; skipped = []; rule = 'Moved to the first contribution’s later due date'; }
      var submit = subtractBusinessDays(due, opts.bufferDays || 0);
      if (submit < d) submit = d;
      rows.push({
        payday: iso(d), due: iso(due), submitBy: iso(submit), rule: rule, skipped: skipped,
        sg: opts.qe ? Math.round(opts.qe * 0.12 * 100) / 100 : null
      });
      d = nextPayday(d, opts.frequency, anchor);
    }
    return rows;
  }

  var api = { HOLIDAYS: HOLIDAYS, MIN_DATE: MIN_DATE, MAX_DATE: MAX_DATE, iso: iso, parse: parse,
    isBusinessDay: isBusinessDay, addBusinessDays: addBusinessDays, businessDaysBetween: businessDaysBetween,
    subtractBusinessDays: subtractBusinessDays, schedule: schedule };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PaydaySuper = api;
})(typeof window !== "undefined" ? window : globalThis);
