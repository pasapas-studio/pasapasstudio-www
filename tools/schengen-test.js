// Hand-computed checks for the Schengen 90/180 logic. Run: node tools/schengen-test.js
'use strict';
const assert = require('node:assert/strict');
const S = require('../trvl/schengen/schengen.js');

const d = S.parse;
const stay = (entry, exit) => ({ entry: d(entry), exit: exit ? d(exit) : null });
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok  ' + name); }
  catch (e) { console.error('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; }
}

test('date parsing rejects impossible dates', () => {
  assert.equal(S.parse('2026-02-29'), null);
  assert.equal(S.iso(S.parse('2024-02-29')), '2024-02-29');
});

test('exactly 90 days: Jan 1 to Mar 31 2026', () => {
  const stays = [stay('2026-01-01', '2026-03-31')];
  const s = S.summary(stays, d('2026-03-31'));
  assert.equal(s.used, 90);
  assert.equal(s.remaining, 0);
  assert.equal(s.overstay, 0);
  assert.equal(S.iso(s.latestExit), '2026-03-31');
  assert.equal(S.iso(s.nextFree), '2026-06-30');
  const p = S.plan(stays, d('2026-03-31'), d('2026-04-01'));
  assert.equal(p.days, 0);
  assert.equal(S.iso(p.earliestEntry), '2026-06-30');
  // From Jun 30 one old day rolls off for each new day, so a full 90-day stay fits.
  const back = S.plan(stays, d('2026-03-31'), d('2026-06-30'));
  assert.equal(back.days, 90);
  assert.equal(S.iso(back.lastDay), '2026-09-27');
});

test('91 days is a one-day overstay', () => {
  const s = S.summary([stay('2026-01-01', '2026-04-01')], d('2026-04-01'));
  assert.equal(s.used, 91);
  assert.equal(s.remaining, 0);
  assert.equal(s.overstay, 1);
  assert.equal(s.latestExit, null);
});

test('window boundary: a day counts for exactly 180 days', () => {
  const stays = [stay('2026-01-01', '2026-01-01')];
  assert.equal(S.summary(stays, d('2026-06-29')).used, 1);
  assert.equal(S.summary(stays, d('2026-06-30')).used, 0);
  assert.equal(S.iso(S.summary(stays, d('2026-06-29')).windowStart), '2026-01-01');
  assert.equal(S.iso(S.summary(stays, d('2026-06-29')).nextFree), '2026-06-30');
});

test('overlapping and duplicate stays are merged', () => {
  const stays = [stay('2026-03-01', '2026-03-10'), stay('2026-03-05', '2026-03-15'), stay('2026-03-15', '2026-03-15')];
  const s = S.summary(stays, d('2026-04-01'));
  assert.equal(s.used, 15);
  assert.equal(s.remaining, 75);
});

test('open stay counts through the reference date', () => {
  const stays = [stay('2026-12-01')];
  const s = S.summary(stays, d('2026-12-25'));
  assert.equal(s.used, 25);
  assert.equal(s.inside, true);
  assert.equal(S.iso(s.latestExit), '2027-02-28');
});

test('open stay after a back-to-back stay: latest exit is day 90', () => {
  const stays = [stay('2026-11-01', '2026-11-30'), stay('2026-12-01')];
  const s = S.summary(stays, d('2026-12-25'));
  assert.equal(s.used, 55);
  assert.equal(S.iso(s.latestExit), '2027-01-29');
});

test('open stay with older days that roll off while inside', () => {
  // Aug 1-30 drop out from Jan 28 2027, one per day, so the limit is reached on Feb 28.
  const stays = [stay('2026-08-01', '2026-08-30'), stay('2026-12-01')];
  const s = S.summary(stays, d('2026-12-25'));
  assert.equal(s.used, 55);
  assert.equal(S.iso(s.latestExit), '2027-02-28');
});

test('leap year: Jan 1 to Mar 30 2024 is 90 days', () => {
  const s = S.summary([stay('2024-01-01', '2024-03-30')], d('2024-03-30'));
  assert.equal(s.used, 90);
  assert.equal(S.iso(S.summary([stay('2024-01-01')], d('2024-01-01')).latestExit), '2024-03-30');
});

test('leap year: the window ending Jun 28 2024 starts Jan 1', () => {
  const stays = [stay('2024-01-01', '2024-01-01')];
  assert.equal(S.summary(stays, d('2024-06-28')).used, 1);
  assert.equal(S.summary(stays, d('2024-06-29')).used, 0);
});

test('plan a trip after 60 used days', () => {
  const stays = [stay('2026-01-01', '2026-03-01')];
  const p = S.plan(stays, d('2026-03-15'), d('2026-04-01'));
  assert.equal(p.days, 30);
  assert.equal(S.iso(p.lastDay), '2026-04-30');
});

test('worked example on the page', () => {
  const stays = [stay('2026-01-10', '2026-02-19'), stay('2026-05-01', '2026-05-20')];
  const s = S.summary(stays, d('2026-07-01'));
  assert.equal(S.iso(s.windowStart), '2026-01-03');
  assert.equal(s.used, 61);
  assert.equal(s.remaining, 29);
  assert.equal(S.iso(s.nextFree), '2026-07-09');
  assert.equal(S.iso(s.allFree), '2026-11-16');
  assert.equal(s.inside, false);
});

console.log(`\n${passed} passed`);
