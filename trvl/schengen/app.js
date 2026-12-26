(function () {
  'use strict';
  var S = window.Schengen;
  var KEY = 'trvl-schengen-v1';
  var $ = function (id) { return document.getElementById(id); };
  var fmtDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  var fmt = function (day) { return fmtDate.format(new Date(day * 86400000)); };
  var plural = function (n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); };

  function todayIso() {
    var t = new Date();
    return S.iso(Math.round(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 86400000));
  }

  var state = { stays: [], plan: '' };
  var refInput = $('ref'), planInput = $('plan'), list = $('stays');

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function demoStays() {
    var t = S.parse(todayIso());
    return [
      { entry: S.iso(t - 150), exit: S.iso(t - 121) },
      { entry: S.iso(t - 62), exit: S.iso(t - 43) },
      { entry: S.iso(t - 9), exit: '' }
    ];
  }

  function load() {
    var hash = new URLSearchParams(location.hash.slice(1));
    if (hash.has('demo')) {
      state.stays = demoStays();
      state.plan = S.iso(S.parse(todayIso()) + 75);
    } else if (hash.has('stays')) {
      state.stays = hash.get('stays').split(',').map(function (pair) {
        var p = pair.split('..');
        return { entry: p[0] || '', exit: p[1] || '' };
      });
    } else {
      try {
        var saved = JSON.parse(localStorage.getItem(KEY));
        if (saved && Array.isArray(saved.stays)) state = { stays: saved.stays, plan: saved.plan || '' };
      } catch (e) {}
    }
    if (hash.has('plan')) state.plan = hash.get('plan');
    if (!state.stays.length) state.stays = [{ entry: '', exit: '' }];
    refInput.value = S.parse(hash.get('ref')) != null ? hash.get('ref') : todayIso();
    planInput.value = state.plan;
  }

  function renderRows() {
    list.textContent = '';
    state.stays.forEach(function (stay, i) {
      var row = document.createElement('div');
      row.className = 'stay';
      row.setAttribute('role', 'listitem');
      row.innerHTML =
        '<label class="field"><span>Entry</span><input type="date" data-k="entry"></label>' +
        '<label class="field"><span>Exit</span><input type="date" data-k="exit"></label>' +
        '<button type="button" class="remove" aria-label="Remove stay ' + (i + 1) + '">×</button>' +
        '<p class="error" hidden></p>';
      row.querySelectorAll('input').forEach(function (input) {
        var k = input.dataset.k;
        input.value = stay[k] || '';
        input.setAttribute('aria-label', (k === 'entry' ? 'Entry date' : 'Exit date') + ', stay ' + (i + 1));
        input.addEventListener('input', function () { stay[k] = input.value; save(); update(); });
      });
      row.querySelector('.remove').addEventListener('click', function () {
        state.stays.splice(i, 1);
        if (!state.stays.length) state.stays.push({ entry: '', exit: '' });
        save(); renderRows(); update();
        var buttons = list.querySelectorAll('.remove');
        (buttons[Math.min(i, buttons.length - 1)] || $('add')).focus();
      });
      list.appendChild(row);
    });
  }

  function validStays(ref) {
    var out = [];
    Array.prototype.forEach.call(list.children, function (row, i) {
      var raw = state.stays[i];
      var entry = S.parse(raw.entry), exit = S.parse(raw.exit);
      var error = '';
      if (entry == null && exit != null) error = 'Add the entry date.';
      else if (entry != null && exit != null && exit < entry) error = 'The exit date is before the entry date.';
      else if (entry != null && exit == null && entry > ref) error = 'Add an exit date for a future trip.';
      var p = row.querySelector('.error');
      p.textContent = error;
      p.hidden = !error;
      if (!error && entry != null) out.push({ entry: entry, exit: exit });
    });
    return out;
  }

  function setStat(id, value, sub) {
    $(id).innerHTML = value;
    if (sub !== undefined) $(id + '-sub').textContent = sub;
  }

  function drawBar(r) {
    var svg = $('bar');
    var used = new Set(r.days);
    var parts = ['<rect class="free" x="0" y="0" width="180" height="1"/>'];
    for (var i = 0; i < 180; i++) {
      if (!used.has(r.windowStart + i)) continue;
      var j = i;
      while (j + 1 < 180 && used.has(r.windowStart + j + 1)) j++;
      parts.push('<rect class="used" x="' + i + '" y="0" width="' + (j - i + 1) + '" height="1"/>');
      i = j;
    }
    svg.innerHTML = parts.join('');
    svg.setAttribute('aria-label', 'Timeline of the 180-day window: ' + r.used + ' days used, shown in red');
    $('scale-start').textContent = fmt(r.windowStart);
    $('scale-end').textContent = fmt(r.ref);
  }

  function update() {
    var ref = S.parse(refInput.value);
    if (ref == null) { ref = S.parse(todayIso()); refInput.value = S.iso(ref); }
    var stays = validStays(ref);
    var r = S.summary(stays, ref);

    setStat('used', r.used + ' <small>/ 90</small>', 'in the last 180 days');
    var over = r.overstay > 0;
    $('remaining-card').classList.toggle('alert', over);
    $('remaining-label').textContent = over ? 'Over the limit' : 'Days left';
    setStat('remaining', over ? '+' + r.overstay : String(r.remaining), over ? plural(r.overstay, 'day') + ' too many' : 'in this window');
    setStat('next', r.nextFree != null ? fmt(r.nextFree) : '–', r.nextFree != null ? (r.inside ? 'once you leave' : 'one day each day after') : 'no days used');

    var fourth = $('fourth-card');
    fourth.classList.remove('alert');
    if (r.inside) {
      $('fourth-label').textContent = 'Latest day to leave';
      if (r.latestExit != null) setStat('fourth', fmt(r.latestExit), 'if you stay until then');
      else { fourth.classList.add('alert'); setStat('fourth', 'Leave now', 'you are over 90 days'); }
    } else {
      $('fourth-label').textContent = 'All 90 days back';
      setStat('fourth', r.allFree != null ? fmt(r.allFree) : 'Now', r.allFree != null ? 'if you don\'t return before' : 'no days used');
    }

    drawBar(r);

    var status;
    if (!stays.length) status = 'Add a stay to start counting. You have the full 90 days.';
    else if (over) status = 'On ' + fmt(ref) + ' you are ' + plural(r.overstay, 'day') + ' over the 90-day limit.';
    else if (r.inside) status = 'You are in the Schengen area on ' + fmt(ref) + ', on day ' + r.used + ' of 90. Leave by ' + fmt(r.latestExit) + ' to stay within the limit.';
    else status = 'On ' + fmt(ref) + ' you have used ' + plural(r.used, 'day') + ' and can still spend ' + plural(r.remaining, 'day') + ' in the Schengen area.';
    $('status').textContent = status;

    var planOut = $('plan-out');
    var entry = S.parse(planInput.value);
    if (entry == null) {
      planOut.textContent = 'Pick an entry date to see how long you could stay.';
    } else {
      var p = S.plan(stays, ref, entry);
      var text;
      if (p.days > 0) {
        text = 'Entering on ' + fmt(entry) + ', you can stay up to ' + plural(p.days, 'day') + ', until ' + fmt(p.lastDay) + '.';
      } else {
        text = 'Entering on ' + fmt(entry) + ' would put you over 90 days.' + (p.earliestEntry != null ? ' The earliest you could enter is ' + fmt(p.earliestEntry) + '.' : '');
      }
      if (r.inside && entry > ref && stays.some(function (s) { return s.exit == null; })) text += ' This assumes you leave on ' + fmt(ref) + '.';
      planOut.textContent = text;
    }
  }

  $('add').addEventListener('click', function () {
    state.stays.push({ entry: '', exit: '' });
    save(); renderRows(); update();
    list.lastChild.querySelector('input').focus();
  });
  $('try-example').addEventListener('click', function () {
    state.stays = demoStays();
    var t = S.parse(todayIso());
    state.plan = S.iso(t + 75);
    planInput.value = state.plan;
    refInput.value = S.iso(t);
    save(); renderRows(); update();
  });
  $('clear').addEventListener('click', function () {
    state = { stays: [{ entry: '', exit: '' }], plan: '' };
    planInput.value = '';
    save(); renderRows(); update();
    list.querySelector('input').focus();
  });
  $('today').addEventListener('click', function () { refInput.value = todayIso(); update(); });
  refInput.addEventListener('input', update);
  planInput.addEventListener('input', function () { state.plan = planInput.value; save(); update(); });

  load();
  renderRows();
  update();
  $('y').textContent = new Date().getFullYear();
})();
