/* Schengen 90/180 counting logic. Dates are whole UTC days (days since 1970-01-01). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Schengen = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var WINDOW = 180;
  var LIMIT = 90;
  var MS_DAY = 86400000;

  function parse(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    var d = new Date(t);
    if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return Math.round(t / MS_DAY);
  }

  function iso(day) {
    return new Date(day * MS_DAY).toISOString().slice(0, 10);
  }

  // stays: [{ entry: day, exit: day | null }]. An open stay runs through openUntil.
  // Overlapping or repeated stays are merged because days are collected in a set.
  function daySet(stays, openUntil) {
    var set = new Set();
    stays.forEach(function (s) {
      if (s.entry == null) return;
      var end = s.exit == null ? openUntil : s.exit;
      for (var d = s.entry; d <= end; d++) set.add(d);
    });
    return set;
  }

  function countWindow(set, end) {
    var c = 0;
    for (var d = end - WINDOW + 1; d <= end; d++) if (set.has(d)) c++;
    return c;
  }

  // Every day you are present, the 180 days ending that day may hold at most 90.
  function validFrom(set, from) {
    var days = [];
    set.forEach(function (d) { if (d >= from) days.push(d); });
    for (var i = 0; i < days.length; i++) if (countWindow(set, days[i]) > LIMIT) return false;
    return true;
  }

  // Longest stay starting on `start` that keeps every present day within the limit.
  function maxStay(base, start) {
    var set = new Set(base);
    var n = 0;
    while (n < WINDOW) {
      var d = start + n;
      var had = set.has(d);
      set.add(d);
      if (!validFrom(set, d)) { if (!had) set.delete(d); break; }
      n++;
    }
    return n;
  }

  function isInside(stays, ref) {
    return stays.some(function (s) {
      return s.entry != null && s.entry <= ref && (s.exit == null || s.exit >= ref);
    });
  }

  // Days counted before `ref`, plus every planned day after the current stay.
  function baseExcludingCurrent(stays, ref) {
    var set = new Set();
    stays.forEach(function (s) {
      if (s.entry == null) return;
      var current = s.entry <= ref && (s.exit == null || s.exit >= ref);
      var end = current ? ref - 1 : (s.exit == null ? ref : s.exit);
      for (var d = s.entry; d <= end; d++) set.add(d);
    });
    return set;
  }

  function summary(stays, ref) {
    var set = daySet(stays, ref);
    var past = new Set();
    set.forEach(function (d) { if (d <= ref) past.add(d); });
    var used = countWindow(past, ref);
    var inWindow = [];
    for (var d = ref - WINDOW + 1; d <= ref; d++) if (past.has(d)) inWindow.push(d);

    var nextFree = null, allFree = null;
    if (inWindow.length) {
      nextFree = inWindow[0] + WINDOW;
      allFree = inWindow[inWindow.length - 1] + WINDOW;
    }

    var inside = isInside(stays, ref);
    var latestExit = null;
    if (inside) {
      var n = maxStay(baseExcludingCurrent(stays, ref), ref);
      latestExit = n > 0 ? ref + n - 1 : null;
    }

    return {
      ref: ref,
      windowStart: ref - WINDOW + 1,
      used: used,
      remaining: Math.max(0, LIMIT - used),
      overstay: Math.max(0, used - LIMIT),
      inside: inside,
      latestExit: latestExit,
      nextFree: nextFree,
      allFree: allFree,
      days: inWindow
    };
  }

  // "If I enter on `entry`, how long can I stay?" Open stays are assumed to end on ref.
  function plan(stays, ref, entry) {
    var base = daySet(stays, ref);
    var n = maxStay(base, entry);
    var result = { entry: entry, days: n, lastDay: n > 0 ? entry + n - 1 : null, earliestEntry: null };
    if (n === 0) {
      for (var d = entry + 1; d <= entry + 2 * WINDOW; d++) {
        if (maxStay(base, d) > 0) { result.earliestEntry = d; break; }
      }
    }
    return result;
  }

  return {
    WINDOW: WINDOW, LIMIT: LIMIT,
    parse: parse, iso: iso, daySet: daySet, countWindow: countWindow,
    maxStay: maxStay, summary: summary, plan: plan
  };
});
